"""Tests for the dashboard watchlist API and quote builder."""

from datetime import date

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from backend.api.watchlist import router as watchlist_router
from backend.database import get_db
from backend.models import Base, FollowedInstrument, User
from backend.services import watchlist_quotes, zonas_clave_analyzer
from backend.services.auth_service import create_access_token, hash_password

PASSWORD = "correct horse battery staple"


@pytest.fixture
def db():
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(engine)
    session = sessionmaker(bind=engine)()
    yield session
    session.close()


@pytest.fixture
def client(db):
    app = FastAPI()
    app.include_router(watchlist_router, prefix="/api")
    app.dependency_overrides[get_db] = lambda: db
    return TestClient(app)


@pytest.fixture(autouse=True)
def _no_name_search(monkeypatch):
    """No network: the name lookup finds nothing unless a test says otherwise."""
    monkeypatch.setattr(zonas_clave_analyzer, "search_tickers", lambda q, n=8: [])


@pytest.fixture(autouse=True)
def _clear_quotes_cache():
    watchlist_quotes._QUOTES_CACHE.clear()
    yield
    watchlist_quotes._QUOTES_CACHE.clear()


def _seed(db, email: str = "a@example.com") -> User:
    user = User(email=email, name="N", password_hash=hash_password(PASSWORD))
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def _auth(user: User) -> dict:
    return {"Authorization": f"Bearer {create_access_token(user.id, user.email)}"}


class FakeYahoo:
    """Fake `_fetch_yahoo_prices` that fills previous/sessions without network."""

    def __init__(self, daily=None, intraday=None):
        self.daily = daily or {}
        self.intraday = intraday or {}
        self.calls = []

    def __call__(
        self,
        tickers,
        *,
        period="5d",
        interval="1d",
        budget=None,
        previous=None,
        sessions=None,
    ):
        self.calls.append((list(tickers), period, interval))
        if interval == "1d":
            prices = {}
            for ticker in tickers:
                closes = self.daily.get(ticker)
                if not closes:
                    continue
                prices[ticker] = closes[-1]
                if previous is not None and len(closes) > 1:
                    previous[ticker] = closes[-2]
                if sessions is not None:
                    sessions[ticker] = [(date(2026, 1, 1), close) for close in closes]
            return prices
        if sessions is not None:
            for ticker in tickers:
                closes = self.intraday.get(ticker)
                if closes:
                    sessions[ticker] = [(date(2026, 1, 1), close) for close in closes]
        return {}


class TestWatchlistApi:
    def test_add_list_delete_happy_path(self, db, client):
        user = _seed(db)

        res = client.post(
            "/api/watchlist",
            json={"ticker": " aapl ", "name": "Apple"},
            headers=_auth(user),
        )
        assert res.status_code == 201
        item = res.json()
        assert item["ticker"] == "AAPL"
        assert item["name"] == "Apple"

        listed = client.get("/api/watchlist", headers=_auth(user))
        assert listed.status_code == 200
        assert [i["ticker"] for i in listed.json()] == ["AAPL"]

        deleted = client.delete(f"/api/watchlist/{item['id']}", headers=_auth(user))
        assert deleted.status_code == 204
        assert client.get("/api/watchlist", headers=_auth(user)).json() == []

    def test_duplicate_add_returns_409(self, db, client):
        user = _seed(db)
        client.post("/api/watchlist", json={"ticker": "AAPL"}, headers=_auth(user))

        res = client.post("/api/watchlist", json={"ticker": "aapl"}, headers=_auth(user))

        assert res.status_code == 409
        assert res.json()["detail"] == "El ticker ya está en la watchlist"

    def test_delete_someone_elses_id_returns_404(self, db, client):
        ana = _seed(db, "ana@example.com")
        luis = _seed(db, "luis@example.com")
        created = client.post("/api/watchlist", json={"ticker": "AAPL"}, headers=_auth(ana)).json()

        res = client.delete(f"/api/watchlist/{created['id']}", headers=_auth(luis))

        assert res.status_code == 404
        assert res.json()["detail"] == "Elemento no encontrado"
        assert len(client.get("/api/watchlist", headers=_auth(ana)).json()) == 1

    def test_delete_keeps_row_when_options_lens_on(self, db, client):
        user = _seed(db)
        row = FollowedInstrument(
            user_id=user.id,
            ticker="AAPL",
            options_enabled=True,
            watch_enabled=True,
        )
        db.add(row)
        db.commit()
        row_id = row.id

        res = client.delete(f"/api/watchlist/{row_id}", headers=_auth(user))

        assert res.status_code == 204
        db.expire_all()
        kept = db.query(FollowedInstrument).filter_by(id=row_id).first()
        assert kept is not None
        assert kept.options_enabled and not kept.watch_enabled

    def test_bulk_dedupes_skips_existing_and_rejects_over_50(self, db, client):
        user = _seed(db)
        client.post("/api/watchlist", json={"ticker": "AAPL"}, headers=_auth(user))

        res = client.post(
            "/api/watchlist/bulk",
            json={"tickers": ["msft", " MSFT ", "AAPL", "  "]},
            headers=_auth(user),
        )
        assert res.status_code == 200
        data = res.json()
        assert [item["ticker"] for item in data["added"]] == ["MSFT"]
        assert "AAPL" in data["skipped"]
        assert data["skipped"] == ["AAPL"]  # blanks are ignored, not reported

        too_many = [f"T{i}" for i in range(51)]
        res = client.post(
            "/api/watchlist/bulk",
            json={"tickers": too_many},
            headers=_auth(user),
        )
        assert res.status_code == 422
        assert res.json()["detail"] == "Máximo 50 tickers por vez"

    def test_empty_ticker_returns_422(self, db, client):
        user = _seed(db)

        res = client.post("/api/watchlist", json={"ticker": "   "}, headers=_auth(user))

        assert res.status_code == 422
        assert res.json()["detail"] == "Ticker vacío"

    def test_quotes_1d_change_from_previous_close(self, db, client, monkeypatch):
        user = _seed(db)
        fake = FakeYahoo(
            daily={"AAPL": [100.0, 110.0]},
            intraday={"AAPL": [105.0, 108.0, 110.0]},
        )
        monkeypatch.setattr(watchlist_quotes, "_fetch_yahoo_prices", fake)
        client.post("/api/watchlist", json={"ticker": "AAPL"}, headers=_auth(user))

        res = client.get("/api/watchlist/quotes?range=1D", headers=_auth(user))

        assert res.status_code == 200
        row = res.json()[0]
        assert row["ticker"] == "AAPL"
        assert row["name"] == "AAPL"
        assert row["currency"] == "USD"
        assert row["price"] == 110.0
        assert row["change_pct"] == 10.0
        assert row["spark"] == [105.0, 108.0, 110.0]

    def test_quotes_1m_uses_index_minus_22_and_none_when_fewer_bars(self, db, client, monkeypatch):
        user = _seed(db)
        long_series = [10.0] * 21 + [11.0]
        fake = FakeYahoo(daily={"AAA": long_series, "BBB": [100.0, 110.0]})
        monkeypatch.setattr(watchlist_quotes, "_fetch_yahoo_prices", fake)
        client.post("/api/watchlist/bulk", json={"tickers": ["AAA", "BBB"]}, headers=_auth(user))

        res = client.get("/api/watchlist/quotes?range=1M", headers=_auth(user))

        assert res.status_code == 200
        rows = {row["ticker"]: row for row in res.json()}
        assert rows["AAA"]["price"] == 11.0
        assert rows["AAA"]["change_pct"] == 10.0
        assert rows["AAA"]["spark"] == long_series
        assert rows["BBB"]["price"] == 110.0
        assert rows["BBB"]["change_pct"] is None
        assert len(fake.calls) == 1

    def test_quotes_l_ticker_divided_by_100(self, db, client, monkeypatch):
        user = _seed(db)
        fake = FakeYahoo(daily={"VOD.L": [100.0, 200.0]})
        monkeypatch.setattr(watchlist_quotes, "_fetch_yahoo_prices", fake)
        client.post("/api/watchlist", json={"ticker": "VOD.L"}, headers=_auth(user))

        res = client.get("/api/watchlist/quotes?range=1D", headers=_auth(user))

        row = res.json()[0]
        assert row["currency"] == "GBP"
        assert row["price"] == 2.0
        assert row["change_pct"] == 100.0
        assert row["spark"] == [1.0, 2.0]

    def test_quotes_missing_ticker_is_none_and_empty(self, db, client, monkeypatch):
        user = _seed(db)
        fake = FakeYahoo(daily={})
        monkeypatch.setattr(watchlist_quotes, "_fetch_yahoo_prices", fake)
        client.post(
            "/api/watchlist",
            json={"ticker": "ZZZZ", "name": "Nada"},
            headers=_auth(user),
        )

        res = client.get("/api/watchlist/quotes", headers=_auth(user))

        row = res.json()[0]
        assert row["name"] == "Nada"
        assert row["price"] is None
        assert row["change_pct"] is None
        assert row["spark"] == []

    def test_empty_watchlist_returns_empty_without_calling_yahoo(self, db, client, monkeypatch):
        user = _seed(db)
        fake = FakeYahoo()
        monkeypatch.setattr(watchlist_quotes, "_fetch_yahoo_prices", fake)

        res = client.get("/api/watchlist/quotes", headers=_auth(user))

        assert res.status_code == 200
        assert res.json() == []
        assert fake.calls == []

    def test_invalid_range_returns_422(self, db, client):
        user = _seed(db)

        res = client.get("/api/watchlist/quotes?range=5Y", headers=_auth(user))

        assert res.status_code == 422

    def test_quotes_cache_serves_second_call(self, db, client, monkeypatch):
        user = _seed(db)
        fake = FakeYahoo(daily={"AAPL": [100.0, 110.0]})
        monkeypatch.setattr(watchlist_quotes, "_fetch_yahoo_prices", fake)
        client.post("/api/watchlist", json={"ticker": "AAPL"}, headers=_auth(user))

        first = client.get("/api/watchlist/quotes?range=1D", headers=_auth(user))
        calls_after_first = len(fake.calls)
        second = client.get("/api/watchlist/quotes?range=1D", headers=_auth(user))

        assert first.status_code == 200
        assert second.status_code == 200
        assert first.json() == second.json()
        assert calls_after_first > 0
        assert len(fake.calls) == calls_after_first


def test_names_filled_from_search_when_missing(db, client, monkeypatch):
    user = _seed(db)
    found = {
        "AAPL": [{"ticker": "AAPL", "name": "Apple Inc.", "exchange": "NASDAQ"}],
        "SAN.MC": [{"ticker": "SAN.MC", "name": "Banco Santander", "exchange": "MCE"}],
    }
    monkeypatch.setattr(zonas_clave_analyzer, "search_tickers", lambda q, n=8: found.get(q, []))

    one = client.post("/api/watchlist", json={"ticker": "aapl"}, headers=_auth(user))
    assert one.json()["name"] == "Apple Inc."

    bulk = client.post(
        "/api/watchlist/bulk", json={"tickers": ["san.mc", "zzzz"]}, headers=_auth(user)
    )
    names = {i["ticker"]: i["name"] for i in bulk.json()["added"]}
    assert names == {"SAN.MC": "Banco Santander", "ZZZZ": ""}

    kept = client.post(
        "/api/watchlist", json={"ticker": "MSFT", "name": "Mine"}, headers=_auth(user)
    )
    assert kept.json()["name"] == "Mine"


def test_invalid_ticker_rejected_and_skipped_in_bulk(db, client):
    user = _seed(db)
    for bad in ["AAPL/../X", "A B", "X" * 21, "?q=1"]:
        res = client.post("/api/watchlist", json={"ticker": bad}, headers=_auth(user))
        assert res.status_code == 422, bad
    for ok in ["^GSPC", "EURUSD=X", "BT-A.L"]:
        res = client.post("/api/watchlist", json={"ticker": ok}, headers=_auth(user))
        assert res.status_code == 201, ok

    bulk = client.post(
        "/api/watchlist/bulk", json={"tickers": ["msft", "a/b"]}, headers=_auth(user)
    )
    assert [i["ticker"] for i in bulk.json()["added"]] == ["MSFT"]
    assert bulk.json()["skipped"] == ["A/B"]


def test_watchlist_capped_per_user(db, client, monkeypatch):
    from backend.api import watchlist as watchlist_api

    monkeypatch.setattr(watchlist_api, "MAX_WATCH", 3)
    user = _seed(db)
    res = client.post(
        "/api/watchlist/bulk", json={"tickers": ["A", "B", "C", "D"]}, headers=_auth(user)
    )
    assert res.status_code == 422
    client.post("/api/watchlist/bulk", json={"tickers": ["A", "B", "C"]}, headers=_auth(user))
    res = client.post("/api/watchlist", json={"ticker": "D"}, headers=_auth(user))
    assert res.status_code == 422
    assert res.json()["detail"] == "La watchlist admite hasta 3 valores"


def test_quotes_cache_sweeps_expired_entries(monkeypatch):
    fake = FakeYahoo(daily={"AAPL": [1.0, 2.0]})
    monkeypatch.setattr(watchlist_quotes, "_fetch_yahoo_prices", fake)
    watchlist_quotes._QUOTES_CACHE[("1D", ("OLD",))] = ({}, 0.0)
    watchlist_quotes.build_quotes([("AAPL", "")], "1D")
    assert ("1D", ("OLD",)) not in watchlist_quotes._QUOTES_CACHE
    assert ("1D", ("AAPL",)) in watchlist_quotes._QUOTES_CACHE
