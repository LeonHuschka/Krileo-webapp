"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, ChevronDown, Loader2, PencilLine, RotateCcw, Send, Sparkles, X } from "lucide-react";
import { approveEdit, requestEditChanges, startAutoCut } from "@/app/d/actions";
import { cn } from "@/lib/utils";
import type { ContentEdit, ContentItem } from "@/lib/content/types";

type Lang = "de" | "en";

const T = {
  de: {
    title: "AutoCut",
    none: "Balance Oase · Astra · 9:16",
    noneHint: "Erstellt einen Vorschlag aus deinen Rohvideos. Erst nach Approve geht er in den Vault.",
    noRaw: "Es sind noch keine Rohvideos da.",
    start: "AutoCut",
    busyFirst: "AutoCut schneidet das Video …",
    busyNext: (v: number) => `AutoCut baut Version ${v} …`,
    busyHint: "Dauert meist 5–15 Minuten. Du kannst die Seite schließen, sie aktualisiert sich von selbst.",
    failed: "Der Schnitt hat nicht geklappt.",
    retry: "Nochmal versuchen",
    approve: "Approve",
    approved: "Approved",
    changes: "Re-Edit",
    ask: "Was soll sich ändern?",
    placeholder: "Z. B. Beim Wort „Pflege“ das Bild aus Video 2 zeigen. Den Rest so lassen.",
    send: "Re-Edit starten",
    cancel: "Abbrechen",
    sent: "AutoCut angefordert. Die neue Version erscheint hier.",
    approvedToast: "Approved – liegt jetzt in Fertige Schnitte & im Vault",
    edited: "editiert",
    by: "von",
    yourNotes: "Deine Änderungswünsche",
    claude: "AutoCut",
    history: (n: number) => `Frühere Versionen (${n})`,
    show: "Ansehen",
    hide: "Ausblenden",
    quick: ["Echte Fotokarten bei Aufzählungen", "Nur die gewünschte Stelle ändern", "Untertitel größer", "Ohne Einspieler", "Mehr Zooms", "Anfang kürzer", "Ruhiger schneiden", "Ohne Markierung"],
    approvedNote: "Liegt in „Fertige Schnitte“ und im Vault.",
  },
  en: {
    title: "AutoCut",
    none: "No AutoCut cut yet.",
    noneHint: "Create a cut for review. Approval adds it to the vault.",
    noRaw: "No raw takes yet.",
    start: "AutoCut",
    busyFirst: "AutoCut is cutting the video …",
    busyNext: (v: number) => `AutoCut is building version ${v} …`,
    busyHint: "Usually 5–15 minutes. You can close this page, it updates by itself.",
    failed: "The cut failed.",
    retry: "Try again",
    approve: "Approve",
    approved: "Approved",
    changes: "Changes",
    ask: "What should AutoCut change?",
    placeholder: "e.g. bigger captions, B-roll only at “blue light”, shorter ending …",
    send: "Send to AutoCut",
    cancel: "Cancel",
    sent: "Sent to AutoCut – the new version will show up here",
    approvedToast: "Approved – now in final cuts & the vault",
    edited: "cut",
    by: "by",
    yourNotes: "Requested changes",
    claude: "AutoCut",
    history: (n: number) => `Earlier versions (${n})`,
    show: "Show",
    hide: "Hide",
    quick: ["Real photo cards for lists", "Keep everything else", "Bigger captions", "Fewer stickers", "Different B-roll", "Shorter start", "Calmer cut", "More pictures"],
    approvedNote: "It is in final cuts and in the vault.",
  },
} as const;

function stamp(iso: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  return `${d.getDate()}.${d.getMonth() + 1}. ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function Player({ fileId, token, className }: { fileId: string; token: string; className?: string }) {
  return (
    <video
      key={fileId}
      src={`/api/content/file/${fileId}?t=${token}#t=0.1`}
      controls
      playsInline
      preload="metadata"
      className={cn("mx-auto block aspect-[9/16] max-h-[68vh] w-full rounded-2xl bg-black object-contain", className)}
    />
  );
}

/**
 * AutoCut's cut of a video, phone first: the latest version big, then two
 * thumb-sized buttons – Approve, or Änderungen (edit notes straight to
 * AutoCut, which cuts a new version). Earlier versions fold away below.
 */
export function EditorOutput({
  token,
  itemId,
  status,
  edits,
  rawCount,
  lang,
  barBottom = "bottom-4",
}: {
  /** where the sticky Approve / Änderungen bar sits on phones (above a bottom nav) */
  barBottom?: string;
  token: string;
  itemId: string;
  status: ContentItem["status"];
  edits: ContentEdit[];
  rawCount: number;
  lang: Lang;
}) {
  const t = T[lang];
  const router = useRouter();
  const [pending, start] = useTransition();
  const [baseVersion, setBaseVersion] = useState("");
  const [notesOpen, setNotesOpen] = useState(false);
  const [notes, setNotes] = useState("");
  const [historyOpen, setHistoryOpen] = useState(false);
  const [showOld, setShowOld] = useState<string | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);

  const latest = edits[0] ?? null;
  const busy = latest && (latest.status === "wartet" || latest.status === "laeuft");
  // The version to look at: the newest finished one (also while a newer one is being cut).
  const shown = edits.find((e) => e.status === "fertig" && e.drive_file_id) ?? null;
  const older = edits.filter((e) => e.status === "fertig" && e.drive_file_id && e.id !== shown?.id);
  const canReview = ["gedreht", "freigabe"].includes(status);
  const isApproved = !!shown?.approved_at;

  // While AutoCut works, look for the result every 20 seconds.
  useEffect(() => {
    if (!busy) return;
    const iv = setInterval(() => router.refresh(), 20_000);
    return () => clearInterval(iv);
  }, [busy, router]);

  useEffect(() => {
    if (notesOpen) area.current?.focus();
  }, [notesOpen]);

  function run(fn: () => Promise<{ ok: true } | { ok: false; error: string }>, ok: string, after?: () => void) {
    start(async () => {
      const r = await fn();
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      toast.success(ok);
      after?.();
      router.refresh();
    });
  }

  const addQuick = (q: string) => setNotes((n) => (n.trim() ? `${n.trim().replace(/[.,]$/, "")}, ${q.toLowerCase()}` : q));

  return (
    <section className="glass-card space-y-4 rounded-3xl p-4 sm:p-5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="flex items-center gap-1.5 font-semibold">
            <Sparkles className="h-4 w-4 text-violet-300" />
            {t.title}
          </h2>
          {shown && (
            <p className="text-xs text-white/55">
              v{shown.version} · {t.edited} {stamp(shown.finished_at)}
            </p>
          )}
        </div>
        {shown && (
          <span
            className={cn(
              "shrink-0 rounded-full px-2.5 py-1 text-[11px] font-medium",
              isApproved ? "bg-emerald-500/20 text-emerald-200" : "bg-amber-500/20 text-amber-200",
            )}
          >
            {isApproved ? `✓ ${t.approved}` : lang === "de" ? "To approve" : "To approve"}
          </span>
        )}
      </div>

      {busy && (
        <div className="flex items-start gap-3 rounded-2xl border border-violet-400/30 bg-violet-500/10 p-4">
          <Loader2 className="mt-0.5 h-5 w-5 shrink-0 animate-spin text-violet-300" />
          <div className="min-w-0 space-y-1 text-sm">
            <p className="font-medium">{latest!.version > 1 ? t.busyNext(latest!.version) : t.busyFirst}</p>
            {latest!.notes && <p className="whitespace-pre-line text-white/70">„{latest!.notes}“</p>}
            <p className="text-xs text-white/50">{t.busyHint}</p>
          </div>
        </div>
      )}

      {latest?.status === "fehler" && (
        <div className="space-y-2 rounded-2xl border border-rose-400/30 bg-rose-500/10 p-4 text-sm">
          <p className="font-medium">{t.failed}</p>
          {latest.error && <p className="line-clamp-3 text-xs text-white/60">{latest.error}</p>}
          <button
            disabled={pending}
            onClick={() =>
              run(
                () => (latest.notes ? requestEditChanges({ token, itemId, notes: latest.notes }) : startAutoCut({ token, itemId })),
                t.sent,
              )
            }
            className="inline-flex h-11 items-center gap-2 rounded-xl bg-white/10 px-4 font-medium hover:bg-white/15"
          >
            <RotateCcw className="h-4 w-4" /> {t.retry}
          </button>
        </div>
      )}

      {!latest && (
        <div className="space-y-3 rounded-2xl border border-dashed border-white/15 p-5 text-center text-sm">
          <p className="font-medium">{t.none}</p>
          <p className="text-xs text-white/50">{rawCount ? t.noneHint : t.noRaw}</p>
          {rawCount > 0 && canReview && (
            <button
              disabled={pending}
              onClick={() => run(() => startAutoCut({ token, itemId }), t.sent)}
              className="mx-auto inline-flex h-12 items-center gap-2 rounded-xl bg-violet-500 px-5 font-medium text-white hover:bg-violet-400 disabled:opacity-50"
            >
              {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />} {t.start}
            </button>
          )}
        </div>
      )}

      {shown && (
        <div className="space-y-3">
          <Player fileId={shown.drive_file_id!} token={token} className="max-w-[420px]" />

          {(shown.notes || shown.summary) && (
            <div className="mx-auto max-w-[420px] space-y-1.5 text-sm">
              {shown.notes && (
                <p className="text-white/70">
                  <span className="text-white/45">{t.yourNotes}: </span>
                  {shown.notes}
                </p>
              )}
              {shown.summary && (
                <p className="text-white/70">
                  <span className="text-white/45">{t.claude}: </span>
                  {shown.summary}
                </p>
              )}
            </div>
          )}

          {isApproved && (
            <p className="mx-auto max-w-[420px] text-center text-xs text-emerald-200/80">
              ✓ {stamp(shown.approved_at)}
              {shown.approved_by ? ` ${t.by} ${shown.approved_by}` : ""} · {t.approvedNote}
            </p>
          )}

          {canReview && !busy && (
            // Sticky on phones (inside the video block) so the buttons stay under the thumb.
            <div className={cn("mx-auto max-w-[420px] space-y-2", !notesOpen && "sticky z-20 md:static", !notesOpen && barBottom)}>
              {!notesOpen ? (
                <div
                  className={cn(
                    "-mx-1 grid gap-2 rounded-3xl bg-black/40 p-1 backdrop-blur-md md:mx-0 md:bg-transparent md:p-0 md:backdrop-blur-none",
                    isApproved ? "grid-cols-1" : "grid-cols-2",
                  )}
                >
                  {!isApproved && (
                    <button
                      disabled={pending}
                      onClick={() => run(() => approveEdit({ token, itemId, editId: shown.id }), t.approvedToast)}
                      className="inline-flex h-14 items-center justify-center gap-2 rounded-2xl bg-emerald-500 text-base font-semibold text-white shadow-lg shadow-emerald-900/30 active:scale-[0.98] disabled:opacity-50"
                    >
                      {pending ? <Loader2 className="h-5 w-5 animate-spin" /> : <Check className="h-5 w-5" />} {t.approve}
                    </button>
                  )}
                  <button
                    disabled={pending}
                    onClick={() => setNotesOpen(true)}
                    className="inline-flex h-14 items-center justify-center gap-2 rounded-2xl border border-white/20 bg-white/10 text-base font-semibold active:scale-[0.98] disabled:opacity-50"
                  >
                    <PencilLine className="h-5 w-5" /> {t.changes}
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5 rounded-2xl border border-white/15 bg-black/20 p-3">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-medium">{t.ask}</p>
                    <button onClick={() => setNotesOpen(false)} className="rounded-full p-1.5 text-white/60 hover:bg-white/10" aria-label={t.cancel}>
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  <label className="flex items-center justify-between gap-2 text-xs text-white/75">
                    {lang === "de" ? "Ausgangsversion" : "Base version"}
                    <select className="rounded-lg border border-white/15 bg-zinc-900 p-2 text-white"
                      value={baseVersion} onChange={(e) => setBaseVersion(e.target.value)}>
                      <option value="">{lang === "de" ? "Aktuell" : "Latest"} · V{shown.version}</option>
                      {older.map((edit) => <option key={edit.id} value={edit.version}>V{edit.version}</option>)}
                    </select>
                  </label>
                  <p className="text-xs text-white/60">{lang === "de"
                    ? "Schreib in eigenen Worten, was sich ändern soll. Nenne ein Stichwort, eine Sekunde oder eine Clipnummer."
                    : "Describe the change in your own words. Mention a word, timestamp or clip number."}</p>
                  <textarea
                    ref={area}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    rows={4}
                    placeholder={t.placeholder}
                    // 16px keeps iOS Safari from zooming into the field
                    className="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-base outline-none focus:ring-2 focus:ring-violet-400/50"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {t.quick.map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => addQuick(q)}
                        className="rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs text-white/80 active:bg-white/15"
                      >
                        + {q}
                      </button>
                    ))}
                  </div>
                  <button
                    disabled={pending || !notes.trim()}
                    onClick={() =>
                      run(() => requestEditChanges({ token, itemId, notes: !baseVersion && /\b(?:Version\s*|V)\d+\b/i.test(notes) ? notes : `Basis: V${baseVersion || shown.version}\n${notes.trim()}` }), t.sent, () => {
                        setBaseVersion("");
                        setNotes("");
                        setNotesOpen(false);
                      })
                    }
                    className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-violet-500 font-semibold text-white disabled:opacity-40"
                  >
                    {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} {t.send}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {older.length > 0 && (
        <div className="border-t border-white/10 pt-3">
          <button onClick={() => setHistoryOpen((o) => !o)} className="flex w-full items-center justify-between py-1 text-sm text-white/65">
            {t.history(older.length)}
            <ChevronDown className={cn("h-4 w-4 transition-transform", historyOpen && "rotate-180")} />
          </button>
          {historyOpen && (
            <ul className="mt-2 space-y-3">
              {older.map((e) => (
                <li key={e.id} className="space-y-2 rounded-xl bg-white/[0.04] p-3 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium">
                      v{e.version} <span className="font-normal text-white/50">· {stamp(e.finished_at)}</span>
                      {e.approved_at && <span className="ml-1 text-emerald-300">✓</span>}
                    </span>
                    <button onClick={() => setShowOld((s) => (s === e.id ? null : e.id))} className="text-xs text-violet-300 underline">
                      {showOld === e.id ? t.hide : t.show}
                    </button>
                  </div>
                  {e.notes && (
                    <p className="text-xs text-white/60">
                      {t.yourNotes}: {e.notes}
                    </p>
                  )}
                  {showOld === e.id && <Player fileId={e.drive_file_id!} token={token} className="max-w-[300px]" />}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
