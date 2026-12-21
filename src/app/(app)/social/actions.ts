"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isRedirectError } from "next/dist/client/components/redirect";
import { contentDb, getItem, newToken, requireAdmin } from "@/lib/content/db";
import { disconnectDrive, ensureRootFolder, shareFolder } from "@/lib/content/drive";
import { queueEdit } from "@/lib/content/edits";
import { connectWithToken } from "@/lib/content/instagram";
import { autofill, itemFromFormat } from "@/lib/content/planning";
import { loadIgConnection, igIntegrationId, publishDue, saveIgConnection } from "@/lib/content/publish";
import { localToIso, todayIn } from "@/lib/content/time";
import { addReelByUrl, rateNew, scrapeClient } from "@/lib/content/research";
import { englishNotes, fillIdeas, ideaFromText, rewriteIdea } from "@/lib/content/ideas";
import { ideaToRequest } from "@/lib/content/requests";
import { autopilotMode, dueNextWeek, refillQueues, setAutopilotMode, type AutopilotMode } from "@/lib/content/autopilot";
import { kickAutopilot } from "@/lib/content/autopilot-kick";
import { guideEmbed } from "@/lib/content/team-guide";
import { embedUrl } from "@/components/content/reel";
import type {
  ContentClient,
  ContentFormat,
  ContentIdea,
  ContentInspo,
  ContentItem,
  ContentKind,
  ContentMember,
  NicheAnchor,
  NicheFrame,
} from "@/lib/content/types";

export type ActionResult = { error?: string };

/**
 * Errors thrown in server actions lose their message in production, so
 * every action returns it instead; <ActionForm> shows it as a toast.
 * redirect() still has to propagate.
 */
async function run(fn: () => Promise<void>): Promise<ActionResult> {
  try {
    await fn();
    return {};
  } catch (err) {
    if (isRedirectError(err)) throw err;
    return { error: err instanceof Error ? err.message : "Unbekannter Fehler" };
  }
}

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const strOrNull = (fd: FormData, k: string) => str(fd, k) || null;
const lines = (s: string) =>
  s
    .split("\n")
    .map((l) => l.replace(/^\s*(\d+[.)]|[-•*])\s*/, "").trim())
    .filter(Boolean);

async function clientById(id: string): Promise<ContentClient> {
  const { data } = await contentDb().from("content_clients").select("*").eq("id", id).single<ContentClient>();
  if (!data) throw new Error("Kunde nicht gefunden");
  return data;
}

function refresh() {
  revalidatePath("/social", "layout");
}

// ── Clients ───────────────────────────────────────────────────────────

export async function createContentClient(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await requireAdmin();
    const name = str(fd, "name");
    if (!name) throw new Error("Name fehlt");
    const slug = name.toLowerCase().normalize("NFKD").replace(/[^\w]+/g, "-").replace(/^-|-$/g, "");
    const { error } = await contentDb().from("content_clients").insert({ name, slug, va_token: newToken() });
    if (error) throw new Error(error.message);
    refresh();
    redirect("/social/einstellungen");
  });
}

export async function updateClientSettings(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await requireAdmin();
    const client = await clientById(str(fd, "client_id"));
    const vaEmail = strOrNull(fd, "va_email");
    const patch = {
      ig_username: strOrNull(fd, "ig_username")?.replace(/^@/, "") ?? null,
      va_email: vaEmail,
      reel_time: str(fd, "reel_time") || "18:00",
      story_time: str(fd, "story_time") || client.story_time,
      second_reel_time: client.second_reel_time ? str(fd,"second_reel_time") || client.second_reel_time : null,
      shoot_lead_days: Math.max(0, Math.min(14, Number(str(fd, "shoot_lead_days")) || 3)),
      coordinator_phone: strOrNull(fd, "coordinator_phone"),
    };
    if (patch.second_reel_time && patch.second_reel_time >= patch.reel_time)
      throw new Error("Die erste Reel-Uhrzeit muss vor der zweiten liegen.");
    const {error} = await contentDb().from("content_clients").update(patch).eq("id", client.id);
    if (error) throw new Error("Zeiten konnten nicht gespeichert werden.");
    if (vaEmail && vaEmail !== client.va_email && client.drive_root_id) {
      await shareFolder(client.drive_root_id, vaEmail);
    }
    refresh();
  });
}

export async function newVaLink(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await requireAdmin();
    await contentDb().from("content_clients").update({ va_token: newToken() }).eq("id", str(fd, "client_id"));
    refresh();
  });
}

export async function createDriveRoot(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await requireAdmin();
    const client = await clientById(str(fd, "client_id"));
    await ensureRootFolder(client);
    refresh();
  });
}

export async function disconnectDriveAction(): Promise<ActionResult> {
  return run(async () => {
    await requireAdmin();
    await disconnectDrive();
    refresh();
  });
}

export async function connectInstagram(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await requireAdmin();
    const client = await clientById(str(fd, "client_id"));
    const handle = str(fd, "ig_username") || client.ig_username || "";
    const conn = await connectWithToken(str(fd, "token"), handle, str(fd, "account_id") || undefined);
    await saveIgConnection(client.id, conn);
    await contentDb().from("content_clients").update({ ig_username: conn.username }).eq("id", client.id);
    refresh();
  });
}

export async function disconnectInstagram(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await requireAdmin();
    await contentDb().from("content_integrations").delete().eq("id", igIntegrationId(str(fd, "client_id")));
    refresh();
  });
}

// ── Team ──────────────────────────────────────────────────────────────

export async function saveMember(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await requireAdmin();
    const id = str(fd, "id");
    const row = {
      name: str(fd, "name"),
      area: str(fd, "area"),
      phone: strOrNull(fd, "phone"),
      position: Number(str(fd, "position")) || 0,
    };
    if (!row.name || !row.area) throw new Error("Name und Bereich ausfüllen");
    const db = contentDb();
    if (id) await db.from("content_members").update(row).eq("id", id);
    else await db.from("content_members").insert({ ...row, client_id: str(fd, "client_id"), token: newToken() });
    refresh();
  });
}

export async function toggleMember(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await requireAdmin();
    await contentDb().from("content_members").update({ active: str(fd, "active") === "true" }).eq("id", str(fd, "id"));
    refresh();
  });
}

export async function newMemberLink(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await requireAdmin();
    await contentDb().from("content_members").update({ token: newToken() }).eq("id", str(fd, "id"));
    refresh();
  });
}

// ── Formats ───────────────────────────────────────────────────────────

export async function saveFormat(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await requireAdmin();
    const id = str(fd, "id");
    const row = {
      name: str(fd, "name"),
      kind: (str(fd, "kind") === "story" ? "story" : "reel") as ContentKind,
      area: strOrNull(fd, "area"),
      description: strOrNull(fd, "description"),
      shots: lines(str(fd, "shots")),
      tips: strOrNull(fd, "tips"),
      example_url: strOrNull(fd, "example_url"),
      active: str(fd, "active") !== "false",
    };
    if (!row.name) throw new Error("Name fehlt");
    const db = contentDb();
    if (id) await db.from("content_formats").update(row).eq("id", id);
    else await db.from("content_formats").insert({ ...row, client_id: str(fd, "client_id") });
    refresh();
  });
}

export async function deleteFormat(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await requireAdmin();
    await contentDb().from("content_formats").delete().eq("id", str(fd, "id"));
    refresh();
  });
}

// ── Planning ──────────────────────────────────────────────────────────

export async function autofillAction(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await requireAdmin();
    const client = await clientById(str(fd, "client_id"));
    await autofill(client, Number(str(fd, "days")) || 7, str(fd, "start") || undefined);
    refresh();
  });
}

export async function createItem(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await requireAdmin();
    const client = await clientById(str(fd, "client_id"));
    const kind = (str(fd, "kind") === "story" ? "story" : "reel") as ContentKind;
    const day = str(fd, "day") || todayIn(client.timezone);
    const publishAt = localToIso(day, kind === "reel" ? client.reel_time : client.story_time, client.timezone);
    const memberId = strOrNull(fd, "member_id");
    let member: ContentMember | null = null;
    if (memberId) {
      const { data: m } = await contentDb().from("content_members").select("*").eq("id", memberId).maybeSingle<ContentMember>();
      member = m ?? null;
    }
    const row = itemFromFormat(client, member, null, kind, day, publishAt);
    // Planned from the team calendar: the clicked day is her shoot deadline.
    const shootDue = strOrNull(fd, "shoot_due");
    if (shootDue) row.shoot_due = shootDue;
    const { data, error } = await contentDb()
      .from("content_items")
      .insert(row)
      .select("id")
      .single<{ id: string }>();
    if (error || !data) throw new Error(error?.message ?? "Anlegen fehlgeschlagen");
    refresh();
    redirect(`/social/video/${data.id}`);
  });
}

/**
 * Saves the fields a form actually sends (the video page has separate
 * forms for the shoot job and for caption & posting).
 */
export async function saveItem(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await requireAdmin();
    const item = await getItem(str(fd, "id"));
    if (!item) throw new Error("Video nicht gefunden");
    const client = await clientById(item.client_id);
    const db = contentDb();
    const has = (k: string) => fd.has(k);
    const patch: Partial<ContentItem> = {};

    if (has("title")) patch.title = str(fd, "title") || item.title;
    if (has("brief")) patch.brief = strOrNull(fd, "brief");
    if (has("kind")) patch.kind = str(fd, "kind") === "story" ? "story" : "reel";
    if (has("area")) patch.area = strOrNull(fd, "area");
    if (has("shoot_due")) patch.shoot_due = strOrNull(fd, "shoot_due");
    if (has("shots")) patch.shots = lines(str(fd, "shots"));

    if (has("member_id")) {
      const memberId = strOrNull(fd, "member_id");
      patch.member_id = memberId;
      if (memberId && memberId !== item.member_id && !patch.area) {
        const { data: m } = await db.from("content_members").select("*").eq("id", memberId).maybeSingle<ContentMember>();
        patch.area = m?.area ?? item.area;
      }
    }

    // Picking a format fills empty fields from it.
    if (has("format_id")) {
      const formatId = strOrNull(fd, "format_id");
      patch.format_id = formatId;
      if (formatId && formatId !== item.format_id) {
        const { data: f } = await db.from("content_formats").select("*").eq("id", formatId).maybeSingle<ContentFormat>();
        if (f) {
          if (!(patch.shots ?? item.shots).length || item.format_id) patch.shots = f.shots;
          if (!(patch.brief ?? item.brief) || item.format_id) patch.brief = f.description;
          if ((patch.title ?? item.title) === item.title) patch.title = f.name;
        }
      }
    }

    // Edit notes for the editor, one per line; German lines are put into English.
    if (has("edit_notes")) {
      const texts = await englishNotes(lines(str(fd, "edit_notes")));
      const old = item.edit_notes ?? [];
      patch.edit_notes = texts.map((text) => ({ text, done: old.find((n) => n.text === text)?.done ?? false }));
    }
    if (has("inspo_url")) {
      const inspo = strOrNull(fd, "inspo_url");
      if (inspo && inspo !== item.inspo_url && !embedUrl(inspo))
        throw new Error("Vorbild: bitte einen Instagram-Reel- oder TikTok-Video-Link einfügen");
      patch.inspo_url = inspo;
    }

    if (has("publish_day")) {
      const day = str(fd, "publish_day");
      const time = str(fd, "publish_time");
      const kind = patch.kind ?? item.kind;
      patch.publish_at = day
        ? localToIso(day, time || (kind === "story" ? client.story_time : client.reel_time), client.timezone)
        : null;
    }
    if (has("caption")) {
      // Browsers send textarea line breaks as \r\n; store and compare them as \n.
      const nl = (t: string | null) => t?.replace(/\r\n/g, "\n") ?? null;
      const caption = nl(strOrNull(fd, "caption"));
      patch.caption = caption;
      // A changed caption must be checked again.
      patch.legal_checked = caption === nl(item.caption) ? item.legal_checked : false;
    }

    if (Object.keys(patch).length) {
      const { error } = await db.from("content_items").update(patch).eq("id", item.id);
      if (error) throw new Error(error.message);
    }
    refresh();
  });
}

export async function approveItem(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await requireAdmin();
    const item = await getItem(str(fd, "id"));
    if (!item) throw new Error("Video nicht gefunden");
    if (!item.cut_file_id) throw new Error("Es gibt noch keinen fertigen Schnitt");
    if (!item.publish_at) throw new Error("Bitte erst Datum und Uhrzeit setzen");
    if (item.kind === "reel" && !item.caption) throw new Error("Bitte erst eine Caption schreiben und speichern");
    if (str(fd, "legal_ok") !== "on") throw new Error("Bitte bestätigen, dass die Formulierungen geprüft sind");
    await contentDb()
      .from("content_items")
      .update({
        status: "eingeplant",
        legal_checked: true,
        approved_at: new Date().toISOString(),
        publish_state: null,
        publish_error: null,
        publish_attempts: 0,
        ig_container_id: null,
      })
      .eq("id", item.id);
    refresh();
  });
}

export async function unscheduleItem(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await requireAdmin();
    await contentDb()
      .from("content_items")
      .update({ status: "freigabe", publish_state: null, publish_error: null, ig_container_id: null })
      .eq("id", str(fd, "id"))
      .in("status", ["eingeplant", "fehler"]);
    refresh();
  });
}

export async function sendBackToVa(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const admin = await requireAdmin();
    const note = str(fd, "note");
    if (!note) throw new Error("Bitte kurz schreiben, was geändert werden soll");
    await contentDb()
      .from("content_items")
      .update({ status: "gedreht", note_va: note, legal_checked: false })
      .eq("id", str(fd, "id"));
    // Claude cuts a new version with the same note.
    await queueEdit(str(fd, "id"), note, admin.email);
    refresh();
  });
}

export async function requestReshoot(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await requireAdmin();
    const note = str(fd, "note");
    if (!note) throw new Error("Bitte kurz schreiben, was nochmal gedreht werden soll");
    await contentDb()
      .from("content_items")
      .update({
        status: "geplant",
        note_member: note,
        shoot_due: strOrNull(fd, "shoot_due") ?? todayIn(),
        legal_checked: false,
      })
      .eq("id", str(fd, "id"));
    refresh();
  });
}

export async function publishNow(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await requireAdmin();
    const item = await getItem(str(fd, "id"));
    if (!item || item.status !== "eingeplant") throw new Error("Nur freigegebene Videos können gepostet werden");
    await contentDb().from("content_items").update({ publish_at: new Date().toISOString() }).eq("id", item.id);
    await publishDue({ deadline: Date.now() + 55_000, itemId: item.id });
    refresh();
  });
}

export async function retryItem(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await requireAdmin();
    await contentDb()
      .from("content_items")
      .update({ status: "eingeplant", publish_state: null, publish_error: null, publish_attempts: 0, ig_container_id: null })
      .eq("id", str(fd, "id"))
      .eq("status", "fehler");
    refresh();
  });
}

export async function markPublished(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await requireAdmin();
    await contentDb()
      .from("content_items")
      .update({
        status: "veroeffentlicht",
        publish_state: "done",
        publish_error: null,
        ig_permalink: strOrNull(fd, "permalink"),
        published_at: new Date().toISOString(),
      })
      .eq("id", str(fd, "id"));
    refresh();
  });
}

export async function deleteItem(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await requireAdmin();
    const item = await getItem(str(fd, "id"));
    if (item && ["veroeffentlicht"].includes(item.status)) throw new Error("Veröffentlichte Videos bleiben für die Auswertung");
    await contentDb().from("content_items").delete().eq("id", str(fd, "id"));
    refresh();
    redirect("/social/planung");
  });
}

// ── Leads ─────────────────────────────────────────────────────────────

export async function addLeadAdmin(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await requireAdmin();
    const amount = Number(str(fd, "amount").replace(",", "."));
    await contentDb().from("content_leads").insert({
      client_id: str(fd, "client_id"),
      member_id: strOrNull(fd, "member_id"),
      item_id: strOrNull(fd, "item_id"),
      area: strOrNull(fd, "area"),
      source: str(fd, "source") || "instagram",
      service: strOrNull(fd, "service"),
      amount: Number.isFinite(amount) && amount > 0 ? amount : null,
      paying: str(fd, "paying") !== "false",
      lead_date: str(fd, "lead_date") || todayIn(),
    });
    refresh();
  });
}

export async function deleteLead(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await requireAdmin();
    await contentDb().from("content_leads").delete().eq("id", str(fd, "id"));
    refresh();
  });
}

// ── Research settings ─────────────────────────────────────────────────

export async function saveResearchSettings(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await requireAdmin();
    const hashtags = str(fd, "hashtags")
      .split(/[\s,]+/)
      .map((h) => h.replace(/^#/, "").trim().toLowerCase())
      .filter(Boolean)
      .slice(0, 20);
    await contentDb()
      .from("content_clients")
      .update({ research_brief: strOrNull(fd, "research_brief"), research_hashtags: hashtags })
      .eq("id", str(fd, "client_id"));
    refresh();
  });
}

export async function addWatchAccount(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await requireAdmin();
    const names = str(fd, "usernames")
      .split(/[\s,]+/)
      .map((u) =>
        u
          .replace(/^https?:\/\/(www\.)?instagram\.com\//i, "")
          .replace(/^@/, "")
          .replace(/\/.*$/, "")
          .trim()
          .toLowerCase(),
      )
      .filter((u) => /^[a-z0-9._]{1,30}$/.test(u));
    if (!names.length) throw new Error("Bitte Instagram-Namen eingeben (z. B. @beispiel)");
    const clientId = str(fd, "client_id");
    const { error } = await contentDb()
      .from("content_watch_accounts")
      .upsert(
        names.map((username) => ({ client_id: clientId, username, note: strOrNull(fd, "note") })),
        { onConflict: "client_id,username", ignoreDuplicates: true },
      );
    if (error) throw new Error(error.message);
    refresh();
  });
}

export async function toggleWatchAccount(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await requireAdmin();
    await contentDb()
      .from("content_watch_accounts")
      .update({ active: str(fd, "active") === "true" })
      .eq("id", str(fd, "id"));
    refresh();
  });
}

export async function deleteWatchAccount(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await requireAdmin();
    await contentDb().from("content_watch_accounts").delete().eq("id", str(fd, "id"));
    refresh();
  });
}

// ── Posting planner ───────────────────────────────────────────────────

/** Put a cut on the calendar (and optionally approve it right away). */
export async function planPost(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await requireAdmin();
    const item = await getItem(str(fd, "id"));
    if (!item) throw new Error("Video nicht gefunden");
    if (item.status === "veroeffentlicht") throw new Error("Schon gepostet");
    const client = await clientById(item.client_id);
    const day = str(fd, "day");
    const time = str(fd, "time") || (item.kind === "story" ? client.story_time : client.reel_time);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error("Bitte einen Tag wählen");
    const caption = fd.has("caption") ? strOrNull(fd, "caption") : item.caption;
    const approve = str(fd, "approve") === "1";
    const patch: Record<string, unknown> = {
      publish_at: localToIso(day, time, client.timezone),
      slot_selected: true, share_to_feed:fd.get("share") === "on", trial_reel:fd.get("trial")==="on",
      caption,
      legal_checked: caption === item.caption ? item.legal_checked : false,
    };
    if(item.publish_state || !["freigabe","eingeplant","fehler"].includes(item.status)) throw new Error("Dieser Beitrag kann gerade nicht geändert werden");
    if((caption?.length??0)>2200) throw new Error("Caption zu lang");
    if(approve && Date.parse(String(patch.publish_at))<=Date.now()) throw new Error("Bitte eine zukünftige Uhrzeit wählen");
    if (approve) {
      if(!await loadIgConnection(client.id)) throw new Error("Bitte Instagram zuerst verbinden");
      if (!item.cut_file_id) throw new Error("Es gibt noch keinen fertigen Schnitt");
      if (item.kind === "reel" && !caption) throw new Error("Bitte eine Caption schreiben");
      if (str(fd, "legal_ok") !== "on") throw new Error("Bitte bestätigen, dass die Formulierungen geprüft sind");
      Object.assign(patch, {
        status: "eingeplant",
        legal_checked: true,
        approved_at: new Date().toISOString(),
        publish_state: null,
        publish_error: null,
        publish_attempts: 0,
        ig_container_id: null,
      });
    } else if (item.status === "eingeplant" && patch.legal_checked === false) {
      // Caption changed after approval: back to review.
      patch.status = "freigabe";
    }
    const {error}=await contentDb().from("content_items").update(patch).eq("id",item.id).eq("status",item.status).is("publish_state",null).select("id").single();
    if(error) throw new Error("Bitte den Kalender neu laden");
    refresh();
  });
}

/** Take a post off the calendar (back to the ready pile). */
export async function unplanPost(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await requireAdmin();
    await contentDb()
      .from("content_items")
      .update({ status: "freigabe", slot_selected:false, publish_at:null, publish_state: null, publish_error: null, ig_container_id: null })
      .eq("id", str(fd, "id")).is("publish_state",null)
      .in("status", ["eingeplant", "fehler", "freigabe"]);
    refresh();
  });
}

/** "Freie Zeiten füllen": many cuts onto free slots at once (as drafts, approval per post). */
export async function fillSlots(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await requireAdmin();
    const list = JSON.parse(str(fd, "assignments") || "[]") as { id: string; iso: string }[];
    const db = contentDb();
    for (const a of list.slice(0, 60)) {
      if (!/^[0-9a-f-]{36}$/.test(a.id) || Number.isNaN(Date.parse(a.iso))) continue;
      await db.from("content_items").update({ slot_selected:true, publish_at: new Date(a.iso).toISOString() }).eq("id", a.id).eq("status", "freigabe");
    }
    refresh();
  });
}

// ── Research ──────────────────────────────────────────────────────────

export async function researchNow(fd: FormData): Promise<ActionResult & { found?: number }> {
  try {
    await requireAdmin();
    const client = await clientById(str(fd, "client_id"));
    const deadline = Date.now() + 280_000;
    const { found, errors } = await scrapeClient(client, deadline);
    await rateNew(client, deadline);
    refresh();
    if (errors.length && !found) return { error: errors[0] };
    return { found };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Research fehlgeschlagen" };
  }
}

export async function rateNowAction(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await requireAdmin();
    const client = await clientById(str(fd, "client_id"));
    if (!process.env.ANTHROPIC_API_KEY) throw new Error("ANTHROPIC_API_KEY fehlt – KI-Bewertung ist aus");
    await rateNew(client, Date.now() + 280_000);
    refresh();
  });
}

export async function addInspoLink(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await requireAdmin();
    const client = await clientById(str(fd, "client_id"));
    const id = await addReelByUrl(client, str(fd, "url"));
    await rateNew(client, Date.now() + 120_000, 3);
    refresh();
    if (id) redirect(`/social/research/${id}`);
  });
}

export async function setInspoStatus(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await requireAdmin();
    const status = str(fd, "status");
    if (!["neu", "gemerkt", "verworfen"].includes(status)) throw new Error("Ungültiger Status");
    await contentDb().from("content_inspo").update({ status }).eq("id", str(fd, "id")).neq("status", "request");
    refresh();
  });
}

/** Inspo + own idea → a shoot request for one team member. */
export async function createRequest(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await requireAdmin();
    const db = contentDb();
    const { data: inspo } = await db.from("content_inspo").select("*").eq("id", str(fd, "inspo_id")).maybeSingle<ContentInspo>();
    if (!inspo) throw new Error("Reel nicht gefunden");
    const client = await clientById(inspo.client_id);
    const memberId = strOrNull(fd, "member_id");
    if (!memberId) throw new Error("Bitte auswählen, wer dreht");
    const { data: member } = await db.from("content_members").select("*").eq("id", memberId).single<ContentMember>();
    const kind = (str(fd, "kind") === "story" ? "story" : "reel") as ContentKind;
    const shootDue = str(fd, "shoot_due") || todayIn(client.timezone);
    const publishDay = str(fd, "publish_day") || shootDue;
    const notes = lines(str(fd, "edit_notes")).map((text) => ({ text, done: false }));
    const { data: item, error } = await db
      .from("content_items")
      .insert({
        client_id: client.id,
        member_id: memberId,
        format_id: strOrNull(fd, "format_id"),
        kind,
        area: member?.area ?? inspo.ai_area,
        title: str(fd, "title") || inspo.ai_format || "Neues Video",
        brief: strOrNull(fd, "brief"),
        shots: lines(str(fd, "shots")),
        shoot_due: shootDue,
        publish_at: localToIso(publishDay, kind === "reel" ? client.reel_time : client.story_time, client.timezone),
        status: "geplant",
        inspo_id: inspo.id,
        inspo_url: inspo.url,
        edit_notes: notes,
      })
      .select("id")
      .single<{ id: string }>();
    if (error || !item) throw new Error(error?.message ?? "Anlegen fehlgeschlagen");
    await db
      .from("content_inspo")
      .update({ status: "request", item_id: item.id, idea: strOrNull(fd, "brief") })
      .eq("id", inspo.id);
    refresh();
    redirect(`/social/planung?p=${memberId}`);
  });
}

// ── Niches ────────────────────────────────────────────────────────────

/** "32,3 Mio", "594K", "5.411", "1.2M" → number; empty → null. */
function count(raw: string): number | null {
  const s = raw.toLowerCase().replace(/\s/g, "");
  if (!s) return null;
  const factor = /mio|m$/.test(s) ? 1e6 : /k$|tsd/.test(s) ? 1e3 : 1;
  const digits = s.replace(/[^\d.,]/g, "");
  // Plain counts use dots/commas as thousands separators ("5.411");
  // with a unit they are decimals ("32,3 Mio", "1.2M").
  let d = digits.replace(/[.,]/g, "");
  if (factor > 1) {
    d = digits.includes(",")
      ? digits.replace(/\./g, "").replace(",", ".")
      : /^\d+\.\d{1,2}$/.test(digits)
        ? digits
        : digits.replace(/\./g, "");
  }
  const n = Number(d);
  return Number.isFinite(n) ? Math.round(n * factor) : null;
}

function accountFromUrl(url: string): string {
  const m = url.match(/instagram\.com\/([^/?#]+)\/(?:reel|p)\//);
  return m && !["reel", "p"].includes(m[1]) ? m[1] : "";
}

export async function saveNiche(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await requireAdmin();
    const db = contentDb();
    const id = strOrNull(fd, "id");
    const clientId = str(fd, "client_id");
    const name = str(fd, "name");
    if (!name) throw new Error("Bitte einen Namen für die Nische eingeben");

    const anchors: NicheAnchor[] = [];
    for (const i of [0, 1]) {
      const url = str(fd, `a${i}_url`);
      if (!url) continue;
      if (!/instagram\.com\/.*(reel|p)\//.test(url)) throw new Error(`Anker ${i + 1}: Bitte einen Instagram-Reel-Link einfügen`);
      anchors.push({
        url,
        account: str(fd, `a${i}_account`).replace(/^@/, "") || accountFromUrl(url),
        views: count(str(fd, `a${i}_views`)),
        likes: count(str(fd, `a${i}_likes`)),
        comments: count(str(fd, `a${i}_comments`)),
        shares: count(str(fd, `a${i}_shares`)),
        shows: str(fd, `a${i}_shows`),
        why: str(fd, `a${i}_why`),
      });
    }
    const frames: NicheFrame[] = [];
    for (let i = 0; i < 8; i++) {
      const title = str(fd, `f${i}_title`);
      const text = str(fd, `f${i}_text`);
      if (title || text) frames.push({ title: title || `Rahmen ${frames.length + 1}`, text });
    }
    const row = {
      name,
      who: strOrNull(fd, "who"),
      offer: strOrNull(fd, "offer"),
      baseline: strOrNull(fd, "baseline"),
      note: strOrNull(fd, "note"),
      legal: strOrNull(fd, "legal"),
      anchors,
      frames,
    };

    let slug: string;
    if (id) {
      const { data, error } = await db.from("content_niches").update(row).eq("id", id).select("slug").single();
      if (error) throw new Error(error.message);
      slug = data.slug;
    } else {
      slug = name.toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss")
        .normalize("NFKD").replace(/[^\w]+/g, "-").replace(/^-|-$/g, "");
      const { data: last } = await db
        .from("content_niches")
        .select("position")
        .eq("client_id", clientId)
        .order("position", { ascending: false })
        .limit(1)
        .maybeSingle();
      const { error } = await db
        .from("content_niches")
        .insert({ ...row, client_id: clientId, slug, position: (last?.position ?? 0) + 1 });
      if (error) throw new Error(error.code === "23505" ? "Eine Nische mit diesem Namen gibt es schon" : error.message);
    }
    refresh();
    redirect(`/social/leitfaden/nischen?n=${slug}`);
  });
}

export async function deleteNiche(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await requireAdmin();
    const { error } = await contentDb().from("content_niches").delete().eq("id", str(fd, "id"));
    if (error) throw new Error(error.message);
    refresh();
    redirect("/social/leitfaden/nischen");
  });
}

// ── Ideas ─────────────────────────────────────────────────────────────

/** Claude writes new ideas: tops every niche up, or adds two to one niche. */
export async function generateIdeas(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await requireAdmin();
    const client = await clientById(str(fd, "client_id"));
    const nicheId = strOrNull(fd, "niche_id");
    const r = await fillIdeas(client, nicheId ? { nicheId, add: 2 } : { target: 3 });
    refresh();
    if (!r.saved && r.errors.length) throw new Error(r.errors.join(" · "));
  });
}

/** Approved idea → shoot job (see lib/content/requests). */
function approve(idea: ContentIdea, shootDue: string | null): Promise<string> {
  return ideaToRequest(idea, { shootDue });
}

async function ideaById(id: string): Promise<ContentIdea> {
  const { data } = await contentDb().from("content_ideas").select("*").eq("id", id).maybeSingle<ContentIdea>();
  if (!data) throw new Error("Idee nicht gefunden");
  return data;
}

/** Edit form of an idea: save, or save and approve (intent=approve). */
export async function saveIdea(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await requireAdmin();
    const idea = await ideaById(str(fd, "id"));
    const inspo = strOrNull(fd, "inspo_url");
    if (inspo && !embedUrl(inspo)) throw new Error("Inspo: bitte einen Instagram-Reel- oder TikTok-Video-Link einfügen");
    const request = strOrNull(fd, "request")?.replace(/\r\n/g, "\n") ?? null;
    if (!request) throw new Error("Bitte den Auftrag ausfüllen: was soll sie aufnehmen?");
    const patch = {
      title: str(fd, "title") || idea.title,
      member_id: strOrNull(fd, "member_id"),
      request,
      cutter_notes: await englishNotes(lines(str(fd, "cutter_notes"))),
      caption: strOrNull(fd, "caption"),
      inspo_url: inspo,
      ...(inspo !== idea.inspo_url ? { inspo_account: null, inspo_views: null, inspo_platform: null } : {}),
    };
    const { error } = await contentDb().from("content_ideas").update(patch).eq("id", idea.id);
    if (error) throw new Error(error.message);
    if (str(fd, "intent") === "rewrite") {
      if (idea.item_id) throw new Error("Schon freigegeben – bitte im Drehauftrag ändern");
      await rewriteIdea(await clientById(idea.client_id), { ...idea, ...patch } as ContentIdea, str(fd, "comment"));
    }
    if (str(fd, "intent") === "approve") {
      const itemId = await approve({ ...idea, ...patch } as ContentIdea, strOrNull(fd, "shoot_due"));
      refresh();
      redirect(`/social/ideen?ok=${itemId}`);
    }
    refresh();
  });
}

/** Leon's own idea in a few words; Claude works it out, then it opens for review. */
export async function createOwnIdea(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await requireAdmin();
    const client = await clientById(str(fd, "client_id"));
    const nicheIds = fd.getAll("niche_ids").map(String).filter(Boolean);
    const text = str(fd, "text");
    if (!nicheIds.length) throw new Error("Bitte mindestens eine Nische wählen");
    if (text.length < 10) throw new Error("Bitte die Idee in ein, zwei Sätzen beschreiben");
    const inspo = strOrNull(fd, "inspo_url");
    if (inspo && !embedUrl(inspo)) throw new Error("Vorbild: bitte einen Instagram-Reel- oder TikTok-Video-Link einfügen");
    const id = await ideaFromText(client, nicheIds, text, inspo);
    refresh();
    redirect(`/social/ideen/${id}`);
  });
}

/** Quick approve from the card, with the suggested member and the next free day. */
export async function approveIdea(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await requireAdmin();
    const idea = await ideaById(str(fd, "id"));
    const client = await clientById(idea.client_id);
    // While the autopilot runs, every request has the same goal: Friday next week.
    const due = (await autopilotMode(client.id)) !== "aus" ? dueNextWeek(todayIn(client.timezone)) : null;
    await approve(idea, due);
    refresh();
  });
}

/** Autopilot: auto (ideas go straight to the women) or manuell (Leon checks and approves first). */
export async function setAutopilotAction(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await requireAdmin();
    const client = await clientById(str(fd, "client_id"));
    const mode = str(fd, "mode") as AutopilotMode;
    if (!["auto", "manuell", "aus"].includes(mode)) throw new Error("Ungültiger Modus");
    await setAutopilotMode(client.id, mode);
    // Fill gaps right away in the new mode (each woman runs in her own function).
    for (const [first, ...rest] of await refillQueues(client)) void kickAutopilot(first, rest);
    refresh();
  });
}

export async function setIdeaStatus(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await requireAdmin();
    const status = str(fd, "status");
    if (!["neu", "verworfen"].includes(status)) throw new Error("Ungültiger Status");
    await contentDb().from("content_ideas").update({ status }).eq("id", str(fd, "id")).is("item_id", null);
    refresh();
  });
}

/** The team guide on her phone: Leon's video link and the main points. */
export async function saveTeamGuide(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await requireAdmin();
    const client = await clientById(str(fd, "client_id"));
    const url = strOrNull(fd, "team_video_url");
    if (url && !guideEmbed(url)) throw new Error("Video: bitte einen YouTube-, Google-Drive-, Instagram- oder TikTok-Link einfügen");
    const brand = { ...((client.brand ?? {}) as Record<string, unknown>), team_video_url: url, team_points: lines(str(fd, "team_points")) };
    const { error } = await contentDb().from("content_clients").update({ brand }).eq("id", client.id);
    if (error) throw new Error(error.message);
    refresh();
  });
}

/** Throws an idea out and lets Claude write a new one for the same niche in its place. */
export async function replaceIdea(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await requireAdmin();
    const idea = await ideaById(str(fd, "id"));
    if (idea.item_id) throw new Error("Schon freigegeben");
    await contentDb().from("content_ideas").update({ status: "verworfen" }).eq("id", idea.id);
    refresh();
    if (!idea.niche_id) return;
    const r = await fillIdeas(await clientById(idea.client_id), { nicheId: idea.niche_id, add: 1 });
    refresh();
    if (!r.saved && r.errors.length) throw new Error(r.errors.join(" · "));
  });
}

/** Deletes an idea for good (only while it is not a shoot job yet). */
export async function deleteIdea(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await requireAdmin();
    const { error } = await contentDb().from("content_ideas").delete().eq("id", str(fd, "id")).is("item_id", null);
    if (error) throw new Error(error.message);
    refresh();
    if (str(fd, "back")) redirect("/social/ideen");
  });
}


export async function connectFinalEditBot(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await requireAdmin();
    const client = await clientById(str(fd, "client_id"));
    const token = str(fd, "bot_token");
    const db = contentDb();
    const { data: target } = await db.from("final_edit_groups").select("chat_id,bot_username")
      .eq("client_id", client.id).eq("active", false).maybeSingle();
    if (!target) throw new Error("Keine offene Telegram-Verbindung");
    const { tgRequest } = await import("@/lib/content/final-edit");
    const bot = await tgRequest(token, "getMe", {});
    if (bot.username !== target.bot_username) throw new Error("Bitte den vorgesehenen Bot verwenden.");
    const chat = await tgRequest(token, "getChat", { chat_id: target.chat_id });
    if (chat.id !== target.chat_id || !["group","supergroup","channel"].includes(chat.type)) throw new Error("Gruppe prüfen");
    const member = await tgRequest(token, "getChatMember", { chat_id: target.chat_id, user_id: bot.id });
    if (chat.type === "channel" && !member.can_post_messages) throw new Error("Dem Bot fehlt das Recht, Nachrichten zu posten.");
    if (!["member","administrator"].includes(member.status)) throw new Error("Bitte zuerst den Bot zur Gruppe hinzufügen.");
    const { error } = await db.from("final_edit_groups").update({ bot_token: token, active: true })
      .eq("client_id",client.id).eq("active",false).eq("chat_id",chat.id).select("client_id").single();
    if (error) throw new Error("Verbindung konnte nicht gespeichert werden.");
    refresh();
  });
}
