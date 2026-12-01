import { Fragment } from "react";
import { ExternalLink, Lightbulb, Sparkles } from "lucide-react";
import { ReelEmbed, ReelStats } from "@/components/content/reel";
import { CONTENT_TYPES, type ContentType } from "@/lib/content/content-types";
import { cn } from "@/lib/utils";
import { Glass, PageHeader } from "../../shared";
import { LeitfadenTabs } from "../tabs";

export const metadata = { title: "Leitfaden · Content-Formen" };

const SCORES: { key: "effort" | "reach" | "trust" | "bookings"; label: string; tone: string }[] = [
  { key: "effort", label: "Aufwand", tone: "bg-sky-400" },
  { key: "reach", label: "Reichweite", tone: "bg-violet-400" },
  { key: "trust", label: "Vertrauen", tone: "bg-emerald-400" },
  { key: "bookings", label: "Buchungen", tone: "bg-amber-400" },
];

const GROUPS = ["Reel", "Weitere Formen"] as const;
const GROUP_LABEL: Record<(typeof GROUPS)[number], string> = {
  Reel: "Reels",
  "Weitere Formen": "Weitere Formen: Karussell, Story, Live",
};

function Dots({ value, tone }: { value: number; tone: string }) {
  return (
    <span className="inline-flex gap-1" aria-label={`${value} von 3`}>
      {[1, 2, 3].map((i) => (
        <span key={i} className={cn("h-2.5 w-2.5 rounded-full", i <= value ? tone : "bg-white/15")} />
      ))}
    </span>
  );
}

export default function InspoPage() {
  const numbered = CONTENT_TYPES.map((t, i) => ({ ...t, n: i + 1 }));
  return (
    <div className="space-y-5 p-4 md:p-6">
      <PageHeader
        title="Leitfaden"
        subtitle={`Welche Form von Content wofür? ${CONTENT_TYPES.length} Formen im Vergleich, vom Vlog bis zur Story, mit Beispielen und Ideen für die Balance Oase.`}
      />
      <LeitfadenTabs current="formen" />

      <Glass className="overflow-x-auto p-0">
        <table className="w-full min-w-[760px] text-sm">
          <thead>
            <tr className="border-b border-white/10 text-left text-[11px] uppercase tracking-wider text-white/50">
              <th className="px-4 py-3 font-semibold">Form</th>
              {SCORES.map((s) => (
                <th key={s.key} className="px-3 py-3 font-semibold">
                  {s.label}
                </th>
              ))}
              <th className="px-4 py-3 font-semibold">Passt zu</th>
            </tr>
          </thead>
          <tbody>
            {GROUPS.map((g) => (
              <Fragment key={g}>
                <tr className="bg-white/[0.04]">
                  <td colSpan={6} className="px-4 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-violet-300">
                    {GROUP_LABEL[g]}
                  </td>
                </tr>
                {numbered
                  .filter((t) => t.group === g)
                  .map((t) => (
                    <tr key={t.key} className="border-b border-white/5 last:border-0 hover:bg-white/[0.03]">
                      <td className="px-4 py-2.5">
                        <a href={`#${t.key}`} className="flex items-center gap-2 font-medium hover:text-violet-200">
                          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-violet-500 text-[11px] font-bold text-white">
                            {t.n}
                          </span>
                          {t.name}
                        </a>
                      </td>
                      {SCORES.map((s) => (
                        <td key={s.key} className="px-3 py-2.5">
                          <Dots value={t[s.key]} tone={s.tone} />
                        </td>
                      ))}
                      <td className="px-4 py-2.5 text-xs text-white/60">{t.fits.join(", ")}</td>
                    </tr>
                  ))}
              </Fragment>
            ))}
          </tbody>
        </table>
        <p className="border-t border-white/10 px-4 py-2 text-[11px] text-white/40">
          Einschätzung: drei Punkte = hoch, ein Punkt = niedrig. Beim Aufwand sind wenige Punkte gut. Zahlen der Beispiele von Instagram, Stand 30.11.2026.
        </p>
      </Glass>

      {GROUPS.map((g) => (
        <section key={g} className="space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-white/60">{GROUP_LABEL[g]}</h2>
          <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
            {numbered
              .filter((t) => t.group === g)
              .map((t) => (
                <TypeCard key={t.key} type={t} index={t.n} />
              ))}
          </div>
        </section>
      ))}
    </div>
  );
}

function TypeCard({ type: t, index }: { type: ContentType; index: number }) {
  return (
    <article id={t.key} className="glass-card flex scroll-mt-6 flex-col gap-3 rounded-2xl p-4">
      <header>
        <div className="flex items-center gap-2">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-violet-500 text-xs font-bold text-white">
            {index}
          </span>
          <h3 className="text-lg font-semibold">{t.name}</h3>
        </div>
        <p className="mt-1 text-sm text-white/70">{t.oneLiner}</p>
      </header>

      <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 rounded-xl bg-black/20 px-3 py-2.5 text-xs">
        {SCORES.map((s) => (
          <div key={s.key} className="flex items-center justify-between gap-2">
            <span className="text-white/55">{s.label}</span>
            <Dots value={t[s.key]} tone={s.tone} />
          </div>
        ))}
      </div>

      <div className="rounded-xl border border-violet-400/25 bg-violet-500/10 px-3 py-2 text-sm">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-violet-200">
          <Sparkles className="h-3.5 w-3.5" /> Bei uns
        </div>
        <p className="mt-1 text-white/90">{t.idea}</p>
      </div>

      {t.example && (
        <>
          <ReelEmbed url={t.example.url} title={`Beispiel: ${t.name}`} />
          <ReelStats views={t.example.views} likes={t.example.likes} comments={t.example.comments} shares={t.example.shares} />
          <p className="text-xs text-white/55">
            <a href={t.example.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-white/75 hover:text-white">
              @{t.example.account} <ExternalLink className="h-3 w-3" />
            </a>{" "}
            · {t.example.note}
          </p>
        </>
      )}

      <div>
        <h4 className="text-[11px] font-semibold uppercase tracking-wider text-violet-300">So geht’s</h4>
        <ol className="mt-1.5 space-y-1.5">
          {t.steps.map((s, i) => (
            <li key={i} className="flex gap-2 text-sm text-white/85">
              <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-white/10 text-[10px] font-semibold">
                {i + 1}
              </span>
              {s}
            </li>
          ))}
        </ol>
      </div>

      <p className="flex gap-2 rounded-xl border border-amber-400/25 bg-amber-500/10 px-3 py-2 text-sm text-amber-100">
        <Lightbulb className="mt-0.5 h-4 w-4 shrink-0" />
        {t.tip}
      </p>

      <div className="mt-auto flex flex-wrap gap-1.5">
        {t.fits.map((f) => (
          <span key={f} className="rounded-full bg-violet-500/15 px-2.5 py-0.5 text-xs text-violet-200">
            {f}
          </span>
        ))}
      </div>
    </article>
  );
}
