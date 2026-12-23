import { cutReference } from "@/lib/content/cut-reference";
import { NextResponse } from "next/server";
import { contentDb } from "@/lib/content/db";
import { streamFile } from "@/lib/content/drive";
import { sessionFrom } from "@/lib/content/worker-auth";
import { sessionJob } from "@/lib/content/worker-jobs";

/** Runner: one raw take of the video it is cutting. */
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(req: Request, { params }: { params: { fileId: string } }) {
  const editId = sessionFrom(req);
  const job = editId ? await sessionJob(editId) : null;
  if (!job) return new NextResponse(null, { status: 403 });
  const { data: up } = await contentDb()
    .from("content_uploads")
    .select("id")
    .eq("item_id", job.item.id)
    .eq("kind", "raw")
    .eq("drive_file_id", params.fileId)
    .maybeSingle();
  if (!up && (await cutReference(job.edit))?.drive_file_id !== params.fileId) return new NextResponse(null, { status: 404 });
  const upstream = await streamFile(params.fileId, null);
  const headers = new Headers();
  for (const h of ["content-type", "content-length"]) {
    const v = upstream.headers.get(h);
    if (v) headers.set(h, v);
  }
  return new NextResponse(upstream.body, { status: 200, headers });
}
