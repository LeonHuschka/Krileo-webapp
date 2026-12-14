import { NextResponse, type NextRequest } from "next/server";
import { contentDb, listClients } from "@/lib/content/db";
import { autopilotMode, autopilotOn, refillMember, refillQueues, setAutopilot, setAutopilotMode, trendRadar, type AutopilotMode } from "@/lib/content/autopilot";
import { kickAutopilot } from "@/lib/content/autopilot-kick";
import { finishStaleUploads } from "@/lib/content/stale";
import type { ContentClient, ContentMember } from "@/lib/content/types";

/**
 * Content autopilot (lib/content/autopilot.ts).
 *  GET  – Vercel cron, every morning: fresh trend radar, then every woman
 *         is topped up to her open requests (safety net).
 *  POST – {memberId}: right after she uploaded, new requests move up for her.
 *         {memberId, dry: true}: write and check ideas, save nothing (test).
 *         {clientId, radar: true}: refresh and return the trend radar.
 *         {clientId, on: true|false}: switch the autopilot on or off.
 *         {clientId, mode: "auto"|"manuell"|"aus"}: set the mode.
 */
export const dynamic = "force-dynamic";
export const maxDuration = 300;

function authorized(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  return !!secret && req.headers.get("authorization") === `Bearer ${secret}`;
}

export async function GET(req: NextRequest) {
  if (!authorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const out: Record<string, unknown> = {};
  for (const client of await listClients()) {
    await finishStaleUploads(client.id).catch(() => []);
    await trendRadar(client, { fresh: true }).catch(() => "");
    if (!(await autopilotOn(client.id))) {
      out[client.slug] = "aus";
      continue;
    }
    const queues = await refillQueues(client);
    // Each woman gets her own run; a queue passes on to the next one when done.
    for (const [first, ...rest] of queues) void kickAutopilot(first, rest);
    out[client.slug] = queues;
  }
  return NextResponse.json(out);
}

export async function POST(req: NextRequest) {
  if (!authorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as {
    memberId?: string;
    then?: string[];
    clientId?: string;
    dry?: boolean;
    radar?: boolean;
    on?: boolean;
    mode?: AutopilotMode;
  };
  const { memberId } = body;
  if (body.clientId) {
    const { data: c } = await contentDb().from("content_clients").select("*").eq("id", body.clientId).single<ContentClient>();
    if (!c) return NextResponse.json({ error: "kein Kunde" }, { status: 404 });
    if (typeof body.on === "boolean") await setAutopilot(c.id, body.on);
    if (body.mode && ["auto", "manuell", "aus"].includes(body.mode)) await setAutopilotMode(c.id, body.mode);
    return NextResponse.json({ mode: await autopilotMode(c.id), radar: body.radar ? await trendRadar(c, { fresh: true }) : undefined });
  }
  if (!memberId) return NextResponse.json({ error: "memberId fehlt" }, { status: 400 });
  const db = contentDb();
  const { data: member } = await db.from("content_members").select("*").eq("id", memberId).eq("active", true).maybeSingle<ContentMember>();
  if (!member) return NextResponse.json({ error: "unbekannt" }, { status: 404 });
  const { data: client } = await db.from("content_clients").select("*").eq("id", member.client_id).single<ContentClient>();
  if (!client) return NextResponse.json({ error: "kein Kunde" }, { status: 404 });
  const res = await refillMember(client, member, { dry: body.dry === true });
  const [next, ...rest] = body.then ?? [];
  if (next && !body.dry) void kickAutopilot(next, rest);
  return NextResponse.json(res);
}
