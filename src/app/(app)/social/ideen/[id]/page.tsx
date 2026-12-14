import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, Sparkles, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ActionForm } from "@/components/content/action-form";
import { ReelEmbed, embedUrl } from "@/components/content/reel";
import { PhonePreview } from "@/components/content/team-shell";
import { brandOf } from "@/lib/content/brand";
import { contentDb } from "@/lib/content/db";
import type { ContentClient, ContentIdea, ContentMember, ContentNiche } from "@/lib/content/types";
import { deleteIdea, saveIdea, setIdeaStatus } from "../../actions";
import { Glass, fmtNum, inputCls } from "../../shared";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const labelCls = "mb-1 block text-xs font-medium text-white/60";
const areaCls = `${inputCls} min-h-[60px] resize-y`;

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
          {idea.request && (
            <PhonePreview name={members.find((m) => m.id === idea.member_id)?.name ?? "sie"} title={idea.title} text={idea.request} />
          )}
        </div>

        <div className="space-y-4">
          {/* key: after a save or a rewrite the fields show what is saved now */}
          <ActionForm key={idea.updated_at} action={saveIdea} success="Erledigt" className="space-y-4">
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

              <Glass className="space-y-4">
                <label className="block">
                  <span className="mb-1 block text-sm font-semibold">Für die Frau</span>
                  <span className="mb-2 block text-xs text-white/50">Kurz, was sie dreht und sagt. Genau so steht es auf ihrem Handy.</span>
                  <textarea
                    name="request"
                    rows={7}
                    required
                    defaultValue={idea.request ?? ""}
                    className={`${areaCls} text-base leading-relaxed`}
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-sm font-semibold">Für den Cutter</span>
                  <span className="mb-2 block text-xs text-white/50">
                    Ein Punkt pro Zeile. Deutsch geht auch, wird beim Speichern automatisch ins Englische übersetzt.
                  </span>
                  <textarea name="cutter_notes" rows={5} defaultValue={idea.cutter_notes.join("\n")} className={areaCls} />
                </label>
              </Glass>

              <Glass className="grid gap-3 md:grid-cols-[1fr_280px]">
                <label>
                  <span className={labelCls}>Caption</span>
                  <textarea name="caption" defaultValue={idea.caption ?? ""} className={`${areaCls} min-h-[110px]`} />
                </label>
                <label>
                  <span className={labelCls}>Vorbild (Instagram- oder TikTok-Link)</span>
                  <input name="inspo_url" defaultValue={idea.inspo_url ?? ""} className={inputCls} />
                </label>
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

              {!locked && (
                <Glass className="space-y-2">
                  <textarea
                    name="comment"
                    placeholder="Was soll Claude ändern? z. B. „Hook direkter, mit Kundinnen-Frage starten“. Claude nimmt dabei alles, was oben steht, als Grundlage."
                    className={areaCls}
                  />
                  <Button type="submit" name="intent" value="rewrite" size="sm" variant="outline">
                    <Sparkles /> Neu schreiben lassen
                  </Button>
                  <p className="text-[11px] text-white/45">Dauert etwa eine halbe Minute. Danach stehen Titel, Text, Cutter-Punkte und Caption neu in den Feldern.</p>
                </Glass>
              )}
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
            <div className="flex flex-wrap items-center gap-4">
                <ActionForm action={setIdeaStatus} confirm="Idee verwerfen?">
                  <input type="hidden" name="id" value={idea.id} />
                  <input type="hidden" name="status" value="verworfen" />
                  <button className="text-xs text-white/60 hover:text-white">Verwerfen</button>
                </ActionForm>
                <ActionForm action={deleteIdea} confirm="Diese Idee endgültig löschen?">
                  <input type="hidden" name="id" value={idea.id} />
                  <input type="hidden" name="back" value="1" />
                  <button className="flex items-center gap-1 text-xs text-rose-300 hover:text-rose-200">
                    <Trash2 className="h-3.5 w-3.5" /> Löschen
                  </button>
                </ActionForm>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
