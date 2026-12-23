import Link from "next/link";
import { EditingBoard } from "@/components/content/editing-board";
import { EditorOutput } from "@/components/content/editor-output";
import { loadJobs } from "@/lib/content/editing";
import { loadEdits } from "@/lib/content/edits";
import { currentClient } from "@/lib/content/social";
import { cn } from "@/lib/utils";
import { NoClient, PageHeader } from "../shared";

export const dynamic = "force-dynamic";

/**
 * Editing. Automatik (default): only AutoCut's finished cuts, each ready to
 * approve or to send back with a prompt. Manuell: every card of the board,
 * a click opens the job with the raw takes and the cut side by side.
 */
export default async function EditingPage({ searchParams }: { searchParams: { ansicht?: string } }) {
  const { client } = await currentClient();
  if (!client) {
    return (
      <div className="space-y-6 p-4 md:p-6">
        <PageHeader title="Editing" />
        <NoClient />
      </div>
    );
  }
  const auto = client.auto_edit_enabled !== false;
  const view = searchParams.ansicht === "archiv" ? "archiv" : !auto || searchParams.ansicht === "manuell" ? "manuell" : "auto";
  const switcher = (
    <div className="flex flex-wrap gap-1 rounded-full bg-white/5 p-1">
      {([
        ["auto", "Automatik", "/social/editing"],
        ["manuell", "Manuell", "/social/editing?ansicht=manuell"],
        ["archiv", "Archiv", "/social/editing?ansicht=archiv"],
      ] as const).filter(([key]) => auto || key !== "auto").map(([key, label, href]) => {
        const on = key === view;
        return (
          <Link
            key={key}
            href={href}
            className={cn(
              "rounded-full px-4 py-1.5 text-xs font-medium transition",
              on ? (key === "auto" ? "bg-emerald-500 text-white" : "bg-amber-500 text-white") : "text-white/70 hover:bg-white/10",
            )}
          >
            {label}
          </Link>
        );
      })}
    </div>
  );

  if (view === "archiv") {
    const jobs = await loadJobs(client.id, ["gedreht", "freigabe", "eingeplant", "veroeffentlicht", "fehler", "geplant"]);
    const archived = jobs.filter(j => j.archivedCount > 0);
    return (
      <div className="space-y-5 p-4 md:p-6">
        <PageHeader title="Schnittarchiv" subtitle="Öffne einen Auftrag, um frühere Versionen anzusehen oder den finalen Schnitt hochzuladen.">
          {switcher}
        </PageHeader>
        {!archived.length && <p className="text-sm text-white/60">Keine archivierten Schnitte.</p>}
        <div className="grid gap-3 lg:grid-cols-2">
          {archived.map(j => (
            <Link key={j.id} href={`/social/video/${j.id}?tab=videos`} className="glass-card rounded-2xl p-4 hover:bg-white/10">
              <p className="text-xs text-white/60">{j.member} · {j.archivedCount} {j.archivedCount === 1 ? "Version" : "Versionen"}</p>
              <p className="my-2 font-semibold">{j.title}</p>
              <span className="text-sm text-violet-300">{j.status === "gedreht" && !j.cutFileId ? "Finalen Schnitt hochladen →" : "Auftrag öffnen →"}</span>
            </Link>
          ))}
        </div>
      </div>
    );
  }

  if (view === "manuell") {
    const jobs = await loadJobs(client.id, ["gedreht", "freigabe", "eingeplant", "veroeffentlicht"]);
    return (
      <div className="space-y-5 p-4 md:p-6">
        <PageHeader title="Editing" subtitle="Manuell: alle Videos. Ein Klick öffnet Rohvideos und Schnitt.">
          {switcher}
        </PageHeader>
        <EditingBoard autoEdit={auto} jobs={jobs} lang="de" hrefBase="/social/video/" />
      </div>
    );
  }

  const jobs = await loadJobs(client.id, ["gedreht", "freigabe"]);
  // A cut to look at: AutoCut finished a version that nobody approved yet.
  const review = jobs.filter((j) => j.edit?.hasCut && !j.edit.approvedAt);
  const busy = jobs.filter((j) => j.edit && !j.edit.hasCut && (j.edit.status === "wartet" || j.edit.status === "laeuft"));
  const withEdits = await Promise.all(review.map(async (j) => ({ j, edits: await loadEdits(j.id) })));

  return (
    <div className="space-y-5 p-4 md:p-6">
      <PageHeader
        title="Editing"
        subtitle={
          review.length
            ? `${review.length} fertige Schnitte: approven oder mit Prompt neu schneiden lassen.${busy.length ? ` ${busy.length} weitere schneidet AutoCut gerade.` : ""}`
            : busy.length
              ? `Gerade nichts zu approven. AutoCut schneidet ${busy.length} Videos.`
              : "Gerade nichts zu approven."
        }
      >
        {switcher}
      </PageHeader>

      {review.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/15 py-16 text-center text-sm text-white/50">
          Keine fertigen Schnitte offen. Neue erscheinen hier, sobald AutoCut fertig ist.
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-2 2xl:grid-cols-3">
          {withEdits.map(({ j, edits }) => (
            <div key={j.id} className="space-y-2">
              <div className="flex items-baseline justify-between gap-2 px-1">
                <div className="min-w-0">
                  <p className="truncate font-semibold text-white">{j.title}</p>
                  <p className="text-xs text-white/50">{j.member ?? "–"}</p>
                </div>
                <Link href={`/social/video/${j.id}`} className="shrink-0 text-xs text-violet-300 hover:underline">
                  Rohvideos ansehen
                </Link>
              </div>
              <EditorOutput token={client.va_token} itemId={j.id} status={j.status} edits={edits} rawCount={j.rawCount} lang="de" />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
