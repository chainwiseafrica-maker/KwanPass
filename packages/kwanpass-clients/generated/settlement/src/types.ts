import {Address} from '@stellar/stellar-sdk';

    /**
 * Error Enum: Error
 */
export const Error = {
  1 : { message: "Unauthorized" },
  2 : { message: "InvalidAmount" },
  3 : { message: "SplitMismatch" },
  4 : { message: "Overflow" },
  5 : { message: "NothingToWithdraw" },
  6 : { message: "Replay" },
  7 : { message: "NotConfigured" },
  8 : { message: "Insolvent" },
  9 : { message: "DriverShareNotAllowed" }
}

/**
 * Struct: Split
 */
export interface Split {
  driver_bps: number;
  operator_bps: number;
  platform_bps: number;
  union_bps: number;
}

/**
 * Event: Settle
 */
export interface SettleEvent {
  name: "Settle";
  data: {
    operator: string;
    instant: boolean;
    driver?: string;
    amount?: bigint;
    operator_amount?: bigint;
    driver_amount?: bigint;
    union_amount?: bigint;
    platform_amount?: bigint;
  };
}

/**
 * Event: Withdraw
 */
export interface WithdrawEvent {
  name: "Withdraw";
  data: {
    recipient: string;
    amount?: bigint;
  };
}
    export type ContractEvent = SettleEvent | WithdrawEvent;
    