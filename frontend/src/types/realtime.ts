export type ConnectionStatus =
  | "disconnected"
  | "connecting"
  | "connected"
  | "error";

export type SessionMode = "transcription" | "translate" | "assistant";

export interface TranscriptItem {
  id: string;
  role: "user" | "assistant" | "system";
  text: string;
  isFinal: boolean;
  timestamp: string;
}

export interface RawEventLog {
  id: string;
  direction: "in" | "out";
  type: string;
  payload: unknown;
  timestamp: string;
}

export interface JwtInfo {
  validFormat: boolean;
  email?: string;
  name?: string;
  sub?: string;
  exp?: number;
  isExpired?: boolean;
  expiresAtLabel?: string;
}

export interface RealtimeConfig {
  token: string;
  model: string;
  mode: SessionMode;
  transcriptionModel: string;
  inputLanguage: string;
  targetLanguage: string;
  backendWsUrl: string;
}
