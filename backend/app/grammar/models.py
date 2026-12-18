from __future__ import annotations

from typing import Literal, Optional
from pydantic import BaseModel, Field

LanguageCode = Literal["en", "hi", "te", "kn", "ta", "unknown"]
IssueCategory = Literal["grammar", "spelling", "punctuation", "normalization", "style"]


class TokenSpan(BaseModel):
    """A token with exact character offsets in the normalized text."""

    text: str
    start: int
    end: int
    index: int


class MorphFeatures(BaseModel):
    """Morphological analysis output for a single token."""

    token: str
    start: int
    end: int
    root: str
    pos: Optional[str] = None
    tense: Optional[str] = None
    gender: Optional[str] = None
    person: Optional[str] = None
    number: Optional[str] = None
    suffix: Optional[str] = None


class GrammarCandidate(BaseModel):
    """A proposed grammar, spelling, or punctuation correction."""

    rule_id: str
    category: IssueCategory = "grammar"
    offset: int = Field(ge=0)
    length: int = Field(ge=0)
    original: str
    replacement: str
    message: str
    confidence: float = Field(ge=0.0, le=1.0)
    source: str


class ValidationDecision(BaseModel):
    """Audit record for a candidate evaluated by the Correction Validator."""

    candidate: GrammarCandidate
    accepted: bool
    reason: str


class CorrectionResult(BaseModel):
    """Final output of the 6-stage Hybrid Rule-Based Grammar Engine."""

    original_text: str
    normalized_text: str
    corrected_text: str
    language: LanguageCode
    language_confidence: float = Field(ge=0.0, le=1.0)
    applied_corrections: list[GrammarCandidate] = Field(default_factory=list)
    rejected_corrections: list[ValidationDecision] = Field(default_factory=list)
    used_fallback: bool = False
    fallback_reason: Optional[str] = None
