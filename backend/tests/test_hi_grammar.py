from __future__ import annotations

from app.grammar.factory import create_grammar_engine


def test_hindi_mein_main_and_aux_agreement() -> None:
    engine = create_grammar_engine(enable_languagetool=False)
    res = engine.correct("में घर जाता हूँ")
    assert res.language == "hi"
    assert res.corrected_text == "मैं घर जाता हूँ"

    res2 = engine.correct("हम स्कूल जाता है")
    assert res2.corrected_text == "हम स्कूल जाता हैं"


def test_hindi_gender_past_aux_and_clean() -> None:
    engine = create_grammar_engine(enable_languagetool=False)
    res = engine.correct("वह घर जाती था")
    assert res.corrected_text == "वह घर जाती थी"

    clean = engine.correct("मैं अभी काम करता हूँ।")
    assert clean.corrected_text == "मैं अभी काम करता हूँ।"
    assert clean.applied_corrections == []
