from __future__ import annotations

from app.grammar.models import MorphFeatures, TokenSpan
from app.grammar.morphology.base import MorphologicalAnalyzer

_PRONOUNS: dict[str, tuple[str, str]] = {
    "i": ("1", "sg"),
    "you": ("2", "pl"),
    "he": ("3", "sg"),
    "she": ("3", "sg"),
    "it": ("3", "sg"),
    "we": ("1", "pl"),
    "they": ("3", "pl"),
}

_AUXILIARIES: dict[str, tuple[str, str, str]] = {
    # token: (root, tense, number)
    "am": ("be", "pres", "1sg"),
    "is": ("be", "pres", "sg"),
    "are": ("be", "pres", "pl"),
    "was": ("be", "past", "sg"),
    "were": ("be", "past", "pl"),
    "has": ("have", "pres", "sg"),
    "have": ("have", "pres", "pl"),
    "does": ("do", "pres", "sg"),
    "do": ("do", "pres", "pl"),
    "did": ("do", "past", "any"),
}

_ARTICLES = {"a", "an", "the"}


class EnglishMorphAnalyzer(MorphologicalAnalyzer):
    """Lightweight rule-based English morphological analyzer."""

    language = "en"

    def analyze(self, tokens: list[TokenSpan]) -> list[MorphFeatures]:
        features: list[MorphFeatures] = []
        for tok in tokens:
            low = tok.text.lower()
            if low in _PRONOUNS:
                person, number = _PRONOUNS[low]
                features.append(
                    MorphFeatures(
                        token=tok.text,
                        start=tok.start,
                        end=tok.end,
                        root=low,
                        pos="PRON",
                        person=person,
                        number=number,
                    )
                )
            elif low in _AUXILIARIES:
                root, tense, number = _AUXILIARIES[low]
                features.append(
                    MorphFeatures(
                        token=tok.text,
                        start=tok.start,
                        end=tok.end,
                        root=root,
                        pos="AUX",
                        tense=tense,
                        number=number,
                    )
                )
            elif low in _ARTICLES:
                features.append(
                    MorphFeatures(
                        token=tok.text,
                        start=tok.start,
                        end=tok.end,
                        root=low,
                        pos="DET",
                    )
                )
            elif low.endswith("ing") and len(low) > 5:
                features.append(
                    MorphFeatures(
                        token=tok.text,
                        start=tok.start,
                        end=tok.end,
                        root=low[:-3],
                        pos="VERB",
                        tense="prog",
                        suffix="ing",
                    )
                )
            elif low.endswith("ed") and len(low) > 4:
                features.append(
                    MorphFeatures(
                        token=tok.text,
                        start=tok.start,
                        end=tok.end,
                        root=low[:-2],
                        pos="VERB",
                        tense="past",
                        suffix="ed",
                    )
                )
            else:
                features.append(
                    MorphFeatures(
                        token=tok.text,
                        start=tok.start,
                        end=tok.end,
                        root=low,
                        pos="WORD",
                    )
                )
        return features
