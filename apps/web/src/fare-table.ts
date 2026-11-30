import { ECONOMICS, quoteTrainFare, readCfg, readTariff, type KwanpassClients } from "@kwanpass/clients";

export interface FareTable {
  source: "network" | "published";
  bus: bigint;
  train: bigint;
  trainAfterBus: bigint;
  cap: bigint;
  taxiBase: bigint;
  perKm: bigint;
  perMin: bigint;
}

/** Published fares from the product rules, used when the contracts do not answer. */
export function publishedFares(): FareTable {
  return {
    source: "published",
    bus: ECONOMICS.busFare,
    train: ECONOMICS.trainFare,
    trainAfterBus: quoteTrainFare(ECONOMICS.trainFare, ECONOMICS.discountBps, true),
    cap: ECONOMICS.dailyCap,
    taxiBase: ECONOMICS.taxi.base,
    perKm: ECONOMICS.taxi.perKm,
    perMin: ECONOMICS.taxi.perMinWait,
  };
}

export async function loadFareTable(clients: KwanpassClients): Promise<FareTable> {
  const tariff = clients.config.tariff;
  const [cfg, rates] = await Promise.all([
    readCfg(clients),
    readTariff(clients, tariff.version, tariff.mode),
  ]);
  return {
    source: "network",
    bus: cfg.bus_fare,
    train: cfg.train_fare,
    trainAfterBus: quoteTrainFare(cfg.train_fare, cfg.discount_bps, true),
    cap: cfg.daily_cap,
    taxiBase: rates.base,
    perKm: rates.perKm,
    perMin: rates.perMinWait,
  };
}
