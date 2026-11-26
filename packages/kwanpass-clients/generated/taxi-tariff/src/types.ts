import {Address} from '@stellar/stellar-sdk';

    /**
 * Error Enum: Error
 */
export const Error = {
  1 : { message: "Unauthorized" },
  2 : { message: "UnknownTariff" },
  3 : { message: "Replay" },
  4 : { message: "InvalidAmount" },
  5 : { message: "InvalidTariff" },
  6 : { message: "Overflow" },
  7 : { message: "NotConfigured" }
}

/**
 * Struct: Tariff
 */
export interface Tariff {
  base: bigint;
  per_km: bigint;
  per_min_wait: bigint;
}

/**
 * Event: PayTrip
 */
export interface PayTripEvent {
  name: "PayTrip";
  data: {
    card: bigint;
    driver: string;
    amount?: bigint;
    metres?: number;
    wait_secs?: number;
    trip_hash?: Uint8Array;
  };
}
    export type ContractEvent = PayTripEvent;
    