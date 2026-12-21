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
  type: "nemo_ctc" | "nemo_transducer" | "auto_lid";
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
  cycleOfflineLanguage(): void;
  switchOfflineLanguage(langCode: string): void;
  copyToClipboard(text: string): void;
  getOfflineModels(): Promise<OfflineModelInfo[]>;
  downloadOfflineModel(modelId: string): Promise<boolean>;
  deleteOfflineModel(modelId: string): Promise<boolean>;
  getAppVersion(): Promise<{ versionName: string; versionCode: number }>;
  enqueueApkDownload(
    url: string,
    fileName: string,
    title: string,
    description: string
  ): Promise<number>;
  queryApkDownload(downloadId: number): Promise<{
    downloadId: number;
    status: "pending" | "downloading" | "paused" | "completed" | "failed" | "unknown";
    bytesDownloaded: number;
    totalBytes: number;
    reason?: string | null;
    localUri?: string | null;
    canInstall: boolean;
  }>;
  cancelApkDownload(downloadId: number): Promise<boolean>;
  installDownloadedApk(downloadId: number): Promise<string>;
  canInstallPackages(): Promise<boolean>;
  openInstallPermissionSettings(): Promise<boolean>;
  saveApkUpdateJob(json: string | null): Promise<boolean>;
  loadApkUpdateJob(): Promise<string | null>;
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
        offlineModelId: "parakeet-en",
        offlineThreads: 4,
        offlineVadSilenceMs: 500,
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
  cycleOfflineLanguage() {
    NativeBridge?.cycleOfflineLanguage();
  },
  switchOfflineLanguage(langCode: string) {
    NativeBridge?.switchOfflineLanguage(langCode);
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
  async getAppVersion(): Promise<{ versionName: string; versionCode: number }> {
    if (!NativeBridge?.getAppVersion) {
      return { versionName: "1.0", versionCode: 1 };
    }
    return NativeBridge.getAppVersion();
  },
  async enqueueApkDownload(
    url: string,
    fileName: string,
    title: string,
    description: string
  ): Promise<number> {
    if (!NativeBridge?.enqueueApkDownload) {
      throw new Error("Native APK updater is unavailable");
    }
    return NativeBridge.enqueueApkDownload(url, fileName, title, description);
  },
  async queryApkDownload(downloadId: number): Promise<{
    downloadId: number;
    status: "pending" | "downloading" | "paused" | "completed" | "failed" | "unknown";
    bytesDownloaded: number;
    totalBytes: number;
    reason?: string | null;
    localUri?: string | null;
    canInstall: boolean;
  }> {
    if (!NativeBridge?.queryApkDownload) {
      return {
        downloadId,
        status: "unknown",
        bytesDownloaded: 0,
        totalBytes: 0,
        canInstall: false,
      };
    }
    return NativeBridge.queryApkDownload(downloadId);
  },
  async cancelApkDownload(downloadId: number): Promise<boolean> {
    if (!NativeBridge?.cancelApkDownload) return false;
    return NativeBridge.cancelApkDownload(downloadId);
  },
  async installDownloadedApk(downloadId: number): Promise<string> {
    if (!NativeBridge?.installDownloadedApk) return "unsupported";
    return NativeBridge.installDownloadedApk(downloadId);
  },
  async canInstallPackages(): Promise<boolean> {
    if (!NativeBridge?.canInstallPackages) return false;
    return NativeBridge.canInstallPackages();
  },
  async openInstallPermissionSettings(): Promise<boolean> {
    if (!NativeBridge?.openInstallPermissionSettings) return false;
    return NativeBridge.openInstallPermissionSettings();
  },
  async saveApkUpdateJob(json: string | null): Promise<void> {
    if (!NativeBridge?.saveApkUpdateJob) return;
    await NativeBridge.saveApkUpdateJob(json);
  },
  async loadApkUpdateJob(): Promise<string | null> {
    if (!NativeBridge?.loadApkUpdateJob) return null;
    return NativeBridge.loadApkUpdateJob();
  },
};
