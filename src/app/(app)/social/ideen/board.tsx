import Link from "next/link";
import { membersFor } from "@/lib/content/ideas";
import { daysUntil, dayShort, isoToLocal } from "@/lib/content/time";
import type { ContentClient, ContentIdea, ContentItem, ContentMember, ContentNiche } from "@/lib/content/types";
import { cn } from "@/lib/utils";
import { StatusBadge } from "../shared";

type Item = Pick<ContentItem, "id" | "title" | "status" | "member_id" | "idea_id" | "shoot_due" | "publish_at" | "brief">;

/**
 * Overview for Leon: one row per niche and woman, to the right her current
 * requests in order (recently online faded, then to shoot, in the cut,
 * scheduled; ideas waiting for approval at the end).
 */
export function IdeaBoard({
  client,
  niches,
  members,
  items,
  ideas,
  colors,
  manual,
}: {
  client: ContentClient;
  niches: ContentNiche[];
  members: ContentMember[];
  items: Item[];
  ideas: ContentIdea[];
  colors: Record<string, string>;
  /** Manual autopilot: ideas waiting for approval are part of her queue, shown as cards. */
  manual: boolean;
}) {
  const active = members.filter((m) => m.active);
  const nicheOfIdea = new Map(ideas.map((i) => [i.id, i.niche_id]));
  const rows = niches.flatMap((n) => membersFor(n, active).map((m) => ({ n, m })));
  const firstRow = (memberId: string) => rows.find((r) => r.m.id === memberId);
  const rowOf = (memberId: string | null, nicheId: string | null | undefined) => {
    if (!memberId) return undefined;
    return rows.find((r) => r.m.id === memberId && r.n.id === nicheId) ?? firstRow(memberId);
  };
  const day = (it: Item) => (it.publish_at ? isoToLocal(it.publish_at, client.timezone).date : it.shoot_due ?? "");

  return (
    <div className="glass-card overflow-hidden rounded-2xl">
      <div className="hidden grid-cols-[220px_1fr] border-b border-white/10 px-4 py-2 text-[11px] uppercase tracking-wide text-white/45 md:grid">
        <span>Nische · wer dreht</span>
        <span>Aufträge, fortlaufend →</span>
      </div>
      {rows.map((row) => {
        const { n, m } = row;
        const mine = items
          .filter((it) => rowOf(it.member_id, it.idea_id ? nicheOfIdea.get(it.idea_id) : null) === row)
          .sort((a, b) => day(a).localeCompare(day(b)));
        const online = mine.filter((it) => it.status === "veroeffentlicht").slice(-2);
        const current = mine.filter((it) => it.status !== "veroeffentlicht");
        const waiting = ideas.filter((i) => i.status === "neu" && i.member_id === m.id && i.niche_id === n.id);
        const toShoot = current.filter((it) => it.status === "geplant").length;
        const late = current.some((it) => it.status === "geplant" && it.shoot_due && daysUntil(it.shoot_due, client.timezone) < 0);
        return (
          <div key={`${n.id}-${m.id}`} className="grid border-b border-white/5 last:border-0 md:grid-cols-[220px_1fr]">
            <div className="flex items-center gap-2.5 px-4 pb-1 pt-3 md:py-3">
              <span className="h-8 w-1.5 shrink-0 rounded-full" style={{ background: colors[n.slug] ?? "#C99A45" }} />
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-white">{m.name}</p>
                <p className="truncate text-xs text-white/55">{n.name}</p>
              </div>
              <span
                className={cn(
                  "ml-auto rounded-full px-2 py-0.5 text-[11px] md:ml-2",
                  late ? "bg-rose-500/80 text-white" : toShoot ? "bg-white/10 text-white/80" : "bg-amber-500/80 text-white",
                )}
                title="Offen zu drehen"
              >
                {toShoot} zu drehen
              </span>
            </div>
            <div className="flex gap-2 overflow-x-auto px-4 pb-3 md:py-3">
              {online.map((it) => (
                <Card key={it.id} it={it} tz={client.timezone} faded />
              ))}
              {current.map((it) => (
                <Card key={it.id} it={it} tz={client.timezone} />
              ))}
              {!manual && waiting.length > 0 && (
                <Link
                  href={`/social/ideen?s=neu&n=${n.slug}`}
                  className="self-center whitespace-nowrap rounded-full bg-white/5 px-3 py-1 text-[11px] text-white/50 hover:bg-white/10"
                >
                  + {waiting.length} alte Ideen zum Prüfen
                </Link>
              )}
              {manual && waiting.map((i) => (
                <Link
                  key={i.id}
                  href={`/social/ideen/${i.id}`}
                  className="flex w-56 shrink-0 flex-col gap-1.5 rounded-xl border border-dashed border-amber-400/50 bg-amber-500/10 p-2.5 hover:bg-amber-500/20"
                >
                  <span className="w-fit rounded-full bg-amber-500/90 px-2 py-0.5 text-[11px] font-medium text-white">Zum Prüfen</span>
                  <p className="line-clamp-2 text-sm font-medium leading-snug text-white">{i.title}</p>
                </Link>
              ))}
              {!online.length && !current.length && !waiting.length && (
                <p className="self-center text-xs text-white/40">Keine Aufträge, der Autopilot füllt nach.</p>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Card({ it, tz, faded }: { it: Item; tz: string; faded?: boolean }) {
  const post = it.publish_at ? isoToLocal(it.publish_at, tz).date : null;
  const left = it.status === "geplant" && it.shoot_due ? daysUntil(it.shoot_due, tz) : null;
  return (
    <Link
      href={`/social/video/${it.id}`}
      title={it.brief ?? it.title}
      className={cn(
        "flex w-56 shrink-0 flex-col gap-1.5 rounded-xl bg-white/[0.06] p-2.5 hover:bg-white/[0.12]",
        faded && "opacity-45",
        left !== null && left < 0 && "ring-1 ring-rose-400/70",
      )}
    >
      <StatusBadge status={it.status} />
      <p className="line-clamp-2 text-sm font-medium leading-snug text-white">{it.title}</p>
      <p className="mt-auto text-[11px] text-white/55">
        {it.status === "geplant" && it.shoot_due && (
          <span className={cn(left !== null && left < 0 && "font-semibold text-rose-300")}>
            drehen bis {dayShort(it.shoot_due)}
            {left !== null && left < 0 ? " · überfällig" : ""}
          </span>
        )}
        {it.status !== "geplant" && post && <span>Post {dayShort(post)}</span>}
        {it.status === "geplant" && post && <span className="text-white/40"> · Post {dayShort(post)}</span>}
      </p>
    </Link>
  );
}
