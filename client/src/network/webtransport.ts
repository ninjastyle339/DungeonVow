// Production: the game server runs on UDP 4443 of the same host as the site.
// Development: the loopback server.
const WEBTRANSPORT_URL = import.meta.env.DEV
  ? "https://127.0.0.1:4443/wt"
  : `https://${location.hostname}:4443/wt`;


const CERT_HASH = import.meta.env.DEV
  ? "6E:E6:15:B3:A2:5E:22:B6:C1:1A:68:EF:71:8B:E7:AF:B4:0B:EB:5A:60:BC:8B:E6:03:31:A3:DE:C7:3B:01:22"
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
