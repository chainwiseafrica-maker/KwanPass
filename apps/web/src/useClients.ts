import { useEffect, useState } from "react";
import { createClients, parsePublicConfig, type KwanpassClients } from "@kwanpass/clients";

export function useClients(): { clients: KwanpassClients | null; error: string | null; loading: boolean } {
  const [clients, setClients] = useState<KwanpassClients | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    fetch(`${import.meta.env.BASE_URL}${import.meta.env.VITE_KWANPASS_CONFIG || "kwanpass.staging.json"}`)
      .then((response) => {
        if (!response.ok) throw new Error("missing");
        return response.json();
      })
      .then((json: unknown) => {
        if (!cancelled) setClients(createClients(parsePublicConfig(json)));
      })
      .catch(() => {
        if (!cancelled) setError("The Testnet config file did not load.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return { clients, error, loading };
}
