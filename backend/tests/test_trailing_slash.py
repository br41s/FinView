"""Next.js drops the trailing slash before it proxies `/api/*`.

So a route declared only as "/" is never reached from the web: creating an account or
an alternative investment answered 405 while every test, which called the slashed path,
passed. Each one needs its twin without the slash.
"""

from backend.app import app


def _operations() -> set[tuple[str, str]]:
    return {
        (method, route.path)
        for route in app.routes
        for method in getattr(route, "methods", None) or ()
    }


def test_every_slashed_route_also_answers_without_the_slash():
    operations = _operations()
    slashed = {(m, p) for m, p in operations if p.startswith("/api/") and p.endswith("/")}
    assert ("POST", "/api/accounts/") in slashed  # the check is looking at something
    missing = sorted((m, p) for m, p in slashed if (m, p.rstrip("/")) not in operations)
    assert missing == []
