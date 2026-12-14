import Link from "next/link";
import { daysUntil, dayShort } from "@/lib/content/time";
import type { ContentClient, ContentIdea, ContentItem, ContentMember, ContentNiche } from "@/lib/content/types";
import { cn } from "@/lib/utils";

type Item = Pick<ContentItem, "id" | "title" | "status" | "member_id" | "idea_id" | "shoot_due" | "publish_at" | "brief">;

/** How many shoot jobs per woman the overview shows (the current ones and the next). */
const MAX_TO_SHOOT = 4;

/**
 * Leon's overview: one row per woman, what she still has to film and what is
 * with the editor. (Manual autopilot: a third column with the ideas waiting
 * for his approval.)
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
  manual: boolean;
}) {
  const active = members.filter((m) => m.active);
  const nicheOf = new Map(ideas.map((i) => [i.id, niches.find((n) => n.id === i.niche_id)]));
  const color = (n: ContentNiche | undefined) => (n ? colors[n.slug] ?? "#C99A45" : "#C99A45");
  const cols = manual ? "md:grid-cols-[160px_1fr_1fr_1fr]" : "md:grid-cols-[160px_1fr_1fr]";

  return (
    <div className="glass-card overflow-hidden rounded-2xl">
      <div className={cn("hidden border-b border-white/10 px-4 py-2.5 text-xs font-medium text-white/50 md:grid md:gap-4", cols)}>
        <span />
        <span>Zu drehen</span>
        <span>Im Schnitt</span>
        {manual && <span>Wartet auf deine Freigabe</span>}
      </div>
      {active.map((m) => {
        const toShoot = items
          .filter((it) => it.member_id === m.id && it.status === "geplant")
          .sort((a, b) => (a.shoot_due ?? "").localeCompare(b.shoot_due ?? ""))
          .slice(0, MAX_TO_SHOOT);
        const inCut = items.filter((it) => it.member_id === m.id && it.status === "gedreht");
        const waiting = ideas.filter((i) => i.status === "neu" && i.member_id === m.id);
        return (
          <div key={m.id} className={cn("grid gap-2 border-b border-white/5 px-4 py-3 last:border-0 md:gap-4", cols)}>
            <p className="self-center text-sm font-semibold text-white">{m.name}</p>
            <Column label="Zu drehen" empty="Nichts offen">
              {toShoot.map((it) => {
                const left = it.shoot_due ? daysUntil(it.shoot_due, client.timezone) : null;
                const late = left !== null && left < 0;
                return (
                  <Card key={it.id} href={`/social/video/${it.id}`} title={it.title} color={color(it.idea_id ? nicheOf.get(it.idea_id) : undefined)} late={late}>
                    {it.shoot_due && (late ? `überfällig seit ${dayShort(it.shoot_due)}` : `bis ${dayShort(it.shoot_due)}`)}
                  </Card>
                );
              })}
            </Column>
            <Column label="Im Schnitt" empty="–">
              {inCut.map((it) => (
                <Card key={it.id} href={`/social/video/${it.id}`} title={it.title} color={color(it.idea_id ? nicheOf.get(it.idea_id) : undefined)} />
              ))}
            </Column>
            {manual && (
              <Column label="Wartet auf deine Freigabe" empty="–">
                {waiting.map((i) => (
                  <Card key={i.id} href={`/social/ideen/${i.id}`} title={i.title} color={color(niches.find((n) => n.id === i.niche_id))} />
                ))}
              </Column>
            )}
          </div>
        );
      })}
    </div>
  );
}

function Column({ label, empty, children }: { label: string; empty: string; children: React.ReactNode[] }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[11px] text-white/45 md:hidden">{label}</span>
      {children.length ? children : <span className="py-2 text-xs text-white/30">{empty}</span>}
    </div>
  );
}

function Card({ href, title, color, late, children }: { href: string; title: string; color: string; late?: boolean; children?: React.ReactNode }) {
  return (
    <Link
      href={href}
      className={cn(
        "flex items-center gap-2.5 rounded-lg bg-white/[0.06] px-3 py-2 hover:bg-white/[0.12]",
        late && "bg-rose-500/15 ring-1 ring-rose-400/60",
      )}
    >
      <span className="h-6 w-1 shrink-0 rounded-full" style={{ background: color }} />
      <span className="min-w-0 flex-1 truncate text-sm text-white">{title}</span>
      {children && <span className={cn("shrink-0 text-[11px]", late ? "font-semibold text-rose-300" : "text-white/50")}>{children}</span>}
    </Link>
  );
}
