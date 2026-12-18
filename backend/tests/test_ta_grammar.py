from __future__ import annotations

from app.grammar.factory import create_grammar_engine


def test_tamil_subject_verb_agreement() -> None:
    engine = create_grammar_engine(enable_languagetool=False)
    res = engine.correct("நான் இங்கே வருகிறார்கள்")
    assert res.language == "ta"
    assert res.corrected_text == "நான் இங்கே வருகிறேன்"

    res2 = engine.correct("அவள் பள்ளிக்கு செல்கிறான்")
    assert res2.corrected_text == "அவள் பள்ளிக்கு செல்கிறாள்"


def test_tamil_clean_passthrough() -> None:
    engine = create_grammar_engine(enable_languagetool=False)
    clean = engine.correct("நான் இன்று வேலை செய்கிறேன்")
    assert clean.language == "ta"
    assert clean.corrected_text == "நான் இன்று வேலை செய்கிறேன்"
