import { Eye, ExternalLink, Heart, MessageCircle, Send } from "lucide-react";
import { contentDb } from "@/lib/content/db";
import { currentClient } from "@/lib/content/social";
import type { ContentNiche, NicheAnchor } from "@/lib/content/types";
import { Glass, NoClient, PageHeader, PillTabs, fmtNum } from "../shared";

export const dynamic = "force-dynamic";

/** instagram.com/<user>/reel/<code>/ → embeddable player URL. */
function embedUrl(url: string): string | null {
  const m = url.match(/instagram\.com\/(?:[^/]+\/)?(reel|p)\/([A-Za-z0-9_-]+)/);
  return m ? `https://www.instagram.com/${m[1]}/${m[2]}/embed/` : null;
}

export default async function NischenPage({ searchParams }: { searchParams: { n?: string } }) {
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
  const niche = niches.find((n) => n.slug === searchParams.n) ?? niches[0];

  return (
    <div className="space-y-5 p-4 md:p-6">
      <PageHeader
        title="Nischen"
        subtitle="Pro Nische ein virales Anker-Reel als Richtung. Die Baseline bleibt, der Rahmen davor wechselt jedes Mal."
      />

      {!niche ? (
        <div className="rounded-2xl border border-dashed border-white/15 py-16 text-center text-sm text-white/50">
          Für {client.name} sind noch keine Nischen angelegt.
        </div>
      ) : (
        <>
          <PillTabs
            current={niche.slug}
            tabs={niches.map((n) => ({ key: n.slug, label: n.name, href: `/social/nischen?n=${n.slug}` }))}
          />

          <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
            <div className="grid gap-4 sm:grid-cols-2">
              {niche.anchors.map((a, i) => (
                <AnchorCard key={a.url} anchor={a} index={i} />
              ))}
            </div>

            <div className="space-y-4">
              <Glass>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="text-xl font-semibold">{niche.name}</h2>
                  {niche.who && (
                    <span className="rounded-full bg-violet-500/20 px-2.5 py-0.5 text-xs font-medium text-violet-200">
                      {niche.who}
                    </span>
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
                    <li key={f.title} className="rounded-xl border border-white/10 bg-white/[0.04] p-3">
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
                  {niche.note && (
                    <p className="rounded-xl border border-sky-400/25 bg-sky-500/10 px-3 py-2 text-sm text-sky-100">{niche.note}</p>
                  )}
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
        </>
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
          @{a.account} <ExternalLink className="h-3 w-3" />
        </a>
      </div>
      {src ? (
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
      ) : null}
      <div className="grid grid-cols-4 gap-1 px-3 pt-3 text-center">
        <Stat icon={<Eye className="h-3.5 w-3.5" />} value={a.views} label="Aufrufe" />
        <Stat icon={<Heart className="h-3.5 w-3.5" />} value={a.likes} label="Likes" />
        <Stat icon={<MessageCircle className="h-3.5 w-3.5" />} value={a.comments} label="Kommentare" />
        <Stat icon={<Send className="h-3.5 w-3.5" />} value={a.shares} label="Geteilt" />
      </div>
      <div className="space-y-2 p-3 text-sm">
        <p>
          <span className="text-white/45">Was man sieht: </span>
          <span className="text-white/85">{a.shows}</span>
        </p>
        <p>
          <span className="text-white/45">Warum es läuft: </span>
          <span className="text-white/85">{a.why}</span>
        </p>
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
