import { AssetGallery, DownloadAll, DropZone } from "@/components/content/asset-panel";
import { EditNotes } from "@/components/content/edit-notes";
import { EditorOutput } from "@/components/content/editor-output";
import { ReelEmbed, embedUrl } from "@/components/content/reel";
import { EDITOR_CHECKLIST_EN } from "@/lib/content/brand";
import { QuotedText } from "@/components/content/quoted-text";
import { isoToLocal } from "@/lib/content/time";
import type { ContentClient, ContentEdit, ContentInspo, ContentItem, ContentMember, ContentUpload } from "@/lib/content/types";
import { STATUS_LABEL } from "@/lib/content/types";

type Lang = "de" | "en";

const STATUS_EN: Record<ContentItem["status"], string> = {
  geplant: "To shoot",
  gedreht: "To edit",
  freigabe: "Waiting for approval",
  eingeplant: "Scheduled",
  veroeffentlicht: "Posted",
  fehler: "Failed",
};

const TINT: Record<ContentItem["status"], string> = {
  geplant: "bg-zinc-500/15 text-zinc-300 border-zinc-500/30",
  gedreht: "bg-sky-500/15 text-sky-300 border-sky-500/30",
  freigabe: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  eingeplant: "bg-violet-500/15 text-violet-300 border-violet-500/30",
  veroeffentlicht: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  fehler: "bg-rose-500/15 text-rose-300 border-rose-500/30",
};

function Chip({ className, children }: { className?: string; children: React.ReactNode }) {
  return <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs ${className ?? "border-white/15 bg-white/5 text-white/80"}`}>{children}</span>;
}

/** What the team member was asked to film (older jobs also their shot list). */
export function JobRequest({ item }: { item: ContentItem }) {
  return (
    <div className="space-y-2">
      {item.brief && <QuotedText text={item.brief} className="text-base leading-relaxed text-white/90" />}
      {item.shots.length > 0 && (
        <ol className="list-decimal space-y-0.5 pl-5 text-sm text-white/75">
          {item.shots.map((s, i) => (
            <li key={i}>{s}</li>
          ))}
        </ol>
      )}
    </div>
  );
}

/** The inspo video, embedded when Instagram/TikTok allows it. */
export function InspoPanel({
  url,
  thumb,
  lang,
  height = 470,
}: {
  url: string | null;
  thumb?: string | null;
  lang: Lang;
  height?: number;
}) {
  const de = lang === "de";
  if (url && embedUrl(url)) {
    return (
      <div className="space-y-1">
        <ReelEmbed url={url} title={de ? "Vorbild" : "Inspo"} height={height} />
        <a href={url} target="_blank" rel="noreferrer" className="block text-[11px] text-white/50 underline">
          {de ? "Vorbild öffnen ↗" : "Open inspo ↗"}
        </a>
      </div>
    );
  }
  if (!url && !thumb) return null;
  return (
    <a
      href={url ?? "#"}
      target="_blank"
      rel="noreferrer"
      className="relative block aspect-[9/16] w-40 overflow-hidden rounded-2xl border border-white/15 bg-white/5"
    >
      {thumb && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={thumb} alt="" className="h-full w-full object-cover" />
      )}
      <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent p-2 pt-6 text-[11px]">
        Inspo reel ↗
      </span>
    </a>
  );
}

/**
 * Step 1 Claude's cut (Editor Output: approve or edit notes), step 2 the
 * approved final cuts, then the raw takes.
 */
export function JobFiles({
  autoEdit = true,
  item,
  member,
  uploads,
  edits,
  token,
  lang,
  barBottom,
}: {
  item: ContentItem;
  member: ContentMember | null;
  uploads: ContentUpload[];
  edits: ContentEdit[];
  token: string;
  lang: Lang;
  barBottom?: string;
  autoEdit?: boolean;
}) {
  const de = lang === "de";
  const raws = uploads.filter((u) => u.kind === "raw");
  const cuts = uploads.filter((u) => u.kind === "cut");
  const archived = edits.filter(e => e.status === "archiviert" && e.drive_file_id);
  const manual = !autoEdit || (edits[0]?.status === "archiviert" && !edits.some(e => e.status === "fertig"));
  const canEditCuts = ["gedreht", "freigabe"].includes(item.status);
  return (
    <div className="space-y-4">
      {(canEditCuts || edits.some(e => e.status === "fertig")) && <EditorOutput token={token} itemId={item.id} status={item.status} edits={edits.filter(e => e.status !== "archiviert")} rawCount={raws.length} lang={lang} barBottom={barBottom} />}

      <div className="grid gap-4 md:grid-cols-2">
        <section className="glass-card space-y-3 rounded-3xl p-4 sm:p-5">
          <div>
            <h2 className="font-semibold">
              {de ? "Fertige Schnitte" : "Final cuts"} ({cuts.length})
            </h2>
            <p className="text-xs text-white/50">
              {de ? "Der neueste Schnitt wird für die Planung verwendet." : "The latest cut is used for scheduling."}
            </p>
          </div>
          {cuts.length === 0 && !manual && (
            <p className="rounded-xl border border-dashed border-white/15 py-6 text-center text-sm text-white/50">
              {de ? "Noch nichts approved" : "Nothing approved yet"}
            </p>
          )}
          <AssetGallery uploads={[...cuts].reverse()} token={token} itemId={item.id} canDelete={canEditCuts} lang={lang} />
          {canEditCuts && (
            <details open={manual && !cuts.length} className="text-sm">
              <summary className="cursor-pointer text-xs text-white/50">
                {de ? "Finalen Schnitt hochladen" : "Upload your own cut instead"}
              </summary>
              <div className="mt-2">
                <DropZone
                  role="va"
                  token={token}
                  itemId={item.id}
                  lang={lang}
                  label={de ? "Fertigen Schnitt hier ablegen oder tippen" : "Drop the Instagram cut here or tap"}
                />
              </div>
            </details>
          )}
          {!!archived.length && (
            <details className="border-t border-white/10 pt-3 text-sm">
              <summary className="cursor-pointer text-white/70">
                {de ? "Schnittarchiv" : "Archived edits"} ({archived.length})
              </summary>
              {archived.map(e => (
                <div key={e.id} className="mt-3 space-y-2">
                  <p className="text-xs text-white/60">v{e.version} · {e.name}</p>
                  <video controls playsInline preload="none" className="max-h-80 w-full rounded-xl bg-black"
                    src={`/api/content/file/${e.drive_file_id}?t=${encodeURIComponent(token)}`} />
                </div>
              ))}
            </details>
          )}
        </section>

        <section className="glass-card space-y-3 rounded-3xl p-4 sm:p-5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="font-semibold">
                {de ? "Rohvideos" : "Raw takes"} ({raws.length})
              </h2>
              <p className="text-xs text-white/50">
                {de ? `Alles, was ${member?.name ?? "das Team"} gedreht hat` : `All takes ${member?.name ?? "the team"} shot for this video`}
              </p>
            </div>
            <DownloadAll uploads={raws} token={token} title={item.title} lang={lang} />
          </div>
          {raws.length === 0 && (
            <p className="rounded-xl border border-dashed border-white/15 py-8 text-center text-sm text-white/50">
              {de ? "Noch nichts hochgeladen" : "No takes yet"}
            </p>
          )}
          <AssetGallery uploads={raws} token={token} itemId={item.id} canDelete={false} lang={lang} />
          {item.drive_folder_url && (
            <a href={item.drive_folder_url} target="_blank" rel="noreferrer" className="inline-block text-xs text-white/50 underline">
              {de ? "Drive-Ordner öffnen" : "Open Drive folder"}
            </a>
          )}
        </section>
      </div>
    </div>
  );
}

/**
 * One video job for the editor (VA link): brief, steps and edit notes next
 * to the inspo, then raw takes and final cuts.
 */
export function JobView({
  client,
  item,
  member,
  inspo,
  uploads,
  edits,
  token,
  lang,
}: {
  client: ContentClient;
  item: ContentItem;
  member: ContentMember | null;
  inspo: ContentInspo | null;
  uploads: ContentUpload[];
  edits: ContentEdit[];
  token: string;
  lang: Lang;
}) {
  const tz = client.timezone;
  const fmt = (iso: string | null) => {
    if (!iso) return null;
    const { date, time } = isoToLocal(iso, tz);
    return `${date.slice(8)}.${date.slice(5, 7)}. ${time}`;
  };
  const de = lang === "de";

  return (
    <div className="space-y-4">
      <section className="glass-card space-y-3 rounded-3xl p-5">
        <h1 className="text-2xl font-semibold">{item.title}</h1>
        <div className="flex flex-wrap gap-1.5">
          {item.status === "gedreht" && edits.some((e) => e.status === "fertig") ? (
            <Chip className={TINT.freigabe}>{de ? "Wartet auf Approve" : "Needs approval"}</Chip>
          ) : (
            <Chip className={TINT[item.status]}>{de ? STATUS_LABEL[item.status] : STATUS_EN[item.status]}</Chip>
          )}
          <Chip>{item.kind === "story" ? "Story" : "Reel"}</Chip>
          {member && <Chip>🎥 {member.name}</Chip>}
          {item.publish_at && (
            <Chip>
              {de ? "Posten" : "Goes live"} {fmt(item.publish_at)}
            </Chip>
          )}
        </div>
        {item.note_va && (
          <p className="rounded-xl border-l-4 border-amber-500 bg-amber-500/10 p-3 text-sm">
            <strong>{de ? "Änderungswunsch:" : "Changes requested:"}</strong> {item.note_va}
          </p>
        )}
      </section>

      <JobFiles autoEdit={client.auto_edit_enabled} item={item} member={member} uploads={uploads} edits={edits} token={token} lang={lang} />

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        <section className="glass-card space-y-4 rounded-3xl p-5">
          <EditNotes token={token} itemId={item.id} initial={item.edit_notes ?? []} lang={lang} />
          {item.caption && (
            <div className="space-y-1 border-t border-white/10 pt-3">
              <p className="text-xs font-medium text-white/55">{de ? "Caption" : "Caption (German, posted automatically)"}</p>
              <p className="whitespace-pre-line text-sm text-white/70">{item.caption}</p>
            </div>
          )}
          <details className="border-t border-white/10 pt-3 text-xs text-white/55">
            <summary className="cursor-pointer">{de ? "Immer dabei (Oase-Klammer)" : "Every reel (brand kit)"}</summary>
            <ul className="mt-2 list-disc space-y-0.5 pl-4">
              {EDITOR_CHECKLIST_EN.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          </details>
          {item.brief && (
            <details className="text-xs text-white/55">
              <summary className="cursor-pointer">
                {de ? `Auftrag an ${member?.name ?? "die Frau"}` : `What ${member?.name ?? "she"} was asked to film (German)`}
              </summary>
              <QuotedText text={item.brief} className="mt-1 text-sm text-white/70" />
            </details>
          )}
        </section>
        <div className="lg:sticky lg:top-4">
          <p className="mb-1 text-xs text-white/50">{de ? "Vorbild" : "Inspo video"}</p>
          <InspoPanel url={item.inspo_url ?? inspo?.url ?? null} thumb={inspo?.thumb_data ?? inspo?.thumbnail_url ?? null} lang={lang} height={540} />
        </div>
      </div>

    </div>
  );
}
