import { existsSync, readFileSync } from "node:fs";

export function parseEnvText(text: string): Record<string, string> {
  const values: Record<string, string> = {};
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq < 0) continue;
    let value = trimmed.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    values[trimmed.slice(0, eq).trim().replace(/^export\s+/, "")] = value;
  }
  return values;
}

/** Merge env files (comma-separated paths in ENV_FILES) under process.env. Never logs values. */
export function loadEnv(extraFiles: string[] = []): Record<string, string | undefined> {
  const files = [...(process.env.ENV_FILES ?? "").split(",").filter(Boolean), ...extraFiles];
  let merged: Record<string, string> = {};
  for (const file of files) {
    if (existsSync(file)) merged = { ...merged, ...parseEnvText(readFileSync(file, "utf8")) };
  }
  return { ...merged, ...process.env };
}

export function required(env: Record<string, string | undefined>, key: string): string {
  const value = env[key];
  if (!value) throw new Error(`Missing ${key}.`);
  return value;
}
