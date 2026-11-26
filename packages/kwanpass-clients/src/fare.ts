/** Defaults from docs/DECISIONS.md. Integer stroops only. */
export const ECONOMICS = {
  dailyCap: 200_000_000n,
  busFare: 50_000_000n,
  trainFare: 80_000_000n,
  discountBps: 5_000,
  windowSecs: 3_600,
  taxi: {
    base: 100_000_000n,
    perKm: 30_000_000n,
    perMinWait: 5_000_000n,
  },
} as const;

export const MODE_BUS = 1;
export const MODE_TRAIN = 2;

export interface TaxiTariffRates {
  base: bigint;
  perKm: bigint;
  perMinWait: bigint;
}

export interface FareSplit {
  operatorBps: number;
  driverBps: number;
  unionBps: number;
  platformBps: number;
}

/** Taxi pays the operator leg to the driver address, including rounding dust. */
export const TAXI_SPLIT: FareSplit = {
  operatorBps: 0,
  driverBps: 9_750,
  unionBps: 100,
  platformBps: 150,
};

/** Stored bus and train weights. The unpaid 750 bps are added to the operator. */
export const BUS_SPLIT: FareSplit = {
  operatorBps: 9_000,
  driverBps: 0,
  unionBps: 100,
  platformBps: 150,
};

/**
 * Same integer formula as TaxiTariff::quote and pay_trip.
 * Division truncates toward zero.
 */
export function quoteTaxiFare(tariff: TaxiTariffRates, metres: number, waitSecs: number): bigint {
  if (!Number.isInteger(metres) || metres < 0) {
    throw new Error("Metres must be a whole number.");
  }
  if (!Number.isInteger(waitSecs) || waitSecs < 0) {
    throw new Error("Waiting time must be a whole number of seconds.");
  }
  const distance = (tariff.perKm * BigInt(metres)) / 1_000n;
  const waiting = (tariff.perMinWait * BigInt(waitSecs)) / 60n;
  return tariff.base + distance + waiting;
}

/** Train fare after the bus-window discount. `discountBps` is taken off the full fare. */
export function quoteTrainFare(fullFare: bigint, discountBps: number, withinWindow: boolean): bigint {
  if (!withinWindow) return fullFare;
  const keep = 10_000n - BigInt(discountBps);
  return (fullFare * keep) / 10_000n;
}

export interface SplitAmounts {
  operator: bigint;
  driver: bigint;
  union: bigint;
  platform: bigint;
}

/** Floor-divide each leg, then add the leftover stroops to the operator leg. */
export function splitFare(amount: bigint, split: FareSplit): SplitAmounts {
  const scale = 10_000n;
  let operator = (amount * BigInt(split.operatorBps)) / scale;
  const driver = (amount * BigInt(split.driverBps)) / scale;
  const union = (amount * BigInt(split.unionBps)) / scale;
  const platform = (amount * BigInt(split.platformBps)) / scale;
  operator += amount - (operator + driver + union + platform);
  return { operator, driver, union, platform };
}

/** Stroops credited to the driver on an instant taxi payout. */
export function taxiDriverCredit(amount: bigint): bigint {
  const parts = splitFare(amount, TAXI_SPLIT);
  return parts.operator + parts.driver;
}
