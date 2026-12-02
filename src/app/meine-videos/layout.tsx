import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { TeamShell } from "@/components/content/team-shell";
import { currentTeamMember, isAgencyUser } from "@/lib/content/team-auth";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Meine Videos", robots: { index: false, follow: false } };

/** Area of a logged-in team member. Agency users only get in for the preview (?als=…). */
export default async function TeamLayout({ children }: { children: React.ReactNode }) {
  if (!(await currentTeamMember()) && !(await isAgencyUser())) redirect("/");
  return <TeamShell>{children}</TeamShell>;
}
