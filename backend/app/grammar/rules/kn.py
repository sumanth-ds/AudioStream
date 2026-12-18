from __future__ import annotations

from typing import Optional

from app.grammar.dictionary import DictionaryChecker
from app.grammar.models import GrammarCandidate, MorphFeatures, TokenSpan
from app.grammar.rules.base import LanguageRuleSet

# Expected present-tense PNG suffix for Kannada pronouns when verb ends in a present-tense suffix
_KN_PRESENT_SUFFIX_BY_SUBJ: dict[tuple[str, str, str | None], str] = {
    ("1", "sg", None): "ತ್ತೇನೆ",
    ("1", "pl", None): "ತ್ತೇವೆ",
    ("2", "pl", None): "ತ್ತೀರಿ",
    ("3", "pl", None): "ತ್ತಾರೆ",
    ("3", "sg", "m"): "ತ್ತಾನೆ",
    ("3", "sg", "f"): "ತ್ತಾಳೆ",
    ("3", "sg", "n"): "ತ್ತದೆ",
}

_KN_PRESENT_SUFFIXES = tuple(_KN_PRESENT_SUFFIX_BY_SUBJ.values())


class KannadaRuleSet(LanguageRuleSet):
    """Kannada grammar rules: verb suffixes, subject-verb agreement, and vocabulary check."""

    language = "kn"

    def __init__(self, dictionary: Optional[DictionaryChecker] = None) -> None:
        self._dict = dictionary

    def check(
        self,
        text: str,
        tokens: list[TokenSpan],
        morphs: list[MorphFeatures],
    ) -> list[GrammarCandidate]:
        candidates: list[GrammarCandidate] = []
        candidates.extend(self._check_subject_verb_agreement(morphs))
        candidates.extend(self._check_repeated_words(tokens, text))
        if self._dict is not None:
            candidates.extend(self._dict.check_tokens(tokens, "kn"))
        return candidates

    def _check_subject_verb_agreement(
        self,
        morphs: list[MorphFeatures],
    ) -> list[GrammarCandidate]:
        results: list[GrammarCandidate] = []
        subj = next((m for m in morphs if m.pos == "PRON"), None)
        verb = next((m for m in reversed(morphs) if m.pos == "VERB"), None)
        if subj is None or verb is None or not verb.suffix:
            return results

        expected = _KN_PRESENT_SUFFIX_BY_SUBJ.get((subj.person or "", subj.number or "", subj.gender))
        if not expected:
            return results

        if verb.suffix in _KN_PRESENT_SUFFIXES and verb.suffix != expected:
            replacement = verb.token[: -len(verb.suffix)] + expected
            results.append(
                GrammarCandidate(
                    rule_id="KN_SVA_VERB_SUFFIX",
                    category="grammar",
                    offset=verb.start,
                    length=verb.end - verb.start,
                    original=verb.token,
                    replacement=replacement,
                    message=f"Subject '{subj.token}' requires verb suffix '-{expected}'.",
                    confidence=0.87,
                    source="custom_rule",
                )
            )
        return results

    def _check_repeated_words(
        self,
        tokens: list[TokenSpan],
        text: str,
    ) -> list[GrammarCandidate]:
        results: list[GrammarCandidate] = []
        for i in range(len(tokens) - 1):
            t1, t2 = tokens[i], tokens[i + 1]
            if t1.text == t2.text and text[t1.end : t2.start] == " ":
                results.append(
                    GrammarCandidate(
                        rule_id="KN_REPEATED_WORD",
                        category="grammar",
                        offset=t1.start,
                        length=t2.end - t1.start,
                        original=text[t1.start : t2.end],
                        replacement=t1.text,
                        message=f"Repeated word '{t1.text}' detected.",
                        confidence=0.88,
                        source="custom_rule",
                    )
                )
        return results
