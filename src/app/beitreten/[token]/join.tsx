"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { joinWithInvite } from "../actions";

const field =
  "w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-base outline-none focus:ring-2 focus:ring-violet-400/50";

export function JoinKrileo({ token }: { token: string }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const r = await joinWithInvite({ token, email, password });
    if (!r.ok) {
      setError(r.error);
      setBusy(false);
      return;
    }
    const { error: signInError } = await createClient().auth.signInWithPassword({ email: email.trim(), password });
    router.replace(signInError ? "/login" : r.home);
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <label className="block space-y-1">
        <span className="text-sm font-medium">E-Mail</span>
        <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} className={field} />
      </label>
      <label className="block space-y-1">
        <span className="text-sm font-medium">Passwort (mind. 8 Zeichen)</span>
        <input
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className={field}
        />
      </label>
      {error && <p className="rounded-xl bg-rose-500/10 p-3 text-sm text-rose-300">{error}</p>}
      <button
        type="submit"
        disabled={busy}
        className="h-12 w-full rounded-xl bg-violet-500 font-semibold text-white disabled:opacity-60"
      >
        {busy ? "Einen Moment …" : "Zugang anlegen"}
      </button>
    </form>
  );
}
