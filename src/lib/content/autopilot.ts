import "server-only";

import type Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { brandOf } from "@/lib/content/brand";
import { contentDb } from "@/lib/content/db";
import {
  MODEL,
  REGIONAL,
  client as claude,
  membersFor,
  nicheBlock,
  occasionsAhead,
  research,
  rowFromIdea,
  write,
  type IdeaOut,
} from "@/lib/content/ideas";
import { ideaToRequest } from "@/lib/content/requests";
import { addDays, isoToLocal, mondayOf, todayIn } from "@/lib/content/time";
import type { ContentClient, ContentIdea, ContentMember, ContentNiche } from "@/lib/content/types";

/**
 * Content autopilot: every woman always has fresh shoot jobs.
 *
 * As soon as she has filmed and uploaded a request, new ones move up, due at
 * the end of next week, so she can plan her own time. Four agents:
 *
 *  1. Trend scout   – what is current right now: occasions, regional news and
 *                     events, films, sounds and formats that go viral in
 *                     Germany, each with an angle for the niches. Once a day.
 *  2. Matcher       – ties the radar to her niche, looks for real inspo
 *                     videos and writes the request (the usual idea prompt).
 *  3. Checker       – checks every idea: makes sense, fits the niche, regional,
 *                     legal, filmable in one go with a phone. Weak ideas get a
 *                     concrete fix and are rewritten once, bad ones dropped.
 *  4. Dispatcher    – keeps OPEN_PER_MEMBER open requests per woman, picks the
 *                     niche, sets the due date and the posting day, and writes
 *                     the approved idea as a request into the web app.
 */

/** Open shoot jobs every woman should always have. */
export const OPEN_PER_MEMBER = 2;

const LOCK_MIN = 8;

// ── small store in content_integrations (no own table needed) ───────

async function getKv<T>(id: string): Promise<T | null> {
  const { data } = await contentDb().from("content_integrations").select("config").eq("id", id).maybeSingle<{ config: T }>();
  return data?.config ?? null;
}

async function setKv(id: string, config: unknown): Promise<void> {
  await contentDb().from("content_integrations").upsert({ id, config, updated_at: new Date().toISOString() });
}

/** One run per woman at a time (uploads of several files trigger several calls). */
async function lock(memberId: string): Promise<boolean> {
  const id = `autopilot-lock:${memberId}`;
  const cur = await getKv<{ at: number }>(id);
  if (cur && Date.now() - cur.at < LOCK_MIN * 60_000) return false;
  await setKv(id, { at: Date.now() });
  return true;
}

async function unlock(memberId: string): Promise<void> {
  await setKv(`autopilot-lock:${memberId}`, { at: 0 });
}

// ── Agent 1: trend scout ──────────────────────────────────────────────

type Radar = { day: string; text: string };

export async function trendRadar(c: ContentClient, opts: { fresh?: boolean } = {}): Promise<string> {
  const id = `trend-radar:${c.id}`;
  const today = todayIn(c.timezone);
  const cached = await getKv<Radar>(id);
  if (!opts.fresh && cached?.day === today && cached.text) return cached.text;

  const { data: nRows } = await contentDb().from("content_niches").select("*").eq("client_id", c.id).order("position");
  const niches = (nRows ?? []) as ContentNiche[];
  const prompt = `Du bist Trend-Scout für die Instagram-Reels der Balance Oase, einem Studio für Wohlbefinden und Schönheit in Metzingen (zwischen Reutlingen und Stuttgart, Baden-Württemberg). Zielgruppe: Frauen 25–65 im Umkreis von ca. 1 Stunde.
Heute ist ${today}. Anlässe im Kalender: ${occasionsAhead(today, 21).join("; ")}.
Nischen: ${niches.map((n) => `${n.name}${n.offer ? ` (${n.offer})` : ""}`).join("; ")}.

Suche im Web, was in den nächsten 2–3 Wochen Aufmerksamkeit bekommt, und finde 8–12 Momente, an die sich ein Reel hängen kann:
- Region: Schlagzeilen und Ereignisse aus Metzingen, Reutlingen, Tübingen, Stuttgart und Umgebung (GEA, Stuttgarter Zeitung, SWR, Stadtseiten), Weihnachtsmärkte und Veranstaltungen, Wetter, Outletcity.
- Deutschland: Schlagzeilen, Umfragen und Zahlen, die Frauen gerade beschäftigen (Gesundheit, Stress, Schönheit, Ernährung, Feiertage, Geld).
- Popkultur und Social: Filme, Serien, Songs, Sounds, Memes und Reel-Formate, die in Deutschland gerade viral gehen (z. B. große Kinostarts, TikTok-Trends), mit Beispiel-Video, wenn du eins findest.
- Kalender: Feiertage, Aktionstage und Termine, die bald anstehen.

Für jeden Moment eine kurze Notiz:
• Was (1 Satz), Typ (Region / Deutschland / Popkultur / Kalender), Zeitfenster (wann ist es relevant)
• Quelle mit URL (nur was du wirklich gefunden hast, nichts erfinden)
• Warum es gerade zieht
• Ideen-Winkel: für welche Nische(n) und wie, je 1 Halbsatz

${REGIONAL}
Sortiere nach Nutzen für die Balance Oase (regional und gerade jetzt zuerst). Keine Einleitung, nur die Liste.`;

  let messages: Anthropic.MessageParam[] = [{ role: "user", content: prompt }];
  let text = "";
  for (let turn = 0; turn < 5; turn++) {
    const res = await claude().messages.create({
      model: MODEL,
      max_tokens: 12000,
      output_config: { effort: "medium" },
      tools: [
        {
          type: "web_search_20260209",
          name: "web_search",
          max_uses: 15,
          user_location: { type: "approximate", city: "Metzingen", region: "Baden-Württemberg", country: "DE", timezone: c.timezone },
        },
      ],
      messages,
    });
    // Only the answer after the last search, not the in-between remarks.
    const lastTool = res.content.map((b) => b.type).lastIndexOf("web_search_tool_result");
    const answer = res.content
      .slice(lastTool + 1)
      .filter((b): b is Anthropic.TextBlock => b.type === "text")
      .map((b) => b.text)
      .join("");
    if (answer.trim()) text = answer;
    if (res.stop_reason !== "pause_turn") break;
    messages = [...messages, { role: "assistant", content: res.content }];
  }
  text = text.trim();
  if (text) await setKv(id, { day: today, text } satisfies Radar);
  return text || cached?.text || "";
}

// ── Agent 3: checker ──────────────────────────────────────────────────

const Verdict = z.object({
  verdicts: z.array(
    z.object({
      index: z.number().int().describe("Nummer der Idee (0, 1, 2 …)"),
      ok: z.boolean().describe("true, wenn die Idee so an die Frau gehen kann"),
      score: z.number().int().min(1).max(10).describe("Wie stark ist die Idee insgesamt (10 = sehr stark)"),
      problems: z.string().nullable().describe("Was nicht passt, kurz; null wenn nichts"),
      fix: z
        .string()
        .nullable()
        .describe("Wenn ok=false aber rettbar: eine konkrete Anweisung, wie die Idee umgeschrieben werden soll; sonst null"),
    }),
  ),
});

async function check(
  c: ContentClient,
  n: ContentNiche,
  member: ContentMember,
  ideas: IdeaOut[],
  taken: string[],
): Promise<z.infer<typeof Verdict>["verdicts"]> {
  const brand = brandOf(c);
  const system = `Du bist die strenge, aber faire Qualitätskontrolle für Instagram-Reels der Balance Oase in Metzingen. Bevor ein Drehauftrag an eine Mitarbeiterin geht, prüfst du jede Idee. Eine Idee ist ok, wenn alles davon stimmt:
1. Sinn: Die Idee ist in sich logisch, hat einen klaren Hook in der ersten Sekunde und einen Grund, bis zum Ende zu schauen.
2. Nische: Sie passt zur Nische und zum Angebot und bringt der Balance Oase Vertrauen oder Anfragen.
3. Aktualität: Ein Trend- oder Anlass-Bezug ist echt (Quelle/Anlass plausibel, gerade relevant) und nicht erzwungen. Zeitlose Ideen sind auch ok.
4. Regional: Das Video spricht Frauen aus der Region an und würde nicht nur woanders funktionieren.
${REGIONAL}
5. Drehbar: ${member.name} kann es allein mit dem Handy im Laden in einem Rutsch drehen; der Auftrag ist klar, kurz, ohne Fachsprache, beginnt mit „${member.name}, wir brauchen ein Video von dir, in dem du …“. Die Begrüßung „So Schätzele“ und der goldene Schmetterling stehen auf ihrer festen Erinnerungsliste: Sie müssen NICHT im Auftrag stehen, das ist kein Fehler. Material aus dem Archiv ist ok, wenn der Cutter es hat (z. B. Behandlungs-Aufnahmen).
6. Rechtlich: keine Heil- oder Wirkversprechen, keine Diagnose-Sprache, keine Angst, keine Marken schlechtreden (Heilmittelwerbegesetz).
7. Marke: passt zu ${brand.name}; No-Gos: ${brand.noGos.join(", ")}.
8. Neu: keine Wiederholung bestehender Videos.

Sei konkret. Wenn eine Idee rettbar ist, schreib in fix genau, was geändert werden soll.`;
  const user = `${nicheBlock(n, [member], brand.series[n.slug])}

Gibt es schon (nicht wiederholen):
${taken.slice(0, 60).map((t) => `- ${t}`).join("\n") || "(noch nichts)"}

Ideen zum Prüfen:
${ideas
  .map((i, k) =>
    JSON.stringify({ index: k, title: i.title, format: i.format, why_now: i.why_now, request: i.request, edit_notes: i.edit_notes, inspo_url: i.inspo_url, caption: i.caption }),
  )
  .join("\n")}`;
  const res = await claude().messages.parse({
    model: MODEL,
    max_tokens: 8000,
    system,
    thinking: { type: "adaptive" },
    output_config: { effort: "medium", format: zodOutputFormat(Verdict) },
    messages: [{ role: "user", content: user }],
  });
  if (res.stop_reason === "refusal" || !res.parsed_output) return [];
  return res.parsed_output.verdicts;
}

// ── Agent 2 + 3 together: good ideas for one niche ────────────────────

async function goodIdeas(
  c: ContentClient,
  n: ContentNiche,
  member: ContentMember,
  count: number,
  radar: string,
  taken: string[],
  deadline: number,
  log: string[],
): Promise<IdeaOut[]> {
  const occasions = occasionsAhead(todayIn(c.timezone));
  const notes = await research(c, n, occasions).catch(() => "");
  const drafts = await write(c, n, [member], count + 2, notes, occasions, taken, undefined, undefined, radar);
  if (!drafts.length) return [];
  const verdicts = await check(c, n, member, drafts, taken).catch(() => []);
  for (const v of verdicts) log.push(`${n.name} · ${drafts[v.index]?.title}: ${v.ok ? "ok" : "nein"} ${v.score}/10${v.problems ? ` – ${v.problems}` : ""}`);
  // Without a verdict (checker failed) nothing goes out unchecked.
  const by = new Map(verdicts.map((v) => [v.index, v]));
  const ranked = drafts
    .map((idea, k) => ({ idea, v: by.get(k) }))
    .filter((x) => x.v)
    .sort((a, b) => b.v!.score - a.v!.score);
  const out = ranked.filter((x) => x.v!.ok).map((x) => x.idea).slice(0, count);

  // Rescue: rewrite the best rejected ones with the checker's fix, check again.
  for (const x of ranked.filter((r) => !r.v!.ok && r.v!.fix)) {
    if (out.length >= count || Date.now() > deadline - 110_000) break;
    const base = {
      title: x.idea.title,
      member_id: member.id,
      format: x.idea.format,
      why_now: x.idea.why_now,
      request: x.idea.request,
      cutter_notes: x.idea.edit_notes,
      caption: x.idea.caption,
      inspo_url: x.idea.inspo_url,
    } as ContentIdea;
    const [fixed] = await write(c, n, [member], 1, "", occasions, [], `Qualitätskontrolle: ${x.v!.problems ?? ""} Bitte so ändern: ${x.v!.fix}`, base).catch(
      () => [] as IdeaOut[],
    );
    if (!fixed) continue;
    const [again] = await check(c, n, member, [fixed], taken).catch(() => []);
    if (again?.ok) out.push(fixed);
  }
  return out;
}

// ── Agent 4: dispatcher ───────────────────────────────────────────────

/** Friday of next week: the goal for new requests ("Ende kommende Woche"). */
export function dueNextWeek(today: string): string {
  return addDays(mondayOf(today), 11);
}

/** First day from `from` on without a reel planned. */
async function freePostDay(c: ContentClient, from: string, also: string[]): Promise<string> {
  const { data } = await contentDb()
    .from("content_items")
    .select("publish_at")
    .eq("client_id", c.id)
    .eq("kind", "reel")
    .gte("publish_at", new Date(Date.parse(`${from}T00:00:00Z`) - 86_400_000).toISOString());
  const busy = new Set([...((data ?? []) as { publish_at: string | null }[]).map((r) => (r.publish_at ? isoToLocal(r.publish_at, c.timezone).date : "")), ...also]);
  for (let i = 0; i < 60; i++) {
    const d = addDays(from, i);
    if (!busy.has(d)) return d;
  }
  return from;
}

export type RefillResult = { member: string; open: number; added: string[]; errors: string[]; checks: string[]; preview?: IdeaOut[] };

/**
 * Per client (content_integrations "autopilot:<client id>"):
 *  auto    – checked ideas go straight to the women as requests
 *  manuell – the agents still write and check, but the ideas wait under
 *            Ideen → Zum Prüfen until Leon adapts and approves them
 *  aus     – nothing runs
 */
export type AutopilotMode = "auto" | "manuell" | "aus";

export async function autopilotMode(clientId: string): Promise<AutopilotMode> {
  const cfg = await getKv<{ on?: boolean; mode?: string }>(`autopilot:${clientId}`);
  if (cfg?.on !== true) return "aus";
  return cfg.mode === "manuell" ? "manuell" : "auto";
}

export async function autopilotOn(clientId: string): Promise<boolean> {
  return (await autopilotMode(clientId)) !== "aus";
}

export async function setAutopilotMode(clientId: string, mode: AutopilotMode): Promise<void> {
  await setKv(`autopilot:${clientId}`, { on: mode !== "aus", mode: mode === "aus" ? "auto" : mode });
}

export async function setAutopilot(clientId: string, on: boolean): Promise<void> {
  const mode = await autopilotMode(clientId);
  await setAutopilotMode(clientId, on ? (mode === "aus" ? "auto" : mode) : "aus");
}

/** Her requests still to film, plus (manual mode) her ideas waiting for approval. */
async function inFlight(clientId: string, memberId: string, mode: AutopilotMode): Promise<number> {
  const db = contentDb();
  const [{ count: open }, { count: waiting }] = await Promise.all([
    db.from("content_items").select("id", { count: "exact", head: true }).eq("member_id", memberId).eq("status", "geplant"),
    mode === "manuell"
      ? db.from("content_ideas").select("id", { count: "exact", head: true }).eq("client_id", clientId).eq("member_id", memberId).eq("status", "neu")
      : Promise.resolve({ count: 0 }),
  ]);
  return (open ?? 0) + (waiting ?? 0);
}

/**
 * Tops one woman up to OPEN_PER_MEMBER open requests with checked, new ideas
 * (due Friday next week). Safe to call often: it only fills the gap.
 */
export async function refillMember(
  c: ContentClient,
  member: ContentMember,
  opts: { radar?: string; dry?: boolean } = {},
): Promise<RefillResult> {
  const { radar, dry } = opts;
  const db = contentDb();
  const started = Date.now();
  const result: RefillResult = { member: member.name, open: 0, added: [], errors: [], checks: [] };
  const mode = await autopilotMode(c.id);
  const openNow = () => inFlight(c.id, member.id, mode);
  result.open = await openNow();
  if (!dry && mode === "aus") {
    result.errors.push("Autopilot ist aus");
    return result;
  }
  if (!dry && result.open >= OPEN_PER_MEMBER) return result;
  if (!dry && !(await lock(member.id))) {
    result.errors.push("läuft schon");
    return result;
  }
  try {
    const [{ data: nRows }, { data: mRows }, { data: tRows }, { data: iRows }] = await Promise.all([
      db.from("content_niches").select("*").eq("client_id", c.id).order("position"),
      db.from("content_members").select("*").eq("client_id", c.id).eq("active", true),
      db.from("content_items").select("title, idea_id, created_at, member_id").eq("client_id", c.id).order("created_at", { ascending: false }).limit(200),
      db.from("content_ideas").select("id, title, niche_id").eq("client_id", c.id).order("created_at", { ascending: false }).limit(300),
    ]);
    const members = (mRows ?? []) as ContentMember[];
    const niches = ((nRows ?? []) as ContentNiche[]).filter((n) => membersFor(n, members).some((m) => m.id === member.id));
    if (!niches.length) throw new Error("keine Nische zugeordnet");
    const items = (tRows ?? []) as { title: string; idea_id: string | null; created_at: string; member_id: string | null }[];
    const ideas = (iRows ?? []) as { id: string; title: string; niche_id: string | null }[];
    const nicheOfIdea = new Map(ideas.map((i) => [i.id, i.niche_id]));

    // Spread the gap over her niches, the least used one first.
    const need = dry ? OPEN_PER_MEMBER : OPEN_PER_MEMBER - result.open;
    const used = (n: ContentNiche) => items.filter((i) => i.member_id === member.id && i.idea_id && nicheOfIdea.get(i.idea_id) === n.id).length;
    const order = [...niches].sort((a, b) => used(a) - used(b));
    const plan = new Map<string, number>();
    for (let k = 0; k < need; k++) plan.set(order[k % order.length].id, (plan.get(order[k % order.length].id) ?? 0) + 1);

    const scoutRadar = radar ?? (await trendRadar(c).catch(() => ""));
    const today = todayIn(c.timezone);
    const due = dueNextWeek(today);
    const postDays: string[] = [];

    // Her niches are written at the same time (one run has 5 minutes), saved one after the other.
    const batches = await Promise.all(
      Array.from(plan).map(async ([nicheId, count]) => {
        const n = niches.find((x) => x.id === nicheId)!;
        const taken = [...items.map((i) => i.title), ...ideas.filter((i) => i.niche_id === n.id).map((i) => i.title)];
        try {
          return { n, good: await goodIdeas(c, n, member, count, scoutRadar, taken, started + 285_000, result.checks) };
        } catch (e) {
          result.errors.push(`${n.name}: ${e instanceof Error ? e.message : "Fehler"}`);
          return { n, good: [] as IdeaOut[] };
        }
      }),
    );
    for (const { n, good } of batches) {
      if (dry) {
        result.preview = [...(result.preview ?? []), ...good];
        continue;
      }
      for (const idea of good) {
        if ((await openNow()) >= OPEN_PER_MEMBER) break;
        const row = rowFromIdea(c, n, [member], idea);
        const { data: saved, error } = await db
          .from("content_ideas")
          .insert({ ...row, member_id: member.id })
          .select("*")
          .single<ContentIdea>();
        if (error || !saved) {
          result.errors.push(`${n.name}: ${error?.message ?? "Idee speichern fehlgeschlagen"}`);
          break;
        }
        if (mode === "manuell") {
          // Waits under Ideen → Zum Prüfen; on approval it gets the same goal (Friday next week).
          result.added.push(`${saved.title} (zum Prüfen)`);
          continue;
        }
        const post = await freePostDay(c, addDays(due, Math.max(1, c.shoot_lead_days || 2)), postDays);
        postDays.push(post);
        await ideaToRequest(saved, { shootDue: due, publishDay: post });
        result.added.push(saved.title);
      }
    }
    result.open = await openNow();
    return result;
  } catch (e) {
    result.errors.push(e instanceof Error ? e.message : "Fehler");
    return result;
  } finally {
    if (!dry) await unlock(member.id);
  }
}

/**
 * Daily safety net: who needs requests, grouped so that women who share a
 * niche run one after the other (each run is its own 5-minute function).
 */
export async function refillQueues(c: ContentClient): Promise<string[][]> {
  const db = contentDb();
  const mode = await autopilotMode(c.id);
  if (mode === "aus") return [];
  const [{ data: mRows }, { data: nRows }] = await Promise.all([
    db.from("content_members").select("*").eq("client_id", c.id).eq("active", true).order("position"),
    db.from("content_niches").select("*").eq("client_id", c.id).order("position"),
  ]);
  const members = (mRows ?? []) as ContentMember[];
  const niches = (nRows ?? []) as ContentNiche[];
  const groups = new Map<string, string[]>();
  for (const m of members) {
    if ((await inFlight(c.id, m.id, mode)) >= OPEN_PER_MEMBER) continue;
    const key = niches.find((n) => membersFor(n, members).some((x) => x.id === m.id))?.id ?? m.id;
    groups.set(key, [...(groups.get(key) ?? []), m.id]);
  }
  return Array.from(groups.values());
}
