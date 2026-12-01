import { PillTabs } from "../shared";

/** The three parts of the guide: brand (recognition), niches, content forms. */
export function LeitfadenTabs({ current }: { current: "marke" | "nischen" | "formen" }) {
  return (
    <PillTabs
      current={current}
      tabs={[
        { key: "marke", label: "Wiedererkennung", href: "/social/leitfaden" },
        { key: "nischen", label: "Nischen", href: "/social/leitfaden/nischen" },
        { key: "formen", label: "Content-Formen", href: "/social/leitfaden/formen" },
      ]}
    />
  );
}
