import { WebSocket } from "ws";
import { performance } from "node:perf_hooks";
import {
  MessageType,
  encodeInput,
  decodeSnapshot,
} from "../../client/src/network/binary-protocol";
interface SimulatedClient {
  socket: WebSocket;
  id: string;
  index: number;
  pingSentAt: number | null;
}
interface TestMetrics {
  sentMessages: number;
  receivedMessages: number;
  sentBytes: number;
  receivedBytes: number;
  rttSamples: number[];
}
const clientCount = Number(process.argv[2] ?? 10);
const serverUrl = process.argv[3] ?? "ws://localhost:3000";
const durationSeconds = Number(process.argv[4] ?? 60);

if (
  !Number.isInteger(clientCount) ||
  clientCount < 1 ||
  !Number.isFinite(durationSeconds) ||
  durationSeconds <= 0
) {
  throw new Error(
    "Usage: load-test.ts <client-count> <server-url> <duration-seconds>",
  );
}

const clients: SimulatedClient[] = [];

const metrics: TestMetrics = {
  sentMessages: 0,
  receivedMessages: 0,
  sentBytes: 0,
  receivedBytes: 0,
  rttSamples: [],
};
function connectClient(index: number): Promise<SimulatedClient> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(serverUrl);
    const client: SimulatedClient = {
      socket,
      id: "",
      index,
      pingSentAt: null,
    };
    let welcomed = false;
    socket.on("message", (raw, isBinary) => {
      metrics.receivedMessages++;

      if (isBinary) {
        const buffer = Buffer.isBuffer(raw)
          ? raw
          : Array.isArray(raw)
            ? Buffer.concat(raw)
            : Buffer.from(raw);
        metrics.receivedBytes += buffer.length;
        return;
      }
      const payload = raw.toString();
      metrics.receivedBytes += Buffer.byteLength(payload);
      if (!welcomed) {
        try {
          const message = JSON.parse(payload);
          if (message.type === "welcome") {
            client.id = message.id;
            welcomed = true;
            resolve(client);
          }
        } catch {}
      }
    });
    socket.on("pong", () => {
      if (client.pingSentAt !== null) {
        const rtt = performance.now() - client.pingSentAt;
        metrics.rttSamples.push(rtt);
        client.pingSentAt = null;
      }
    });
    socket.on("error", (err) => {
      if (!welcomed) reject(err);
    });
    socket.on("close", () => {
      if (!welcomed) {
        reject(new Error(`Client ${index} disconnected before welcome`));
      }
    });
  });
}
function percentile(values: number[], p: number) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.ceil(p * sorted.length) - 1;
  return sorted[Math.max(0, index)];
}
async function main() {
  console.log(`Connecting ${clientCount} simulated players...`);
  try {
    const connected = await Promise.all(
      Array.from({ length: clientCount }, (_, index) => connectClient(index)),
    );
    clients.push(...connected);
  } catch (err) {
    for (const client of clients) {
      client.socket.close();
    }
    throw err;
  }
  console.log(`All ${clients.length} clients connected.`);
  console.log(`Server: ${serverUrl}`);
  console.log(`Duration: ${durationSeconds}`);
  console.log("Starting load test...\n");
  let tick = 0;
  let lastReport = performance.now();
  const updateTimer = setInterval(() => {
    tick++;
    for (const client of clients) {
      const socket = client.socket;
      if (socket.readyState !== WebSocket.OPEN) continue;
      const angle = tick * 0.02 + client.index;
      const message = {
        type: MessageType.Input,
        x: Math.sin(angle) * 10,
        y: 0,
        z: Math.cos(angle) * 10,
        ry: angle,
      };
      const payload = encodeInput(message);
      socket.send(payload, { binary: true });
      metrics.sentMessages++;
      metrics.sentBytes += payload.byteLength;
    }
  }, 50);
  const pingTimer = setInterval(() => {
    for (const client of clients) {
      const socket = client.socket;
      if (socket.readyState !== WebSocket.OPEN || client.pingSentAt !== null)
        continue;
      client.pingSentAt = performance.now();
      socket.ping();
    }
  }, 1000);
  const reportTimer = setInterval(() => {
    const now = performance.now();
    const elapsed = (now - lastReport) / 1000;
    lastReport = now;
    const activeClients = clients.filter(
      (c) => c.socket.readyState === WebSocket.OPEN,
    ).length;
    const sentPerSec = metrics.sentMessages / elapsed;
    const receivedPerSec = metrics.receivedMessages / elapsed;
    const sentKBPerSec = metrics.sentBytes / elapsed / 1024;
    const receivedKBPerSec = metrics.receivedBytes / elapsed / 1024;
    const p50 = percentile(metrics.rttSamples, 0.5);
    const p95 = percentile(metrics.rttSamples, 0.95);
    const expectedFanout = 20 * activeClients * (activeClients - 1);
    let totalBufferedBytes = 0;
    for (const client of clients.values()) {
      totalBufferedBytes += client.socket.bufferedAmount;
    }
    console.log("\n============= LOAD TEST ===============");
    console.log(`Process ID: ${process.pid}`);
    console.log(`Connected clients: ${activeClients}`);
    console.log(`Expected server fanout: ${expectedFanout}`);
    console.log(
      `Sent: ${sentPerSec.toFixed(0)} msg/s | ` +
        `${sentKBPerSec.toFixed(2)} KB/s`,
    );
    console.log(
      `Received: ${receivedPerSec.toFixed(0)} msg/s | ` +
        `${receivedKBPerSec.toFixed(2)} KB/s`,
    );
    console.log(`RTT p50: ${p50.toFixed(2)} ms`);
    console.log(`RTT p95: ${p95.toFixed(2)} ms`);
    console.log(
      `Total buffered data: ${(totalBufferedBytes / 1024).toFixed(2)} KB`,
    );
    console.log("===========================\n");
    metrics.sentMessages = 0;
    metrics.receivedMessages = 0;
    metrics.sentBytes = 0;
    metrics.receivedBytes = 0;
    metrics.rttSamples = [];
  }, 1000);
  await new Promise<void>((resolve) => {
    setTimeout(resolve, durationSeconds * 1000);
  });
  clearInterval(updateTimer);
  clearInterval(pingTimer);
  clearInterval(reportTimer);
  console.log("\nLoad test finished. Disconnecting clients...");

  await Promise.race([
    Promise.all(
      clients.map(
        (client) =>
          new Promise<void>((resolve) => {
            const socket = client.socket;
            if (socket.readyState === WebSocket.CLOSED) {
              resolve();
              return;
            }
            socket.once("close", () => resolve());
            socket.close();
          }),
      ),
    ),
    new Promise<void>((resolve) => setTimeout(resolve, 2000)),
  ]);
  console.log("Done.");
}
main().catch((err) => {
  console.error("Load test failed: ", err);
  process.exitCode = 1;
});
