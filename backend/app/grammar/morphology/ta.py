from __future__ import annotations

from app.grammar.models import MorphFeatures, TokenSpan
from app.grammar.morphology.base import MorphologicalAnalyzer

_TA_PRONOUNS: dict[str, tuple[str, str, str | None]] = {
    "நான்": ("1", "sg", None),
    "நாம்": ("1", "pl", None),
    "நாங்கள்": ("1", "pl", None),
    "நீ": ("2", "sg", None),
    "நீங்கள்": ("2", "pl", None),
    "அவன்": ("3", "sg", "m"),
    "அவள்": ("3", "sg", "f"),
    "அது": ("3", "sg", "n"),
    "இது": ("3", "sg", "n"),
    "அவர்": ("3", "pl", None),
    "அவர்கள்": ("3", "pl", None),
}

_TA_VERB_SUFFIXES: list[tuple[str, str, str, str | None]] = [
    ("கிறேன்", "1", "sg", None),
    ("கிறோம்", "1", "pl", None),
    ("கிறாய்", "2", "sg", None),
    ("கிறீர்கள்", "2", "pl", None),
    ("கிறான்", "3", "sg", "m"),
    ("கிறாள்", "3", "sg", "f"),
    ("கிறார்கள்", "3", "pl", None),
    ("கிறது", "3", "sg", "n"),
    ("றேன்", "1", "sg", None),
    ("றோம்", "1", "pl", None),
    ("றாய்", "2", "sg", None),
    ("றீர்கள்", "2", "pl", None),
    ("றான்", "3", "sg", "m"),
    ("றாள்", "3", "sg", "f"),
    ("றார்கள்", "3", "pl", None),
    ("றது", "3", "sg", "n"),
]


class TamilMorphAnalyzer(MorphologicalAnalyzer):
    """Tamil morphological analyzer for pronouns and finite verb PNG suffixes."""

    language = "ta"

    def analyze(self, tokens: list[TokenSpan]) -> list[MorphFeatures]:
        features: list[MorphFeatures] = []
        for tok in tokens:
            w = tok.text
            if w in _TA_PRONOUNS:
                person, number, gender = _TA_PRONOUNS[w]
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
                for suffix, person, number, gender in _TA_VERB_SUFFIXES:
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
