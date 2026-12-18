from __future__ import annotations

from abc import ABC, abstractmethod

from app.grammar.models import MorphFeatures, TokenSpan


class MorphologicalAnalyzer(ABC):
    """Stage 3: Base interface for language-specific morphological analysis."""

    language: str

    @abstractmethod
    def analyze(self, tokens: list[TokenSpan]) -> list[MorphFeatures]:
        """Extract root, POS, tense, gender, person, and number for each token."""
        raise NotImplementedError
