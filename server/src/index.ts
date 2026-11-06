import express from "express";
import { createServer } from "node:http";
import { initializeWebSocket } from "./network/websocket";

const app = express();
const server = createServer(app);
const PORT = 3000;

initializeWebSocket(server);

app.get("/", (_req, res) => {
  res.send("Game server running");
});

server.listen(PORT, () => {
  console.log(`HTTP server listening on port ${PORT}`);
});
