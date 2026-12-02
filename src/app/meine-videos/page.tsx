import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { PreviewBar, TeamHeader } from "@/components/content/team-shell";
import { contentDb } from "@/lib/content/db";
import { teamView } from "@/lib/content/team-auth";
import { dayLong, daysUntil, relativeDay } from "@/lib/content/time";
import type { ContentItem, ContentUpload } from "@/lib/content/types";
import { SignOut } from "./sign-out";

const STATUS: Record<ContentItem["status"], string> = {
  geplant: "Zu drehen",
  gedreht: "Bei der Cutterin",
  freigabe: "Bei der Cutterin",
  eingeplant: "Wird gepostet",
  veroeffentlicht: "Online 🎉",
  fehler: "Leon kümmert sich",
};

/** The team member's home: what to shoot this week, in order. */
export default async function MyVideosPage({ searchParams }: { searchParams: { als?: string } }) {
  const tm = await teamView(searchParams.als);
  if (!tm) redirect("/");
  const { member, client, preview } = tm;
  const q = preview ? `?als=${member.id}` : "";
  const tz = client.timezone;
  const db = contentDb();

  const since = new Date(Date.now() - 21 * 86_400_000).toISOString();
  const { data: rows } = await db
    .from("content_items")
    .select("*")
    .or(`member_id.eq.${member.id},co_member_ids.cs.{${member.id}}`)
    .or(`status.eq.geplant,updated_at.gte.${since}`)
    .order("shoot_due", { ascending: true, nullsFirst: false });
  const items = (rows ?? []) as ContentItem[];
  const todo = items.filter((i) => i.status === "geplant");
  const rest = items.filter((i) => i.status !== "geplant");

  const { data: ups } = todo.length
    ? await db.from("content_uploads").select("item_id").eq("kind", "raw").in("item_id", todo.map((i) => i.id))
    : { data: [] };
  const uploads = (ups ?? []) as Pick<ContentUpload, "item_id">[];

  return (
    <>
      {preview && <PreviewBar name={member.name} />}
      <TeamHeader kicker={client.name} title={`Hallo ${member.name} 🌿`}>
        <p className="mt-3 text-lg opacity-90">
          {todo.length === 0
            ? "Gerade ist nichts zu drehen. Danke dir!"
            : todo.length === 1
              ? "Du hast 1 Video zu drehen."
              : `Du hast ${todo.length} Videos zu drehen.`}
        </p>
      </TeamHeader>

      <main className="mx-auto max-w-xl space-y-4 px-4 py-6 text-lg">
        {todo.map((item) => {
          const late = item.shoot_due ? daysUntil(item.shoot_due, tz) < 0 : false;
          const count = uploads.filter((u) => u.item_id === item.id).length;
          return (
            <Link
              key={item.id}
              href={`/meine-videos/${item.id}${q}`}
              className="block overflow-hidden rounded-3xl bg-white shadow-sm active:scale-[0.99]"
            >
              <div className={`px-5 py-2.5 text-base font-medium ${late ? "bg-[#873A39] text-white" : "bg-[#C99A45]/20"}`}>
                🎬 {item.shoot_due ? `drehen bis ${dayLong(item.shoot_due)} (${relativeDay(item.shoot_due, tz)})` : "Reel"}
              </div>
              <div className="flex items-center gap-3 p-5">
                <div className="min-w-0 flex-1">
                  <h2 className="text-2xl leading-tight" style={{ fontFamily: "var(--font-head)" }}>
                    {item.title}
                  </h2>
                  <p className="mt-2 text-sm opacity-70">
                    {count ? `✓ ${count} ${count === 1 ? "Video" : "Videos"} hochgeladen` : "Noch nichts hochgeladen"}
                  </p>
                </div>
                <ChevronRight className="h-7 w-7 shrink-0 opacity-50" />
              </div>
            </Link>
          );
        })}

        <Link href="/meine-videos/leitfaden" className="block rounded-3xl bg-[#2F4A3F] p-5 text-[#F7E5C5] shadow-sm">
          <p className="text-sm uppercase tracking-[0.2em] text-[#C99A45]">Leitfaden</p>
          <p className="mt-1 text-xl" style={{ fontFamily: "var(--font-head)" }}>
            So erkennt man uns: die Oase-Klammer
          </p>
          <p className="mt-1 text-base opacity-80">Und: so filmst du richtig. Einmal kurz lesen.</p>
        </Link>

        {rest.length > 0 && (
          <section className="rounded-3xl bg-white/60 p-5">
            <h2 className="text-xl" style={{ fontFamily: "var(--font-head)" }}>
              Schon erledigt
            </h2>
            <ul className="mt-3 space-y-3">
              {rest.map((item) => (
                <li key={item.id} className="flex items-start justify-between gap-3 border-b border-black/5 pb-3 last:border-0">
                  <span>{item.title}</span>
                  <span className="shrink-0 text-base opacity-80">
                    {item.status === "veroeffentlicht" && item.ig_permalink ? (
                      <a href={item.ig_permalink} target="_blank" rel="noreferrer" className="underline">
                        Online 🎉
                      </a>
                    ) : (
                      STATUS[item.status]
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <div className="flex items-center justify-between pb-6 pt-2 text-sm opacity-60">
          <span>Angemeldet als {member.email ?? member.name}</span>
          {!preview && <SignOut />}
        </div>
      </main>
    </>
  );
}
