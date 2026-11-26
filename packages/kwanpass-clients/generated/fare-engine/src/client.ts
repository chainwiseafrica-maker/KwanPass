import {FareCfg, ContractEvent} from './types.js';
import {Spec, AssembledTransaction, Client as ContractClient, ClientOptions as ContractClientOptions, MethodOptions, ExternalExecutableRef} from '@stellar/stellar-sdk/contract';
import {Address, xdr} from '@stellar/stellar-sdk';

export interface Client {
  tap(args: { validator: string | Address; card: bigint; mode: number; km: number }, options?: MethodOptions): Promise<AssembledTransaction<bigint>>;
  top_up(args: { admin_or_relayer: string | Address; card: bigint; amount: bigint }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  balance(args: { card: bigint }, options?: MethodOptions): Promise<AssembledTransaction<bigint>>;
  set_cfg(args: { admin: string | Address; cfg: FareCfg }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  debit_for_taxi(args: { caller_contract: string | Address; card: bigint; amount: bigint }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  /**
   * Link the only contract allowed to call `debit_for_taxi`.
   */
  set_taxi_tariff(args: { admin: string | Address; taxi_tariff: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  set_card_blocked(args: { admin: string | Address; card: bigint; blocked: boolean }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  register_validator(args: { admin: string | Address; validator: string | Address; operator: string | Address; active: boolean }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
}

export class Client extends ContractClient {
  constructor(public readonly options: ContractClientOptions) {
    super(
      new Spec(["AAAABQAAAAAAAAAAAAAAA1RhcAAAAAABAAAAA3RhcAAAAAAFAAAAAAAAAARjYXJkAAAABgAAAAEAAAAAAAAABG1vZGUAAAAEAAAAAQAAAAAAAAACa20AAAAAAAQAAAAAAAAAAAAAAAdjaGFyZ2VkAAAAAAsAAAAAAAAAAAAAAApkaXNjb3VudGVkAAAAAAABAAAAAAAAAAI=", "AAAABAAAAAAAAAAAAAAABUVycm9yAAAAAAAACgAAAAAAAAAMVW5hdXRob3JpemVkAAAAAQAAAAAAAAANSW52YWxpZEFtb3VudAAAAAAAAAIAAAAAAAAAC0NhcmRCbG9ja2VkAAAAAAMAAAAAAAAACkNhcFJlYWNoZWQAAAAAAAQAAAAAAAAAE0luc3VmZmljaWVudEJhbGFuY2UAAAAABQAAAAAAAAALVW5rbm93bk1vZGUAAAAABgAAAAAAAAAKSW52YWxpZENmZwAAAAAABwAAAAAAAAAIT3ZlcmZsb3cAAAAIAAAAAAAAAA1Ob3RSZWdpc3RlcmVkAAAAAAAACQAAAAAAAAARSW5hY3RpdmVWYWxpZGF0b3IAAAAAAAAK", "AAAABQAAAAAAAAAAAAAABVRvcFVwAAAAAAAAAQAAAAZ0b3BfdXAAAAAAAAMAAAAAAAAABGNhcmQAAAAGAAAAAQAAAAAAAAAFcGF5ZXIAAAAAAAATAAAAAAAAAAAAAAAGYW1vdW50AAAAAAALAAAAAAAAAAI=", "AAAAAQAAAAAAAAAAAAAAB0ZhcmVDZmcAAAAABQAAAAAAAAAIYnVzX2ZhcmUAAAALAAAAAAAAAAlkYWlseV9jYXAAAAAAAAALAAAAAAAAAAxkaXNjb3VudF9icHMAAAAEAAAAAAAAAAp0cmFpbl9mYXJlAAAAAAALAAAAAAAAAAt3aW5kb3dfc2VjcwAAAAAG", "AAAAAAAAAAAAAAADdGFwAAAAAAQAAAAAAAAACXZhbGlkYXRvcgAAAAAAABMAAAAAAAAABGNhcmQAAAAGAAAAAAAAAARtb2RlAAAABAAAAAAAAAACa20AAAAAAAQAAAABAAAACw==", "AAAAAAAAAAAAAAAGdG9wX3VwAAAAAAADAAAAAAAAABBhZG1pbl9vcl9yZWxheWVyAAAAEwAAAAAAAAAEY2FyZAAAAAYAAAAAAAAABmFtb3VudAAAAAAACwAAAAA=", "AAAAAAAAAAAAAAAHYmFsYW5jZQAAAAABAAAAAAAAAARjYXJkAAAABgAAAAEAAAAL", "AAAAAAAAAAAAAAAHc2V0X2NmZwAAAAACAAAAAAAAAAVhZG1pbgAAAAAAABMAAAAAAAAAA2NmZwAAAAfQAAAAB0ZhcmVDZmcAAAAAAA==", "AAAAAAAAAAAAAAANX19jb25zdHJ1Y3RvcgAAAAAAAAQAAAAAAAAABWFkbWluAAAAAAAAEwAAAAAAAAAIa2doc19zYWMAAAATAAAAAAAAABNzZXR0bGVtZW50X2NvbnRyYWN0AAAAABMAAAAAAAAAA2NmZwAAAAfQAAAAB0ZhcmVDZmcAAAAAAA==", "AAAAAAAAAAAAAAAOZGViaXRfZm9yX3RheGkAAAAAAAMAAAAAAAAAD2NhbGxlcl9jb250cmFjdAAAAAATAAAAAAAAAARjYXJkAAAABgAAAAAAAAAGYW1vdW50AAAAAAALAAAAAA==", "AAAAAAAAADhMaW5rIHRoZSBvbmx5IGNvbnRyYWN0IGFsbG93ZWQgdG8gY2FsbCBgZGViaXRfZm9yX3RheGlgLgAAAA9zZXRfdGF4aV90YXJpZmYAAAAAAgAAAAAAAAAFYWRtaW4AAAAAAAATAAAAAAAAAAt0YXhpX3RhcmlmZgAAAAATAAAAAA==", "AAAAAAAAAAAAAAAQc2V0X2NhcmRfYmxvY2tlZAAAAAMAAAAAAAAABWFkbWluAAAAAAAAEwAAAAAAAAAEY2FyZAAAAAYAAAAAAAAAB2Jsb2NrZWQAAAAAAQAAAAA=", "AAAAAAAAAAAAAAAScmVnaXN0ZXJfdmFsaWRhdG9yAAAAAAAEAAAAAAAAAAVhZG1pbgAAAAAAABMAAAAAAAAACXZhbGlkYXRvcgAAAAAAABMAAAAAAAAACG9wZXJhdG9yAAAAEwAAAAAAAAAGYWN0aXZlAAAAAAABAAAAAA=="]),
      options
    );
  }

   static deploy<T = Client>(args: { admin: string | Address; kghs_sac: string | Address; settlement_contract: string | Address; cfg: FareCfg }, options: MethodOptions & Omit<ContractClientOptions, 'contractId'> & { salt?: Uint8Array; address?: string; } & ({ wasmHash: Uint8Array | string; format?: "hex" | "base64"; externalRef?: never; } | { externalRef: ExternalExecutableRef; wasmHash?: never; format?: never; })): Promise<AssembledTransaction<T>> {
    return ContractClient.deploy(args, options);
  }
  public readonly fromJson = {
    tap : this.txFromJson<bigint>,  top_up : this.txFromJson<void>,  balance : this.txFromJson<bigint>,  set_cfg : this.txFromJson<void>,  debit_for_taxi : this.txFromJson<void>,  set_taxi_tariff : this.txFromJson<void>,  set_card_blocked : this.txFromJson<void>,  register_validator : this.txFromJson<void>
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
}