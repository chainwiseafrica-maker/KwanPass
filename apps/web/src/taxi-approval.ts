import { nativeToScVal, StrKey } from "@stellar/stellar-sdk";
import { AssembledTransaction } from "@stellar/stellar-sdk/contract";
import { parseCardId, type KwanpassClients } from "@kwanpass/clients";
import { passkeySubmit } from "./passkey";

export interface TaxiRequest { driver: string; card: string; metres: number; waitSecs: number }
export function parseTaxiRequest(params: URLSearchParams): TaxiRequest {
  const driver = params.get("driver") ?? "";
  if (!StrKey.isValidContract(driver) && !StrKey.isValidEd25519PublicKey(driver)) throw new Error("This trip has no valid driver address. Ask the driver for a new request.");
  const card = parseCardId(params.get("card") ?? "").toString();
  const whole = (key: string, max: number) => {
    const raw = params.get(key) ?? "";
    if (!/^\d+$/.test(raw)) throw new Error("The trip distance or waiting time is invalid.");
    const value = Number(raw);
    if (!Number.isSafeInteger(value) || value > max) throw new Error("The trip exceeds the taxi meter limit.");
    return value;
  };
  return { driver, card, metres: whole("metres", 200_000), waitSecs: whole("wait", 7_200) };
}
export function taxiRequestUrl(origin: string, request: TaxiRequest): string {
  const params = new URLSearchParams({ driver: request.driver, card: request.card, metres: String(request.metres), wait: String(request.waitSecs) });
  parseTaxiRequest(params);
  return `${origin}/card/taxi?${params}`;
}
export async function authorizeTaxi(clients: KwanpassClients, holder: string, request: TaxiRequest): Promise<string> {
  const card = parseCardId(request.card);
  const owner = await clients.fare.owner_of({ card });
  if (owner.result !== holder) throw new Error("This passkey does not own the requested card. Sign in with the rider's passkey.");
  if (!clients.config.gateway) throw new Error("The payment gateway is unavailable.");
  // The deployed contract has this entry point; the older generated client does not.
  const tx = await AssembledTransaction.build<void>({
    contractId: clients.config.contracts.taxiTariff,
    rpcUrl: clients.config.rpcUrl,
    networkPassphrase: clients.config.networkPassphrase,
    publicKey: clients.config.gateway.simSource,
    timeoutInSeconds: 90,
    method: "authorize_tap",
    args: [nativeToScVal(holder, {type:"address"}), nativeToScVal(card, {type:"u64"}), nativeToScVal(request.driver, {type:"address"})],
    parseResultXdr: () => undefined,
  });
  return passkeySubmit(clients, tx);
}
