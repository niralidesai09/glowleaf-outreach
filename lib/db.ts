import postgres from "postgres";

let _sql: ReturnType<typeof postgres> | null = null;

export function sql() {
  if (!_sql) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    _sql = postgres(url, {
      ssl: "require",
      prepare: false, // safe behind Supabase's pooler
      max: 2,
      idle_timeout: 5,
      max_lifetime: 60 * 5,
      connect_timeout: 15,
    });
  }
  return _sql;
}

export type Sql = ReturnType<typeof sql>;
