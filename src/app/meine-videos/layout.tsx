import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { TeamShell } from "@/components/content/team-shell";
import { currentTeamMember } from "@/lib/content/team-auth";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Meine Videos", robots: { index: false, follow: false } };

/** Area of a logged-in team member. Agency users are sent back to the app. */
export default async function TeamLayout({ children }: { children: React.ReactNode }) {
  const tm = await currentTeamMember();
  if (!tm) redirect("/");
  return <TeamShell>{children}</TeamShell>;
}
