/**
 * The filming cheat sheet for the team: one card per topic, "so" next to
 * "nicht so", each with a small drawing of the phone screen. Plain shapes,
 * no photos or AI images.
 */

const WALL = "#2F4A3F";
const CREAM = "#FBF4E8";
const GOLD = "#C99A45";
const SKIN = "#E9C3A0";
const DARK = "#2A2320";

function Frame({ children, landscape = false }: { children: React.ReactNode; landscape?: boolean }) {
  const w = landscape ? 100 : 60;
  const h = landscape ? 60 : 100;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className={`mx-auto block ${landscape ? "h-[4.6rem] w-auto" : "h-28 w-auto"}`} aria-hidden>
      <defs>
        <clipPath id={`screen-${w}`}>
          <rect x="2" y="2" width={w - 4} height={h - 4} rx="6" />
        </clipPath>
        <filter id="soft" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="2.2" />
        </filter>
      </defs>
      <g clipPath={`url(#screen-${w})`}>{children}</g>
      <rect x="2" y="2" width={w - 4} height={h - 4} rx="6" fill="none" stroke="#1c1c1c" strokeWidth="2.5" />
    </svg>
  );
}

function Person({ x = 30, y = 46, r = 11, face = SKIN, body = GOLD }: { x?: number; y?: number; r?: number; face?: string; body?: string }) {
  return (
    <>
      <path d={`M${x - r * 1.9} ${y + r * 3.4} Q${x} ${y + r * 1.1} ${x + r * 1.9} ${y + r * 3.4} V120 H${x - r * 1.9} Z`} fill={body} />
      <circle cx={x} cy={y} r={r} fill={face} />
    </>
  );
}

function Bubble({ x, y, w, text }: { x: number; y: number; w: number; text: string }) {
  return (
    <g>
      <rect x={x} y={y} width={w} height="11" rx="4" fill="#fff" stroke="#00000022" />
      <text x={x + w / 2} y={y + 7.6} textAnchor="middle" fontSize="6" fill={DARK} fontFamily="sans-serif">
        {text}
      </text>
    </g>
  );
}

const SCENES: Record<string, { good: React.ReactNode; bad: React.ReactNode; landscapeBad?: boolean }> = {
  licht: {
    good: (
      <Frame>
        <rect width="60" height="100" fill={WALL} />
        <ellipse cx="30" cy="44" rx="20" ry="20" fill="#FFE9B8" opacity="0.35" />
        <Person face="#F1CFAE" />
      </Frame>
    ),
    bad: (
      <Frame>
        <rect width="60" height="100" fill="#6B7A74" />
        <rect x="6" y="8" width="48" height="56" fill="#FFFBE8" />
        <Person face={DARK} body="#3A3330" />
      </Frame>
    ),
  },
  hook: {
    good: (
      <Frame>
        <rect width="60" height="100" fill={WALL} />
        <Person y={40} r={9} />
        <Bubble x={10} y={8} w={40} text="Was denkt ihr?" />
        <rect x="6" y="66" width="13" height="26" rx="2" fill="#F4A93B" />
        <circle cx="30" cy="80" r="9" fill="#F28C28" />
        <ellipse cx="48" cy="80" rx="8" ry="11" fill="#D7372E" />
      </Frame>
    ),
    bad: (
      <Frame>
        <rect width="60" height="100" fill={WALL} />
        <Person y={58} r={6} />
        <Bubble x={6} y={30} w={48} text="Hallo, ich bin …" />
      </Frame>
    ),
  },
  text: {
    good: (
      <Frame>
        <rect width="60" height="100" fill={WALL} />
        <rect x="6" y="9" width="48" height="16" rx="2" fill={WALL} stroke={GOLD} strokeWidth="1" />
        <rect x="11" y="13.5" width="38" height="2.5" rx="1" fill="#F7E5C5" />
        <rect x="15" y="18.5" width="30" height="2.5" rx="1" fill="#F7E5C5" />
        <Person y={52} r={10} />
      </Frame>
    ),
    bad: (
      <Frame>
        <rect width="60" height="100" fill={WALL} />
        <Person y={6} r={15} />
      </Frame>
    ),
  },
  winkel: {
    good: (
      <Frame>
        <rect width="60" height="100" fill={CREAM} />
        <Person x={18} y={38} r={8} body={WALL} />
        <rect x="44" y="31" width="7" height="13" rx="1.5" fill={DARK} />
        <line x1="27" y1="38" x2="43" y2="38" stroke={GOLD} strokeWidth="1.5" strokeDasharray="3 2" />
        <text x="30" y="14" textAnchor="middle" fontSize="6.5" fill={DARK} fontFamily="sans-serif">
          Augenhöhe
        </text>
      </Frame>
    ),
    bad: (
      <Frame>
        <rect width="60" height="100" fill={CREAM} />
        <Person x={18} y={38} r={8} body={WALL} />
        <rect x="44" y="80" width="7" height="13" rx="1.5" fill={DARK} transform="rotate(-30 47 86)" />
        <line x1="26" y1="44" x2="43" y2="80" stroke="#C0392B" strokeWidth="1.5" strokeDasharray="3 2" />
        <text x="30" y="14" textAnchor="middle" fontSize="6.5" fill={DARK} fontFamily="sans-serif">
          von unten
        </text>
      </Frame>
    ),
  },
  tiefe: {
    good: (
      <Frame>
        <rect width="60" height="100" fill={WALL} />
        <rect y="70" width="60" height="30" fill="#5B4A3A" />
        <Person y={46} r={8} />
        <path d="M2 100 Q6 72 14 66 Q10 80 16 100 Z" fill="#7FA36B" />
        <path d="M8 100 Q16 76 24 74 Q16 86 18 100 Z" fill="#93B57D" />
      </Frame>
    ),
    bad: (
      <Frame>
        <rect width="60" height="100" fill={WALL} />
        <ellipse cx="34" cy="50" rx="17" ry="40" fill="#1E3029" />
        <Person y={40} r={14} />
      </Frame>
    ),
  },
  nah: {
    good: (
      <Frame>
        <rect width="60" height="100" fill={CREAM} />
        <circle cx="30" cy="50" r="22" fill="#F28C28" />
        <path d="M30 28 q4 -8 10 -6" stroke="#3F7A3A" strokeWidth="3" fill="none" />
      </Frame>
    ),
    bad: (
      <Frame>
        <rect width="60" height="100" fill={CREAM} />
        <g filter="url(#soft)">
          <circle cx="30" cy="50" r="22" fill="#F28C28" />
          <path d="M30 28 q4 -8 10 -6" stroke="#3F7A3A" strokeWidth="3" fill="none" />
        </g>
        <text x="30" y="92" textAnchor="middle" fontSize="7" fill={DARK} fontFamily="sans-serif">
          3× Zoom
        </text>
      </Frame>
    ),
  },
  ruhig: {
    good: (
      <Frame>
        <rect width="60" height="100" fill={CREAM} />
        <rect x="24" y="16" width="12" height="22" rx="2" fill={DARK} />
        <line x1="30" y1="38" x2="30" y2="62" stroke={DARK} strokeWidth="2" />
        <line x1="30" y1="62" x2="16" y2="90" stroke={DARK} strokeWidth="2" />
        <line x1="30" y1="62" x2="44" y2="90" stroke={DARK} strokeWidth="2" />
        <line x1="30" y1="62" x2="30" y2="92" stroke={DARK} strokeWidth="2" />
      </Frame>
    ),
    bad: (
      <Frame>
        <rect width="60" height="100" fill={CREAM} />
        <rect x="24" y="34" width="12" height="22" rx="2" fill={DARK} transform="rotate(-14 30 45)" />
        <path d="M10 30 q4 -4 8 0 M10 60 q4 4 8 0 M42 30 q4 -4 8 0 M42 60 q4 4 8 0" stroke="#C0392B" strokeWidth="1.5" fill="none" />
        <path d="M14 72 q-4 8 0 14 M46 72 q4 8 0 14" stroke={DARK} strokeWidth="1.5" fill="none" opacity="0.5" />
      </Frame>
    ),
  },
  ton: {
    good: (
      <Frame>
        <rect width="60" height="100" fill={WALL} />
        <Person y={52} r={10} />
        <Bubble x={12} y={14} w={36} text="So Schätzele" />
      </Frame>
    ),
    bad: (
      <Frame>
        <rect width="60" height="100" fill={WALL} />
        <Person y={52} r={10} />
        <text x="8" y="22" fontSize="11" fill={GOLD}>
          ♪
        </text>
        <text x="44" y="18" fontSize="11" fill={GOLD}>
          ♫
        </text>
        <path d="M14 32 l4 -4 l4 4 l4 -4 l4 4 l4 -4 l4 4 l4 -4" stroke="#F7E5C5" strokeWidth="1.5" fill="none" />
      </Frame>
    ),
  },
  format: {
    good: (
      <Frame>
        <rect width="60" height="100" fill={WALL} />
        <Person y={46} r={10} />
      </Frame>
    ),
    bad: (
      <Frame landscape>
        <rect width="100" height="60" fill={WALL} />
        <Person x={50} y={26} r={9} />
      </Frame>
    ),
  },
};

export const FILM_TOPICS: { key: keyof typeof SCENES; title: string; good: string; bad: string }[] = [
  { key: "hook", title: "Hook: die erste Sekunde", good: "Sofort etwas zeigen oder fragen, z. B. die Produkte in die Kamera halten", bad: "Langsam anfangen mit „Hallo, ich bin …“" },
  { key: "licht", title: "Licht", good: "Licht von vorne: Gesicht zum Fenster drehen", bad: "Fenster im Rücken: dein Gesicht wird dunkel" },
  { key: "text", title: "Platz für den Text", good: "Kopf in der Mitte, oben bleibt Platz für die Schrift", bad: "Kopf ganz oben am Rand oder abgeschnitten" },
  { key: "winkel", title: "Kamerawinkel", good: "Handy auf Augenhöhe. Für Hände und Produkte: von oben drauf", bad: "Von unten filmen: das schmeichelt niemandem" },
  { key: "tiefe", title: "Tiefe im Bild", good: "Ein, zwei Schritte vor der Wand stehen, gern etwas im Vordergrund", bad: "Direkt an der Wand kleben: alles wirkt flach" },
  { key: "nah", title: "Nah ran statt Zoom", good: "Mit dem Handy näher rangehen, das bleibt scharf", bad: "Hinein-zoomen: das Bild wird unscharf" },
  { key: "ruhig", title: "Ruhig halten", good: "Handy anlehnen oder auf ein Stativ stellen", bad: "Freihändig: das Bild wackelt" },
  { key: "ton", title: "Ton", good: "Ruhiger Raum, nah am Handy sprechen", bad: "Musik, Föhn oder Gespräche im Hintergrund" },
  { key: "format", title: "Hochkant", good: "Handy immer hochkant halten", bad: "Quer filmen: passt nicht in ein Reel" },
];

/** One topic: what to do next to what not to do. */
export function FilmCard({ topic }: { topic: (typeof FILM_TOPICS)[number] }) {
  const scene = SCENES[topic.key];
  return (
    <section className="rounded-3xl bg-white p-4 shadow-sm">
      <h3 className="mb-3 text-xl" style={{ fontFamily: "var(--font-head)" }}>
        {topic.title}
      </h3>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-2 rounded-2xl bg-emerald-50 p-2.5">
          <div className="flex h-28 items-center">{scene.good}</div>
          <p className="text-[15px] leading-snug">
            <span className="font-semibold text-emerald-700">✓ So: </span>
            {topic.good}
          </p>
        </div>
        <div className="space-y-2 rounded-2xl bg-rose-50 p-2.5">
          <div className="flex h-28 items-center">{scene.bad}</div>
          <p className="text-[15px] leading-snug">
            <span className="font-semibold text-rose-700">✗ Nicht so: </span>
            {topic.bad}
          </p>
        </div>
      </div>
    </section>
  );
}
