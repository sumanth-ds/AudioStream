import {
  NativeEventEmitter,
  NativeModules,
  PermissionsAndroid,
  Platform,
} from "react-native";

export type SessionMode = "transcription" | "translate" | "assistant";
export type SttEngine = "online" | "offline";
export type ConnectionStatus =
  | "disconnected"
  | "connecting"
  | "connected"
  | "error";

export interface OfflineModelInfo {
  id: string;
  name: string;
  language: string;
  type: "nemo_ctc" | "whisper";
  approxSizeMb: number;
  isDownloaded: boolean;
  downloadedSizeMb: number;
}

export interface DictationConfig {
  token: string;
  model: string;
  mode: SessionMode;
  transcriptionModel: string;
  inputLanguage: string;
  targetLanguage: string;
  sttEngine: SttEngine;
  offlineModelId: string;
  offlineThreads: number;
  offlineVadSilenceMs: number;
}

export interface PermissionStatus {
  microphone: boolean;
  notifications: boolean;
  overlay: boolean;
  accessibility: boolean;
}

export interface TranscriptItem {
  id: string;
  role: "user" | "assistant" | "system";
  text: string;
  isFinal: boolean;
}

export interface RawEventLog {
  id: string;
  direction: "in" | "out";
  type: string;
  timestamp: string;
}

interface NativeAudioStreamInterface {
  saveConfig(config: DictationConfig): void;
  loadConfig(): Promise<DictationConfig>;
  getPermissionStatus(): Promise<PermissionStatus>;
  openOverlaySettings(): void;
  openAccessibilitySettings(): void;
  showFloatingOrb(): void;
  hideFloatingOrb(): void;
  startDictation(): void;
  stopDictation(): void;
  setMuted(muted: boolean): void;
  copyToClipboard(text: string): void;
  getOfflineModels(): Promise<OfflineModelInfo[]>;
  downloadOfflineModel(modelId: string): Promise<boolean>;
  deleteOfflineModel(modelId: string): Promise<boolean>;
}

const NativeBridge = NativeModules.AudioStreamNative as
  | NativeAudioStreamInterface
  | undefined;

export const audioStreamEvents = NativeBridge
  ? new NativeEventEmitter(NativeModules.AudioStreamNative)
  : null;

export async function requestMicrophonePermission(): Promise<boolean> {
  if (Platform.OS !== "android") return true;
  const micResult = await PermissionsAndroid.request(
    PermissionsAndroid.PERMISSIONS.RECORD_AUDIO
  );
  return micResult === PermissionsAndroid.RESULTS.GRANTED;
}

export async function requestNotificationPermission(): Promise<boolean> {
  if (Platform.OS !== "android" || Number(Platform.Version) < 33) {
    return true;
  }
  const result = await PermissionsAndroid.request(
    PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS
  );
  return result === PermissionsAndroid.RESULTS.GRANTED;
}

export const AudioStreamBridge = {
  saveConfig(config: DictationConfig) {
    NativeBridge?.saveConfig(config);
  },
  async loadConfig(): Promise<DictationConfig> {
    if (!NativeBridge) {
      return {
        token: "",
        model: "gpt-realtime-2.1",
        mode: "translate",
        transcriptionModel: "gpt-4o-transcribe",
        inputLanguage: "auto",
        targetLanguage: "English",
        sttEngine: "online",
        offlineModelId: "en",
        offlineThreads: 4,
        offlineVadSilenceMs: 300,
      };
    }
    return NativeBridge.loadConfig();
  },
  async getPermissionStatus(): Promise<PermissionStatus> {
    if (!NativeBridge) {
      return {
        microphone: false,
        notifications: false,
        overlay: false,
        accessibility: false,
      };
    }
    return NativeBridge.getPermissionStatus();
  },
  openOverlaySettings() {
    NativeBridge?.openOverlaySettings();
  },
  openAccessibilitySettings() {
    NativeBridge?.openAccessibilitySettings();
  },
  showFloatingOrb() {
    NativeBridge?.showFloatingOrb();
  },
  hideFloatingOrb() {
    NativeBridge?.hideFloatingOrb();
  },
  startDictation() {
    NativeBridge?.startDictation();
  },
  stopDictation() {
    NativeBridge?.stopDictation();
  },
  setMuted(muted: boolean) {
    NativeBridge?.setMuted(muted);
  },
  copyToClipboard(text: string) {
    NativeBridge?.copyToClipboard(text);
  },
  async getOfflineModels(): Promise<OfflineModelInfo[]> {
    if (!NativeBridge) return [];
    return NativeBridge.getOfflineModels();
  },
  async downloadOfflineModel(modelId: string): Promise<boolean> {
    if (!NativeBridge) return false;
    return NativeBridge.downloadOfflineModel(modelId);
  },
  async deleteOfflineModel(modelId: string): Promise<boolean> {
    if (!NativeBridge) return false;
    return NativeBridge.deleteOfflineModel(modelId);
  },
};
