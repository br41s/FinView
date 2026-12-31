"""The Dividendos page: reading Yahoo's history, the forecast's rules and the figures."""

from datetime import date, datetime, timedelta
from decimal import Decimal as D

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from backend.models import (
    Account,
    Base,
    DividendHistory,
    PriceCache,
    TaxLot,
    TickerMap,
    Transaction,
    User,
)
from backend.services import exchange_rates, yahoo_budget
from backend.services.dividends import forecast, history, overview, performance
from backend.services.dividends.history import Answer, Payment

TODAY = date(2026, 6, 15)


def pay(day: str, amount: str, currency: str = "EUR") -> Payment:
    return Payment(date.fromisoformat(day), D(amount), currency)


QUARTERLY = [
    pay(f"{y}-{m}-10", a)
    for y, a in ((2024, "1.0"), (2025, "1.1"))
    for m in ("02", "05", "08", "11")
] + [pay("2026-02-10", "1.2"), pay("2026-05-10", "1.2")]


# ── forecast ─────────────────────────────────────────────────────────


def test_each_payment_of_last_year_comes_once_more_at_the_same_amount():
    ahead = forecast.upcoming(Answer(QUARTERLY), TODAY, [])
    assert [(u.ex_date.isoformat(), u.amount, u.status, u.pay_basis) for u in ahead] == [
        ("2026-08-10", D("1.1"), "estimated", "ex_date"),
        ("2026-11-10", D("1.1"), "estimated", "ex_date"),
        ("2027-02-10", D("1.2"), "estimated", "ex_date"),
        ("2027-05-10", D("1.2"), "estimated", "ex_date"),
    ]


def test_a_published_ex_date_replaces_the_estimate_it_belongs_to():
    answer = Answer(QUARTERLY, date(2026, 8, 20), date(2026, 9, 5))
    ahead = forecast.upcoming(answer, TODAY, [])
    assert len(ahead) == 4
    first = ahead[0]
    assert (first.ex_date, first.pay_date) == (date(2026, 8, 20), date(2026, 9, 5))
    assert (first.status, first.pay_basis, first.amount) == ("announced", "published", D("1.1"))


def test_a_payment_already_gone_ex_and_still_unpaid_is_declared_not_repeated():
    answer = Answer([*QUARTERLY, pay("2026-06-10", "0.5")], date(2026, 6, 10), date(2026, 7, 1))
    ahead = forecast.upcoming(answer, TODAY, [])
    june = [u for u in ahead if u.amount == D("0.5")]
    assert [(u.status, u.pay_date) for u in june] == [("declared", date(2026, 7, 1))]


def test_the_users_own_payments_give_the_delay():
    received = [date(2025, 8, 30), date(2025, 11, 30), date(2020, 1, 1)]
    ahead = forecast.upcoming(Answer(QUARTERLY), TODAY, received)
    assert ahead[0].pay_basis == "estimated"
    assert ahead[0].ex_date == date(2026, 8, 10)
    assert ahead[0].pay_date == date(2026, 8, 30)


def test_a_special_dividend_is_not_forecast_again():
    payments = sorted([*QUARTERLY, pay("2025-12-28", "9")], key=lambda p: p.ex_date)
    assert [p.amount for p in forecast.extraordinary(payments, TODAY)] == [D("9")]
    assert all(u.amount != D("9") for u in forecast.upcoming(Answer(payments), TODAY, []))


def test_a_first_year_of_dividends_is_forecast():
    assert len(forecast.upcoming(Answer([pay("2026-03-01", "1")]), TODAY, [])) == 1


def test_a_stopped_dividend_and_no_dividend_give_nothing():
    old = [pay("2023-05-10", "1"), pay("2024-05-10", "1")]
    assert forecast.upcoming(Answer(old), TODAY, []) == []
    assert forecast.upcoming(Answer([], date(2026, 8, 1)), TODAY, []) == []


def test_29_february_has_a_next_year():
    assert forecast.next_year(date(2028, 2, 29)) == date(2029, 2, 28)


def test_growth_counts_finished_years_only():
    totals = forecast.per_year(QUARTERLY, TODAY)
    assert totals == {2024: D("4.0"), 2025: D("4.4")}
    assert forecast.growth(totals, 2025, 1) == 10.0
    assert forecast.growth(totals, 2025, 3) is None
    assert forecast.years_without_cut(totals, 2025) == 1


def test_growth_needs_one_currency():
    assert forecast.per_year([pay("2024-01-01", "1"), pay("2025-01-01", "1", "USD")], TODAY) == {}


def test_changes_compare_with_the_same_payment_a_year_before():
    got = [(p.ex_date.isoformat(), pct) for p, _, pct in forecast.changes(QUARTERLY, TODAY)]
    assert got == [("2025-08-10", 10.0), ("2025-11-10", 10.0), ("2026-02-10", 9.09),
                   ("2026-05-10", 9.09)]


# ── reading Yahoo ────────────────────────────────────────────────────


@pytest.fixture
def db(monkeypatch):
    engine = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(engine)
    session = sessionmaker(bind=engine)()
    monkeypatch.setattr(
        exchange_rates, "get_rate", lambda c, on: {"EUR": D(1), "USD": D("1.25")}.get(c)
    )
    history._failed_until.clear()
    yield session
    session.close()


def _yahoo(monkeypatch, values, calendar=None):
    import pandas as pd
    import yfinance as yf

    index = pd.date_range("2026-01-01", periods=len(values), tz="Europe/London")
    frame = pd.DataFrame({"Close": 1.0, "Dividends": values}, index=index)
    monkeypatch.setattr(yahoo_budget, "ticker_history", lambda *a, **k: frame)

    class Ticker:
        def __init__(self, _):
            if isinstance(calendar, Exception):
                raise calendar
            self.calendar = calendar or {}

    monkeypatch.setattr(yf, "Ticker", Ticker)


def test_london_pence_and_a_dividend_in_another_currency(monkeypatch):
    _yahoo(monkeypatch, [0.0, 25.0, "0.52 USD", float("nan"), "nonsense"])
    assert history.fetch("ULVR.L", TODAY).payments == [
        Payment(date(2026, 1, 2), D("0.25"), "GBP"),
        Payment(date(2026, 1, 3), D("0.52"), "USD"),
    ]


def test_calendar_dates_are_kept_and_its_failure_does_not_lose_the_history(monkeypatch):
    calendar = {
        "Ex-Dividend Date": date(2026, 8, 1),
        "Dividend Date": date(2026, 8, 20),
        "Earnings Date": [date(2026, 5, 1), date(2026, 7, 30)],
    }
    _yahoo(monkeypatch, [1.0], calendar)
    answer = history.fetch("KO", TODAY)
    assert (answer.ex_date, answer.pay_date, answer.earnings_date) == (
        date(2026, 8, 1), date(2026, 8, 20), date(2026, 7, 30))
    _yahoo(monkeypatch, [1.0], RuntimeError("Yahoo"))
    answer = history.fetch("KO", TODAY)
    assert len(answer.payments) == 1 and answer.ex_date is None


def test_no_rows_is_a_failure_not_a_company_without_dividends(monkeypatch):
    _yahoo(monkeypatch, [])
    assert history.fetch("GONE", TODAY) is None
    _yahoo(monkeypatch, [0.0, 0.0])
    assert history.fetch("BRK-B", TODAY).payments == []


def test_a_failure_is_not_stored_nor_asked_again_at_once(db, monkeypatch):
    asked = []

    def fetch(ticker, today):
        asked.append(ticker)
        return None if ticker == "GONE" else Answer(QUARTERLY)

    monkeypatch.setattr(history, "fetch", fetch)
    assert history.refresh(db, ["GONE", "KO"], 10) == {"checked": 1, "pending": 0}
    assert history.refresh(db, ["GONE", "KO"], 10) == {"checked": 0, "pending": 0}
    assert asked == ["GONE", "KO"]
    assert set(history.load(db, ["GONE", "KO"])) == {"KO"}
    assert history.load(db, ["KO"])["KO"].payments == QUARTERLY


def test_an_old_answer_survives_a_failed_recheck(db, monkeypatch):
    old = datetime.now() - timedelta(days=30)
    db.add(DividendHistory(ticker="KO", payments=[["2026-02-10", "1", "USD"]], fetched_at=old))
    db.commit()
    monkeypatch.setattr(history, "fetch", lambda *a: None)
    assert history.refresh(db, ["KO"], 10)["checked"] == 0
    assert len(history.load(db, ["KO"])["KO"].payments) == 1


def test_a_spent_budget_stops_the_loop(db, monkeypatch):
    monkeypatch.setattr(history, "fetch", lambda *a: pytest.fail("asked with no budget"))
    assert history.refresh(db, ["KO", "PEP"], 0) == {"checked": 0, "pending": 2}


# ── the page's figures ───────────────────────────────────────────────

KO, EBRO = "US1912161007", "ES0112501012"


def _tx(db, account, kind, day, isin, qty, net, gross=None, name="", country=None):
    tx = Transaction(
        account_id=account.id, type=kind, trade_date=date.fromisoformat(day), isin=isin,
        name=name or isin, country=country, quantity=D(qty), price=D(1),
        gross_amount=D(gross or net), net_amount_eur=D(net),
    )
    db.add(tx)
    db.flush()
    return tx


@pytest.fixture
def user(db):
    user = User(email="a@example.com", name="A", password_hash="x")
    db.add(user)
    db.flush()
    ibkr = Account(user_id=user.id, broker="IBKR", account_id="1", name="IBKR")
    ing = Account(user_id=user.id, broker="ING", account_id="2", name="ING")
    db.add_all([ibkr, ing])
    db.flush()
    db.add(TickerMap(isin=KO, yahoo_ticker="KO"))
    for isin, price in ((KO, "50"), (EBRO, "16")):
        db.add(PriceCache(isin=isin, price=D(price), fetched_date=date(2026, 6, 15)))
    _tx(db, ibkr, "BUY", "2024-06-15", KO, "10", "400", country="Estados Unidos")
    _tx(db, ibkr, "DIVIDEND", "2025-08-25", KO, "0", "8.5", "10", country="Estados Unidos")
    _tx(db, ing, "BUY", "2025-01-10", EBRO, "100", "1500", country="España")
    _tx(db, ing, "DIVIDEND", "2025-12-31", EBRO, "0", "53.46", "66", country="España")
    db.add_all([
        DividendHistory(ticker="KO", fetched_at=datetime.now(), payments=[
            [p.ex_date.isoformat(), str(p.amount), "USD"] for p in QUARTERLY]),
        DividendHistory(ticker="EBRO.MC", fetched_at=datetime.now(),
                        payments=[["2026-04-01", "0.66", "EUR"]]),
    ])
    db.commit()
    user.ibkr, user.ing = ibkr, ing
    return user


def test_overview_figures_worked_out_by_hand(db, user):
    out = overview.build(db, user.id, TODAY)
    # KO: 10 x (1.1+1.1+1.2+1.2) USD / 1.25 = 36.80. Ebro: 100 x 0.66 = 66.00.
    assert out["summary"] == {
        "annual_gross_eur": 102.8,
        "annual_net_eur": 84.74,  # 36.80 x 85 % + 66 x 81 %
        "yield_pct": 4.9,  # / (500 + 1600)
        "yield_on_cost_pct": 5.41,  # / (400 + 1500)
        "holdings": 2, "covered": 2, "valued": 2, "costed": 2,
    }
    assert out["missing"] == [] and out["pending"] == 0
    # ING gives the year only: never a month nobody knows.
    months = {(r["key"], r["year"]): r["month"] for r in out["received"]}
    assert months == {(KO, 2025): 8, (EBRO, 2025): None}


def test_an_unread_holding_is_named_and_leaves_both_sides_of_the_yield(db, user):
    db.query(DividendHistory).filter_by(ticker="EBRO.MC").delete()
    db.commit()
    out = overview.build(db, user.id, TODAY)
    assert out["missing"] == [{"isin": EBRO, "name": EBRO, "reason": "unread"}]
    assert out["summary"]["annual_gross_eur"] == 36.8
    assert out["summary"]["yield_pct"] == 7.36  # over KO's 500, not over 2,100


def test_a_currency_without_a_rate_is_missing_never_taken_as_euros(db, user):
    db.query(DividendHistory).filter_by(ticker="KO").update(
        {"payments": [["2026-04-01", "30", "TWD"]]})
    db.commit()
    out = overview.build(db, user.id, TODAY)
    assert [m["reason"] for m in out["missing"]] == ["no_rate"]
    assert out["summary"]["annual_gross_eur"] == 66.0


def test_no_withholding_to_learn_from_gives_no_net(db, user):
    db.query(Transaction).filter_by(type="DIVIDEND").delete()
    db.commit()
    assert overview.build(db, user.id, TODAY)["summary"]["annual_net_eur"] is None


def test_breakdown_adds_up_to_the_forecast(db, user):
    out = overview.breakdown(db, user.id, TODAY)
    for axis in ("sector", "geography"):
        assert sum(b["value_eur"] for b in out[axis]) == pytest.approx(102.8)


def test_another_user_sees_nothing(db, user):
    other = User(email="b@example.com", name="B", password_hash="x")
    db.add(other)
    db.commit()
    assert overview.build(db, other.id, TODAY)["holdings"] == []
    assert overview.build(db, other.id, TODAY)["received"] == []
    assert performance.build(db, other.id, TODAY)["rows"] == []


# ── total return ─────────────────────────────────────────────────────


def test_xirr():
    assert performance.xirr([(date(2024, 1, 1), -100.0), (date(2024, 12, 31), 110.0)]) == 10.0
    assert performance.xirr([(date(2024, 1, 1), -100.0)]) is None
    assert performance.xirr([]) is None


def _rows(db, user):
    out = performance.build(db, user.id, TODAY)
    return out, {r["isin"]: r for r in out["rows"]}


def test_total_return_counts_dividends_sales_and_value(db, user):
    _tx(db, user.ibkr, "SELL", "2025-06-15", KO, "2", "120")
    db.commit()
    out, rows = _rows(db, user)
    ko = rows[KO]  # 8 x 50 + 120 + 8.50 - 400
    assert (ko["total_eur"], ko["price_result_eur"], ko["total_pct"]) == (128.5, 120.0, 32.12)
    assert ko["irr_pct"] > 10 and not ko["irr_approximate"]
    assert rows[EBRO]["total_eur"] == 153.46 and rows[EBRO]["irr_approximate"]
    assert out["totals"]["open"] == {"total_eur": 281.96, "total_pct": 14.84}
    assert performance.operations(db, user.id)["capital"] == [
        {"month": "2024-06", "bought_eur": 400.0, "sold_eur": 0.0},
        {"month": "2025-01", "bought_eur": 1500.0, "sold_eur": 0.0},
        {"month": "2025-06", "bought_eur": 0.0, "sold_eur": 120.0},
    ]


def test_the_brokers_realised_gain_is_not_a_second_sale(db, user):
    _tx(db, user.ibkr, "SELL", "2025-06-15", KO, "2", "120")
    buy = _tx(db, user.ibkr, "BUY", "2025-01-01", KO, "1", "0")
    sell = _tx(db, user.ibkr, "SELL", "2025-12-31", KO, "1", "40")
    db.add(TaxLot(buy_tx_id=buy.id, sell_tx_id=sell.id, isin=KO, quantity_bought=1,
                  quantity_remaining=0, cost_basis_eur=0))
    db.commit()
    assert _rows(db, user)[1][KO]["total_eur"] == 128.5


def test_a_closed_position_that_only_exists_as_a_lot_counts(db, user):
    buy = _tx(db, user.ing, "BUY", "2025-01-01", EBRO, "5", "50")
    sell = _tx(db, user.ing, "SELL", "2025-12-01", EBRO, "5", "80")
    db.add(TaxLot(buy_tx_id=buy.id, sell_tx_id=sell.id, isin=EBRO, quantity_bought=5,
                  quantity_remaining=0, cost_basis_eur=50))
    db.commit()
    assert _rows(db, user)[1][EBRO]["total_eur"] == 183.46


def test_shares_of_unknown_cost_or_price_close_the_total(db, user):
    _tx(db, user.ibkr, "SPINOFF", "2025-02-01", KO, "1", "0")
    db.query(PriceCache).filter_by(isin=EBRO).delete()
    db.commit()
    out, rows = _rows(db, user)
    assert rows[KO]["reason"] == "no_cost" and rows[KO]["total_eur"] is None
    assert rows[EBRO]["reason"] == "no_price" and rows[EBRO]["irr_pct"] is None
    assert out["totals"]["open"] == {"total_eur": None, "total_pct": None}


def test_under_a_year_has_no_annual_rate(db, user):
    db.query(Transaction).filter_by(isin=KO, type="BUY").update({"trade_date": date(2026, 3, 1)})
    db.commit()
    assert _rows(db, user)[1][KO]["irr_pct"] is None
