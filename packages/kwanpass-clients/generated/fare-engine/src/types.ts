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
    /**
     * Amount actually taken from the card.
     */
    charged?: bigint;
    discounted?: boolean;
    /**
     * Posted fare before the cap.
     */
    fare?: bigint;
    /**
     * The cap reduced this ride. `charged` is 0 once the cap is already full.
     */
    capped?: boolean;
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
  10 : { message: "InactiveValidator" },
  11 : { message: "BatchTooLarge" },
  12 : { message: "NotOwner" }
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

/**
 * One offline tap. `client_seq` is the validator's monotonic idempotency key.
 */
export interface TapItem {
  card: bigint;
  client_seq: bigint;
  km: number;
  mode: number;
}

/**
 * One event for the whole batch. Each charged tap also emits `Tap`.
 */
export interface TapBatchEvent {
  name: "TapBatch";
  data: {
    validator: string;
    count?: number;
    accepted?: number;
    charged?: bigint;
  };
}

/**
 * Struct: TapResult
 */
export interface TapResult {
  /**
   * True when the cap reduced this ride, including a free ride after the cap is full.
   */
  capped: boolean;
  card: bigint;
  charged: bigint;
  client_seq: bigint;
  discounted: boolean;
  /**
   * Posted fare before the cap. Zero on a duplicate.
   */
  fare: bigint;
  status: TapStatus;
}

/**
 * Per-item outcome. A non-Ok status does not revert the rest of the batch.
 */
export enum TapStatus {
  /**
   * Enum Case: Ok
   */
  Ok = 0,
  /**
   * Enum Case: Duplicate
   */
  Duplicate = 1,
  /**
   * Enum Case: Blocked
   */
  Blocked = 2,
  /**
   * Enum Case: InsufficientBalance
   */
  InsufficientBalance = 3,
  /**
   * Enum Case: CapReached
   */
  CapReached = 4,
  /**
   * Enum Case: BadMode
   */
  BadMode = 5
}

/**
 * A card was bound to a self-custody owner (passkey smart wallet C... or G...).
 */
export interface CardBoundEvent {
  name: "CardBound";
  data: {
    card: bigint;
    owner?: string;
  };
}

/**
 * Ops or admin moved the whole balance to the recovery address stored before the block.
 * The caller does not choose `to`.
 */
export interface CardRefundEvent {
  name: "CardRefund";
  data: {
    card: bigint;
    to?: string;
    by?: string;
    amount?: bigint;
  };
}

/**
 * The admin granted or removed the scoped operations role.
 */
export interface OpsRoleSetEvent {
  name: "OpsRoleSet";
  data: {
    who: string;
    enabled?: boolean;
  };
}

/**
 * Struct: ValidatorReg
 */
export interface ValidatorReg {
  active: boolean;
  operator: string;
}

/**
 * The card owner moved stored value out of the pool (refund / cash-out leg).
 */
export interface CardWithdrawEvent {
  name: "CardWithdraw";
  data: {
    card: bigint;
    to?: string;
    amount?: bigint;
  };
}

/**
 * An operations-role holder blocked or unblocked a card.
 */
export interface OpsCardBlockEvent {
  name: "OpsCardBlock";
  data: {
    card: bigint;
    by?: string;
    blocked?: boolean;
  };
}

/**
 * An operations-role holder switched a registered validator on or off.
 */
export interface OpsValidatorActiveEvent {
  name: "OpsValidatorActive";
  data: {
    validator: string;
    by?: string;
    active?: boolean;
  };
}
    export type ContractEvent = TapEvent | TopUpEvent | TapBatchEvent | CardBoundEvent | CardRefundEvent | OpsRoleSetEvent | CardWithdrawEvent | OpsCardBlockEvent | OpsValidatorActiveEvent;
    