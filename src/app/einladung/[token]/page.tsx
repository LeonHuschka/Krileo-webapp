import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { TeamHeader, TeamShell } from "@/components/content/team-shell";
import { memberByToken } from "@/lib/content/db";
import { JoinForm } from "./join-form";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Einladung", robots: { index: false, follow: false } };

/** Personal invite link of a team member: create her own login once. */
export default async function InvitePage({ params }: { params: { token: string } }) {
  const access = await memberByToken(params.token);
  if (!access) notFound();
  const { member, client } = access;

  return (
    <TeamShell>
      <TeamHeader kicker={client.name} title={`Hallo ${member.name} 🌿`}>
        <p className="mt-3 text-lg opacity-90">
          Hier legst du einmal deinen Zugang an. Danach siehst du immer, welche Videos du drehen sollst, und lädst sie direkt hoch.
        </p>
      </TeamHeader>
      <main className="mx-auto max-w-xl space-y-6 px-4 py-8 text-lg">
        {member.user_id ? (
          <div className="space-y-4 rounded-3xl bg-white p-6 shadow-sm">
            <p>Für dich gibt es schon einen Zugang{member.email ? ` (${member.email})` : ""}.</p>
            <Link
              href="/login"
              className="block w-full rounded-2xl bg-[#2F4A3F] px-6 py-4 text-center text-xl font-medium text-[#F7E5C5]"
            >
              Zur Anmeldung
            </Link>
          </div>
        ) : (
          <div className="rounded-3xl bg-white p-6 shadow-sm">
            <JoinForm token={params.token} />
          </div>
        )}
        <p className="text-center text-sm opacity-60">
          Tipp: Danach die Seite auf dem Handy zum Home-Bildschirm hinzufügen.
        </p>
      </main>
    </TeamShell>
  );
}
