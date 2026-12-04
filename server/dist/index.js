import { existsSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { env } from "./env.js";
import { attachUser, sessionMiddleware } from "./auth/session.js";
import { authRouter } from "./auth/routes.js";
import { playRouter } from "./play/routes.js";
import { friendsRouter } from "./friends/routes.js";
import { closeFriendStreams } from "./friends/events.js";
import { pool } from "./db/pool.js";
import { startWebTransportServer } from "./network/webtransport.js";
const app = express();
app.disable("x-powered-by");
if (env.isProduction) {
    // Behind a reverse proxy, so rate limiting sees real client addresses.
    app.set("trust proxy", 1);
}
app.use(express.json({ limit: "16kb" }));
app.use(sessionMiddleware);
app.use("/api", attachUser);
app.use("/api/auth", authRouter);
app.use("/api/play", playRouter);
app.use("/api/friends", friendsRouter);
app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
});
const clientDist = fileURLToPath(new URL("../../client/dist", import.meta.url));
const clientIndex = path.join(clientDist, "index.html");
const servesClient = env.isProduction && existsSync(clientIndex);
if (servesClient) {
    app.use(express.static(clientDist));
    // SPA fallback for client-side routes. Registered before the 404 handler.
    app.use((req, res, next) => {
        if (req.method !== "GET" || req.path.startsWith("/api/")) {
            next();
            return;
        }
        res.sendFile(clientIndex);
    });
}
else {
    app.get("/", (_req, res) => {
        res.send("Game server running");
    });
}
app.use((_req, res) => {
    res.status(404).json({ error: "Not found." });
});
const errorHandler = (error, _req, res, _next) => {
    const type = typeof error === "object" && error !== null
        ? error.type
        : undefined;
    if (type === "entity.parse.failed") {
        res.status(400).json({ error: "Invalid JSON body." });
        return;
    }
    if (type === "entity.too.large") {
        res.status(413).json({ error: "Request body too large." });
        return;
    }
    console.error("Unhandled request error:", error);
    if (res.headersSent)
        return;
    res.status(500).json({ error: "Something went wrong." });
};
app.use(errorHandler);
const server = createServer(app);
startWebTransportServer().catch((error) => {
    console.error("Failed to start WebTransport:", error);
});
server.listen(env.port, () => {
    console.log(`HTTP server listening on port ${env.port}`);
});
let shuttingDown = false;
async function shutdown(signal) {
    if (shuttingDown)
        return;
    shuttingDown = true;
    console.log(`${signal} received, shutting down.`);
    closeFriendStreams();
    server.close();
    await pool.end().catch((error) => {
        console.error("Failed to close the database pool:", error);
    });
    process.exit(0);
}
process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
