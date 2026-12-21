"use client";

import { useEffect, useRef, useState } from "react";
import { suggestCaption } from "@/app/(app)/social/posting/caption";
import { Sparkles } from "lucide-react";
import { checkCaption, disclaimerFor, withoutNotices } from "@/lib/content/legal";

/** Caption with a live check against the advertising rules. */
export function CaptionField({
  defaultValue,
  topic,
  className,
  autoId,
  media,
  disabled = false,
}: {
  defaultValue: string;
  area: string | null;
  topic?: string;
  className?: string;
  autoId?: string;
  media?: { path: string; url: string }[];
  disabled?: boolean;
}) {
  const [text, setText] = useState(defaultValue);
  const input = useRef<HTMLTextAreaElement>(null);
  const serial = useRef(0);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [undo, setUndo] = useState<string | null>(null);
  const enabled = !!(autoId || media?.length) && !disabled;
  const signature = autoId || media?.map((x) => x.path).join(",") || "";
  function change(value: string) {
    setText(value);
    const check = input.current?.form?.querySelector<HTMLInputElement>('input[name="legal_ok"], input[name="checked"]');
    if (check) check.checked = false;
  }
  async function generate() {
    const token = ++serial.current;
    const before = input.current?.value ?? "";
    setBusy(true);
    setNote("");
    try {
      const images: string[] = [];
      for (const file of (media ?? []).slice(0, 5)) {
        try {
          const canvas = document.createElement("canvas");
          let source: HTMLImageElement | HTMLVideoElement;
          let w, h;
          if (file.path.endsWith(".jpg")) {
            const img = new Image();
            img.crossOrigin = "anonymous";
            img.src = file.url;
            await img.decode();
            source = img;
            w = img.naturalWidth;
            h = img.naturalHeight;
          } else {
            const v = document.createElement("video");
            v.crossOrigin = "anonymous";
            v.muted = true;
            v.playsInline = true;
            await new Promise<void>((ok, no) => {
              v.onloadeddata = () => ok();
              v.onerror = no;
              v.src = file.url;
              setTimeout(no, 5000);
            });
            source = v;
            w = v.videoWidth;
            h = v.videoHeight;
          }
          const scale = Math.min(1, 448 / Math.max(w, h));
          canvas.width = w * scale;
          canvas.height = h * scale;
          canvas.getContext("2d")!.drawImage(source, 0, 0, canvas.width, canvas.height);
          const jpg = canvas.toDataURL("image/jpeg", 0.7);
          if (jpg.length < 150000) images.push(jpg);
        } catch {
          continue;
        }
      }
      if (token !== serial.current) return;
      const r = await suggestCaption({ id: autoId, count: media?.length ?? 0, previous: before, images });
      if (token !== serial.current || input.current?.value !== before) return;
      if (r.text) {
        setUndo(before);
        change(r.text);
        setNote(r.source === "Astra" ? "Astra" : "Vorlage · ohne KI");
      } else setNote(r.error || "Bitte erneut versuchen.");
    } catch {
      if (token === serial.current) setNote("Automatische Caption nicht verfügbar.");
    } finally {
      if (token === serial.current) setBusy(false);
    }
  }
  const generateRef = useRef(generate);
  generateRef.current = generate;
  useEffect(() => {
    setBusy(false);
    if (!enabled) return;
    const timer = setTimeout(() => {
      if (!input.current?.value.trim()) void generateRef.current();
    }, 700);
    return () => {
      clearTimeout(timer);
      serial.current++;
    };
  }, [enabled, signature]);
  const hits = checkCaption(withoutNotices(text));
  const disclaimer = disclaimerFor([topic, text].join(" "));
  const hasDisclaimer = disclaimer ? text.includes(disclaimer) : true;

  return (
    <div className="space-y-2">
      {(autoId || media) && !disabled && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            disabled={!enabled || busy}
            onClick={() => void generate()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-violet-400/30 bg-violet-400/10 px-2.5 py-1.5 font-medium text-violet-200 hover:bg-violet-400/20 disabled:opacity-50"
          >
            <Sparkles size={14} />
            {busy ? "Schreibt …" : text.trim() ? "Neu formulieren" : "Auto-Caption"}
          </button>
          {undo !== null && (
            <button
              type="button"
              className="underline"
              onClick={() => {
                change(undo);
                setUndo(null);
                setNote("");
              }}
            >
              Rückgängig
            </button>
          )}
          <span role="status" className="text-muted-foreground">
            {note}
          </span>
        </div>
      )}
      <textarea
        ref={input}
        disabled={disabled}
        aria-label="Caption"
        name="caption"
        rows={media ? 4 : autoId ? 6 : 8}
        value={text}
        onChange={(e) => {
          change(e.target.value);
          setUndo(null);
          setNote("");
        }}
        className={className}
        placeholder="Kurzer Einstieg, ein persönlicher Einblick und eine Frage an deine Community …"
      />
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <span>{text.length} / 2200 Zeichen</span>
        {!disabled && disclaimer && !hasDisclaimer && (
          <button
            type="button"
            onClick={() => change(`${text.trimEnd()}\n\n${disclaimer}`)}
            className="rounded border border-border px-2 py-0.5 hover:bg-accent"
          >
            + Pflichthinweis anhängen
          </button>
        )}
      </div>
      {hits.length > 0 && (
        <ul className="space-y-0.5 rounded-md border border-red-500/40 bg-red-500/10 p-2 text-xs text-red-200">
          {hits.map((h) => (
            <li key={h.word}>
              ⚠️ <strong>{h.word}</strong> – {h.why}
            </li>
          ))}
        </ul>
      )}
      {!disabled && disclaimer && !hasDisclaimer && (
        <p className="text-xs text-amber-300">Für dieses Thema ist ein Hinweis hinterlegt.</p>
      )}
    </div>
  );
}
