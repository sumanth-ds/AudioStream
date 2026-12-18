from __future__ import annotations

import logging
from difflib import get_close_matches
from pathlib import Path
from typing import Optional

from app.grammar.models import GrammarCandidate, LanguageCode, TokenSpan

logger = logging.getLogger("audiostream.grammar.dictionary")

DICTIONARIES_DIR = Path(__file__).resolve().parent / "dictionaries"


class DictionaryChecker:
    """Offline wordlist + custom dictionary spellchecker (CPU-efficient, zero LLM)."""

    def __init__(self, dictionaries_dir: Optional[Path] = None) -> None:
        self._dir = dictionaries_dir or DICTIONARIES_DIR
        self._vocab: dict[str, set[str]] = {}
        self._custom: dict[str, set[str]] = {}

    def load_language(self, language: LanguageCode) -> None:
        """Load base vocabulary and custom dictionary for a language if present."""
        if language in self._vocab:
            return
        base_words: set[str] = set()
        custom_words: set[str] = set()

        base_path = self._dir / f"{language}_vocab.txt"
        if base_path.exists():
            base_words = self._read_wordlist(base_path)

        custom_path = self._dir / f"{language}_custom.txt"
        if custom_path.exists():
            custom_words = self._read_wordlist(custom_path)

        self._vocab[language] = base_words | custom_words
        self._custom[language] = custom_words
        logger.debug(
            "Loaded dictionary for %s: %d total (%d custom)",
            language,
            len(self._vocab[language]),
            len(custom_words),
        )

    @staticmethod
    def _read_wordlist(path: Path) -> set[str]:
        words: set[str] = set()
        with path.open("r", encoding="utf-8") as f:
            for line in f:
                word = line.strip()
                if word and not word.startswith("#"):
                    words.add(word.lower())
        return words

    def is_known(self, word: str, language: LanguageCode) -> bool:
        self.load_language(language)
        vocab = self._vocab.get(language, set())
        if not vocab:
            return True  # No dictionary loaded -> do not false-flag
        return word.lower() in vocab

    def is_custom_term(self, word: str, language: LanguageCode) -> bool:
        self.load_language(language)
        return word.lower() in self._custom.get(language, set())

    def suggest(self, word: str, language: LanguageCode, max_suggestions: int = 3) -> list[str]:
        self.load_language(language)
        vocab = self._vocab.get(language, set())
        if not vocab:
            return []
        # Filter candidates by similar length to keep CPU cost tiny
        target_len = len(word)
        candidates = [w for w in vocab if abs(len(w) - target_len) <= 2]
        return get_close_matches(word.lower(), candidates, n=max_suggestions, cutoff=0.78)

    def check_tokens(
        self,
        tokens: list[TokenSpan],
        language: LanguageCode,
        min_length: int = 3,
    ) -> list[GrammarCandidate]:
        """Emit spelling candidates for unknown tokens when a dictionary is available."""
        self.load_language(language)
        vocab = self._vocab.get(language)
        if not vocab:
            return []

        # Small starter vocabularies cannot cover all Indic inflections; keep their
        # confidence below the validator's 0.75 auto-apply threshold so valid inflected
        # words are never corrupted when uncertain.
        confidence = 0.78 if len(vocab) >= 1000 else 0.70

        results: list[GrammarCandidate] = []
        for tok in tokens:
            word = tok.text
            if len(word) < min_length or any(ch.isdigit() for ch in word):
                continue
            if self.is_known(word, language):
                continue
            suggestions = self.suggest(word, language, max_suggestions=1)
            if not suggestions:
                continue
            results.append(
                GrammarCandidate(
                    rule_id=f"{language.upper()}_SPELL_DICT",
                    category="spelling",
                    offset=tok.start,
                    length=tok.end - tok.start,
                    original=word,
                    replacement=suggestions[0],
                    message=f"Possible spelling error: '{word}' -> '{suggestions[0]}'",
                    confidence=confidence,
                    source="dictionary",
                )
            )
        return results
