import { createServer } from "node:https";
import { readFileSync } from "node:fs";

const cert = readFileSync(
  new URL("../../certs/cert.pem", import.meta.url),
  "utf8",
);
const key = readFileSync(
  new URL("../../certs/key.pem", import.meta.url),
  "utf8",
);

createServer({ cert, key }, (_req, res) => {
  res.end("cert works");
}).listen(8443, "127.0.0.1", () => {
  console.log("Test server on https://127.0.0.1:8443");
});
