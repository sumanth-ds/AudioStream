from __future__ import annotations

import re

from app.grammar.models import GrammarCandidate, LanguageCode, ValidationDecision

# Negation tokens across supported languages that must never be silently dropped or swapped
_NEGATION_TOKENS: dict[str, set[str]] = {
    "en": {"not", "no", "never", "n't", "cannot", "can't", "won't", "don't", "doesn't", "didn't"},
    "hi": {"नहीं", "ना", "मत"},
    "te": {"లేదు", "కాదు", "వద్దు"},
    "kn": {"ಇಲ್ಲ", "ಅಲ್ಲ", "ಬೇಡ"},
    "ta": {"இல்லை", "அல்ல", "வேண்டாம்"},
}

_DIGITS_RE = re.compile(r"\d+")


class CorrectionValidator:
    """Stage 5: Validates candidates to prevent meaning-changing or low-confidence edits."""

    def __init__(self, min_confidence: float = 0.75) -> None:
        self.min_confidence = min_confidence

    def validate(
        self,
        text: str,
        candidates: list[GrammarCandidate],
        language: LanguageCode,
        min_confidence: float | None = None,
    ) -> tuple[list[GrammarCandidate], list[ValidationDecision]]:
        threshold = self.min_confidence if min_confidence is None else min_confidence
        accepted: list[GrammarCandidate] = []
        rejected: list[ValidationDecision] = []

        # Sort by highest confidence first, then earliest offset
        ordered = sorted(candidates, key=lambda c: (-c.confidence, c.offset))
        occupied_spans: list[tuple[int, int]] = []

        for cand in ordered:
            reason = self._check_candidate(text, cand, language, threshold, occupied_spans)
            if reason is not None:
                rejected.append(ValidationDecision(candidate=cand, accepted=False, reason=reason))
                continue

            accepted.append(cand)
            occupied_spans.append((cand.offset, cand.offset + cand.length))

        # Return accepted sorted by offset ascending for clean right-to-left or left-to-right apply
        accepted.sort(key=lambda c: c.offset)
        return accepted, rejected

    def _check_candidate(
        self,
        text: str,
        cand: GrammarCandidate,
        language: LanguageCode,
        threshold: float,
        occupied_spans: list[tuple[int, int]],
    ) -> str | None:
        if cand.confidence < threshold:
            return f"confidence {cand.confidence:.2f} below threshold {threshold:.2f}"

        if cand.offset < 0 or cand.offset + cand.length > len(text):
            return "span out of bounds"

        actual_slice = text[cand.offset : cand.offset + cand.length]
        if actual_slice != cand.original:
            return f"span mismatch: expected '{cand.original}', found '{actual_slice}'"

        if cand.original == cand.replacement:
            return "no-op replacement"

        # Guard 1: Preserve numeric values
        if _DIGITS_RE.findall(cand.original) != _DIGITS_RE.findall(cand.replacement):
            return "alters numeric digits"

        # Guard 2: Preserve negation polarity
        neg_set = _NEGATION_TOKENS.get(language, set())
        orig_words = {w.lower() for w in cand.original.split()}
        repl_words = {w.lower() for w in cand.replacement.split()}
        if (orig_words & neg_set) != (repl_words & neg_set):
            return "alters negation polarity"

        # Guard 3: Prevent overlapping edits
        start, end = cand.offset, cand.offset + cand.length
        for occ_start, occ_end in occupied_spans:
            if start < occ_end and end > occ_start:
                return "overlaps with higher-confidence correction"

        return None

    @staticmethod
    def apply_corrections(text: str, accepted: list[GrammarCandidate]) -> str:
        """Apply validated non-overlapping edits from right to left."""
        result = text
        for cand in sorted(accepted, key=lambda c: c.offset, reverse=True):
            result = result[: cand.offset] + cand.replacement + result[cand.offset + cand.length :]
        return result
