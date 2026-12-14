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
import type { ContentClient, ContentIdea, ContentMember, ContentNiche } from "@/lib/content/types";

/**
 * Curates video ideas per niche, fully automatic:
 *  1. Claude searches the web: current occasions and headlines, and real
 *     viral TikTok / Instagram videos that fit the niche (the inspo).
 *  2. Claude writes finished ideas from that, kept small and simple: a short
 *     description for the team member (what she films and says at the start,
 *     in between, at the end) and a few English edit notes for the editor.
 * The agency reviews, edits and approves them on /social/ideen.
 */
export const MODEL = "claude-opus-5-5";

let _client: Anthropic | null = null;
export function client(): Anthropic {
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

export function occasionsAhead(today: string, days = 35): string[] {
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

export const IdeaSchema = z.object({
  title: z.string().describe("Kurzer, griffiger Arbeitstitel"),
  member: z.string().describe("Vorname der Frau, die dreht (eine aus der Liste)"),
  format: z.string().describe("Content-Form, eine aus der Liste"),
  why_now: z
    .string()
    .describe(
      "1 kurzer Satz: warum dieses Thema gerade jetzt passt. Am besten eine echte Schlagzeile, Umfrage oder Zahl aus der Recherche, mit Quelle (z. B. „Laut Forsa fühlen sich 42 % im Advent gestresst“); sonst Anlass, Saison oder Trend.",
    ),
  inspo_url: z.string().nullable().describe("URL eines echten, öffentlichen TikTok- oder Instagram-Videos aus der Recherche, das man mit dem Handy im Laden nachdrehen kann; null wenn keins passt"),
  inspo_platform: z.enum(["tiktok", "instagram"]).nullable(),
  inspo_account: z.string().nullable(),
  inspo_views: z.number().int().nullable().describe("Aufrufe des Vorbilds, nur wenn in der Recherche sichtbar"),
  inspo_why: z.string().nullable().describe("1 kurzer Satz: was wir uns von dem Vorbild abschauen"),
  request: z
    .string()
    .describe(
      "Für die Frau, auf Deutsch: ein kurzer Einleitungssatz, der immer mit „<Name>, wir brauchen ein Video von dir, in dem du …“ beginnt, dann 2 bis 4 Listenpunkte, jeder in einer eigenen Zeile mit „- Am Anfang: …“ / „- Dann: …“ / „- Am Ende: …“ und den Sätzen, die sie sagt. Höchstens 90 Wörter.",
    ),
  edit_notes: z
    .array(z.string())
    .describe(
      "Für den Cutter, auf Englisch, 3 bis 5 kurze Punkte, sodass er sofort versteht, was er schneiden soll: Hook, Reihenfolge, Text im Bild (deutscher Text in „…“ mit englischer Bedeutung), Stimmung/Musik, Ende.",
    ),
  caption: z.string().describe("Instagram-Caption auf Deutsch, du-Form, 2–4 kurze Sätze plus 3–5 Hashtags"),
  legal: z.string().nullable().describe("Pflichthinweis für die Caption, falls die Nische einen verlangt; sonst null"),
});

const BatchSchema = z.object({ ideas: z.array(IdeaSchema) });
export type IdeaOut = z.infer<typeof IdeaSchema>;

// ── Prompts ───────────────────────────────────────────────────────────

export function nicheBlock(n: ContentNiche, members: ContentMember[], series: string | undefined): string {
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

const CRAFT = `Halte alles klein und einfach (KISS). Jede Idee hat nur zwei Texte:

1. request: für die Frau, auf Deutsch, direkt mit Namen angesprochen. Beschreib kurz das Video, damit sie die Idee dahinter versteht und es drehen kann: was sie macht, womit, und was sie sagt (am Anfang der Hook, bei Bedarf ein Satz in der Mitte, am Ende). Immer so aufgebaut: ein kurzer Einleitungssatz, der immer mit „<Name>, wir brauchen ein Video von dir, in dem du …“ beginnt und sagt, worum es geht; dann eine Liste mit 2 bis 4 Punkten, jeder Punkt in einer eigenen Zeile mit „- “ und einer kurzen Überschrift mit Doppelpunkt („- Am Anfang: …“, „- Dann: …“, „- Am Ende: …“). Kein Drehbuch, keine Kamera-Fachsprache, keine Schnitt-Hinweise.
Beispiel:
„Tabita, wir brauchen ein Video, in dem du nochmal deinen Vitamin-C-Test machst, diesmal mit 3 Produkten, die jeder kennt: Orangensaft aus dem Tetrapak, frischer Orangensaft von Aldi und frische Paprika.
- Am Anfang: Halte alle 3 in die Kamera und sag: „Was denkt ihr, wer gewinnt?“
- Beim Tetrapak: „Hier, an alle Jungen der Generation Alpha: Das trinkt ihr den ganzen Tag.“
- Am Ende: „Hat dich die Grippewelle auch erwischt? Dann komm zu uns.““

2. edit_notes: für den Cutter, auf Englisch (er spricht kein Deutsch), 3 bis 5 kurze Punkte, sodass er sofort versteht, was er schneiden soll. Der erste Punkt sagt, womit das Video startet (Hook). Text im Bild bleibt deutsch in „…“, mit englischer Bedeutung in Klammern. Schnitt-Stil ist der CapCut-Look: keine Text-Bänder, keine Titel-Balken, keine Namens-/Nischen-Labels, keine Textboxen. Der Hook-Text ist die erste Untertitel-Zeile; Hinweise auf Sticker (Emoji, Foto, ✅/❌) sind gut.
Beispiel:
- Hook: start with Tabita holding the 3 products: „Was denkt ihr, wer gewinnt?“ (= Who do you think wins?)
- Then the iodine test glass by glass, numbered on screen 1, 2, 3; speed up the stirring
- Keep her Generation Alpha line at the carton juice, it is the funny moment
- Payoff: the pepper glass turning clear, text „Paprika gewinnt!“ (= Pepper wins!)
- End with her closing line, then the brand endcard. German subtitles, light upbeat music, max. 35 s

Unser Logo (der goldene Schmetterling) muss in jedem Video im Bild sein, als Anstecker oder im Hintergrund.
Jedes Video beginnt damit, dass sie „So Schätzele“ sagt (unsere feste Begrüßung, steht auf ihrer Erinnerungsliste). Das musst du nicht extra in den Auftrag schreiben; in den edit_notes beginnt das Video mit diesem Gruß, direkt danach der Hook.
Der beste Hook ist oft das „Warum jetzt“: Gibt es dazu eine echte Schlagzeile, Umfrage oder Zahl, startet das Video damit. Der Cutter blendet am Anfang die Schlagzeile als Screenshot oder Schlagzeilen-Karte ein, die Frau zeigt darauf und sagt z. B. „So Schätzele, hast du das gelesen?“, dann kommt ihr Teil. Im Text für die Frau steht die Schlagzeile nicht in der Einleitung, sondern im ersten Punkt: „- Am Anfang: Zeig nach oben (dort blenden wir die Schlagzeile „…“ ein) und sag: …“. In den edit_notes ist der erste Punkt der Hook mit dem genauen Wortlaut der Schlagzeile (Deutsch, mit englischer Bedeutung) und der Quelle (Medium, URL wenn bekannt). Zahlen nur, wenn sie in der Recherche stehen.
Im Text im Bild nie „·“ oder Gedankenstriche als Trenner, sondern Kommas.
Wenn es ein passendes Vorbild-Video gibt, umso besser: dann kann man sich die Idee sofort vorstellen.
Gute Reels: Hook in der ersten Sekunde, eine offene Frage bis zum Schluss, am Ende ein Satz Wissen oder Ergebnis. 20–40 Sekunden, ein Gedanke pro Reel, Ansprache du. Wähle Ideen, die eine Frau mit dem Handy im Laden in einem Rutsch filmen kann.`;

const LEGAL = `Rechtlich (Heilmittelwerbegesetz, Wettbewerbsrecht):
- Keine Heil- oder Wirkversprechen, keine Diagnose-Sprache, kein „entgiftet“, „heilt“, „hilft gegen“.
- Bioresonanz/BioScan nie als Diagnose oder Messung von Mängeln darstellen; Analysen sind der Ausgangspunkt für ein Gespräch.
- Keine Angst machen, keine Krankheiten androhen. Kein Vorher-Nachher bei Beschwerden.
- Keine Marken-Produkte schlechtreden. Nur Fakten, die sicher stimmen.`;

/** Reach that matters: people who can come to Metzingen. */
export const REGIONAL = `Regional bleiben: Wir wollen Kundinnen aus Metzingen, Reutlingen, Tübingen, Nürtingen, Bad Urach und Stuttgart, also ca. 1 Stunde Umkreis. Ein Video, das in Hamburg oder der Türkei viral geht, bringt uns nichts. Darum: Bezüge zur Region (Orte, Weihnachtsmärkte, Wetter, Outletcity, Schwäbische Alb, Schwäbisch, lokale Schlagzeilen) und deutschsprachige Trends bevorzugen; reine Auslands-Trends nur, wenn sie hier gerade jeder kennt. Ortsnamen sparsam und echt verwenden, nicht in jedes Video.`;

export async function research(c: ContentClient, n: ContentNiche, occasions: string[]): Promise<string> {
  const prompt = `Du recherchierst Content-Ideen für Instagram-Reels eines lokalen Studios in Metzingen (bei Reutlingen, Baden-Württemberg).
Nische: ${n.name}${n.offer ? ` – ${n.offer}` : ""}.
Heute ist ${todayIn(c.timezone)}. Anstehende Anlässe: ${occasions.join("; ")}.

Suche im Web und liefere kurze Notizen:
1. Aktuelle Schlagzeilen, Umfragen und Zahlen (Deutschland, letzte Wochen), die zu dieser Nische passen und bei Frauen 25–65 Interesse wecken. Für jede: der genaue Wortlaut bzw. die Zahl, die Quelle (Medium oder Institut) und die URL. Nur was in den Suchergebnissen wirklich steht.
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

function systemPrompt(c: ContentClient): string {
  const brand = brandOf(c);
  return `Du bist Social-Media-Stratege und Drehbuchautor für Instagram-Reels eines lokalen Studios. Du schreibst Ideen, die Leute stoppen lassen, bis zum Ende halten und der Balance Oase Vertrauen bringen. Du denkst dir eigene Versionen aus; du kopierst nie fremde Videos, Texte oder Musik.

Kunde:
${c.research_brief?.trim() || DEFAULT_BRIEF}

Wiedererkennung (${brand.name}), gilt für jedes Reel:
${brand.rules.map((r) => `- ${r.title}: ${r.text}`).join("\n")}
No-Gos: ${brand.noGos.join(", ")}.

Heute ist ${todayIn(c.timezone)}. Jahreszahlen und Anlässe passend dazu.
Preise, Zahlen und Angaben über die Frauen nur aus den Angaben oben oder der Recherche, nie erfinden.

${CRAFT}

${LEGAL}

Content-Formen zur Auswahl: ${CONTENT_TYPES.filter((t) => t.group === "Reel").map((t) => t.name).join(", ")}.`;
}

export async function write(
  c: ContentClient,
  n: ContentNiche,
  members: ContentMember[],
  count: number,
  notes: string,
  occasions: string[],
  avoid: string[],
  comment?: string,
  base?: ContentIdea,
  radar?: string,
): Promise<IdeaOut[]> {
  const brand = brandOf(c);
  const series = brand.series[n.slug];
  const system = systemPrompt(c);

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
  edit_notes: base.cutter_notes,
  caption: base.caption,
  inspo_url: base.inspo_url,
})}

Kommentar der Agentur: ${comment || "(keiner)"}`
    : `Schreibe ${count} neue, unterschiedliche Reel-Ideen für diese Nische. Nutze verschiedene Content-Formen und mindestens einmal einen aktuellen Anlass.

${nicheBlock(n, members, series)}

Anstehende Anlässe: ${occasions.join("; ")}.

Recherche-Notizen (aktuelle Themen und echte Vorbild-Videos):
${notes || "(keine)"}
${radar ? `
Trend-Radar (was gerade in der Region und in Deutschland läuft, vom Trend-Scout):
${radar}

Nutze den Radar: Mindestens eine der Ideen hängt sich an einen aktuellen Moment aus dem Radar, wenn er natürlich zur Nische passt (Anlass, Schlagzeile, Film, Sound, Format). Die übrigen dürfen zeitlos sein. Nie erzwingen: lieber eine starke zeitlose Idee als ein gequälter Trend.
${REGIONAL}
` : ""}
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

export function rowFromIdea(c: ContentClient, n: ContentNiche, members: ContentMember[], idea: IdeaOut) {
  const member =
    members.find((m) => m.name.toLowerCase() === idea.member.trim().toLowerCase()) ??
    members.find((m) => idea.member.toLowerCase().includes(m.name.toLowerCase())) ??
    members[0] ??
    null;
  const inspoOk = idea.inspo_url && embedUrl(idea.inspo_url) ? idea.inspo_url : null;
  return {
    client_id: c.id,
    niche_id: n.id,
    member_id: member?.id ?? null,
    status: "neu" as const,
    source: "ai" as const,
    title: idea.title.trim(),
    format: idea.format?.trim() || null,
    why_now: idea.why_now?.trim() || null,
    hooks: [],
    hook: null,
    request: idea.request.trim(),
    tension: null,
    reward: null,
    bridge: null,
    twists: [],
    shots: [],
    props: [],
    cutter_notes: idea.edit_notes.map((p) => p.trim()).filter(Boolean).slice(0, 6),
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
export function membersFor(n: ContentNiche, all: ContentMember[]): ContentMember[] {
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
  // Keep who films it unless the new version names someone else.
  const cur = members.find((m) => m.id === idea.member_id);
  const pool = [...(cur ? [cur] : []), ...ms.filter((m) => m !== cur), ...members.filter((m) => m !== cur && !ms.includes(m))];
  const row = rowFromIdea(c, n, pool, out[0]);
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

/** Edit notes for the (English-speaking) editors: German lines are translated, the rest stays. */
const GERMAN = /[äöüß]|\b(und|der|die|das|mit|nicht|ist|eine?|auf|für|bei|dann|wenn|sie|du|am|beim|vom|zum|zur|noch|auch)\b/i;
const unquoted = (t: string) => t.replace(/„[^“”]*[“”]|"[^"]*"/g, "");

export async function englishNotes(notes: string[]): Promise<string[]> {
  const idx = notes.map((n, i) => (GERMAN.test(unquoted(n)) ? i : -1)).filter((i) => i >= 0);
  if (!idx.length || !process.env.ANTHROPIC_API_KEY) return notes;
  try {
    const res = await client().messages.parse({
      model: MODEL,
      max_tokens: 3000,
      system:
        "Translate these video editing notes for an English-speaking video editor into short, clear English. On-screen text in quotes („…“) stays German; add its English meaning in brackets. Return exactly one line per input line, same order.",
      output_config: { effort: "low", format: zodOutputFormat(z.object({ lines: z.array(z.string()) })) },
      messages: [{ role: "user", content: JSON.stringify(idx.map((i) => notes[i])) }],
    });
    const lines = res.parsed_output?.lines ?? [];
    if (lines.length !== idx.length) return notes;
    const out = [...notes];
    idx.forEach((i, k) => (out[i] = lines[k].trim() || notes[i]));
    return out;
  } catch {
    return notes;
  }
}

/**
 * Leon's own idea in a few words → one finished idea in the usual form.
 * Several niches make a stitch: one video that links the topics, filmed by
 * one woman (the text tells her what to film for which niche).
 * Returns the new idea's id.
 */
export async function ideaFromText(
  c: ContentClient,
  nicheIds: string[],
  text: string,
  inspoUrl: string | null,
): Promise<string> {
  const db = contentDb();
  const [{ data: nRows }, { data: mRows }] = await Promise.all([
    db.from("content_niches").select("*").eq("client_id", c.id).in("id", nicheIds).order("position"),
    db.from("content_members").select("*").eq("client_id", c.id).eq("active", true).order("position"),
  ]);
  const niches = (nRows ?? []) as ContentNiche[];
  const members = (mRows ?? []) as ContentMember[];
  if (!niches.length) throw new Error("Bitte mindestens eine Nische wählen");
  const brand = brandOf(c);
  const stitch = niches.length > 1;
  const user = `Arbeite diese Idee der Agentur zu genau einer drehfertigen Reel-Idee aus. Bleib nah an der Idee, mach sie nur konkret und gut.
${stitch ? "\nEs ist ein Stitch über mehrere Nischen: ein Video, das die Themen verbindet. Es dreht nur eine Frau: die, die in der Idee genannt ist, sonst die passendste. Der Text sagt ihr, was sie für welche Nische dreht.\n" : ""}
${niches.map((n) => nicheBlock(n, membersFor(n, members), brand.series[n.slug])).join("\n\n")}

Idee der Agentur: ${text}
${inspoUrl ? `Vorbild-Video: ${inspoUrl}` : "Kein Vorbild-Video angegeben: inspo_url null."}`;
  const res = await client().messages.parse({
    model: MODEL,
    max_tokens: 8000,
    system: systemPrompt(c),
    thinking: { type: "adaptive" },
    output_config: { effort: "medium", format: zodOutputFormat(z.object({ idea: IdeaSchema })) },
    messages: [{ role: "user", content: user }],
  });
  const out = res.parsed_output?.idea;
  if (res.stop_reason === "refusal" || !out) throw new Error("Claude hat keine Idee geliefert, bitte nochmal");
  // Whoever the idea names, else someone from the chosen niches.
  const pool = niches.flatMap((n) => membersFor(n, members));
  const row = rowFromIdea(c, niches[0], [...pool, ...members.filter((m) => !pool.includes(m))], out);
  const inspo = inspoUrl && embedUrl(inspoUrl) ? inspoUrl : row.inspo_url;
  const { data, error } = await db
    .from("content_ideas")
    .insert({
      ...row,
      source: "manual",
      inspo_url: inspo,
      ...(inspo !== row.inspo_url ? { inspo_platform: null, inspo_account: null, inspo_views: null } : {}),
    })
    .select("id")
    .single<{ id: string }>();
  if (error || !data) throw new Error(error?.message ?? "Speichern fehlgeschlagen");
  return data.id;
}
