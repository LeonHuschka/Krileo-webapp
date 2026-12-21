import "server-only";
import { contentDb } from "./db";
import { loadIgConnection } from "./publish";
import { createFeedContainer, containerStatus, publishContainer, mediaPermalink } from "./instagram";

export const feedBucket = () => contentDb().storage.from("social-feed");
export async function signFeed(paths: string[]) {
  const urls = new Map<string, string>();
  for (let i = 0; i < paths.length; i += 100) {
    const { data, error } = await feedBucket().createSignedUrls(paths.slice(i, i + 100), 7200);
    if (error) throw new Error("Medien konnten nicht geladen werden");
    for (const f of data ?? []) if (f.path && f.signedUrl) urls.set(f.path, f.signedUrl);
  }
  return urls;
}

// Only the worker holding this revision can move a scheduled post forward.
export async function publishFeed(deadline: number) {
  const db = contentDb();
  const posts = () => db.from("content_feed_posts");
  const { data } = await posts()
    .select("*")
    .eq("status", "eingeplant")
    .not("approved_at", "is", null)
    .lte("publish_at", new Date().toISOString())
    .order("publish_at")
    .limit(10);
  for (const row of data ?? []) {
    if (Date.now() > deadline - 45000) return;
    const conn = await loadIgConnection(row.client_id);
    if (!conn) continue;
    const rev = crypto.randomUUID();
    const { data: claim } = await posts()
      .update({ revision: rev, claimed_at: new Date().toISOString(), state: row.state || "creating" })
      .eq("id", row.id)
      .eq("status", "eingeplant")
      .eq("revision", row.revision)
      .or("claimed_at.is.null,claimed_at.lt." + new Date(Date.now() - 360000).toISOString())
      .select("id")
      .maybeSingle();
    if (!claim) continue;
    const save = async (patch: Record<string, unknown>) => {
      const { error } = await posts().update(patch).eq("id", row.id).eq("revision", rev).select("id").single();
      if (error) throw new Error("Speichern fehlgeschlagen");
    };
    let publishing = row.state === "publishing";
    try {
      let id = row.container_id;
      if (!id) {
        const urls = await signFeed(row.paths);
        const files = row.paths.map((path: string) => {
          const url = urls.get(path);
          if (!url || !path.startsWith(row.client_id + "/")) throw new Error("Medium fehlt");
          return { url, video: !path.endsWith(".jpg") };
        });
        id = await createFeedContainer(conn, files, row.caption, deadline);
        await save({ container_id: id, state: "processing" });
      }
      let st = await containerStatus(id, conn.access_token);
      while (st.code === "IN_PROGRESS" && Date.now() < deadline - 40000) {
        await new Promise((r) => setTimeout(r, 3500));
        st = await containerStatus(id, conn.access_token);
      }
      if (st.code === "IN_PROGRESS") {
        await save({ claimed_at: null });
        continue;
      }
      let media_id = null;
      if (st.code !== "PUBLISHED") {
        if (publishing) throw new Error("Veröffentlichung unklar. Bitte auf Instagram prüfen.");
        if (st.code !== "FINISHED") throw new Error("Instagram konnte den Beitrag nicht verarbeiten");
        await save({ state: "publishing" });
        publishing = true;
        media_id = await publishContainer(conn.ig_user_id, id, conn.access_token);
      }
      const permalink = media_id ? await mediaPermalink(media_id, conn.access_token).catch(() => null) : null;
      await save({
        status: "veroeffentlicht",
        published_at: new Date().toISOString(),
        state: null,
        claimed_at: null,
        media_id,
        permalink,
        error: null,
      });
    } catch (e) {
      await save({
        status: "fehler",
        state: publishing ? "publishing" : null,
        claimed_at: null,
        error: publishing
          ? "Veröffentlichung unklar. Bitte auf Instagram prüfen."
          : e instanceof Error
            ? e.message
            : "Upload fehlgeschlagen",
      });
    }
  }
}
