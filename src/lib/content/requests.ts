import "server-only";
import { withNotice } from "./legal";

import { contentDb } from "@/lib/content/db";
import { addDays, localToIso, todayIn } from "@/lib/content/time";
import type { ContentClient, ContentIdea, ContentMember } from "@/lib/content/types";

async function clientById(id: string): Promise<ContentClient> {
  const { data } = await contentDb().from("content_clients").select("*").eq("id", id).single<ContentClient>();
  if (!data) throw new Error("Kunde nicht gefunden");
  return data;
}

/** First day from tomorrow on which this member has nothing to shoot yet. */
export async function nextFreeShootDay(client: ContentClient, memberId: string): Promise<string> {
  const start = addDays(todayIn(client.timezone), 1);
  const { data } = await contentDb()
    .from("content_items")
    .select("shoot_due")
    .eq("member_id", memberId)
    .eq("status", "geplant")
    .gte("shoot_due", start);
  const busy = new Set(((data ?? []) as { shoot_due: string | null }[]).map((r) => r.shoot_due));
  for (let i = 0; i < 28; i++) {
    const d = addDays(start, i);
    if (!busy.has(d)) return d;
  }
  return start;
}

/**
 * Approved idea → shoot job (the request for the member, the cut notes for the editor).
 * shootDue: when she has to film it (default: her next free day);
 * publishDay: when it goes online (default: shootDue + the client's lead days).
 */
export async function ideaToRequest(
  idea: ContentIdea,
  opts: { shootDue?: string | null; publishDay?: string | null } = {},
): Promise<string> {
  const db = contentDb();
  if (idea.item_id) return idea.item_id;
  if (!idea.member_id) throw new Error("Bitte auswählen, wer dreht");
  const client = await clientById(idea.client_id);
  const { data: member } = await db.from("content_members").select("*").eq("id", idea.member_id).single<ContentMember>();
  if (!member) throw new Error("Mitarbeiterin nicht gefunden");
  const due = opts.shootDue || (await nextFreeShootDay(client, member.id));
  const publishDay = opts.publishDay || addDays(due, Math.max(1, client.shoot_lead_days || 2));
  // The member only gets the request (1–2 sentences); older ideas fall back to their shot list.
  const legacy = idea.request ? [] : idea.shots;
  const brief = idea.request || idea.reward || idea.hook || null;
  // What makes it interesting is the editor's job; the brand checklist is shown with every job anyway.
  const notes = [
    ...idea.cutter_notes,
    ...legacy
      .filter((s) => s.who !== "member")
      .map((s) => `${s.who === "cutter" ? "Cutterin" : "Archiv"}: ${s.what}${s.text ? ` · Text: „${s.text}“` : ""}`),
  ].map((text) => ({ text, done: false }));
  const caption = idea.caption ? withNotice(idea.caption, idea.title) : null;
  const { data: item, error } = await db
    .from("content_items")
    .insert({
      client_id: client.id,
      member_id: member.id,
      kind: "reel",
      area: member.area,
      title: idea.title,
      brief,
      shots: legacy.filter((s) => s.who === "member").map((s) => s.what),
      shot_plan: legacy.length ? legacy : null,
      shoot_due: due,
      publish_at: localToIso(publishDay, client.reel_time, client.timezone),
      status: "geplant",
      inspo_url: idea.inspo_url,
      edit_notes: notes,
      caption,
      idea_id: idea.id,
    })
    .select("id")
    .single<{ id: string }>();
  if (error || !item) throw new Error(error?.message ?? "Anlegen fehlgeschlagen");
  await db.from("content_ideas").update({ status: "freigegeben", item_id: item.id }).eq("id", idea.id);
  return item.id;
}
