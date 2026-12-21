// Guard rails for captions (Heilmittelwerbegesetz / UWG). This is a
// tripwire for obvious problems, not legal advice: Leon still reads every
// caption before approving it.

export type LegalHit = { word: string; why: string };

const RULES: { re: RegExp; word: string; why: string }[] = [
  { re: /\bheil(t|en|ung|ender|ende|endes)?\b/i, word: "heilt / Heilung", why: "Heilversprechen" },
  { re: /\bentgift/i, word: "entgiften", why: "Wirkversprechen (ausdrücklich ausgeschlossen)" },
  { re: /\bdiagnos/i, word: "Diagnose", why: "klingt nach ärztlicher Diagnose" },
  { re: /\btherapie|\btherapier/i, word: "Therapie", why: "medizinischer Begriff" },
  { re: /\bkrankheit|\berkrank/i, word: "Krankheit", why: "Bezug auf Krankheiten" },
  { re: /\bgarantiert|\bgarantie\b/i, word: "garantiert", why: "Erfolgsgarantie" },
  { re: /\bohne nebenwirkung/i, word: "ohne Nebenwirkungen", why: "unbelegte Aussage (alte Website)" },
  { re: /\babnehm/i, word: "abnehmen", why: "nur ohne Erfolgsversprechen verwenden" },
  { re: /\bhilft gegen|\bwirkt gegen|\bbekämpf/i, word: "hilft/wirkt gegen", why: "Wirkversprechen" },
  { re: /\bschmerz/i, word: "Schmerzen", why: "Bezug auf Beschwerden" },
  { re: /\b(leber|niere|herz|organ)/i, word: "Organe", why: "klingt nach Diagnose (Messbereiche nicht nennen)" },
  { re: /\b\d{2,}\s*(werte|parameter)/i, word: "„über 470 Werte“", why: "ungeprüfte Zahl (alte Website)" },
  { re: /\bsofort(ergebnis|wirkung)/i, word: "Sofortergebnis", why: "Wirkversprechen" },
  { re: /\bvorher.{0,5}nachher/i, word: "Vorher/Nachher", why: "nur mit Einwilligung; bei Zahn/Ästhetik heikel" },
];

export function checkCaption(text: string | null | undefined): LegalHit[] {
  if (!text) return [];
  const hits: LegalHit[] = [];
  for (const r of RULES) if (r.re.test(text)) hits.push({ word: r.word, why: r.why });
  return hits;
}

const notes = {
  bio: "Bioresonanz ist ein komplementärmedizinisches Verfahren, wissenschaftlich nicht belegt; sie ersetzt keine ärztliche Diagnose oder Behandlung.",
  dna: "Ersetzt keine ärztliche Diagnose oder Behandlung.",
  teeth: "Kosmetische Zahnaufhellung, keine zahnärztliche Behandlung.",
};
const oldNote = "Hautanalyse und Bioresonanzanalyse ersetzen keine ärztliche Diagnose oder Behandlung.";

// Look at the actual post, not the team member's other services.
export function withoutNotices(text: string) {
  for (const note of [...Object.values(notes), oldNote]) text = text.split(note).join("");
  return text.trim();
}
export function disclaimerFor(topic: string | null | undefined): string | null {
  const text = withoutNotices(topic ?? "");
  if (/bio[ -]?(resonanz|scan)/i.test(text)) return notes.bio;
  if (/dna[ -]?(analyse|test|profil)|ernährungs[ -]?analyse/i.test(text)) return notes.dna;
  if (/zahn[ -]?(aufhellung|bleaching)|zähne aufhellen|bleaching/i.test(text)) return notes.teeth;
  return null;
}
export function withNotice(caption: string, context: string) {
  const body = withoutNotices(caption);
  const note = disclaimerFor(context + " " + body);
  const end = note ? "\n\n" + note : "";
  return body.slice(0, 2200 - end.length).trimEnd() + end;
}
