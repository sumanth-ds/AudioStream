from __future__ import annotations

from app.grammar.models import MorphFeatures, TokenSpan
from app.grammar.morphology.base import MorphologicalAnalyzer

_TE_PRONOUNS: dict[str, tuple[str, str, str | None]] = {
    "నేను": ("1", "sg", None),
    "మేము": ("1", "pl", None),
    "మనము": ("1", "pl", None),
    "నువ్వు": ("2", "sg", None),
    "నీవు": ("2", "sg", None),
    "మీరు": ("2", "pl", None),
    "అతడు": ("3", "sg", "m"),
    "అతను": ("3", "sg", "m"),
    "ఆమె": ("3", "sg", "f"),
    "అది": ("3", "sg", "n"),
    "ఇది": ("3", "sg", "n"),
    "వారు": ("3", "pl", None),
    "వీరు": ("3", "pl", None),
}

# Common finite verb PNG suffixes in Telugu: suffix -> (person, number, gender)
_TE_VERB_SUFFIXES: list[tuple[str, str, str, str | None]] = [
    ("ాను", "1", "sg", None),
    ("ాము", "1", "pl", None),
    ("ావు", "2", "sg", None),
    ("ారు", "2/3", "pl", None),
    ("ాడు", "3", "sg", "m"),
    ("ంది", "3", "sg", "f/n"),
    ("ది", "3", "sg", "f/n"),
    ("ను", "1", "sg", None),
    ("ము", "1", "pl", None),
    ("వు", "2", "sg", None),
    ("రు", "2/3", "pl", None),
    ("డు", "3", "sg", "m"),
]


class TeluguMorphAnalyzer(MorphologicalAnalyzer):
    """Telugu morphological analyzer for pronouns and finite verb PNG suffixes."""

    language = "te"

    def analyze(self, tokens: list[TokenSpan]) -> list[MorphFeatures]:
        features: list[MorphFeatures] = []
        for tok in tokens:
            w = tok.text
            if w in _TE_PRONOUNS:
                person, number, gender = _TE_PRONOUNS[w]
                features.append(
                    MorphFeatures(
                        token=w,
                        start=tok.start,
                        end=tok.end,
                        root=w,
                        pos="PRON",
                        person=person,
                        number=number,
                        gender=gender,
                    )
                )
                continue

            matched_verb = False
            if len(w) > 4:
                for suffix, person, number, gender in _TE_VERB_SUFFIXES:
                    if w.endswith(suffix):
                        features.append(
                            MorphFeatures(
                                token=w,
                                start=tok.start,
                                end=tok.end,
                                root=w[: -len(suffix)],
                                pos="VERB",
                                person=person,
                                number=number,
                                gender=gender,
                                suffix=suffix,
                            )
                        )
                        matched_verb = True
                        break
            if not matched_verb:
                features.append(
                    MorphFeatures(
                        token=w,
                        start=tok.start,
                        end=tok.end,
                        root=w,
                        pos="WORD",
                    )
                )
        return features
