import { createHash, timingSafeEqual } from "node:crypto";
import { formatGhs, parseGhs } from "@kwanpass/clients";

const ADMIN_ROUTES = new Set([
  "/api/demo/set-cfg",
  "/api/demo/set-tariff",
  "/api/demo/set-split",
  "/api/demo/register-validator",
  "/api/demo/block",
  "/api/demo/withdraw",
  "/api/demo/withdraw-operator",
  "/api/cashout",
]);

export function isAdminRoute(pathname: string): boolean {
  return ADMIN_ROUTES.has(pathname);
}

/** Equal-length SHA-256 digests, so a short header does not skip the compare. */
export function tokensMatch(provided: string, expected: string): boolean {
  const left = createHash("sha256").update(provided).digest();
  const right = createHash("sha256").update(expected).digest();
  return timingSafeEqual(left, right);
}

/** `ok` when the header matches. `disabled` when the server has no token. `denied` otherwise. */
export function adminAccess(header: string | undefined, env: NodeJS.ProcessEnv = process.env): "ok" | "disabled" | "denied" {
  const expected = (env.ADMIN_TOKEN ?? "").trim();
  if (!expected) return "disabled";
  const provided = (header ?? "").trim();
  if (!provided || !tokensMatch(provided, expected)) return "denied";
  return "ok";
}

export function demoCardBounds(env: NodeJS.ProcessEnv = process.env): { start: bigint; end: bigint } {
  const start = BigInt((env.DEMO_CARD_START || "1001").trim());
  const end = BigInt((env.DEMO_CARD_END || "1040").trim());
  return start <= end ? { start, end } : { start: end, end: start };
}

export function demoCardAllowed(card: bigint, env: NodeJS.ProcessEnv = process.env): boolean {
  const { start, end } = demoCardBounds(env);
  return card >= start && card <= end;
}

export function demoEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  const flag = (env.DEMO_MODE ?? "").trim().toLowerCase();
  return flag === "1" || flag === "true" || flag === "yes";
}

/** Per-request top-up ceiling while demo mode is on. Null when demo mode is off. */
export function demoMaxTopUp(env: NodeJS.ProcessEnv = process.env): bigint | null {
  if (!demoEnabled(env)) return null;
  return parseGhs(env.DEMO_MAX_TOPUP_GHS || "100");
}

/** Error text when the body exceeds the demo cap. Null when the amount is allowed or not yet valid JSON. */
export function topUpOverCap(rawBody: string, field: string, env: NodeJS.ProcessEnv = process.env): string | null {
  const cap = demoMaxTopUp(env);
  if (cap === null) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null) return null;
  const value = (parsed as Record<string, unknown>)[field];
  if (typeof value !== "string" && typeof value !== "number") return null;
  try {
    const amount = parseGhs(String(value));
    if (amount > cap) return `Demo top-up is capped at ${formatGhs(cap)} KGHS.`;
  } catch {
    return null;
  }
  return null;
}

export function createLimiter(limit: number, now: () => number = Date.now): (key: string) => boolean {
  const hits = new Map<string, number[]>();
  return (key: string) => {
    if (limit <= 0) return true;
    const stamp = now();
    const recent = (hits.get(key) ?? []).filter((item) => stamp - item < 60_000);
    if (recent.length >= limit) {
      hits.set(key, recent);
      return false;
    }
    recent.push(stamp);
    hits.set(key, recent);
    if (hits.size > 512) {
      for (const [name, stamps] of hits) {
        if (stamps.every((item) => stamp - item >= 60_000)) hits.delete(name);
      }
    }
    return true;
  };
}

/**
 * The right-most entry is the address the edge proxy appended. Everything to
 * its left came from the client and can be spoofed, so it must not key a limit.
 */
export function clientAddress(forwarded: string | undefined, socket: string | undefined): string {
  if (forwarded) {
    const hops = forwarded
      .split(",")
      .map((hop) => hop.trim())
      .filter((hop) => hop.length > 0);
    const last = hops[hops.length - 1];
    if (last) return last;
  }
  return socket || "local";
}

/** `https://host` stays. A bare hostname becomes `https://host`. */
export function normalizeOrigin(value: string): string {
  const trimmed = value.trim().replace(/\/$/, "");
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export function originAllowed(origin: string | undefined, allowed: readonly string[]): string | null {
  if (!origin) return null;
  const normalized = normalizeOrigin(origin);
  const ok = allowed.some((item) => normalizeOrigin(item) === normalized);
  return ok ? normalized : null;
}
