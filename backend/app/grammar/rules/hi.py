from __future__ import annotations

from typing import Optional

from app.grammar.dictionary import DictionaryChecker
from app.grammar.models import GrammarCandidate, MorphFeatures, TokenSpan
from app.grammar.rules.base import LanguageRuleSet


class HindiRuleSet(LanguageRuleSet):
    """Hindi grammar rules: gender/number/tense/auxiliary agreement + STT confusion + dict."""

    language = "hi"

    def __init__(self, dictionary: Optional[DictionaryChecker] = None) -> None:
        self._dict = dictionary

    def check(
        self,
        text: str,
        tokens: list[TokenSpan],
        morphs: list[MorphFeatures],
    ) -> list[GrammarCandidate]:
        candidates: list[GrammarCandidate] = []
        candidates.extend(self._check_mein_main_confusion(tokens, morphs))
        candidates.extend(self._check_clause_agreement(tokens, morphs))
        candidates.extend(self._check_repeated_words(tokens, text))
        if self._dict is not None:
            candidates.extend(self._dict.check_tokens(tokens, "hi"))
        return candidates

    def _check_mein_main_confusion(
        self,
        tokens: list[TokenSpan],
        morphs: list[MorphFeatures],
    ) -> list[GrammarCandidate]:
        """Whisper often transcribes 'मैं' (I) as 'में' (in) at sentence start with 'हूँ'."""
        results: list[GrammarCandidate] = []
        if not tokens:
            return results
        has_1sg_aux = any(m.pos == "AUX" and m.person == "1" and m.number == "sg" for m in morphs)
        if tokens[0].text == "में" and has_1sg_aux:
            results.append(
                GrammarCandidate(
                    rule_id="HI_CONFUSION_MAIN_MEIN",
                    category="grammar",
                    offset=tokens[0].start,
                    length=tokens[0].end - tokens[0].start,
                    original="में",
                    replacement="मैं",
                    message="Use 'मैं' (I) instead of 'में' (in) with first-person auxiliary 'हूँ'.",
                    confidence=0.90,
                    source="custom_rule",
                )
            )
        return results

    def _check_clause_agreement(
        self,
        tokens: list[TokenSpan],
        morphs: list[MorphFeatures],
    ) -> list[GrammarCandidate]:
        """Check subject-auxiliary and participle-auxiliary agreement in simple clauses."""
        results: list[GrammarCandidate] = []
        if not morphs:
            return results

        subj = next((m for m in morphs if m.pos == "PRON"), None)
        aux = next((m for m in reversed(morphs) if m.pos == "AUX"), None)
        if subj is None or aux is None:
            return results

        # 1. Pronoun + present auxiliary agreement
        if subj.token == "मैं" and aux.token in {"है", "हैं", "हो"}:
            results.append(
                GrammarCandidate(
                    rule_id="HI_SVA_1SG_AUX",
                    category="grammar",
                    offset=aux.start,
                    length=aux.end - aux.start,
                    original=aux.token,
                    replacement="हूँ",
                    message="First-person singular subject 'मैं' requires auxiliary 'हूँ'.",
                    confidence=0.91,
                    source="custom_rule",
                )
            )
        elif subj.token in {"हम", "वे", "ये", "आप"} and aux.token in {"है", "हूँ"}:
            results.append(
                GrammarCandidate(
                    rule_id="HI_SVA_PL_AUX",
                    category="grammar",
                    offset=aux.start,
                    length=aux.end - aux.start,
                    original=aux.token,
                    replacement="हैं",
                    message=f"Plural/honorific subject '{subj.token}' requires auxiliary 'हैं'.",
                    confidence=0.89,
                    source="custom_rule",
                )
            )
        elif subj.token in {"वह", "यह"} and aux.token in {"हूँ", "हो"}:
            results.append(
                GrammarCandidate(
                    rule_id="HI_SVA_3SG_AUX",
                    category="grammar",
                    offset=aux.start,
                    length=aux.end - aux.start,
                    original=aux.token,
                    replacement="है",
                    message=f"Third-person singular subject '{subj.token}' requires auxiliary 'है'.",
                    confidence=0.88,
                    source="custom_rule",
                )
            )

        # 2. Participle + past auxiliary gender agreement (e.g., जाती था -> जाती थी)
        verb = next((m for m in reversed(morphs) if m.pos == "VERB"), None)
        if verb is not None and aux.tense == "past" and verb.gender and aux.gender:
            if verb.gender == "f" and aux.token == "था":
                results.append(
                    GrammarCandidate(
                        rule_id="HI_GENDER_AUX_PAST",
                        category="grammar",
                        offset=aux.start,
                        length=aux.end - aux.start,
                        original=aux.token,
                        replacement="थी",
                        message="Feminine participle requires past auxiliary 'थी'.",
                        confidence=0.88,
                        source="custom_rule",
                    )
                )
            elif verb.gender == "m" and verb.number == "sg" and aux.token == "थी":
                results.append(
                    GrammarCandidate(
                        rule_id="HI_GENDER_AUX_PAST_M",
                        category="grammar",
                        offset=aux.start,
                        length=aux.end - aux.start,
                        original=aux.token,
                        replacement="था",
                        message="Masculine singular participle requires past auxiliary 'था'.",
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
                        rule_id="HI_REPEATED_WORD",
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
