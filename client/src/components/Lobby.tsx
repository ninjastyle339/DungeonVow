import { useRef, useState } from "react";
import { useAshenVowViewer } from "../hooks/useAshenVowViewer";

export default function Lobby() {
  const containerRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const noticeRef = useRef<HTMLDivElement>(null);
  const statusRef = useRef<HTMLDivElement>(null);

  const [crowd, setCrowd] = useState(false);
  const [routes, setRoutes] = useState(false);
  const [collision, setCollision] = useState(false);

  const { progress, error, api } = useAshenVowViewer({
    containerRef,
    tipRef,
    noticeRef,
    statusRef,
    assetsBaseURL: "/assets/",
  });

  const ready = api !== null;

  return (
    <div className="relative w-full h-screen overflow-hidden bg-[#151b20]">
      <div ref={containerRef} className="absolute inset-0" />

      {/* Toolbar */}
      <div className="absolute top-3 left-3 flex gap-2 z-10">
        <button disabled={!ready} onClick={() => api?.overview()}>
          Overview
        </button>
        <button disabled={!ready} onClick={() => api?.startWalk()}>
          Walk
        </button>
        <button disabled={!ready} onClick={() => api?.topDown()}>
          Top
        </button>
        <label>
          <input
            type="checkbox"
            disabled={!ready}
            checked={crowd}
            onChange={(e) => {
              setCrowd(e.target.checked);
              api?.setCrowdVisible(e.target.checked);
            }}
          />
          Crowd
        </label>
        <label>
          <input
            type="checkbox"
            disabled={!ready}
            checked={routes}
            onChange={(e) => {
              setRoutes(e.target.checked);
              api?.setRoutesVisible(e.target.checked);
            }}
          />
          Routes
        </label>
        <label>
          <input
            type="checkbox"
            disabled={!ready}
            checked={collision}
            onChange={(e) => {
              setCollision(e.target.checked);
              api?.setCollisionVisible(e.target.checked);
            }}
          />
          Collision
        </label>
      </div>

      {/* Crosshair (pointer-lock) */}
      <div
        ref={tipRef}
        className="absolute bottom-4 left-1/2 -translate-x-1/2 px-3 py-1 text-sm text-white/80 z-10 pointer-events-none"
      />

      {/* Interaction notice */}
      <div
        ref={noticeRef}
        style={{ display: "none" }}
        className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 bg-black/70 text-white p-4 rounded whitespace-pre-wrap max-w-md z-20"
      />

      {/* Status */}
      <div
        ref={statusRef}
        className="absolute bottom-3 right-3 text-xs text-white/60 whitespace-pre text-right z-10 pointer-events-none"
      />

      {/* Loading / error */}
      {!ready && !error && (
        <div className="absolute inset-0 grid place-items-center text-white z-30">
          Opening the sanctuary… {progress}%
        </div>
      )}
      {error && (
        <div className="absolute inset-0 grid place-items-center text-red-300 p-8 text-center z-30">
          Unable to load the viewer. {error}
        </div>
      )}
    </div>
  );
}
