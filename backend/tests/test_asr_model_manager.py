from pathlib import Path
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

from app.asr.model_manager import ASRModelManager
from app.asr.router import get_model_manager
from app.main import app


def test_list_models_contains_int8_and_fp32(tmp_path: Path) -> None:
    mgr = ASRModelManager(cache_root=tmp_path)
    data = mgr.list_models()
    ids = [m["id"] for m in data["models"]]
    assert "indic-conformer-600m-int8" in ids
    assert "indic-conformer-600m-fp32" in ids


def test_fp32_requires_hf_token(tmp_path: Path) -> None:
    mgr = ASRModelManager(cache_root=tmp_path)
    with patch.dict("os.environ", {"HF_TOKEN": ""}, clear=False):
        with pytest.raises(ValueError, match="gated on Hugging Face"):
            mgr.start_download("indic-conformer-600m-fp32")


def test_download_and_delete_lifecycle(tmp_path: Path) -> None:
    mgr = ASRModelManager(cache_root=tmp_path)

    def fake_snapshot_download(repo_id: str, local_dir: str, token=None) -> str:
        out = Path(local_dir) / "model.onnx"
        out.write_bytes(b"0" * 1024)
        return str(local_dir)

    import sys
    import types

    fake_hf = types.ModuleType("huggingface_hub")
    fake_hf.snapshot_download = fake_snapshot_download  # type: ignore[attr-defined]

    with patch.dict(sys.modules, {"huggingface_hub": fake_hf}):
        state = mgr.start_download("indic-conformer-600m-int8")
        assert state["id"] == "indic-conformer-600m-int8"

        import time

        for _ in range(50):
            info = mgr.get_model_info("indic-conformer-600m-int8")
            if info["status"] in ("ready", "error"):
                break
            time.sleep(0.05)

    assert info["status"] == "ready"
    assert info["percent"] == 100

    deleted = mgr.delete_model("indic-conformer-600m-int8")
    assert deleted["status"] == "idle"


def test_asr_router_endpoints() -> None:
    client = TestClient(app)
    resp = client.get("/api/asr/models")
    assert resp.status_code == 200
    body = resp.json()
    assert "models" in body
    assert len(body["models"]) == 2

    bad = client.post("/api/asr/models/download", json={"model_id": "unknown-model"})
    assert bad.status_code == 404

    assert get_model_manager() is not None
