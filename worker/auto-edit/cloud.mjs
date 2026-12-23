#!/usr/bin/env node
// GitHub OIDC authenticates the runner. No media or prompts in public logs.
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs";
import { pipeline } from "node:stream/promises";
import os from "node:os";
import path from "node:path";
import { HERE, log, probe } from "./lib.mjs";

const API = (
  process.env.WORKER_API ?? "https://krileo-webapp.vercel.app/api/worker"
).replace(/\/$/, "");
const JOBS =
  process.env.AUTO_EDIT_DIR ?? path.join(os.tmpdir(), "auto-edit-jobs");

async function oidc() {
  const url = process.env.ACTIONS_ID_TOKEN_REQUEST_URL;
  const tok = process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
  if (!url || !tok)
    throw new Error("Kein GitHub-OIDC (permissions: id-token: write fehlt?)");
  const res = await fetch(`${url}&audience=krileo-auto-edit`, {
    headers: { Authorization: `Bearer ${tok}` },
  });
  if (!res.ok) throw new Error(`GitHub-OIDC ${res.status}`);
  return (await res.json()).value;
}

async function call(route, session, body) {
  const res = await fetch(`${API}/${route}`, {
    method: "POST",
    headers: {
      "x-cut-engine": "oase-v1",
      "Content-Type": "application/json",
      ...(session
        ? { "x-worker-session": session }
        : { Authorization: `Bearer ${await oidc()}` }),
    },
    body: JSON.stringify(body ?? {}),
  });
  if (!res.ok)
    throw new Error(
      `${route}: ${res.status} ${(await res.text().catch(() => "")).slice(0, 200)}`,
    );
  return res.json();
}

async function cut(job) {
  const { session, edit, raws } = job;
  const dir = path.join(JOBS, edit.id);
  const rawDir = path.join(dir, "raw");
  fs.mkdirSync(rawDir, { recursive: true });
  if (!raws.length) throw Error("Keine Rohvideos");
  for (const [i, r] of raws.entries()) {
    const ext = (path.extname(r.name ?? "") || ".mp4").toLowerCase();
    const name = `take${String(i + 1).padStart(2, "0")}${ext}`;
    log(`lade Rohvideo ${i + 1}/${raws.length}`);
    const res = await fetch(`${API}/raw/${encodeURIComponent(r.id)}`, {
      headers: { "x-worker-session": session },
    });
    if (!res.ok) throw new Error(`Rohvideo ${i + 1} laden: ${res.status}`);
    await pipeline(res.body, fs.createWriteStream(path.join(rawDir, name)));
  }
  async function tool(script, ...args) {
    try {
      await promisify(execFile)(
        process.env.WHISPER_PYTHON || "python3",
        [path.join(HERE, "tools", script), ...args],
        { cwd: dir, timeout: 1800000, maxBuffer: 8 * 1024 * 1024 },
      );
    } catch (e) {
      // No raw output, file names or session credentials in public Actions logs.
      const last = (e.stderr || "").trim().split("\n").at(-1) || "";
      const location = Array.from(
        (e.stderr || "").matchAll(/File ".*?([a-zA-Z0-9_]+\.py)", line (\d+)/g),
      )
        .slice(-3)
        .map((m) => m[1] + ":" + m[2])
        .join(" / ");
      const kind =
        last.split(":")[0].match(/^[a-zA-Z]+Error$/)?.[0] ||
        "Verarbeitung fehlgeschlagen";
      throw Error(script + " · " + kind + " " + location);
    }
  }
  if (job.prev?.id && edit.notes) {
    const response = await fetch(
      API + "/raw/" + encodeURIComponent(job.prev.id),
      { headers: { "x-worker-session": session } },
    );
    if (!response.ok || !response.body)
      throw Error("Ausgangsversion konnte nicht geladen werden");
    await pipeline(
      response.body,
      fs.createWriteStream(path.join(dir, "reference.mp4")),
    );
  }
  const silent =
    /Bildmontage ohne Sprache/i.test(edit.notes || "") ||
    (/Bildmontage|ohne Sprache/i.test(job.prev?.summary || "") &&
      !/mit (?:Stimme|Sprache|Tonspur)/i.test(edit.notes || ""));
  if (silent) {
    const takes = fs
      .readdirSync(rawDir)
      .sort()
      .map((file) => ({ file, words: [], text: "" }));
    fs.writeFileSync(
      path.join(dir, "words.json"),
      JSON.stringify({ ...takes }),
    );
  } else
    await tool(
      "transcribe.py",
      rawDir,
      path.join(dir, "words.json"),
      "Hi Schätzle, Balance Oase, Metzingen, Head Spa, " + (job.member || ""),
    );
  await tool("prepare.py", dir);
  const prepared = JSON.parse(
    fs.readFileSync(path.join(dir, "input.json"), "utf8"),
  );
  const { words, frames, montage, reference } = prepared;
  log("Schnittplanung");
  const { plan, cost, input, output, model, timing } = await call(
    "plan",
    session,
    {
      words,
      frames,
      reference,
      photoKeys: Object.keys(
        JSON.parse(
          fs.readFileSync(path.join(HERE, "tools/photos.json"), "utf8"),
        ),
      ),
      restoreTiming: true,
      sourceIds: raws.map((r) => r.id),
      montage,
    },
  );
  if (timing) {
    fs.writeFileSync(
      path.join(dir, "input.json"),
      JSON.stringify({ ...prepared, words: timing }),
    );
  }
  fs.writeFileSync(
    path.join(dir, "plan.json"),
    JSON.stringify({ ...plan, member: job.member || "Balance Oase" }),
  );
  const out = path.join(dir, "final.mp4");
  log("Render");
  await tool("render.py", dir, out);
  if (!fs.existsSync(out)) throw Error("Keine Videodatei erzeugt");
  const p = probe(out);
  if (p.w !== 1080 || p.h !== 1920 || !p.audio || !(p.dur > 3)) {
    throw new Error(
      `Ergebnis ungültig (${p.w}x${p.h}, Ton ${p.audio ? "ja" : "nein"}, ${p.dur?.toFixed(1)} s)`,
    );
  }
  const bytes = fs.readFileSync(out);
  const { url } = await call("upload", session, { size: bytes.length });
  const put = await fetch(url, {
    method: "PUT",
    headers: { "Content-Type": "video/mp4" },
    body: bytes,
  });
  if (!put.ok) throw new Error(`Drive-Upload ${put.status}`);
  const file = await put.json();
  const report = fs.readFileSync(path.join(dir, "render.txt"), "utf8");
  const summary = `${model} · ${cost.toFixed(5)} USD geschätzt · ${input}/${output} Tokens · ${p.dur.toFixed(1)} s · ${report} · ${plan.summary}`;
  await call("finish", session, { fileId: file.id, summary });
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
    await call("finish", job.session, { error: e.message.slice(0, 350) }).catch(
      () => undefined,
    );
    process.exitCode = 1;
  } finally {
    fs.rmSync(path.join(JOBS, job.edit.id), { recursive: true, force: true });
  }
}
log(n ? `${n} Schnitt(e) bearbeitet` : "nichts zu tun");
