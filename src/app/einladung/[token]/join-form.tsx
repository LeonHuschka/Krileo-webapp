"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { createTeamLogin } from "../actions";

const field =
  "w-full rounded-xl border border-[#2F4A3F]/20 bg-white px-4 py-3 text-lg outline-none focus:border-[#C99A45] focus:ring-2 focus:ring-[#C99A45]/30";

export function JoinForm({ token }: { token: string }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const r = await createTeamLogin({ token, email, password });
    if (!r.ok) {
      setError(r.error);
      setBusy(false);
      return;
    }
    const { error: signInError } = await createClient().auth.signInWithPassword({ email: email.trim(), password });
    if (signInError) {
      router.replace("/login");
      return;
    }
    router.replace("/meine-videos");
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <label className="block">
        <span className="mb-1 block text-base font-medium">Deine E-Mail</span>
        <input
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className={field}
        />
      </label>
      <label className="block">
        <span className="mb-1 block text-base font-medium">Neues Passwort (mindestens 8 Zeichen)</span>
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
      {error && <p className="rounded-xl bg-[#873A39]/10 p-3 text-[#873A39]">{error}</p>}
      <button
        type="submit"
        disabled={busy}
        className="w-full rounded-2xl bg-[#2F4A3F] px-6 py-4 text-xl font-medium text-[#F7E5C5] shadow-md disabled:opacity-60"
      >
        {busy ? "Einen Moment …" : "Zugang anlegen"}
      </button>
    </form>
  );
}
