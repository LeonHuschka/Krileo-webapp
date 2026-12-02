import Link from "next/link";
import { notFound } from "next/navigation";
import { Check, ChevronLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ActionForm } from "@/components/content/action-form";
import { CaptionField } from "@/components/content/caption-field";
import { EditNotes } from "@/components/content/edit-notes";
import { BrandChecklist, EditPlanView, InspoPanel, JobFiles, JobRequest } from "@/components/content/job-view";
import { contentDb, getItem } from "@/lib/content/db";
import { dayLong, isoToLocal, todayIn } from "@/lib/content/time";
import type {
  ContentClient,
  ContentFormat,
  ContentIdea,
  ContentInspo,
  ContentItem,
  ContentMember,
  ContentUpload,
} from "@/lib/content/types";
import { DEFAULT_AREAS } from "@/lib/content/types";
import {
  approveItem,
  deleteItem,
  markPublished,
  publishNow,
  requestReshoot,
  retryItem,
  saveItem,
  sendBackToVa,
  unscheduleItem,
} from "../../actions";
import { EditPlanFields, Glass, PillTabs, fmtNum, inputCls } from "../../shared";

export const dynamic = "force-dynamic";

type Tab = "auftrag" | "schnitt" | "videos" | "posten";

const STAGES: { key: ContentItem["status"]; label: string }[] = [
  { key: "geplant", label: "Drehen" },
  { key: "gedreht", label: "Schnitt" },
  { key: "freigabe", label: "Freigabe" },
  { key: "eingeplant", label: "Eingeplant" },
  { key: "veroeffentlicht", label: "Online" },
];

function fmt(iso: string | null, tz: string) {
  if (!iso) return null;
  const { date, time } = isoToLocal(iso, tz);
  const [y, m, d] = date.split("-");
  return `${d}.${m}.${y} ${time}`;
}

/** Where the video stands: Drehen → Schnitt → Freigabe → Eingeplant → Online. */
function Stepper({ status }: { status: ContentItem["status"] }) {
  const at = status === "fehler" ? 3 : STAGES.findIndex((s) => s.key === status);
  return (
    <ol className="flex flex-wrap items-center gap-1 text-xs">
      {STAGES.map((s, i) => {
        const done = i < at || status === "veroeffentlicht";
        const now = i === at && status !== "veroeffentlicht";
        return (
          <li key={s.key} className="flex items-center gap-1">
            {i > 0 && <span className={`h-px w-4 ${i <= at ? "bg-violet-400/60" : "bg-white/15"}`} />}
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 ${
                now
                  ? status === "fehler"
                    ? "bg-red-600 text-white"
                    : "bg-violet-500 text-white"
                  : done
                    ? "bg-emerald-500/15 text-emerald-200"
                    : "bg-white/5 text-white/45"
              }`}
            >
              {done && <Check className="h-3 w-3" />}
              {now && status === "fehler" ? "Fehler" : s.label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export default async function ContentItemPage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: { tab?: string };
}) {
  const item = await getItem(params.id);
  if (!item) notFound();
  const db = contentDb();
  const [{ data: c }, { data: mem }, { data: fmts }, { data: ups }, { data: ideaRow }, { data: inspo }] = await Promise.all([
    db.from("content_clients").select("*").eq("id", item.client_id).single<ContentClient>(),
    db.from("content_members").select("*").eq("client_id", item.client_id).order("position"),
    db.from("content_formats").select("*").eq("client_id", item.client_id).order("name"),
    db.from("content_uploads").select("*").eq("item_id", item.id).order("created_at"),
    item.idea_id
      ? db.from("content_ideas").select("props").eq("id", item.idea_id).maybeSingle<Pick<ContentIdea, "props">>()
      : Promise.resolve({ data: null }),
    item.inspo_id
      ? db.from("content_inspo").select("*").eq("id", item.inspo_id).maybeSingle<ContentInspo>()
      : Promise.resolve({ data: null }),
  ]);
  const client = c!;
  const tz = client.timezone;
  const members = (mem ?? []) as ContentMember[];
  const formats = (fmts ?? []) as ContentFormat[];
  const uploads = (ups ?? []) as ContentUpload[];
  const member = members.find((m) => m.id === item.member_id) ?? null;
  const props = (ideaRow as Pick<ContentIdea, "props"> | null)?.props ?? [];
  const insp = inspo as ContentInspo | null;
  const local = item.publish_at ? isoToLocal(item.publish_at, tz) : null;
  const files = uploads.length;

  const fallback: Tab = item.status === "geplant" ? "auftrag" : ["gedreht", "freigabe"].includes(item.status) ? "videos" : "posten";
  const tab: Tab = (["auftrag", "schnitt", "videos", "posten"] as const).find((t) => t === searchParams.tab) ?? fallback;
  const href = (t: Tab) => `/social/video/${item.id}?tab=${t}`;

  return (
    <div className="space-y-5 p-4 md:p-6">
      <Link href="/social/planung" className="inline-flex items-center gap-1 text-sm text-white/60 hover:text-white">
        <ChevronLeft className="h-4 w-4" /> Wochenplanung
      </Link>

      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">{item.title}</h1>
          <p className="text-sm text-white/60">
            {[
              member ? `🎥 ${member.name}` : "Niemand dreht",
              item.shoot_due ? `drehen bis ${dayLong(item.shoot_due)}` : null,
              local ? `posten ${local.date.split("-").reverse().join(".")} ${local.time}` : null,
            ]
              .filter(Boolean)
              .join(" · ")}
            {item.ig_permalink && (
              <>
                {" · "}
                <a href={item.ig_permalink} target="_blank" rel="noreferrer" className="underline">
                  auf Instagram
                </a>
              </>
            )}
          </p>
        </div>
        <Stepper status={item.status} />
      </header>

      {(item.note_member || item.note_va || item.publish_error) && (
        <div className="space-y-1 text-sm">
          {item.note_member && <p className="text-amber-300">Hinweis an {member?.name ?? "die Mitarbeiterin"}: {item.note_member}</p>}
          {item.note_va && <p className="text-amber-300">Hinweis an den Schnitt: {item.note_va}</p>}
          {item.publish_error && <p className="text-red-400">Fehler beim Posten: {item.publish_error}</p>}
        </div>
      )}

      <PillTabs
        current={tab}
        tabs={[
          { key: "auftrag", label: "Drehauftrag", href: href("auftrag") },
          { key: "schnitt", label: "Schnittplan", href: href("schnitt") },
          { key: "videos", label: "Videos", href: href("videos"), count: files },
          { key: "posten", label: "Caption & Posten", href: href("posten") },
        ]}
      />

      {tab === "auftrag" && (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
          <div className="space-y-4">
            <Glass className="space-y-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="font-semibold">Auftrag an {member?.name ?? "die Mitarbeiterin"}</h2>
                <span className="text-xs text-white/45">so steht es auf ihrem Handy</span>
              </div>
              <JobRequest item={item} props={props} lang="de" />
            </Glass>

            <details className="glass-card rounded-2xl p-4">
              <summary className="cursor-pointer text-sm font-medium">Auftrag ändern</summary>
              <ActionForm action={saveItem} success="Gespeichert" className="mt-4 space-y-3">
                <input type="hidden" name="id" value={item.id} />
                <div className="grid gap-3 sm:grid-cols-[1fr_200px_160px]">
                  <Field label="Titel (sieht die Mitarbeiterin)">
                    <input name="title" defaultValue={item.title} className={inputCls} />
                  </Field>
                  <Field label="Wer dreht">
                    <select name="member_id" defaultValue={item.member_id ?? ""} className={inputCls}>
                      <option value="">niemand</option>
                      {members.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                          {m.active ? "" : " (inaktiv)"}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Drehen bis">
                    <input type="date" name="shoot_due" defaultValue={item.shoot_due ?? ""} className={inputCls} />
                  </Field>
                </div>
                <Field label="Auftrag (1–2 Sätze: was sie aufnimmt und was sie am Anfang macht und sagt)">
                  <textarea name="brief" rows={3} defaultValue={item.brief ?? ""} className={inputCls} />
                </Field>
                {item.shots.length > 0 && (
                  <Field label="Schritte (älterer Auftrag, Zeilen leeren, um sie zu entfernen)">
                    <textarea name="shots" rows={4} defaultValue={item.shots.join("\n")} className={inputCls} />
                  </Field>
                )}
                <Field label="Vorbild (Instagram- oder TikTok-Link)">
                  <input name="inspo_url" defaultValue={item.inspo_url ?? ""} className={inputCls} />
                </Field>
                <Button type="submit">Speichern</Button>
              </ActionForm>
            </details>
          </div>

          <div className="lg:sticky lg:top-4">
            <InspoPanel
              url={item.inspo_url ?? insp?.url ?? null}
              thumb={insp?.thumb_data ?? insp?.thumbnail_url ?? null}
              lang="de"
              height={540}
            />
          </div>
        </div>
      )}

      {tab === "schnitt" && (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
          <div className="space-y-4">
            <Glass className="space-y-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="font-semibold">Schnittplan für die Cutterin</h2>
                <a href={`/va/${client.va_token}/${item.id}`} target="_blank" rel="noreferrer" className="text-xs text-white/50 underline">
                  So sieht sie es (Englisch) ↗
                </a>
              </div>
              {item.edit_plan ? (
                <EditPlanView plan={item.edit_plan} lang="de" />
              ) : (
                <p className="text-sm text-white/55">Noch kein Schnittplan. Unten anlegen: Hook-Clip, Text im Bild, Musik, Ende.</p>
              )}
            </Glass>

            <details className="glass-card rounded-2xl p-4" open={!item.edit_plan}>
              <summary className="cursor-pointer text-sm font-medium">Schnittplan ändern</summary>
              <p className="mt-2 text-xs text-white/50">
                Die Cutterin spricht nur Englisch. Du kannst auf Deutsch schreiben und dann „Speichern und übersetzen“ drücken; der Text im
                Bild bleibt deutsch.
              </p>
              <ActionForm action={saveItem} success="Gespeichert" className="mt-4 space-y-3">
                <input type="hidden" name="id" value={item.id} />
                <EditPlanFields plan={item.edit_plan} />
                <div className="flex flex-wrap gap-2">
                  <Button type="submit" name="intent" value="save" variant="outline">
                    Speichern
                  </Button>
                  <Button type="submit" name="intent" value="translate">
                    Speichern und auf Englisch übersetzen
                  </Button>
                </div>
              </ActionForm>
            </details>

            <Glass className="grid gap-4 md:grid-cols-2">
              <EditNotes token={client.va_token} itemId={item.id} initial={item.edit_notes ?? []} lang="de" />
              <BrandChecklist client={client} lang="de" />
            </Glass>
          </div>

          <div className="lg:sticky lg:top-4">
            <InspoPanel
              url={item.inspo_url ?? insp?.url ?? null}
              thumb={insp?.thumb_data ?? insp?.thumbnail_url ?? null}
              lang="de"
              height={540}
            />
          </div>
        </div>
      )}

      {tab === "videos" && (
        <div className="space-y-4">
          <JobFiles item={item} member={member} uploads={uploads} token={client.va_token} lang="de" />
          {["gedreht", "freigabe"].includes(item.status) && (
            <Glass className="max-w-xl">
              <h2 className="text-sm font-semibold">Nachdreh</h2>
              <NoteForm
                action={requestReshoot}
                id={item.id}
                label={`Nachdreh bei ${member?.name ?? "der Mitarbeiterin"} anfordern`}
                placeholder="Was soll nochmal gedreht werden?"
                withDate
              />
            </Glass>
          )}
        </div>
      )}

      {tab === "posten" && (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
          <ActionForm action={saveItem} success="Gespeichert" className="glass-card space-y-4 rounded-2xl p-4">
            <input type="hidden" name="id" value={item.id} />
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Posten am">
                <input type="date" name="publish_day" defaultValue={local?.date ?? ""} className={inputCls} />
              </Field>
              <Field label="Uhrzeit">
                <input
                  type="time"
                  name="publish_time"
                  defaultValue={local?.time ?? (item.kind === "story" ? client.story_time : client.reel_time)}
                  className={inputCls}
                />
              </Field>
            </div>
            <Field label={item.kind === "story" ? "Caption (bei Storys nicht sichtbar – optional)" : "Caption"}>
              <CaptionField defaultValue={item.caption ?? ""} area={item.area} className={inputCls} />
            </Field>
            <details className="text-sm">
              <summary className="cursor-pointer text-white/60">Weitere Einstellungen</summary>
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                <Field label="Art">
                  <select name="kind" defaultValue={item.kind} className={inputCls}>
                    <option value="reel">Reel</option>
                    <option value="story">Story</option>
                  </select>
                </Field>
                <Field label="Bereich">
                  <input name="area" defaultValue={item.area ?? ""} list="content-areas" className={inputCls} />
                  <datalist id="content-areas">
                    {DEFAULT_AREAS.map((a) => (
                      <option key={a} value={a} />
                    ))}
                  </datalist>
                </Field>
                <Field label="Format">
                  <select name="format_id" defaultValue={item.format_id ?? ""} className={inputCls}>
                    <option value="">frei</option>
                    {formats.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
            </details>
            <Button type="submit">Speichern</Button>
          </ActionForm>

          <aside className="space-y-4">
            {item.status === "freigabe" && (
              <Box title="Freigabe">
                <ActionForm action={approveItem} success="Freigegeben und eingeplant" className="space-y-2">
                  <input type="hidden" name="id" value={item.id} />
                  <label className="flex items-start gap-2 text-xs">
                    <input type="checkbox" name="legal_ok" className="mt-0.5" />
                    Video und Caption geprüft: keine Heil- oder Wirkversprechen, Pflichthinweis drin, Einwilligung der Personen im
                    Bild liegt vor.
                  </label>
                  <Button type="submit" size="sm" className="w-full">
                    Freigeben & einplanen ({local ? `${local.date.split("-").reverse().join(".")} ${local.time}` : "ohne Datum"})
                  </Button>
                  <p className="text-[11px] text-white/45">Erst Caption und Datum speichern, dann freigeben.</p>
                </ActionForm>
                <NoteForm action={sendBackToVa} id={item.id} label="Zurück an den Schnitt" placeholder="Was soll die Cutterin ändern?" />
              </Box>
            )}

            {item.status === "eingeplant" && (
              <Box title="Eingeplant">
                <p className="text-xs text-white/60">
                  Geht automatisch raus: {fmt(item.publish_at, tz)}
                  {item.publish_state ? ` · Stand: ${item.publish_state}` : ""}
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <ActionForm action={publishNow} success="Wird gepostet" confirm="Jetzt sofort auf Instagram posten?">
                    <input type="hidden" name="id" value={item.id} />
                    <Button size="sm">Jetzt posten</Button>
                  </ActionForm>
                  <ActionForm action={unscheduleItem}>
                    <input type="hidden" name="id" value={item.id} />
                    <Button size="sm" variant="outline">
                      Zurückziehen
                    </Button>
                  </ActionForm>
                </div>
              </Box>
            )}

            {item.status === "fehler" && (
              <Box title="Posten fehlgeschlagen">
                <div className="flex flex-wrap gap-2">
                  <ActionForm action={retryItem} success="Wird erneut versucht">
                    <input type="hidden" name="id" value={item.id} />
                    <Button size="sm">Nochmal versuchen</Button>
                  </ActionForm>
                  <ActionForm action={unscheduleItem}>
                    <input type="hidden" name="id" value={item.id} />
                    <Button size="sm" variant="outline">
                      Zur Freigabe
                    </Button>
                  </ActionForm>
                </div>
                <ActionForm action={markPublished} className="mt-3 space-y-2">
                  <input type="hidden" name="id" value={item.id} />
                  <input name="permalink" placeholder="Instagram-Link, falls von Hand gepostet" className={inputCls} />
                  <Button size="sm" variant="outline">
                    Als gepostet markieren
                  </Button>
                </ActionForm>
              </Box>
            )}

            {item.metrics && (
              <Box title="Zahlen">
                <div className="grid grid-cols-3 gap-2 text-center text-xs">
                  {(
                    [
                      ["Views", item.metrics.views],
                      ["Reichweite", item.metrics.reach],
                      ["Likes", item.metrics.likes],
                      ["Kommentare", item.metrics.comments],
                      ["Geteilt", item.metrics.shares],
                      ["Gespeichert", item.metrics.saved],
                    ] as const
                  ).map(([l, v]) => (
                    <div key={l} className="rounded-md bg-white/5 p-2">
                      <div className="text-base font-semibold">{fmtNum(v)}</div>
                      <div className="text-white/50">{l}</div>
                    </div>
                  ))}
                </div>
                <p className="mt-1 text-[11px] text-white/45">Stand {fmt(item.metrics_at, tz)}</p>
              </Box>
            )}

            <Box title="Verlauf">
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
                <dt className="text-white/50">Gedreht</dt>
                <dd>{fmt(item.shot_at, tz) ?? "–"}</dd>
                <dt className="text-white/50">Geschnitten</dt>
                <dd>{fmt(item.cut_at, tz) ?? "–"}</dd>
                <dt className="text-white/50">Freigegeben</dt>
                <dd>{fmt(item.approved_at, tz) ?? "–"}</dd>
                <dt className="text-white/50">Online</dt>
                <dd>{fmt(item.published_at, tz) ?? "–"}</dd>
              </dl>
            </Box>

            {item.status !== "veroeffentlicht" && (
              <ActionForm action={deleteItem} confirm="Dieses Video wirklich löschen? Die Dateien in Drive bleiben.">
                <input type="hidden" name="id" value={item.id} />
                <Button size="sm" variant="ghost" className="text-red-400">
                  Video löschen
                </Button>
              </ActionForm>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-xs font-medium text-white/55">{label}</span>
      {children}
    </label>
  );
}

function Box({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="glass-card rounded-2xl p-4">
      <h2 className="mb-2 text-sm font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function NoteForm({
  action,
  id,
  label,
  placeholder,
  withDate,
}: {
  action: (fd: FormData) => Promise<{ error?: string }>;
  id: string;
  label: string;
  placeholder: string;
  withDate?: boolean;
}) {
  return (
    <ActionForm action={action} success="Erledigt" className="mt-3 space-y-2">
      <input type="hidden" name="id" value={id} />
      <textarea name="note" rows={2} placeholder={placeholder} className={inputCls} />
      {withDate && <input type="date" name="shoot_due" defaultValue={todayIn()} className={inputCls} aria-label="Neu drehen bis" />}
      <Button size="sm" variant="outline" className="w-full">
        {label}
      </Button>
    </ActionForm>
  );
}
