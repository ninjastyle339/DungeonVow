import { WebSocket, WebSocketServer } from "ws";
import { monitorEventLoopDelay } from "node:perf_hooks";
import { decodeInput, encodeSnapshot, } from "../types/binary-protocol.js";
const metrics = {
    incomingMessages: 0,
    outgoingMessages: 0,
    incomingBytes: 0,
    outgoingBytes: 0,
};
const TICK_RATE = 50;
const TICK_INTERVAL = 1000 / TICK_RATE;
const eventLoopDelay = monitorEventLoopDelay({
    resolution: 20,
});
eventLoopDelay.enable();
export function initializeWebSocket(server) {
    const wss = new WebSocketServer({
        server,
        perMessageDeflate: false,
    });
    const clients = new Map();
    let nextId = 1;
    function sendMessage(socket, payload) {
        if (socket.readyState !== WebSocket.OPEN)
            return;
        try {
            socket.send(payload);
            metrics.outgoingMessages++;
            metrics.outgoingBytes += Buffer.byteLength(payload);
        }
        catch (err) {
            console.error("failed to send message: ", err);
        }
    }
    function broadcast(message, excludeId) {
        const payload = JSON.stringify(message);
        for (const client of clients.values()) {
            if (client.id === excludeId)
                continue;
            sendMessage(client.socket, payload);
        }
    }
    function broadcastBinary(payload, excludeId) {
        for (const client of clients.values()) {
            if (client.id === excludeId)
                continue;
            if (client.socket.readyState !== WebSocket.OPEN)
                continue;
            try {
                client.socket.send(payload, { binary: true });
                metrics.outgoingMessages++;
                metrics.outgoingBytes += payload.length;
            }
            catch (err) {
                console.error("Failed to send binary msg: ", err);
            }
        }
    }
    let tickCount = 0;
    function broadcastSnapshot() {
        if (clients.size === 0)
            return;
        const players = Array.from(clients.values(), (client) => client.state);
        const payload = encodeSnapshot(players);
        broadcastBinary(payload);
        tickCount++;
    }
    setInterval(broadcastSnapshot, TICK_INTERVAL);
    setInterval(() => {
        console.log(`Tick rate: ${tickCount}`);
        tickCount = 0;
    }, 1000);
    wss.on("connection", (socket) => {
        const id = `p${nextId++}`;
        const client = {
            id,
            socket,
            state: { id, x: 0, y: 0, z: 0, ry: 0 },
        };
        clients.set(id, client);
        const players = Array.from(clients.values())
            .filter((c) => c.id !== id)
            .map((c) => c.state);
        socket.send(JSON.stringify({
            type: "welcome",
            id,
            players,
        }));
        broadcast({
            type: "join",
            player: client.state,
        }, id);
        socket.on("message", (raw, isBinary) => {
            metrics.incomingMessages++;
            if (isBinary) {
                const buffer = Buffer.isBuffer(raw)
                    ? raw
                    : Array.isArray(raw)
                        ? Buffer.concat(raw)
                        : Buffer.from(raw);
                metrics.incomingBytes += buffer.length;
                const input = decodeInput(buffer);
                if (!input)
                    return;
                client.state.x = input.x;
                client.state.y = input.y;
                client.state.z = input.z;
                client.state.ry = input.ry;
                // const payload = encodeUpdate(client.state.id, client.state);
                // broadcastBinary(payload, client.state.id);
                return;
            }
            metrics.incomingBytes += Buffer.byteLength(raw.toString());
            let msg;
            try {
                msg = JSON.parse(raw.toString());
            }
            catch {
                return;
            }
            if (msg.type !== "input")
                return;
            const { x, y, z, ry } = msg;
            if (![x, y, z, ry].every(Number.isFinite))
                return;
            client.state.x = x;
            client.state.y = y;
            client.state.z = z;
            client.state.ry = ry;
            broadcast({
                type: "update",
                player: client.state,
            }, id);
        });
        socket.on("close", () => {
            clients.delete(id);
            broadcast({
                type: "leave",
                id,
            });
        });
        socket.on("error", (err) => {
            console.error(`Socket error for ${id}:`, err);
        });
        console.log(`${id} connected. Players: ${clients.size}`);
    });
    let lastReport = process.hrtime.bigint();
    setInterval(() => {
        const now = process.hrtime.bigint();
        const elapsed = Number(now - lastReport) / 1_000_000_000;
        lastReport = now;
        const incomingMsgPerSec = metrics.incomingMessages / elapsed;
        const outgoingMsgPerSec = metrics.outgoingMessages / elapsed;
        const incomingBytesPerSec = metrics.incomingBytes / elapsed;
        const outgoingBytesPerSec = metrics.outgoingBytes / elapsed;
        const p99Delay = eventLoopDelay.percentile(99) / 1e6;
        const maxDelay = eventLoopDelay.max / 1e6;
        console.log("\n================SERVER METRICS ============");
        console.log(`Process ID: ${process.pid}`);
        console.log(`Connected clients: ${clients.size}`);
        console.log(`Incoming: ${incomingMsgPerSec.toFixed(0)} msg/s | ` +
            `${(incomingBytesPerSec / 1024).toFixed(2)} KB/s`);
        console.log(`Outgoing: ${outgoingMsgPerSec.toFixed(0)} msg/s | ` +
            `${(outgoingBytesPerSec / 1024).toFixed(2)} KB/s`);
        console.log(`Event loop delay p99: ${p99Delay.toFixed(2)} ms`);
        console.log(`Event loop delay max: ${maxDelay.toFixed(2)} ms`);
        console.log("==========================");
        metrics.incomingMessages = 0;
        metrics.outgoingMessages = 0;
        metrics.incomingBytes = 0;
        metrics.outgoingBytes = 0;
        eventLoopDelay.reset();
    }, 1000);
}
