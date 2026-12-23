"""Heavy third-party modules, imported on first use instead of at startup.

Production scales to zero, so every cold start pays for whatever `backend.app` imports.
yfinance, pandas, pdfplumber and openpyxl were a third of it, and most requests never
touch them: the dashboard reads the database, and prices come from `price_cache`.

`test_startup_imports.py` fails if one of them comes back to the startup path.
"""

import importlib
from types import ModuleType
from typing import Any


class _LazyModule:
    """Stand-in that forwards every attribute to the real module, importing it once.

    Writes and deletes are forwarded too, so patching `yf.Ticker` through the stand-in
    patches yfinance itself, exactly as it did with a plain import.
    """

    def __init__(self, name: str) -> None:
        object.__setattr__(self, "_name", name)

    def _load(self) -> ModuleType:
        # import_module is a dict lookup once loaded, and holds the import lock while
        # loading, so two threads racing on the first use both get the finished module.
        return importlib.import_module(object.__getattribute__(self, "_name"))

    def __getattr__(self, attr: str) -> Any:
        return getattr(self._load(), attr)

    def __setattr__(self, attr: str, value: Any) -> None:
        setattr(self._load(), attr, value)

    def __delattr__(self, attr: str) -> None:
        delattr(self._load(), attr)

    def __repr__(self) -> str:
        return f"<lazy module {object.__getattribute__(self, '_name')!r}>"


def lazy_module(name: str) -> Any:
    """`yf = lazy_module("yfinance")` reads like `import yfinance as yf`, minus the cost."""
    return _LazyModule(name)
