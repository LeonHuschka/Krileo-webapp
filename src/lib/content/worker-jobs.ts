import "server-only";

import { contentDb } from "@/lib/content/db";
import type { ContentEdit, ContentItem } from "@/lib/content/types";

const STALE_MIN = 100;

/** The cut version and its video for a session pass (only while it is being cut). */
export async function sessionJob(editId: string): Promise<{ edit: ContentEdit; item: ContentItem } | null> {
  const db = contentDb();
  const { data: edit } = await db.from("content_edits").select("*").eq("id", editId).maybeSingle<ContentEdit>();
  if (!edit || edit.status !== "laeuft") return null;
  const { data: item } = await db.from("content_items").select("*").eq("id", edit.item_id).maybeSingle<ContentItem>();
  return item ? { edit, item } : null;
}

/** Takes the oldest waiting cut version (after failing versions stuck in 'laeuft'). */
export async function claimNext(): Promise<ContentEdit | null> {
  const db = contentDb();
  await db
    .from("content_edits")
    .update({ status: "fehler", error: "Abgebrochen (Zeitüberschreitung) – bitte nochmal versuchen" })
    .eq("status", "laeuft")
    .lt("started_at", new Date(Date.now() - STALE_MIN * 60_000).toISOString());
  // Several runners claim at the same time: if another one was faster, take the next.
  const { data: next } = await db.from("content_edits").select("*").eq("status", "wartet").order("created_at").limit(8);
  for (const cand of (next ?? []) as ContentEdit[]) {
    const { data: got } = await db
      .from("content_edits")
      .update({ status: "laeuft", started_at: new Date().toISOString(), error: null })
      .eq("id", cand.id)
      .eq("status", "wartet")
      .select("*");
    if (got?.[0]) return got[0] as ContentEdit;
  }
  return null;
}
