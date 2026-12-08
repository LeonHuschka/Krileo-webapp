import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// /einladung/<token>: a team member creates her own login from her invite link.
const PUBLIC_ROUTES = ["/login", "/signup", "/auth", "/einladung"];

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

  return supabaseResponse;
}
