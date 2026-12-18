from __future__ import annotations

import re
import unicodedata
from typing import Optional

from app.grammar.models import LanguageCode, TokenSpan

try:
    from indicnlp.normalize.indic_normalize import IndicNormalizerFactory

    _INDIC_FACTORY = IndicNormalizerFactory()
except ImportError:
    _INDIC_FACTORY = None

# Match word tokens while keeping all Indic combining marks (matras, virama, nukta, anusvara)
# attached to their base characters; punctuation and whitespace act as boundaries.
_WORD_CHAR_RE = re.compile(r"[^\s.,;:!?।॥\"'“”‘’()\[\]{}<>/\\|@#$%^&*+=~`]+", re.UNICODE)

# Stray zero-width characters that Whisper/OS IMEs sometimes emit
_ZERO_WIDTH_CLEANUP_RE = re.compile(r"[\u200B\uFEFF]")
_MULTI_SPACE_RE = re.compile(r"[ \t\u00A0]+")
_SPACE_BEFORE_PUNCT_RE = re.compile(r"\s+([,.;:!?।॥])")
_MISSING_SPACE_AFTER_PUNCT_RE = re.compile(r"([,;!?।॥])([^\s\d\"'”’)\]])")


class TextNormalizer:
    """Stage 1: Unicode, whitespace, punctuation, and Indic NLP normalization."""

    def __init__(self) -> None:
        self._indic_normalizers: dict[str, object] = {}

    def _get_indic_normalizer(self, language: LanguageCode) -> Optional[object]:
        if _INDIC_FACTORY is None or language not in {"hi", "te", "kn", "ta"}:
            return None
        if language not in self._indic_normalizers:
            self._indic_normalizers[language] = _INDIC_FACTORY.get_normalizer(language)
        return self._indic_normalizers[language]

    def normalize(self, text: str, language: LanguageCode = "unknown") -> str:
        """Normalize Unicode, Indic script sequences, whitespace, and punctuation."""
        if not text:
            return ""

        cleaned = unicodedata.normalize("NFC", text)
        cleaned = _ZERO_WIDTH_CLEANUP_RE.sub("", cleaned)

        indic_norm = self._get_indic_normalizer(language)
        if indic_norm is not None:
            cleaned = indic_norm.normalize(cleaned)
            cleaned = unicodedata.normalize("NFC", cleaned)

        # Collapse horizontal whitespace while preserving single newlines if any
        lines = []
        for line in cleaned.splitlines():
            line = _MULTI_SPACE_RE.sub(" ", line).strip()
            line = _SPACE_BEFORE_PUNCT_RE.sub(r"\1", line)
            line = _MISSING_SPACE_AFTER_PUNCT_RE.sub(r"\1 \2", line)
            lines.append(line)

        return "\n".join(lines).strip()

    def tokenize_with_spans(self, text: str) -> list[TokenSpan]:
        """Tokenize normalized text into words with exact character offsets."""
        tokens: list[TokenSpan] = []
        for idx, match in enumerate(_WORD_CHAR_RE.finditer(text)):
            tokens.append(
                TokenSpan(
                    text=match.group(0),
                    start=match.start(),
                    end=match.end(),
                    index=idx,
                )
            )
        return tokens
