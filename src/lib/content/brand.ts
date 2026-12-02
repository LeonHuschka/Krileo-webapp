import type { BrandKit, ContentClient } from "@/lib/content/types";

/**
 * The "Oase-Klammer": what makes every reel of Balance Oase recognisable,
 * whatever the niche. Stored per client in content_clients.brand; this is
 * the version we seed and fall back to.
 */
export const OASE_KLAMMER: BrandKit = {
  name: "Oase-Klammer",
  summary:
    "Fünf Dinge, an denen man jedes Reel der Balance Oase sofort erkennt, egal ob Head Spa, Zähne oder Analyse.",
  rules: [
    {
      title: "Gleicher Text-Look in der ersten Sekunde",
      text: "Der Hook-Text steht immer in Marcellus, Honig-Creme (#F7E5C5) auf einem Wandgrün-Band (#2F4A3F) mit feiner Goldlinie (#C99A45), immer im oberen Drittel. Man erkennt die Oase am Schriftbild, bevor jemand spricht.",
    },
    {
      title: "Der goldene Schmetterling",
      text: "Jede Frau trägt im Video den Schmetterling aus dem Logo als kleinen Anstecker. Jedes Reel endet mit derselben Endkarte: 1,5 Sekunden Schmetterling im Ring, gold auf Wandgrün, dazu immer derselbe Klangschalen-Ton.",
    },
    {
      title: "Die grüne Wand",
      text: "Alles, was direkt in die Kamera gesprochen wird, wird vor der wandgrünen Wand im Laden gedreht. Der Ort wird zum Erkennungszeichen.",
    },
    {
      title: "Name und Nische beim ersten Auftritt",
      text: "Unten im Bild zweizeilig der Vorname und die Nische, zum Beispiel „Anita“ und darunter „Head Spa“. Das Label hat die Farbe der Nische.",
    },
    {
      title: "Warmer Farb-Look",
      text: "Alle Videos bekommen denselben warmen Filter. Nie kühl, nie steril, so wie es im Laden aussieht.",
    },
  ],
  series: {
    analyse: "Oase-Wissen",
    "head-spa": "Oase-Auszeit",
    kosmetik: "Oase-Glow",
    zaehne: "Oase-Lächeln",
    "energie-tattoo": "Oase-Zeichen",
  },
  colors: {
    analyse: "#CBD7C2",
    "head-spa": "#E8CD98",
    kosmetik: "#E8CD98",
    zaehne: "#ECE0CA",
    "energie-tattoo": "#E9BEB0",
  },
  checklist: [
    "Hook-Text im Oase-Stil in der ersten Sekunde",
    "Name und Nische beim ersten Auftritt",
    "Warmer Filter",
    "Untertitel im Oase-Stil",
    "Endkarte mit Schmetterling und Klangschale (1,5 Sekunden)",
    "Pflichthinweis in der Caption, falls nötig",
  ],
  noGos: [
    "KI-Bilder oder KI-Menschen",
    "Kühle, sterile Wellness-Optik",
    "Farben, die es im Haus nicht gibt",
    "Deko-Punkte oder Gedankenstriche als Schmuck",
    "Heilversprechen",
  ],
};

/** The brand kit as the (English-speaking) editors need it, on every job. */
export const EDITOR_CHECKLIST_EN = [
  "Every video opens with her greeting „So Schätzele“ (= “So, sweetheart”, our signature): keep it at the very start",
  "Our logo (golden butterfly) must be visible in the frame: don't crop it out",
  "Hook text in the first second: Marcellus font, honey cream #F7E5C5 on a wall-green band #2F4A3F with a thin gold line #C99A45, upper third",
  "Name and niche label at her first appearance, two lines (e.g. “Anita” / “Head Spa”)",
  "Warm colour filter, never cool or clinical",
  "German subtitles for everything she says, same style",
  "Endcard: golden butterfly in a ring on wall green, 1.5 s, with the singing-bowl sound",
  "No AI images or AI people, no decorative dots or dashes",
];

export function brandOf(client: Pick<ContentClient, "brand">): BrandKit {
  const b = client.brand as Partial<BrandKit> | null;
  return b && Array.isArray(b.rules) && b.rules.length ? { ...OASE_KLAMMER, ...b } as BrandKit : OASE_KLAMMER;
}
