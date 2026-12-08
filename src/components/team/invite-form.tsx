"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Copy, Link2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createInvite } from "@/app/(app)/team/actions";

/** Owner: make an invite link (e.g. "Nur Social Media" for the reviewer). */
export function InviteForm() {
  const [name, setName] = useState("");
  const [access, setAccess] = useState<"social" | "all">("social");
  const [link, setLink] = useState("");
  const [pending, start] = useTransition();

  return (
    <div className="space-y-3 rounded-xl border p-4">
      <div>
        <h2 className="font-medium">Zugang einladen</h2>
        <p className="text-xs text-muted-foreground">
          „Nur Social Media“ sieht ausschließlich den Social-Media-Bereich (ohne Einstellungen) – ideal für die Freigabe am Handy.
        </p>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" className="sm:max-w-xs" />
        <select
          value={access}
          onChange={(e) => setAccess(e.target.value as typeof access)}
          className="h-10 rounded-md border bg-background px-3 text-sm"
        >
          <option value="social">Nur Social Media</option>
          <option value="all">Alles (Member)</option>
        </select>
        <Button
          disabled={pending || !name.trim()}
          onClick={() =>
            start(async () => {
              const r = await createInvite({ name, access });
              if (!r.ok) return void toast.error(r.error);
              setLink(`${window.location.origin}/beitreten/${r.token}`);
              setName("");
            })
          }
        >
          <Link2 className="mr-1.5 h-4 w-4" /> Link erstellen
        </Button>
      </div>
      {link && (
        <div className="flex items-center gap-2 rounded-lg bg-muted/50 p-2 text-sm">
          <span className="min-w-0 flex-1 truncate">{link}</span>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              navigator.clipboard.writeText(link);
              toast.success("Link kopiert – einfach per WhatsApp schicken");
            }}
          >
            <Copy className="mr-1 h-3.5 w-3.5" /> Kopieren
          </Button>
        </div>
      )}
    </div>
  );
}
