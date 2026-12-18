from __future__ import annotations

from typing import Optional

from app.grammar.models import LanguageCode

SUPPORTED_LANGUAGES: set[str] = {"en", "hi", "te", "kn", "ta"}

# Unicode block ranges for supported scripts
_SCRIPT_RANGES: dict[LanguageCode, tuple[int, int]] = {
    "hi": (0x0900, 0x097F),  # Devanagari
    "ta": (0x0B80, 0x0BFF),  # Tamil
    "te": (0x0C00, 0x0C7F),  # Telugu
    "kn": (0x0C80, 0x0CFF),  # Kannada
}


class LanguageDetector:
    """Stage 2: Fast, offline Unicode script-based language detector."""

    def detect(
        self, text: str, language_hint: Optional[str] = None
    ) -> tuple[LanguageCode, float]:
        """Identify whether text is en, hi, te, kn, or ta."""
        hint = (language_hint or "").strip().lower()
        if hint in SUPPORTED_LANGUAGES:
            # If text has no strong conflicting Indic script, honor the explicit hint
            detected, conf = self._detect_by_script(text)
            if detected == "unknown" or detected == hint or conf < 0.6:
                return hint, 0.95  # type: ignore[return-value]
            return detected, conf

        return self._detect_by_script(text)

    def _detect_by_script(self, text: str) -> tuple[LanguageCode, float]:
        counts: dict[LanguageCode, int] = {
            "en": 0,
            "hi": 0,
            "te": 0,
            "kn": 0,
            "ta": 0,
        }
        total_alpha = 0

        for ch in text:
            code = ord(ch)
            matched = False
            for lang, (lo, hi) in _SCRIPT_RANGES.items():
                if lo <= code <= hi:
                    counts[lang] += 1
                    total_alpha += 1
                    matched = True
                    break
            if not matched and ((0x0041 <= code <= 0x005A) or (0x0061 <= code <= 0x007A)):
                counts["en"] += 1
                total_alpha += 1

        if total_alpha == 0:
            return "unknown", 0.0

        best_lang = max(counts, key=lambda k: counts[k])
        best_count = counts[best_lang]
        if best_count == 0:
            return "unknown", 0.0

        confidence = round(best_count / total_alpha, 4)
        return best_lang, confidence
