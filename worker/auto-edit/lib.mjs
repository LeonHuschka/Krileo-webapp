// Shared by worker.mjs (Mac) and cloud.mjs (GitHub Actions).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

export const HERE = path.dirname(fileURLToPath(import.meta.url));
const CLAUDE_TIMEOUT_MS = 80 * 60_000;
export const log = (...a) => console.log(new Date().toISOString().slice(0, 19).replace("T", " "), ...a);

export const safe = (s) => (s ?? "").replace(/[^\w.\-äöüÄÖÜß ]+/g, "_").replace(/\s+/g, "_").slice(0, 60);

export function claudeBin() {
  if (process.env.CLAUDE_BIN) return process.env.CLAUDE_BIN;
  for (const p of [path.join(os.homedir(), ".local/bin/claude"), "/opt/homebrew/bin/claude", "/usr/local/bin/claude"]) {
    if (fs.existsSync(p)) return p;
  }
  return "claude";
}

export function jobText({ item, member, edit, prev, raws }) {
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

export function runClaude(cwd, prompt, logFile, extraEnv = {}) {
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
          ...extraEnv,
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

export function probe(file) {
  const j = JSON.parse(
    execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type,width,height:format=duration", "-of", "json", file]).toString(),
  );
  const v = j.streams.find((s) => s.codec_type === "video");
  return { w: v?.width, h: v?.height, audio: j.streams.some((s) => s.codec_type === "audio"), dur: Number(j.format.duration) };
}

