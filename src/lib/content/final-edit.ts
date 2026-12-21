import "server-only";
import { contentDb, getItem } from "./db";
import type { ContentClient } from "./types";

type Group = { client_id: string; chat_id: number; bot_token: string };
type Message = { item_id: string; upload_key: string; message_id: number | null; done: boolean; member_label: string | null };
type Job = { id: string; title: string; status: string; cut_file_id: string | null; kind: string; memberLabel: string };
const base = "https://krileo-webapp.vercel.app";

export async function uploadAccess(key: string, itemId?: string) {
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(key)) return null;
  const db = contentDb();
  const { data: m } = await db.from("final_edit_messages")
    .select("item_id,client_id,done,final_edit_groups!inner(active)").eq("upload_key", key)
    .eq("final_edit_groups.active", true).maybeSingle();
  if (!m || (itemId && itemId !== m.item_id)) return null;
  const item = await getItem(m.item_id);
  if (!item || item.client_id !== m.client_id) return null;
  const { data: client } = await db.from("content_clients").select("*").eq("id", item.client_id).single<ContentClient>();
  if (!client) return null;
  return { item, client, done: !!item.cut_file_id, open: !m.done && !item.cut_file_id && item.status === "gedreht" };
}

export async function tgRequest(token: string, method: string, body: Record<string, unknown>) {
  if (!/^\d+:[\w-]{25,}$/.test(token)) throw new Error("Bot-Token prüfen");
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST", cache: "no-store", signal: AbortSignal.timeout(8000),
    headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  }).catch(() => null);
  const r = await res?.json().catch(() => null);
  if (method === "editMessageText" && r?.description?.includes("message is not modified")) return true;
  if (!r?.ok) throw new Error("Telegram nicht erreichbar oder keine Gruppenrechte");
  return r.result;
}

async function notify(group: Group, job: Job, m: Message) {
  const db = contentDb();
  const done = !!job.cut_file_id;
  if (m.message_id && m.done === done && m.member_label === job.memberLabel) return;
  if (!done && job.status !== "gedreht") return;
  if (done && !m.message_id) return;
  const at = new Date().toISOString();
  const stale = new Date(Date.now() - 120000).toISOString();
  const { data: claim } = await db.from("final_edit_messages").update({ claimed_at: at })
    .eq("item_id", job.id).eq("client_id", group.client_id).eq("chat_id", group.chat_id)
    .or(`claimed_at.is.null,claimed_at.lt.${stale}`).select("message_id,done,member_label").maybeSingle();
  if (!claim) return;
  let saved = false;
  try {
    if (claim.message_id && claim.done === done && claim.member_label === job.memberLabel) return;
    if (!claim.message_id && done) return;
    const url = base + "/final/" + m.upload_key;
    const text = [done ? "✅ Final Edit hochgeladen" : "🎬 Final Edit offen", job.title, "👤 Zuständig · " + job.memberLabel,
      (job.kind === "story" ? "Story" : "Reel") + " · #" + job.id.slice(0, 8)].join("\n\n");
    const response = await tgRequest(group.bot_token, claim.message_id ? "editMessageText" : "sendMessage", {
      chat_id: group.chat_id, message_id: claim.message_id ?? undefined, text, disable_notification: true,
      reply_markup: { inline_keyboard: done ? [] : [[{ text: "Final Edit hochladen", url }]] },
    });
    const { error } = await db.from("final_edit_messages").update({ message_id: claim.message_id ?? response.message_id, done, member_label: job.memberLabel, claimed_at: null })
      .eq("item_id", job.id).eq("claimed_at", at);
    if (error) throw error;
    saved = true;
  } finally {
    if (!saved) await db.from("final_edit_messages").update({ claimed_at: null }).eq("item_id", job.id).eq("claimed_at", at);
  }
}

// The cron catches uploads from every entry point and retries missed updates.
export async function syncFinalEdits(itemId?: string) {
  const db = contentDb();
  const { data: groups, error } = await db.from("final_edit_groups").select("client_id,chat_id,bot_token").eq("active", true);
  if (error) throw error;
  let changed = 0;
  for (const group of (groups ?? []) as Group[]) {
    let q = db.from("content_items").select("id,title,status,kind,cut_file_id,content_members!member_id(name,client_id),final_edit_messages(item_id,message_id,upload_key,done,member_label)")
      .eq("client_id", group.client_id).order("updated_at",{ascending:false});
    if (itemId) q = q.eq("id", itemId);
    else q = q.limit(1000);
    const { data, error: loadError } = await q;
    if (loadError) throw loadError;
    for (const row of data ?? []) {
      const member = Array.isArray(row.content_members) ? row.content_members[0] : row.content_members;
      const name = member?.client_id === group.client_id ? member.name?.trim() : null;
      const job = { ...row, memberLabel: name || "Noch nicht zugewiesen" };
      let m: Message | null = Array.isArray(job.final_edit_messages) ? job.final_edit_messages[0] : job.final_edit_messages;
      if (!m && job.status === "gedreht" && !job.cut_file_id) {
        const { data: created } = await db.from("final_edit_messages")
          .insert({ item_id: job.id, client_id: group.client_id, chat_id: group.chat_id })
          .select("item_id,message_id,upload_key,done,member_label").maybeSingle();
        m = created;
      }
      if (!m || (m.message_id && m.done === !!job.cut_file_id && m.member_label === job.memberLabel)) continue;
      if (changed >= 16) return changed;
      if (changed) await new Promise(resolve => setTimeout(resolve, 1150));
      await notify(group, job, m).catch(() => console.warn("Telegram-Abgleich fehlgeschlagen",job.id));
      changed++;
    }
  }
  return changed;
}
