import "server-only";

import { contentDb } from "@/lib/content/db";

/**
 * Starts the Auto-Edit workflow on GitHub right away. GitHub runs the
 * "every 10 minutes" schedule of a quiet repo only every few hours, so the
 * web app asks for a run itself whenever a cut is waiting.
 * Needs GITHUB_DISPATCH_TOKEN (fine-grained token for this repo, Actions: write).
 */
const REPO = "LeonHuschka/Krileo-webapp";
const WORKFLOW = "auto-edit.yml";
const KV = "autoedit-dispatch";
/** One request is enough: a run works off the whole queue. */
const GAP_MS = 8 * 60_000;

export async function dispatchAutoEdit(opts: { force?: boolean } = {}): Promise<"started" | "recent" | "no-token" | "error"> {
  const token = process.env.GITHUB_DISPATCH_TOKEN;
  if (!token) return "no-token";
  const db = contentDb();
  const { data } = await db.from("content_integrations").select("config").eq("id", KV).maybeSingle<{ config: { at?: number } }>();
  if (!opts.force && data?.config?.at && Date.now() - data.config.at < GAP_MS) return "recent";
  const res = await fetch(`https://api.github.com/repos/${REPO}/actions/workflows/${WORKFLOW}/dispatches`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ ref: "main" }),
  }).catch(() => null);
  if (!res || res.status !== 204) return "error";
  await db.from("content_integrations").upsert({ id: KV, config: { at: Date.now() }, updated_at: new Date().toISOString() });
  return "started";
}

/** Safety net (every 5 minutes): cuts waiting longer than 3 minutes get a run. */
export async function dispatchIfWaiting(): Promise<string> {
  const { count } = await contentDb()
    .from("content_edits")
    .select("id", { count: "exact", head: true })
    .eq("status", "wartet")
    .lt("created_at", new Date(Date.now() - 3 * 60_000).toISOString());
  if (!count) return "nichts wartet";
  return dispatchAutoEdit();
}
