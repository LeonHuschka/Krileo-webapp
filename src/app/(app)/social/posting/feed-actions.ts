"use server";
import { revalidatePath } from "next/cache";
import { contentDb, requireAdmin } from "@/lib/content/db";
import { currentClient } from "@/lib/content/social";
import { feedBucket } from "@/lib/content/feed";
import { loadIgConnection } from "@/lib/content/publish";
import { localToIso, isoToLocal } from "@/lib/content/time";

async function scope(id: string) {
  await requireAdmin();
  const { client } = await currentClient();
  if (!client || client.id !== id) throw new Error("Bitte den Kunden neu laden");
  return client;
}
export async function uploadTicket(id: string, ext: string) {
  await scope(id);
  if (!["jpg", "mp4", "mov"].includes(ext)) throw new Error("Dateityp nicht unterstützt");
  const path = id + "/" + crypto.randomUUID() + "." + ext;
  const { data, error } = await feedBucket().createSignedUploadUrl(path);
  if (error) throw new Error("Upload nicht verfügbar");
  return { path, token: data.token };
}
export async function saveFeed(input: {
  client: string;
  id?: string;
  revision?: string;
  paths: string[];
  day: string;
  time: string;
  caption: string;
  mode: "draft" | "schedule" | "archive";
  checked: boolean;
}) {
  try {
    const client = await scope(input.client);
    const db = contentDb();
    const { paths, day, time, caption, mode } = input;
    const schedule = mode === "schedule";
    if (!["draft", "schedule", "archive"].includes(mode)) throw new Error("Ungültige Aktion");
    const patch: Record<string, unknown> = { revision: crypto.randomUUID(), status: "archiv" };
    if (mode !== "archive") {
      if (
        !paths.length ||
        paths.length > 10 ||
        new Set(paths).size !== paths.length ||
        paths.some(
          (p) =>
            !p.startsWith(client.id + "/") || !/^.+\/[a-f0-9-]{36}\.(jpg|mov|mp4)$/.test(p) || p.split("/").length !== 2,
        )
      )
        throw new Error("Bitte 1 bis 10 unterschiedliche Medien wählen");
      if (paths.length === 1 && !paths[0].endsWith(".jpg")) throw new Error("Ein einzelnes Video bitte als Reel planen");
      if (caption.length > 2200) throw new Error("Die Caption ist zu lang");
      const at = localToIso(day, time, client.timezone);
      const local = isoToLocal(at, client.timezone);
      if (local.date !== day || local.time !== time || Date.parse(at) <= Date.now())
        throw new Error("Bitte einen gültigen zukünftigen Termin auswählen");
      if (schedule && !input.checked) throw new Error("Bitte Medien und Caption prüfen");
      if (schedule && !(await loadIgConnection(client.id))) throw new Error("Bitte zuerst Instagram verbinden");
      await Promise.all(
        paths.map(async (path) => {
          const { data, error } = await feedBucket().list(client.id, { search: path.split("/")[1] });
          if (error || !data?.some((f) => f.name === path.split("/")[1])) throw new Error("Eine Datei fehlt im Vault");
        }),
      );
      Object.assign(patch, {
        paths,
        caption,
        publish_at: at,
        status: schedule ? "eingeplant" : "freigabe",
        approved_at: schedule ? new Date().toISOString() : null,
        container_id: null,
        error: null,
      });
    }
    const table = db.from("content_feed_posts");
    if (!input.id && mode === "archive") throw new Error("Kein Beitrag");
    const q = input.id
      ? table
          .update(patch)
          .eq("id", input.id)
          .eq("client_id", client.id)
          .eq("revision", input.revision!)
          .is("state", null)
          .in("status", ["freigabe", "eingeplant", "fehler"])
      : table.insert({ ...patch, client_id: client.id });
    const { error } = await q.select("id").single();
    if (error) throw new Error("Beitrag geändert oder bereits in Veröffentlichung. Bitte neu laden.");
    revalidatePath("/social/posting");
    return { error: "" };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Speichern fehlgeschlagen" };
  }
}
