import {FareCfg, TapResult, TapItem, ValidatorReg, ContractEvent} from './types.js';
import {Spec, AssembledTransaction, Client as ContractClient, ClientOptions as ContractClientOptions, MethodOptions, ExternalExecutableRef} from '@stellar/stellar-sdk/contract';
import {Address, xdr} from '@stellar/stellar-sdk';

export interface Client {
  cfg(options?: MethodOptions): Promise<AssembledTransaction<FareCfg>>;
  tap(args: { validator: string | Address; card: bigint; mode: number; km: number }, options?: MethodOptions): Promise<AssembledTransaction<bigint>>;
  is_ops(args: { who: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<boolean>>;
  top_up(args: { admin_or_relayer: string | Address; card: bigint; amount: bigint }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  balance(args: { card: bigint }, options?: MethodOptions): Promise<AssembledTransaction<bigint>>;
  set_cfg(args: { admin: string | Address; cfg: FareCfg }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  /**
   * Grant or remove the scoped operations role (for example a passkey
   * smart account used by the fraud desk). Admin only.
   */
  set_ops(args: { admin: string | Address; who: string | Address; enabled: boolean }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  /**
   * One online tap with the validator's idempotency key. A lost HTTP
   * response followed by a retry returns `Duplicate` and charges nothing.
   * A failed tap reverts, so its `client_seq` is not burned.
   */
  tap_seq(args: { validator: string | Address; card: bigint; mode: number; km: number; client_seq: bigint }, options?: MethodOptions): Promise<AssembledTransaction<TapResult>>;
  upgrade(args: { admin: string | Address; new_wasm_hash: Uint8Array }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  last_bus(args: { card: bigint }, options?: MethodOptions): Promise<AssembledTransaction<bigint>>;
  owner_of(args: { card: bigint }, options?: MethodOptions): Promise<AssembledTransaction<string | null>>;
  /**
   * Bind a card to its holder's own wallet (Smart Account Kit passkey
   * wallet or any G... account). Admin only, so a stolen card number cannot
   * be claimed; rebinding is the recovery path for a lost phone.
   */
  bind_card(args: { admin: string | Address; card: bigint; owner: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  max_batch(options?: MethodOptions): Promise<AssembledTransaction<number>>;
  /**
   * Settle many offline taps. One bad row returns a status and does not
   * revert the others. Already-seen `client_seq` values are not charged again.
   * The operator accrual is the sum of the charged rows, written once.
   */
  tap_batch(args: { validator: string | Address; taps: Array<TapItem> }, options?: MethodOptions): Promise<AssembledTransaction<Array<TapResult>>>;
  validator(args: { validator: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<ValidatorReg>>;
  /**
   * Idempotent top-up. `payment_ref` is sha256 of the PSP / anchor / agent
   * receipt id. A second call with the same ref moves nothing and returns
   * false, so a replayed webhook can never credit twice, even if the API's
   * own database is wiped.
   */
  top_up_ref(args: { payer: string | Address; card: bigint; amount: bigint; payment_ref: Uint8Array }, options?: MethodOptions): Promise<AssembledTransaction<boolean>>;
  spent_today(args: { card: bigint }, options?: MethodOptions): Promise<AssembledTransaction<bigint>>;
  card_blocked(args: { card: bigint }, options?: MethodOptions): Promise<AssembledTransaction<boolean>>;
  debit_for_taxi(args: { caller_contract: string | Address; card: bigint; amount: bigint }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  /**
   * The holder moves stored value back to a wallet (refund, or the first
   * leg of a SEP-24 cash-out). Works on a blocked card on purpose: a lost
   * card's balance must be recoverable.
   */
  owner_withdraw(args: { owner: string | Address; card: bigint; to: string | Address; amount: bigint }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  /**
   * Link the only contract allowed to call `debit_for_taxi`.
   */
  set_taxi_tariff(args: { admin: string | Address; taxi_tariff: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  /**
   * The holder can freeze a lost card from their phone. Only the admin
   * unblocks (`set_card_blocked`), so a thief with the phone cannot undo an
   * operator fraud block.
   */
  owner_block_card(args: { owner: string | Address; card: bigint }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  set_card_blocked(args: { admin: string | Address; card: bigint; blocked: boolean }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  register_validator(args: { admin: string | Address; validator: string | Address; operator: string | Address; active: boolean }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  /**
   * Fraud desk: block a reported card, or unblock it after the holder is
   * verified (an owner freeze can only be lifted here or by the admin).
   */
  ops_set_card_blocked(args: { ops: string | Address; card: bigint; blocked: boolean }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  /**
   * Switch an already registered validator on or off (a stolen phone).
   * The operator it pays stays as the admin registered it.
   */
  ops_set_validator_active(args: { ops: string | Address; validator: string | Address; active: boolean }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
}

export class Client extends ContractClient {
  constructor(public readonly options: ContractClientOptions) {
    super(
      new Spec(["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", "AAAAAAAAAAAAAAAHYmFsYW5jZQAAAAABAAAAAAAAAARjYXJkAAAABgAAAAEAAAAL", "AAAAAAAAAAAAAAAHc2V0X2NmZwAAAAACAAAAAAAAAAVhZG1pbgAAAAAAABMAAAAAAAAAA2NmZwAAAAfQAAAAB0ZhcmVDZmcAAAAAAA==", "AAAAAAAAAHRHcmFudCBvciByZW1vdmUgdGhlIHNjb3BlZCBvcGVyYXRpb25zIHJvbGUgKGZvciBleGFtcGxlIGEgcGFzc2tleQpzbWFydCBhY2NvdW50IHVzZWQgYnkgdGhlIGZyYXVkIGRlc2spLiBBZG1pbiBvbmx5LgAAAAdzZXRfb3BzAAAAAAMAAAAAAAAABWFkbWluAAAAAAAAEwAAAAAAAAADd2hvAAAAABMAAAAAAAAAB2VuYWJsZWQAAAAAAQAAAAA=", "AAAAAAAAAL9PbmUgb25saW5lIHRhcCB3aXRoIHRoZSB2YWxpZGF0b3IncyBpZGVtcG90ZW5jeSBrZXkuIEEgbG9zdCBIVFRQCnJlc3BvbnNlIGZvbGxvd2VkIGJ5IGEgcmV0cnkgcmV0dXJucyBgRHVwbGljYXRlYCBhbmQgY2hhcmdlcyBub3RoaW5nLgpBIGZhaWxlZCB0YXAgcmV2ZXJ0cywgc28gaXRzIGBjbGllbnRfc2VxYCBpcyBub3QgYnVybmVkLgAAAAAHdGFwX3NlcQAAAAAFAAAAAAAAAAl2YWxpZGF0b3IAAAAAAAATAAAAAAAAAARjYXJkAAAABgAAAAAAAAAEbW9kZQAAAAQAAAAAAAAAAmttAAAAAAAEAAAAAAAAAApjbGllbnRfc2VxAAAAAAAGAAAAAQAAB9AAAAAJVGFwUmVzdWx0AAAA", "AAAAAAAAAAAAAAAHdXBncmFkZQAAAAACAAAAAAAAAAVhZG1pbgAAAAAAABMAAAAAAAAADW5ld193YXNtX2hhc2gAAAAAAAPuAAAAIAAAAAA=", "AAAAAAAAAAAAAAAIbGFzdF9idXMAAAABAAAAAAAAAARjYXJkAAAABgAAAAEAAAAG", "AAAAAAAAAAAAAAAIb3duZXJfb2YAAAABAAAAAAAAAARjYXJkAAAABgAAAAEAAAPoAAAAEw==", "AAAAAAAAAMZCaW5kIGEgY2FyZCB0byBpdHMgaG9sZGVyJ3Mgb3duIHdhbGxldCAoU21hcnQgQWNjb3VudCBLaXQgcGFzc2tleQp3YWxsZXQgb3IgYW55IEcuLi4gYWNjb3VudCkuIEFkbWluIG9ubHksIHNvIGEgc3RvbGVuIGNhcmQgbnVtYmVyIGNhbm5vdApiZSBjbGFpbWVkOyByZWJpbmRpbmcgaXMgdGhlIHJlY292ZXJ5IHBhdGggZm9yIGEgbG9zdCBwaG9uZS4AAAAAAAliaW5kX2NhcmQAAAAAAAADAAAAAAAAAAVhZG1pbgAAAAAAABMAAAAAAAAABGNhcmQAAAAGAAAAAAAAAAVvd25lcgAAAAAAABMAAAAA", "AAAAAAAAAAAAAAAJbWF4X2JhdGNoAAAAAAAAAAAAAAEAAAAE", "AAAAAAAAANFTZXR0bGUgbWFueSBvZmZsaW5lIHRhcHMuIE9uZSBiYWQgcm93IHJldHVybnMgYSBzdGF0dXMgYW5kIGRvZXMgbm90CnJldmVydCB0aGUgb3RoZXJzLiBBbHJlYWR5LXNlZW4gYGNsaWVudF9zZXFgIHZhbHVlcyBhcmUgbm90IGNoYXJnZWQgYWdhaW4uClRoZSBvcGVyYXRvciBhY2NydWFsIGlzIHRoZSBzdW0gb2YgdGhlIGNoYXJnZWQgcm93cywgd3JpdHRlbiBvbmNlLgAAAAAAAAl0YXBfYmF0Y2gAAAAAAAACAAAAAAAAAAl2YWxpZGF0b3IAAAAAAAATAAAAAAAAAAR0YXBzAAAD6gAAB9AAAAAHVGFwSXRlbQAAAAABAAAD6gAAB9AAAAAJVGFwUmVzdWx0AAAA", "AAAAAAAAAAAAAAAJdmFsaWRhdG9yAAAAAAAAAQAAAAAAAAAJdmFsaWRhdG9yAAAAAAAAEwAAAAEAAAfQAAAADFZhbGlkYXRvclJlZw==", "AAAAAAAAAOpJZGVtcG90ZW50IHRvcC11cC4gYHBheW1lbnRfcmVmYCBpcyBzaGEyNTYgb2YgdGhlIFBTUCAvIGFuY2hvciAvIGFnZW50CnJlY2VpcHQgaWQuIEEgc2Vjb25kIGNhbGwgd2l0aCB0aGUgc2FtZSByZWYgbW92ZXMgbm90aGluZyBhbmQgcmV0dXJucwpmYWxzZSwgc28gYSByZXBsYXllZCB3ZWJob29rIGNhbiBuZXZlciBjcmVkaXQgdHdpY2UsIGV2ZW4gaWYgdGhlIEFQSSdzCm93biBkYXRhYmFzZSBpcyB3aXBlZC4AAAAAAAp0b3BfdXBfcmVmAAAAAAAEAAAAAAAAAAVwYXllcgAAAAAAABMAAAAAAAAABGNhcmQAAAAGAAAAAAAAAAZhbW91bnQAAAAAAAsAAAAAAAAAC3BheW1lbnRfcmVmAAAAA+4AAAAgAAAAAQAAAAE=", "AAAAAAAAAAAAAAALc3BlbnRfdG9kYXkAAAAAAQAAAAAAAAAEY2FyZAAAAAYAAAABAAAACw==", "AAAAAAAAAAAAAAAMY2FyZF9ibG9ja2VkAAAAAQAAAAAAAAAEY2FyZAAAAAYAAAABAAAAAQ==", "AAAAAAAAAAAAAAANX19jb25zdHJ1Y3RvcgAAAAAAAAQAAAAAAAAABWFkbWluAAAAAAAAEwAAAAAAAAAIa2doc19zYWMAAAATAAAAAAAAABNzZXR0bGVtZW50X2NvbnRyYWN0AAAAABMAAAAAAAAAA2NmZwAAAAfQAAAAB0ZhcmVDZmcAAAAAAA==", "AAAAAAAAAAAAAAAOZGViaXRfZm9yX3RheGkAAAAAAAMAAAAAAAAAD2NhbGxlcl9jb250cmFjdAAAAAATAAAAAAAAAARjYXJkAAAABgAAAAAAAAAGYW1vdW50AAAAAAALAAAAAA==", "AAAAAAAAAK5UaGUgaG9sZGVyIG1vdmVzIHN0b3JlZCB2YWx1ZSBiYWNrIHRvIGEgd2FsbGV0IChyZWZ1bmQsIG9yIHRoZSBmaXJzdApsZWcgb2YgYSBTRVAtMjQgY2FzaC1vdXQpLiBXb3JrcyBvbiBhIGJsb2NrZWQgY2FyZCBvbiBwdXJwb3NlOiBhIGxvc3QKY2FyZCdzIGJhbGFuY2UgbXVzdCBiZSByZWNvdmVyYWJsZS4AAAAAAA5vd25lcl93aXRoZHJhdwAAAAAABAAAAAAAAAAFb3duZXIAAAAAAAATAAAAAAAAAARjYXJkAAAABgAAAAAAAAACdG8AAAAAABMAAAAAAAAABmFtb3VudAAAAAAACwAAAAA=", "AAAAAAAAADhMaW5rIHRoZSBvbmx5IGNvbnRyYWN0IGFsbG93ZWQgdG8gY2FsbCBgZGViaXRfZm9yX3RheGlgLgAAAA9zZXRfdGF4aV90YXJpZmYAAAAAAgAAAAAAAAAFYWRtaW4AAAAAAAATAAAAAAAAAAt0YXhpX3RhcmlmZgAAAAATAAAAAA==", "AAAAAAAAAKBUaGUgaG9sZGVyIGNhbiBmcmVlemUgYSBsb3N0IGNhcmQgZnJvbSB0aGVpciBwaG9uZS4gT25seSB0aGUgYWRtaW4KdW5ibG9ja3MgKGBzZXRfY2FyZF9ibG9ja2VkYCksIHNvIGEgdGhpZWYgd2l0aCB0aGUgcGhvbmUgY2Fubm90IHVuZG8gYW4Kb3BlcmF0b3IgZnJhdWQgYmxvY2suAAAAEG93bmVyX2Jsb2NrX2NhcmQAAAACAAAAAAAAAAVvd25lcgAAAAAAABMAAAAAAAAABGNhcmQAAAAGAAAAAA==", "AAAAAAAAAAAAAAAQc2V0X2NhcmRfYmxvY2tlZAAAAAMAAAAAAAAABWFkbWluAAAAAAAAEwAAAAAAAAAEY2FyZAAAAAYAAAAAAAAAB2Jsb2NrZWQAAAAAAQAAAAA=", "AAAAAAAAAAAAAAAScmVnaXN0ZXJfdmFsaWRhdG9yAAAAAAAEAAAAAAAAAAVhZG1pbgAAAAAAABMAAAAAAAAACXZhbGlkYXRvcgAAAAAAABMAAAAAAAAACG9wZXJhdG9yAAAAEwAAAAAAAAAGYWN0aXZlAAAAAAABAAAAAA==", "AAAAAAAAAIhGcmF1ZCBkZXNrOiBibG9jayBhIHJlcG9ydGVkIGNhcmQsIG9yIHVuYmxvY2sgaXQgYWZ0ZXIgdGhlIGhvbGRlciBpcwp2ZXJpZmllZCAoYW4gb3duZXIgZnJlZXplIGNhbiBvbmx5IGJlIGxpZnRlZCBoZXJlIG9yIGJ5IHRoZSBhZG1pbikuAAAAFG9wc19zZXRfY2FyZF9ibG9ja2VkAAAAAwAAAAAAAAADb3BzAAAAABMAAAAAAAAABGNhcmQAAAAGAAAAAAAAAAdibG9ja2VkAAAAAAEAAAAA", "AAAAAAAAAHlTd2l0Y2ggYW4gYWxyZWFkeSByZWdpc3RlcmVkIHZhbGlkYXRvciBvbiBvciBvZmYgKGEgc3RvbGVuIHBob25lKS4KVGhlIG9wZXJhdG9yIGl0IHBheXMgc3RheXMgYXMgdGhlIGFkbWluIHJlZ2lzdGVyZWQgaXQuAAAAAAAAGG9wc19zZXRfdmFsaWRhdG9yX2FjdGl2ZQAAAAMAAAAAAAAAA29wcwAAAAATAAAAAAAAAAl2YWxpZGF0b3IAAAAAAAATAAAAAAAAAAZhY3RpdmUAAAAAAAEAAAAA"]),
      options
    );
  }

   static deploy<T = Client>(args: { admin: string | Address; kghs_sac: string | Address; settlement_contract: string | Address; cfg: FareCfg }, options: MethodOptions & Omit<ContractClientOptions, 'contractId'> & { salt?: Uint8Array; address?: string; } & ({ wasmHash: Uint8Array | string; format?: "hex" | "base64"; externalRef?: never; } | { externalRef: ExternalExecutableRef; wasmHash?: never; format?: never; })): Promise<AssembledTransaction<T>> {
    return ContractClient.deploy(args, options);
  }
  public readonly fromJson = {
    cfg : this.txFromJson<FareCfg>,  tap : this.txFromJson<bigint>,  is_ops : this.txFromJson<boolean>,  top_up : this.txFromJson<void>,  balance : this.txFromJson<bigint>,  set_cfg : this.txFromJson<void>,  set_ops : this.txFromJson<void>,  tap_seq : this.txFromJson<TapResult>,  upgrade : this.txFromJson<void>,  last_bus : this.txFromJson<bigint>,  owner_of : this.txFromJson<string | null>,  bind_card : this.txFromJson<void>,  max_batch : this.txFromJson<number>,  tap_batch : this.txFromJson<Array<TapResult>>,  validator : this.txFromJson<ValidatorReg>,  top_up_ref : this.txFromJson<boolean>,  spent_today : this.txFromJson<bigint>,  card_blocked : this.txFromJson<boolean>,  debit_for_taxi : this.txFromJson<void>,  owner_withdraw : this.txFromJson<void>,  set_taxi_tariff : this.txFromJson<void>,  owner_block_card : this.txFromJson<void>,  set_card_blocked : this.txFromJson<void>,  register_validator : this.txFromJson<void>,  ops_set_card_blocked : this.txFromJson<void>,  ops_set_validator_active : this.txFromJson<void>
  };

  /** @deprecated Use fromJson instead. */
  public readonly fromJSON = this.fromJson;

  /**
   * Parse a raw contract event (topics + data) into a typed {@link ContractEvent}.
   */
  parseEvent(topics: xdr.ScVal[] | string[], data: xdr.ScVal | string): ContractEvent | undefined {
    return this.spec.parseEvent(topics, data) as ContractEvent | undefined;
  }
  /**
   * Build a topics filter row for the "Tap" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  tapEventFilter(topicValues?: { card?: bigint; mode?: number }): string[] {
    return this.spec.eventTopicFilter("Tap", topicValues);
  }
  /**
   * Build a topics filter row for the "TopUp" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  topUpEventFilter(topicValues?: { card?: bigint }): string[] {
    return this.spec.eventTopicFilter("TopUp", topicValues);
  }
  /**
   * Build a topics filter row for the "TapBatch" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  tapBatchEventFilter(topicValues?: { validator?: string | Address }): string[] {
    return this.spec.eventTopicFilter("TapBatch", topicValues);
  }
  /**
   * Build a topics filter row for the "CardBound" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  cardBoundEventFilter(topicValues?: { card?: bigint }): string[] {
    return this.spec.eventTopicFilter("CardBound", topicValues);
  }
  /**
   * Build a topics filter row for the "OpsRoleSet" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  opsRoleSetEventFilter(topicValues?: { who?: string | Address }): string[] {
    return this.spec.eventTopicFilter("OpsRoleSet", topicValues);
  }
  /**
   * Build a topics filter row for the "CardWithdraw" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  cardWithdrawEventFilter(topicValues?: { card?: bigint }): string[] {
    return this.spec.eventTopicFilter("CardWithdraw", topicValues);
  }
  /**
   * Build a topics filter row for the "OpsCardBlock" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  opsCardBlockEventFilter(topicValues?: { card?: bigint }): string[] {
    return this.spec.eventTopicFilter("OpsCardBlock", topicValues);
  }
  /**
   * Build a topics filter row for the "OpsValidatorActive" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  opsValidatorActiveEventFilter(topicValues?: { validator?: string | Address }): string[] {
    return this.spec.eventTopicFilter("OpsValidatorActive", topicValues);
  }
}