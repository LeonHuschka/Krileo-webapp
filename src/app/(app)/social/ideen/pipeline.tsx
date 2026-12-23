import Link from "next/link";
import { brandOf } from "@/lib/content/brand";
import { contentDb } from "@/lib/content/db";
import { finishStaleUploads } from "@/lib/content/stale";
import { daysUntil, dayShort } from "@/lib/content/time";
import type { ContentClient, ContentEdit, ContentItem, ContentMember, ContentNiche } from "@/lib/content/types";
import { cn } from "@/lib/utils";

const MAX_TO_SHOOT = 4;

type Card = { id: string; title: string; note: string; tone: "plain" | "late" | "wait" | "done"; color: string };

/**
 * Pipeline: what each woman has to film right now, and what of hers is in the
 * cut. One row per woman; a click opens the job in the same window.
 */
export async function Pipeline({ client, members, niches }: { client: ContentClient; members: ContentMember[]; niches: ContentNiche[] }) {
  // Uploaded but never tapped "fertig": after 2 quiet hours it goes to the cut.
  await finishStaleUploads(client.id).catch(() => []);
  const db = contentDb();
  const tz = client.timezone;
  const { data } = await db
    .from("content_items")
    .select("id, title, status, member_id, idea_id, shoot_due")
    .eq("client_id", client.id)
    .eq("kind", "reel")
    .in("status", ["geplant", "gedreht"]);
  const items = (data ?? []) as Pick<ContentItem, "id" | "title" | "status" | "member_id" | "idea_id" | "shoot_due">[];
  const ids = items.map((i) => i.id);
  const ideaIds = items.map((i) => i.idea_id).filter(Boolean) as string[];
  const [{ data: ups }, { data: eds }, { data: ideas }] = await Promise.all([
    ids.length ? db.from("content_uploads").select("item_id").eq("kind", "raw").in("item_id", ids) : Promise.resolve({ data: [] }),
    ids.length
      ? db.from("content_edits").select("item_id, version, status, approved_at").in("item_id", ids).order("version", { ascending: false })
      : Promise.resolve({ data: [] }),
    ideaIds.length ? db.from("content_ideas").select("id, niche_id").in("id", ideaIds) : Promise.resolve({ data: [] }),
  ]);
  const raws = new Map<string, number>();
  for (const u of (ups ?? []) as { item_id: string }[]) raws.set(u.item_id, (raws.get(u.item_id) ?? 0) + 1);
  const edit = new Map<string, Pick<ContentEdit, "status" | "approved_at">>();
  for (const e of (eds ?? []) as Pick<ContentEdit, "item_id" | "status" | "approved_at">[]) if (!edit.has(e.item_id)) edit.set(e.item_id, e);
  const brand = brandOf(client);
  const nicheOf = new Map(((ideas ?? []) as { id: string; niche_id: string | null }[]).map((i) => [i.id, niches.find((n) => n.id === i.niche_id)]));
  const color = (ideaId: string | null) => {
    const n = ideaId ? nicheOf.get(ideaId) : undefined;
    return (n && brand.colors[n.slug]) || "#C99A45";
  };

  const rows = members
    .filter((m) => m.active)
    .map((m) => {
      const shoot: Card[] = items
        .filter((i) => i.member_id === m.id && i.status === "geplant")
        .sort((a, b) => (a.shoot_due ?? "9").localeCompare(b.shoot_due ?? "9"))
        .slice(0, MAX_TO_SHOOT)
        .map((i) => {
          const late = !!i.shoot_due && daysUntil(i.shoot_due, tz) < 0;
          const n = raws.get(i.id) ?? 0;
          return {
            id: i.id,
            title: i.title,
            color: color(i.idea_id),
            tone: late ? "late" : "plain",
            note: [i.shoot_due ? (late ? `überfällig seit ${dayShort(i.shoot_due)}` : `bis ${dayShort(i.shoot_due)}`) : "", n ? `${n} Clips da` : ""]
              .filter(Boolean)
              .join(" · "),
          };
        });
      const cut: Card[] = items
        .filter((i) => i.member_id === m.id && i.status === "gedreht")
        .map((i) => {
          const e = edit.get(i.id);
          const ready = e?.status === "fertig" && !e.approved_at;
          return {
            id: i.id,
            title: i.title,
            color: color(i.idea_id),
            tone: ready ? "done" : e?.status === "fehler" ? "late" : "wait",
            note: (client.auto_edit_enabled === false && !ready && !["wartet","laeuft","fehler"].includes(e?.status ?? "")) || e?.status === "archiviert" ? "Finalen Schnitt hochladen" : ready ? "Schnitt fertig · in Editing freigeben" : e?.status === "fehler" ? "Schnitt fehlgeschlagen" : "AutoCut läuft",
          };
        });
      return { m, shoot, cut };
    });

  return (
    <section className="glass-card overflow-hidden rounded-2xl">
      <div className="hidden grid-cols-[120px_minmax(0,1fr)_minmax(0,1fr)] gap-4 border-b border-white/10 px-4 py-2.5 text-xs font-medium text-white/50 md:grid">
        <span>Pipeline</span>
        <span>Zu drehen</span>
        <span>Im Schnitt</span>
      </div>
      {rows.map(({ m, shoot, cut }) => (
        <div key={m.id} className="grid gap-2 border-b border-white/5 px-4 py-3 last:border-0 md:grid-cols-[120px_minmax(0,1fr)_minmax(0,1fr)] md:gap-4">
          <p className="self-center text-sm font-semibold text-white">{m.name}</p>
          <Col label="Zu drehen" cards={shoot} empty="Nichts offen" />
          <Col label="Im Schnitt" cards={cut} empty="–" />
        </div>
      ))}
    </section>
  );
}

const TONE = {
  plain: "bg-white/[0.06] hover:bg-white/[0.11]",
  wait: "bg-sky-500/10 hover:bg-sky-500/20",
  done: "bg-emerald-500/15 ring-1 ring-emerald-400/60 hover:bg-emerald-500/25",
  late: "bg-rose-500/15 ring-1 ring-rose-400/60 hover:bg-rose-500/25",
};
const NOTE = { plain: "text-white/50", wait: "text-sky-200/80", done: "font-semibold text-emerald-200", late: "font-semibold text-rose-200" };

function Col({ label, cards, empty }: { label: string; cards: Card[]; empty: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[11px] text-white/45 md:hidden">{label}</span>
      {cards.length ? (
        cards.map((c) => (
          <Link key={c.id} href={`/social/video/${c.id}`} className={cn("flex items-center gap-2.5 rounded-lg px-3 py-2 transition-colors", TONE[c.tone])}>
            <span className="h-7 w-1 shrink-0 rounded-full" style={{ background: c.color }} />
            <span className="min-w-0 flex-1 truncate text-sm text-white">{c.title}</span>
            {c.note && <span className={cn("shrink-0 text-[11px]", NOTE[c.tone])}>{c.note}</span>}
          </Link>
        ))
      ) : (
        <span className="py-2 text-xs text-white/30">{empty}</span>
      )}
    </div>
  );
}
