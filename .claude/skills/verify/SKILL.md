---
name: verify
description: "Check a change to FinView by running the real backend and frontend on a throwaway database with invented holdings, and trying to break it. Use before committing, or calling done, any change to what an import, a figure, the API or a page does. Not for docs, blog text or tests alone."
user-invocable: true
---

People file taxes with these figures: green tests are not enough. Run from the repo root, with
`PY=.venv/bin/python`. No `.venv`? Build one outside the repo:
`UV_PROJECT_ENVIRONMENT=<dir> uv sync --frozen --extra dev --python 3.12`, then `PY=<dir>/bin/python`.
Frontend: `cd frontend && pnpm install --frozen-lockfile`.

1. **Tests.** `$PY -m pytest -q` and `$PY -m ruff check backend scripts` (3 min: background). In
   `frontend/`: `pnpm exec tsc --noEmit`, `pnpm test`, `pnpm lint`. Without `files/` (the owner's broker
   documents) 148 tests skip, most of the PDF and IBKR parsers: say so if you touched those.
   `pnpm build` needs Google Fonts and fails without it; CI and the Vercel preview run it.
2. **Run it**, as a background task: `$PY .claude/skills/verify/serve.py` (http://localhost:4501, API on
   4500; the login is printed). Not `start.sh`: it uses your real database and kills what is on its ports.
   Invented Trade Republic and IBKR files go in through the real import. Worked out by hand: 2025
   dividends 20,00 € gross, net P&L 318,60 € (cross-broker FIFO), portfolio 5.950,00 €.
   Yahoo, the ECB and every other provider are cut off: today's prices and the USD rate are seeded, and
   "no usable answer from Yahoo" in the log is expected. `--incomplete` adds a holding with no price
   and shares with unknown cost.
3. **Look at it.** `node .claude/skills/verify/browse.mjs http://localhost:4501 <scratch dir> /dashboard /portfolio`
   with the pages you changed. It reports HTTP and script errors, sideways scroll and a printed "NaN", at
   phone and desktop width. Then open the screenshots and check the figures by hand: it cannot see a wrong
   number. `--dark` for colours, `--signed-out` for `/` and `/login`. Needs Playwright.
4. **Try to break it.** Do what the change is for, end to end, then the cases that fit:
   - import: the same file twice, an empty or wrong file, a second file for a year already imported,
     a USD row with no exchange rate in the file
   - `--incomplete`: totals must read "—", never a partial sum or a zero
   - the same figure in two places (card, chart, `/api/fiscal/summary/2025`) must agree
   - edit or delete an old trade: do the later years' gains follow?
   - a second account: does it see anything of the first?
   - the same request twice at once (the day's first `/portfolio` once answered 500)
   - prices and tickers: pence, a listing in another currency, one ticker with two ISINs. Yahoo is cut
     off here, so use `backend/tests/test_prices.py`, `test_ticker_map.py` and `test_price_cache_race.py`
   - providers and models: a timeout, a 200 with `null` inside, an event that comes back once resolved.
     Fake them in a test, as the existing ones do
   - a job that did nothing must not look like one that worked: read the rows, not the 200
5. **Stop the server** (its own task only; it deletes its database) and report what you ran and what it
   showed, with the error text of anything that failed. Say what you did not check: live prices, broker
   sync, OpenRouter, Stripe, mail, Postgres (this runs on SQLite) and real broker files. Tell a bug the
   change caused from one already on `main` (check it there); report the second, do not slip a fix in.

## Keep this skill getting better

When a bug gets past these steps, or a step here is wrong, fix this folder in the same PR: a check in
`browse.mjs` or a row in `serve.py` if a script can catch it, else one line in step 4. Only for something
that really happened, and replace or delete lines that stopped earning their place.
