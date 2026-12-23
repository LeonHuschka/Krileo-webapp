import { NextResponse } from "next/server";
import { contentDb } from "@/lib/content/db";
import { githubTokenOk, issueSession } from "@/lib/content/worker-auth";
import { claimNext } from "@/lib/content/worker-jobs";
import type { ContentItem } from "@/lib/content/types";

/** Runner: take the next waiting cut version (GitHub OIDC token). */
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!(await githubTokenOk(req))) return new NextResponse(null, { status: 403 });
  if (req.headers.get("x-cut-engine") !== "oase-v1") return NextResponse.json({ job: null });
  const edit = await claimNext();
  if (!edit) return NextResponse.json({ job: null });
  const db = contentDb();
  const { data: found } = await db.from("content_items").select("*").eq("id", edit.item_id).single<ContentItem>();
  if (!found) return NextResponse.json({ job: null });
  const item = found;
  const [{ data: member }, { data: raws }, { data: prev }] = await Promise.all([
    item.member_id
      ? db.from("content_members").select("name").eq("id", item.member_id).maybeSingle<{ name: string }>()
      : Promise.resolve({ data: null }),
    db.from("content_uploads").select("drive_file_id, name").eq("item_id", item.id).eq("kind", "raw").order("created_at"),
    db
      .from("content_edits")
      .select("version, summary")
      .eq("item_id", item.id)
      .eq("status", "fertig")
      .lt("version", edit.version)
      .order("version", { ascending: false })
      .limit(1),
  ]);
  return NextResponse.json(
    {
      job: {
        session: issueSession(edit.id),
        edit: { id: edit.id, version: edit.version, notes: edit.notes },
        item: {
          id: item.id,
          title: item.title,
          kind: item.kind,
          area: item.area,
          brief: item.brief,
          edit_notes: item.edit_notes,
          caption: item.caption,
          inspo_url: item.inspo_url,
        },
        member: member?.name ?? null,
        raws: (raws ?? []).map((r: { drive_file_id: string; name: string | null }) => ({ id: r.drive_file_id, name: r.name })),
        prev: prev?.[0] ?? null,
      },
    },
    { headers: { "cache-control": "no-store" } },
  );
}
