import {Split, ContractEvent} from './types.js';
import {Spec, AssembledTransaction, Client as ContractClient, ClientOptions as ContractClientOptions, MethodOptions, ExternalExecutableRef} from '@stellar/stellar-sdk/contract';
import {Address, xdr} from '@stellar/stellar-sdk';

export interface Client {
  pending(args: { recipient: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<bigint>>;
  /**
   * Admin-guarded upgrade path (guide security checklist). Keeps contract
   * ids, storage and balances when a fix ships.
   */
  upgrade(args: { admin: string | Address; new_wasm_hash: Uint8Array }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  withdraw(args: { recipient: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<bigint>>;
  get_split(args: { operator: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<Split>>;
  set_split(args: { admin: string | Address; operator: string | Address; operator_bps: number; driver_bps: number; union_bps: number; platform_bps: number }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  set_union(args: { admin: string | Address; union_addr: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  /**
   * Record the FareEngine and TaxiTariff addresses allowed to settle.
   */
  set_callers(args: { admin: string | Address; fare_engine: string | Address; taxi_tariff: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  settle_instant(args: { caller: string | Address; operator: string | Address; driver: string | Address; amount: bigint; trip_hash: Uint8Array }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  /**
   * Pay `amount` of the recipient's pending balance and leave the rest.
   */
  withdraw_amount(args: { recipient: string | Address; amount: bigint }, options?: MethodOptions): Promise<AssembledTransaction<bigint>>;
  record_operator_accrual(args: { caller: string | Address; operator: string | Address; amount: bigint }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
}

export class Client extends ContractClient {
  constructor(public readonly options: ContractClientOptions) {
    super(
      new Spec(["AAAABAAAAAAAAAAAAAAABUVycm9yAAAAAAAACQAAAAAAAAAMVW5hdXRob3JpemVkAAAAAQAAAAAAAAANSW52YWxpZEFtb3VudAAAAAAAAAIAAAAAAAAADVNwbGl0TWlzbWF0Y2gAAAAAAAADAAAAAAAAAAhPdmVyZmxvdwAAAAQAAAAAAAAAEU5vdGhpbmdUb1dpdGhkcmF3AAAAAAAABQAAAAAAAAAGUmVwbGF5AAAAAAAGAAAAAAAAAA1Ob3RDb25maWd1cmVkAAAAAAAABwAAAAAAAAAJSW5zb2x2ZW50AAAAAAAACAAAAAAAAAAVRHJpdmVyU2hhcmVOb3RBbGxvd2VkAAAAAAAACQ==", "AAAAAQAAAAAAAAAAAAAABVNwbGl0AAAAAAAABAAAAAAAAAAKZHJpdmVyX2JwcwAAAAAABAAAAAAAAAAMb3BlcmF0b3JfYnBzAAAABAAAAAAAAAAMcGxhdGZvcm1fYnBzAAAABAAAAAAAAAAJdW5pb25fYnBzAAAAAAAABA==", "AAAABQAAAAAAAAAAAAAABlNldHRsZQAAAAAAAQAAAAZzZXR0bGUAAAAAAAgAAAAAAAAACG9wZXJhdG9yAAAAEwAAAAEAAAAAAAAAB2luc3RhbnQAAAAAAQAAAAEAAAAAAAAABmRyaXZlcgAAAAAAEwAAAAAAAAAAAAAABmFtb3VudAAAAAAACwAAAAAAAAAAAAAAD29wZXJhdG9yX2Ftb3VudAAAAAALAAAAAAAAAAAAAAANZHJpdmVyX2Ftb3VudAAAAAAAAAsAAAAAAAAAAAAAAAx1bmlvbl9hbW91bnQAAAALAAAAAAAAAAAAAAAPcGxhdGZvcm1fYW1vdW50AAAAAAsAAAAAAAAAAg==", "AAAABQAAAAAAAAAAAAAACFdpdGhkcmF3AAAAAQAAAAh3aXRoZHJhdwAAAAIAAAAAAAAACXJlY2lwaWVudAAAAAAAABMAAAABAAAAAAAAAAZhbW91bnQAAAAAAAsAAAAAAAAAAg==", "AAAAAAAAAAAAAAAHcGVuZGluZwAAAAABAAAAAAAAAAlyZWNpcGllbnQAAAAAAAATAAAAAQAAAAs=", "AAAAAAAAAHFBZG1pbi1ndWFyZGVkIHVwZ3JhZGUgcGF0aCAoZ3VpZGUgc2VjdXJpdHkgY2hlY2tsaXN0KS4gS2VlcHMgY29udHJhY3QKaWRzLCBzdG9yYWdlIGFuZCBiYWxhbmNlcyB3aGVuIGEgZml4IHNoaXBzLgAAAAAAAAd1cGdyYWRlAAAAAAIAAAAAAAAABWFkbWluAAAAAAAAEwAAAAAAAAANbmV3X3dhc21faGFzaAAAAAAAA+4AAAAgAAAAAA==", "AAAAAAAAAAAAAAAId2l0aGRyYXcAAAABAAAAAAAAAAlyZWNpcGllbnQAAAAAAAATAAAAAQAAAAs=", "AAAAAAAAAAAAAAAJZ2V0X3NwbGl0AAAAAAAAAQAAAAAAAAAIb3BlcmF0b3IAAAATAAAAAQAAB9AAAAAFU3BsaXQAAAA=", "AAAAAAAAAAAAAAAJc2V0X3NwbGl0AAAAAAAABgAAAAAAAAAFYWRtaW4AAAAAAAATAAAAAAAAAAhvcGVyYXRvcgAAABMAAAAAAAAADG9wZXJhdG9yX2JwcwAAAAQAAAAAAAAACmRyaXZlcl9icHMAAAAAAAQAAAAAAAAACXVuaW9uX2JwcwAAAAAAAAQAAAAAAAAADHBsYXRmb3JtX2JwcwAAAAQAAAAA", "AAAAAAAAAAAAAAAJc2V0X3VuaW9uAAAAAAAAAgAAAAAAAAAFYWRtaW4AAAAAAAATAAAAAAAAAAp1bmlvbl9hZGRyAAAAAAATAAAAAA==", "AAAAAAAAAEFSZWNvcmQgdGhlIEZhcmVFbmdpbmUgYW5kIFRheGlUYXJpZmYgYWRkcmVzc2VzIGFsbG93ZWQgdG8gc2V0dGxlLgAAAAAAAAtzZXRfY2FsbGVycwAAAAADAAAAAAAAAAVhZG1pbgAAAAAAABMAAAAAAAAAC2ZhcmVfZW5naW5lAAAAABMAAAAAAAAAC3RheGlfdGFyaWZmAAAAABMAAAAA", "AAAAAAAAAAAAAAANX19jb25zdHJ1Y3RvcgAAAAAAAAMAAAAAAAAABWFkbWluAAAAAAAAEwAAAAAAAAAIa2doc19zYWMAAAATAAAAAAAAAA1wbGF0Zm9ybV9hZGRyAAAAAAAAEwAAAAA=", "AAAAAAAAAAAAAAAOc2V0dGxlX2luc3RhbnQAAAAAAAUAAAAAAAAABmNhbGxlcgAAAAAAEwAAAAAAAAAIb3BlcmF0b3IAAAATAAAAAAAAAAZkcml2ZXIAAAAAABMAAAAAAAAABmFtb3VudAAAAAAACwAAAAAAAAAJdHJpcF9oYXNoAAAAAAAD7gAAACAAAAAA", "AAAAAAAAAENQYXkgYGFtb3VudGAgb2YgdGhlIHJlY2lwaWVudCdzIHBlbmRpbmcgYmFsYW5jZSBhbmQgbGVhdmUgdGhlIHJlc3QuAAAAAA93aXRoZHJhd19hbW91bnQAAAAAAgAAAAAAAAAJcmVjaXBpZW50AAAAAAAAEwAAAAAAAAAGYW1vdW50AAAAAAALAAAAAQAAAAs=", "AAAAAAAAAAAAAAAXcmVjb3JkX29wZXJhdG9yX2FjY3J1YWwAAAAAAwAAAAAAAAAGY2FsbGVyAAAAAAATAAAAAAAAAAhvcGVyYXRvcgAAABMAAAAAAAAABmFtb3VudAAAAAAACwAAAAA="]),
      options
    );
  }

   static deploy<T = Client>(args: { admin: string | Address; kghs_sac: string | Address; platform_addr: string | Address }, options: MethodOptions & Omit<ContractClientOptions, 'contractId'> & { salt?: Uint8Array; address?: string; } & ({ wasmHash: Uint8Array | string; format?: "hex" | "base64"; externalRef?: never; } | { externalRef: ExternalExecutableRef; wasmHash?: never; format?: never; })): Promise<AssembledTransaction<T>> {
    return ContractClient.deploy(args, options);
  }
  public readonly fromJson = {
    pending : this.txFromJson<bigint>,  upgrade : this.txFromJson<void>,  withdraw : this.txFromJson<bigint>,  get_split : this.txFromJson<Split>,  set_split : this.txFromJson<void>,  set_union : this.txFromJson<void>,  set_callers : this.txFromJson<void>,  settle_instant : this.txFromJson<void>,  withdraw_amount : this.txFromJson<bigint>,  record_operator_accrual : this.txFromJson<void>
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
   * Build a topics filter row for the "Settle" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  settleEventFilter(topicValues?: { operator?: string | Address; instant?: boolean }): string[] {
    return this.spec.eventTopicFilter("Settle", topicValues);
  }
  /**
   * Build a topics filter row for the "Withdraw" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  withdrawEventFilter(topicValues?: { recipient?: string | Address }): string[] {
    return this.spec.eventTopicFilter("Withdraw", topicValues);
  }
}