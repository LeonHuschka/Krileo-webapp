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
import type { ContentClient, ContentIdea, ContentMember, ContentNiche, EditPlan } from "@/lib/content/types";

/**
 * Curates video ideas per niche, fully automatic:
 *  1. Claude searches the web: current occasions and headlines, and real
 *     viral TikTok / Instagram videos that fit the niche (the inspo).
 *  2. Claude writes finished ideas from that. The team member only gets a
 *     short request (1–2 sentences: what to film, with what, how it starts);
 *     making it interesting is the editor's job: a detailed edit plan in
 *     English (hook clip, on-screen text and timing, music, ending).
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

const BeatSchema = z.object({
  at: z.string().describe("Time range in the final video, e.g. \"0–2s\""),
  clip: z.string().describe("In English: which part of her footage is shown (or a graphic), concrete enough that the editor finds it in the raw videos"),
  text: z.string().nullable().describe("On-screen text exactly as it goes on the video, in German, max. 8 words; null if none"),
  text_en: z.string().nullable().describe("English meaning of the on-screen text, for the editor; null if no text"),
});

const EditPlanSchema = z.object({
  story: z.string().describe("In English, 1–2 sentences: what the video shows and how it unfolds (the editor does not speak German)"),
  beats: z
    .array(BeatSchema)
    .describe(
      "The cut in order, 4–8 beats. Beat 1 is the hook: the strongest moment first (e.g. a teaser of the result) with the hook text. The last beat before the endcard is the payoff.",
    ),
  music: z.string().describe("In English: mood and tempo of the music, or original sound only; when to lower it under her voice"),
  ending: z.string().describe("In English: how it ends (payoff text, then the brand endcard)"),
  length: z.number().int().describe("Target length in seconds, 15–40"),
  notes: z.array(z.string()).describe("In English, max. 4: anything else the editor must know (pace, zooms, what to cut out, subtitles)"),
});

const IdeaSchema = z.object({
  title: z.string().describe("Kurzer, griffiger Arbeitstitel"),
  member: z.string().describe("Vorname der Frau, die dreht (eine aus der Liste)"),
  format: z.string().describe("Content-Form, eine aus der Liste"),
  why_now: z.string().describe("1 kurzer Satz: warum dieses Thema gerade jetzt passt (Anlass, Saison, Schlagzeile, Trend)"),
  inspo_url: z.string().nullable().describe("URL eines echten, öffentlichen TikTok- oder Instagram-Videos aus der Recherche, das man mit dem Handy im Laden nachdrehen kann; null wenn keins passt"),
  inspo_platform: z.enum(["tiktok", "instagram"]).nullable(),
  inspo_account: z.string().nullable(),
  inspo_views: z.number().int().nullable().describe("Aufrufe des Vorbilds, nur wenn in der Recherche sichtbar"),
  inspo_why: z.string().nullable().describe("1 kurzer Satz: was wir uns von dem Vorbild abschauen"),
  request: z
    .string()
    .describe(
      "Der Drehauftrag an die Frau: 1–2 kurze Sätze in Du-Form, höchstens 45 Wörter. Sagt konkret, was sie filmt, womit, und was sie ganz am Anfang macht und sagt (der Hook, ein kurzer Satz in Anführungszeichen). Kein Drehbuch, keine Schritte.",
    ),
  props: z.array(z.string()).describe("Was sie besorgen oder bereitlegen muss und im Auftrag noch nicht steht, höchstens 3 ganz kurze Punkte; leer, wenn nichts fehlt"),
  edit_plan: EditPlanSchema.describe("Der Schnittplan für die Cutterin, auf Englisch. Er macht aus ihrem Material ein spannendes Reel."),
  caption: z.string().describe("Instagram-Caption auf Deutsch, du-Form, 2–4 kurze Sätze plus 3–5 Hashtags"),
  legal: z.string().nullable().describe("Pflichthinweis für die Caption, falls die Nische einen verlangt; sonst null"),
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

const CRAFT = `Der Drehauftrag an die Frau, das Wichtigste:
- Die Frauen haben keine Zeit und sind keine Profis. Sie bekommen nur 1–2 kurze Sätze in Du-Form, die genau sagen, was sie aufnehmen soll. Kein Drehbuch, keine Schritt-Liste, nichts zum Auswendiglernen.
- Der Auftrag nennt konkret: was sie macht, womit (was sie in der Hand hat) und was sie ganz am Anfang tut und sagt, damit der Schnitt einen Hook hat. Höchstens ein kurzer Satz zum Sagen, den sie in eigenen Worten sagen darf.
- Gibt es ein Vorbild-Video, bezieht sich der Auftrag darauf („wie im Vorbild, aber …“).
- Beispiel: „Wir brauchen ein Video von dir, wie du den Jod-Vitamin-C-Test machst, diesmal mit 3 Produkten: Orangensaft aus dem Tetrapak, frische Orange und Paprika. Halte am Anfang alle 3 in die Kamera und frag: ‚Was meint ihr, wer gewinnt?‘“
- Wähle Ideen und Vorbilder, die eine Frau mit dem Handy im Laden in einem Rutsch filmen kann.

Spannend wird das Video im Schnitt. Das steht ausführlich im Schnittplan (edit_plan), nicht im Auftrag. Der Schnittplan ist auf Englisch, weil die Cutterin kein Deutsch spricht; nur der Text im Bild bleibt Deutsch, mit englischer Bedeutung daneben:
- Hook in der ersten Sekunde: Bild und Text gleichzeitig, z. B. ein Teaser des Höhepunkts ganz vorne. Ein Problem, eine Frage, ein Test oder ein Irrtum.
- Spannung über die Mitte: eine offene Frage, die erst am Ende aufgelöst wird (Vergleich, „Tipp mal“, Zähler, das Überraschende zuletzt).
- Belohnung: ein Satz Wissen oder ein Ergebnis, das man sofort mitnimmt. Nicht verkaufen.
- Konkret pro Abschnitt: welcher Clip aus ihrem Material, welcher Text im Bild, ungefähr wann. Dazu Musik und Ende.
- 20–40 Sekunden, ein Gedanke pro Reel. Text im Bild, Untertitel und Endkarte macht die Cutterin.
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
2. 3–5 konkrete, erfolgreiche Kurzvideos auf TikTok oder Instagram zu dieser Nische, die sich als Format-Vorbild eignen und die eine Frau mit dem Handy im Laden einfach nachdrehen kann (wenig Schnitt, wenig Text, klare Handlung). Für jedes: die exakte URL (Form tiktok.com/@name/video/ZAHL oder instagram.com/reel/CODE), Account, Aufrufe falls sichtbar, und was daran funktioniert.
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
  request: base.request,
  props: base.props,
  edit_plan: base.edit_plan,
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

function cleanPlan(p: EditPlan | null | undefined): EditPlan | null {
  if (!p) return null;
  const t = (x: string | null | undefined) => x?.trim() || null;
  const beats = (p.beats ?? [])
    .filter((b) => b.clip?.trim() || b.text?.trim())
    .map((b) => ({ at: b.at?.trim() ?? "", clip: b.clip?.trim() ?? "", text: t(b.text), text_en: t(b.text_en) }));
  const notes = (p.notes ?? []).map((n) => n.trim()).filter(Boolean);
  const plan = { story: p.story?.trim() ?? "", beats, music: p.music?.trim() ?? "", ending: p.ending?.trim() ?? "", length: p.length ?? null, notes };
  return plan.story || beats.length || plan.music || plan.ending || notes.length ? plan : null;
}

function rowFromIdea(c: ContentClient, n: ContentNiche, members: ContentMember[], idea: IdeaOut) {
  const member =
    members.find((m) => m.name.toLowerCase() === idea.member.trim().toLowerCase()) ??
    members.find((m) => idea.member.toLowerCase().includes(m.name.toLowerCase())) ??
    members[0] ??
    null;
  const inspoOk = idea.inspo_url && embedUrl(idea.inspo_url) ? idea.inspo_url : null;
  const plan = cleanPlan(idea.edit_plan);
  const hooks = plan?.beats[0]?.text ? [plan.beats[0].text] : [];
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
    request: idea.request.trim(),
    tension: null,
    reward: null,
    bridge: null,
    twists: [],
    shots: [],
    props: idea.props.map((p) => p.trim()).filter(Boolean).slice(0, 3),
    edit_plan: plan,
    cutter_notes: [],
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

/**
 * Puts an edit plan (and extra edit notes) into English for the editors.
 * The on-screen text stays German; its English meaning is filled in.
 */
export async function translateEditPlan(
  plan: EditPlan | null,
  notes: string[],
): Promise<{ plan: EditPlan | null; notes: string[] }> {
  if (!plan && !notes.length) return { plan, notes };
  const Out = z.object({ plan: EditPlanSchema.nullable(), notes: z.array(z.string()) });
  const res = await client().messages.parse({
    model: MODEL,
    max_tokens: 6000,
    system:
      "You prepare video editing instructions for an English-speaking video editor. Translate every instruction (story, clip, music, ending, notes and the extra notes list) into clear, simple English; parts already in English stay as they are. Keep `text` (the on-screen text) exactly as it is, in German, and set `text_en` to its English meaning. Keep `at` and `length`. Do not add, drop or reorder beats or notes.",
    output_config: { effort: "low", format: zodOutputFormat(Out) },
    messages: [{ role: "user", content: JSON.stringify({ plan, notes }) }],
  });
  if (!res.parsed_output) throw new Error("Übersetzung fehlgeschlagen");
  return { plan: cleanPlan(res.parsed_output.plan ?? plan), notes: res.parsed_output.notes.map((n) => n.trim()).filter(Boolean) };
}
