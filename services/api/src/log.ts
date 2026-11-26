export type LogLevel = "info" | "warn" | "error";

export type Logger = (level: LogLevel, msg: string, fields?: Record<string, unknown>) => void;

const secretKey = /secret|seed|signature|authorization|token|password|cvv|pan/i;
const stellarSeed = /S[A-Z2-7]{55}/g;

export function scrubValue(value: unknown): unknown {
  if (typeof value === "string") return value.replace(stellarSeed, "[redacted]");
  if (Array.isArray(value)) return value.map(scrubValue);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) {
      if (secretKey.test(key)) continue;
      out[key] = scrubValue(item);
    }
    return out;
  }
  return value;
}

export const stdoutLog: Logger = (level, msg, fields = {}) => {
  const safe: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(fields)) {
    if (secretKey.test(key)) continue;
    safe[key] = scrubValue(value);
  }
  console.log(JSON.stringify({ ts: new Date().toISOString(), level, msg, ...safe }));
};
