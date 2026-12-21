export interface BackendAsrModelInfo {
  id: string;
  repo_id: string;
  name: string;
  precision: "int8" | "fp32";
  approx_size_mb: number;
  requires_hf_token: boolean;
  languages_count: number;
  decode_modes: string[];
  description: string;
  status: "idle" | "downloading" | "ready" | "error";
  percent: number;
  downloaded_mb: number;
  total_mb: number;
  error_message: string | null;
  local_path: string | null;
}

export interface BackendAsrModelsResponse {
  models: BackendAsrModelInfo[];
  hf_token_configured: boolean;
  ml_deps: Record<string, boolean>;
  cache_dir: string;
}

function normalizeBaseUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, "");
}

export async function fetchBackendAsrModels(
  baseUrl: string
): Promise<BackendAsrModelsResponse> {
  const url = `${normalizeBaseUrl(baseUrl)}/api/asr/models`;
  const resp = await fetch(url);
  if (!resp.ok) {
    throw new Error(`Server returned HTTP ${resp.status}`);
  }
  return (await resp.json()) as BackendAsrModelsResponse;
}

export async function startBackendModelDownload(
  baseUrl: string,
  modelId: string,
  hfToken?: string
): Promise<BackendAsrModelInfo> {
  const url = `${normalizeBaseUrl(baseUrl)}/api/asr/models/download`;
  const body: Record<string, string> = { model_id: modelId };
  if (hfToken && hfToken.trim()) {
    body.hf_token = hfToken.trim();
  }
  const resp = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!resp.ok) {
    let detail = `HTTP ${resp.status}`;
    try {
      const err = (await resp.json()) as { detail?: string };
      if (err.detail) detail = err.detail;
    } catch {
      // keep status text
    }
    throw new Error(detail);
  }
  return (await resp.json()) as BackendAsrModelInfo;
}

export async function deleteBackendModel(
  baseUrl: string,
  modelId: string
): Promise<BackendAsrModelInfo> {
  const url = `${normalizeBaseUrl(baseUrl)}/api/asr/models/${encodeURIComponent(
    modelId
  )}`;
  const resp = await fetch(url, { method: "DELETE" });
  if (!resp.ok) {
    throw new Error(`Delete failed (HTTP ${resp.status})`);
  }
  return (await resp.json()) as BackendAsrModelInfo;
}
