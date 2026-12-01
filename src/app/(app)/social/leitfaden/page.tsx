import { brandOf } from "@/lib/content/brand";
import { currentClient } from "@/lib/content/social";
import { Glass, NoClient, PageHeader } from "../shared";
import { LeitfadenTabs } from "./tabs";

export const dynamic = "force-dynamic";

/** Recognition rules ("Oase-Klammer"): what every reel has, whatever the niche. */
export default async function LeitfadenPage() {
  const { client } = await currentClient();
  if (!client) {
    return (
      <div className="space-y-6 p-4 md:p-6">
        <PageHeader title="Leitfaden" />
        <NoClient />
      </div>
    );
  }
  const brand = brandOf(client);
  return (
    <div className="space-y-5 p-4 md:p-6">
      <PageHeader title="Leitfaden" subtitle={brand.summary} />
      <LeitfadenTabs current="marke" />

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="grid gap-3 md:grid-cols-2">
          {brand.rules.map((r, i) => (
            <Glass key={r.title} className="space-y-2">
              <div className="flex items-center gap-2">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#C99A45] text-xs font-bold text-[#2F4A3F]">
                  {i + 1}
                </span>
                <h2 className="font-semibold">{r.title}</h2>
              </div>
              <p className="text-sm text-white/80">{r.text}</p>
            </Glass>
          ))}
        </div>

        <div className="space-y-4">
          <div className="overflow-hidden rounded-2xl border border-white/10">
            <div className="bg-[#2F4A3F] px-5 py-6 text-center">
              <div className="mx-auto inline-block border-b border-[#C99A45] px-4 pb-2">
                <span className="text-xl text-[#F7E5C5]" style={{ fontFamily: "Marcellus, serif" }}>
                  Steckt in deinem Saft noch Vitamin C?
                </span>
              </div>
              <p className="mt-3 text-[11px] uppercase tracking-[0.2em] text-[#C99A45]">So sieht der Hook-Text aus</p>
            </div>
            <div className="flex items-center justify-center gap-3 bg-[#F7E5C5] px-5 py-4">
              <span className="rounded-md px-2.5 py-1 text-sm text-[#2F4A3F]" style={{ background: brand.colors.analyse }}>
                Tabita
                <br />
                <span className="text-xs">Analyse</span>
              </span>
              <span className="text-xs text-[#2F4A3F]/70">Name und Nische beim ersten Auftritt</span>
            </div>
          </div>

          <Glass className="space-y-2">
            <h3 className="text-sm font-semibold">Serien-Titel</h3>
            {Object.entries(brand.series).map(([slug, title]) => (
              <p key={slug} className="flex items-center gap-2 text-sm text-white/80">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: brand.colors[slug] ?? "#C99A45" }} />
                {title}
              </p>
            ))}
          </Glass>

          <Glass className="space-y-1.5">
            <h3 className="text-sm font-semibold">Checkliste für die Cutterin</h3>
            {brand.checklist.map((c) => (
              <p key={c} className="text-sm text-white/80">
                ✓ {c}
              </p>
            ))}
          </Glass>

          <Glass className="space-y-1.5">
            <h3 className="text-sm font-semibold">No-Gos</h3>
            {brand.noGos.map((c) => (
              <p key={c} className="text-sm text-rose-200/90">
                ✕ {c}
              </p>
            ))}
          </Glass>
        </div>
      </div>
    </div>
  );
}
