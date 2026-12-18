from __future__ import annotations

import re
from typing import Optional

from app.grammar.dictionary import DictionaryChecker
from app.grammar.languagetool_service import LanguageToolService
from app.grammar.models import GrammarCandidate, MorphFeatures, TokenSpan
from app.grammar.rules.base import LanguageRuleSet

# Words starting with a vowel letter that have a consonant sound ("a university", "a one")
_CONSONANT_SOUND_VOWEL_PREFIXES = ("uni", "use", "usu", "eur", "one", "once")
# Words starting with silent 'h' ("an hour", "an honest")
_SILENT_H_WORDS = {"hour", "hours", "honest", "honor", "honour", "heir", "herb"}

_SV_AGREEMENT_MAP: dict[tuple[str, str], dict[str, str]] = {
    ("1", "sg"): {"is": "am", "are": "am", "were": "was"},
    ("3", "sg"): {"are": "is", "were": "was", "have": "has", "do": "does"},
    ("1", "pl"): {"is": "are", "was": "were", "has": "have", "does": "do"},
    ("2", "pl"): {"is": "are", "was": "were", "has": "have", "does": "do"},
    ("3", "pl"): {"is": "are", "was": "were", "has": "have", "does": "do"},
}


def _starts_with_vowel_sound(word: str) -> bool:
    low = word.lower()
    if low in _SILENT_H_WORDS:
        return True
    if any(low.startswith(p) for p in _CONSONANT_SOUND_VOWEL_PREFIXES):
        return False
    return low[:1] in {"a", "e", "i", "o", "u"}


def _match_case(template: str, replacement: str) -> str:
    if template.isupper():
        return replacement.upper()
    if template[:1].isupper():
        return replacement.capitalize()
    return replacement


class EnglishRuleSet(LanguageRuleSet):
    """English grammar rules: LanguageTool + custom SVA, tense, articles, STT cleanup."""

    language = "en"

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

        # 1. Custom morphological & STT rules (fast, always offline)
        candidates.extend(self._check_subject_verb_agreement(tokens, morphs, text))
        candidates.extend(self._check_articles(tokens, text))
        candidates.extend(self._check_repeated_words(tokens, text))
        candidates.extend(self._check_sentence_capitalization(text))

        # 2. LanguageTool (with custom domain dictionary whitelist)
        if self._lt is not None:
            custom_words: set[str] = set()
            if self._dict is not None:
                self._dict.load_language("en")
                custom_words = self._dict._custom.get("en", set())
            candidates.extend(self._lt.check(text, "en", custom_words=custom_words))

        return candidates

    def _check_subject_verb_agreement(
        self,
        tokens: list[TokenSpan],
        morphs: list[MorphFeatures],
        text: str,
    ) -> list[GrammarCandidate]:
        results: list[GrammarCandidate] = []
        for i in range(len(morphs) - 1):
            subj = morphs[i]
            verb = morphs[i + 1]
            if subj.pos != "PRON" or verb.pos != "AUX":
                continue
            # Ensure they are adjacent in the same clause (no punctuation between them)
            between = text[subj.end : verb.start]
            if not between.isspace():
                continue
            key = (subj.person or "", subj.number or "")
            mapping = _SV_AGREEMENT_MAP.get(key)
            if not mapping:
                continue
            v_low = verb.token.lower()
            if v_low in mapping:
                repl = _match_case(verb.token, mapping[v_low])
                results.append(
                    GrammarCandidate(
                        rule_id="EN_CUSTOM_SVA",
                        category="grammar",
                        offset=verb.start,
                        length=verb.end - verb.start,
                        original=verb.token,
                        replacement=repl,
                        message=f"Subject '{subj.token}' requires '{repl}' instead of '{verb.token}'.",
                        confidence=0.92,
                        source="custom_rule",
                    )
                )
        return results

    def _check_articles(
        self,
        tokens: list[TokenSpan],
        text: str,
    ) -> list[GrammarCandidate]:
        results: list[GrammarCandidate] = []
        for i in range(len(tokens) - 1):
            art = tokens[i]
            nxt = tokens[i + 1]
            art_low = art.text.lower()
            if art_low not in {"a", "an"}:
                continue
            between = text[art.end : nxt.start]
            if not between.isspace() or not nxt.text[0].isalpha():
                continue
            vowel_sound = _starts_with_vowel_sound(nxt.text)
            if art_low == "a" and vowel_sound:
                repl = _match_case(art.text, "an")
                results.append(
                    GrammarCandidate(
                        rule_id="EN_CUSTOM_ARTICLE_AN",
                        category="grammar",
                        offset=art.start,
                        length=art.end - art.start,
                        original=art.text,
                        replacement=repl,
                        message=f"Use '{repl}' before vowel sound '{nxt.text}'.",
                        confidence=0.88,
                        source="custom_rule",
                    )
                )
            elif art_low == "an" and not vowel_sound:
                repl = _match_case(art.text, "a")
                results.append(
                    GrammarCandidate(
                        rule_id="EN_CUSTOM_ARTICLE_A",
                        category="grammar",
                        offset=art.start,
                        length=art.end - art.start,
                        original=art.text,
                        replacement=repl,
                        message=f"Use '{repl}' before consonant sound '{nxt.text}'.",
                        confidence=0.88,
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
            if t1.text.lower() == t2.text.lower() and text[t1.end : t2.start] == " ":
                results.append(
                    GrammarCandidate(
                        rule_id="EN_CUSTOM_REPEATED_WORD",
                        category="grammar",
                        offset=t1.start,
                        length=t2.end - t1.start,
                        original=text[t1.start : t2.end],
                        replacement=t1.text,
                        message=f"Repeated word '{t1.text}' detected.",
                        confidence=0.90,
                        source="custom_rule",
                    )
                )
        return results

    def _check_sentence_capitalization(self, text: str) -> list[GrammarCandidate]:
        results: list[GrammarCandidate] = []
        for match in re.finditer(r"(?:^|[.!?]\s+)([a-z])", text):
            ch = match.group(1)
            idx = match.start(1)
            results.append(
                GrammarCandidate(
                    rule_id="EN_CUSTOM_CAPITALIZE",
                    category="punctuation",
                    offset=idx,
                    length=1,
                    original=ch,
                    replacement=ch.upper(),
                    message="Capitalize the first letter of the sentence.",
                    confidence=0.86,
                    source="custom_rule",
                )
            )
        return results
