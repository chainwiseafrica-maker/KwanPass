import type { CardsStoreShape } from "./cards.js";

type StoreShape = CardsStoreShape;

/**
 * Durable issued-card ledger (B2-6). Survives gateway redeploys when KYC_DATABASE_URL /
 * DATABASE_URL points at Postgres (same DB as KYC is fine).
 */
export async function loadCardsStoreFromPostgres(connectionString: string): Promise<StoreShape> {
  const { default: pg } = await import("pg");
  const pool = new pg.Pool({ connectionString, max: 2 });
  await pool.query(`
    CREATE TABLE IF NOT EXISTS issued_cards_store (
      id TEXT PRIMARY KEY,
      body JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  const loaded = await pool.query("SELECT body FROM issued_cards_store WHERE id = 'default'");
  await pool.end();
  const body = loaded.rows[0]?.body as StoreShape | undefined;
  if (!body || typeof body !== "object") return { byOwner: {}, audit: [] };
  return {
    byOwner: body.byOwner && typeof body.byOwner === "object" ? body.byOwner : {},
    audit: Array.isArray(body.audit) ? body.audit : [],
  };
}

export async function saveCardsStoreToPostgres(connectionString: string, store: StoreShape): Promise<void> {
  const { default: pg } = await import("pg");
  const pool = new pg.Pool({ connectionString, max: 1 });
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS issued_cards_store (
        id TEXT PRIMARY KEY,
        body JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await pool.query(
      `INSERT INTO issued_cards_store (id, body, updated_at) VALUES ('default', $1::jsonb, NOW())
       ON CONFLICT (id) DO UPDATE SET body = EXCLUDED.body, updated_at = NOW()`,
      [JSON.stringify(store)],
    );
  } finally {
    await pool.end();
  }
}
