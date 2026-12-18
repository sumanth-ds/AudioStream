from __future__ import annotations

from app.grammar.models import MorphFeatures, TokenSpan
from app.grammar.morphology.base import MorphologicalAnalyzer

_HI_PRONOUNS: dict[str, tuple[str, str, str | None]] = {
    "मैं": ("1", "sg", None),
    "हम": ("1", "pl", None),
    "तू": ("2", "sg", None),
    "तुम": ("2", "pl", None),
    "आप": ("2", "pl", None),
    "वह": ("3", "sg", None),
    "यह": ("3", "sg", None),
    "वे": ("3", "pl", None),
    "ये": ("3", "pl", None),
}

_HI_AUX: dict[str, tuple[str, str, str | None]] = {
    # token: (tense, number, person)
    "हूँ": ("pres", "sg", "1"),
    "हूं": ("pres", "sg", "1"),
    "है": ("pres", "sg", "3"),
    "हैं": ("pres", "pl", None),
    "हो": ("pres", "pl", "2"),
    "था": ("past", "sg", None),
    "थी": ("past", "sg", None),
    "थे": ("past", "pl", None),
    "थीं": ("past", "pl", None),
}


class HindiMorphAnalyzer(MorphologicalAnalyzer):
    """Lightweight Hindi morphological analyzer for pronouns, auxiliaries, and verb/noun suffixes."""

    language = "hi"

    def analyze(self, tokens: list[TokenSpan]) -> list[MorphFeatures]:
        features: list[MorphFeatures] = []
        for tok in tokens:
            w = tok.text
            if w in _HI_PRONOUNS:
                person, number, gender = _HI_PRONOUNS[w]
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
            elif w in _HI_AUX:
                tense, number, person = _HI_AUX[w]
                gender = "m" if w in {"था", "थे"} else ("f" if w in {"थी", "थीं"} else None)
                features.append(
                    MorphFeatures(
                        token=w,
                        start=tok.start,
                        end=tok.end,
                        root="हो",
                        pos="AUX",
                        tense=tense,
                        number=number,
                        person=person,
                        gender=gender,
                    )
                )
            elif w.endswith(("ता", "ती", "ते")) and len(w) > 2:
                suffix = w[-2:]
                gender = "m" if suffix in {"ता", "ते"} else "f"
                number = "pl" if suffix == "ते" else "sg"
                features.append(
                    MorphFeatures(
                        token=w,
                        start=tok.start,
                        end=tok.end,
                        root=w[:-2],
                        pos="VERB",
                        tense="pres_part",
                        gender=gender,
                        number=number,
                        suffix=suffix,
                    )
                )
            else:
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
