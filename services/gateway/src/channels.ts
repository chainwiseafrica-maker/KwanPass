import { ChannelsClient } from "@openzeppelin/relayer-plugin-channels";

export interface Submitter {
  submit(func: string, auth: string[]): Promise<{ hash: string; status?: string; transactionId?: string }>;
}

/** OpenZeppelin Channels (managed relayer): channel accounts are the tx source, the fund pays fees. */
export function channelsSubmitter(baseUrl: string, apiKey: string): Submitter {
  const client = new ChannelsClient({ baseUrl, apiKey });
  return {
    async submit(func, auth) {
      const res = await client.submitSorobanTransaction({ func, auth });
      if (!res.hash) throw new Error(`Channels returned no hash (status ${res.status ?? "unknown"}).`);
      return { hash: res.hash, status: res.status ?? undefined, transactionId: res.transactionId ?? undefined };
    },
  };
}
