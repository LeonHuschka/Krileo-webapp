import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { QuotedText } from "@/components/content/quoted-text";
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
 * One video for the team member, as simple as possible: a request of one or
 * two sentences (what to film, how it starts), the inspo to look at, one
 * upload button. Making it interesting is the editor's job.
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
      ? db.from("content_ideas").select("props").eq("id", item.idea_id).maybeSingle<Pick<ContentIdea, "props">>()
      : Promise.resolve({ data: null }),
  ]);
  const uploads = (ups ?? []) as ContentUpload[];
  const props = (ideaRow as Pick<ContentIdea, "props"> | null)?.props ?? [];
  const open = item.status === "geplant";
  const hasInspo = !!(item.inspo_url && embedUrl(item.inspo_url));
  let k = 0;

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

      <main className="mx-auto max-w-xl space-y-7 px-4 py-6 text-lg">
        {item.note_member && (
          <p className="rounded-2xl border-l-4 border-[#C47465] bg-[#C47465]/10 p-4">
            <strong>Hinweis von Leon:</strong> {item.note_member}
          </p>
        )}

        {(item.brief || item.shots.length > 0) && (
          <section className="space-y-3">
            <Step n={++k}>Das brauchen wir von dir</Step>
            <div className="space-y-4 rounded-3xl bg-white p-5 shadow-sm">
              {item.brief && <QuotedText text={item.brief} className="text-xl leading-relaxed" />}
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
              {props.length > 0 && (
                <p className="border-t border-[#2F4A3F]/10 pt-3 text-base opacity-75">
                  <strong>Du brauchst:</strong> {props.join(", ")}
                </p>
              )}
            </div>
            <p className="text-base opacity-60">Mehr musst du nicht machen. Texte, Musik und Schnitt macht die Cutterin.</p>
          </section>
        )}

        {hasInspo && (
          <section className="space-y-2">
            <Step n={++k}>So sieht das Vorbild aus</Step>
            <ReelEmbed url={item.inspo_url!} title="Vorbild" height={600} className="shadow-sm" />
          </section>
        )}

        <section className="space-y-3">
          <Step n={++k}>Alles hochladen</Step>
          <div className="space-y-4 rounded-3xl bg-white p-5 shadow-sm">
            {uploads.length > 0 ? (
              <>
                <p className="font-medium text-emerald-700">
                  ✓ {uploads.length} {uploads.length === 1 ? "Video" : "Videos"} hochgeladen
                </p>
                <div className="flex gap-2 overflow-x-auto">
                  {uploads.map((t) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      key={t.id}
                      src={`/api/content/thumb/${t.drive_file_id}`}
                      alt=""
                      className="aspect-[9/16] w-16 shrink-0 rounded-lg bg-black/10 object-cover"
                    />
                  ))}
                </div>
              </>
            ) : (
              <p className="text-base opacity-70">Alle Videos zu diesem Reel auf einmal auswählen, die Reihenfolge ist egal.</p>
            )}
            {open && (
              <UploadButton
                role="member"
                token={member.token}
                itemId={item.id}
                advance={false}
                pickLabel={uploads.length ? "➕ Weitere Videos hochladen" : "📤 Videos hochladen"}
              />
            )}
          </div>
          {open && uploads.length > 0 && <SendToCutter token={member.token} itemId={item.id} missing={[]} />}
        </section>

        <details className="rounded-3xl bg-[#2F4A3F] p-5 text-[#F7E5C5]">
          <summary className="cursor-pointer text-lg">🦋 Immer dran denken</summary>
          <ul className="mt-3 list-disc space-y-1 pl-6 text-base">
            {FILM_RULES.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </details>
      </main>
    </>
  );
}
