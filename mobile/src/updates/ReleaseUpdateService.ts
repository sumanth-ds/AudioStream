import { AudioStreamBridge } from "../native/AudioStreamBridge";
import { normalizeVersion, toLatestRelease, type GitHubRelease } from "./releaseUtils";
import type { LatestRelease } from "./types";

export const UPDATE_REPOSITORY = "sumanth-ds/AudioStream";
const CACHE_TTL_MS = 5 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 20_000;

let cachedRelease: { at: number; release: LatestRelease } | null = null;

export class UpdateCheckError extends Error {
  readonly code: "network" | "rate_limited" | "not_found" | "no_apk" | "invalid_response";

  constructor(message: string, code: UpdateCheckError["code"]) {
    super(message);
    this.name = "UpdateCheckError";
    this.code = code;
  }
}

export async function getCurrentAppVersion(): Promise<string> {
  const { versionName, versionCode } = await AudioStreamBridge.getAppVersion();
  const base = normalizeVersion(versionName || "1.0");
  if (Number.isFinite(versionCode) && versionCode > 0 && !/-build\.\d+$/i.test(base)) {
    return `${base}-build.${versionCode}`;
  }
  return base;
}

export async function fetchLatestRelease(force = false): Promise<LatestRelease> {
  if (!force && cachedRelease && Date.now() - cachedRelease.at < CACHE_TTL_MS) {
    return cachedRelease.release;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetch(
      `https://api.github.com/repos/${UPDATE_REPOSITORY}/releases/latest`,
      {
        headers: {
          Accept: "application/vnd.github+json",
          "User-Agent": "AudioStream-Updater",
        },
        signal: controller.signal,
      }
    );
  } catch (err) {
    const aborted = (err as { name?: string })?.name === "AbortError";
    throw new UpdateCheckError(
      aborted
        ? "Update check timed out. Check your connection and try again."
        : "Could not reach GitHub. Check your internet connection.",
      "network"
    );
  } finally {
    clearTimeout(timeout);
  }

  if (response.status === 404) {
    throw new UpdateCheckError("No published GitHub releases found yet.", "not_found");
  }
  if (response.status === 403 || response.status === 429) {
    throw new UpdateCheckError(
      "GitHub is rate-limiting update checks. Try again in a few minutes.",
      "rate_limited"
    );
  }
  if (!response.ok) {
    throw new UpdateCheckError(
      `Update server responded with HTTP ${response.status}.`,
      "network"
    );
  }

  let payload: GitHubRelease | null = null;
  try {
    payload = (await response.json()) as GitHubRelease;
  } catch {
    throw new UpdateCheckError("Update server returned an invalid response.", "invalid_response");
  }

  const release = toLatestRelease(payload);
  if (!release) {
    throw new UpdateCheckError(
      "No installable APK asset was found in the latest release.",
      "no_apk"
    );
  }

  cachedRelease = { at: Date.now(), release };
  return release;
}
