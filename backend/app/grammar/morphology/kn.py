from __future__ import annotations

from app.grammar.models import MorphFeatures, TokenSpan
from app.grammar.morphology.base import MorphologicalAnalyzer

_KN_PRONOUNS: dict[str, tuple[str, str, str | None]] = {
    "ನಾನು": ("1", "sg", None),
    "ನಾವು": ("1", "pl", None),
    "ನೀನು": ("2", "sg", None),
    "ನೀವು": ("2", "pl", None),
    "ಅವನು": ("3", "sg", "m"),
    "ಅವಳು": ("3", "sg", "f"),
    "ಅದು": ("3", "sg", "n"),
    "ಇದು": ("3", "sg", "n"),
    "ಅವರು": ("3", "pl", None),
    "ಇವರು": ("3", "pl", None),
}

_KN_VERB_SUFFIXES: list[tuple[str, str, str, str | None]] = [
    ("ತ್ತೇನೆ", "1", "sg", None),
    ("ತ್ತೇವೆ", "1", "pl", None),
    ("ತ್ತೀರಿ", "2", "pl", None),
    ("ತ್ತಾನೆ", "3", "sg", "m"),
    ("ತ್ತಾಳೆ", "3", "sg", "f"),
    ("ತ್ತಾರೆ", "3", "pl", None),
    ("ತ್ತದೆ", "3", "sg", "n"),
    ("ದೇನೆ", "1", "sg", None),
    ("ದೇವು", "1", "pl", None),
    ("ದರು", "3", "pl", None),
    ("ದನು", "3", "sg", "m"),
    ("ದಳು", "3", "sg", "f"),
]


class KannadaMorphAnalyzer(MorphologicalAnalyzer):
    """Kannada morphological analyzer for pronouns and finite verb PNG suffixes."""

    language = "kn"

    def analyze(self, tokens: list[TokenSpan]) -> list[MorphFeatures]:
        features: list[MorphFeatures] = []
        for tok in tokens:
            w = tok.text
            if w in _KN_PRONOUNS:
                person, number, gender = _KN_PRONOUNS[w]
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

            matched = False
            if len(w) > 5:
                for suffix, person, number, gender in _KN_VERB_SUFFIXES:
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
                        matched = True
                        break
            if not matched:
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
