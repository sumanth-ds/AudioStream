import { useCallback, useEffect, useRef, useState } from "react";
import {
  ConnectionStatus,
  RawEventLog,
  RealtimeConfig,
  TranscriptItem,
} from "../types/realtime";

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToInt16Array(base64: string): Int16Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Int16Array(bytes.buffer);
}

function nowTimeLabel(): string {
  return new Date().toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function useRealtimeAudio() {
  const [status, setStatus] = useState<ConnectionStatus>("disconnected");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [isSpeechDetected, setIsSpeechDetected] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [transcripts, setTranscripts] = useState<TranscriptItem[]>([]);
  const [events, setEvents] = useState<RawEventLog[]>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const workletNodeRef = useRef<AudioWorkletNode | null>(null);
  const isMutedRef = useRef(false);
  const configRef = useRef<RealtimeConfig | null>(null);
  const nextPlaybackTimeRef = useRef<number>(0);

  const pushEvent = useCallback(
    (direction: "in" | "out", type: string, payload: unknown) => {
      // Avoid flooding the event log with every 100ms audio chunk
      if (
        type === "input_audio_buffer.append" ||
        type === "response.audio.delta" ||
        type === "response.output_audio.delta"
      ) {
        return;
      }
      setEvents((prev) => [
        ...prev.slice(-149),
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          direction,
          type,
          payload,
          timestamp: nowTimeLabel(),
        },
      ]);
    },
    []
  );

  const appendSystemMessage = useCallback((text: string) => {
    setTranscripts((prev) => [
      ...prev,
      {
        id: `sys-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        role: "system",
        text,
        isFinal: true,
        timestamp: nowTimeLabel(),
      },
    ]);
  }, []);

  const upsertTranscript = useCallback(
    (
      id: string,
      role: "user" | "assistant",
      deltaOrFull: string,
      isDelta: boolean,
      isFinal: boolean
    ) => {
      setTranscripts((prev) => {
        const idx = prev.findIndex((item) => item.id === id);
        if (idx === -1) {
          return [
            ...prev,
            {
              id,
              role,
              text: deltaOrFull,
              isFinal,
              timestamp: nowTimeLabel(),
            },
          ];
        }
        const updated = [...prev];
        const existing = updated[idx];
        updated[idx] = {
          ...existing,
          text: isDelta ? existing.text + deltaOrFull : deltaOrFull,
          isFinal,
        };
        return updated;
      });
    },
    []
  );

  const cleanupAudio = useCallback(async () => {
    if (workletNodeRef.current) {
      workletNodeRef.current.disconnect();
      workletNodeRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
    if (audioCtxRef.current) {
      try {
        await audioCtxRef.current.close();
      } catch {
        // ignore close errors
      }
      audioCtxRef.current = null;
    }
    nextPlaybackTimeRef.current = 0;
    setMicLevel(0);
    setIsSpeechDetected(false);
  }, []);

  const disconnect = useCallback(async () => {
    if (wsRef.current) {
      try {
        wsRef.current.close(1000, "User disconnected");
      } catch {
        // ignore
      }
      wsRef.current = null;
    }
    await cleanupAudio();
    setStatus("disconnected");
  }, [cleanupAudio]);

  const sendJson = useCallback(
    (payload: Record<string, unknown>) => {
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) return;
      ws.send(JSON.stringify(payload));
      pushEvent("out", String(payload.type ?? "unknown"), payload);
    },
    [pushEvent]
  );

  const playPcm16Audio = useCallback((base64Audio: string) => {
    const ctx = audioCtxRef.current;
    if (!ctx) return;

    const pcm16 = base64ToInt16Array(base64Audio);
    const float32 = new Float32Array(pcm16.length);
    for (let i = 0; i < pcm16.length; i++) {
      float32[i] = pcm16[i] / 32768;
    }

    const audioBuffer = ctx.createBuffer(1, float32.length, 24000);
    audioBuffer.copyToChannel(float32, 0);

    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(ctx.destination);

    const now = ctx.currentTime;
    const startTime = Math.max(now, nextPlaybackTimeRef.current);
    source.start(startTime);
    nextPlaybackTimeRef.current = startTime + audioBuffer.duration;
  }, []);

  const startMicrophonePipeline = useCallback(async () => {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
    mediaStreamRef.current = stream;

    const audioCtx = new AudioContext();
    audioCtxRef.current = audioCtx;
    if (audioCtx.state === "suspended") {
      await audioCtx.resume();
    }

    await audioCtx.audioWorklet.addModule("/audio-processor.js");

    const source = audioCtx.createMediaStreamSource(stream);
    const workletNode = new AudioWorkletNode(audioCtx, "pcm24k-processor");
    workletNodeRef.current = workletNode;

    workletNode.port.onmessage = (event: MessageEvent<{ pcm16: ArrayBuffer; rms: number }>) => {
      const { pcm16, rms } = event.data;
      if (isMutedRef.current) {
        setMicLevel(0);
        return;
      }
      setMicLevel(Math.min(1, rms * 6));
      const base64 = arrayBufferToBase64(pcm16);
      sendJson({
        type: "input_audio_buffer.append",
        audio: base64,
      });
    };

    source.connect(workletNode);
    // Keep worklet graph active without routing mic back to speakers
    const silentGain = audioCtx.createGain();
    silentGain.gain.value = 0;
    workletNode.connect(silentGain);
    silentGain.connect(audioCtx.destination);
  }, [sendJson]);

  const handleServerEvent = useCallback(
    (msg: Record<string, unknown>) => {
      const type = String(msg.type ?? "");
      pushEvent("in", type, msg);

      switch (type) {
        case "proxy.connected": {
          setStatus("connected");
          appendSystemMessage(
            `Connected to ${String(msg.model ?? "gpt-realtime-2.1")}. Microphone live.`
          );
          break;
        }

        case "session.created": {
          const cfg = configRef.current;
          const mode = cfg?.mode ?? "transcription";
          const isTranscriptionOnly = mode === "transcription";
          const isTranslate = mode === "translate";
          const transcriptionCfg: Record<string, unknown> = {
            model: cfg?.transcriptionModel || "gpt-4o-transcribe",
          };
          if (cfg?.inputLanguage && cfg.inputLanguage !== "auto") {
            transcriptionCfg.language = cfg.inputLanguage;
          }

          const sessionPayload: Record<string, unknown> = {
            type: "realtime",
            output_modalities: mode === "assistant" ? ["audio"] : ["text"],
            audio: {
              input: {
                format: {
                  type: "audio/pcm",
                  rate: 24000,
                },
                transcription: transcriptionCfg,
                turn_detection: {
                  type: "server_vad",
                  threshold: 0.5,
                  prefix_padding_ms: 300,
                  silence_duration_ms: 500,
                  create_response: !isTranscriptionOnly,
                },
              },
              output: {
                format: {
                  type: "audio/pcm",
                  rate: 24000,
                },
                voice: "marin",
              },
            },
          };

          if (isTranslate) {
            const targetLang = cfg?.targetLanguage || "English";
            sessionPayload.instructions = `You are a real-time translator. Listen to the user's speech in any language and output ONLY the accurate ${targetLang} translation. Do not answer questions, add commentary, or repeat the original text.`;
          }

          sendJson({
            type: "session.update",
            session: sessionPayload,
          });
          break;
        }

        case "input_audio_buffer.speech_started": {
          setIsSpeechDetected(true);
          break;
        }

        case "input_audio_buffer.speech_stopped": {
          setIsSpeechDetected(false);
          break;
        }

        case "conversation.item.input_audio_transcription.delta": {
          const itemId = String(msg.item_id ?? `user-${Date.now()}`);
          const delta = String(msg.delta ?? "");
          if (delta) {
            upsertTranscript(itemId, "user", delta, true, false);
          }
          break;
        }

        case "conversation.item.input_audio_transcription.completed": {
          const itemId = String(msg.item_id ?? `user-${Date.now()}`);
          const transcript = String(msg.transcript ?? "").trim();
          if (transcript) {
            upsertTranscript(itemId, "user", transcript, false, true);
          }
          break;
        }

        case "response.output_audio_transcript.delta":
        case "response.audio_transcript.delta":
        case "response.output_text.delta":
        case "response.text.delta": {
          const itemId = String(
            msg.item_id ?? msg.response_id ?? `assistant-${Date.now()}`
          );
          const delta = String(msg.delta ?? "");
          if (delta) {
            upsertTranscript(itemId, "assistant", delta, true, false);
          }
          break;
        }

        case "response.output_audio_transcript.done":
        case "response.audio_transcript.done":
        case "response.output_text.done":
        case "response.text.done": {
          const itemId = String(
            msg.item_id ?? msg.response_id ?? `assistant-${Date.now()}`
          );
          const text = String(msg.transcript ?? msg.text ?? "").trim();
          if (text) {
            upsertTranscript(itemId, "assistant", text, false, true);
          }
          break;
        }

        case "response.output_audio.delta":
        case "response.audio.delta": {
          if (configRef.current?.mode === "assistant" && typeof msg.delta === "string") {
            playPcm16Audio(msg.delta);
          }
          break;
        }

        case "error": {
          const errObj = msg.error as Record<string, unknown> | undefined;
          const errMsg =
            (typeof errObj?.message === "string" ? errObj.message : undefined) ??
            "Realtime API returned an error.";
          setErrorMessage(errMsg);
          setStatus("error");
          appendSystemMessage(`Error: ${errMsg}`);
          break;
        }

        default:
          break;
      }
    },
    [appendSystemMessage, playPcm16Audio, pushEvent, sendJson, upsertTranscript]
  );

  const connect = useCallback(
    async (config: RealtimeConfig) => {
      if (!config.token.trim()) {
        setErrorMessage("Please enter a JWT token before connecting.");
        setStatus("error");
        return;
      }

      await disconnect();
      configRef.current = config;
      setErrorMessage(null);
      setStatus("connecting");

      try {
        await startMicrophonePipeline();
      } catch (err) {
        const message =
          err instanceof Error
            ? `Microphone access failed: ${err.message}`
            : "Microphone access denied.";
        setErrorMessage(message);
        setStatus("error");
        await cleanupAudio();
        return;
      }

      const ws = new WebSocket(config.backendWsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: "auth",
            token: config.token,
            model: config.model,
          })
        );
        pushEvent("out", "auth", { model: config.model, token: "[REDACTED]" });
      };

      ws.onmessage = (event) => {
        if (typeof event.data !== "string") return;
        try {
          const parsed = JSON.parse(event.data) as Record<string, unknown>;
          handleServerEvent(parsed);
        } catch {
          // ignore non-JSON frames
        }
      };

      ws.onerror = () => {
        setErrorMessage(
          "WebSocket error. Ensure the FastAPI backend is running on port 8001."
        );
        setStatus("error");
      };

      ws.onclose = (ev) => {
        wsRef.current = null;
        void cleanupAudio();
        setStatus((prev) => {
          if (prev === "error") return "error";
          return "disconnected";
        });
        if (ev.code !== 1000 && ev.reason) {
          appendSystemMessage(`Disconnected (${ev.code}): ${ev.reason}`);
        }
      };
    },
    [
      appendSystemMessage,
      cleanupAudio,
      disconnect,
      handleServerEvent,
      pushEvent,
      startMicrophonePipeline,
    ]
  );

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      isMutedRef.current = next;
      return next;
    });
  }, []);

  const clearTranscripts = useCallback(() => {
    setTranscripts([]);
  }, []);

  const clearEvents = useCallback(() => {
    setEvents([]);
  }, []);

  useEffect(() => {
    return () => {
      void disconnect();
    };
  }, [disconnect]);

  return {
    status,
    errorMessage,
    isMuted,
    isSpeechDetected,
    micLevel,
    transcripts,
    events,
    connect,
    disconnect,
    toggleMute,
    clearTranscripts,
    clearEvents,
  };
}
