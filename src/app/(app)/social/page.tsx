import Link from "next/link";
import { autopilotMode } from "@/lib/content/autopilot";
import { brandOf } from "@/lib/content/brand";
import { contentDb } from "@/lib/content/db";
import { currentClient } from "@/lib/content/social";
import { finishStaleUploads } from "@/lib/content/stale";
import { daysUntil, dayShort, isoToLocal } from "@/lib/content/time";
import type { ContentEdit, ContentIdea, ContentItem, ContentMember, ContentNiche } from "@/lib/content/types";
import { cn } from "@/lib/utils";
import { NoClient, PageHeader } from "./shared";

export const dynamic = "force-dynamic";

/**
 * Übersicht: one row per woman, every video sits in exactly one column on
 * its way from left to right. What Leon has to do is green, what is late red.
 */

type Tone = "plain" | "late" | "todo" | "done" | "wait";
type Card = { key: string; href: string; title: string; note: string; tone: Tone; color: string; sort: string };
type Col = "idee" | "drehen" | "schnitt" | "freigeben" | "geplant";

const COLS: { key: Col; label: string; hint: string }[] = [
  { key: "idee", label: "Idee prüfen", hint: "Manuell: deine Freigabe" },
  { key: "drehen", label: "Zu drehen", hint: "bei der Frau" },
  { key: "schnitt", label: "Im Schnitt", hint: "Claude schneidet" },
  { key: "freigeben", label: "Freigeben", hint: "du bist dran" },
  { key: "geplant", label: "Geplant & online", hint: "läuft von allein" },
];

const MAX_TO_SHOOT = 4;
const DAY = 86_400_000;

export default async function Overview() {
  const { client } = await currentClient();
  if (!client) {
    return (
      <div className="space-y-6 p-4 md:p-6">
        <PageHeader title="Übersicht" />
        <NoClient />
      </div>
    );
  }
  const tz = client.timezone;
  // Uploaded but never tapped "fertig": after 2 quiet hours it goes to the cut.
  await finishStaleUploads(client.id).catch(() => []);

  const db = contentDb();
  const [{ data: iRows }, { data: mRows }, { data: nRows }, { data: idRows }, mode] = await Promise.all([
    db
      .from("content_items")
      .select("*")
      .eq("client_id", client.id)
      .or(`status.neq.veroeffentlicht,published_at.gte.${new Date(Date.now() - 7 * DAY).toISOString()}`)
      .limit(400),
    db.from("content_members").select("*").eq("client_id", client.id).eq("active", true).order("position"),
    db.from("content_niches").select("*").eq("client_id", client.id),
    db.from("content_ideas").select("id, niche_id, status, member_id, title").eq("client_id", client.id).order("created_at", { ascending: false }).limit(300),
    autopilotMode(client.id),
  ]);
  const items = (iRows ?? []) as ContentItem[];
  const members = (mRows ?? []) as ContentMember[];
  const niches = (nRows ?? []) as ContentNiche[];
  const ideas = (idRows ?? []) as Pick<ContentIdea, "id" | "niche_id" | "status" | "member_id" | "title">[];
  const ids = items.map((i) => i.id);
  const [{ data: upRows }, { data: edRows }] = ids.length
    ? await Promise.all([
        db.from("content_uploads").select("item_id").eq("kind", "raw").in("item_id", ids),
        db.from("content_edits").select("item_id, version, status, approved_at").in("item_id", ids).order("version", { ascending: false }),
      ])
    : [{ data: [] }, { data: [] }];
  const raws = new Map<string, number>();
  for (const u of (upRows ?? []) as { item_id: string }[]) raws.set(u.item_id, (raws.get(u.item_id) ?? 0) + 1);
  const latestEdit = new Map<string, Pick<ContentEdit, "status" | "approved_at">>();
  for (const e of (edRows ?? []) as Pick<ContentEdit, "item_id" | "status" | "approved_at">[]) if (!latestEdit.has(e.item_id)) latestEdit.set(e.item_id, e);

  const brand = brandOf(client);
  const nicheById = new Map(niches.map((n) => [n.id, n]));
  const ideaNiche = new Map(ideas.map((i) => [i.id, i.niche_id]));
  const colorOf = (nicheId: string | null | undefined) => {
    const n = nicheId ? nicheById.get(nicheId) : undefined;
    return (n && brand.colors[n.slug]) || "#C99A45";
  };
  const local = (iso: string | null) => (iso ? isoToLocal(iso, tz).date : "");

  // Every video into exactly one column.
  const cells = new Map<string, Card[]>();
  const put = (memberId: string | null, col: Col, card: Card) => {
    if (!memberId) return;
    const k = `${memberId}:${col}`;
    cells.set(k, [...(cells.get(k) ?? []), card]);
  };
  for (const it of items) {
    if (it.kind !== "reel") continue;
    const color = colorOf(it.idea_id ? ideaNiche.get(it.idea_id) : null);
    const href = `/social/video/${it.id}`;
    const base = { key: it.id, href, title: it.title, color };
    const post = local(it.publish_at);
    if (it.status === "geplant") {
      const left = it.shoot_due ? daysUntil(it.shoot_due, tz) : null;
      const n = raws.get(it.id) ?? 0;
      const late = left !== null && left < 0;
      put(it.member_id, "drehen", {
        ...base,
        tone: late ? "late" : "plain",
        note: [it.shoot_due ? (late ? `überfällig seit ${dayShort(it.shoot_due)}` : `bis ${dayShort(it.shoot_due)}`) : "", n ? `${n} Clips hochgeladen` : ""]
          .filter(Boolean)
          .join(" · "),
        sort: it.shoot_due ?? "9",
      });
    } else if (it.status === "gedreht") {
      const e = latestEdit.get(it.id);
      if (e?.status === "fertig" && !e.approved_at) {
        put(it.member_id, "freigeben", { ...base, tone: "todo", note: "Schnitt fertig: ansehen", sort: post || "9" });
      } else {
        put(it.member_id, "schnitt", {
          ...base,
          tone: e?.status === "fehler" ? "late" : "wait",
          note: !e ? "wartet auf Schnitt" : e.status === "fehler" ? "Schnitt fehlgeschlagen" : e.status === "fertig" ? "geschnitten" : "Claude schneidet",
          sort: post || "9",
        });
      }
    } else if (it.status === "freigabe") {
      put(it.member_id, "freigeben", { ...base, tone: "todo", note: "Caption & Datum freigeben", sort: post || "9" });
    } else if (it.status === "fehler") {
      put(it.member_id, "freigeben", { ...base, tone: "late", note: "Posten fehlgeschlagen", sort: post || "9" });
    } else if (it.status === "eingeplant") {
      put(it.member_id, "geplant", { ...base, tone: "plain", note: post ? `geht online ${dayShort(post)}` : "eingeplant", sort: post || "9" });
    } else if (it.status === "veroeffentlicht") {
      const on = local(it.published_at);
      put(it.member_id, "geplant", { ...base, tone: "done", note: on ? `online seit ${dayShort(on)}` : "online", sort: on || "0" });
    }
  }
  if (mode === "manuell") {
    for (const i of ideas.filter((x) => x.status === "neu")) {
      put(i.member_id, "idee", { key: i.id, href: `/social/ideen/${i.id}`, title: i.title, color: colorOf(i.niche_id), tone: "todo", note: "Idee ansehen & freigeben", sort: "" });
    }
  }
  const cols = COLS.filter((c) => c.key !== "idee" || mode === "manuell");
  const cellOf = (memberId: string, col: Col) => {
    const list = (cells.get(`${memberId}:${col}`) ?? []).sort((a, b) => a.sort.localeCompare(b.sort));
    return col === "drehen" ? list.slice(0, MAX_TO_SHOOT) : list;
  };
  const total = (col: Col) => members.reduce((s, m) => s + cellOf(m.id, col).length, 0);
  const grid = cols.length === 5 ? "md:grid-cols-[120px_repeat(5,minmax(0,1fr))]" : "md:grid-cols-[120px_repeat(4,minmax(0,1fr))]";

  return (
    <div className="space-y-5 p-4 md:p-6">
      <PageHeader
        title="Übersicht"
        subtitle={
          <>
            Jedes Video läuft von links nach rechts. Grün heißt: du bist dran.{" "}
            <Link href="/social/einstellungen" className="text-white/70 underline-offset-2 hover:underline">
              Autopilot: {mode === "auto" ? "Automatik" : mode === "manuell" ? "Manuell" : "aus"}
            </Link>
          </>
        }
      >
        <Link href="/social/auswertung" className="rounded-full bg-white/5 px-3 py-1.5 text-xs text-white/70 hover:bg-white/10">
          Zahlen & Leads
        </Link>
        <Link href="/social/leitfaden" className="rounded-full bg-white/5 px-3 py-1.5 text-xs text-white/70 hover:bg-white/10">
          Leitfaden
        </Link>
      </PageHeader>

      <div className="glass-card overflow-hidden rounded-2xl">
        <div className={cn("hidden gap-3 border-b border-white/10 px-4 py-3 md:grid", grid)}>
          <span />
          {cols.map((c) => (
            <div key={c.key}>
              <p className={cn("text-sm font-semibold", c.key === "freigeben" || c.key === "idee" ? "text-emerald-300" : "text-white")}>
                {c.label} <span className="font-normal text-white/40">{total(c.key)}</span>
              </p>
              <p className="text-[11px] text-white/40">{c.hint}</p>
            </div>
          ))}
        </div>
        {members.map((m) => (
          <div key={m.id} className={cn("grid gap-3 border-b border-white/5 px-4 py-4 last:border-0", grid)}>
            <p className="text-base font-semibold text-white md:pt-2">{m.name}</p>
            {cols.map((c) => {
              const list = cellOf(m.id, c.key);
              return (
                <div key={c.key} className={cn("flex flex-col gap-2", !list.length && "hidden md:flex")}>
                  <span className="text-[11px] text-white/45 md:hidden">{c.label}</span>
                  {list.map((card) => (
                    <CardView key={card.key} card={card} />
                  ))}
                  {!list.length && <span className="hidden pt-2 text-xs text-white/20 md:block">–</span>}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

const TONE: Record<Tone, string> = {
  plain: "bg-white/[0.06] hover:bg-white/[0.11]",
  wait: "bg-sky-500/10 hover:bg-sky-500/20",
  todo: "bg-emerald-500/15 ring-1 ring-emerald-400/60 hover:bg-emerald-500/25",
  late: "bg-rose-500/15 ring-1 ring-rose-400/60 hover:bg-rose-500/25",
  done: "bg-white/[0.04] opacity-50 hover:opacity-80",
};
const NOTE: Record<Tone, string> = {
  plain: "text-white/50",
  wait: "text-sky-200/80",
  todo: "font-semibold text-emerald-200",
  late: "font-semibold text-rose-200",
  done: "text-white/50",
};

function CardView({ card }: { card: Card }) {
  return (
    <Link href={card.href} className={cn("flex gap-2.5 rounded-xl p-2.5 transition-colors", TONE[card.tone])}>
      <span className="w-1 shrink-0 self-stretch rounded-full" style={{ background: card.color }} />
      <span className="min-w-0">
        <span className="line-clamp-2 text-sm font-medium leading-snug text-white">{card.title}</span>
        {card.note && <span className={cn("mt-1 block text-[11px]", NOTE[card.tone])}>{card.note}</span>}
      </span>
    </Link>
  );
}
