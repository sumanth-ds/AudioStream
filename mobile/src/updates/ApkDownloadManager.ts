import { AppState, type AppStateStatus } from "react-native";
import { AudioStreamBridge } from "../native/AudioStreamBridge";
import { getCurrentAppVersion } from "./ReleaseUpdateService";
import {
  buildApkFileName,
  isNewerVersion,
  isTerminalDownloadState,
} from "./releaseUtils";
import type { ApkDownloadJob, ApkInstallOutcome } from "./types";

const POLL_INTERVAL_MS = 750;

export interface StartApkDownloadInput {
  version: string;
  apkName: string;
  downloadUrl: string;
  sizeBytes: number;
}

class ApkDownloadManagerImpl {
  private job: ApkDownloadJob | null = null;
  private listeners = new Set<(job: ApkDownloadJob | null) => void>();
  private hydrated = false;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private pollInFlight = false;
  private appStateSub: { remove: () => void } | null = null;
  private lastSampleAt = 0;
  private lastSampleBytes = 0;

  subscribe(listener: (job: ApkDownloadJob | null) => void): () => void {
    this.listeners.add(listener);
    listener(this.job);
    return () => {
      this.listeners.delete(listener);
    };
  }

  getJob(): ApkDownloadJob | null {
    return this.job;
  }

  private setJob(next: ApkDownloadJob | null) {
    this.job = next;
    this.listeners.forEach((fn) => fn(next));
  }

  async hydrate(): Promise<void> {
    if (this.hydrated) return;
    this.hydrated = true;

    if (!this.appStateSub) {
      this.appStateSub = AppState.addEventListener("change", (state: AppStateStatus) => {
        if (state === "active" && this.job && !isTerminalDownloadState(this.job.status)) {
          void this.refresh();
        }
      });
    }

    try {
      const raw = await AudioStreamBridge.loadApkUpdateJob();
      if (!raw) return;
      const saved = JSON.parse(raw) as ApkDownloadJob;
      if (!saved || typeof saved.version !== "string") return;

      const currentVersion = await getCurrentAppVersion();
      if (saved.status === "completed" && !isNewerVersion(saved.version, currentVersion)) {
        if (saved.downloadId != null) {
          await AudioStreamBridge.cancelApkDownload(saved.downloadId);
        }
        await AudioStreamBridge.saveApkUpdateJob(null);
        return;
      }

      this.setJob(saved);
      if (!isTerminalDownloadState(saved.status) && saved.downloadId != null) {
        this.startPolling();
        await this.refresh();
      }
    } catch {
      // Ignore corrupt persisted job
    }
  }

  async start(input: StartApkDownloadInput): Promise<void> {
    await this.hydrate();
    if (this.job?.downloadId != null) {
      await AudioStreamBridge.cancelApkDownload(this.job.downloadId).catch(() => false);
    }

    const version = input.version.trim();
    const fileName = buildApkFileName(version);
    const now = Date.now();
    this.lastSampleAt = now;
    this.lastSampleBytes = 0;

    const downloadId = await AudioStreamBridge.enqueueApkDownload(
      input.downloadUrl,
      fileName,
      `AudioStream ${version}`,
      "Downloading app update in the background..."
    );

    const job: ApkDownloadJob = {
      id: version,
      version,
      apkName: fileName,
      downloadUrl: input.downloadUrl,
      sizeBytes: Math.max(0, input.sizeBytes || 0),
      downloadId,
      status: "downloading",
      bytesDownloaded: 0,
      totalBytes: Math.max(0, input.sizeBytes || 0),
      speedBytesPerSecond: 0,
      startedAt: now,
      updatedAt: now,
    };

    this.setJob(job);
    await AudioStreamBridge.saveApkUpdateJob(JSON.stringify(job));
    this.startPolling();
  }

  async refresh(): Promise<void> {
    if (this.pollInFlight || !this.job || this.job.downloadId == null) return;
    this.pollInFlight = true;
    try {
      const snap = await AudioStreamBridge.queryApkDownload(this.job.downloadId);
      const now = Date.now();
      const dtSec = Math.max(0.1, (now - this.lastSampleAt) / 1000);
      const deltaBytes = Math.max(0, snap.bytesDownloaded - this.lastSampleBytes);
      const speed = snap.status === "downloading" ? deltaBytes / dtSec : 0;

      this.lastSampleAt = now;
      this.lastSampleBytes = snap.bytesDownloaded;

      const updated: ApkDownloadJob = {
        ...this.job,
        status: snap.status === "unknown" ? "failed" : snap.status,
        bytesDownloaded: snap.bytesDownloaded,
        totalBytes: snap.totalBytes > 0 ? snap.totalBytes : this.job.sizeBytes,
        speedBytesPerSecond: speed,
        localUri: snap.localUri ?? this.job.localUri,
        error: snap.reason ?? undefined,
        needsInstallPermission: snap.status === "completed" ? !snap.canInstall : undefined,
        updatedAt: now,
      };

      this.setJob(updated);
      await AudioStreamBridge.saveApkUpdateJob(JSON.stringify(updated));

      if (isTerminalDownloadState(updated.status)) {
        this.stopPolling();
        if (updated.status === "completed") {
          await this.install();
        }
      }
    } finally {
      this.pollInFlight = false;
    }
  }

  async cancel(): Promise<void> {
    this.stopPolling();
    if (this.job?.downloadId != null) {
      await AudioStreamBridge.cancelApkDownload(this.job.downloadId).catch(() => false);
    }
    this.setJob(null);
    await AudioStreamBridge.saveApkUpdateJob(null);
  }

  async install(): Promise<ApkInstallOutcome> {
    if (!this.job || this.job.downloadId == null) return "not_found";
    const outcome = (await AudioStreamBridge.installDownloadedApk(
      this.job.downloadId
    )) as ApkInstallOutcome;

    if (outcome === "permission_required") {
      const next: ApkDownloadJob = {
        ...this.job,
        needsInstallPermission: true,
        updatedAt: Date.now(),
      };
      this.setJob(next);
      await AudioStreamBridge.saveApkUpdateJob(JSON.stringify(next));
    } else if (outcome === "launched") {
      const next: ApkDownloadJob = {
        ...this.job,
        needsInstallPermission: false,
        updatedAt: Date.now(),
      };
      this.setJob(next);
      await AudioStreamBridge.saveApkUpdateJob(JSON.stringify(next));
    }
    return outcome;
  }

  private startPolling() {
    if (this.pollTimer) return;
    this.pollTimer = setInterval(() => {
      void this.refresh();
    }, POLL_INTERVAL_MS);
  }

  private stopPolling() {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }
}

export const ApkDownloadManager = new ApkDownloadManagerImpl();
