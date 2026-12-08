#!/usr/bin/env node
/**
 * Krileo auto-edit worker. Runs on Leon's Mac (ffmpeg, Whisper on Apple
 * Silicon, Chrome and the Claude Code CLI live there).
 *
 * Loop: take the oldest cut version in 'wartet' (content_edits), download
 * the raw takes from Drive, let Claude Code cut the reel by RECIPE.md,
 * upload out/final.mp4 into the video's Drive folder and mark the version
 * 'fertig'. The web app shows it under Editing → Fertig for approval.
 *
 *   node worker.mjs              run forever (launchd keeps it alive)
 *   node worker.mjs --once       one job at most, then exit
 *   node worker.mjs --drain      all waiting jobs (max 6), then exit (GitHub Actions)
 *   node worker.mjs --deliver <editId> <file.mp4> [summary]
 *                                upload a finished file for a version (testing / hand cut)
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = path.resolve(HERE, "../..");
const JOBS = process.env.AUTO_EDIT_DIR ?? path.join(os.homedir(), "KrileoAutoEdit");
const POLL_MS = 30_000;
const CLAUDE_TIMEOUT_MS = 80 * 60_000;
const STALE_MIN = 100;

// ── env (.env.local of the web app on the Mac; in GitHub Actions the secrets come as env) ──
const ENV_FILE = path.join(APP, ".env.local");
for (const line of fs.existsSync(ENV_FILE) ? fs.readFileSync(ENV_FILE, "utf8").split("\n") : []) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}
const need = (k) => {
  if (!process.env[k]) throw new Error(`${k} fehlt in .env.local`);
  return process.env[k];
};
const db = createClient(need("NEXT_PUBLIC_SUPABASE_URL"), need("SUPABASE_SERVICE_ROLE_KEY"), {
  auth: { persistSession: false, autoRefreshToken: false },
});

const CI = !!process.env.GITHUB_ACTIONS;
const log = (...a) => console.log(new Date().toISOString().slice(0, 19).replace("T", " "), ...a);
/** Video titles stay out of public CI logs. */
const label = (item) => (CI ? item.id.slice(0, 8) : `„${item.title}“`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ── Google Drive (same OAuth connection as the web app, content_integrations) ──
async function driveToken() {
  const { data } = await db.from("content_integrations").select("config").eq("id", "google_drive").maybeSingle();
  const cfg = data?.config;
  if (!cfg?.refresh_token) throw new Error("Google Drive ist nicht verbunden");
  if (cfg.expires_at > Date.now()) return cfg.access_token;
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: need("GOOGLE_OAUTH_CLIENT_ID"),
      client_secret: need("GOOGLE_OAUTH_CLIENT_SECRET"),
      refresh_token: cfg.refresh_token,
      grant_type: "refresh_token",
    }),
  });
  if (!res.ok) throw new Error(`Google-Token erneuern fehlgeschlagen (${res.status})`);
  const t = await res.json();
  const next = { ...cfg, access_token: t.access_token, expires_at: Date.now() + t.expires_in * 1000 - 60_000 };
  await db.from("content_integrations").upsert({ id: "google_drive", config: next, updated_at: new Date().toISOString() });
  return next.access_token;
}

async function download(fileId, dest) {
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`, {
    headers: { Authorization: `Bearer ${await driveToken()}` },
  });
  if (!res.ok) throw new Error(`Rohvideo aus Drive laden fehlgeschlagen (${res.status})`);
  const tmp = `${dest}.part`;
  fs.writeFileSync(tmp, Buffer.from(await res.arrayBuffer()));
  fs.renameSync(tmp, dest);
}

async function upload(file, name, folderId) {
  const bytes = fs.readFileSync(file);
  const token = await driveToken();
  const init = await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,size", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json; charset=UTF-8",
      "X-Upload-Content-Type": "video/mp4",
      "X-Upload-Content-Length": String(bytes.length),
    },
    body: JSON.stringify({ name, parents: [folderId] }),
  });
  const loc = init.headers.get("location");
  if (!init.ok || !loc) throw new Error(`Drive-Upload konnte nicht starten (${init.status})`);
  const put = await fetch(loc, { method: "PUT", headers: { "Content-Type": "video/mp4" }, body: bytes });
  if (!put.ok) throw new Error(`Drive-Upload fehlgeschlagen (${put.status})`);
  return put.json();
}

// ── one job ──
const safe = (s) => (s ?? "").replace(/[^\w.\-äöüÄÖÜß ]+/g, "_").replace(/\s+/g, "_").slice(0, 60);

function claudeBin() {
  if (process.env.CLAUDE_BIN) return process.env.CLAUDE_BIN;
  for (const p of [path.join(os.homedir(), ".local/bin/claude"), "/opt/homebrew/bin/claude", "/usr/local/bin/claude"]) {
    if (fs.existsSync(p)) return p;
  }
  return "claude";
}

function jobText({ item, member, edit, prev, raws }) {
  const notes = (item.edit_notes ?? []).map((n) => `- ${n.text}`).join("\n");
  return `# Job: ${item.title}

- Version: ${edit.version}${prev ? ` (revision of v${prev.version}, its folder: v${prev.version}/)` : " (first cut)"}
- Type: ${item.kind === "story" ? "Story" : "Reel"} · niche/area: ${item.area ?? "–"}
- Filmed by: ${member?.name ?? "–"} (team member of Balance Oase, Metzingen)
- Raw takes (in raw/, in upload order): ${raws.map((r) => r.local).join(", ")}
- Inspiration video: ${item.inspo_url ?? "–"}

## What she was asked to film (German)

${item.brief ?? "–"}

## Editor notes

${notes || "–"}
${item.caption ? `\n## Caption (German, posted with the reel; do not burn it in)\n\n${item.caption}\n` : ""}${
    edit.notes
      ? `\n## CHANGE REQUESTS from the reviewer for this version (German, apply exactly these)\n\n${edit.notes}\n${
          prev?.summary ? `\nWhat v${prev.version} was (its summary): ${prev.summary}\n` : ""
        }`
      : ""
  }`;
}

function runClaude(cwd, prompt, logFile) {
  return new Promise((resolve, reject) => {
    const out = fs.openSync(logFile, "a");
    const child = spawn(
      claudeBin(),
      [
        "-p",
        prompt,
        "--permission-mode",
        "acceptEdits",
        "--allowedTools",
        "Bash Read Write Edit Glob Grep WebSearch WebFetch",
        "--add-dir",
        HERE,
        ...(process.env.AUTO_EDIT_MODEL ? ["--model", process.env.AUTO_EDIT_MODEL] : []),
      ],
      {
        cwd,
        stdio: ["ignore", out, out],
        env: {
          ...process.env,
          PATH: `${process.env.PATH}:/opt/homebrew/bin:/usr/local/bin`,
          WHISPER_PYTHON:
            process.env.WHISPER_PYTHON ?? (fs.existsSync(path.join(HERE, ".venv/bin/python")) ? path.join(HERE, ".venv/bin/python") : "python3"),
        },
      },
    );
    const timer = setTimeout(() => {
      child.kill("SIGTERM");
      reject(new Error("Claude hat zu lange gebraucht (über 80 Minuten)"));
    }, CLAUDE_TIMEOUT_MS);
    child.on("error", (e) => {
      clearTimeout(timer);
      reject(new Error(`Claude Code startet nicht (${e.message}) – ist die CLI installiert und angemeldet?`));
    });
    child.on("exit", (code) => {
      clearTimeout(timer);
      code === 0 ? resolve() : reject(new Error(`Claude Code beendet mit Code ${code} – siehe claude.log`));
    });
  });
}

function probe(file) {
  const j = JSON.parse(
    execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type,width,height:format=duration", "-of", "json", file]).toString(),
  );
  const v = j.streams.find((s) => s.codec_type === "video");
  return { w: v?.width, h: v?.height, audio: j.streams.some((s) => s.codec_type === "audio"), dur: Number(j.format.duration) };
}

async function deliver(edit, item, file, summary) {
  const p = probe(file);
  if (p.w !== 1080 || p.h !== 1920 || !p.audio || !(p.dur > 3)) {
    throw new Error(`Ergebnis ungültig (${p.w}x${p.h}, Ton ${p.audio ? "ja" : "nein"}, ${p.dur?.toFixed(1)} s)`);
  }
  if (!item.drive_folder_id) throw new Error("Das Video hat keinen Drive-Ordner");
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "");
  const name = `CLAUDE_v${edit.version}_${stamp}_${safe(item.title)}.mp4`;
  const f = await upload(file, name, item.drive_folder_id);
  await db
    .from("content_edits")
    .update({
      status: "fertig",
      drive_file_id: f.id,
      name: f.name,
      size: Number(f.size ?? fs.statSync(file).size),
      summary: summary?.trim().slice(0, 600) || null,
      error: null,
      finished_at: new Date().toISOString(),
    })
    .eq("id", edit.id);
  log(`v${edit.version} von ${label(item)} fertig`);
}

async function process1(edit) {
  const { data: item } = await db.from("content_items").select("*").eq("id", edit.item_id).single();
  const [{ data: member }, { data: ups }, { data: prevs }] = await Promise.all([
    item.member_id ? db.from("content_members").select("name").eq("id", item.member_id).maybeSingle() : { data: null },
    db.from("content_uploads").select("*").eq("item_id", item.id).eq("kind", "raw").order("created_at"),
    db
      .from("content_edits")
      .select("*")
      .eq("item_id", item.id)
      .eq("status", "fertig")
      .lt("version", edit.version)
      .order("version", { ascending: false })
      .limit(1),
  ]);
  if (!ups?.length) throw new Error("Keine Rohvideos");
  const dir = path.join(JOBS, item.id);
  const rawDir = path.join(dir, "raw");
  fs.mkdirSync(rawDir, { recursive: true });
  const raws = [];
  for (const [i, u] of ups.entries()) {
    const ext = path.extname(u.name ?? "") || ".mp4";
    const local = `take${String(i + 1).padStart(2, "0")}_${u.drive_file_id.slice(0, 8)}${ext.toLowerCase()}`;
    const dest = path.join(rawDir, local);
    if (!fs.existsSync(dest)) {
      log(`lade Rohvideo ${i + 1}`);
      await download(u.drive_file_id, dest);
    }
    raws.push({ local: `raw/${local}` });
  }
  const prev = prevs?.[0] && fs.existsSync(path.join(dir, `v${prevs[0].version}`)) ? prevs[0] : null;
  const vdir = path.join(dir, `v${edit.version}`);
  fs.rmSync(path.join(vdir, "out"), { recursive: true, force: true });
  fs.mkdirSync(path.join(vdir, "out"), { recursive: true });
  fs.writeFileSync(path.join(dir, "JOB.md"), jobText({ item, member, edit, prev, raws }));

  const prompt = [
    `Read ${path.join(HERE, "RECIPE.md")} and then JOB.md in this folder.`,
    `Cut version ${edit.version} of this reel exactly by the recipe, working in v${edit.version}/.`,
    `The recipe folder (tools, assets, examples, .venv) is ${HERE}.`,
    `Deliver v${edit.version}/out/final.mp4 and v${edit.version}/out/summary.txt (German, 1–2 sentences).`,
    "Nobody can answer questions: decide yourself, check your result, then stop.",
  ].join("\n");
  log(`Claude schneidet v${edit.version} von ${label(item)} …`);
  await runClaude(dir, prompt, path.join(vdir, "claude.log"));
  const out = path.join(vdir, "out", "final.mp4");
  if (!fs.existsSync(out)) throw new Error("Claude hat kein out/final.mp4 geliefert – siehe claude.log");
  const sumFile = path.join(vdir, "out", "summary.txt");
  await deliver(edit, item, out, fs.existsSync(sumFile) ? fs.readFileSync(sumFile, "utf8") : null);
}

async function claim() {
  // Versions stuck in 'laeuft' (Mac slept, worker crashed) count as failed.
  await db
    .from("content_edits")
    .update({ status: "fehler", error: "Abgebrochen (Mac aus oder Worker neu gestartet) – bitte nochmal versuchen" })
    .eq("status", "laeuft")
    .lt("started_at", new Date(Date.now() - STALE_MIN * 60_000).toISOString());
  const { data: next } = await db.from("content_edits").select("*").eq("status", "wartet").order("created_at").limit(1);
  if (!next?.length) return null;
  const { data: got } = await db
    .from("content_edits")
    .update({ status: "laeuft", started_at: new Date().toISOString(), error: null })
    .eq("id", next[0].id)
    .eq("status", "wartet")
    .select("*");
  return got?.[0] ?? null;
}

async function tick() {
  const edit = await claim();
  if (!edit) return false;
  try {
    await process1(edit);
  } catch (e) {
    log(CI ? "Fehler (Details in der Webapp)" : `Fehler: ${e.message}`);
    await db
      .from("content_edits")
      .update({ status: "fehler", error: String(e.message).slice(0, 500), finished_at: new Date().toISOString() })
      .eq("id", edit.id);
  }
  return true;
}

const args = process.argv.slice(2);
if (args[0] === "--deliver") {
  const [, editId, file, summary] = args;
  const { data: edit } = await db.from("content_edits").select("*").eq("id", editId).single();
  const { data: item } = await db.from("content_items").select("*").eq("id", edit.item_id).single();
  await deliver(edit, item, path.resolve(file), summary ?? null);
} else if (args[0] === "--once") {
  if (!(await tick())) log("nichts zu tun");
} else if (args[0] === "--drain") {
  // GitHub Actions: work through the queue, then exit.
  let n = 0;
  while (n < 6 && (await tick())) n++;
  log(n ? `${n} Schnitt(e) bearbeitet` : "nichts zu tun");
} else {
  log(`Auto-Edit-Worker läuft (Jobs in ${JOBS})`);
  for (;;) {
    try {
      if (await tick()) continue;
    } catch (e) {
      log(`Fehler im Worker: ${e.message}`);
    }
    await sleep(POLL_MS);
  }
}
