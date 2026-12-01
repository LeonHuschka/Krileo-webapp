import type { Shot } from "@/lib/content/types";

export type Step = { shot: Shot; index: number; n: number; label: string | null };

/**
 * The steps the team member films, in order, with their role in the reel:
 * the first one is the hook, the last one the closing.
 */
export function memberSteps(plan: Shot[] | null | undefined, lang: "de" | "en" = "de"): Step[] {
  const mine = (plan ?? []).map((shot, index) => ({ shot, index })).filter((x) => x.shot.who === "member");
  return mine.map((x, k) => ({
    ...x,
    n: k + 1,
    label:
      k === 0
        ? lang === "de"
          ? "Anfang · Hook"
          : "Start · hook"
        : k === mine.length - 1 && mine.length > 2
          ? lang === "de"
            ? "Zum Schluss"
            : "Ending"
          : null,
  }));
}
