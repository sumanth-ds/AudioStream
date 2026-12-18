from __future__ import annotations

import logging
import os
import threading
from typing import Optional

from app.grammar.models import GrammarCandidate, LanguageCode

logger = logging.getLogger("audiostream.grammar.languagetool")

try:
    import language_tool_python
except ImportError:
    language_tool_python = None  # type: ignore[assignment]

_LT_LANG_MAP: dict[str, str] = {
    "en": "en-US",
    "ta": "ta",
}


class LanguageToolService:
    """Lazy, thread-safe wrapper around local LanguageTool (Java 17)."""

    def __init__(self, enabled: Optional[bool] = None) -> None:
        env_enabled = os.getenv("ENABLE_LANGUAGETOOL", "true").strip().lower() != "false"
        self._enabled = env_enabled if enabled is None else enabled
        self._tools: dict[str, object] = {}
        self._lock = threading.Lock()
        self._failed_langs: set[str] = set()

    def is_available(self, language: LanguageCode) -> bool:
        return self._enabled and language_tool_python is not None and language in _LT_LANG_MAP

    def _get_tool(self, language: LanguageCode) -> Optional[object]:
        if not self.is_available(language) or language in self._failed_langs:
            return None
        lt_code = _LT_LANG_MAP[language]
        with self._lock:
            if lt_code in self._tools:
                return self._tools[lt_code]
            try:
                tool = language_tool_python.LanguageTool(lt_code)
                self._tools[lt_code] = tool
                logger.info("Initialized local LanguageTool for %s (%s)", language, lt_code)
                return tool
            except Exception as exc:
                logger.warning("LanguageTool unavailable for %s: %s", lt_code, exc)
                self._failed_langs.add(language)
                return None

    def check(
        self,
        text: str,
        language: LanguageCode,
        custom_words: Optional[set[str]] = None,
    ) -> list[GrammarCandidate]:
        tool = self._get_tool(language)
        if tool is None or not text.strip():
            return []

        custom = custom_words or set()
        candidates: list[GrammarCandidate] = []
        try:
            matches = tool.check(text)  # type: ignore[attr-defined]
        except Exception as exc:
            logger.warning("LanguageTool check failed for %s: %s", language, exc)
            return []

        for match in matches:
            replacements = getattr(match, "replacements", []) or []
            if not replacements:
                continue
            offset = int(getattr(match, "offset", 0))
            length = int(getattr(match, "errorLength", 0))
            original = text[offset : offset + length]
            if not original or original.lower() in custom:
                continue

            rule_id = str(getattr(match, "ruleId", "LT_RULE"))
            issue_type = str(getattr(match, "ruleIssueType", "grammar")).lower()
            category = "spelling" if "misspelling" in issue_type else "grammar"
            confidence = 0.85 if category == "grammar" else 0.80

            candidates.append(
                GrammarCandidate(
                    rule_id=rule_id,
                    category=category,  # type: ignore[arg-type]
                    offset=offset,
                    length=length,
                    original=original,
                    replacement=str(replacements[0]),
                    message=str(getattr(match, "message", "LanguageTool suggestion")),
                    confidence=confidence,
                    source="languagetool",
                )
            )
        return candidates
