import "server-only";

import { contentDb } from "@/lib/content/db";
import { dispatchAutoEdit } from "@/lib/content/dispatch";
import type { ContentEdit } from "@/lib/content/types";

/** All of Claude's cut versions of one video, newest first. */
export async function loadEdits(itemId: string): Promise<ContentEdit[]> {
  const { data } = await contentDb()
    .from("content_edits")
    .select("*")
    .eq("item_id", itemId)
    .order("version", { ascending: false });
  return (data ?? []) as ContentEdit[];
}

/**
 * Queues a new cut version for the worker. The first one has no notes;
 * later ones carry what the reviewer wants changed. Does nothing while a
 * version is still waiting or being cut (unless notes add to it).
 */
export async function queueEdit(itemId: string, notes: string | null, by: string | null, manual = false): Promise<void> {
  const db = contentDb();
  const { data: item, error: readError } = await db.from("content_items")
    .select("content_clients!inner(auto_edit_enabled)").eq("id", itemId)
    .single<{ content_clients: { auto_edit_enabled: boolean } }>();
  if (readError) throw readError;
  if (!manual && !item.content_clients.auto_edit_enabled) return;
  const edits = await loadEdits(itemId);
  if (manual && edits.some(e => ["wartet", "laeuft"].includes(e.status))) throw new Error("AutoCut läuft bereits");
  const open = edits.find((e) => e.status === "wartet");
  if (open) {
    if (notes) {
      const merged = [open.notes, notes].filter(Boolean).join("\n");
      await db.from("content_edits").update({ notes: merged, requested_by: by }).eq("id", open.id).eq("status", "wartet");
    }
    return;
  }
  if (!notes && edits.some((e) => e.status === "laeuft")) return;
  const version = (edits[0]?.version ?? 0) + 1;
  const { data: added, error } = await db.from("content_edits")
    .insert({ item_id: itemId, version, notes, requested_by: by, manual_request: manual })
    .select("id").maybeSingle();
  if (error?.code === "23505" && !manual) return;
  if (error || !added) throw new Error("AutoCut konnte nicht eingereiht werden. Bitte den Auftrag aktualisieren.");
  await dispatchAutoEdit({ force: manual }).catch(() => "error");
}
