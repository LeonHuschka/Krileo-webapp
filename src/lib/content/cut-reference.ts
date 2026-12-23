import "server-only";
import { contentDb } from "@/lib/content/db";
import type { ContentEdit } from "@/lib/content/types";

// Resolve only finished versions belonging to this job. Explicit selection wins.
export async function cutReference(edit: ContentEdit) {
  const match =
    edit.notes?.match(/^Basis: V(\d+)\b/i) ??
    edit.notes?.match(/\b(?:Version\s*|V)(\d+)\b/i);
  let query = contentDb()
    .from("content_edits")
    .select("id, version, drive_file_id, summary")
    .eq("item_id", edit.item_id)
    .eq("status", "fertig")
    .not("drive_file_id", "is", null)
    .lt("version", edit.version);
  if (match) query = query.eq("version", Number(match[1]));
  const { data, error } = await query
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data;
}
