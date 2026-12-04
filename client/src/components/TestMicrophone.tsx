import { useState } from "react";
import { startMicrophone, stopMicrophone } from "../audio/microphone";

export function MicrophoneTest() {
  const [stream, setStream] = useState<MediaStream | null>(null);

  async function toggleMicrophone() {
    if (stream) {
      stopMicrophone(stream);
      setStream(null);
      return;
    }
    try {
      const mic = await startMicrophone();
      setStream(mic);
    } catch (error) {
      console.error("Microphone access failed:", error);
    }
  }
  return (
    <button className="bg-white" onClick={toggleMicrophone}>
      {stream ? "Stop microphone" : "Start microphone"};
    </button>
  );
}
