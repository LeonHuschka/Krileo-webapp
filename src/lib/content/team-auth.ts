import "server-only";

import { contentDb } from "@/lib/content/db";
import { createClient } from "@/lib/supabase/server";
import type { ContentClient, ContentMember } from "@/lib/content/types";

/**
 * Team members of a client (Tabita, Anita, …) log in with their own
 * Supabase account. Their auth user is linked in content_members.user_id;
 * such a user only ever sees /meine-videos, never the agency app.
 */
export async function teamMemberOf(userId: string): Promise<ContentMember | null> {
  const { data } = await contentDb()
    .from("content_members")
    .select("*")
    .eq("user_id", userId)
    .eq("active", true)
    .maybeSingle<ContentMember>();
  return data ?? null;
}

/**
 * The team area as a member sees it: the logged-in member, or for an agency
 * user a preview as one member (?als=<member id>), to check her view.
 */
export async function teamView(
  als?: string | null,
): Promise<{ member: ContentMember; client: ContentClient; preview: boolean } | null> {
  const tm = await currentTeamMember();
  if (tm) return { ...tm, preview: false };
  if (!als || !/^[0-9a-f-]{36}$/.test(als) || !(await isAgencyUser())) return null;
  const { data: member } = await contentDb().from("content_members").select("*").eq("id", als).maybeSingle<ContentMember>();
  if (!member) return null;
  const { data: client } = await contentDb().from("content_clients").select("*").eq("id", member.client_id).single<ContentClient>();
  return client ? { member, client, preview: true } : null;
}

/** Logged in and not a team member, i.e. someone from the agency. */
export async function isAgencyUser(): Promise<boolean> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return false;
  const { data } = await contentDb().from("content_members").select("id").eq("user_id", user.id).maybeSingle();
  return !data;
}

/** The logged-in team member with her client, or null (not logged in / not a team member). */
export async function currentTeamMember(): Promise<{ member: ContentMember; client: ContentClient } | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const member = await teamMemberOf(user.id);
  if (!member) return null;
  const { data: client } = await contentDb()
    .from("content_clients")
    .select("*")
    .eq("id", member.client_id)
    .single<ContentClient>();
  return client ? { member, client } : null;
}
