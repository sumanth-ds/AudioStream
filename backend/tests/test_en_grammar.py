from __future__ import annotations

from app.grammar.factory import create_grammar_engine


def test_english_subject_verb_agreement_and_articles() -> None:
    engine = create_grammar_engine(enable_languagetool=False)
    res = engine.correct("he are eating a apple")
    assert res.language == "en"
    assert res.corrected_text == "He is eating an apple"
    assert res.used_fallback is False


def test_english_repeated_word_and_clean_passthrough() -> None:
    engine = create_grammar_engine(enable_languagetool=False)
    rep = engine.correct("They are are ready.")
    assert rep.corrected_text == "They are ready."

    clean = engine.correct("She is reading an interesting book.")
    assert clean.corrected_text == "She is reading an interesting book."
    assert clean.applied_corrections == []
