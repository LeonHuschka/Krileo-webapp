import Link from "next/link";
import { ArrowRight, Check, Plus, RefreshCw, RotateCcw, Sparkles, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ActionForm } from "@/components/content/action-form";
import { QuotedText } from "@/components/content/quoted-text";
import { ReelEmbed, embedUrl } from "@/components/content/reel";
import { autopilotMode, dueNextWeek } from "@/lib/content/autopilot";
import { brandOf } from "@/lib/content/brand";
import { contentDb } from "@/lib/content/db";
import { currentClient } from "@/lib/content/social";
import { daysUntil, todayIn } from "@/lib/content/time";
import type { ContentIdea, ContentMember, ContentNiche, IdeaStatus } from "@/lib/content/types";
import { cn } from "@/lib/utils";
import { approveIdea, createOwnIdea, setAutopilotAction, deleteIdea, generateIdeas, replaceIdea, setIdeaStatus } from "../actions";
import { IdeaBoard } from "./board";
import { NoClient, PageHeader, PillTabs, fmtNum, inputCls } from "../shared";

export const dynamic = "force-dynamic";
// Writing ideas (web search + script) takes a minute or two.
export const maxDuration = 300;

type Tab = IdeaStatus | "board";

const TABS: { key: Tab; label: string }[] = [
  { key: "board", label: "Übersicht" },
  { key: "neu", label: "Zum Prüfen" },
  { key: "freigegeben", label: "Freigegeben" },
  { key: "verworfen", label: "Verworfen" },
];

export default async function IdeasPage({ searchParams }: { searchParams: { s?: string; n?: string; ok?: string } }) {
  const { client } = await currentClient();
  if (!client) {
    return (
      <div className="space-y-6 p-4 md:p-6">
        <PageHeader title="Ideen" />
        <NoClient />
      </div>
    );
  }
  const tab: Tab = TABS.find((t) => t.key === searchParams.s)?.key ?? "board";
  const db = contentDb();
  const [{ data: nRows }, { data: mRows }, { data: iRows }, { data: openRows }, mode, { data: boardRows }] = await Promise.all([
    db.from("content_niches").select("*").eq("client_id", client.id).order("position"),
    db.from("content_members").select("*").eq("client_id", client.id),
    db.from("content_ideas").select("*").eq("client_id", client.id).order("created_at", { ascending: false }).limit(300),
    // What lies in each woman's "Meine Videos" right now: shoot jobs not yet sent to the editor.
    db.from("content_items").select("member_id, shoot_due").eq("client_id", client.id).eq("status", "geplant"),
    autopilotMode(client.id),
    db
      .from("content_items")
      .select("id, title, status, member_id, idea_id, shoot_due, publish_at, brief")
      .eq("client_id", client.id)
      .eq("kind", "reel")
      .or(`status.neq.veroeffentlicht,publish_at.gte.${new Date(Date.now() - 21 * 86_400_000).toISOString()}`)
      .order("publish_at", { ascending: true })
      .limit(300),
  ]);
  const goal = dueNextWeek(todayIn(client.timezone)).split("-").reverse().slice(0, 2).join(".") + ".";
  const open = (openRows ?? []) as { member_id: string | null; shoot_due: string | null }[];
  const niches = (nRows ?? []) as ContentNiche[];
  const members = (mRows ?? []) as ContentMember[];
  const all = (iRows ?? []) as ContentIdea[];
  const niche = niches.find((n) => n.slug === searchParams.n) ?? null;
  const ideas = all.filter((i) => i.status === tab && (!niche || i.niche_id === niche.id));
  const brand = brandOf(client);
  const approvedItem = searchParams.ok ? all.find((i) => i.item_id === searchParams.ok) : undefined;
  const approvedMember = approvedItem ? members.find((m) => m.id === approvedItem.member_id) : undefined;
  const qs = (patch: Record<string, string | null>) => {
    const p = new URLSearchParams();
    const s = "s" in patch ? patch.s : tab;
    const n = "n" in patch ? patch.n : niche?.slug ?? null;
    if (s && s !== "board") p.set("s", s);
    if (n) p.set("n", n);
    const q = p.toString();
    return `/social/ideen${q ? `?${q}` : ""}`;
  };

  return (
    <div className="space-y-5 p-4 md:p-6">
      <PageHeader
        title="Ideen"
        subtitle="Übersicht: pro Nische und Frau ihre aktuellen Aufträge von links nach rechts. Ein Klick öffnet den Auftrag."
      >
        <ActionForm action={generateIdeas} success="Neue Ideen sind da">
          <input type="hidden" name="client_id" value={client.id} />
          {niche && <input type="hidden" name="niche_id" value={niche.id} />}
          <Button size="sm" className="bg-violet-500 text-white hover:bg-violet-400">
            <Sparkles /> {niche ? `2 neue für ${niche.name}` : "Neue Ideen schreiben"}
          </Button>
        </ActionForm>
      </PageHeader>

      <div className="glass-card flex flex-col gap-3 rounded-2xl p-3 md:flex-row md:items-center md:justify-between">
        <div className="text-sm">
          <p className="font-semibold text-white">
            Autopilot:{" "}
            <span className={mode === "auto" ? "text-emerald-300" : mode === "manuell" ? "text-amber-300" : "text-white/50"}>
              {mode === "auto" ? "Auto" : mode === "manuell" ? "Manuell" : "Aus"}
            </span>
          </p>
          <p className="text-xs text-white/55">
            {mode === "auto"
              ? `Jede hat immer 2 offene Drehaufträge. Lädt sie hoch, schreiben die Agenten sofort neue, geprüfte Ideen direkt als Auftrag zu ihr (Ziel: Fr ${goal}).`
              : mode === "manuell"
                ? `Die Agenten schreiben und prüfen weiter, aber die Ideen warten hier unter „Zum Prüfen“. Du passt sie an und gibst frei; dann landen sie bei ihr (Ziel: Fr ${goal}).`
                : "Es werden keine neuen Aufträge automatisch geschrieben."}
          </p>
        </div>
        <div className="flex shrink-0 gap-1 rounded-full bg-white/5 p-1">
          {(["auto", "manuell"] as const).map((m) => (
            <ActionForm key={m} action={setAutopilotAction} success={m === "auto" ? "Autopilot auf Auto" : "Autopilot auf Manuell"}>
              <input type="hidden" name="client_id" value={client.id} />
              <input type="hidden" name="mode" value={m} />
              <button
                disabled={mode === m}
                className={cn(
                  "rounded-full px-4 py-1.5 text-xs font-medium transition",
                  mode === m ? (m === "auto" ? "bg-emerald-500 text-white" : "bg-amber-500 text-white") : "text-white/70 hover:bg-white/10",
                )}
              >
                {m === "auto" ? "Auto" : "Manuell"}
              </button>
            </ActionForm>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        <span className="mr-1 text-white/50">Offen bei den Mädels:</span>
        {members
          .filter((m) => m.active)
          .map((m) => {
            const mine = open.filter((o) => o.member_id === m.id);
            const late = mine.filter((o) => o.shoot_due && daysUntil(o.shoot_due, client.timezone) < 0).length;
            return (
              <a
                key={m.id}
                href={`/meine-videos?als=${m.id}`}
                target="_blank"
                rel="noreferrer"
                title={`So sieht ${m.name} es`}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full px-3 py-1 hover:bg-white/20",
                  mine.length ? "bg-white/10 text-white" : "bg-white/5 text-white/45",
                )}
              >
                {m.name}
                <span className="font-semibold">{mine.length}</span>
                {late > 0 && <span className="rounded-full bg-rose-500/80 px-1.5 text-[10px] text-white">{late} überfällig</span>}
              </a>
            );
          })}
      </div>

      {approvedItem && (
        <div className="rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-100">
          Freigegeben: „{approvedItem.title}“ liegt jetzt bei {approvedMember?.name ?? "der Frau"} unter „Meine Videos“.{" "}
          <Link href={`/social/video/${approvedItem.item_id}`} className="underline">
            Drehauftrag ansehen
          </Link>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <PillTabs
          current={tab}
          tabs={TABS.map((t) => ({
            ...t,
            href: qs({ s: t.key }),
            count: t.key === "board" ? undefined : all.filter((i) => i.status === t.key && (!niche || i.niche_id === niche.id)).length,
          }))}
        />
        <div className="flex flex-wrap gap-1.5">
          <Link
            href={qs({ n: null })}
            className={cn("rounded-full px-3 py-1 text-xs", !niche ? "bg-white/20 text-white" : "bg-white/5 text-white/70 hover:bg-white/10")}
          >
            Alle Nischen
          </Link>
          {niches.map((n) => (
            <Link
              key={n.id}
              href={qs({ n: n.slug })}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs",
                niche?.id === n.id ? "bg-white/20 text-white" : "bg-white/5 text-white/70 hover:bg-white/10",
              )}
            >
              <span className="h-2 w-2 rounded-full" style={{ background: brand.colors[n.slug] ?? "#C99A45" }} />
              {n.name}
              <span className="opacity-60">{all.filter((i) => i.niche_id === n.id && i.status === "neu").length}</span>
            </Link>
          ))}
        </div>
      </div>

      {tab === "board" ? (
        <IdeaBoard
          client={client}
          niches={niche ? [niche] : niches}
          members={members}
          items={(boardRows ?? []) as Parameters<typeof IdeaBoard>[0]["items"]}
          ideas={all}
          colors={brand.colors}
          manual={mode === "manuell"}
        />
      ) : ideas.length === 0 && tab !== "neu" ? (
        <div className="rounded-2xl border border-dashed border-white/15 py-16 text-center text-sm text-white/50">Hier ist noch nichts.</div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {tab === "neu" && (
            <details className="glass-card group rounded-2xl border border-dashed border-white/20 p-4 open:border-solid">
              <summary className="flex min-h-[180px] cursor-pointer list-none flex-col items-center justify-center gap-2 text-white/70 group-open:min-h-0 group-open:items-start">
                <Plus className="h-10 w-10 group-open:hidden" />
                <span className="text-lg font-semibold text-white">Eigene Idee</span>
                <span className="text-center text-xs text-white/50 group-open:hidden">Nische wählen, Idee in ein paar Sätzen, Claude arbeitet sie aus</span>
              </summary>
              <ActionForm action={createOwnIdea} className="mt-3 space-y-3">
                <input type="hidden" name="client_id" value={client.id} />
                <div>
                  <p className="mb-1.5 text-xs text-white/55">Nische (zwei wählen = Stitch: eine Frau dreht für beide Themen)</p>
                  <div className="flex flex-wrap gap-1.5">
                    {niches.map((n) => (
                      <label key={n.id} className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-white/5 px-3 py-1 text-xs has-[:checked]:bg-white/20">
                        <input type="checkbox" name="niche_ids" value={n.id} defaultChecked={niche?.id === n.id} className="sr-only" />
                        <span className="h-2 w-2 rounded-full" style={{ background: brand.colors[n.slug] ?? "#C99A45" }} />
                        {n.name}
                      </label>
                    ))}
                  </div>
                </div>
                <textarea
                  name="text"
                  rows={5}
                  required
                  placeholder="Deine Idee in eigenen Worten, z. B.: Tabita macht den Jod-Vitamin-C-Test mit Monster, Aldi-Saft und Paprika. Am Anfang alle 3 in die Kamera: Was denkt ihr, wer gewinnt?"
                  className={`${inputCls} min-h-[110px] resize-y`}
                />
                <input name="inspo_url" placeholder="Vorbild-Link (optional, Instagram oder TikTok)" className={inputCls} />
                <Button size="sm" className="bg-violet-500 text-white hover:bg-violet-400">
                  <Sparkles /> Von Claude ausarbeiten lassen
                </Button>
                <p className="text-[11px] text-white/45">Dauert etwa eine halbe Minute, dann öffnet sich die fertige Idee zum Prüfen.</p>
              </ActionForm>
            </details>
          )}
          {ideas.map((idea) => {
            const n = niches.find((x) => x.id === idea.niche_id);
            const m = members.find((x) => x.id === idea.member_id);
            const who = m?.name ?? "";
            return (
              <article key={idea.id} className="glass-card flex flex-col gap-3 overflow-hidden rounded-2xl p-4">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-0.5">
                    <span className="h-2 w-2 rounded-full" style={{ background: n ? brand.colors[n.slug] ?? "#C99A45" : "#C99A45" }} />
                    {n?.name ?? "Ohne Nische"}
                    {n && brand.series[n.slug] && <span className="text-white/50">· {brand.series[n.slug]}</span>}
                  </span>
                  <span className="text-white/70">{who ? `dreht: ${who}` : "wer dreht?"}</span>
                </div>

                {idea.inspo_url && embedUrl(idea.inspo_url) ? (
                  <ReelEmbed url={idea.inspo_url} title={`Vorbild für ${idea.title}`} height={470} />
                ) : (
                  <div className="flex h-24 items-center justify-center rounded-xl border border-dashed border-white/15 text-xs text-white/45">
                    Kein Vorbild-Video gefunden. In der Bearbeitung einen Link einfügen.
                  </div>
                )}
                {idea.inspo_url && (
                  <p className="text-xs text-white/50">
                    Vorbild{idea.inspo_account ? ` @${idea.inspo_account}` : ""}
                    {idea.inspo_views ? ` · ${fmtNum(idea.inspo_views)} Aufrufe` : ""}
                    {idea.inspo_why ? ` · ${idea.inspo_why}` : ""}
                  </p>
                )}

                <h3 className="text-lg font-semibold leading-snug">{idea.title}</h3>
                {idea.request ? (
                  <div className="rounded-xl bg-white/[0.06] px-3 py-2.5">
                    <p className="mb-1 text-[11px] uppercase tracking-wide text-white/45">Für {who || "die Frau"}</p>
                    <QuotedText text={idea.request} className="text-sm leading-relaxed text-white/90" />
                  </div>
                ) : (
                  <p className="text-xs text-amber-300">Noch kein Auftrag formuliert. Öffnen und 1–2 Sätze schreiben.</p>
                )}
                {idea.why_now && (
                  <p className="rounded-lg bg-violet-500/15 px-2.5 py-1.5 text-xs text-violet-100">Warum jetzt: {idea.why_now}</p>
                )}

                <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-1">
                  {tab === "neu" && (
                    <>
                      <ActionForm action={approveIdea} success="Freigegeben">
                        <input type="hidden" name="id" value={idea.id} />
                        <Button size="sm" className="bg-emerald-600 text-white hover:bg-emerald-500" disabled={!idea.member_id || !idea.request}>
                          <Check /> Freigeben
                        </Button>
                      </ActionForm>
                      <ActionForm action={replaceIdea} success="Neue Idee ist da">
                        <input type="hidden" name="id" value={idea.id} />
                        <button className="rounded-full p-1.5 text-white/60 hover:bg-white/10" title="Neue Idee statt dieser (dauert ca. 1 Minute)">
                          <RefreshCw className="h-4 w-4" />
                        </button>
                      </ActionForm>
                      <ActionForm action={deleteIdea} confirm="Diese Idee endgültig löschen?">
                        <input type="hidden" name="id" value={idea.id} />
                        <button className="rounded-full p-1.5 text-white/60 hover:bg-white/10 hover:text-rose-300" title="Löschen">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </ActionForm>
                    </>
                  )}
                  {tab === "verworfen" && (
                    <>
                      <ActionForm action={setIdeaStatus}>
                        <input type="hidden" name="id" value={idea.id} />
                        <input type="hidden" name="status" value="neu" />
                        <button className="flex items-center gap-1 rounded-full px-2 py-1 text-xs text-white/70 hover:bg-white/10">
                          <RotateCcw className="h-3.5 w-3.5" /> Wiederherstellen
                        </button>
                      </ActionForm>
                      <ActionForm action={deleteIdea} confirm="Diese Idee endgültig löschen?">
                        <input type="hidden" name="id" value={idea.id} />
                        <button className="rounded-full p-1.5 text-white/60 hover:bg-white/10 hover:text-rose-300" title="Löschen">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </ActionForm>
                    </>
                  )}
                  {tab === "freigegeben" && idea.item_id ? (
                    <Link
                      href={`/social/video/${idea.item_id}`}
                      className="ml-auto flex items-center gap-1 rounded-full bg-white/10 px-3 py-1 text-xs hover:bg-white/20"
                    >
                      Zum Drehauftrag <ArrowRight className="h-3 w-3" />
                    </Link>
                  ) : (
                    <Link
                      href={`/social/ideen/${idea.id}`}
                      className="ml-auto flex items-center gap-1 rounded-full bg-white/10 px-3 py-1 text-xs hover:bg-white/20"
                    >
                      Öffnen und bearbeiten <ArrowRight className="h-3 w-3" />
                    </Link>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
