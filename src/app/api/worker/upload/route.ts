import { NextResponse } from "next/server";
import { appUrl } from "@/lib/content/db";
import { createUploadSession } from "@/lib/content/drive";
import { sessionFrom } from "@/lib/content/worker-auth";
import { sessionJob } from "@/lib/content/worker-jobs";

/** Runner: a resumable Drive upload into the video's folder for the finished cut. */
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const editId = sessionFrom(req);
  const job = editId ? await sessionJob(editId) : null;
  if (!job) return new NextResponse(null, { status: 403 });
  if (!job.item.drive_folder_id) return NextResponse.json({ error: "Das Video hat keinen Drive-Ordner" }, { status: 400 });
  const { size } = (await req.json()) as { size: number };
  if (!(size > 0 && size < 500 * 1024 * 1024)) return NextResponse.json({ error: "Ungültige Größe" }, { status: 400 });
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "");
  const title = job.item.title.replace(/[^\w.\-äöüÄÖÜß ]+/g, "_").replace(/\s+/g, "_").slice(0, 60);
  const url = await createUploadSession({
    name: `AUTOCUT_v${job.edit.version}_${stamp}_${title}.mp4`,
    mime: "video/mp4",
    size,
    parentId: job.item.drive_folder_id,
    origin: appUrl(),
  });
  return NextResponse.json({ url });
}
