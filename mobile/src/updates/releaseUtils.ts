import type { ApkDownloadState, LatestRelease } from "./types";

export interface GitHubReleaseAsset {
  name?: string;
  browser_download_url?: string;
  size?: number;
}

export interface GitHubRelease {
  tag_name?: string;
  name?: string;
  body?: string;
  published_at?: string;
  assets?: GitHubReleaseAsset[];
}

export function normalizeVersion(raw: string): string {
  return raw.trim().replace(/^v/i, "");
}

function parseVersionParts(raw: string): {
  nums: number[];
  build: number;
} {
  const norm = normalizeVersion(raw);
  const buildMatch = norm.match(/-build\.(\d+)/i);
  const build = buildMatch ? Number.parseInt(buildMatch[1], 10) : 0;
  const base = norm.replace(/-build\.\d+/i, "");
  const nums = base
    .split(".")
    .map((p) => Number.parseInt(p.replace(/\D/g, ""), 10))
    .map((n) => (Number.isFinite(n) ? n : 0));
  return { nums, build: Number.isFinite(build) ? build : 0 };
}

export function compareVersions(a: string, b: string): number {
  const pa = parseVersionParts(a);
  const pb = parseVersionParts(b);
  const len = Math.max(pa.nums.length, pb.nums.length);
  for (let i = 0; i < len; i++) {
    const da = pa.nums[i] ?? 0;
    const db = pb.nums[i] ?? 0;
    if (da !== db) return da > db ? 1 : -1;
  }
  if (pa.build !== pb.build) return pa.build > pb.build ? 1 : -1;
  return 0;
}

export function isNewerVersion(candidate: string, current: string): boolean {
  return compareVersions(candidate, current) > 0;
}

export function toLatestRelease(payload: GitHubRelease | null): LatestRelease | null {
  if (!payload || !payload.tag_name) return null;
  const assets = Array.isArray(payload.assets) ? payload.assets : [];

  const apkAsset =
    assets.find((a) => /^AudioStream-release\.apk$/i.test(a.name ?? "")) ??
    assets.find((a) => /^app-release\.apk$/i.test(a.name ?? "")) ??
    assets.find(
      (a) =>
        (a.name ?? "").toLowerCase().endsWith(".apk") &&
        !(a.name ?? "").toLowerCase().includes("debug")
    );

  if (!apkAsset || !apkAsset.browser_download_url) return null;

  return {
    version: normalizeVersion(payload.tag_name),
    tagName: payload.tag_name,
    name: payload.name?.trim() || payload.tag_name,
    notes: payload.body?.trim() || "",
    publishedAt: payload.published_at || "",
    apkName: apkAsset.name || "AudioStream-release.apk",
    downloadUrl: apkAsset.browser_download_url,
    sizeBytes: typeof apkAsset.size === "number" ? apkAsset.size : 0,
  };
}

export function buildApkFileName(version: string): string {
  const safe = normalizeVersion(version).replace(/[^A-Za-z0-9._-]/g, "_");
  return `AudioStream-${safe || "release"}.apk`;
}

export function isTerminalDownloadState(state: ApkDownloadState): boolean {
  return state === "completed" || state === "failed" || state === "cancelled";
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 MB";
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  const kb = bytes / 1024;
  return `${kb.toFixed(0)} KB`;
}

export function formatSpeed(bytesPerSec: number): string {
  if (!Number.isFinite(bytesPerSec) || bytesPerSec <= 0) return "";
  const mb = bytesPerSec / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(1)} MB/s`;
  return `${(bytesPerSec / 1024).toFixed(0)} KB/s`;
}
