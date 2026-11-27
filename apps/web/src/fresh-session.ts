import { parseCardId, readBalance, readCfg, readSpentToday, type KwanpassClients } from "@kwanpass/clients";
import { readDemoCard, writeDemoCard } from "./demo-card";
import {
  ALL_CARDS_EXHAUSTED,
  FRESH_CARD_NOTICE,
  chooseFreshCard,
  hasPitchRoom,
  hasRideBalance,
  switchedCardNotice,
  type FreshChoice,
} from "./fresh-card";

let pending: Promise<FreshChoice> | null = null;

function publish(text: string): void {
  window.dispatchEvent(new CustomEvent(FRESH_CARD_NOTICE, { detail: text }));
}

/**
 * One probe per page load. Switches the stored card when it cannot take a
 * bus fare plus a discounted train fare, and says so. When every demo card
 * is spent, the notice tells the rider the cap resets at midnight UTC.
 */
export function ensureFreshCard(clients: KwanpassClients): Promise<FreshChoice> {
  if (!pending) {
    pending = run(clients).catch((error: unknown) => {
      pending = null;
      throw error;
    });
  }
  return pending;
}

async function run(clients: KwanpassClients): Promise<FreshChoice> {
  const cfg = await readCfg(clients);
  let current = DEMO_FALLBACK;
  try {
    current = Number(parseCardId(readDemoCard()));
  } catch {
    current = DEMO_FALLBACK;
  }
  const result = await chooseFreshCard(current, async (id) => {
    const card = BigInt(id);
    const [spent, balance] = await Promise.all([readSpentToday(clients, card), readBalance(clients, card)]);
    return hasPitchRoom(spent, cfg.daily_cap, cfg.bus_fare, cfg.train_fare, cfg.discount_bps)
      && hasRideBalance(balance, cfg.bus_fare, cfg.train_fare, cfg.discount_bps);
  });
  if (result.switched) {
    writeDemoCard(String(result.card));
    publish(switchedCardNotice(result.from, result.card));
  } else if (result.exhausted) {
    publish(ALL_CARDS_EXHAUSTED);
  }
  return result;
}

const DEMO_FALLBACK = 1001;
