import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { inviteByToken } from "../actions";
import { JoinKrileo } from "./join";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Krileo – Einladung", robots: { index: false, follow: false } };

/** Invite link for a Krileo account (e.g. the social media reviewer). */
export default async function JoinPage({ params }: { params: { token: string } }) {
  const invite = await inviteByToken(params.token);
  if (!invite) notFound();
  return (
    <div className="flex min-h-screen items-center justify-center px-5 py-10">
      <div className="w-full max-w-sm space-y-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <Image src="/krileo-icon.png" alt="Krileo" width={56} height={56} className="h-14 w-14" />
          <h1 className="text-2xl font-semibold">Hallo {invite.full_name}</h1>
          <p className="text-sm text-muted-foreground">
            {invite.access === "social"
              ? "Hier legst du deinen Zugang zum Social-Media-Bereich an. Danach kannst du Videos ansehen und freigeben – am besten direkt am Handy."
              : "Hier legst du deinen Krileo-Zugang an."}
          </p>
        </div>
        {invite.used_at ? (
          <Link href="/login" className="block rounded-xl bg-primary px-4 py-3 text-center font-medium text-primary-foreground">
            Zur Anmeldung
          </Link>
        ) : (
          <JoinKrileo token={params.token} />
        )}
      </div>
    </div>
  );
}
