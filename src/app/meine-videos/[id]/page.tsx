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
  "Lieber zweimal aufnehmen, die Cutterin sucht das Beste aus",
];

function Step({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <h2 className="flex items-center gap-2 text-xl" style={{ fontFamily: "var(--font-head)" }}>
      <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#C99A45] text-sm text-white">{n}</span>
      {children}
    </h2>
  );
}

/**
 * One video for the team member, as short as possible: watch the inspo,
 * copy it with 2–3 changes, film a few one-line shots (upload per shot).
 * Nothing to learn by heart.
 */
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
  const takesOf = (i: number) => uploads.filter((u) => u.shot_index === i);
  const missing = mine.map((x, k) => ({ x, k })).filter(({ x }) => takesOf(x.i).length === 0).map(({ k }) => k + 1);
  const hasInspo = !!(item.inspo_url && embedUrl(item.inspo_url));
  const twists = item.twists ?? [];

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
          {twists.length > 0 && item.brief && <p className="mt-3 text-base text-[#F7E5C5]/80">{item.brief}</p>}
        </div>
      </header>

      <main className="mx-auto max-w-xl space-y-6 px-4 py-6 text-lg">
        {item.note_member && (
          <p className="rounded-2xl border-l-4 border-[#C47465] bg-[#C47465]/10 p-4">
            <strong>Hinweis von Leon:</strong> {item.note_member}
          </p>
        )}

        {hasInspo && (
          <section className="space-y-2">
            <Step n={1}>Schau dir das Vorbild an</Step>
            <ReelEmbed url={item.inspo_url!} title="Vorbild" height={600} className="shadow-sm" />
          </section>
        )}

        {(twists.length > 0 || item.brief) && (
          <section className="space-y-3">
            <Step n={hasInspo ? 2 : 1}>{hasInspo ? "Mach es nach, nur so:" : "Darum geht’s"}</Step>
            {twists.length > 0 ? (
              <ul className="space-y-2">
                {twists.map((t) => (
                  <li key={t} className="flex gap-3 rounded-2xl bg-white px-4 py-3 shadow-sm">
                    <span className="text-[#C99A45]">✦</span>
                    <span>{t}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="whitespace-pre-line rounded-2xl bg-white p-4 shadow-sm">{item.brief}</p>
            )}
          </section>
        )}

        {mine.length > 0 ? (
          <section className="space-y-3">
            <Step n={(hasInspo ? 1 : 0) + (twists.length > 0 || item.brief ? 1 : 0) + 1}>
              Deine {mine.length} Aufnahmen
            </Step>
            {mine.map(({ s, i }, k) => {
              const takes = takesOf(i);
              return (
                <article key={i} className="space-y-3 rounded-3xl bg-white p-4 shadow-sm">
                  <div className="flex items-start gap-3">
                    <span
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-base ${
                        takes.length ? "bg-emerald-600 text-white" : "bg-[#2F4A3F] text-[#F7E5C5]"
                      }`}
                    >
                      {takes.length ? "✓" : k + 1}
                    </span>
                    <div className="min-w-0 flex-1 pt-1">
                      <p className="font-medium leading-snug">{s.what}</p>
                      {s.say && <p className="mt-1 text-base opacity-70">💬 sinngemäß: {s.say}</p>}
                    </div>
                  </div>
                  {takes.length > 0 && (
                    <div className="flex gap-2 overflow-x-auto pl-12">
                      {takes.map((t) => (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          key={t.id}
                          src={`/api/content/thumb/${t.drive_file_id}`}
                          alt=""
                          className="aspect-[9/16] w-14 shrink-0 rounded-lg bg-black/10 object-cover"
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
                      pickLabel={takes.length ? "➕ Noch eine Aufnahme" : "📤 Aufnahme hochladen"}
                    />
                  )}
                </article>
              );
            })}
            <p className="text-base opacity-60">Texte, Untertitel und Schnitt macht die Cutterin.</p>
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

        {idea && idea.props.length > 0 && (
          <p className="rounded-2xl bg-white/60 p-4 text-base">
            <strong>Mitbringen:</strong> {idea.props.join(", ")}
          </p>
        )}

        <details className="rounded-3xl bg-[#2F4A3F] p-5 text-[#F7E5C5]">
          <summary className="cursor-pointer text-lg">🦋 Immer dran denken</summary>
          <ul className="mt-3 list-disc space-y-1 pl-6 text-base">
            {FILM_RULES.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </details>

        {open && mine.length > 0 && <SendToCutter token={member.token} itemId={item.id} missing={missing} />}
      </main>
    </>
  );
}
