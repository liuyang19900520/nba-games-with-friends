import { Pool } from "pg";

const url = process.env.DATABASE_URL || "postgres://postgres@127.0.0.1:5434/postgres";

export const pool = new Pool({
  connectionString: url,
  max: 2,
  connectionTimeoutMillis: 10000,
  idleTimeoutMillis: 30000,
  ssl: /sslmode=require|supabase/.test(url) ? { rejectUnauthorized: false } : undefined,
});

export async function query<T = any>(sql: string, params: any[] = []): Promise<T[]> {
  const res = await pool.query(sql, params);
  return res.rows as T[];
}

export async function upsert(table: string, pk: string[], row: Record<string, any>) {
  const cols = Object.keys(row);
  const vals = cols.map((c) => {
    const v = row[c];
    return v !== null && typeof v === "object" && !(v instanceof Date) ? JSON.stringify(v) : v;
  });
  const placeholders = cols.map((_, i) => `$${i + 1}`).join(", ");
  const updates = cols
    .filter((c) => !pk.includes(c))
    .map((c) => `${c} = EXCLUDED.${c}`)
    .join(", ");
  const conflict = pk.join(", ");
  const sql = updates
    ? `INSERT INTO public.${table} (${cols.join(", ")}) VALUES (${placeholders}) ON CONFLICT (${conflict}) DO UPDATE SET ${updates}`
    : `INSERT INTO public.${table} (${cols.join(", ")}) VALUES (${placeholders}) ON CONFLICT (${conflict}) DO NOTHING`;
  await pool.query(sql, vals);
}
