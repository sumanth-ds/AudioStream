from __future__ import annotations

import importlib.util
import logging
import os
import shutil
import threading
from dataclasses import dataclass, field
from pathlib import Path
from typing import Literal, Optional

logger = logging.getLogger("audiostream.asr.models")

ModelStatus = Literal["idle", "downloading", "ready", "error"]


@dataclass(frozen=True)
class ModelSpec:
    id: str
    repo_id: str
    name: str
    precision: Literal["int8", "fp32"]
    approx_size_mb: int
    requires_hf_token: bool
    languages_count: int = 22
    decode_modes: tuple[str, ...] = ("ctc", "rnnt")
    description: str = ""


MODEL_CATALOG: dict[str, ModelSpec] = {
    "indic-conformer-600m-int8": ModelSpec(
        id="indic-conformer-600m-int8",
        repo_id="hazardscarn10/indic-conformer-600m-int8",
        name="Indic Conformer 600M (INT8 Quantized)",
        precision="int8",
        approx_size_mb=740,
        requires_hf_token=False,
        languages_count=22,
        decode_modes=("ctc", "rnnt"),
        description="1 model for 22 Indian languages. 69% smaller (~0.74 GB), near-FP32 aggregate WER.",
    ),
    "indic-conformer-600m-fp32": ModelSpec(
        id="indic-conformer-600m-fp32",
        repo_id="ai4bharat/indic-conformer-600m-multilingual",
        name="Indic Conformer 600M (FP32 Full)",
        precision="fp32",
        approx_size_mb=2400,
        requires_hf_token=True,
        languages_count=22,
        decode_modes=("ctc", "rnnt"),
        description="Upstream AI4Bharat model for 22 Indian languages. Requires HF token.",
    ),
}


@dataclass
class DownloadState:
    status: ModelStatus = "idle"
    percent: int = 0
    downloaded_mb: float = 0.0
    total_mb: float = 0.0
    error_message: Optional[str] = None
    local_path: Optional[str] = None
    _lock: threading.Lock = field(default_factory=threading.Lock, repr=False)


def _default_cache_root() -> Path:
    configured = os.getenv("ASR_MODELS_DIR", "").strip()
    if configured:
        return Path(configured)
    return Path(__file__).resolve().parents[2] / "models_cache"


def _dir_size_mb(path: Path) -> float:
    if not path.exists():
        return 0.0
    total_bytes = 0
    for item in path.rglob("*"):
        if item.is_file():
            try:
                total_bytes += item.stat().st_size
            except OSError:
                pass
    return round(total_bytes / (1024 * 1024), 2)


def _has_package(name: str) -> bool:
    return importlib.util.find_spec(name) is not None


class ASRModelManager:
    """Manages downloading, status inspection, and deletion of backend ASR models."""

    def __init__(self, cache_root: Optional[Path] = None) -> None:
        self.cache_root = cache_root or _default_cache_root()
        self._states: dict[str, DownloadState] = {
            model_id: DownloadState() for model_id in MODEL_CATALOG
        }

    def model_dir(self, model_id: str) -> Path:
        if model_id not in MODEL_CATALOG:
            raise KeyError(f"Unknown model_id: {model_id}")
        return self.cache_root / model_id

    def ml_deps_status(self) -> dict[str, bool]:
        return {
            "huggingface_hub": _has_package("huggingface_hub"),
            "torch": _has_package("torch"),
            "transformers": _has_package("transformers"),
            "onnxruntime": _has_package("onnxruntime"),
        }

    def get_model_info(self, model_id: str) -> dict[str, object]:
        spec = MODEL_CATALOG[model_id]
        state = self._states[model_id]
        target = self.model_dir(model_id)
        on_disk = target.exists() and any(target.iterdir())
        disk_mb = _dir_size_mb(target) if on_disk else 0.0

        with state._lock:
            effective_status: ModelStatus = state.status
            if effective_status == "idle" and on_disk:
                effective_status = "ready"
            percent = 100 if effective_status == "ready" else state.percent
            return {
                "id": spec.id,
                "repo_id": spec.repo_id,
                "name": spec.name,
                "precision": spec.precision,
                "approx_size_mb": spec.approx_size_mb,
                "requires_hf_token": spec.requires_hf_token,
                "languages_count": spec.languages_count,
                "decode_modes": list(spec.decode_modes),
                "description": spec.description,
                "status": effective_status,
                "percent": percent,
                "downloaded_mb": disk_mb if effective_status == "ready" else state.downloaded_mb,
                "total_mb": state.total_mb or float(spec.approx_size_mb),
                "error_message": state.error_message,
                "local_path": str(target) if on_disk else state.local_path,
            }

    def list_models(self) -> dict[str, object]:
        return {
            "models": [self.get_model_info(mid) for mid in MODEL_CATALOG],
            "hf_token_configured": bool(os.getenv("HF_TOKEN", "").strip()),
            "ml_deps": self.ml_deps_status(),
            "cache_dir": str(self.cache_root),
        }

    def start_download(
        self, model_id: str, hf_token: Optional[str] = None
    ) -> dict[str, object]:
        if model_id not in MODEL_CATALOG:
            raise KeyError(f"Unknown model_id: {model_id}")

        spec = MODEL_CATALOG[model_id]
        state = self._states[model_id]
        token = (hf_token or os.getenv("HF_TOKEN", "")).strip() or None

        if spec.requires_hf_token and not token:
            raise ValueError(
                f"'{spec.id}' is gated on Hugging Face. Provide an HF_TOKEN with access to {spec.repo_id}."
            )

        with state._lock:
            if state.status == "downloading":
                return self.get_model_info(model_id)
            state.status = "downloading"
            state.percent = 0
            state.downloaded_mb = 0.0
            state.total_mb = float(spec.approx_size_mb)
            state.error_message = None

        worker = threading.Thread(
            target=self._run_download,
            args=(spec, state, token),
            name=f"asr-download-{model_id}",
            daemon=True,
        )
        worker.start()
        return self.get_model_info(model_id)

    def _run_download(
        self, spec: ModelSpec, state: DownloadState, token: Optional[str]
    ) -> None:
        target = self.cache_root / spec.id
        try:
            from huggingface_hub import snapshot_download  # type: ignore import-not-found

            self.cache_root.mkdir(parents=True, exist_ok=True)
            target.mkdir(parents=True, exist_ok=True)

            logger.info("Downloading %s -> %s", spec.repo_id, target)
            snapshot_download(
                repo_id=spec.repo_id,
                local_dir=str(target),
                token=token,
            )

            disk_mb = _dir_size_mb(target)
            with state._lock:
                state.status = "ready"
                state.percent = 100
                state.downloaded_mb = disk_mb
                state.total_mb = disk_mb or float(spec.approx_size_mb)
                state.local_path = str(target)
                state.error_message = None
            logger.info("Download complete for %s (%.2f MB)", spec.id, disk_mb)
        except Exception as exc:
            logger.exception("Download failed for %s: %s", spec.id, exc)
            with state._lock:
                state.status = "error"
                state.error_message = str(exc)

    def delete_model(self, model_id: str) -> dict[str, object]:
        if model_id not in MODEL_CATALOG:
            raise KeyError(f"Unknown model_id: {model_id}")
        target = self.model_dir(model_id)
        state = self._states[model_id]
        if target.exists():
            shutil.rmtree(target, ignore_errors=True)
        with state._lock:
            state.status = "idle"
            state.percent = 0
            state.downloaded_mb = 0.0
            state.error_message = None
            state.local_path = None
        return self.get_model_info(model_id)
