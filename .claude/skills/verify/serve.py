"""Runs the real backend and frontend on a throwaway database with invented data.

    <venv>/bin/python .claude/skills/verify/serve.py [--incomplete] [--backend 4500] [--frontend 4501]

Sign in with verify@example.com / verify-local. The two imports go through the real
API; only what Yahoo and the ECB would answer (today's prices, the USD rate) is
written straight to the database. --incomplete adds a holding with no price and
shares received with unknown cost, so the totals must close to "—".

No FINVIEW_* variable is passed on, and the backend's outgoing requests go to a
dead proxy: no provider, model or mailbox is ever reached. Ctrl+C or SIGTERM stops
both servers and deletes the database.
"""

import argparse
import os
import signal
import subprocess
import sys
import tempfile
import time
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
SECRET = "throwaway-secret-only-for-local-verification"
EMAIL, PASSWORD = "verify@example.com", "verify-local"

TR_CSV = [
    "date,category,type,name,symbol,shares,price,amount,fee,tax,currency",
    "2024-03-01,TRADING,BUY,FCC,ES0122060314,100,10,-1001,1,,EUR",
    "2024-04-02,TRADING,BUY,Apple,US0378331005,10,120,-1201,1,,EUR",
    "2024-05-02,TRADING,BUY,Siemens,DE0007236101,5,200,-1001,1,,EUR",
]
# IBKR sells 4 Apple that by FIFO are Trade Republic's: 799.00 - 4 x 120.10 = 318.60,
# not the 198.60 the statement reports. The dividend is 22 USD at 1.10: 20.00 gross.
IBKR_CSV = """\
Statement,Data,Period,"January 1, 2025 - December 31, 2025"
Account Information,Data,Account,U0000000
Account Information,Data,Name,Verify
Account Information,Data,Base Currency,EUR
Trades,Data,Order,Forex,USD,EUR.USD,"2025-01-02, 10:00:00",100,1.10,,-110,0,,0,0,
Trades,Data,Order,Stocks,USD,AAPL,"2025-03-03, 10:00:00",10,165,165,-1650,-1.10,1651.10,0,0,O
Trades,Data,Order,Stocks,USD,AAPL,"2025-09-01, 10:00:00",-4,220,220,880,-1.10,-660.44,218.46,0,C
Dividends,Data,USD,2025-05-15,AAPL(US0378331005) Cash Dividend USD 2.20 per Share (Ordinary Dividend),22
Withholding Tax,Data,USD,2025-05-15,AAPL(US0378331005) Cash Dividend USD 2.20 per Share - US Tax,-3.30,
Financial Instrument Information,Data,Stocks,AAPL,APPLE INC,265598,US0378331005,AAPL,NASDAQ,1,COMMON,
Realized & Unrealized Performance Summary,Data,Stocks,AAPL,0,198.60,0,0,0,198.60,0,0,0,0,0,198.60,
"""
INCOMPLETE = [
    "2024-06-03,TRADING,BUY,Bono inventado,ES0999999993,3,100,-301,1,,EUR",
    "2024-07-01,CORPORATE_ACTION,SPIN_OFF,AENA,ES0105046017,4,,,,,EUR",
]
# ISIN, ticker, currency, listed price, previous close. USD is 1.10 per euro.
PRICES = [
    ("ES0122060314", "FCC.MC", "EUR", "16", "15.80"),
    ("US0378331005", "AAPL", "USD", "220", "225"),
    ("DE0007236101", "SIE.DE", "EUR", "230", "228"),
    ("ES0105046017", "AENA.MC", "EUR", "25", "25"),
]
# What Yahoo would say of the dividends: (days ago, amount per share, currency), oldest first,
# then days from today to the next ex-date, pay date and results. Siemens stays unread.
DIVIDENDS = {
    "AAPL": ([(d, "0.50" if d > 365 else "0.55", "USD") for d in range(1050, 0, -91)], (52, 60, 30)),
    "FCC.MC": ([(d, "0.40" if d > 365 else "0.50", "EUR") for d in (905, 540, 175)], (None,) * 3),
}

# Closes of those two and of one index fund, straight between these points and today's: what was
# paid in TR_CSV and IBKR_CSV has to match them, or the history leaves the share out.
CLOSES = {
    "AAPL": ([("2017-01-06", 30), ("2024-04-02", 132), ("2025-03-03", 165), ("2025-09-01", 220)], 220),
    "FCC.MC": ([("2017-01-06", 7), ("2024-03-01", 10)], 16),
    "EUNL.DE": ([("2017-01-06", 40), ("2024-03-01", 90)], 120),
}


def weekly(points: list[tuple[str, float]], last: float, today: date) -> list[list]:
    known = [(date.fromisoformat(d), p) for d, p in points] + [(today, last)]
    closes = []
    for (start, a), (end, b) in zip(known, known[1:], strict=False):
        days = (end - start).days
        closes += [
            [(start + timedelta(days=n)).isoformat(), round(a + (b - a) * n / days, 4)]
            for n in range(days)
            if (start + timedelta(days=n)).weekday() == 4
        ]
    return [*closes, [today.isoformat(), last]]


def seed_market_data() -> None:
    from decimal import Decimal

    from backend.database import SessionLocal, ensure_schema
    from backend.models import (
        Base,
        DividendHistory,
        ExchangeRate,
        PriceCache,
        PriceHistory,
        TickerMap,
    )

    ensure_schema(Base.metadata)
    today, usd = date.today(), Decimal("1.10")
    with SessionLocal() as db:
        db.add(TickerMap(isin="US0378331005", yahoo_ticker="AAPL"))
        for week in range(540):
            day = today - timedelta(days=7 * week)
            db.add(ExchangeRate(rate_date=day, currency="USD", rate=usd))
        for ticker, (points, last) in CLOSES.items():
            db.add(PriceHistory(ticker=ticker, closes=weekly(points, last, today)))
        for isin, ticker, currency, price, previous in PRICES:
            fx = usd if currency == "USD" else None
            db.add(PriceCache(
                isin=isin, yahoo_ticker=ticker, price=Decimal(price) / (fx or 1),
                original_currency=currency, original_price=Decimal(price), fx_rate=fx,
                previous_close=Decimal(previous), fetched_date=today,
            ))
        for ticker, (paid, ahead) in DIVIDENDS.items():
            ex, pay, results = (d and today + timedelta(days=d) for d in ahead)
            db.add(DividendHistory(
                ticker=ticker, ex_date=ex, pay_date=pay, earnings_date=results,
                payments=[[(today - timedelta(days=d)).isoformat(), a, c] for d, a, c in paid],
                fetched_at=datetime.now(timezone.utc).replace(tzinfo=None),
            ))
        db.add(DividendHistory(
            ticker="EUNL.DE", payments=[], fetched_at=datetime.now(timezone.utc).replace(tzinfo=None),
        ))
        db.commit()


def wait_for(url: str, process: subprocess.Popen, seconds: int = 120) -> None:
    import httpx

    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        if process.poll() is not None:
            sys.exit(f"{url}: the server exited with code {process.returncode}")
        try:
            httpx.get(url, timeout=60, trust_env=False)
            return
        except httpx.TransportError:
            time.sleep(0.5)
    sys.exit(f"{url} did not answer in {seconds}s")


def seed_user(api: str, tr_rows: list[str]) -> None:
    import httpx

    with httpx.Client(base_url=api, timeout=120, trust_env=False) as client:
        answer = client.post("/api/auth/register", json={
            "email": EMAIL, "name": "Verify", "password": PASSWORD, "accept_terms": True,
        })
        answer.raise_for_status()
        client.headers["Authorization"] = f"Bearer {answer.json()['token']}"
        for broker, csv in (("tr", "\n".join(tr_rows)), ("ibkr", IBKR_CSV)):
            client.post(
                f"/api/imports/{broker}", files={"file": (f"{broker}.csv", csv, "text/csv")}
            ).raise_for_status()


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--incomplete", action="store_true")
    parser.add_argument("--backend", type=int, default=4500)
    parser.add_argument("--frontend", type=int, default=4501)
    args = parser.parse_args()
    api, web = f"http://localhost:{args.backend}", f"http://localhost:{args.frontend}"
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))

    # `next dev` rewrites this tracked file; it is put back on exit.
    next_env = ROOT / "frontend" / "next-env.d.ts"
    next_env_before = next_env.read_bytes()
    clean = {k: v for k, v in os.environ.items() if not k.startswith("FINVIEW_")}
    children: list[subprocess.Popen] = []
    with tempfile.TemporaryDirectory(prefix="finview-verify-") as tmp:
        backend_env = {
            **clean,
            "FINVIEW_DATABASE_URL": f"sqlite:///{tmp}/verify.db",
            "FINVIEW_DATA_DIR": tmp,
            "FINVIEW_SECRET_KEY": SECRET,
            "FINVIEW_AUTH_SECRET": SECRET,
            "FINVIEW_FRONTEND_URL": web,
            # As in production: no background workers.
            "FINVIEW_REQUEST_SCOPED_RUNTIME": "true",
            # yfinance keeps its cookies and time zones here.
            "XDG_CACHE_HOME": tmp,
        }
        for name in ("HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY"):
            backend_env[name] = backend_env[name.lower()] = "http://127.0.0.1:9"
        backend_env["NO_PROXY"] = backend_env["no_proxy"] = "localhost,127.0.0.1"
        os.environ.clear()
        os.environ.update(backend_env)
        sys.path.insert(0, str(ROOT))
        try:
            seed_market_data()
            children.append(subprocess.Popen(
                [sys.executable, "-m", "uvicorn", "backend.app:app", "--port", str(args.backend)],
                cwd=ROOT, env=backend_env, start_new_session=True,
            ))
            wait_for(f"{api}/api/health", children[-1])
            seed_user(api, TR_CSV + (INCOMPLETE if args.incomplete else []))
            children.append(subprocess.Popen(
                ["pnpm", "dev", "--port", str(args.frontend)],
                cwd=ROOT / "frontend", start_new_session=True,
                env={
                    **clean, "BACKEND_URL": api, "AUTH_URL": web, "AUTH_SECRET": SECRET,
                    "NEXT_PUBLIC_TURNSTILE_SITE_KEY": "", "NEXT_TELEMETRY_DISABLED": "1",
                },
            ))
            wait_for(f"{web}/login", children[-1])
            print(f"\nReady: {web} (API {api}), {EMAIL} / {PASSWORD}", flush=True)
            while all(child.poll() is None for child in children):
                time.sleep(1)
            sys.exit("A server stopped on its own; see above.")
        except KeyboardInterrupt:
            pass
        finally:
            for child in children:
                try:
                    os.killpg(child.pid, signal.SIGTERM)
                    child.wait(timeout=15)
                except ProcessLookupError:
                    pass
                except subprocess.TimeoutExpired:
                    os.killpg(child.pid, signal.SIGKILL)
            next_env.write_bytes(next_env_before)


if __name__ == "__main__":
    main()
