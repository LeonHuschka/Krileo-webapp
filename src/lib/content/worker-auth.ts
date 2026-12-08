import "server-only";

import { createHmac, createPublicKey, createVerify, timingSafeEqual, type JsonWebKey } from "node:crypto";

/**
 * Who may act as the auto-edit runner.
 *
 * 1. The runner (GitHub Actions, .github/workflows/auto-edit.yml on main of
 *    Leon's repo) shows a GitHub OIDC token to claim a job. Forks and pull
 *    requests get tokens with other claims (or none), so they are refused.
 * 2. With the job it gets a short session pass bound to that one cut
 *    version. Every later call (raw takes, upload, finish, Claude) shows it.
 *
 * No key ever leaves the server: Drive, the database and the Anthropic API
 * are only called from here.
 */
const ISSUER = "https://token.actions.githubusercontent.com";
export const WORKER_AUDIENCE = "krileo-auto-edit";
const REPO = "LeonHuschka/Krileo-webapp";
const WORKFLOW = `${REPO}/.github/workflows/auto-edit.yml@refs/heads/main`;

type Jwk = JsonWebKey & { kid?: string };
let keys: { at: number; list: Jwk[] } | null = null;

async function jwks(force = false): Promise<Jwk[]> {
  if (!force && keys && Date.now() - keys.at < 3_600_000) return keys.list;
  const res = await fetch(`${ISSUER}/.well-known/jwks`, { cache: "no-store" });
  if (!res.ok) throw new Error(`GitHub JWKS ${res.status}`);
  keys = { at: Date.now(), list: ((await res.json()) as { keys: Jwk[] }).keys };
  return keys.list;
}

const b64json = (s: string) => JSON.parse(Buffer.from(s, "base64url").toString("utf8"));

export async function verifyGithubToken(token: string): Promise<boolean> {
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const [h, p, sig] = parts;
  let header: { alg?: string; kid?: string };
  let claims: Record<string, unknown>;
  try {
    header = b64json(h);
    claims = b64json(p);
  } catch {
    return false;
  }
  if (header.alg !== "RS256" || !header.kid) return false;
  const jwk = (await jwks()).find((k) => k.kid === header.kid) ?? (await jwks(true)).find((k) => k.kid === header.kid);
  if (!jwk) return false;
  const ok = createVerify("RSA-SHA256")
    .update(`${h}.${p}`)
    .verify(createPublicKey({ key: jwk, format: "jwk" }), Buffer.from(sig, "base64url"));
  if (!ok) return false;
  const now = Math.floor(Date.now() / 1000);
  const aud = claims.aud;
  return (
    claims.iss === ISSUER &&
    (aud === WORKER_AUDIENCE || (Array.isArray(aud) && aud.includes(WORKER_AUDIENCE))) &&
    typeof claims.exp === "number" &&
    claims.exp > now &&
    claims.repository === REPO &&
    claims.ref === "refs/heads/main" &&
    claims.workflow_ref === WORKFLOW &&
    (claims.event_name === "schedule" || claims.event_name === "workflow_dispatch")
  );
}

export async function githubTokenOk(req: Request): Promise<boolean> {
  const auth = req.headers.get("authorization") ?? "";
  return auth.startsWith("Bearer ") && (await verifyGithubToken(auth.slice(7)).catch(() => false));
}

// ── session pass for one cut version ──

const SESSION_HOURS = 3;

function mac(data: string): string {
  const secret = process.env.CRON_SECRET;
  if (!secret) throw new Error("CRON_SECRET fehlt");
  return createHmac("sha256", `auto-edit-session:${secret}`).update(data).digest("base64url");
}

export function issueSession(editId: string): string {
  const data = `${editId}.${Math.floor(Date.now() / 1000) + SESSION_HOURS * 3600}`;
  return `kae.${data}.${mac(data)}`;
}

/** The cut version a session pass belongs to, or null. */
export function sessionEdit(pass: string | null | undefined): string | null {
  const m = pass?.match(/^kae\.([0-9a-f-]{36})\.(\d+)\.([A-Za-z0-9_-]+)$/);
  if (!m) return null;
  const [, editId, exp, sig] = m;
  if (Number(exp) < Date.now() / 1000) return null;
  const want = Buffer.from(mac(`${editId}.${exp}`));
  const got = Buffer.from(sig);
  return want.length === got.length && timingSafeEqual(want, got) ? editId : null;
}

/** Session pass from the x-api-key header (Claude Code) or x-worker-session. */
export function sessionFrom(req: Request): string | null {
  return sessionEdit(req.headers.get("x-worker-session") ?? req.headers.get("x-api-key"));
}
