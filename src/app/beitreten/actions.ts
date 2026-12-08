"use server";

import { contentDb } from "@/lib/content/db";
import { serviceClient } from "@/lib/supabase/service";

type Invite = { token: string; full_name: string; access: "all" | "social"; used_at: string | null };

export async function inviteByToken(token: string): Promise<Invite | null> {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) return null;
  // app_invites is not in the generated types; untyped service client (RLS closed).
  const { data } = await contentDb()
    .from("app_invites")
    .select("token, full_name, access, used_at")
    .eq("token", token)
    .maybeSingle();
  return (data as Invite | null) ?? null;
}

/** Someone opens their Krileo invite link and sets their own email and password. */
export async function joinWithInvite(input: {
  token: string;
  email: string;
  password: string;
}): Promise<{ ok: true; home: string } | { ok: false; error: string }> {
  const email = input.email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: "Bitte eine gültige E-Mail-Adresse eingeben" };
  if (input.password.length < 8) return { ok: false, error: "Das Passwort braucht mindestens 8 Zeichen" };
  const invite = await inviteByToken(input.token);
  if (!invite) return { ok: false, error: "Dieser Einladungslink ist nicht gültig" };
  if (invite.used_at) return { ok: false, error: "Dieser Link wurde schon benutzt. Bitte melde dich an." };

  const svc = serviceClient();
  const { data, error } = await svc.auth.admin.createUser({
    email,
    password: input.password,
    email_confirm: true,
    user_metadata: { full_name: invite.full_name },
  });
  if (error || !data.user) {
    const taken = /already|registered|exists/i.test(error?.message ?? "");
    return { ok: false, error: taken ? "Mit dieser E-Mail gibt es schon einen Zugang." : "Der Zugang konnte nicht angelegt werden." };
  }
  // The signup trigger made a 'member' profile; give it the invited access.
  const { error: roleError } = await svc
    .from("user_profiles")
    .update({ access: invite.access, full_name: invite.full_name })
    .eq("id", data.user.id);
  if (roleError) {
    await svc.auth.admin.deleteUser(data.user.id);
    return { ok: false, error: "Der Zugang konnte nicht eingerichtet werden. Bitte Leon Bescheid geben." };
  }
  await contentDb()
    .from("app_invites")
    .update({ used_at: new Date().toISOString(), user_id: data.user.id })
    .eq("token", invite.token);
  return { ok: true, home: invite.access === "social" ? "/social" : "/" };
}
