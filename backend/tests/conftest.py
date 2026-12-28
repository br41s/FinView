"""Shared fixtures."""

import pytest


@pytest.fixture(autouse=True)
def _forget_unpriced_isins():
    """What Yahoo had no price for is remembered for minutes, in the process: one test's
    answer must not silence the next one's question."""
    from backend.services import prices

    prices._unpriced.clear()
    yield
