/** Text with whatever she should say („…“) in bold, so it jumps out. */
export function QuotedText({ text, className }: { text: string; className?: string }) {
  const parts = text.split(/(„[^“”]+[“”]|"[^"]+")/g);
  return (
    <p className={`whitespace-pre-line ${className ?? ""}`}>
      {parts.map((p, i) => (i % 2 ? <strong key={i}>{p}</strong> : p))}
    </p>
  );
}
