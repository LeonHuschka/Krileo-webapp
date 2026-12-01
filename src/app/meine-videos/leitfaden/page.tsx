import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { brandOf } from "@/lib/content/brand";
import { currentTeamMember } from "@/lib/content/team-auth";

const SHOOT_TIPS = [
  "Handy immer hochkant halten",
  "Licht von vorne, am besten zum Fenster schauen",
  "Kamera-Linse kurz am Shirt abwischen",
  "Handy ruhig halten oder irgendwo anlehnen",
  "Lieber ein paar Sekunden länger filmen, schneiden macht die Cutterin",
  "Nicht zoomen, lieber näher rangehen",
  "Kundinnen nur filmen, wenn sie vorher Ja gesagt haben",
];

/** What every team member should know once: the recognition rules and how to film. */
export default async function TeamGuidePage() {
  const tm = await currentTeamMember();
  if (!tm) redirect("/");
  const brand = brandOf(tm.client);
  return (
    <>
      <header className="bg-[#2F4A3F] px-5 pb-7 pt-6 text-[#F7E5C5]">
        <div className="mx-auto max-w-xl">
          <Link href="/meine-videos" className="inline-flex items-center gap-1 text-base text-[#F7E5C5]/80">
            <ChevronLeft className="h-5 w-5" /> Meine Videos
          </Link>
          <h1 className="mt-3 text-3xl" style={{ fontFamily: "var(--font-head)" }}>
            Die {brand.name}
          </h1>
          <p className="mt-2 text-lg opacity-90">{brand.summary}</p>
        </div>
      </header>
      <main className="mx-auto max-w-xl space-y-4 px-4 py-6 text-lg">
        {brand.rules.map((r, i) => (
          <section key={r.title} className="rounded-3xl bg-white p-5 shadow-sm">
            <div className="flex items-center gap-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#C99A45] text-base font-medium text-[#2F4A3F]">
                {i + 1}
              </span>
              <h2 className="text-xl" style={{ fontFamily: "var(--font-head)" }}>
                {r.title}
              </h2>
            </div>
            <p className="mt-2 text-base">{r.text}</p>
          </section>
        ))}
        <section className="rounded-3xl bg-white/60 p-5">
          <h2 className="text-xl" style={{ fontFamily: "var(--font-head)" }}>
            So filmst du richtig
          </h2>
          <ul className="mt-2 list-disc space-y-1 pl-6 text-base">
            {SHOOT_TIPS.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </section>
      </main>
    </>
  );
}
