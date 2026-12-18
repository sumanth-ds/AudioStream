from __future__ import annotations

from abc import ABC, abstractmethod

from app.grammar.models import GrammarCandidate, MorphFeatures, TokenSpan


class LanguageRuleSet(ABC):
    """Stage 4: Base interface for independent per-language grammar rule sets."""

    language: str

    @abstractmethod
    def check(
        self,
        text: str,
        tokens: list[TokenSpan],
        morphs: list[MorphFeatures],
    ) -> list[GrammarCandidate]:
        """Detect grammatical/spelling issues and propose confidence-scored candidates."""
        raise NotImplementedError
