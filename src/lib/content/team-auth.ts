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
