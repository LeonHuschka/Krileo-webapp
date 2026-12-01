import { AssetGallery, DownloadAll, DropZone } from "@/components/content/asset-panel";
import { EditNotes } from "@/components/content/edit-notes";
import { ReelEmbed, embedUrl } from "@/components/content/reel";
import { brandOf } from "@/lib/content/brand";
import { memberSteps } from "@/lib/content/steps";
import { isoToLocal } from "@/lib/content/time";
import type { ContentClient, ContentInspo, ContentItem, ContentMember, ContentUpload } from "@/lib/content/types";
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

/**
 * The shoot plan step by step, as the team member films it (numbered like
 * on her phone, step 1 = hook), plus the editor's own shots.
 */
export function JobSteps({ item, lang }: { item: ContentItem; lang: Lang }) {
  const de = lang === "de";
  const plan = item.shot_plan ?? [];
  if (!plan.length) {
    return item.shots.length > 0 ? (
      <ol className="list-decimal space-y-0.5 pl-5 text-sm text-white/75">
        {item.shots.map((s, i) => (
          <li key={i}>{s}</li>
        ))}
      </ol>
    ) : null;
  }
  const steps = memberSteps(plan, lang);
  return (
    <ol className="space-y-1.5">
      {plan.map((s, i) => {
        const step = steps.find((x) => x.index === i);
        return (
          <li key={i} className="flex gap-3 rounded-xl bg-white/[0.04] px-3 py-2.5">
            <span
              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                step ? "bg-violet-500/25 text-violet-100" : "bg-white/10 text-white/60"
              }`}
            >
              {step ? step.n : "✂"}
            </span>
            <div className="min-w-0 flex-1 space-y-0.5 text-sm">
              <div className="flex flex-wrap items-center gap-1.5">
                {step?.label && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                      step.n === 1 ? "bg-amber-400/90 text-black" : "bg-white/10 text-white/75"
                    }`}
                  >
                    {step.label}
                  </span>
                )}
                {!step && (
                  <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] text-white/70">
                    {s.who === "cutter" ? (de ? "Cutterin" : "Editor") : de ? "Archiv" : "Archive"}
                  </span>
                )}
                {s.seconds ? <span className="text-[11px] text-white/40">ca. {s.seconds}s</span> : null}
              </div>
              <p className="text-white/90">{s.what}</p>
              {s.say && <p className="text-white/75">💬 „{s.say}“</p>}
              {s.text && (
                <p className="text-xs text-white/45">
                  {de ? "Text im Bild" : "On-screen text"}: „{s.text}“
                </p>
              )}
            </div>
          </li>
        );
      })}
    </ol>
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

/** Raw takes (download for CapCut) next to the final cuts (drop zone). */
export function JobFiles({
  item,
  member,
  uploads,
  token,
  lang,
}: {
  item: ContentItem;
  member: ContentMember | null;
  uploads: ContentUpload[];
  token: string;
  lang: Lang;
}) {
  const de = lang === "de";
  const raws = uploads.filter((u) => u.kind === "raw");
  const cuts = uploads.filter((u) => u.kind === "cut");
  const canEditCuts = ["gedreht", "freigabe"].includes(item.status);
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <section className="glass-card space-y-3 rounded-3xl p-5">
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

      <section className="glass-card space-y-3 rounded-3xl p-5">
        <div>
          <h2 className="font-semibold">
            {de ? "Fertige Schnitte" : "Final cuts"} ({cuts.length})
          </h2>
          <p className="text-xs text-white/50">
            {de ? "Fertigen Schnitt hochladen – der neueste wird gepostet" : "Upload the finished cut(s) – the newest one gets posted"}
          </p>
        </div>
        {canEditCuts && (
          <DropZone
            role="va"
            token={token}
            itemId={item.id}
            lang={lang}
            label={de ? "Fertige Schnitte hier ablegen oder klicken" : "Drop the Instagram cuts here or click"}
          />
        )}
        <AssetGallery uploads={[...cuts].reverse()} token={token} itemId={item.id} canDelete={canEditCuts} lang={lang} />
      </section>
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
  token,
  lang,
}: {
  client: ContentClient;
  item: ContentItem;
  member: ContentMember | null;
  inspo: ContentInspo | null;
  uploads: ContentUpload[];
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
  const brand = brandOf(client);

  return (
    <div className="space-y-4">
      <section className="glass-card rounded-3xl p-5">
        <div className="flex flex-col gap-5 lg:flex-row">
          <div className="min-w-0 flex-1 space-y-3">
            <h1 className="text-2xl font-semibold">{item.title}</h1>
            <div className="flex flex-wrap gap-1.5">
              <Chip className={TINT[item.status]}>{de ? STATUS_LABEL[item.status] : STATUS_EN[item.status]}</Chip>
              <Chip>{item.kind === "story" ? "Story" : "Reel"}</Chip>
              {item.area && <Chip>{item.area}</Chip>}
              {member && <Chip>🎥 {member.name}</Chip>}
              {item.publish_at && (
                <Chip>
                  {de ? "Posten" : "Goes live"} {fmt(item.publish_at)}
                </Chip>
              )}
            </div>
            {item.brief && <p className="whitespace-pre-line text-sm text-white/80">{item.brief}</p>}
            <JobSteps item={item} lang={lang} />
            {item.shot_plan && item.shot_plan.length > 0 && (
              <p className="text-[11px] text-white/40">
                {de ? "Immer dabei" : "Always"} ({brand.name}): {brand.checklist.join(", ")}
              </p>
            )}
            {item.note_va && (
              <p className="rounded-xl border-l-4 border-amber-500 bg-amber-500/10 p-3 text-sm">
                <strong>{de ? "Änderungswunsch:" : "Changes requested:"}</strong> {item.note_va}
              </p>
            )}
          </div>
          <div className="flex gap-4">
            <div className="w-full sm:w-72">
              <EditNotes token={token} itemId={item.id} initial={item.edit_notes ?? []} lang={lang} />
            </div>
            <div className="w-56 shrink-0 sm:w-64">
              <InspoPanel url={item.inspo_url ?? inspo?.url ?? null} thumb={inspo?.thumb_data ?? inspo?.thumbnail_url ?? null} lang={lang} />
            </div>
          </div>
        </div>
      </section>

      <JobFiles item={item} member={member} uploads={uploads} token={token} lang={lang} />
    </div>
  );
}
