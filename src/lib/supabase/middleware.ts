import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// /einladung/<token>: a team member creates her own login from her invite link.
const PUBLIC_ROUTES = ["/login", "/signup", "/auth", "/einladung", "/beitreten"];

// Access "social" (e.g. the quality reviewer) only gets the Social Media
// workspace, without its settings. /meine-videos has its own check.
const SOCIAL_ALLOWED = ["/social", "/api/content", "/meine-videos"];
const SOCIAL_BLOCKED = ["/social/einstellungen"];

// Machine-to-machine endpoints that authenticate themselves (webhook
// shared-secret, cron Bearer/UA). They must NOT be redirected to /login
// since the caller (Smartlead, Vercel Cron, Telegram) has no Supabase session.
const MACHINE_ROUTES = [
  "/api/smartlead/webhook",
  "/api/cron",
  "/api/telegram",
  // Content pipeline: link pages for the team (/d/<token>) and the video
  // editor (/va/<token>) check their own token, no Krileo login.
  "/d/",
  "/va/",
  "/final/",
  // Video preview images: checks login or link token itself.
  "/api/content/thumb",
  "/api/content/file",
  // Auto-edit runner (GitHub Actions): GitHub OIDC token, then a session pass.
  "/api/worker",
];

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

  if (MACHINE_ROUTES.some((r) => request.nextUrl.pathname.startsWith(r))) {
    return supabaseResponse;
  }

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const pathname = request.nextUrl.pathname;
  const isPublicRoute = PUBLIC_ROUTES.some((r) => pathname.startsWith(r));

  if (!user && !isPublicRoute) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  if (user && isPublicRoute) {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    return NextResponse.redirect(url);
  }

  const socialOk =
    SOCIAL_ALLOWED.some((r) => pathname === r || pathname.startsWith(`${r}/`)) &&
    !SOCIAL_BLOCKED.some((r) => pathname.startsWith(r));
  if (user && !socialOk && !pathname.startsWith("/api/")) {
    const { data: profile } = await supabase.from("user_profiles").select("access").eq("id", user.id).maybeSingle();
    if (profile?.access === "social") {
      const url = request.nextUrl.clone();
      url.pathname = "/social";
      url.search = "";
      return NextResponse.redirect(url);
    }
  }

  return supabaseResponse;
}
