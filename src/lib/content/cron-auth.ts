import "server-only";

import { contentDb } from "@/lib/content/db";

/**
 * Cron calls carry either CRON_SECRET (Vercel cron, manual calls) or the
 * secret Supabase's pg_cron job reads from its vault. That one never leaves
 * the database: the check runs there (public.check_cron_secret, migration 00033).
 */
export async function cronAuthorized(req: Request): Promise<boolean> {
  const header = req.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) return false;
  const secret = process.env.CRON_SECRET;
  if (secret && token === secret) return true;
  const { data } = await contentDb().rpc("check_cron_secret", { s: token });
  return data === true;
}
