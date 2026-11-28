/** Kept apart from passkey.ts so pages can check support without loading the kit module. */
export function passkeySupported(): boolean {
  return typeof window !== "undefined" && "PublicKeyCredential" in window;
}
