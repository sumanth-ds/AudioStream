from __future__ import annotations

from app.grammar.factory import create_grammar_engine
from app.grammar.language_detector import LanguageDetector
from app.grammar.models import GrammarCandidate
from app.grammar.normalizer import TextNormalizer
from app.grammar.validator import CorrectionValidator


def test_normalizer_whitespace_and_punctuation() -> None:
    norm = TextNormalizer()
    assert norm.normalize("  hello   world ,  test ! ") == "hello world, test!"


def test_language_detector_all_five_scripts() -> None:
    det = LanguageDetector()
    assert det.detect("He are going home")[0] == "en"
    assert det.detect("मैं घर जाता हूँ")[0] == "hi"
    assert det.detect("నేను ఇంటికి వెళ్తున్నాను")[0] == "te"
    assert det.detect("ನಾನು ಮನೆಗೆ ಹೋಗುತ್ತೇನೆ")[0] == "kn"
    assert det.detect("நான் வீட்டிற்கு செல்கிறேன்")[0] == "ta"


def test_validator_preserves_negation_and_digits() -> None:
    val = CorrectionValidator(min_confidence=0.75)
    text = "I do not have 2 apples"
    neg_drop = GrammarCandidate(
        rule_id="BAD_NEG",
        offset=5,
        length=3,
        original="not",
        replacement="",
        message="bad",
        confidence=0.95,
        source="test",
    )
    digit_change = GrammarCandidate(
        rule_id="BAD_NUM",
        offset=14,
        length=1,
        original="2",
        replacement="3",
        message="bad",
        confidence=0.95,
        source="test",
    )
    accepted, rejected = val.validate(text, [neg_drop, digit_change], "en")
    assert accepted == []
    assert len(rejected) == 2


def test_engine_fallback_on_empty_or_unknown() -> None:
    engine = create_grammar_engine(enable_languagetool=False)
    res_empty = engine.correct("   ")
    assert res_empty.used_fallback is True
    assert res_empty.corrected_text == "   "

    res_nums = engine.correct("12345 67890")
    assert res_nums.used_fallback is True
    assert res_nums.corrected_text == "12345 67890"
