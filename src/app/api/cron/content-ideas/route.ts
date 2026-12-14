import { autopilotOn } from "@/lib/content/autopilot";
import { NextResponse, type NextRequest } from "next/server";
import { listClients } from "@/lib/content/db";
import { fillIdeas } from "@/lib/content/ideas";

/**
 * Weekly (Vercel cron, Sunday evening): Claude tops every niche of every
 * client up to three open video ideas for the coming weeks.
 */
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const out: Record<string, unknown> = {};
  for (const client of await listClients()) {
    // With the autopilot on, the agents write ideas when a woman needs them.
    if (await autopilotOn(client.id)) {
      out[client.slug] = "Autopilot";
      continue;
    }
    out[client.slug] = await fillIdeas(client, { target: 3 }).catch((e) => ({ saved: 0, errors: [String(e)] }));
  }
  return NextResponse.json(out);
}
