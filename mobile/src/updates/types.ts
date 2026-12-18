export type ApkDownloadState =
  | "idle"
  | "pending"
  | "downloading"
  | "paused"
  | "completed"
  | "failed"
  | "cancelled";

export interface LatestRelease {
  version: string;
  tagName: string;
  name: string;
  notes: string;
  publishedAt: string;
  apkName: string;
  downloadUrl: string;
  sizeBytes: number;
}

export interface ApkDownloadJob {
  id: string;
  version: string;
  apkName: string;
  downloadUrl: string;
  sizeBytes: number;
  downloadId: number | null;
  status: ApkDownloadState;
  bytesDownloaded: number;
  totalBytes: number;
  speedBytesPerSecond: number;
  error?: string;
  localUri?: string;
  needsInstallPermission?: boolean;
  startedAt: number;
  updatedAt: number;
}

export type ApkInstallOutcome =
  | "launched"
  | "permission_required"
  | "not_ready"
  | "not_found"
  | "missing"
  | "failed"
  | "unsupported";
