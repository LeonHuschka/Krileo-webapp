"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter, usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Building2, ChevronRight, Clapperboard, Globe, LogOut, Menu, Settings as SettingsIcon } from "lucide-react";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { ClientSwitcher, type SocialClientOption } from "@/components/layout/client-switcher";
import { isActive, workspaceForRole, workspacesFor } from "@/components/layout/workspaces";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import type { UserProfileRow } from "@/lib/types/database";

const WS_ICONS = { agency: Building2, website: Globe, social: Clapperboard } as const;

/**
 * Phone only (the desktop keeps its top bar + sidebar): a slim header with
 * the workspace, and a bottom bar with the main pages plus "Mehr" for the
 * rest (other pages, workspace switch, client, settings, sign out).
 */
export function MobileTopBar({
  user,
  socialClients,
  socialClient,
}: {
  user: UserProfileRow;
  socialClients: SocialClientOption[];
  socialClient: string | null;
}) {
  const pathname = usePathname();
  const ws = workspaceForRole(pathname, user.access);
  const client = socialClients.find((c) => c.slug === socialClient) ?? socialClients[0];
  return (
    <header
      className="sticky top-0 z-40 flex h-14 items-center gap-2.5 border-b border-white/5 bg-background/80 px-4 backdrop-blur-xl md:hidden"
      style={{ paddingTop: "env(safe-area-inset-top)" }}
    >
      <Image src="/krileo-icon.png" alt="Krileo" width={28} height={28} className="h-7 w-7" priority />
      <div className="min-w-0 flex-1 leading-tight">
        <div className="text-[11px] font-semibold uppercase tracking-[0.16em]" style={{ color: `hsl(${ws.hsl})` }}>
          {ws.label}
        </div>
        {ws.key === "social" && client && <div className="truncate text-sm font-medium">{client.name}</div>}
      </div>
    </header>
  );
}

export function MobileBottomNav({
  user,
  socialClients,
  socialClient,
}: {
  user: UserProfileRow;
  socialClients: SocialClientOption[];
  socialClient: string | null;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const ws = workspaceForRole(pathname, user.access);
  const all = workspacesFor(user.access);
  const main = ws.items.filter((i) => i.mobile).slice(0, 4);
  const more = ws.items.filter((i) => !main.includes(i));
  const moreActive = more.some((i) => isActive(i, pathname));
  const accent = `hsl(${ws.hsl})`;

  useEffect(() => setOpen(false), [pathname]);

  async function signOut() {
    await createClient().auth.signOut();
    router.push("/login");
    router.refresh();
  }

  return (
    <>
      <nav
        className="fixed inset-x-0 bottom-0 z-50 border-t border-white/10 bg-background/85 backdrop-blur-xl md:hidden"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <div className="flex h-16">
          {main.map((item) => {
            const Icon = item.icon;
            const active = isActive(item, pathname);
            return (
              <Link
                key={item.href}
                href={item.href}
                className="flex flex-1 flex-col items-center justify-center gap-1 text-[11px] text-muted-foreground active:opacity-70"
                style={active ? { color: accent } : undefined}
              >
                <span
                  className="flex h-7 w-12 items-center justify-center rounded-full transition-colors"
                  style={active ? { background: `hsl(${ws.hsl} / 0.18)` } : undefined}
                >
                  <Icon className="h-5 w-5" />
                </span>
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
          <button
            onClick={() => setOpen(true)}
            className="flex flex-1 flex-col items-center justify-center gap-1 text-[11px] text-muted-foreground"
            style={moreActive ? { color: accent } : undefined}
          >
            <span
              className="flex h-7 w-12 items-center justify-center rounded-full"
              style={moreActive ? { background: `hsl(${ws.hsl} / 0.18)` } : undefined}
            >
              <Menu className="h-5 w-5" />
            </span>
            Mehr
          </button>
        </div>
      </nav>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="bottom" className="max-h-[85vh] overflow-y-auto rounded-t-3xl border-white/10 px-4 pb-8 pt-3">
          <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-white/20" />
          <SheetTitle className="sr-only">Menü</SheetTitle>
          <div className="space-y-5" style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
            {ws.key === "social" && socialClients.length > 1 && (
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-muted-foreground">Kunde</p>
                <ClientSwitcher clients={socialClients} current={socialClient} />
              </div>
            )}

            {more.length > 0 && (
              <div className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03]">
                {more.map((item) => {
                  const Icon = item.icon;
                  const active = isActive(item, pathname);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className="flex items-center gap-3 border-b border-white/5 px-4 py-3.5 text-[15px] last:border-0 active:bg-white/5"
                      style={active ? { color: accent } : undefined}
                    >
                      <Icon className="h-5 w-5 opacity-80" />
                      <span className="flex-1">{item.label}</span>
                      <ChevronRight className="h-4 w-4 opacity-40" />
                    </Link>
                  );
                })}
              </div>
            )}

            {all.length > 1 && (
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-muted-foreground">Bereich</p>
                <div className="grid grid-cols-3 gap-2">
                  {all.map((w) => {
                    const Icon = WS_ICONS[w.key];
                    const active = w.key === ws.key;
                    return (
                      <Link
                        key={w.key}
                        href={w.home}
                        className={cn("flex flex-col items-center gap-1.5 rounded-2xl border px-2 py-3 text-center text-xs font-medium")}
                        style={
                          active
                            ? { background: `hsl(${w.hsl} / 0.2)`, borderColor: `hsl(${w.hsl} / 0.5)`, color: "white" }
                            : { borderColor: "rgba(255,255,255,0.08)", color: `hsl(${w.hsl})` }
                        }
                      >
                        <Icon className="h-5 w-5" />
                        {w.label}
                      </Link>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex items-center gap-3 rounded-2xl border border-white/10 px-4 py-3">
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">{user.full_name || "Account"}</div>
                <div className="text-xs text-muted-foreground">{user.access === "social" ? "Social Media" : user.role}</div>
              </div>
              {user.access !== "social" && (
                <Link href="/settings" className="rounded-full p-2 text-muted-foreground active:bg-white/10" aria-label="Settings">
                  <SettingsIcon className="h-5 w-5" />
                </Link>
              )}
              <button onClick={signOut} className="rounded-full p-2 text-muted-foreground active:bg-white/10" aria-label="Abmelden">
                <LogOut className="h-5 w-5" />
              </button>
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
