import { createHmac, timingSafeEqual } from "node:crypto";

const b64u = (b: Buffer | string) => Buffer.from(b).toString("base64url");

export function signJwt(secret: string, claims: Record<string, unknown>, ttlSeconds = 30): string {
  const now = Math.floor(Date.now() / 1000);
  const header = b64u(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = b64u(JSON.stringify({ iat: now, exp: now + ttlSeconds, ...claims }));
  const sig = createHmac("sha256", secret).update(`${header}.${body}`).digest("base64url");
  return `${header}.${body}.${sig}`;
}

/** Verifies an HS256 JWT (signature + exp). Returns its claims or throws. */
export function verifyJwt(secret: string, token: string): Record<string, unknown> {
  const parts = token.split(".");
  if (parts.length !== 3) throw new Error("malformed token");
  const header = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8")) as { alg?: string };
  if (header.alg !== "HS256") throw new Error("unexpected alg");
  const want = createHmac("sha256", secret).update(`${parts[0]}.${parts[1]}`).digest();
  const got = Buffer.from(parts[2], "base64url");
  if (want.length !== got.length || !timingSafeEqual(want, got)) throw new Error("bad signature");
  const claims = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")) as Record<string, unknown>;
  const exp = Number(claims.exp);
  if (!Number.isFinite(exp) || exp * 1000 < Date.now()) throw new Error("token expired");
  return claims;
}

export function hasAudience(claims: Record<string, unknown>, aud: string): boolean {
  const v = claims.aud;
  return v === aud || (Array.isArray(v) && v.includes(aud));
}
