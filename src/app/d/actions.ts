"use server";

import { syncFinalEdits, uploadAccess } from "@/lib/content/final-edit";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import {
  clientByVaToken,
  contentDb,
  getItem,
  memberByToken,
} from "@/lib/content/db";
import { createUploadSession, ensureItemFolder, fileMeta, trashFile } from "@/lib/content/drive";
import { kickAutopilot } from "@/lib/content/autopilot-kick";
import { loadEdits, queueEdit } from "@/lib/content/edits";
import { isoToLocal } from "@/lib/content/time";
import { createClient } from "@/lib/supabase/server";
import type { ContentClient, ContentItem, ContentMember } from "@/lib/content/types";

/**
 * Server actions for the two link pages without login:
 *   /d/<token>  – team member (raw takes, new customers)
 *   /va/<token> – video editor (final cuts)
 * Every call re-checks the token and that the video belongs to it.
 */
type Role = "member" | "va" | "final";

type Access = { client: ContentClient; item: ContentItem; member: ContentMember | null; who: string };

async function access(role: Role, token: string, itemId: string): Promise<Access> {
  if (role === "final") {
    const link = await uploadAccess(token, itemId);
    if (!link?.open) throw new Error("Dieser Upload ist bereits abgeschlossen oder nicht verfügbar.");
    return { client: link.client, item: link.item, member: null, who: "Telegram" };
  }
  const item = await getItem(itemId);
  if (!item) throw new Error("Video nicht gefunden");
  if (role === "member") {
    const m = await memberByToken(token);
    if (!m || item.member_id !== m.member.id) throw new Error("Link ungültig");
    if (!["geplant", "gedreht"].includes(item.status)) throw new Error("Für dieses Video ist kein Upload mehr nötig");
    return { client: m.client, item, member: m.member, who: m.member.name };
  }
  const client = await clientByVaToken(token);
  if (!client || item.client_id !== client.id) throw new Error("Invalid link");
  if (!["gedreht", "freigabe"].includes(item.status)) throw new Error("This video is not waiting for a cut");
  let member: ContentMember | null = null;
  if (item.member_id) {
    const { data } = await contentDb().from("content_members").select("*").eq("id", item.member_id).maybeSingle<ContentMember>();
    member = data ?? null;
  }
  return { client, item, member, who: "VA" };
}

async function origin(): Promise<string> {
  const h = await headers();
  const o = h.get("origin");
  if (o) return o;
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? "https";
  return `${proto}://${host}`;
}

export async function startUpload(input: {
  role: Role;
  token: string;
  itemId: string;
  name: string;
  mime: string;
  size: number;
  shotIndex?: number;
}): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  try {
    const a = await access(input.role, input.token, input.itemId);
    if (!input.mime.startsWith("video/") && !/\.(mov|mp4|m4v|3gp|avi|mkv|webm)$/i.test(input.name)) {
      return { ok: false, error: input.role === "va" ? "Please upload a video file" : "Bitte nur Videos hochladen" };
    }
    const day = a.item.publish_at ? isoToLocal(a.item.publish_at, a.client.timezone).date : null;
    const folder = await ensureItemFolder(a.client, a.item, a.member?.name ?? null, day);
    const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "");
    const shot = typeof input.shotIndex === "number" ? `Shot${input.shotIndex + 1}_` : "";
    const name =
      input.role !== "member" ? `SCHNITT_${stamp}_${input.name}` : `ROH_${a.who}_${shot}${stamp}_${input.name}`;
    const url = await createUploadSession({
      name,
      mime: input.mime || "video/mp4",
      size: input.size,
      parentId: folder,
      origin: await origin(),
    });
    return { ok: true, url };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Upload fehlgeschlagen" };
  }
}

export async function finishUpload(input: {
  role: Role;
  token: string;
  itemId: string;
  fileId: string;
  last: boolean;
  shotIndex?: number;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const a = await access(input.role, input.token, input.itemId);
    const meta = await fileMeta(input.fileId);
    if (!a.item.drive_folder_id || !meta.parents?.includes(a.item.drive_folder_id)) {
      return { ok: false, error: "Datei liegt nicht im richtigen Ordner" };
    }
    const db = contentDb();
    if (input.role === "final") {
      const { data: saved, error } = await db.rpc("finish_final_edit", {
        p_key: input.token, p_item: input.itemId, p_file: meta.id, p_name: meta.name,
        p_mime: meta.mimeType, p_size: Number(meta.size ?? 0), p_folder: a.item.drive_folder_id,
      });
      if (error || !saved) throw new Error("Upload nicht übernommen. Bitte lade die Seite neu und prüfe den Status.");
      revalidatePath("/social", "layout");
      revalidatePath("/final/[key]", "page");
      await syncFinalEdits(input.itemId).catch(() => console.warn("Telegram-Abgleich ausstehend"));
      return { ok: true };
    }
    const { error: uploadError } = await db.from("content_uploads").insert({
      item_id: a.item.id,
      kind: input.role === "va" ? "cut" : "raw",
      drive_file_id: meta.id,
      name: meta.name,
      size: meta.size ? Number(meta.size) : null,
      mime: meta.mimeType,
      uploaded_by: a.who,
      shot_index: input.role === "member" && typeof input.shotIndex === "number" ? input.shotIndex : null,
    });
    if (uploadError) throw new Error("Upload konnte nicht gespeichert werden");
    const now = new Date().toISOString();
    if (input.role === "va") {
      const { error: cutError } = await db
        .from("content_items")
        .update({
          cut_file_id: meta.id,
          cut_file_name: meta.name,
          cut_size: meta.size ? Number(meta.size) : null,
          cut_mime: meta.mimeType,
          cut_at: now,
          status: "freigabe",
          note_va: null,
          legal_checked: false,
        })
        .eq("id", a.item.id).select("id").single();
      if (cutError) throw new Error("Finaler Schnitt konnte nicht gespeichert werden");
      await syncFinalEdits(input.itemId).catch(() => console.warn("Telegram-Abgleich ausstehend"));
    } else if (input.last && a.item.status === "geplant") {
      // All files of this selection are up: off to the editor, and Claude starts cutting.
      await db.from("content_items").update({ status: "gedreht", shot_at: now, note_member: null }).eq("id", a.item.id);
      await queueEdit(a.item.id, null, a.who).catch(() => undefined);
      // Her next requests move up right away (due end of next week).
      kickAutopilot(a.item.member_id);
    }
    revalidatePath(input.role === "va" ? `/va/${input.token}` : `/d/${input.token}`, "layout");
    revalidatePath("/meine-videos", "layout");
    revalidatePath("/social", "layout");
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Speichern fehlgeschlagen" };
  }
}

/** The team member is done with all shots: the video goes to the editor. */
export async function sendToCutter(input: {
  token: string;
  itemId: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const a = await access("member", input.token, input.itemId);
    if (a.item.status !== "geplant") return { ok: true };
    const { count } = await contentDb()
      .from("content_uploads")
      .select("id", { count: "exact", head: true })
      .eq("item_id", a.item.id)
      .eq("kind", "raw");
    if (!count) return { ok: false, error: "Bitte zuerst mindestens eine Aufnahme hochladen" };
    await contentDb()
      .from("content_items")
      .update({ status: "gedreht", shot_at: new Date().toISOString(), note_member: null })
      .eq("id", a.item.id);
    await queueEdit(a.item.id, null, a.who).catch(() => undefined);
    kickAutopilot(a.item.member_id);
    revalidatePath("/meine-videos", "layout");
    revalidatePath("/social", "layout");
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Hat nicht geklappt" };
  }
}

export async function addLead(input: {
  token: string;
  service: string;
  amount: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const m = await memberByToken(input.token);
  if (!m) return { ok: false, error: "Link ungültig" };
  const amount = Number(input.amount.replace(",", ".").replace(/[^\d.]/g, ""));
  const { error } = await contentDb().from("content_leads").insert({
    client_id: m.client.id,
    member_id: m.member.id,
    area: m.member.area,
    source: "instagram",
    service: input.service.trim().slice(0, 200) || null,
    amount: Number.isFinite(amount) && amount > 0 ? amount : null,
  });
  if (error) return { ok: false, error: "Hat nicht geklappt – bitte nochmal" };
  revalidatePath("/social", "layout");
  return { ok: true };
}

// ── Editing (VA link, also used by the admin pages with the client's VA token) ──

async function vaItem(token: string, itemId: string) {
  const client = await clientByVaToken(token);
  const item = await getItem(itemId);
  if (!client || !item || item.client_id !== client.id) throw new Error("Invalid link");
  return { client, item };
}

export async function saveEditNotes(input: {
  token: string;
  itemId: string;
  notes: { text: string; done: boolean }[];
}): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await vaItem(input.token, input.itemId);
    const notes = input.notes
      .filter((n) => typeof n.text === "string" && n.text.trim())
      .slice(0, 50)
      .map((n) => ({ text: n.text.trim().slice(0, 300), done: !!n.done }));
    await contentDb().from("content_items").update({ edit_notes: notes }).eq("id", input.itemId);
    revalidatePath("/social", "layout");
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Saving failed" };
  }
}

export async function removeUpload(input: {
  token: string;
  itemId: string;
  uploadId: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const { item } = await vaItem(input.token, input.itemId);
    if (["eingeplant", "veroeffentlicht"].includes(item.status)) throw new Error("Already scheduled – remove it in Posting first");
    const db = contentDb();
    const { data: up } = await db
      .from("content_uploads")
      .select("*")
      .eq("id", input.uploadId)
      .eq("item_id", item.id)
      .maybeSingle<{ id: string; drive_file_id: string; kind: string }>();
    if (!up) throw new Error("File not found");
    await db.from("content_uploads").delete().eq("id", up.id);
    await trashFile(up.drive_file_id).catch(() => undefined);
    if (up.kind === "cut" && item.cut_file_id === up.drive_file_id) {
      // Fall back to an earlier cut, else back to "to edit".
      const { data: prev } = await db
        .from("content_uploads")
        .select("*")
        .eq("item_id", item.id)
        .eq("kind", "cut")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle<{ drive_file_id: string; name: string | null; size: number | null; mime: string | null }>();
      await db
        .from("content_items")
        .update(
          prev
            ? { cut_file_id: prev.drive_file_id, cut_file_name: prev.name, cut_size: prev.size, cut_mime: prev.mime }
            : { cut_file_id: null, cut_file_name: null, cut_size: null, cut_mime: null, status: "gedreht", cut_at: null },
        )
        .eq("id", item.id);
    }
    revalidatePath("/social", "layout");
    revalidatePath(`/va/${input.token}`, "layout");
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Removing failed" };
  }
}

// ── Claude's cuts: start, approve, ask for changes (VA token or admin pages) ──

/** Who is reviewing: the logged-in user's email, else the editor link. */
async function reviewer(): Promise<string> {
  try {
    const { data } = await (await createClient()).auth.getUser();
    return data.user?.email ?? "Editor-Link";
  } catch {
    return "Editor-Link";
  }
}

function refreshEditing(token: string) {
  revalidatePath("/social", "layout");
  revalidatePath(`/va/${token}`, "layout");
}

/** Start Claude's cut by hand (e.g. for videos shot before the auto cut existed). */
export async function startAutoCut(input: { token: string; itemId: string }): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const { item } = await vaItem(input.token, input.itemId);
    if (!["gedreht", "freigabe"].includes(item.status)) throw new Error("Dieses Video wartet nicht auf einen Schnitt");
    const { count } = await contentDb()
      .from("content_uploads")
      .select("id", { count: "exact", head: true })
      .eq("item_id", item.id)
      .eq("kind", "raw");
    if (!count) throw new Error("Es gibt noch keine Rohvideos");
    await queueEdit(item.id, null, await reviewer(), true);
    refreshEditing(input.token);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Hat nicht geklappt" };
  }
}

/** The reviewer likes a version: it becomes the final cut and moves on to the vault. */
export async function approveEdit(input: {
  token: string;
  itemId: string;
  editId: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const { item } = await vaItem(input.token, input.itemId);
    if (!["gedreht", "freigabe"].includes(item.status)) throw new Error("Das Video ist schon eingeplant oder online");
    const versions = await loadEdits(item.id);
    if (versions.some(e => ["wartet", "laeuft"].includes(e.status))) throw new Error("AutoCut läuft noch");
    const edit = versions.find(e => e.status === "fertig");
    if (edit?.id !== input.editId) throw new Error("Bitte die aktuelle Version öffnen");
    if (!edit || edit.status !== "fertig" || !edit.drive_file_id) throw new Error("Dieser Schnitt ist noch nicht fertig");
    const db = contentDb();
    const by = await reviewer();
    const now = new Date().toISOString();
    const { data: had } = await db
      .from("content_uploads")
      .select("id")
      .eq("item_id", item.id)
      .eq("drive_file_id", edit.drive_file_id)
      .maybeSingle();
    if (!had) {
      const { error } = await db.from("content_uploads").insert({
        item_id: item.id,
        kind: "cut",
        drive_file_id: edit.drive_file_id,
        name: edit.name,
        size: edit.size,
        mime: "video/mp4",
        uploaded_by: `AutoCut v${edit.version}`,
      });
      if (error) throw error;
    }
    const { error: saveError } = await db
      .from("content_items")
      .update({
        cut_file_id: edit.drive_file_id,
        cut_file_name: edit.name,
        cut_size: edit.size,
        cut_mime: "video/mp4",
        cut_at: edit.finished_at ?? now,
        status: "freigabe",
        note_va: null,
        legal_checked: false,
      })
      .eq("id", item.id).in("status", ["gedreht","freigabe"]).select("id").single();
    if (saveError) throw saveError;
    const {error: approvalError} = await db.from("content_edits").update({ approved_at: now, approved_by: by }).eq("id", edit.id);
    if (approvalError) throw approvalError;
    await syncFinalEdits(item.id).catch(() => console.warn("Telegram-Abgleich ausstehend"));
    refreshEditing(input.token);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Hat nicht geklappt" };
  }
}

/** The reviewer wants changes: Claude cuts a new version with these notes. */
export async function requestEditChanges(input: {
  token: string;
  itemId: string;
  notes: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const { item } = await vaItem(input.token, input.itemId);
    const notes = input.notes.trim().slice(0, 2000);
    if (!notes) throw new Error("Bitte kurz schreiben, was sich ändern soll");
    if (!["gedreht", "freigabe"].includes(item.status)) throw new Error("Das Video ist schon eingeplant oder online");
    await queueEdit(item.id, notes, await reviewer(), true);
    refreshEditing(input.token);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Hat nicht geklappt" };
  }
}
