import React, { useEffect, useRef } from "react";
import { ConnectionStatus } from "../types/realtime";

interface AudioVisualizerProps {
  status: ConnectionStatus;
  micLevel: number;
  isMuted: boolean;
  isSpeechDetected: boolean;
}

export const AudioVisualizer: React.FC<AudioVisualizerProps> = ({
  status,
  micLevel,
  isMuted,
  isSpeechDetected,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const levelRef = useRef(micLevel);
  const statusRef = useRef(status);
  const speechRef = useRef(isSpeechDetected);
  const mutedRef = useRef(isMuted);

  levelRef.current = micLevel;
  statusRef.current = status;
  speechRef.current = isSpeechDetected;
  mutedRef.current = isMuted;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let animId = 0;
    let smoothedLevel = 0;
    let phase = 0;

    const render = () => {
      const dpr = window.devicePixelRatio || 1;
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
        canvas.width = width * dpr;
        canvas.height = height * dpr;
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);

      const targetLevel =
        statusRef.current === "connected" && !mutedRef.current
          ? levelRef.current
          : 0;
      smoothedLevel += (targetLevel - smoothedLevel) * 0.18;
      phase += 0.03 + smoothedLevel * 0.08;

      const cx = width / 2;
      const cy = height / 2;
      const baseRadius = Math.min(width, height) * 0.27;
      const dynamicRadius = baseRadius + smoothedLevel * 22;

      // Ambient radial glow
      let primaryColor = "99, 102, 241"; // Indigo
      let secondaryColor = "34, 211, 238"; // Cyan
      if (statusRef.current === "connected") {
        primaryColor = speechRef.current ? "16, 185, 129" : "99, 102, 241";
        secondaryColor = speechRef.current ? "34, 211, 238" : "16, 185, 129";
      } else if (statusRef.current === "error") {
        primaryColor = "244, 63, 94";
        secondaryColor = "251, 113, 133";
      } else if (statusRef.current === "disconnected") {
        primaryColor = "113, 113, 122";
        secondaryColor = "82, 82, 91";
      }

      const glow = ctx.createRadialGradient(
        cx,
        cy,
        dynamicRadius * 0.2,
        cx,
        cy,
        dynamicRadius * 1.9
      );
      glow.addColorStop(0, `rgba(${primaryColor}, ${0.28 + smoothedLevel * 0.3})`);
      glow.addColorStop(0.55, `rgba(${secondaryColor}, 0.08)`);
      glow.addColorStop(1, "rgba(9, 9, 11, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, dynamicRadius * 1.9, 0, Math.PI * 2);
      ctx.fill();

      // Organic multi-ring waveform orb
      const points = 72;
      for (let ring = 0; ring < 2; ring++) {
        ctx.beginPath();
        for (let i = 0; i <= points; i++) {
          const angle = (i / points) * Math.PI * 2;
          const wave =
            Math.sin(angle * 4 + phase + ring * 1.4) *
              (2.5 + smoothedLevel * 14) +
            Math.cos(angle * 7 - phase * 1.3) * (1.2 + smoothedLevel * 8);
          const r = dynamicRadius + ring * 10 + wave;
          const x = cx + Math.cos(angle) * r;
          const y = cy + Math.sin(angle) * r;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.strokeStyle =
          ring === 0
            ? `rgba(${primaryColor}, ${statusRef.current === "connected" ? 0.9 : 0.45})`
            : `rgba(${secondaryColor}, ${statusRef.current === "connected" ? 0.5 : 0.25})`;
        ctx.lineWidth = ring === 0 ? 2 : 1.25;
        ctx.stroke();
      }

      // Inner core
      const coreGrad = ctx.createRadialGradient(
        cx - dynamicRadius * 0.2,
        cy - dynamicRadius * 0.2,
        4,
        cx,
        cy,
        dynamicRadius * 0.72
      );
      coreGrad.addColorStop(0, `rgba(${secondaryColor}, 0.35)`);
      coreGrad.addColorStop(1, `rgba(${primaryColor}, 0.08)`);
      ctx.fillStyle = coreGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, dynamicRadius * 0.72, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(animId);
  }, []);

  const stateLabel =
    status === "connected"
      ? isMuted
        ? "Muted"
        : isSpeechDetected
          ? "Speech Detected"
          : "Listening..."
      : status === "connecting"
        ? "Handshaking..."
        : status === "error"
          ? "Connection Error"
          : "Standby";

  return (
    <div className="visualizer-card">
      <canvas ref={canvasRef} className="visualizer-canvas" />
      <div className="visualizer-label">
        <span className={`status-dot status-${status}`} />
        <span>{stateLabel}</span>
      </div>
    </div>
  );
};
