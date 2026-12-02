import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { FILM_TOPICS, FilmCard } from "@/components/content/film-guide";
import { GuideVideo } from "@/components/content/guide-video";
import { PreviewBar } from "@/components/content/team-shell";
import { teamGuide } from "@/lib/content/team-guide";
import { teamView } from "@/lib/content/team-auth";

const ALSO = [
  "Kamera-Linse kurz am Shirt abwischen",
  "Lieber 2x aufnehmen, wir sortieren aus",
  "Kundinnen nur filmen, wenn sie vorher Ja gesagt haben",
];

function Heading({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="text-2xl" style={{ fontFamily: "var(--font-head)" }}>
      {children}
    </h2>
  );
}

/** What every team member should know once: Leon's video, how people recognise us, how to film. */
export default async function TeamGuidePage({ searchParams }: { searchParams: { als?: string } }) {
  const tm = await teamView(searchParams.als);
  if (!tm) redirect("/");
  const { member, client, preview } = tm;
  const guide = teamGuide(client);
  return (
    <>
      {preview && <PreviewBar name={member.name} />}
      <header className="bg-[#2F4A3F] px-5 pb-7 pt-6 text-[#F7E5C5]">
        <div className="mx-auto max-w-xl">
          <Link href={preview ? `/meine-videos?als=${member.id}` : "/meine-videos"} className="inline-flex items-center gap-1 text-base text-[#F7E5C5]/80">
            <ChevronLeft className="h-5 w-5" /> Meine Videos
          </Link>
          <p className="mt-4 text-sm uppercase tracking-[0.2em] text-[#C99A45]">Leitfaden</p>
          <h1 className="mt-1 text-3xl" style={{ fontFamily: "var(--font-head)" }}>
            Drehen wie die Oase
          </h1>
          <p className="mt-2 text-base opacity-80">Einmal durchlesen, dann sitzt es.</p>
        </div>
      </header>
      <main className="mx-auto max-w-xl space-y-8 px-4 py-6 text-lg">
        {guide.videoUrl ? (
          <section className="space-y-3">
            <Heading>Kurz von Leon</Heading>
            <GuideVideo url={guide.videoUrl} />
          </section>
        ) : (
          <p className="rounded-2xl bg-white/70 px-4 py-3 text-center text-base opacity-70">🎬 Hier kommt bald ein kurzes Video von Leon.</p>
        )}

        <section className="space-y-3">
          <Heading>Unsere {guide.points.length} Erkennungszeichen</Heading>
          <p className="text-base opacity-70">Gilt für jedes Video, egal welches Thema.</p>
          <ol className="space-y-3">
            {guide.points.map((p, i) => (
              <li key={i} className="flex gap-4 rounded-3xl bg-[#2F4A3F] p-5 text-[#F7E5C5] shadow-sm">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#C99A45] text-lg text-white">{i + 1}</span>
                <span className="pt-1 leading-snug">{p}</span>
              </li>
            ))}
          </ol>
        </section>

        <section className="space-y-3">
          <Heading>So drehst du gut</Heading>
          {FILM_TOPICS.map((t) => (
            <FilmCard key={t.key} topic={t} />
          ))}
        </section>

        <section className="space-y-2 rounded-3xl bg-white/60 p-5">
          <Heading>Kurz noch</Heading>
          <ul className="list-disc space-y-1 pl-6 text-base">
            {ALSO.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </section>
      </main>
    </>
  );
}
