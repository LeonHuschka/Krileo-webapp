"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { sendToCutter } from "@/app/d/actions";

/** "Fertig – an die Cutterin": moves the video on to editing. */
export function SendToCutter({ token, itemId, missing }: { token: string; itemId: string; missing: number[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  return (
    <div className="space-y-2">
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          if (
            missing.length &&
            !window.confirm(`Für Shot ${missing.join(", ")} fehlt noch eine Aufnahme. Trotzdem an die Cutterin senden?`)
          )
            return;
          setError("");
          start(async () => {
            const r = await sendToCutter({ token, itemId });
            if (!r.ok) setError(r.error);
            else router.refresh();
          });
        }}
        className="w-full rounded-2xl bg-[#C99A45] px-6 py-5 text-xl font-medium text-[#2F4A3F] shadow-md disabled:opacity-60"
      >
        {pending ? "Einen Moment …" : "✅ Fertig – an die Cutterin senden"}
      </button>
      {error && <p className="text-center text-[#873A39]">{error}</p>}
    </div>
  );
}
