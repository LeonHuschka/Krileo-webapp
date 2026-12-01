import "server-only";

import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { embedUrl } from "@/components/content/reel";
import { brandOf } from "@/lib/content/brand";
import { CONTENT_TYPES } from "@/lib/content/content-types";
import { contentDb } from "@/lib/content/db";
import { DEFAULT_BRIEF } from "@/lib/content/research-ai";
import { addDays, todayIn } from "@/lib/content/time";
import type { ContentClient, ContentIdea, ContentMember, ContentNiche, Shot } from "@/lib/content/types";

/**
 * Curates video ideas per niche, fully automatic:
 *  1. Claude searches the web: current occasions and headlines, and real
 *     viral TikTok / Instagram videos that fit the niche (the inspo).
 *  2. Claude writes finished ideas from that: hook, tension, reward,
 *     bridge to the house, and a shot list saying who films what and
 *     what she says, plus notes for the editor.
 * The agency reviews, edits and approves them on /social/ideen.
 */
const MODEL = "claude-opus-5-5";

let _client: Anthropic | null = null;
function client(): Anthropic {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("ANTHROPIC_API_KEY fehlt – Ideen können nicht geschrieben werden");
  _client ??= new Anthropic();
  return _client;
}

// ── Occasions ─────────────────────────────────────────────────────────

/** Recurring occasions (MM-DD ranges) that make a reel timely. */
const OCCASIONS: { from: string; to: string; name: string }[] = [
  { from: "01-01", to: "01-31", name: "Neujahr und gute Vorsätze (Ernährung, Gewicht, Selbstfürsorge)" },
  { from: "01-10", to: "02-28", name: "Winter-Müdigkeit, wenig Sonne, trockene Haut und Kopfhaut" },
  { from: "02-01", to: "02-14", name: "Valentinstag (Paar-Termine, Gutscheine)" },
  { from: "02-15", to: "04-05", name: "Fastenzeit, Frühjahrsputz für den Körper (ohne Entgiftungs-Versprechen)" },
  { from: "03-01", to: "04-30", name: "Frühjahrsmüdigkeit" },
  { from: "03-20", to: "04-20", name: "Ostern" },
  { from: "04-07", to: "04-07", name: "Weltgesundheitstag" },
  { from: "04-20", to: "05-12", name: "Muttertag (Gutscheine, Mutter-Tochter-Termine)" },
  { from: "05-01", to: "09-15", name: "Hochzeitssaison (Zähne, Haut, Haare)" },
  { from: "05-15", to: "07-31", name: "Sommer, Urlaub, Sonne und Haut" },
  { from: "07-01", to: "08-31", name: "Hitze: trinken, Energie, Kreislauf" },
  { from: "09-01", to: "10-15", name: "Zurück aus dem Urlaub, Herbst-Neustart" },
  { from: "10-01", to: "11-30", name: "Erkältungszeit, Abwehrkräfte, Vitamin D (ohne Heilversprechen)" },
  { from: "11-10", to: "11-30", name: "Black Friday (eigene Aktion statt Rabattschlacht)" },
  { from: "11-15", to: "12-24", name: "Advent und Weihnachten: Gutscheine verschenken, Auszeit vom Stress" },
  { from: "12-26", to: "12-31", name: "Zwischen den Jahren, Jahresrückblick, Vorsätze" },
];

function occasionsAhead(today: string, days = 35): string[] {
  const out: string[] = [];
  for (let i = 0; i <= days; i += 7) {
    const md = addDays(today, i).slice(5);
    for (const o of OCCASIONS) {
      const inRange = o.from <= o.to ? md >= o.from && md <= o.to : md >= o.from || md <= o.to;
      if (inRange && !out.includes(o.name)) out.push(o.name);
    }
  }
  return out;
}

// ── Output schema ─────────────────────────────────────────────────────

const ShotSchema = z.object({
  who: z.enum(["member", "cutter", "archiv"]).describe("member = die Frau filmt es selbst; cutter = macht die Cutterin (Text, Grafik, Endkarte); archiv = vorhandenes Material"),
  what: z.string().describe("Was genau gefilmt wird, konkret und einfach, z. B. „Nahaufnahme: Jod tropft in ein Glas Wasser“"),
  say: z.string().nullable().describe("Wörtlich, was die Frau in diesem Shot sagt, kurz und natürlich gesprochen; null wenn nichts gesagt wird"),
  text: z.string().nullable().describe("Text im Bild für die Cutterin; null wenn keiner"),
  seconds: z.number().int().nullable().describe("Ungefähre Länge in Sekunden"),
});

const IdeaSchema = z.object({
  title: z.string().describe("Kurzer, griffiger Arbeitstitel"),
  member: z.string().describe("Vorname der Frau, die dreht (eine aus der Liste)"),
  format: z.string().describe("Content-Form, eine aus der Liste"),
  why_now: z.string().describe("1 Satz: warum dieses Thema gerade jetzt passt (Anlass, Saison, Schlagzeile, Trend)"),
  hooks: z.array(z.string()).describe("Genau 3 Hook-Varianten für die ersten 2 Sekunden"),
  tension: z.string().describe("Wie die Spannung über die Mitte gehalten wird (offene Frage, Vergleich, Auflösung erst am Ende)"),
  reward: z.string().describe("Was die Zuschauerin am Ende lernt oder bekommt (konkret anwendbares Wissen)"),
  bridge: z.string().describe("Ein Satz zur Balance Oase, ohne Heilversprechen"),
  shots: z.array(ShotSchema).describe("5 bis 10 Shots in Reihenfolge, Gesamtlänge 25–45 Sekunden. Der erste Shot trägt den Hook."),
  props: z.array(z.string()).describe("Was die Frau zum Dreh braucht (Requisiten)"),
  cutter_notes: z.array(z.string()).describe("Konkrete Hinweise für den Schnitt (Zähler, Untertitel, Tempo, Musik-Stimmung)"),
  caption: z.string().describe("Instagram-Caption auf Deutsch, du-Form, 2–4 kurze Sätze plus 3–5 Hashtags"),
  legal: z.string().nullable().describe("Pflichthinweis für die Caption, falls die Nische einen verlangt; sonst null"),
  inspo_url: z.string().nullable().describe("URL eines echten, öffentlichen TikTok- oder Instagram-Videos aus der Recherche, das als Format-Vorbild dient; null wenn keins passt"),
  inspo_platform: z.enum(["tiktok", "instagram"]).nullable(),
  inspo_account: z.string().nullable(),
  inspo_views: z.number().int().nullable().describe("Aufrufe des Vorbilds, nur wenn in der Recherche sichtbar"),
  inspo_why: z.string().nullable().describe("1 Satz: was wir uns von dem Vorbild abschauen"),
});

const BatchSchema = z.object({ ideas: z.array(IdeaSchema) });
type IdeaOut = z.infer<typeof IdeaSchema>;

// ── Prompts ───────────────────────────────────────────────────────────

function nicheBlock(n: ContentNiche, members: ContentMember[], series: string | undefined): string {
  return [
    `Nische: ${n.name}${series ? ` (Serien-Titel: „${series}“)` : ""}`,
    `Wer dreht: ${members.map((m) => m.name).join(", ") || n.who || "?"}`,
    n.offer ? `Angebot: ${n.offer}` : null,
    n.baseline ? `Baseline (Kern-Shot, darf wiederkommen): ${n.baseline}` : null,
    n.frames.length ? `Bewährte Rahmen: ${n.frames.map((f) => `${f.title}: ${f.text}`).join(" | ")}` : null,
    n.note ? `Hinweis: ${n.note}` : null,
    n.legal ? `Pflichthinweis: ${n.legal}` : null,
  ]
    .filter(Boolean)
    .join("\n");
}

const CRAFT = `So baust du jedes Reel:
- Hook in den ersten 2 Sekunden: Bild und Satz gleichzeitig. Ein Problem, das die Zuschauerin kennt, eine Frage, ein Test oder ein Irrtum. Im Bild passiert sofort etwas.
- Spannung über die Mitte: eine offene Frage, die erst am Ende aufgelöst wird (Vergleich, „Tipp mal“, Zähler, das Überraschende zuletzt).
- Belohnung: ein Satz Wissen oder ein Ergebnis, das man sofort mitnimmt. Nicht verkaufen.
- Brücke: ein kurzer Satz zur Balance Oase, nur jedes zweite oder dritte Reel deutlich.
- 25–45 Sekunden, ein Gedanke pro Reel. Die Frauen filmen selbst mit dem Handy und sind keine Profis: jeder Shot muss mit einem Satz erklärbar sein.
- Sprech-Shots spielen vor der grünen Wand im Laden. Text im Bild, Untertitel und Endkarte macht die Cutterin.
- Ansprache in Reels: du.`;

const LEGAL = `Rechtlich (Heilmittelwerbegesetz, Wettbewerbsrecht):
- Keine Heil- oder Wirkversprechen, keine Diagnose-Sprache, kein „entgiftet“, „heilt“, „hilft gegen“.
- Bioresonanz/BioScan nie als Diagnose oder Messung von Mängeln darstellen; Analysen sind der Ausgangspunkt für ein Gespräch.
- Keine Angst machen, keine Krankheiten androhen. Kein Vorher-Nachher bei Beschwerden.
- Keine Marken-Produkte schlechtreden. Nur Fakten, die sicher stimmen.`;

async function research(c: ContentClient, n: ContentNiche, occasions: string[]): Promise<string> {
  const prompt = `Du recherchierst Content-Ideen für Instagram-Reels eines lokalen Studios in Metzingen (bei Reutlingen, Baden-Württemberg).
Nische: ${n.name}${n.offer ? ` – ${n.offer}` : ""}.
Heute ist ${todayIn(c.timezone)}. Anstehende Anlässe: ${occasions.join("; ")}.

Suche im Web und liefere kurze Notizen:
1. Aktuelle Themen, Schlagzeilen oder Trends (Deutschland, letzte Wochen), die zu dieser Nische passen und bei Frauen 25–65 Interesse wecken.
2. 3–5 konkrete, erfolgreiche Kurzvideos auf TikTok oder Instagram zu dieser Nische, die sich als Format-Vorbild eignen (Hook, Aufbau). Für jedes: die exakte URL (Form tiktok.com/@name/video/ZAHL oder instagram.com/reel/CODE), Account, Aufrufe falls sichtbar, und was daran funktioniert.
Gib nur URLs an, die du in den Suchergebnissen wirklich gesehen hast. Keine erfundenen Links.`;
  let messages: Anthropic.MessageParam[] = [{ role: "user", content: prompt }];
  let text = "";
  for (let turn = 0; turn < 4; turn++) {
    const res = await client().messages.create({
      model: MODEL,
      max_tokens: 6000,
      tools: [{ type: "web_search_20260209", name: "web_search", max_uses: 6 }],
      messages,
    });
    text += res.content
      .filter((b): b is Anthropic.TextBlock => b.type === "text")
      .map((b) => b.text)
      .join("\n");
    if (res.stop_reason !== "pause_turn") break;
    messages = [...messages, { role: "assistant", content: res.content }];
  }
  return text.trim();
}

async function write(
  c: ContentClient,
  n: ContentNiche,
  members: ContentMember[],
  count: number,
  notes: string,
  occasions: string[],
  avoid: string[],
  comment?: string,
  base?: ContentIdea,
): Promise<IdeaOut[]> {
  const brand = brandOf(c);
  const series = brand.series[n.slug];
  const system = `Du bist Social-Media-Stratege und Drehbuchautor für Instagram-Reels eines lokalen Studios. Du schreibst Ideen, die Leute stoppen lassen, bis zum Ende halten und der Balance Oase Vertrauen bringen. Du denkst dir eigene Versionen aus; du kopierst nie fremde Videos, Texte oder Musik.

Kunde:
${c.research_brief?.trim() || DEFAULT_BRIEF}

Wiedererkennung (${brand.name}), gilt für jedes Reel:
${brand.rules.map((r) => `- ${r.title}: ${r.text}`).join("\n")}
No-Gos: ${brand.noGos.join(", ")}.

${CRAFT}

${LEGAL}

Content-Formen zur Auswahl: ${CONTENT_TYPES.filter((t) => t.group === "Reel").map((t) => t.name).join(", ")}.`;

  const user = base
    ? `Überarbeite diese Idee nach dem Kommentar der Agentur. Gib genau 1 Idee zurück.

${nicheBlock(n, members, series)}

Bisherige Idee (JSON):
${JSON.stringify({
  title: base.title,
  member: members.find((m) => m.id === base.member_id)?.name ?? null,
  format: base.format,
  why_now: base.why_now,
  hooks: base.hooks,
  tension: base.tension,
  reward: base.reward,
  bridge: base.bridge,
  shots: base.shots,
  props: base.props,
  cutter_notes: base.cutter_notes,
  caption: base.caption,
  inspo_url: base.inspo_url,
})}

Kommentar der Agentur: ${comment || "(keiner)"}`
    : `Schreibe ${count} neue, unterschiedliche Reel-Ideen für diese Nische. Nutze verschiedene Content-Formen und mindestens einmal einen aktuellen Anlass.

${nicheBlock(n, members, series)}

Anstehende Anlässe: ${occasions.join("; ")}.

Recherche-Notizen (aktuelle Themen und echte Vorbild-Videos):
${notes || "(keine)"}

Diese Ideen gibt es schon, nicht wiederholen:
${avoid.slice(0, 60).map((t) => `- ${t}`).join("\n") || "(noch keine)"}`;

  const res = await client().messages.parse({
    model: MODEL,
    max_tokens: 16000,
    system,
    thinking: { type: "adaptive" },
    output_config: { effort: "medium", format: zodOutputFormat(BatchSchema) },
    messages: [{ role: "user", content: user }],
  });
  if (res.stop_reason === "refusal" || !res.parsed_output) return [];
  return res.parsed_output.ideas;
}

// ── Saving ────────────────────────────────────────────────────────────

const ENDCARD: Shot = {
  who: "cutter",
  what: "Endkarte: Schmetterling im Ring, gold auf Wandgrün, mit Klangschalen-Ton",
  say: null,
  text: null,
  seconds: 2,
};

function cleanShots(shots: IdeaOut["shots"]): Shot[] {
  const out: Shot[] = shots
    .filter((s) => s.what?.trim())
    .map((s) => ({
      who: s.who,
      what: s.what.trim(),
      say: s.say?.trim() || null,
      text: s.text?.trim() || null,
      seconds: s.seconds ?? null,
    }));
  if (!out.some((s) => /endkarte/i.test(s.what))) out.push(ENDCARD);
  return out;
}

function rowFromIdea(c: ContentClient, n: ContentNiche, members: ContentMember[], idea: IdeaOut) {
  const member =
    members.find((m) => m.name.toLowerCase() === idea.member.trim().toLowerCase()) ??
    members.find((m) => idea.member.toLowerCase().includes(m.name.toLowerCase())) ??
    members[0] ??
    null;
  const inspoOk = idea.inspo_url && embedUrl(idea.inspo_url) ? idea.inspo_url : null;
  const hooks = idea.hooks.map((h) => h.trim()).filter(Boolean).slice(0, 3);
  return {
    client_id: c.id,
    niche_id: n.id,
    member_id: member?.id ?? null,
    status: "neu" as const,
    source: "ai" as const,
    title: idea.title.trim(),
    format: idea.format?.trim() || null,
    why_now: idea.why_now?.trim() || null,
    hooks,
    hook: hooks[0] ?? null,
    tension: idea.tension?.trim() || null,
    reward: idea.reward?.trim() || null,
    bridge: idea.bridge?.trim() || null,
    shots: cleanShots(idea.shots),
    props: idea.props.map((p) => p.trim()).filter(Boolean),
    cutter_notes: idea.cutter_notes.map((p) => p.trim()).filter(Boolean),
    caption: idea.caption?.trim() || null,
    legal: idea.legal?.trim() || n.legal || null,
    inspo_url: inspoOk,
    inspo_platform: inspoOk ? idea.inspo_platform : null,
    inspo_account: inspoOk ? idea.inspo_account?.replace(/^@/, "") || null : null,
    inspo_views: inspoOk ? idea.inspo_views : null,
    inspo_why: inspoOk ? idea.inspo_why : null,
  };
}

/** Members who film a niche: by the names in niche.who, else by area. */
function membersFor(n: ContentNiche, all: ContentMember[]): ContentMember[] {
  const names = (n.who ?? "").toLowerCase();
  const byName = all.filter((m) => names.includes(m.name.toLowerCase()));
  if (byName.length) return byName;
  return all.filter((m) => n.area && m.area === n.area);
}

/**
 * Tops every niche up to `target` open ideas (or adds `add` to one niche).
 * Niches run in parallel; returns how many ideas were saved.
 */
export async function fillIdeas(
  c: ContentClient,
  opts: { target?: number; nicheId?: string; add?: number } = {},
): Promise<{ saved: number; errors: string[] }> {
  const db = contentDb();
  const [{ data: nRows }, { data: mRows }, { data: iRows }] = await Promise.all([
    db.from("content_niches").select("*").eq("client_id", c.id).order("position"),
    db.from("content_members").select("*").eq("client_id", c.id).eq("active", true),
    db.from("content_ideas").select("niche_id, title, status").eq("client_id", c.id).order("created_at", { ascending: false }).limit(300),
  ]);
  const niches = ((nRows ?? []) as ContentNiche[]).filter((n) => !opts.nicheId || n.id === opts.nicheId);
  const members = (mRows ?? []) as ContentMember[];
  const ideas = (iRows ?? []) as Pick<ContentIdea, "niche_id" | "title" | "status">[];
  const occasions = occasionsAhead(todayIn(c.timezone));
  const target = opts.target ?? 3;

  const errors: string[] = [];
  const results = await Promise.all(
    niches.map(async (n) => {
      const open = ideas.filter((i) => i.niche_id === n.id && i.status === "neu").length;
      const count = Math.min(4, opts.add ?? Math.max(0, target - open));
      if (!count) return 0;
      try {
        const ms = membersFor(n, members);
        const notes = await research(c, n, occasions).catch(() => "");
        const out = await write(
          c,
          n,
          ms,
          count,
          notes,
          occasions,
          ideas.filter((i) => i.niche_id === n.id).map((i) => i.title),
        );
        const rows = out.slice(0, count).map((i) => rowFromIdea(c, n, ms.length ? ms : members, i));
        if (!rows.length) return 0;
        const { error } = await db.from("content_ideas").insert(rows);
        if (error) throw new Error(error.message);
        return rows.length;
      } catch (err) {
        errors.push(`${n.name}: ${err instanceof Error ? err.message : "Fehler"}`);
        return 0;
      }
    }),
  );
  return { saved: results.reduce((a, b) => a + b, 0), errors };
}

/** Rewrites one idea with the agency's comment. */
export async function rewriteIdea(c: ContentClient, idea: ContentIdea, comment: string): Promise<void> {
  const db = contentDb();
  const [{ data: n }, { data: mRows }] = await Promise.all([
    db.from("content_niches").select("*").eq("id", idea.niche_id ?? "").maybeSingle<ContentNiche>(),
    db.from("content_members").select("*").eq("client_id", c.id).eq("active", true),
  ]);
  if (!n) throw new Error("Nische nicht gefunden");
  const members = (mRows ?? []) as ContentMember[];
  const ms = membersFor(n, members);
  const out = await write(c, n, ms, 1, "", occasionsAhead(todayIn(c.timezone)), [], comment, idea);
  if (!out[0]) throw new Error("Claude hat keine neue Fassung geliefert");
  const row = rowFromIdea(c, n, ms.length ? ms : members, out[0]);
  // Keep a working inspo link if the rewrite dropped it.
  if (!row.inspo_url && idea.inspo_url) {
    Object.assign(row, {
      inspo_url: idea.inspo_url,
      inspo_platform: idea.inspo_platform,
      inspo_account: idea.inspo_account,
      inspo_views: idea.inspo_views,
      inspo_why: idea.inspo_why,
    });
  }
  const { error } = await db
    .from("content_ideas")
    .update({ ...row, status: "neu", source: idea.source })
    .eq("id", idea.id);
  if (error) throw new Error(error.message);
}
