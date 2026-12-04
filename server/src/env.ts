import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { fileURLToPath } from "node:url";

// `server/.env` regardless of whether this file runs from src/ or dist/.
const envFile = fileURLToPath(new URL("../.env", import.meta.url));
if (existsSync(envFile)) {
  loadEnvFile(envFile);
}

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

const nodeEnv = process.env.NODE_ENV ?? "development";
const clientOrigin = (
  process.env.CLIENT_ORIGIN ?? "http://localhost:5173"
).replace(/\/+$/, "");

const sessionSecret = required("SESSION_SECRET");
if (sessionSecret.length < 32) {
  throw new Error("SESSION_SECRET must be at least 32 characters long.");
}

export const env = {
  nodeEnv,
  isProduction: nodeEnv === "production",
  port: Number(process.env.PORT ?? 3000),
  databaseUrl: required("DATABASE_URL"),
  databaseSsl: process.env.DATABASE_SSL === "true",
  sessionSecret,
  clientOrigin,
  google: {
    clientId: process.env.GOOGLE_CLIENT_ID ?? "",
    clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? "",
    redirectUri:
      process.env.GOOGLE_REDIRECT_URI ||
      `${clientOrigin}/api/auth/google/callback`,
  },
  rtc: {
    minPort: Number(process.env.RTC_MIN_PORT ?? 40000),
    maxPort: Number(process.env.RTC_MAX_PORT ?? 40100),
    listenIp: process.env.RTC_LISTEN_IP ?? "0.0.0.0",
    announcedAddress: process.env.RTC_ANNOUNCED_IP ?? "127.0.0.1",
  },
};

export const googleConfigured = Boolean(
  env.google.clientId && env.google.clientSecret,
);
