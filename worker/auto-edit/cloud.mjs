#!/usr/bin/env node
/**
 * Auto-edit on GitHub Actions. Holds no keys: it proves itself to the web
 * app with the workflow's GitHub OIDC token, gets one job plus a session
 * pass, and does everything else through the web app – raw takes, the
 * Drive upload, finishing, and even Claude's API calls (the app adds the
 * key). Works through the queue (max 6 jobs), then exits.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { HERE, jobText, log, probe, runClaude } from "./lib.mjs";

const API = (process.env.WORKER_API ?? "https://krileo-webapp.vercel.app/api/worker").replace(/\/$/, "");
const JOBS = process.env.AUTO_EDIT_DIR ?? path.join(os.tmpdir(), "auto-edit-jobs");

async function oidc() {
  const url = process.env.ACTIONS_ID_TOKEN_REQUEST_URL;
  const tok = process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
  if (!url || !tok) throw new Error("Kein GitHub-OIDC (permissions: id-token: write fehlt?)");
  const res = await fetch(`${url}&audience=krileo-auto-edit`, { headers: { Authorization: `Bearer ${tok}` } });
  if (!res.ok) throw new Error(`GitHub-OIDC ${res.status}`);
  return (await res.json()).value;
}

async function call(route, session, body) {
  const res = await fetch(`${API}/${route}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(session ? { "x-worker-session": session } : { Authorization: `Bearer ${await oidc()}` }) },
    body: JSON.stringify(body ?? {}),
  });
  if (!res.ok) throw new Error(`${route}: ${res.status} ${(await res.text().catch(() => "")).slice(0, 200)}`);
  return res.json();
}

async function cut(job) {
  const { session, edit, item, raws, prev } = job;
  const dir = path.join(JOBS, item.id);
  const rawDir = path.join(dir, "raw");
  fs.mkdirSync(rawDir, { recursive: true });
  const local = [];
  for (const [i, r] of raws.entries()) {
    const ext = (path.extname(r.name ?? "") || ".mp4").toLowerCase();
    const name = `take${String(i + 1).padStart(2, "0")}${ext}`;
    log(`lade Rohvideo ${i + 1}/${raws.length}`);
    const res = await fetch(`${API}/raw/${encodeURIComponent(r.id)}`, { headers: { "x-worker-session": session } });
    if (!res.ok) throw new Error(`Rohvideo ${i + 1} laden: ${res.status}`);
    fs.writeFileSync(path.join(rawDir, name), Buffer.from(await res.arrayBuffer()));
    local.push({ local: `raw/${name}` });
  }
  // A revision builds on the previous version's folder – not available on a fresh runner,
  // so Claude rebuilds from the recipe and applies the change requests on top.
  const vdir = path.join(dir, `v${edit.version}`);
  fs.mkdirSync(path.join(vdir, "out"), { recursive: true });
  fs.writeFileSync(
    path.join(dir, "JOB.md"),
    jobText({ item, member: job.member ? { name: job.member } : null, edit, prev: prev ? { ...prev, version: prev.version } : null, raws: local }),
  );
  const prompt = [
    `Read ${path.join(HERE, "RECIPE.md")} and then JOB.md in this folder.`,
    `Cut version ${edit.version} of this reel exactly by the recipe, working in v${edit.version}/.`,
    prev ? `The folder of v${prev.version} is not here: build it again by the recipe and apply the change requests.` : "",
    `The recipe folder (tools, assets, examples) is ${HERE}.`,
    `Deliver v${edit.version}/out/final.mp4 and v${edit.version}/out/summary.txt (German, 1–2 sentences).`,
    "Nobody can answer questions: decide yourself, check your result, then stop.",
  ]
    .filter(Boolean)
    .join("\n");
  log(`Claude schneidet v${edit.version} (${item.id.slice(0, 8)}) …`);
  await runClaude(dir, prompt, path.join(vdir, "claude.log"), {
    ANTHROPIC_BASE_URL: `${API}/anthropic`,
    ANTHROPIC_API_KEY: session,
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1",
    DISABLE_TELEMETRY: "1",
  });
  const out = path.join(vdir, "out", "final.mp4");
  if (!fs.existsSync(out)) throw new Error("Claude hat kein out/final.mp4 geliefert");
  const p = probe(out);
  if (p.w !== 1080 || p.h !== 1920 || !p.audio || !(p.dur > 3)) {
    throw new Error(`Ergebnis ungültig (${p.w}x${p.h}, Ton ${p.audio ? "ja" : "nein"}, ${p.dur?.toFixed(1)} s)`);
  }
  const bytes = fs.readFileSync(out);
  const { url } = await call("upload", session, { size: bytes.length });
  const put = await fetch(url, { method: "PUT", headers: { "Content-Type": "video/mp4" }, body: bytes });
  if (!put.ok) throw new Error(`Drive-Upload ${put.status}`);
  const file = await put.json();
  const sumFile = path.join(vdir, "out", "summary.txt");
  await call("finish", session, { fileId: file.id, summary: fs.existsSync(sumFile) ? fs.readFileSync(sumFile, "utf8") : null });
  log(`v${edit.version} fertig`);
}

let n = 0;
for (; n < 6; n++) {
  const { job } = await call("claim");
  if (!job) break;
  try {
    await cut(job);
  } catch (e) {
    log("Fehler (Details in der Webapp)");
    const logFile = path.join(JOBS, job.item.id, `v${job.edit.version}`, "claude.log");
    const tail = fs.existsSync(logFile) ? fs.readFileSync(logFile, "utf8").trim().split("\n").slice(-3).join(" ").slice(0, 300) : "";
    await call("finish", job.session, { error: [e.message, tail].filter(Boolean).join(" · ") }).catch(() => undefined);
  }
}
log(n ? `${n} Schnitt(e) bearbeitet` : "nichts zu tun");
