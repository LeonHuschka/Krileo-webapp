import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { contentDb } from "@/lib/content/db";
import { fileMeta } from "@/lib/content/drive";
import { sessionFrom } from "@/lib/content/worker-auth";
import { sessionJob } from "@/lib/content/worker-jobs";

/** Runner: the cut is uploaded (fileId) – or it failed (error). */
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const editId = sessionFrom(req);
  const job = editId ? await sessionJob(editId) : null;
  if (!job) return new NextResponse(null, { status: 403 });
  const body = (await req.json()) as {
    fileId?: string;
    summary?: string;
    error?: string;
  };
  const db = contentDb();
  const now = new Date().toISOString();
  if (body.error || !body.fileId) {
    await db
      .from("content_edits")
      .update({
        status: "fehler",
        error: String(body.error ?? "Kein Ergebnis").slice(0, 500),
        finished_at: now,
      })
      .eq("id", job.edit.id);
  } else {
    const meta = await fileMeta(body.fileId);
    if (
      !job.item.drive_folder_id ||
      !meta.parents?.includes(job.item.drive_folder_id)
    ) {
      return NextResponse.json(
        { error: "Datei liegt nicht im Ordner des Videos" },
        { status: 400 },
      );
    }
    const { error } = await db
      .from("content_edits")
      .update({
        status: "fertig",
        drive_file_id: meta.id,
        name: meta.name,
        size: meta.size ? Number(meta.size) : null,
        summary: body.summary?.trim().slice(0, 600) || null,
        error: null,
        finished_at: now,
      })
      .eq("id", job.edit.id)
      .eq("status", "laeuft")
      .select("id")
      .single();
    if (error)
      return NextResponse.json(
        { error: "Version konnte nicht gesichert werden" },
        { status: 409 },
      );
  }
  revalidatePath("/social", "layout");
  return NextResponse.json({ ok: true });
}
