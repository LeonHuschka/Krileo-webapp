import "server-only";

import { kickAutopilot } from "@/lib/content/autopilot-kick";
import { contentDb } from "@/lib/content/db";
import { queueEdit } from "@/lib/content/edits";

/** After this long without a new file, an upload counts as done. */
const QUIET_MS = 2 * 60 * 60_000;

/**
 * A woman uploaded her clips but never tapped "fertig": once nothing new has
 * come for two hours, the job goes to the cut anyway (Claude starts cutting,
 * and the autopilot gives her the next requests).
 */
export async function finishStaleUploads(clientId: string): Promise<string[]> {
  const db = contentDb();
  const { data: open } = await db
    .from("content_items")
    .select("id, member_id, title")
    .eq("client_id", clientId)
    .eq("status", "geplant");
  const items = (open ?? []) as { id: string; member_id: string | null; title: string }[];
  if (!items.length) return [];
  const { data: ups } = await db
    .from("content_uploads")
    .select("item_id, created_at")
    .eq("kind", "raw")
    .in(
      "item_id",
      items.map((i) => i.id),
    );
  const last = new Map<string, number>();
  for (const u of (ups ?? []) as { item_id: string; created_at: string }[]) {
    last.set(u.item_id, Math.max(last.get(u.item_id) ?? 0, Date.parse(u.created_at)));
  }
  const done: string[] = [];
  for (const it of items) {
    const at = last.get(it.id);
    if (!at || Date.now() - at < QUIET_MS) continue;
    const { data: moved } = await db
      .from("content_items")
      .update({ status: "gedreht", shot_at: new Date(at).toISOString(), note_member: null })
      .eq("id", it.id)
      .eq("status", "geplant")
      .select("id");
    if (!moved?.length) continue;
    await queueEdit(it.id, null, "Automatisch nach Upload").catch(() => undefined);
    void kickAutopilot(it.member_id);
    done.push(it.title);
  }
  return done;
}
