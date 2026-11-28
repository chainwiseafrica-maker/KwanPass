import {Tariff, ContractEvent} from './types.js';
import {Spec, AssembledTransaction, Client as ContractClient, ClientOptions as ContractClientOptions, MethodOptions, ExternalExecutableRef} from '@stellar/stellar-sdk/contract';
import {Address, xdr} from '@stellar/stellar-sdk';

export interface Client {
  quote(args: { version: number; mode: number; metres: number; wait_secs: number }, options?: MethodOptions): Promise<AssembledTransaction<bigint>>;
  /**
   * Admin-guarded upgrade path (guide security checklist). Keeps contract
   * ids, storage and balances when a fix ships.
   */
  upgrade(args: { admin: string | Address; new_wasm_hash: Uint8Array }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  pay_trip(args: { driver: string | Address; card: bigint; version: number; mode: number; metres: number; wait_secs: number; trip_hash: Uint8Array }, options?: MethodOptions): Promise<AssembledTransaction<bigint>>;
  get_tariff(args: { version: number; mode: number }, options?: MethodOptions): Promise<AssembledTransaction<Tariff>>;
  set_tariff(args: { admin: string | Address; version: number; mode: number; base: bigint; per_km: bigint; per_min_wait: bigint }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  set_operator(args: { admin: string | Address; operator: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
}

export class Client extends ContractClient {
  constructor(public readonly options: ContractClientOptions) {
    super(
      new Spec(["AAAABAAAAAAAAAAAAAAABUVycm9yAAAAAAAABwAAAAAAAAAMVW5hdXRob3JpemVkAAAAAQAAAAAAAAANVW5rbm93blRhcmlmZgAAAAAAAAIAAAAAAAAABlJlcGxheQAAAAAAAwAAAAAAAAANSW52YWxpZEFtb3VudAAAAAAAAAQAAAAAAAAADUludmFsaWRUYXJpZmYAAAAAAAAFAAAAAAAAAAhPdmVyZmxvdwAAAAYAAAAAAAAADU5vdENvbmZpZ3VyZWQAAAAAAAAH", "AAAAAQAAAAAAAAAAAAAABlRhcmlmZgAAAAAAAwAAAAAAAAAEYmFzZQAAAAsAAAAAAAAABnBlcl9rbQAAAAAACwAAAAAAAAAMcGVyX21pbl93YWl0AAAACw==", "AAAABQAAAAAAAAAAAAAAB1BheVRyaXAAAAAAAQAAAAhwYXlfdHJpcAAAAAYAAAAAAAAABGNhcmQAAAAGAAAAAQAAAAAAAAAGZHJpdmVyAAAAAAATAAAAAQAAAAAAAAAGYW1vdW50AAAAAAALAAAAAAAAAAAAAAAGbWV0cmVzAAAAAAAEAAAAAAAAAAAAAAAJd2FpdF9zZWNzAAAAAAAABAAAAAAAAAAAAAAACXRyaXBfaGFzaAAAAAAAA+4AAAAgAAAAAAAAAAI=", "AAAAAAAAAAAAAAAFcXVvdGUAAAAAAAAEAAAAAAAAAAd2ZXJzaW9uAAAAAAQAAAAAAAAABG1vZGUAAAAEAAAAAAAAAAZtZXRyZXMAAAAAAAQAAAAAAAAACXdhaXRfc2VjcwAAAAAAAAQAAAABAAAACw==", "AAAAAAAAAHFBZG1pbi1ndWFyZGVkIHVwZ3JhZGUgcGF0aCAoZ3VpZGUgc2VjdXJpdHkgY2hlY2tsaXN0KS4gS2VlcHMgY29udHJhY3QKaWRzLCBzdG9yYWdlIGFuZCBiYWxhbmNlcyB3aGVuIGEgZml4IHNoaXBzLgAAAAAAAAd1cGdyYWRlAAAAAAIAAAAAAAAABWFkbWluAAAAAAAAEwAAAAAAAAANbmV3X3dhc21faGFzaAAAAAAAA+4AAAAgAAAAAA==", "AAAAAAAAAAAAAAAIcGF5X3RyaXAAAAAHAAAAAAAAAAZkcml2ZXIAAAAAABMAAAAAAAAABGNhcmQAAAAGAAAAAAAAAAd2ZXJzaW9uAAAAAAQAAAAAAAAABG1vZGUAAAAEAAAAAAAAAAZtZXRyZXMAAAAAAAQAAAAAAAAACXdhaXRfc2VjcwAAAAAAAAQAAAAAAAAACXRyaXBfaGFzaAAAAAAAA+4AAAAgAAAAAQAAAAs=", "AAAAAAAAAAAAAAAKZ2V0X3RhcmlmZgAAAAAAAgAAAAAAAAAHdmVyc2lvbgAAAAAEAAAAAAAAAARtb2RlAAAABAAAAAEAAAfQAAAABlRhcmlmZgAA", "AAAAAAAAAAAAAAAKc2V0X3RhcmlmZgAAAAAABgAAAAAAAAAFYWRtaW4AAAAAAAATAAAAAAAAAAd2ZXJzaW9uAAAAAAQAAAAAAAAABG1vZGUAAAAEAAAAAAAAAARiYXNlAAAACwAAAAAAAAAGcGVyX2ttAAAAAAALAAAAAAAAAAxwZXJfbWluX3dhaXQAAAALAAAAAA==", "AAAAAAAAAAAAAAAMc2V0X29wZXJhdG9yAAAAAgAAAAAAAAAFYWRtaW4AAAAAAAATAAAAAAAAAAhvcGVyYXRvcgAAABMAAAAA", "AAAAAAAAAAAAAAANX19jb25zdHJ1Y3RvcgAAAAAAAAMAAAAAAAAABWFkbWluAAAAAAAAEwAAAAAAAAALZmFyZV9lbmdpbmUAAAAAEwAAAAAAAAAKc2V0dGxlbWVudAAAAAAAEwAAAAA="]),
      options
    );
  }

   static deploy<T = Client>(args: { admin: string | Address; fare_engine: string | Address; settlement: string | Address }, options: MethodOptions & Omit<ContractClientOptions, 'contractId'> & { salt?: Uint8Array; address?: string; } & ({ wasmHash: Uint8Array | string; format?: "hex" | "base64"; externalRef?: never; } | { externalRef: ExternalExecutableRef; wasmHash?: never; format?: never; })): Promise<AssembledTransaction<T>> {
    return ContractClient.deploy(args, options);
  }
  public readonly fromJson = {
    quote : this.txFromJson<bigint>,  upgrade : this.txFromJson<void>,  pay_trip : this.txFromJson<bigint>,  get_tariff : this.txFromJson<Tariff>,  set_tariff : this.txFromJson<void>,  set_operator : this.txFromJson<void>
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
   * Build a topics filter row for the "PayTrip" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  payTripEventFilter(topicValues?: { card?: bigint; driver?: string | Address }): string[] {
    return this.spec.eventTopicFilter("PayTrip", topicValues);
  }
}