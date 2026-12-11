import "server-only";

import { appUrl } from "@/lib/content/db";

/**
 * Starts the autopilot for one woman without making her wait: the work runs
 * in its own function (/api/cron/autopilot, up to 5 minutes). Vercel keeps
 * this function alive until the call is handed over (waitUntil from the
 * request context, the same hook @vercel/functions uses).
 */
export function kickAutopilot(memberId: string | null | undefined, then: string[] = []): Promise<void> {
  const secret = process.env.CRON_SECRET;
  if (!memberId || !secret) return Promise.resolve();
  const call = fetch(`${appUrl()}/api/cron/autopilot`, {
    method: "POST",
    headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
    body: JSON.stringify({ memberId, then }),
  })
    .then(() => undefined)
    .catch(() => undefined);
  const ctx = (globalThis as Record<symbol, { get?: () => { waitUntil?: (p: Promise<unknown>) => void } } | undefined>)[
    Symbol.for("@vercel/request-context")
  ]?.get?.();
  ctx?.waitUntil?.(call);
  return call;
}
