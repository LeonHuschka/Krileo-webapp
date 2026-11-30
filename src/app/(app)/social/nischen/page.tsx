import Link from "next/link";
import { Eye, ExternalLink, Heart, MessageCircle, Pencil, Plus, Send, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ActionForm } from "@/components/content/action-form";
import { contentDb } from "@/lib/content/db";
import { currentClient } from "@/lib/content/social";
import type { ContentNiche, NicheAnchor } from "@/lib/content/types";
import { deleteNiche, saveNiche } from "../actions";
import { Glass, NoClient, PageHeader, PillTabs, fmtNum, inputCls } from "../shared";

export const dynamic = "force-dynamic";

/** instagram.com/<user>/reel/<code>/ → embeddable player URL. */
function embedUrl(url: string): string | null {
  const m = url.match(/instagram\.com\/(?:[^/]+\/)?(reel|p)\/([A-Za-z0-9_-]+)/);
  return m ? `https://www.instagram.com/${m[1]}/${m[2]}/embed/` : null;
}

export default async function NischenPage({
  searchParams,
}: {
  searchParams: { n?: string; edit?: string; neu?: string };
}) {
  const { client } = await currentClient();
  if (!client) {
    return (
      <div className="space-y-6 p-4 md:p-6">
        <PageHeader title="Nischen" />
        <NoClient />
      </div>
    );
  }
  const { data } = await contentDb()
    .from("content_niches")
    .select("*")
    .eq("client_id", client.id)
    .order("position");
  const niches = (data ?? []) as ContentNiche[];
  const creating = searchParams.neu === "1";
  const niche = creating ? undefined : niches.find((n) => n.slug === searchParams.n) ?? niches[0];
  const editing = !!niche && searchParams.edit === "1";

  return (
    <div className="space-y-5 p-4 md:p-6">
      <PageHeader
        title="Nischen"
        subtitle="Pro Nische zwei virale Anker-Reels als Richtung. Die Baseline bleibt, der Rahmen davor wechselt jedes Mal."
      >
        {niche && !editing && (
          <Button asChild size="sm" variant="outline">
            <Link href={`/social/nischen?n=${niche.slug}&edit=1`}>
              <Pencil /> Bearbeiten
            </Link>
          </Button>
        )}
        {!creating && (
          <Button asChild size="sm" className="bg-violet-500 text-white hover:bg-violet-400">
            <Link href="/social/nischen?neu=1">
              <Plus /> Nische
            </Link>
          </Button>
        )}
      </PageHeader>

      {niches.length > 0 && (
        <PillTabs
          current={creating ? "__neu" : niche?.slug ?? ""}
          tabs={niches.map((n) => ({ key: n.slug, label: n.name, href: `/social/nischen?n=${n.slug}` }))}
        />
      )}

      {creating || editing ? (
        <NicheForm clientId={client.id} niche={niche} />
      ) : !niche ? (
        <div className="rounded-2xl border border-dashed border-white/15 py-16 text-center text-sm text-white/50">
          Für {client.name} sind noch keine Nischen angelegt.
        </div>
      ) : (
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
          <div className="grid gap-4 sm:grid-cols-2">
            {niche.anchors.map((a, i) => (
              <AnchorCard key={a.url} anchor={a} index={i} />
            ))}
            {niche.anchors.length < 2 && (
              <Link
                href={`/social/nischen?n=${niche.slug}&edit=1`}
                className="flex min-h-[300px] items-center justify-center rounded-2xl border border-dashed border-white/15 text-sm text-white/50 hover:bg-white/5"
              >
                <Plus className="mr-1 h-4 w-4" /> Anker-Reel hinzufügen
              </Link>
            )}
          </div>

          <div className="space-y-4">
            <Glass>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-xl font-semibold">{niche.name}</h2>
                {niche.who && (
                  <span className="rounded-full bg-violet-500/20 px-2.5 py-0.5 text-xs font-medium text-violet-200">{niche.who}</span>
                )}
              </div>
              {niche.offer && <p className="mt-1 text-sm text-white/60">{niche.offer}</p>}
              {niche.baseline && (
                <div className="mt-4 rounded-xl border border-white/10 bg-black/20 p-3">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-violet-300">Baseline</div>
                  <p className="mt-1 text-sm text-white/85">{niche.baseline}</p>
                </div>
              )}
            </Glass>

            <Glass>
              <h3 className="text-sm font-semibold uppercase tracking-wider text-white/60">Rahmen</h3>
              <p className="mt-0.5 text-xs text-white/45">Was in den ersten Sekunden vor oder über der Baseline liegt. Jede Woche ein anderer.</p>
              <ol className="mt-3 grid gap-2 md:grid-cols-2">
                {niche.frames.map((f, i) => (
                  <li key={`${i}-${f.title}`} className="rounded-xl border border-white/10 bg-white/[0.04] p-3">
                    <div className="flex items-center gap-2">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-violet-500 text-[11px] font-bold text-white">
                        {i + 1}
                      </span>
                      <span className="text-sm font-semibold">{f.title}</span>
                    </div>
                    <p className="mt-1.5 text-sm text-white/75">{f.text}</p>
                  </li>
                ))}
              </ol>
            </Glass>

            {(niche.note || niche.legal) && (
              <div className="space-y-2">
                {niche.note && <p className="rounded-xl border border-sky-400/25 bg-sky-500/10 px-3 py-2 text-sm text-sky-100">{niche.note}</p>}
                {niche.legal && (
                  <p className="rounded-xl border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-100">
                    <span className="font-semibold">Pflichthinweis: </span>
                    {niche.legal}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function AnchorCard({ anchor: a, index }: { anchor: NicheAnchor; index: number }) {
  const src = embedUrl(a.url);
  return (
    <article className="glass-card flex flex-col overflow-hidden rounded-2xl">
      <div className="flex items-center justify-between gap-2 px-3 pt-3">
        <span className="rounded-full bg-violet-500 px-2 py-0.5 text-[11px] font-bold text-white">Anker {index + 1}</span>
        <a href={a.url} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-xs text-white/60 hover:text-white">
          @{a.account || "Instagram"} <ExternalLink className="h-3 w-3" />
        </a>
      </div>
      {src && (
        <div className="mx-3 mt-2 overflow-hidden rounded-xl bg-white">
          <iframe
            src={src}
            title={`Reel von @${a.account}`}
            className="block h-[560px] w-full"
            loading="lazy"
            scrolling="no"
            allow="autoplay; encrypted-media"
          />
        </div>
      )}
      <div className="grid grid-cols-4 gap-1 px-3 pt-3 text-center">
        <Stat icon={<Eye className="h-3.5 w-3.5" />} value={a.views} label="Aufrufe" />
        <Stat icon={<Heart className="h-3.5 w-3.5" />} value={a.likes} label="Likes" />
        <Stat icon={<MessageCircle className="h-3.5 w-3.5" />} value={a.comments} label="Kommentare" />
        <Stat icon={<Send className="h-3.5 w-3.5" />} value={a.shares} label="Geteilt" />
      </div>
      <div className="space-y-2 p-3 text-sm">
        {a.shows && (
          <p>
            <span className="text-white/45">Was man sieht: </span>
            <span className="text-white/85">{a.shows}</span>
          </p>
        )}
        {a.why && (
          <p>
            <span className="text-white/45">Warum es läuft: </span>
            <span className="text-white/85">{a.why}</span>
          </p>
        )}
      </div>
    </article>
  );
}

function Stat({ icon, value, label }: { icon: React.ReactNode; value: number | null; label: string }) {
  return (
    <div className="rounded-lg bg-white/[0.06] px-1 py-1.5" title={label}>
      <div className="flex items-center justify-center gap-1 text-white/50">{icon}</div>
      <div className="mt-0.5 text-sm font-semibold tabular-nums">{fmtNum(value)}</div>
    </div>
  );
}

const labelCls = "mb-1 block text-xs font-medium text-white/60";
const areaCls = `${inputCls} min-h-[64px] resize-y`;

/** Edit or create a niche: two anchors, baseline, up to eight frames. */
function NicheForm({ clientId, niche }: { clientId: string; niche?: ContentNiche }) {
  const anchors = [0, 1].map((i) => niche?.anchors[i]);
  const frames = Array.from({ length: 8 }, (_, i) => niche?.frames[i]);
  const num = (n: number | null | undefined) => (n === null || n === undefined ? "" : String(n));
  const back = niche ? `/social/nischen?n=${niche.slug}` : "/social/nischen";

  return (
    <div className="space-y-4">
      <ActionForm action={saveNiche} success="Gespeichert" className="space-y-4">
        <input type="hidden" name="client_id" value={clientId} />
        {niche && <input type="hidden" name="id" value={niche.id} />}

        <Glass className="grid gap-3 md:grid-cols-2">
          <label>
            <span className={labelCls}>Name der Nische</span>
            <input name="name" defaultValue={niche?.name} placeholder="z. B. Head Spa" className={inputCls} required />
          </label>
          <label>
            <span className={labelCls}>Wer dreht</span>
            <input name="who" defaultValue={niche?.who ?? ""} placeholder="z. B. Anita" className={inputCls} />
          </label>
          <label className="md:col-span-2">
            <span className={labelCls}>Angebot und Preise</span>
            <input name="offer" defaultValue={niche?.offer ?? ""} className={inputCls} />
          </label>
          <label className="md:col-span-2">
            <span className={labelCls}>Baseline: der Kern-Shot, der immer gleich bleiben darf</span>
            <textarea name="baseline" defaultValue={niche?.baseline ?? ""} className={areaCls} />
          </label>
        </Glass>

        <div className="grid gap-4 lg:grid-cols-2">
          {anchors.map((a, i) => (
            <Glass key={i} className="space-y-3">
              <h3 className="text-sm font-semibold">Anker-Reel {i + 1}</h3>
              <label className="block">
                <span className={labelCls}>Instagram-Link</span>
                <input name={`a${i}_url`} defaultValue={a?.url ?? ""} placeholder="https://www.instagram.com/…/reel/…/" className={inputCls} />
              </label>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                <label className="col-span-2 sm:col-span-1">
                  <span className={labelCls}>Account</span>
                  <input name={`a${i}_account`} defaultValue={a?.account ?? ""} placeholder="aus dem Link" className={inputCls} />
                </label>
                <label>
                  <span className={labelCls}>Aufrufe</span>
                  <input name={`a${i}_views`} defaultValue={num(a?.views)} placeholder="348K" className={inputCls} />
                </label>
                <label>
                  <span className={labelCls}>Likes</span>
                  <input name={`a${i}_likes`} defaultValue={num(a?.likes)} className={inputCls} />
                </label>
                <label>
                  <span className={labelCls}>Kommentare</span>
                  <input name={`a${i}_comments`} defaultValue={num(a?.comments)} className={inputCls} />
                </label>
                <label>
                  <span className={labelCls}>Geteilt</span>
                  <input name={`a${i}_shares`} defaultValue={num(a?.shares)} className={inputCls} />
                </label>
              </div>
              <label className="block">
                <span className={labelCls}>Was man sieht</span>
                <textarea name={`a${i}_shows`} defaultValue={a?.shows ?? ""} className={areaCls} />
              </label>
              <label className="block">
                <span className={labelCls}>Warum es läuft</span>
                <textarea name={`a${i}_why`} defaultValue={a?.why ?? ""} className={areaCls} />
              </label>
            </Glass>
          ))}
        </div>

        <Glass className="space-y-2">
          <h3 className="text-sm font-semibold">Rahmen</h3>
          <p className="text-xs text-white/45">Leere Zeilen werden ignoriert.</p>
          {frames.map((f, i) => (
            <div key={i} className="grid gap-2 md:grid-cols-[220px_1fr]">
              <input name={`f${i}_title`} defaultValue={f?.title ?? ""} placeholder={`Rahmen ${i + 1}: Titel`} className={inputCls} />
              <input name={`f${i}_text`} defaultValue={f?.text ?? ""} placeholder="Was passiert, welcher Satz, welcher Text" className={inputCls} />
            </div>
          ))}
        </Glass>

        <Glass className="grid gap-3 md:grid-cols-2">
          <label>
            <span className={labelCls}>Hinweis (optional)</span>
            <textarea name="note" defaultValue={niche?.note ?? ""} className={areaCls} />
          </label>
          <label>
            <span className={labelCls}>Pflichthinweis (optional)</span>
            <textarea name="legal" defaultValue={niche?.legal ?? ""} className={areaCls} />
          </label>
        </Glass>

        <div className="flex items-center gap-2">
          <Button type="submit" className="bg-violet-500 text-white hover:bg-violet-400">
            Speichern
          </Button>
          <Button asChild variant="outline">
            <Link href={back}>Abbrechen</Link>
          </Button>
        </div>
      </ActionForm>

      {niche && (
        <ActionForm action={deleteNiche} confirm={`Nische „${niche.name}“ wirklich löschen?`}>
          <input type="hidden" name="id" value={niche.id} />
          <button className="flex items-center gap-1 text-xs text-rose-300 hover:text-rose-200">
            <Trash2 className="h-3.5 w-3.5" /> Nische löschen
          </button>
        </ActionForm>
      )}
    </div>
  );
}
