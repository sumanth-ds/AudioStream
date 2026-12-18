from __future__ import annotations

from typing import Optional

from app.grammar.dictionary import DictionaryChecker
from app.grammar.models import GrammarCandidate, MorphFeatures, TokenSpan
from app.grammar.rules.base import LanguageRuleSet

# Expected final consonant+vowel ending for each pronoun
_TE_EXPECTED_ENDING: dict[tuple[str, str, str | None], str] = {
    ("1", "sg", None): "ను",
    ("1", "pl", None): "ము",
    ("2", "sg", None): "వు",
    ("2", "pl", None): "రు",
    ("3", "pl", None): "రు",
    ("3", "sg", "m"): "డు",
    ("3", "sg", "f"): "ది",
    ("3", "sg", "n"): "ది",
}


class TeluguRuleSet(LanguageRuleSet):
    """Telugu grammar rules: verb suffixes, subject-verb agreement, and vocabulary check."""

    language = "te"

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
            candidates.extend(self._dict.check_tokens(tokens, "te"))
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

        expected_end = _TE_EXPECTED_ENDING.get((subj.person or "", subj.number or "", subj.gender))
        if not expected_end:
            return results

        # Only rewrite the final 2 chars if it ends in one of the known 2-char PNG endings (ను/ము/వు/రు/డు/ది)
        if len(verb.token) > 4 and not verb.token.endswith(expected_end):
            # Replace the final PNG ending (2 code points: consonant + vowel sign 'ు' or 'ి')
            if verb.token.endswith(("ను", "ము", "వు", "రు", "డు", "ది")):
                replacement = verb.token[:-2] + expected_end
                results.append(
                    GrammarCandidate(
                        rule_id="TE_SVA_VERB_SUFFIX",
                        category="grammar",
                        offset=verb.start,
                        length=verb.end - verb.start,
                        original=verb.token,
                        replacement=replacement,
                        message=f"Subject '{subj.token}' requires verb ending '-{expected_end}'.",
                        confidence=0.86,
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
                        rule_id="TE_REPEATED_WORD",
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
