"use server";

import { contentDb, memberByToken } from "@/lib/content/db";
import { serviceClient } from "@/lib/supabase/service";

/**
 * A team member opens her personal invite link and creates her own login.
 * The account is created with the service key and confirmed right away, so
 * she needs no confirmation mail; then it is linked to her team entry.
 */
export async function createTeamLogin(input: {
  token: string;
  email: string;
  password: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const email = input.email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: "Bitte eine gültige E-Mail-Adresse eingeben" };
  if (input.password.length < 8) return { ok: false, error: "Das Passwort braucht mindestens 8 Zeichen" };

  const m = await memberByToken(input.token);
  if (!m) return { ok: false, error: "Dieser Einladungslink ist nicht gültig" };
  if (m.member.user_id) return { ok: false, error: "Für dich gibt es schon einen Zugang. Bitte melde dich an." };

  const { data, error } = await serviceClient().auth.admin.createUser({
    email,
    password: input.password,
    email_confirm: true,
    user_metadata: { full_name: m.member.name },
  });
  if (error || !data.user) {
    const taken = /already|registered|exists/i.test(error?.message ?? "");
    return {
      ok: false,
      error: taken
        ? "Mit dieser E-Mail gibt es schon einen Zugang. Bitte eine andere nehmen oder Leon fragen."
        : "Der Zugang konnte nicht angelegt werden. Bitte nochmal versuchen.",
    };
  }

  const { error: linkError } = await contentDb()
    .from("content_members")
    .update({ user_id: data.user.id, email })
    .eq("id", m.member.id)
    .is("user_id", null);
  if (linkError) {
    await serviceClient().auth.admin.deleteUser(data.user.id);
    return { ok: false, error: "Der Zugang konnte nicht verknüpft werden. Bitte Leon Bescheid geben." };
  }
  return { ok: true };
}
