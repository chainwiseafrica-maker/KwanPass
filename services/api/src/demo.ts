import { TESTNET_PASSPHRASE, parseGhs } from "@kwanpass/clients";

export interface DemoPolicy {
  maxTopUp: bigint;
  cardDaily: bigint;
  globalDaily: bigint;
  poolReserve: bigint;
}

export function demoEnabled(env: Record<string, string | undefined>): boolean {
  const flag = (env.DEMO_MODE ?? "").trim().toLowerCase();
  return flag === "1" || flag === "true" || flag === "yes";
}

/** Public-demo caps. Null when demo mode is off, so local pitches keep the 10,000 KGHS ceiling. */
export function demoPolicyFromEnv(env: Record<string, string | undefined>): DemoPolicy | null {
  if (!demoEnabled(env)) return null;
  return {
    maxTopUp: parseGhs(env.DEMO_MAX_TOPUP_GHS || "100"),
    cardDaily: parseGhs(env.DEMO_CARD_DAILY_GHS || "200"),
    globalDaily: parseGhs(env.DEMO_GLOBAL_DAILY_GHS || "400"),
    poolReserve: parseGhs(env.DEMO_POOL_RESERVE_GHS || "0"),
  };
}

export function assertDemoNetwork(passphrase: string, rpcUrl: string): void {
  if (passphrase !== TESTNET_PASSPHRASE || !rpcUrl.includes("testnet")) {
    throw new Error("Demo mode only runs on Stellar Testnet.");
  }
}

export function utcDayStart(nowMs: number): number {
  return nowMs - (nowMs % 86_400_000);
}
