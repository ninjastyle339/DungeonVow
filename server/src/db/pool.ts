import { Pool } from "pg";
import { env } from "../env.js";

export const pool = new Pool({
  connectionString: env.databaseUrl,
  max: 10,
  ssl: env.databaseSsl ? { rejectUnauthorized: false } : undefined,
});

pool.on("error", (error) => {
  console.error("Unexpected database error:", error);
});
