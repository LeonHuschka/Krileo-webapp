import { publishFeed } from "@/lib/content/feed";
import { syncFinalEdits } from "@/lib/content/final-edit";
import { NextResponse, type NextRequest } from "next/server";
import { cronAuthorized } from "@/lib/content/cron-auth";
import { listClients } from "@/lib/content/db";
import { publishDue, refreshIgTokens, refreshMetrics } from "@/lib/content/publish";
import { finishStaleUploads } from "@/lib/content/stale";
import { dispatchIfWaiting } from "@/lib/content/dispatch";

/**
 * Every 5 minutes (pg_cron → pg_net, see Content → Einstellungen):
 * post what is due, update numbers, renew Instagram tokens, and send
 * uploads nobody marked as done to the cut (after 2 quiet hours).
 */
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(req: NextRequest) {
  if (!(await cronAuthorized(req))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const deadline = Date.now() + 280_000;
  const finished: string[] = [];
  for (const c of await listClients().catch(() => [])) finished.push(...(await finishStaleUploads(c.id).catch(() => [])));
  const telegram = syncFinalEdits().catch(() => "error");
  const feed = publishFeed(deadline).catch(()=>console.warn("Feed-Abgleich fehlgeschlagen"));
  const published = await publishDue({ deadline });
  const metrics = await refreshMetrics(deadline).catch(() => 0);
  // Tokens once an hour is plenty.
  if (new Date().getMinutes() < 5) await refreshIgTokens().catch(() => undefined);
  const autoEdit = await dispatchIfWaiting().catch(() => "error");
  await feed;
  return NextResponse.json({ finalEdits: await telegram, published, metrics, finished, autoEdit });
}
