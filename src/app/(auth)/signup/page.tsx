import Link from "next/link";

export const dynamic = "force-dynamic";

/**
 * Open registration is closed: every logged-in account used to see the
 * whole app. Krileo accounts are created by an owner; team members of a
 * client sign up through their personal invite link (/einladung/<token>).
 */
export default function SignupPage() {
  return (
    <div className="mx-auto w-full max-w-sm space-y-4 text-center">
      <h1 className="text-2xl font-semibold">Registrierung nur auf Einladung</h1>
      <p className="text-sm text-muted-foreground">
        Neue Zugänge gibt es nur über einen persönlichen Einladungslink. Frag bei Krileo nach, falls du einen brauchst.
      </p>
      <Link href="/login" className="inline-block text-sm text-primary underline">
        Zur Anmeldung
      </Link>
    </div>
  );
}
