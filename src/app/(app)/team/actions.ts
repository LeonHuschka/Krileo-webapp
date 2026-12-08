"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { contentDb, newToken } from "@/lib/content/db";
import { serviceClient } from "@/lib/supabase/service";
import type { UserRole } from "@/lib/types/database";

const roleSchema = z.enum(["owner", "admin", "member"]);

async function requireOwner() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Nicht authentifiziert");
  const { data: me } = await supabase
    .from("user_profiles")
    .select("role")
    .eq("id", user.id)
    .single();
  if (me?.role !== "owner") throw new Error("Nur Owner darf Rollen ändern");
  return supabase;
}

export async function setMemberRole(userId: string, role: UserRole) {
  const supabase = await requireOwner();
  roleSchema.parse(role);
  const { error } = await supabase
    .from("user_profiles")
    .update({ role })
    .eq("id", userId);
  if (error) throw new Error(error.message);
  revalidatePath("/team");
}

/** Owner: invite link for a new Krileo account with a given role. */
export async function createInvite(input: {
  name: string;
  access: "all" | "social";
}): Promise<{ ok: true; token: string } | { ok: false; error: string }> {
  try {
    const supabase = await requireOwner();
    const name = input.name.trim().slice(0, 80);
    if (!name) return { ok: false, error: "Bitte einen Namen eingeben" };
    if (!["all", "social"].includes(input.access)) return { ok: false, error: "Unbekannter Zugriff" };
    const {
      data: { user },
    } = await supabase.auth.getUser();
    const token = newToken();
    const { error } = await contentDb()
      .from("app_invites")
      .insert({ token, full_name: name, access: input.access, created_by: user?.id ?? null });
    if (error) return { ok: false, error: error.message };
    return { ok: true, token };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Hat nicht geklappt" };
  }
}

/** Owner: switch someone between full access and "Nur Social Media". */
export async function setMemberAccess(userId: string, access: "all" | "social") {
  await requireOwner();
  if (!["all", "social"].includes(access)) throw new Error("Unbekannter Zugriff");
  // access is guarded in the database: only the server (service key) may change it.
  const { error } = await serviceClient().from("user_profiles").update({ access }).eq("id", userId);
  if (error) throw new Error(error.message);
  revalidatePath("/team");
}
