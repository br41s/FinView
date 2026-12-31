"""The portfolio through time, results by period and the filters of the Dividendos page."""

from datetime import date, datetime, timedelta
from decimal import Decimal as D

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from backend.models import (
    Account,
    Base,
    DividendHistory,
    ExchangeRate,
    ListingProfile,
    PriceCache,
    PriceHistory,
    TickerMap,
    Transaction,
    User,
)
from backend.services.dividends import history, ledger, overview, performance, timeline
from backend.services.dividends.market import Rates, Series
from backend.services.dividends.scope import Scope

TODAY = date(2026, 6, 15)  # a Monday
EBRO, KO, GONE = "ES0112501012", "US1912161007", "FR0000000001"


@pytest.fixture
def db():
    engine = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(engine)
    session = sessionmaker(bind=engine)()
    history._failed_until.clear()
    yield session
    session.close()


def _fridays(first: str, *closes: float) -> list[tuple[date, float]]:
    start = date.fromisoformat(first)
    return [(start + timedelta(days=7 * i), c) for i, c in enumerate(closes)]


def _history(db, ticker, closes, payments=()):
    db.add(PriceHistory(ticker=ticker, closes=[[d.isoformat(), c] for d, c in closes]))
    db.add(DividendHistory(ticker=ticker, payments=list(payments), fetched_at=datetime.now()))


@pytest.fixture
def account(db):
    user = User(email="a@example.com", name="A", password_hash="x")
    db.add(user)
    db.flush()
    account = Account(user_id=user.id, broker="IBKR", account_id="1", name="IBKR")
    db.add(account)
    db.add_all([TickerMap(isin=KO, yahoo_ticker="KO"), TickerMap(isin=GONE, yahoo_ticker="GONE.PA")])
    for week in range(20):
        db.add(ExchangeRate(
            rate_date=date(2026, 2, 6) + timedelta(days=7 * week), currency="USD", rate=D("1.25")))
    db.commit()
    return account


def _tx(db, account, kind, day, isin, qty, net, gross=None):
    db.add(Transaction(
        account_id=account.id, type=kind, trade_date=date.fromisoformat(day), isin=isin,
        name=isin, quantity=D(qty), price=D(1), gross_amount=D(gross or net), net_amount_eur=D(net),
    ))
    db.commit()


def _price(db, isin, price):
    db.add(PriceCache(isin=isin, price=D(price), fetched_date=TODAY))
    db.commit()


@pytest.fixture
def ebro(db, account):
    """10 shares at 10, 10 more at 12, 5 sold at 15; a dividend of 9 gross, 7.29 net."""
    _history(db, "EBRO.MC", _fridays("2026-05-15", 10, 11, 12, 15, 15), [["2026-06-03", "0.5", "EUR"]])
    _tx(db, account, "BUY", "2026-05-12", EBRO, "10", "100")
    _tx(db, account, "BUY", "2026-05-26", EBRO, "10", "120")
    _tx(db, account, "SELL", "2026-06-04", EBRO, "5", "75")
    _tx(db, account, "DIVIDEND", "2026-06-05", EBRO, "0", "7.29", "9")
    _price(db, EBRO, "16")
    return account


def test_value_cost_and_return_worked_out_by_hand(db, ebro):
    out = timeline.build(db, ebro.user_id, today=TODAY)
    assert out["days"] == [
        "2026-05-15", "2026-05-22", "2026-05-29", "2026-06-05", "2026-06-12", "2026-06-15"]
    assert out["value_eur"] == [100, 110, 240, 225, 225, 240]  # the last one is Cartera's
    assert out["cost_eur"] == [100, 100, 220, 170, 170, 170]
    # x 110/100, x 240/(110+120), x (225+75)/240, x 1, x 240/225
    index = [1, 1.1, 1.147826, 1.434783, 1.434783, 1.530435]
    assert out["index"]["price"] == pytest.approx(index, abs=2e-6)
    assert out["index"]["gross"][3] == pytest.approx(1.147826 * 309 / 240, abs=2e-6)
    assert out["index"]["net"][3] == pytest.approx(1.147826 * 307.29 / 240, abs=2e-6)
    assert (out["included"], out["missing"]) == (1, [])


def test_money_put_in_is_not_a_gain(db, account):
    _history(db, "EBRO.MC", _fridays("2026-05-15", 10, 10, 10, 10, 10))
    _tx(db, account, "BUY", "2026-05-12", EBRO, "10", "100")
    _tx(db, account, "BUY", "2026-06-02", EBRO, "1000", "10000")
    _price(db, EBRO, "10")
    assert set(timeline.build(db, account.user_id, today=TODAY)["index"]["price"]) == {1.0}


def test_dollars_become_euros_at_each_days_rate(db, account):
    _history(db, "KO", _fridays("2026-05-15", 50, 50, 50, 50, 50))
    db.query(ExchangeRate).filter(ExchangeRate.rate_date >= date(2026, 6, 5)).update({"rate": 1})
    _tx(db, account, "BUY", "2026-05-12", KO, "1", "40")
    _price(db, KO, "50")
    assert timeline.build(db, account.user_id, today=TODAY)["value_eur"] == [40, 40, 40, 50, 50, 50]


def test_what_cannot_be_drawn_is_named_with_its_reason(db, ebro):
    _tx(db, ebro, "BUY", "2026-05-12", KO, "1", "40")  # never read
    _history(db, "GONE.PA", _fridays("2026-05-15", 10, 10, 10, 10, 10))
    _tx(db, ebro, "SELL", "2026-05-20", GONE, "3", "30")  # its purchase is not imported
    out = timeline.build(db, ebro.user_id, today=TODAY)
    assert {m["isin"]: (m["reason"], m["open"]) for m in out["missing"]} == {
        KO: ("unread", True), GONE: ("incomplete_ledger", False)}
    assert out["value_eur"][-1] == 240  # neither adds anything to the line


def test_a_split_the_ledger_does_not_know_leaves_the_share_out(db, account):
    # Bought at 20; Yahoo now counts two shares for each of those and says 10.
    _history(db, "EBRO.MC", _fridays("2026-05-08", 10, 10, 10, 10, 10, 10))
    _tx(db, account, "BUY", "2026-05-12", EBRO, "10", "200")
    _price(db, EBRO, "20")
    out = timeline.build(db, account.user_id, today=TODAY)
    assert out["missing"][0]["reason"] == "other_shares" and out["value_eur"] == []


def test_a_hole_in_the_prices_is_not_a_zero(db, account):
    _history(db, "EBRO.MC", _fridays("2026-06-05", 10, 10))
    _tx(db, account, "BUY", "2026-05-12", EBRO, "10", "100")
    _price(db, EBRO, "10")
    assert timeline.build(db, account.user_id, today=TODAY)["missing"][0]["reason"] == "no_history"


def test_unknown_cost_hides_the_cost_line_and_not_the_value(db, account):
    _history(db, "EBRO.MC", _fridays("2026-05-15", 10, 10, 10, 10, 10))
    _tx(db, account, "BUY", "2026-05-12", EBRO, "10", "100")
    _tx(db, account, "SPINOFF", "2026-06-01", EBRO, "1", "0")
    _price(db, EBRO, "10")
    out = timeline.build(db, account.user_id, today=TODAY)
    assert out["cost_eur"] == [100, 100, 100, None, None, None]
    assert out["value_eur"][-1] == 110


def test_benchmarks_put_their_dividends_back_in(db, ebro):
    _history(db, "EXW1.DE", _fridays("2026-05-15", 50, 50, 49, 49, 49), [["2026-05-27", "1", "EUR"]])
    [stoxx] = timeline.build(db, ebro.user_id, today=TODAY)["benchmarks"]
    assert stoxx["name"] == "Euro Stoxx 50"
    assert stoxx["values"] == pytest.approx([50, 50, 49.98, 49.98, 49.98, 49.98])


def test_todays_shares_held_all_along(db, ebro):
    row = db.query(DividendHistory).filter_by(ticker="EBRO.MC").one()
    row.payments = [["2024-06-03", "0.4", "EUR"], ["2025-06-03", "0.5", "EUR"], ["2026-06-03", "0.6", "EUR"]]
    db.commit()
    out = timeline.build(db, ebro.user_id, today=TODAY)
    years = {y["year"]: y["eur"] for y in out["backtest_income"]}
    assert (years[2023], years[2024], years[2025]) == (0, 6, 7.5) and 2026 not in years
    assert out["backtest_yield"][-1] == {"day": "2026-06-15", "pct": 4.0}  # 0.6 / 15
    assert out["backtest_holdings"] == 1


def test_nothing_imported_gives_an_empty_page(db, account):
    out = timeline.build(db, account.user_id, today=TODAY)
    assert (out["days"], out["value_eur"], out["included"], out["missing"]) == ([], [], 0, [])
    assert performance.build(db, account.user_id, TODAY)["totals"]["all"]["total_eur"] is None


def test_another_user_sees_nothing(db, ebro):
    other = User(email="b@example.com", name="B", password_hash="x")
    db.add(other)
    db.commit()
    assert timeline.build(db, other.id, today=TODAY)["value_eur"] == []
    assert performance.operations(db, other.id) == {"capital": [], "rows": []}
    assert overview.build(db, other.id, TODAY)["securities"] == []


# ── results by period ────────────────────────────────────────────────


def test_a_period_starts_from_what_the_shares_were_worth(db, ebro):
    out = performance.build(db, ebro.user_id, TODAY, since=date(2026, 5, 22))
    [row] = out["rows"]
    # 240 now + 75 sold + 7.29 paid - 110 at the start - 120 bought
    assert (row["start_eur"], row["bought_eur"], row["total_eur"]) == (110, 120, 92.29)
    assert row["total_pct"] == 40.13 and row["irr_pct"] is None
    assert row["realized_eur"] == 25  # 75 - 5 x 10


def test_sold_securities_have_their_own_total(db, ebro):
    _tx(db, ebro, "BUY", "2026-01-12", GONE, "3", "30")
    _tx(db, ebro, "SELL", "2026-03-02", GONE, "3", "45")
    out = performance.build(db, ebro.user_id, TODAY)
    gone = next(r for r in out["rows"] if r["isin"] == GONE)
    assert (gone["open"], gone["value_eur"], gone["realized_eur"]) == (False, 0, 15)
    assert out["totals"]["closed"] == {"total_eur": 15, "total_pct": 50}
    assert out["totals"]["all"]["total_eur"] == 15 + out["totals"]["open"]["total_eur"]
    later = performance.build(db, ebro.user_id, TODAY, since=date(2026, 5, 22))
    assert GONE not in {r["isin"] for r in later["rows"]}


def test_a_period_without_a_starting_price_has_no_result(db, ebro):
    db.query(PriceHistory).delete()
    db.commit()
    out = performance.build(db, ebro.user_id, TODAY, since=date(2026, 5, 22))
    assert out["rows"][0]["reason"] == "unread" and out["totals"]["open"]["total_eur"] is None


def test_lots_are_first_in_first_out_and_an_unknown_cost_spreads(db, account):
    _tx(db, account, "SPINOFF", "2026-01-01", EBRO, "1", "0")
    _tx(db, account, "BUY", "2026-01-02", EBRO, "2", "20")
    _tx(db, account, "SELL", "2026-01-03", EBRO, "1", "12")
    txs = ledger.trades(db, account.user_id)
    days = [date(2026, 1, 2), date(2026, 1, 3)]
    assert ledger.cost_through(txs, days) == [None, 20]
    assert ledger.realized(txs, None) is None
    _tx(db, account, "SELL", "2026-01-04", EBRO, "1", "12")
    assert ledger.realized(ledger.trades(db, account.user_id), date(2026, 1, 3)) == 2


# ── filters and refresh ──────────────────────────────────────────────


def test_filters_narrow_every_view_and_not_the_choices(db, ebro):
    _tx(db, ebro, "BUY", "2026-05-12", KO, "1", "40")
    db.add(ListingProfile(isin=KO, ticker="KO", quote_type="EQUITY"))
    db.commit()
    uid = ebro.user_id
    for scope, want in (
        (Scope(country="US"), {KO}), (Scope(isin=EBRO), {EBRO}), (Scope(kind="stock"), {KO}),
        (Scope(kind="unknown"), {EBRO}), (Scope(kind="etf"), set()), (Scope(), {KO, EBRO}),
    ):
        assert {r["isin"] for r in performance.build(db, uid, TODAY, scope)["rows"]} == want
        assert {r["isin"] for r in performance.operations(db, uid, scope)["rows"]} == want
        out = overview.build(db, uid, TODAY, scope)
        assert out["summary"]["holdings"] == len(want)
        assert {s["isin"] for s in out["securities"]} == {KO, EBRO}


def test_shares_no_longer_held_are_read_last_and_once(db, ebro, monkeypatch):
    _tx(db, ebro, "BUY", "2026-01-12", GONE, "3", "30")
    _tx(db, ebro, "SELL", "2026-03-02", GONE, "3", "45")
    _tx(db, ebro, "BUY", "2026-05-12", KO, "1", "40")
    asked = []

    def fetch(ticker, today):
        asked.append(ticker)
        return history.Answer([], closes=[(date(2026, 6, 12), 5.0)])

    monkeypatch.setattr(history, "fetch", fetch)
    assert timeline.refresh(db, ebro.user_id, 10) == {"checked": 6, "pending": 0}
    assert asked[-1] == "GONE.PA" and "KO" in asked
    assert history.load_closes(db, ["KO"]) == {"KO": [(date(2026, 6, 12), 5.0)]}
    db.query(DividendHistory).update({"fetched_at": datetime.now() - timedelta(days=5)})
    db.commit()
    assert "GONE.PA" not in history.due(db, {"KO"}, {"GONE.PA"})


def test_weekly_closes_keep_the_last_session_and_divide_pence():
    import pandas as pd

    series = pd.Series(
        [100.0, 110.0, float("nan"), 120.0], index=pd.to_datetime(
            ["2026-06-01", "2026-06-04", "2026-06-05", "2026-06-08"]))
    assert history._weekly(series, "ULVR.L") == [(date(2026, 6, 4), 1.1), (date(2026, 6, 8), 1.2)]


def test_an_old_value_or_rate_is_no_value(db, account):
    series = Series([(date(2026, 1, 2), 1.0)])
    assert series.at(date(2026, 1, 16)) == 1.0
    assert series.at(date(2026, 1, 17)) is None and series.at(date(2026, 1, 1)) is None
    rates = Rates(db, {"USD", "TWD"}, date(2026, 1, 1))
    assert rates.to_eur(10, "EUR", TODAY) == 10 and rates.to_eur(10, "TWD", TODAY) is None
    assert rates.to_eur(10, "USD", date(2026, 3, 2)) == 8


def test_allocation_keeps_each_account_apart_and_unknowns_unknown(db, ebro):
    from backend.api.portfolio import portfolio_allocation

    second = Account(user_id=ebro.user_id, broker="ING", account_id="2", name="ING")
    db.add(second)
    db.commit()
    _tx(db, second, "BUY", "2026-06-01", EBRO, "2", "30")
    _tx(db, ebro, "BUY", "2026-06-01", KO, "1", "50")
    rows = portfolio_allocation(db, db.get(User, ebro.user_id))
    found = {(r["isin"], r["broker"]): r for r in rows}
    assert found[EBRO, "IBKR"]["value_eur"] == 240 and found[EBRO, "ING"]["value_eur"] == 32
    assert found[KO, "IBKR"]["value_eur"] is None and found[KO, "IBKR"]["cost_eur"] == 50
    assert found[KO, "IBKR"]["currency"] == "USD" and found[KO, "IBKR"]["country"] == "US"


def test_what_was_paid_goes_by_the_name_of_the_share(db, ebro):
    """IBKR's dividend rows carry the whole payment as their name."""
    paid = db.query(Transaction).filter_by(type="DIVIDEND").one()
    paid.name = "EBRO(ES0112501012) Cash Dividend EUR 0.50 per Share"
    db.commit()
    assert {r["name"] for r in overview.build(db, ebro.user_id, TODAY)["received"]} == {EBRO}
