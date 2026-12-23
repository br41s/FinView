"""Production scales to zero, so whatever `backend.app` imports is paid by whoever opens
FinView first. The heavy libraries load on first use (`services/lazy_import.py`)."""

import os
import subprocess
import sys

from backend.services.lazy_import import lazy_module

HEAVY = ("yfinance", "pandas", "numpy", "pdfplumber", "openpyxl", "aiohttp", "bs4")


def test_startup_does_not_import_the_heavy_libraries(tmp_path):
    # A fresh interpreter: the test process has long since imported them all.
    code = (
        "import sys, backend.app; "
        f"print('LOADED', [m for m in {HEAVY!r} if m in sys.modules])"
    )
    env = {**os.environ, "FINVIEW_DATABASE_URL": f"sqlite:///{tmp_path / 'startup.db'}"}
    out = subprocess.run(
        [sys.executable, "-c", code], env=env, capture_output=True, text=True, timeout=60
    )
    assert out.returncode == 0, out.stderr
    assert "LOADED []" in out.stdout


def test_patching_through_the_stand_in_patches_the_real_module(monkeypatch):
    import json

    lazy = lazy_module("json")
    assert lazy.loads("[1]") == [1]
    with monkeypatch.context() as m:
        m.setattr(lazy, "loads", lambda _s: "patched")
        assert json.loads("[1]") == "patched"
    assert json.loads("[1]") == [1]
    assert lazy.loads("[1]") == [1]
