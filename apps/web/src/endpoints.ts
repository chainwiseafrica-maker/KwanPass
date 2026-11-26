/** Join a host base with an absolute path. An empty base keeps the dev-server relative path. */
export function joinBase(base: string | undefined, path: string): string {
  const trimmed = (base ?? "").trim().replace(/\/$/, "");
  return `${trimmed}${path}`;
}

export function apiPath(path: string): string {
  return joinBase(import.meta.env.VITE_API_URL, path);
}

export function signerPath(path: string): string {
  return joinBase(import.meta.env.VITE_SIGNER_URL, path);
}
