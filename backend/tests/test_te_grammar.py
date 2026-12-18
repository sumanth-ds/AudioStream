from __future__ import annotations

from app.grammar.factory import create_grammar_engine


def test_telugu_subject_verb_agreement() -> None:
    engine = create_grammar_engine(enable_languagetool=False)
    res = engine.correct("నేను ఇక్కడ వస్తున్నారు")
    assert res.language == "te"
    assert res.corrected_text == "నేను ఇక్కడ వస్తున్నాను"

    res2 = engine.correct("వారు ఇప్పుడు వస్తున్నాను")
    assert res2.corrected_text == "వారు ఇప్పుడు వస్తున్నారు"


def test_telugu_clean_passthrough() -> None:
    engine = create_grammar_engine(enable_languagetool=False)
    clean = engine.correct("నేను ఈరోజు పని చేస్తున్నాను")
    assert clean.language == "te"
    assert clean.corrected_text == "నేను ఈరోజు పని చేస్తున్నాను"
