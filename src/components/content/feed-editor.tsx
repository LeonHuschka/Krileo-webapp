"use client";
import { useState } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { createClient } from "@/lib/supabase/client";
import { uploadTicket, saveFeed } from "@/app/(app)/social/posting/feed-actions";
import { ArrowLeft, ArrowRight, Plus, X } from "lucide-react";

export type Asset = { path: string; url: string };
export type FeedData = { revision: string; files: Asset[]; locked: boolean };
type Part = Asset & { blob?: Blob };
const field = "w-full rounded-xl border border-white/15 bg-black/30 p-2 text-sm";
const pill = "glass-pill rounded-full px-3 py-2 text-xs disabled:opacity-40";
const video = (p: string) => !p.endsWith(".jpg");

async function jpeg(file: Blob, ratio: number) {
  const img = await createImageBitmap(file);
  const w = Math.min(img.width, Math.floor(img.height * ratio)),
    h = w / ratio;
  const c = document.createElement("canvas");
  c.width = 1080;
  c.height = Math.round(1080 / ratio);
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(img, (img.width - w) / 2, (img.height - h) / 2, w, h, 0, 0, c.width, c.height);
  img.close();
  return new Promise<Blob>((ok, no) =>
    c.toBlob((b) => (b ? ok(b) : no(new Error("Bildexport fehlgeschlagen"))), "image/jpeg", 0.92),
  );
}

export function FeedEditor({
  client,
  library,
  initial,
  connected,
  close,
  done,
}: {
  client: string;
  library: Asset[];
  initial: {
    id?: string;
    feed?: FeedData;
    day: string;
    time: string;
    caption?: string | null;
    status?: string;
    error?: string | null;
    permalink?: string | null;
  };
  connected: boolean;
  close: () => void;
  done: () => void;
}) {
  const [parts, set] = useState<Part[]>(initial.feed?.files ?? []);
  const [pos, select] = useState(0);
  const [busy, wait] = useState(false);
  const [vault, show] = useState(false);
  const [ratio, crop] = useState(0.8);
  const [msg, error] = useState("");
  const locked = initial.feed?.locked || initial.status === "veroeffentlicht";
  const current = parts[pos];
  function move(by: number) {
    const next = parts.slice();
    const a = pos + by;
    if (a < 0 || a >= next.length) return;
    [next[a], next[pos]] = [next[pos], next[a]];
    set(next);
    select(a);
  }
  async function add(files: File[]) {
    if (parts.length + files.length > 10) return error("Maximal zehn Medien pro Beitrag.");
    const next = parts.slice();
    try {
      for (const f of files) {
        const isVid = /^video\/(mp4|quicktime)$/.test(f.type);
        if (!isVid && !f.type.startsWith("image/")) throw Error("Bitte Bild, MP4 oder MOV wählen.");
        if (f.size > 52428800) throw Error("Maximal 50 MB je Datei.");
        const url = URL.createObjectURL(f);
        if (!isVid) {
          const b = await createImageBitmap(f);
          b.close();
        } else {
          const el = document.createElement("video");
          el.preload = "metadata";
          await new Promise<void>((ok, no) => {
            el.onloadedmetadata = () => ok();
            el.onerror = () => no(Error("Video nicht lesbar"));
            el.src = url;
          });
          if (el.duration < 3 || el.duration > 60)
            throw Error("Karussell-Videos müssen zwischen 3 und 60 Sekunden lang sein.");
        }
        next.push({
          path: crypto.randomUUID() + (isVid ? (f.type === "video/mp4" ? ".mp4" : ".mov") : ".jpg"),
          url,
          blob: f,
        });
      }
      set(next);
      select(next.length - 1);
      error("");
    } catch (e) {
      error(e instanceof Error ? e.message : "Datei nicht lesbar");
    }
  }
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (locked || busy) return;
    const mode =
      (((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement)?.value as "draft" | "schedule" | "archive") ||
      "draft";
    const fd = new FormData(e.currentTarget);
    if (mode !== "archive" && (!parts.length || (parts.length === 1 && video(parts[0].path))))
      return error("Wähle ein Bild oder mehrere Medien. Einzelne Videos planst du als Reel.");
    if (mode === "archive" && !window.confirm("Beitrag aus dem Kalender nehmen? Die Medien bleiben im Vault.")) return;
    wait(true);
    error("");
    try {
      const paths: string[] = [];
      if (mode !== "archive")
        for (const part of parts) {
          if (!part.blob) {
            paths.push(part.path);
            continue;
          }
          const file = video(part.path) ? part.blob : await jpeg(part.blob, ratio);
          const ticket = await uploadTicket(client, part.path.split(".").pop()!);
          const result = await createClient()
            .storage.from("social-feed")
            .uploadToSignedUrl(ticket.path, ticket.token, file, { contentType: file.type });
          if (result.error) throw Error("Upload fehlgeschlagen. Bitte Dateigröße und Format prüfen.");
          paths.push(ticket.path);
        }
      const r = await saveFeed({
        client,
        id: initial.id,
        revision: initial.feed?.revision,
        paths,
        mode,
        caption: String(fd.get("caption") || ""),
        day: String(fd.get("day")),
        time: String(fd.get("time")),
        checked: fd.has("checked"),
      });
      if (r.error) throw Error(r.error);
      toast.success(
        mode === "archive" ? "Aus Kalender entfernt" : mode === "schedule" ? "Eingeplant" : "Entwurf gespeichert",
      );
      done();
    } catch (ex) {
      error(ex instanceof Error ? ex.message : "Fehler beim Speichern");
    } finally {
      wait(false);
    }
  }
  return (
    <Dialog open onOpenChange={(v) => !v && !busy && close()}>
      <DialogContent className="max-h-[92dvh] max-w-3xl overflow-auto">
        <DialogHeader>
          <DialogTitle>{parts.length > 1 ? "Karussell · " + parts.length + " Medien" : "Feed-Post"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit}>
          <fieldset disabled={busy} className="grid gap-5 sm:grid-cols-2">
            <div className="min-w-0 space-y-3">
              <div
                className="flex max-h-[42vh] items-center justify-center overflow-hidden rounded-xl bg-black/60"
                style={{ aspectRatio: ratio }}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  if (!locked && !busy) void add(Array.from(e.dataTransfer.files));
                }}
              >
                {current ? (
                  video(current.path) ? (
                    <video controls playsInline src={current.url} className="h-full w-full object-contain" />
                  ) : (
                    <img
                      src={current.url}
                      alt="Vorschau"
                      className={current.blob ? "h-full w-full object-cover" : "h-full w-full object-contain"}
                    />
                  )
                ) : (
                  <span className="p-5 text-center text-sm text-white/60">
                    Fotos und Videos hier ablegen
                    <br />
                    1–10 Medien · je bis 50 MB
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-1">
                {parts.map((p, i) => (
                  <button
                    type="button"
                    key={p.path}
                    onClick={() => select(i)}
                    className={pill + (pos === i ? " ring-2 ring-violet-400" : "")}
                  >
                    {i + 1}
                  </button>
                ))}
              </div>
              {!locked && current && (
                <div className="flex gap-2">
                  <button type="button" aria-label="Nach links" className={pill} onClick={() => move(-1)}>
                    <ArrowLeft size={15} />
                  </button>
                  <button type="button" aria-label="Nach rechts" className={pill} onClick={() => move(1)}>
                    <ArrowRight size={15} />
                  </button>
                  <button
                    aria-label="Entfernen"
                    className={pill}
                    type="button"
                    onClick={() => {
                      set(parts.filter((p) => p !== current));
                      select(0);
                    }}
                  >
                    <X size={15} />
                  </button>
                </div>
              )}
            </div>
            <div className="space-y-3">
              {!locked && (
                <>
                  <div className="flex flex-wrap gap-2">
                    <label className={pill + " flex cursor-pointer gap-1"}>
                      <Plus size={14} /> Hochladen
                      <input
                        type="file"
                        multiple
                        accept="image/*,video/mp4,video/quicktime"
                        className="sr-only"
                        onChange={(e) => {
                          void add(Array.from(e.target.files ?? []));
                          e.target.value = "";
                        }}
                      />
                    </label>
                    <button className={pill} type="button" onClick={() => show(!vault)}>
                      Aus Vault wählen
                    </button>
                  </div>
                  {vault && (
                    <div className="grid max-h-40 grid-cols-3 gap-1 overflow-auto">
                      {!library.length && (
                        <p className="col-span-3 text-xs">Hier erscheinen deine hochgeladenen Feed-Medien.</p>
                      )}
                      {library.map((a) => (
                        <button
                          type="button"
                          key={a.path}
                          disabled={parts.length >= 10 || parts.some((p) => p.path === a.path)}
                          className="aspect-square overflow-hidden rounded-lg disabled:opacity-30"
                          onClick={() => {
                            set([...parts, a]);
                            select(parts.length);
                          }}
                        >
                          {video(a.path) ? (
                            <video muted playsInline src={a.url} className="h-full w-full object-cover" />
                          ) : (
                            <img loading="lazy" src={a.url} alt="Vault" className="h-full w-full object-cover" />
                          )}
                        </button>
                      ))}
                    </div>
                  )}
                  <label className="block text-xs">
                    Zuschnitt neuer Fotos
                    <select value={ratio} className={field} onChange={(e) => crop(Number(e.target.value))}>
                      <option value={0.8}>4:5 · Hochformat</option>
                      <option value={1}>1:1 · Quadrat</option>
                      <option value={1.91}>1,91:1 · Querformat</option>
                    </select>
                  </label>
                </>
              )}
              <div className="flex gap-2">
                <input
                  aria-label="Datum"
                  disabled={locked}
                  className={field}
                  type="date"
                  name="day"
                  defaultValue={initial.day}
                  required
                />
                <input
                  aria-label="Zeit"
                  disabled={locked}
                  type="time"
                  className={field}
                  name="time"
                  defaultValue={initial.time}
                  required
                />
              </div>
              <textarea
                disabled={locked}
                name="caption"
                rows={4}
                maxLength={2200}
                placeholder="Caption"
                defaultValue={initial.caption ?? ""}
                className={field}
              />
              {initial.permalink && (
                <a href={initial.permalink} target="_blank" rel="noreferrer">
                  Auf Instagram öffnen
                </a>
              )}
              {(msg || initial.error) && (
                <p role="alert" className="text-sm text-rose-300">
                  {msg || initial.error}
                </p>
              )}
              {!locked && (
                <>
                  <label className="block text-xs">
                    <input type="checkbox" name="checked" /> Medien, Einwilligungen und Caption geprüft
                  </label>
                  {!connected && <p className="text-xs text-amber-300">Zum Einplanen Instagram verbinden.</p>}
                  <div className="flex flex-wrap gap-2">
                    <button value="draft" className={pill}>
                      {busy ? "Speichert …" : initial.status === "eingeplant" ? "Zurück zum Entwurf" : "Entwurf speichern"}
                    </button>
                    <button
                      disabled={!connected}
                      value="schedule"
                      className="rounded-full bg-violet-500 px-4 py-2 text-sm disabled:opacity-40"
                    >
                      Einplanen
                    </button>
                    {initial.id && (
                      <button value="archive" formNoValidate className={pill}>
                        Aus Kalender nehmen
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          </fieldset>
        </form>
      </DialogContent>
    </Dialog>
  );
}
