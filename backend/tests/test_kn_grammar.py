from __future__ import annotations

from app.grammar.factory import create_grammar_engine


def test_kannada_subject_verb_agreement() -> None:
    engine = create_grammar_engine(enable_languagetool=False)
    res = engine.correct("ನಾನು ಮನೆಗೆ ಬರುತ್ತಾರೆ")
    assert res.language == "kn"
    assert res.corrected_text == "ನಾನು ಮನೆಗೆ ಬರುತ್ತೇನೆ"

    res2 = engine.correct("ಅವಳು ಶಾಲೆಗೆ ಹೋಗುತ್ತಾನೆ")
    assert res2.corrected_text == "ಅವಳು ಶಾಲೆಗೆ ಹೋಗುತ್ತಾಳೆ"


def test_kannada_clean_passthrough() -> None:
    engine = create_grammar_engine(enable_languagetool=False)
    clean = engine.correct("ನಾವು ಇಂದು ಕೆಲಸ ಮಾಡುತ್ತೇವೆ")
    assert clean.language == "kn"
    assert clean.corrected_text == "ನಾವು ಇಂದು ಕೆಲಸ ಮಾಡುತ್ತೇವೆ"
