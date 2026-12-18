from __future__ import annotations

from typing import Optional

from fastapi import APIRouter
from pydantic import BaseModel, Field

from app.grammar.factory import create_grammar_engine
from app.grammar.models import CorrectionResult

router = APIRouter(prefix="/api/grammar", tags=["grammar"])

_engine = create_grammar_engine()


class GrammarCorrectRequest(BaseModel):
    text: str = Field(..., description="Raw Whisper/STT transcript text")
    language_hint: Optional[str] = Field(
        default=None,
        description="Optional ISO-639-1 hint (en, hi, te, kn, ta)",
    )
    min_confidence: Optional[float] = Field(
        default=None,
        ge=0.0,
        le=1.0,
        description="Minimum confidence threshold for applying corrections",
    )


@router.get("/languages")
async def list_grammar_languages() -> dict[str, object]:
    """Report supported languages and active engine capabilities."""
    return {
        "supported_languages": _engine.supported_languages(),
        "languagetool_enabled": {
            "en": _engine.languagetool.is_available("en"),
            "ta": _engine.languagetool.is_available("ta"),
        },
        "offline": True,
        "uses_llm": False,
    }


@router.post("/correct", response_model=CorrectionResult)
async def correct_transcript(payload: GrammarCorrectRequest) -> CorrectionResult:
    """Run the 6-stage Hybrid Rule-Based Grammar Engine on a transcript."""
    return _engine.correct(
        payload.text,
        language_hint=payload.language_hint,
        min_confidence=payload.min_confidence,
    )
