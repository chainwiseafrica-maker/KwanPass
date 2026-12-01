import { createHash } from "node:crypto";
import type { Customer, KycPersist } from "@kwanpass/clients";

type Queryable = {
  query: (text: string, params?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }>;
};

/**
 * Durable KYC rows for the gateway (B2-3). Loads once at boot; every save replaces the table contents.
 * Uses the `pg` driver when KYC_DATABASE_URL / DATABASE_URL is set.
 */
export async function postgresKycPersist(connectionString: string): Promise<KycPersist> {
  const { default: pg } = await import("pg");
  const pool = new pg.Pool({ connectionString, max: 2 });
  await pool.query(`
    CREATE TABLE IF NOT EXISTS kyc_customers (
      id TEXT PRIMARY KEY,
      body JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  const loaded = await pool.query("SELECT body FROM kyc_customers");
  let cache: Customer[] = loaded.rows.map((row) => row.body as Customer);
  let writeChain: Promise<void> = Promise.resolve();

  function enqueueWrite(rows: Customer[]): void {
    writeChain = writeChain.then(async () => {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        await client.query("DELETE FROM kyc_customers");
        for (const row of rows) {
          await client.query(
            "INSERT INTO kyc_customers (id, body, updated_at) VALUES ($1, $2::jsonb, NOW())",
            [row.id, JSON.stringify(row)],
          );
        }
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
    }).catch((error) => {
      console.error(JSON.stringify({ event: "kyc_pg_save_failed", message: error instanceof Error ? error.message : "save failed" }));
    });
  }

  return {
    load: () => cache.slice(),
    save(rows) {
      cache = rows.slice();
      enqueueWrite(rows);
    },
  };
}

/** Test helper: in-memory persist that looks like Postgres without a server. */
export function memoryKycPersist(seed: Customer[] = []): KycPersist {
  let rows = seed.slice();
  return {
    load: () => rows.slice(),
    save(next) {
      rows = next.slice();
    },
  };
}

export function fingerprintCustomers(rows: Customer[]): string {
  return createHash("sha256").update(JSON.stringify(rows.map((row) => row.id).sort())).digest("hex").slice(0, 12);
}

export type { Queryable };
