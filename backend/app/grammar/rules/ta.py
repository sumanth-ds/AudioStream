from __future__ import annotations

from typing import Optional

from app.grammar.dictionary import DictionaryChecker
from app.grammar.languagetool_service import LanguageToolService
from app.grammar.models import GrammarCandidate, MorphFeatures, TokenSpan
from app.grammar.rules.base import LanguageRuleSet

_TA_PRESENT_SUFFIX_BY_SUBJ: dict[tuple[str, str, str | None], str] = {
    ("1", "sg", None): "கிறேன்",
    ("1", "pl", None): "கிறோம்",
    ("2", "sg", None): "கிறாய்",
    ("2", "pl", None): "கிறீர்கள்",
    ("3", "pl", None): "கிறார்கள்",
    ("3", "sg", "m"): "கிறான்",
    ("3", "sg", "f"): "கிறாள்",
    ("3", "sg", "n"): "கிறது",
}

_TA_PRESENT_SUFFIXES = tuple(_TA_PRESENT_SUFFIX_BY_SUBJ.values())


class TamilRuleSet(LanguageRuleSet):
    """Tamil grammar rules: LanguageTool (ta) + custom verb suffix/agreement + Tamil spell dict."""

    language = "ta"

    def __init__(
        self,
        languagetool: Optional[LanguageToolService] = None,
        dictionary: Optional[DictionaryChecker] = None,
    ) -> None:
        self._lt = languagetool
        self._dict = dictionary

    def check(
        self,
        text: str,
        tokens: list[TokenSpan],
        morphs: list[MorphFeatures],
    ) -> list[GrammarCandidate]:
        candidates: list[GrammarCandidate] = []

        # 1. Custom Tamil morphological agreement & STT cleanup
        candidates.extend(self._check_subject_verb_agreement(morphs))
        candidates.extend(self._check_repeated_words(tokens, text))

        # 2. Tamil spelling dictionary (fills LanguageTool free-tier gap)
        if self._dict is not None:
            candidates.extend(self._dict.check_tokens(tokens, "ta"))

        # 3. LanguageTool Tamil rules (when enabled/available)
        if self._lt is not None:
            custom_words: set[str] = set()
            if self._dict is not None:
                self._dict.load_language("ta")
                custom_words = self._dict._custom.get("ta", set())
            candidates.extend(self._lt.check(text, "ta", custom_words=custom_words))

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

        expected = _TA_PRESENT_SUFFIX_BY_SUBJ.get((subj.person or "", subj.number or "", subj.gender))
        if not expected:
            return results

        if verb.suffix in _TA_PRESENT_SUFFIXES and verb.suffix != expected:
            replacement = verb.token[: -len(verb.suffix)] + expected
            results.append(
                GrammarCandidate(
                    rule_id="TA_SVA_VERB_SUFFIX",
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
                        rule_id="TA_REPEATED_WORD",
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
