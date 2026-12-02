import { Jost, Marcellus } from "next/font/google";
import { QuotedText } from "@/components/content/quoted-text";

/**
 * Look of the team pages (invite, my videos): the client's own world
 * (Balance Oase colours and fonts), not the agency app. Big type, phone first.
 */
const marcellus = Marcellus({ subsets: ["latin"], weight: "400", variable: "--font-head" });
const jost = Jost({ subsets: ["latin"], variable: "--font-body" });

export function TeamShell({ children }: { children: React.ReactNode }) {
  return (
    <div
      className={`${marcellus.variable} ${jost.variable} min-h-dvh bg-[#FBF4E8] text-[#2F4A3F]`}
      style={{ fontFamily: "var(--font-body)" }}
    >
      {children}
    </div>
  );
}

/** For the agency: how a request will look on her phone, before it is approved. */
export function PhonePreview({ name, title, text }: { name: string; title: string; text: string }) {
  return (
    <div
      className={`${marcellus.variable} ${jost.variable} mx-auto w-full max-w-[360px] overflow-hidden rounded-[2rem] border-[6px] border-black/70 bg-[#FBF4E8] text-[#2F4A3F] shadow-xl`}
      style={{ fontFamily: "var(--font-body)" }}
    >
      <div className="bg-[#2F4A3F] px-5 pb-5 pt-6 text-[#F7E5C5]">
        <p className="text-[11px] uppercase tracking-[0.2em] text-[#C99A45]">So sieht {name} es</p>
        <h3 className="mt-1.5 text-2xl leading-tight" style={{ fontFamily: "var(--font-head)" }}>
          {title}
        </h3>
      </div>
      <div className="space-y-2.5 p-4">
        <p className="text-lg" style={{ fontFamily: "var(--font-head)" }}>
          Darum geht’s
        </p>
        <div className="rounded-3xl bg-white p-4 shadow-sm">
          <QuotedText text={text} className="text-base leading-relaxed" />
        </div>
      </div>
    </div>
  );
}

/** Shown to the agency on top of the preview of a member's view. */
export function PreviewBar({ name }: { name: string }) {
  return (
    <div className="sticky top-0 z-10 bg-[#C99A45] px-4 py-2 text-center text-sm text-white">
      👁 Vorschau: genau so sieht {name} es. Hochladen ist echt und landet in ihrem Video.
    </div>
  );
}

export function TeamHeader({ kicker, title, children }: { kicker: string; title: string; children?: React.ReactNode }) {
  return (
    <header className="bg-[#2F4A3F] px-5 pb-8 pt-10 text-[#F7E5C5]">
      <div className="mx-auto max-w-xl">
        <p className="text-sm uppercase tracking-[0.2em] text-[#C99A45]">{kicker}</p>
        <h1 className="mt-2 text-4xl" style={{ fontFamily: "var(--font-head)" }}>
          {title}
        </h1>
        {children}
      </div>
    </header>
  );
}
