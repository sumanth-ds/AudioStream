from __future__ import annotations

from typing import Optional

from app.grammar.dictionary import DictionaryChecker
from app.grammar.engine import GrammarEngine
from app.grammar.languagetool_service import LanguageToolService
from app.grammar.morphology.en import EnglishMorphAnalyzer
from app.grammar.morphology.hi import HindiMorphAnalyzer
from app.grammar.morphology.kn import KannadaMorphAnalyzer
from app.grammar.morphology.ta import TamilMorphAnalyzer
from app.grammar.morphology.te import TeluguMorphAnalyzer
from app.grammar.rules.en import EnglishRuleSet
from app.grammar.rules.hi import HindiRuleSet
from app.grammar.rules.kn import KannadaRuleSet
from app.grammar.rules.ta import TamilRuleSet
from app.grammar.rules.te import TeluguRuleSet


def create_grammar_engine(enable_languagetool: Optional[bool] = None) -> GrammarEngine:
    """Construct the default Hybrid Rule-Based Grammar Engine for en, hi, te, kn, ta."""
    dictionary = DictionaryChecker()
    languagetool = LanguageToolService(enabled=enable_languagetool)
    engine = GrammarEngine(dictionary=dictionary, languagetool=languagetool)

    engine.register_language(
        "en",
        EnglishMorphAnalyzer(),
        EnglishRuleSet(languagetool=languagetool, dictionary=dictionary),
    )
    engine.register_language(
        "hi",
        HindiMorphAnalyzer(),
        HindiRuleSet(dictionary=dictionary),
    )
    engine.register_language(
        "te",
        TeluguMorphAnalyzer(),
        TeluguRuleSet(dictionary=dictionary),
    )
    engine.register_language(
        "kn",
        KannadaMorphAnalyzer(),
        KannadaRuleSet(dictionary=dictionary),
    )
    engine.register_language(
        "ta",
        TamilMorphAnalyzer(),
        TamilRuleSet(languagetool=languagetool, dictionary=dictionary),
    )
    return engine
