export async function startMicrophone(): Promise<MediaStream> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
    video: false,
  });
  return stream;
}
export function stopMicrophone(stream: MediaStream): void {
  stream.getTracks().forEach((track) => {
    track.stop();
  });
}
