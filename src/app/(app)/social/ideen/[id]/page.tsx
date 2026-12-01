import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, Sparkles, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ActionForm } from "@/components/content/action-form";
import { ReelEmbed, embedUrl } from "@/components/content/reel";
import { brandOf } from "@/lib/content/brand";
import { contentDb } from "@/lib/content/db";
import type { ContentClient, ContentIdea, ContentMember, ContentNiche, Shot } from "@/lib/content/types";
import { rewriteIdeaAction, saveIdea, setIdeaStatus } from "../../actions";
import { Glass, fmtNum, inputCls } from "../../shared";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const labelCls = "mb-1 block text-xs font-medium text-white/60";
const areaCls = `${inputCls} min-h-[60px] resize-y`;
const WHO: { value: Shot["who"]; label: string }[] = [
  { value: "member", label: "Frau filmt" },
  { value: "cutter", label: "Cutterin" },
  { value: "archiv", label: "Archiv" },
];

export default async function IdeaPage({ params }: { params: { id: string } }) {
  if (!/^[0-9a-f-]{36}$/.test(params.id)) notFound();
  const db = contentDb();
  const { data: idea } = await db.from("content_ideas").select("*").eq("id", params.id).maybeSingle<ContentIdea>();
  if (!idea) notFound();
  const [{ data: client }, { data: mRows }, { data: niche }] = await Promise.all([
    db.from("content_clients").select("*").eq("id", idea.client_id).single<ContentClient>(),
    db.from("content_members").select("*").eq("client_id", idea.client_id).eq("active", true).order("position"),
    idea.niche_id
      ? db.from("content_niches").select("*").eq("id", idea.niche_id).maybeSingle<ContentNiche>()
      : Promise.resolve({ data: null }),
  ]);
  if (!client) notFound();
  const members = (mRows ?? []) as ContentMember[];
  const n = niche as ContentNiche | null;
  const brand = brandOf(client);
  const rows: (Shot | null)[] = [...idea.shots, null, null];
  const locked = !!idea.item_id;

  return (
    <div className="space-y-5 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/social/ideen" className="inline-flex items-center gap-1 text-sm text-white/70 hover:text-white">
          <ChevronLeft className="h-4 w-4" /> Ideen
        </Link>
        <span className="text-xs text-white/50">
          {n?.name ?? "Ohne Nische"}
          {n && brand.series[n.slug] ? ` · ${brand.series[n.slug]}` : ""}
          {idea.source === "ai" ? " · von Claude" : ""}
        </span>
      </div>

      <div className="grid items-start gap-5 xl:grid-cols-[400px_minmax(0,1fr)]">
        <div className="space-y-3 xl:sticky xl:top-4">
          {idea.inspo_url && embedUrl(idea.inspo_url) ? (
            <ReelEmbed url={idea.inspo_url} title="Vorbild" height={620} />
          ) : (
            <div className="flex h-40 items-center justify-center rounded-xl border border-dashed border-white/15 px-6 text-center text-sm text-white/45">
              Kein Vorbild-Video. Rechts unter „Vorbild“ einen Instagram- oder TikTok-Link einfügen.
            </div>
          )}
          {idea.inspo_url && (
            <p className="text-xs text-white/55">
              <a href={idea.inspo_url} target="_blank" rel="noreferrer" className="underline">
                Vorbild öffnen
              </a>
              {idea.inspo_account ? ` · @${idea.inspo_account}` : ""}
              {idea.inspo_views ? ` · ${fmtNum(idea.inspo_views)} Aufrufe` : ""}
            </p>
          )}
          {idea.why_now && (
            <p className="rounded-lg bg-violet-500/15 px-3 py-2 text-sm text-violet-100">Warum jetzt: {idea.why_now}</p>
          )}
          <Glass className="space-y-1 text-xs text-white/70">
            <p className="font-semibold text-white/85">{brand.name} (macht die Cutterin automatisch mit)</p>
            {brand.checklist.map((c) => (
              <p key={c}>✓ {c}</p>
            ))}
          </Glass>
        </div>

        <div className="space-y-4">
          <ActionForm action={saveIdea} success="Gespeichert" className="space-y-4">
            <input type="hidden" name="id" value={idea.id} />
            <fieldset disabled={locked} className="contents">
              <Glass className="grid gap-3 md:grid-cols-[1fr_220px]">
                <label>
                  <span className={labelCls}>Titel</span>
                  <input name="title" defaultValue={idea.title} className={inputCls} />
                </label>
                <label>
                  <span className={labelCls}>Wer dreht</span>
                  <select name="member_id" defaultValue={idea.member_id ?? ""} className={inputCls}>
                    <option value="">bitte wählen</option>
                    {members.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} ({m.area})
                      </option>
                    ))}
                  </select>
                </label>
              </Glass>

              <Glass className="space-y-3">
                <h2 className="text-sm font-semibold">Hook: die ersten 2 Sekunden</h2>
                {idea.hooks.map((h, i) => (
                  <label key={i} className="flex items-start gap-2 text-sm">
                    <input type="radio" name="hook_choice" value={h} defaultChecked={h === idea.hook || (!idea.hook && i === 0)} className="mt-1" />
                    <span>„{h}“</span>
                  </label>
                ))}
                <label className="flex items-start gap-2 text-sm">
                  <input type="radio" name="hook_choice" value="custom" className="mt-2.5" />
                  <input name="hook_custom" placeholder="Eigener Hook" className={inputCls} />
                </label>
                <div className="grid gap-3 md:grid-cols-3">
                  <label>
                    <span className={labelCls}>Spannung (Mitte)</span>
                    <textarea name="tension" defaultValue={idea.tension ?? ""} className={areaCls} />
                  </label>
                  <label>
                    <span className={labelCls}>Belohnung (Ende)</span>
                    <textarea name="reward" defaultValue={idea.reward ?? ""} className={areaCls} />
                  </label>
                  <label>
                    <span className={labelCls}>Brücke zur Oase</span>
                    <textarea name="bridge" defaultValue={idea.bridge ?? ""} className={areaCls} />
                  </label>
                </div>
              </Glass>

              <Glass className="space-y-2">
                <h2 className="text-sm font-semibold">Shots</h2>
                <p className="text-xs text-white/45">
                  So sieht es die Frau unter „Meine Videos“, mit einem Upload pro Shot. Leere Zeilen werden ignoriert.
                </p>
                {rows.map((s, i) => (
                  <div key={i} className="grid gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-2.5 md:grid-cols-[28px_130px_1fr_1fr_1fr_70px]">
                    <span className="pt-2 text-center text-xs font-bold text-violet-300">{i + 1}</span>
                    <select name={`s${i}_who`} defaultValue={s?.who ?? "member"} className={inputCls}>
                      {WHO.map((w) => (
                        <option key={w.value} value={w.value}>
                          {w.label}
                        </option>
                      ))}
                    </select>
                    <textarea name={`s${i}_what`} defaultValue={s?.what ?? ""} placeholder="Was wird gefilmt" className={areaCls} />
                    <textarea name={`s${i}_say`} defaultValue={s?.say ?? ""} placeholder="Was sie sagt" className={areaCls} />
                    <textarea name={`s${i}_text`} defaultValue={s?.text ?? ""} placeholder="Text im Bild" className={areaCls} />
                    <input name={`s${i}_sec`} defaultValue={s?.seconds ?? ""} placeholder="Sek." className={inputCls} />
                  </div>
                ))}
              </Glass>

              <Glass className="grid gap-3 md:grid-cols-2">
                <label>
                  <span className={labelCls}>Was sie braucht (eine Zeile pro Sache)</span>
                  <textarea name="props" defaultValue={idea.props.join("\n")} className={areaCls} />
                </label>
                <label>
                  <span className={labelCls}>Hinweise für die Cutterin (eine Zeile pro Hinweis)</span>
                  <textarea name="cutter_notes" defaultValue={idea.cutter_notes.join("\n")} className={areaCls} />
                </label>
                <label>
                  <span className={labelCls}>Caption</span>
                  <textarea name="caption" defaultValue={idea.caption ?? ""} className={`${areaCls} min-h-[110px]`} />
                </label>
                <div className="space-y-3">
                  <label className="block">
                    <span className={labelCls}>Pflichthinweis</span>
                    <textarea name="legal" defaultValue={idea.legal ?? n?.legal ?? ""} className={areaCls} />
                  </label>
                  <label className="block">
                    <span className={labelCls}>Vorbild (Instagram- oder TikTok-Link)</span>
                    <input name="inspo_url" defaultValue={idea.inspo_url ?? ""} className={inputCls} />
                  </label>
                  <label className="block">
                    <span className={labelCls}>Was wir uns abschauen</span>
                    <input name="inspo_why" defaultValue={idea.inspo_why ?? ""} className={inputCls} />
                  </label>
                </div>
              </Glass>

              <Glass className="flex flex-wrap items-end gap-3">
                <label>
                  <span className={labelCls}>Drehtag (leer = nächster freier Tag)</span>
                  <input name="shoot_due" type="date" className={inputCls} />
                </label>
                <Button type="submit" name="intent" value="save" variant="outline">
                  Speichern
                </Button>
                <Button type="submit" name="intent" value="approve" className="bg-emerald-600 text-white hover:bg-emerald-500">
                  Speichern und freigeben
                </Button>
              </Glass>
            </fieldset>
          </ActionForm>

          {locked ? (
            <p className="text-sm text-white/60">
              Schon freigegeben.{" "}
              <Link href={`/social/video/${idea.item_id}`} className="underline">
                Zum Drehauftrag
              </Link>
            </p>
          ) : (
            <div className="grid gap-4 md:grid-cols-[1fr_auto]">
              <ActionForm action={rewriteIdeaAction} success="Neu geschrieben" className="flex flex-col gap-2">
                <input type="hidden" name="id" value={idea.id} />
                <textarea
                  name="comment"
                  placeholder="Was soll Claude ändern? z. B. „Hook direkter, mit Kundinnen-Frage starten“"
                  className={areaCls}
                />
                <Button size="sm" variant="outline" className="self-start">
                  <Sparkles /> Neu schreiben lassen
                </Button>
              </ActionForm>
              <ActionForm action={setIdeaStatus} confirm="Idee verwerfen?">
                <input type="hidden" name="id" value={idea.id} />
                <input type="hidden" name="status" value="verworfen" />
                <button className="flex items-center gap-1 text-xs text-rose-300 hover:text-rose-200">
                  <Trash2 className="h-3.5 w-3.5" /> Verwerfen
                </button>
              </ActionForm>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
