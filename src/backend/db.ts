import { Pool } from "pg";

let pool: Pool | undefined;
export function getPool(): Pool {
  if (pool) return pool;
  const { DB_USER, DB_PASSWORD, DB_HOST, DB_NAME, DB_PORT } = process.env;
  const port = Number(DB_PORT);
  if (!DB_USER || !DB_PASSWORD || !DB_HOST || !DB_NAME || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PostgreSQL non configurato.");
  }
  pool = new Pool({ user: DB_USER, password: DB_PASSWORD, host: DB_HOST, database: DB_NAME, port });
  return pool;
}
