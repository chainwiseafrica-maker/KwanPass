import {Address} from '@stellar/stellar-sdk';

    /**
 * Event: Tap
 */
export interface TapEvent {
  name: "Tap";
  data: {
    card: bigint;
    mode: number;
    km?: number;
    charged?: bigint;
    discounted?: boolean;
  };
}

/**
 * Error Enum: Error
 */
export const Error = {
  1 : { message: "Unauthorized" },
  2 : { message: "InvalidAmount" },
  3 : { message: "CardBlocked" },
  4 : { message: "CapReached" },
  5 : { message: "InsufficientBalance" },
  6 : { message: "UnknownMode" },
  7 : { message: "InvalidCfg" },
  8 : { message: "Overflow" },
  9 : { message: "NotRegistered" },
  10 : { message: "InactiveValidator" }
}

/**
 * Event: TopUp
 */
export interface TopUpEvent {
  name: "TopUp";
  data: {
    card: bigint;
    payer?: string;
    amount?: bigint;
  };
}

/**
 * Struct: FareCfg
 */
export interface FareCfg {
  bus_fare: bigint;
  daily_cap: bigint;
  discount_bps: number;
  train_fare: bigint;
  window_secs: bigint;
}
    export type ContractEvent = TapEvent | TopUpEvent;
    