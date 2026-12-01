import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { ReelEmbed, embedUrl } from "@/components/content/reel";
import { UploadButton } from "@/components/content/upload-button";
import { contentDb, getItem } from "@/lib/content/db";
import { currentTeamMember } from "@/lib/content/team-auth";
import { dayLong, relativeDay } from "@/lib/content/time";
import type { ContentIdea, ContentUpload } from "@/lib/content/types";
import { SendToCutter } from "./send-button";

const FILM_RULES = [
  "Den goldenen Schmetterling anstecken",
  "Alles, was du in die Kamera sagst, vor der grünen Wand",
  "Handy hochkant, Licht von vorne",
  "Lieber jeden Shot zweimal aufnehmen, die Cutterin sucht den besten aus",
];

/** One video for the team member: the inspo, then shot by shot what to film and say, with an upload per shot. */
export default async function MyVideoPage({ params }: { params: { id: string } }) {
  const tm = await currentTeamMember();
  if (!tm) redirect("/");
  const { member, client } = tm;
  const item = await getItem(params.id);
  if (!item || item.member_id !== member.id) notFound();
  const tz = client.timezone;
  const db = contentDb();

  const [{ data: ups }, { data: ideaRow }] = await Promise.all([
    db.from("content_uploads").select("*").eq("item_id", item.id).eq("kind", "raw").order("created_at"),
    item.idea_id
      ? db.from("content_ideas").select("*").eq("id", item.idea_id).maybeSingle<ContentIdea>()
      : Promise.resolve({ data: null }),
  ]);
  const uploads = (ups ?? []) as ContentUpload[];
  const idea = ideaRow as ContentIdea | null;
  const open = item.status === "geplant";
  const plan = item.shot_plan ?? [];
  const mine = plan.map((s, i) => ({ s, i })).filter((x) => x.s.who === "member");
  const cutter = plan.map((s, i) => ({ s, i })).filter((x) => x.s.who !== "member");
  const takesOf = (i: number) => uploads.filter((u) => u.shot_index === i);
  const missing = mine.filter((x) => takesOf(x.i).length === 0).map((x) => x.i + 1);

  return (
    <>
      <header className="bg-[#2F4A3F] px-5 pb-7 pt-6 text-[#F7E5C5]">
        <div className="mx-auto max-w-xl">
          <Link href="/meine-videos" className="inline-flex items-center gap-1 text-base text-[#F7E5C5]/80">
            <ChevronLeft className="h-5 w-5" /> Meine Videos
          </Link>
          <h1 className="mt-3 text-3xl leading-tight" style={{ fontFamily: "var(--font-head)" }}>
            {item.title}
          </h1>
          {item.shoot_due && open && (
            <p className="mt-2 text-lg text-[#C99A45]">
              Drehen bis {dayLong(item.shoot_due)} ({relativeDay(item.shoot_due, tz)})
            </p>
          )}
          {!open && <p className="mt-2 text-lg text-[#C99A45]">✓ Ist bei der Cutterin. Danke dir!</p>}
        </div>
      </header>

      <main className="mx-auto max-w-xl space-y-5 px-4 py-6 text-lg">
        {item.note_member && (
          <p className="rounded-2xl border-l-4 border-[#C47465] bg-[#C47465]/10 p-4">
            <strong>Hinweis von Leon:</strong> {item.note_member}
          </p>
        )}

        {item.inspo_url && embedUrl(item.inspo_url) && (
          <section className="space-y-2">
            <p className="text-sm font-medium uppercase tracking-wider opacity-70">Vorbild: so ungefähr soll es werden</p>
            <ReelEmbed url={item.inspo_url} title="Vorbild" height={600} className="shadow-sm" />
          </section>
        )}

        {item.brief && (
          <section className="rounded-3xl bg-white p-5 shadow-sm">
            <p className="text-sm font-medium uppercase tracking-wider opacity-70">Darum geht’s</p>
            <p className="mt-1 whitespace-pre-line">{item.brief}</p>
            {idea && idea.props.length > 0 && (
              <>
                <p className="mt-4 text-sm font-medium uppercase tracking-wider opacity-70">Das brauchst du</p>
                <ul className="mt-1 list-disc space-y-1 pl-6">
                  {idea.props.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              </>
            )}
          </section>
        )}

        <details className="rounded-3xl bg-[#2F4A3F] p-5 text-[#F7E5C5]">
          <summary className="cursor-pointer text-lg">🦋 Bevor du anfängst (30 Sekunden)</summary>
          <ul className="mt-3 list-disc space-y-1 pl-6 text-base">
            {FILM_RULES.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </details>

        {mine.length > 0 ? (
          <section className="space-y-4">
            <p className="text-sm font-medium uppercase tracking-wider opacity-70">
              Deine Aufnahmen, Shot für Shot
            </p>
            {mine.map(({ s, i }) => {
              const takes = takesOf(i);
              return (
                <article key={i} className="overflow-hidden rounded-3xl bg-white shadow-sm">
                  <div className="flex items-center justify-between bg-[#C99A45]/20 px-5 py-2.5 text-base font-medium">
                    <span>Shot {i + 1}{s.seconds ? ` · ca. ${s.seconds} Sek.` : ""}</span>
                    {takes.length > 0 && <span className="text-emerald-700">✓ {takes.length} Aufnahme{takes.length > 1 ? "n" : ""}</span>}
                  </div>
                  <div className="space-y-3 p-5">
                    <p className="font-medium">🎥 {s.what}</p>
                    {s.say && (
                      <div className="rounded-2xl bg-[#F7E5C5]/70 p-4">
                        <p className="text-sm font-medium uppercase tracking-wider opacity-70">Das sagst du</p>
                        <p className="mt-1 text-xl leading-snug" style={{ fontFamily: "var(--font-head)" }}>
                          „{s.say}“
                        </p>
                      </div>
                    )}
                    {s.text && <p className="text-base opacity-70">Text im Bild (macht die Cutterin): „{s.text}“</p>}
                    {takes.length > 0 && (
                      <div className="flex gap-2 overflow-x-auto">
                        {takes.map((t) => (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            key={t.id}
                            src={`/api/content/thumb/${t.drive_file_id}`}
                            alt=""
                            className="aspect-[9/16] w-16 shrink-0 rounded-lg bg-black/10 object-cover"
                          />
                        ))}
                      </div>
                    )}
                    {open && (
                      <UploadButton
                        role="member"
                        token={member.token}
                        itemId={item.id}
                        shotIndex={i}
                        advance={false}
                        compact
                        pickLabel={takes.length ? `➕ Noch eine Aufnahme für Shot ${i + 1}` : `📤 Aufnahme für Shot ${i + 1} hochladen`}
                      />
                    )}
                  </div>
                </article>
              );
            })}
            {cutter.length > 0 && (
              <p className="rounded-2xl bg-white/60 p-4 text-base opacity-80">
                Den Rest macht die Cutterin: {cutter.map((x) => `Shot ${x.i + 1}`).join(", ")} (Texte, Endkarte, Schnitt).
              </p>
            )}
            {open && <SendToCutter token={member.token} itemId={item.id} missing={missing} />}
          </section>
        ) : (
          <section className="space-y-4 rounded-3xl bg-white p-5 shadow-sm">
            {item.shots.length > 0 && (
              <ol className="space-y-2">
                {item.shots.map((s, i) => (
                  <li key={i} className="flex gap-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#2F4A3F] text-base text-[#F7E5C5]">
                      {i + 1}
                    </span>
                    <span className="pt-0.5">{s}</span>
                  </li>
                ))}
              </ol>
            )}
            {open && <UploadButton role="member" token={member.token} itemId={item.id} />}
          </section>
        )}
      </main>
    </>
  );
}
