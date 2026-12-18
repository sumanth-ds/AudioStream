from __future__ import annotations

import os
from fastapi.testclient import TestClient

os.environ["ENABLE_LANGUAGETOOL"] = "false"

from app.main import app  # noqa: E402

client = TestClient(app)


def test_grammar_languages_endpoint() -> None:
    resp = client.get("/api/grammar/languages")
    assert resp.status_code == 200
    data = resp.json()
    assert set(data["supported_languages"]) == {"en", "hi", "kn", "ta", "te"}
    assert data["offline"] is True
    assert data["uses_llm"] is False


def test_grammar_correct_endpoint() -> None:
    resp = client.post(
        "/api/grammar/correct",
        json={"text": "he are eating a apple", "language_hint": "en"},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["language"] == "en"
    assert data["corrected_text"] == "He is eating an apple"
