from __future__ import annotations

from typing import Optional

from app.grammar.dictionary import DictionaryChecker
from app.grammar.language_detector import LanguageDetector
from app.grammar.languagetool_service import LanguageToolService
from app.grammar.models import CorrectionResult, GrammarCandidate, LanguageCode
from app.grammar.morphology.base import MorphologicalAnalyzer
from app.grammar.normalizer import TextNormalizer
from app.grammar.rules.base import LanguageRuleSet
from app.grammar.validator import CorrectionValidator


class GrammarEngine:
    """
    Hybrid Rule-Based Grammar Engine:
      1. Text Normalization
      2. Language Detection
      3. Morphological Analysis
      4. Grammar Rule Engine (per-language)
      5. Correction Validation
      6. Original Transcript Fallback when uncertain
    """

    def __init__(
        self,
        normalizer: Optional[TextNormalizer] = None,
        detector: Optional[LanguageDetector] = None,
        dictionary: Optional[DictionaryChecker] = None,
        languagetool: Optional[LanguageToolService] = None,
        validator: Optional[CorrectionValidator] = None,
    ) -> None:
        self.normalizer = normalizer or TextNormalizer()
        self.detector = detector or LanguageDetector()
        self.dictionary = dictionary or DictionaryChecker()
        self.languagetool = languagetool or LanguageToolService()
        self.validator = validator or CorrectionValidator()
        self._morph_analyzers: dict[LanguageCode, MorphologicalAnalyzer] = {}
        self._rule_sets: dict[LanguageCode, LanguageRuleSet] = {}

    def register_language(
        self,
        language: LanguageCode,
        morph_analyzer: MorphologicalAnalyzer,
        rule_set: LanguageRuleSet,
    ) -> None:
        """Register an independent morphological analyzer and rule set for a language."""
        self._morph_analyzers[language] = morph_analyzer
        self._rule_sets[language] = rule_set

    def supported_languages(self) -> list[str]:
        return sorted(self._rule_sets.keys())

    def correct(
        self,
        text: str,
        language_hint: Optional[str] = None,
        min_confidence: Optional[float] = None,
    ) -> CorrectionResult:
        if not text or not text.strip():
            return CorrectionResult(
                original_text=text,
                normalized_text=text.strip() if text else "",
                corrected_text=text,
                language="unknown",
                language_confidence=0.0,
                used_fallback=True,
                fallback_reason="empty_input",
            )

        # Stage 1 (initial Unicode/whitespace pass) & Stage 2 (Language Detection)
        pre_norm = self.normalizer.normalize(text, "unknown")
        language, lang_conf = self.detector.detect(pre_norm, language_hint=language_hint)

        if language == "unknown" or lang_conf < 0.5:
            return CorrectionResult(
                original_text=text,
                normalized_text=pre_norm,
                corrected_text=text,
                language=language,
                language_confidence=lang_conf,
                used_fallback=True,
                fallback_reason="uncertain_language_detection",
            )

        # Stage 1b: Script-specific Indic normalization
        normalized = self.normalizer.normalize(text, language)
        tokens = self.normalizer.tokenize_with_spans(normalized)

        # Stage 3: Morphological Analysis
        analyzer = self._morph_analyzers.get(language)
        morphs = analyzer.analyze(tokens) if analyzer is not None else []

        # Stage 4: Independent Grammar Rule Engine
        rule_set = self._rule_sets.get(language)
        candidates: list[GrammarCandidate] = []
        if rule_set is not None:
            candidates.extend(rule_set.check(normalized, tokens, morphs))

        # Stage 5: Correction Validation
        accepted, rejected = self.validator.validate(
            normalized, candidates, language, min_confidence=min_confidence
        )

        # Stage 6: Apply validated edits or preserve original when uncertain
        if not accepted and candidates and rejected:
            # All proposed edits were rejected by validator -> preserve original
            return CorrectionResult(
                original_text=text,
                normalized_text=normalized,
                corrected_text=text,
                language=language,
                language_confidence=lang_conf,
                applied_corrections=[],
                rejected_corrections=rejected,
                used_fallback=True,
                fallback_reason="all_candidates_rejected_by_validator",
            )

        corrected = (
            self.validator.apply_corrections(normalized, accepted)
            if accepted
            else normalized
        )

        return CorrectionResult(
            original_text=text,
            normalized_text=normalized,
            corrected_text=corrected,
            language=language,
            language_confidence=lang_conf,
            applied_corrections=accepted,
            rejected_corrections=rejected,
            used_fallback=False,
        )
