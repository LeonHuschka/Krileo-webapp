import { AssetGallery, DownloadAll, DropZone } from "@/components/content/asset-panel";
import { EditNotes } from "@/components/content/edit-notes";
import { ReelEmbed, embedUrl } from "@/components/content/reel";
import { EDITOR_CHECKLIST_EN, brandOf } from "@/lib/content/brand";
import { QuotedText } from "@/components/content/quoted-text";
import { isoToLocal } from "@/lib/content/time";
import type { ContentClient, ContentInspo, ContentItem, ContentMember, ContentUpload, EditPlan } from "@/lib/content/types";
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
 * What the team member was asked to film: the short request (her exact
 * words), older jobs also their shot list. Then what she needs.
 */
export function JobRequest({ item, props = [], lang }: { item: ContentItem; props?: string[]; lang: Lang }) {
  const de = lang === "de";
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
      {props.length > 0 && (
        <p className="text-sm text-white/55">
          {de ? "Braucht" : "Needs"}: {props.join(", ")}
        </p>
      )}
    </div>
  );
}

/**
 * The editor's plan: the cut beat by beat (beat 1 = hook) with the German
 * on-screen text and its English meaning, then music, ending, length, notes.
 */
export function EditPlanView({ plan, lang }: { plan: EditPlan; lang: Lang }) {
  const de = lang === "de";
  const rows: [string, React.ReactNode][] = [
    [de ? "Musik" : "Music", plan.music],
    [de ? "Ende" : "Ending", plan.ending],
    [de ? "Länge" : "Length", plan.length ? `${plan.length} s` : null],
  ];
  return (
    <div className="space-y-3">
      {plan.story && <p className="text-sm leading-relaxed text-white/85">{plan.story}</p>}
      {plan.beats.length > 0 && (
        <ol className="space-y-1.5">
          {plan.beats.map((b, i) => (
            <li key={i} className="grid grid-cols-[64px_minmax(0,1fr)] gap-3 rounded-xl bg-white/[0.04] px-3 py-2.5">
              <div className="space-y-1 text-xs text-white/55">
                <span className="block font-mono">{b.at || `#${i + 1}`}</span>
                {i === 0 && (
                  <span className="inline-block rounded-full bg-amber-400/90 px-1.5 py-0.5 text-[10px] font-semibold text-black">HOOK</span>
                )}
              </div>
              <div className="min-w-0 space-y-1.5 text-sm">
                {b.clip && <p className="text-white/90">{b.clip}</p>}
                {b.text && (
                  <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                    <span className="rounded-md bg-[#2F4A3F] px-2 py-0.5 text-[#F7E5C5]">{b.text}</span>
                    {b.text_en && <span className="text-xs text-white/50">= {b.text_en}</span>}
                  </p>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
      <dl className="grid grid-cols-[72px_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-sm">
        {rows
          .filter(([, v]) => v)
          .map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-white/50">{k}</dt>
              <dd className="text-white/85">{v}</dd>
            </div>
          ))}
      </dl>
      {plan.notes.length > 0 && (
        <ul className="list-disc space-y-0.5 pl-5 text-sm text-white/75">
          {plan.notes.map((n, i) => (
            <li key={i}>{n}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Every job, for the editor: the brand kit in their language. */
export function BrandChecklist({ client, lang }: { client: ContentClient; lang: Lang }) {
  const brand = brandOf(client);
  const items = lang === "en" ? EDITOR_CHECKLIST_EN : brand.checklist;
  return (
    <div className="space-y-1 text-xs text-white/60">
      <p className="font-medium text-white/75">{lang === "en" ? "Every reel (brand kit)" : `Immer dabei (${brand.name})`}</p>
      <ul className="list-disc space-y-0.5 pl-4">
        {items.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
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
  const plan = item.edit_plan;

  return (
    <div className="space-y-4">
      <section className="glass-card space-y-3 rounded-3xl p-5">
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
        {item.note_va && (
          <p className="rounded-xl border-l-4 border-amber-500 bg-amber-500/10 p-3 text-sm">
            <strong>{de ? "Änderungswunsch:" : "Changes requested:"}</strong> {item.note_va}
          </p>
        )}
      </section>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="space-y-4">
          <section className="glass-card space-y-3 rounded-3xl p-5">
            <h2 className="font-semibold">{de ? "Schnittplan" : "Edit plan"}</h2>
            {plan ? <EditPlanView plan={plan} lang={lang} /> : <JobRequest item={item} lang={lang} />}
            {plan && item.brief && (
              <details className="text-xs text-white/50">
                <summary className="cursor-pointer">
                  {de ? `Auftrag an ${member?.name ?? "die Frau"}` : `What ${member?.name ?? "she"} was asked to film (German)`}
                </summary>
                <QuotedText text={item.brief} className="mt-1 text-sm text-white/70" />
              </details>
            )}
          </section>

          <section className="glass-card grid gap-4 rounded-3xl p-5 md:grid-cols-2">
            <EditNotes token={token} itemId={item.id} initial={item.edit_notes ?? []} lang={lang} />
            <BrandChecklist client={client} lang={lang} />
          </section>

          {item.caption && (
            <section className="glass-card space-y-1 rounded-3xl p-5">
              <h2 className="text-sm font-semibold">{de ? "Caption" : "Caption (German, posted automatically)"}</h2>
              <p className="whitespace-pre-line text-sm text-white/75">{item.caption}</p>
            </section>
          )}
        </div>
        <div className="lg:sticky lg:top-4">
          <p className="mb-1 text-xs text-white/50">{de ? "Vorbild" : "Inspo video"}</p>
          <InspoPanel url={item.inspo_url ?? inspo?.url ?? null} thumb={inspo?.thumb_data ?? inspo?.thumbnail_url ?? null} lang={lang} height={540} />
        </div>
      </div>

      <JobFiles item={item} member={member} uploads={uploads} token={token} lang={lang} />
    </div>
  );
}
