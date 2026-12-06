export async function handleIncomingControlStreams(
  session: WebTransport,
  setPlayerId: (value: string) => void,
  removeRemotePlayer: (value: string) => void,
  setPlayerName: (id: string, username: string) => void,
): Promise<string> {
  let resolveWelcome!: (id: string) => void;
  const welcomePromise = new Promise<string>((resolve) => {
    resolveWelcome = resolve;
  });
  void (async () => {
    for await (const stream of session.incomingUnidirectionalStreams) {
      handleControlStream(
        stream,
        setPlayerId,
        removeRemotePlayer,
        setPlayerName,
        resolveWelcome,
      );
    }
  })();

  return welcomePromise;
}
async function handleControlStream(
  stream: ReadableStream<Uint8Array>,
  setPlayerId: (value: string) => void,
  removeRemotePlayer: (value: string) => void,
  setPlayerName: (id: string, username: string) => void,
  resolveWelcome: (value: string) => void,
) {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const messages = buffer.split("\n");
      buffer = messages.pop() ?? "";
      for (const message of messages) {
        if (!message) continue;
        const data = JSON.parse(message);
        handleControlMessage(
          data,
          setPlayerId,
          removeRemotePlayer,
          setPlayerName,
          resolveWelcome,
        );
      }
    }
    buffer += decoder.decode();
    if (buffer.trim())
      handleControlMessage(
        JSON.parse(buffer),
        setPlayerId,
        removeRemotePlayer,
        setPlayerName,
        resolveWelcome,
      );
  } catch (err) {
    console.log("control stream error: ", err);
  } finally {
    reader.releaseLock();
  }
}
function handleControlMessage(
  message: any,
  setPlayerId: (value: string) => void,
  removeRemotePlayer: (value: string) => void,
  setPlayerName: (id: string, username: string) => void,
  resolveWelcome: (value: string) => void,
) {
  switch (message.type) {
    case "welcome":
      setPlayerId(message.id);
      for (const player of message.players ?? []) {
        setPlayerName(player.id, player.username);
      }
      resolveWelcome(message.id);
      console.log("welcome");
      break;
    case "join":
      setPlayerName(message.player.id, message.player.username);
      break;
    case "leave":
      removeRemotePlayer(message.id);
      break;
  }
}
