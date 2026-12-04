import "server-only";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

const url = process.env.DATABASE_URL ?? "postgres://craftnull:craftnull@localhost:5432/craftnull";

// Reuse one pool across hot reloads in development.
const globalForDb = globalThis as unknown as { __cnSql?: ReturnType<typeof postgres> };
const sql = globalForDb.__cnSql ?? postgres(url, { max: 10 });
if (process.env.NODE_ENV !== "production") globalForDb.__cnSql = sql;

export const db = drizzle(sql, { schema });
export { schema };
