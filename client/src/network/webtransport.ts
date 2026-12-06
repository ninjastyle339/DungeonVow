// Production: the game server runs on UDP 4443 of the same host as the site.
// Development: the loopback server.
const WEBTRANSPORT_URL = import.meta.env.DEV
  ? "https://127.0.0.1:4443/wt"
  : `https://${location.hostname}:4443/wt`;


const CERT_HASH = import.meta.env.DEV
  ? "87:3B:F1:DB:55:8B:96:A0:43:C5:09:AF:9A:66:46:D4:32:8A:FE:DB:4D:E4:39:8C:86:45:85:D9:AF:D9:B2:5A"
  : "";

function transportOptions(): WebTransportOptions {
  if (!CERT_HASH) return {};
  const value = Uint8Array.from(CERT_HASH.split(":"), (h) => parseInt(h, 16));
  return { serverCertificateHashes: [{ algorithm: "sha-256", value }] };
}
export async function connectWebTransport(
  ticket: string,
): Promise<WebTransport> {
  if (!("WebTransport" in window)) {
    throw new Error("WebTransport is not supported by this browser");
  }
  console.log("Connecting to WebTransport server...");
  
  const url = `${WEBTRANSPORT_URL}?ticket=${encodeURIComponent(ticket)}`;
  const transport = new WebTransport(url, transportOptions());
  try {
    await transport.ready;
    console.log("WebTransport connection established");
    transport.closed
      .then(() => console.log("WebTransport connected closed"))
      .catch((error) =>
        console.error("Webtransport connection error: ", error),
      );
    return transport;
  } catch (err) {
    console.error("Failed to establish WebTransport connection: ", err);
    if (err instanceof WebTransportError) {
      console.error("Source:", err.source);
      console.error("Stream error:", err.streamErrorCode);
    }
    throw err;
  }
}
export async function testDatagramEcho(transport: WebTransport) {
  const writer = transport.datagrams.writable.getWriter();
  const reader = transport.datagrams.readable.getReader();

  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  try {
    const message = `Hello server! ${Date.now()}`;
    const responsePromise = reader.read();
    await writer.write(encoder.encode(message));
    const { value, done } = await responsePromise;
    if (done) {
      throw new Error("Datagram stream closed");
    }
    console.log("Sent: ", message);
    console.log("Received: ", decoder.decode(value));
  } finally {
    reader.releaseLock();
    writer.releaseLock();
  }
}
