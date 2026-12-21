from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.asr.model_manager import ASRModelManager

router = APIRouter(prefix="/api/asr", tags=["asr"])
_manager = ASRModelManager()


def get_model_manager() -> ASRModelManager:
    return _manager


class ModelDownloadRequest(BaseModel):
    model_id: str = Field(..., description="Catalog ID, e.g. indic-conformer-600m-int8")
    hf_token: Optional[str] = Field(
        default=None,
        description="Optional Hugging Face read token for gated FP32 model",
    )


@router.get("/models")
async def list_asr_models() -> dict[str, object]:
    """Return IndicConformer 600M INT8 / FP32 download status and runtime capability info."""
    return _manager.list_models()


@router.post("/models/download", status_code=202)
async def download_asr_model(payload: ModelDownloadRequest) -> dict[str, object]:
    """Start downloading an IndicConformer 600M model to the backend cache."""
    try:
        return _manager.start_download(payload.model_id, hf_token=payload.hf_token)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.delete("/models/{model_id}")
async def delete_asr_model(model_id: str) -> dict[str, object]:
    """Remove downloaded model weights from the backend cache."""
    try:
        return _manager.delete_model(model_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
