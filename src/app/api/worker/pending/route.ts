import { NextResponse } from "next/server";
import { contentDb } from "@/lib/content/db";
import { githubTokenOk } from "@/lib/content/worker-auth";

/** Runner: how many cut versions are waiting (so idle runs stop early). */
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!(await githubTokenOk(req))) return new NextResponse(null, { status: 403 });
  const { count } = await contentDb().from("content_edits").select("id", { count: "exact", head: true }).eq("status", "wartet");
  return NextResponse.json({ waiting: count ?? 0 });
}
