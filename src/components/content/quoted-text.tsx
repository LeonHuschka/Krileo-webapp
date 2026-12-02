/** What she says („…“) in bold, so it jumps out. */
function Quoted({ text }: { text: string }) {
  const parts = text.split(/(„[^“”]+[“”]|"[^"]+")/g);
  return <>{parts.map((p, i) => (i % 2 ? <strong key={i}>{p}</strong> : p))}</>;
}

type Block = { kind: "p"; text: string } | { kind: "list"; items: string[] };

/** Lines starting with "-", "•" or "*" become one list; the rest are paragraphs. */
function blocks(text: string): Block[] {
  const out: Block[] = [];
  for (const raw of text.replace(/\r\n/g, "\n").split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    const item = line.match(/^[-•*]\s+(.*)$/);
    const last = out[out.length - 1];
    if (item) {
      if (last?.kind === "list") last.items.push(item[1]);
      else out.push({ kind: "list", items: [item[1]] });
    } else out.push({ kind: "p", text: line });
  }
  return out;
}

/**
 * A request as the team member reads it: the intro sentence, then the
 * steps as a list. A step's lead-in ("Am Anfang:") is shown as a small
 * label above it, and whatever she says is bold.
 */
export function QuotedText({ text, className }: { text: string; className?: string }) {
  return (
    <div className={`space-y-3 ${className ?? ""}`}>
      {blocks(text).map((b, i) =>
        b.kind === "p" ? (
          <p key={i}>
            <Quoted text={b.text} />
          </p>
        ) : (
          <ul key={i} className="space-y-3">
            {b.items.map((it, j) => {
              const m = it.match(/^([^:„"]{2,32}):\s+(.+)$/);
              return (
                <li key={j} className="flex gap-3">
                  <span className="mt-[0.55em] h-2 w-2 shrink-0 rounded-full bg-[#C99A45]" />
                  <span className="min-w-0">
                    {m ? (
                      <>
                        <span className="block text-[0.7em] font-semibold uppercase tracking-wider opacity-60">{m[1]}</span>
                        <Quoted text={m[2]} />
                      </>
                    ) : (
                      <Quoted text={it} />
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        ),
      )}
    </div>
  );
}
