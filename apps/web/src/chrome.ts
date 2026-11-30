export type ChromeKind = "public" | "rider" | "validator" | "driver" | "operator";

/** Which frame a path uses. Staff jobs are not on the rider bar. */
export function chromeFor(pathname: string): ChromeKind {
  const path = pathname.length > 1 && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
  if (path === "/card" || path.startsWith("/card/") || path === "/wallet" || path === "/commuter" || path.startsWith("/verify/rider")) return "rider";
  if (path.startsWith("/verify/driver")) return "driver";
  if (path === "/validator" || path.startsWith("/validator/")) return "validator";
  if (path === "/driver" || path.startsWith("/driver/")) return "driver";
  if (path === "/ops" || path.startsWith("/ops/")) return "operator";
  return "public";
}
