import { NextResponse } from "next/server";
import { sessionFrom } from "@/lib/content/worker-auth";
import { sessionJob } from "@/lib/content/worker-jobs";

/**
 * Runner: Claude Code talks to the Anthropic API through here
 * (ANTHROPIC_BASE_URL), with its session pass as the "API key". The real
 * key stays on the server. Only the Messages and Models endpoints.
 */
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const PASS = ["anthropic-version", "anthropic-beta", "content-type", "accept"];

async function forward(req: Request, path: string[]) {
  const editId = sessionFrom(req);
  if (!editId || !(await sessionJob(editId))) return new NextResponse(null, { status: 403 });
  const p = path.join("/");
  if (!/^v1\/(messages(\/count_tokens)?|models(\/[\w.-]+)?)$/.test(p)) return new NextResponse(null, { status: 404 });
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return NextResponse.json({ error: "ANTHROPIC_API_KEY fehlt" }, { status: 500 });
  const headers = new Headers({ "x-api-key": key });
  for (const h of PASS) {
    const v = req.headers.get(h);
    if (v) headers.set(h, v);
  }
  const search = new URL(req.url).search;
  const res = await fetch(`https://api.anthropic.com/${p}${search}`, {
    method: req.method,
    headers,
    body: req.method === "GET" ? undefined : await req.text(),
    cache: "no-store",
  });
  const out = new Headers();
  for (const h of ["content-type", "request-id", "retry-after"]) {
    const v = res.headers.get(h);
    if (v) out.set(h, v);
  }
  return new NextResponse(res.body, { status: res.status, headers: out });
}

export function POST(req: Request, { params }: { params: { path: string[] } }) {
  return forward(req, params.path);
}

export function GET(req: Request, { params }: { params: { path: string[] } }) {
  return forward(req, params.path);
}
