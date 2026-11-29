import "dotenv/config";
import { readFileSync } from "node:fs";
import postgres from "postgres";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL missing");
const sql = postgres(url, { ssl: "require", prepare: false, max: 1 });
const ddl = readFileSync(new URL("../db/schema.sql", import.meta.url), "utf8");
await sql.unsafe(ddl);
const t = await sql`select table_name from information_schema.tables where table_name like 'gl\\_%' order by 1`;
console.log("tables:", t.map((r) => r.table_name).join(", "));
await sql.end();
