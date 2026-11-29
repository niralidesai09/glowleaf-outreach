/**
 * Postgres access through node-postgres, exposed as a tagged template:
 *   await sql()`select * from t where id = ${id}`
 * Values become $1..$n parameters (never string-concatenated). node-postgres sends
 * one query at a time per connection, which Supabase's transaction pooler (port 6543)
 * needs; it is the pooler built for serverless, so Vercel instances never run out of slots.
 */
import { Pool, types } from "pg";

types.setTypeParser(20, (v) => Number(v)); // bigint -> number (counts, bigserial)

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

class Json { constructor(public v: unknown) {} }

export interface Sql {
  <T = Row[]>(strings: TemplateStringsArray, ...values: unknown[]): Promise<T>;
  array: <V>(v: V[]) => V[];
  json: (v: unknown) => Json;
  end: () => Promise<void>;
}

let _sql: Sql | null = null;

export function sql(): Sql {
  if (_sql) return _sql;
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const pool = new Pool({
    connectionString: url.replace(/[?&]sslmode=[^&]*/g, ""),
    ssl: { rejectUnauthorized: false },
    max: 3,
    idleTimeoutMillis: 5_000,
    connectionTimeoutMillis: 15_000,
    allowExitOnIdle: true,
  });
  pool.on("error", (e) => console.error("pg pool error", e.message));

  const tag = (async (strings: TemplateStringsArray, ...values: unknown[]) => {
    let text = strings[0];
    const params: unknown[] = [];
    values.forEach((v, i) => {
      params.push(v instanceof Json ? JSON.stringify(v.v) : v);
      text += `$${params.length}` + strings[i + 1];
    });
    const res = await pool.query(text, params);
    return res.rows;
  }) as Sql;
  tag.array = (v) => v;
  tag.json = (v) => new Json(v);
  tag.end = () => pool.end();
  _sql = tag;
  return tag;
}
