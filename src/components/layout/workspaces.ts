import {
  Archive,
  CalendarDays,
  ClipboardList,
  Compass,
  LayoutDashboard,
  Lightbulb,
  Receipt,
  Scissors,
  Settings,
  Sparkles,
  Target,
  UserCog,
  Users,
  Wrench,
  type LucideIcon,
} from "lucide-react";

/**
 * The three workspaces of the app, picked with the floating tabs in the
 * top bar. Each has its own colour (blue family + violet, matching the
 * Krileo brand) and its own sidebar.
 */
export type WorkspaceKey = "agency" | "website" | "social";

export type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  exact?: boolean;
  /** shown in the phone's bottom bar (the rest goes under "Mehr") */
  mobile?: boolean;
  /** hidden for access "social" */
  agencyOnly?: boolean;
  /** other paths that belong to this item (highlighted too) */
  also?: string[];
};

export type Workspace = {
  key: WorkspaceKey;
  label: string;
  /** HSL triplet, used as hsl(var) for accents and glow */
  hsl: string;
  home: string;
  items: NavItem[];
};

export const WORKSPACES: Workspace[] = [
  {
    key: "agency",
    label: "Krileo Agency",
    hsl: "207 100% 58%",
    home: "/",
    items: [
      { href: "/", label: "Dashboard", icon: LayoutDashboard, exact: true, mobile: true },
      { href: "/growth", label: "Growth", icon: Sparkles, mobile: true },
      { href: "/akquise", label: "Akquise", icon: Target, mobile: true },
      { href: "/contacts", label: "Kontakte", icon: Users, mobile: true },
      { href: "/buchhaltung", label: "Buchhaltung", icon: Receipt },
      { href: "/tools", label: "Tools", icon: Wrench },
      { href: "/team", label: "Team", icon: UserCog },
      { href: "/settings", label: "Settings", icon: Settings },
    ],
  },
  {
    key: "website",
    label: "Websites",
    hsl: "232 90% 66%",
    home: "/orders",
    items: [{ href: "/orders", label: "Aufträge", icon: ClipboardList, mobile: true }],
  },
  {
    key: "social",
    label: "Social Media",
    hsl: "272 85% 66%",
    home: "/social",
    items: [
      { href: "/social", label: "Dashboard", icon: LayoutDashboard, exact: true, mobile: true },
      { href: "/social/ideen", label: "Ideen", icon: Lightbulb },
      { href: "/social/planung", label: "Planung & Posting", icon: CalendarDays, mobile: true, also: ["/social/posting"] },
      { href: "/social/editing", label: "Editing", icon: Scissors, mobile: true },
      { href: "/social/vault", label: "Vault", icon: Archive, mobile: true },
      { href: "/social/leitfaden", label: "Leitfaden", icon: Compass },
      { href: "/social/einstellungen", label: "Einstellungen", icon: Settings, agencyOnly: true },
    ],
  },
];

export function workspaceFor(pathname: string): Workspace {
  if (pathname.startsWith("/social") || pathname.startsWith("/content")) return WORKSPACES[2];
  if (pathname.startsWith("/orders")) return WORKSPACES[1];
  return WORKSPACES[0];
}

export function isActive(item: NavItem, pathname: string): boolean {
  if (item.exact) return pathname === item.href;
  return [item.href, ...(item.also ?? [])].some((h) => pathname === h || pathname.startsWith(`${h}/`));
}

/** The workspaces a user may use: access "social" only gets Social Media, without its settings. */
export function workspacesFor(access: string | null | undefined): Workspace[] {
  if (access !== "social") return WORKSPACES;
  const social = WORKSPACES[2];
  return [{ ...social, items: social.items.filter((i) => !i.agencyOnly) }];
}

export function workspaceForRole(pathname: string, access: string | null | undefined): Workspace {
  const list = workspacesFor(access);
  const ws = workspaceFor(pathname);
  return list.find((w) => w.key === ws.key) ?? list[0];
}
