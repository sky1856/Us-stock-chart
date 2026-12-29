import json
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

import exchange_calendars as xcals
import numpy as np
import pandas as pd

from live_prices import chart_bars
import release_backtest
import release_daily
import tracking


class ReleaseTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.calendar = xcals.get_calendar("XNYS", start="2024-01-01", end="2027-12-31")

    def snapshot(self, day="2026-12-24", when="2026-12-24T23:30:00+00:00"):
        return {"as_of": day, "generated_at": when, "model": {"version": "a20"},
                "picks": [{"rank": i + 1, "ticker": f"T{i}", "score": .07 - i * .001}
                          for i in range(10)]}

    def test_holiday_and_early_close(self):
        before = pd.Timestamp("2026-12-24T17:50:00Z")
        after = pd.Timestamp("2026-12-24T18:01:00Z")
        self.assertEqual(tracking.session_date(tracking.completed_session(self.calendar, before)), "2026-12-23")
        self.assertEqual(tracking.session_date(tracking.completed_session(self.calendar, after)), "2026-12-24")
        self.assertEqual(tracking.next_release_deadline(self.calendar, "2026-12-24"),
                         "2026-12-28T23:55:00+00:00")

    def test_duplicate_day_is_immutable_and_late_day_is_rejected(self):
        records = {}
        tracking.add_signal(records, self.snapshot(), self.calendar)
        same = self.snapshot()
        same["picks"][0]["ticker"] = "REPLACEMENT"
        tracking.add_signal(records, same, self.calendar)
        self.assertEqual(records[same["as_of"]]["picks"][0]["ticker"], "T0")
        self.assertEqual(records[same["as_of"]]["entry"], "2026-12-28")
        self.assertEqual(records[same["as_of"]]["exit"], "2027-01-27")
        with self.assertRaisesRegex(ValueError, "진입|다음 거래일"):
            tracking.add_signal({}, self.snapshot(when="2026-12-28T14:30:00+00:00"), self.calendar)

    def test_uses_exact_sessions_and_only_complete_group(self):
        records = {}
        tracking.add_signal(records, self.snapshot(), self.calendar)
        record = records["2026-12-24"]
        entry, exit_day = record["entry"], record["exit"]
        rows = []
        for ticker in ["SPY", "T0", "T1", "T2"]:
            for date, o in ((entry, 100), (exit_day, 110 if ticker == "SPY" else 120)):
                rows.append({"date": pd.Timestamp(date), "ticker": ticker, "open": o, "close": 100, "adj": 100})
        prices = pd.DataFrame(rows)
        self.assertEqual(tracking.settle_signals(records, prices, entry)["recent"][0]["status"], "pending")
        summary = tracking.settle_signals(records, prices, exit_day)
        self.assertEqual(summary["groups"]["1"]["samples"], 1)
        self.assertEqual(summary["groups"]["3"]["samples"], 1)
        self.assertEqual(summary["groups"]["10"]["samples"], 0)
        self.assertEqual(summary["recent"][0]["status"], "missing_prices")
        self.assertAlmostEqual(summary["groups"]["1"]["mean_excess"],
                               .1 * (1 - tracking.COST) / (1 + tracking.COST), places=7)
        missing = prices[~((prices["ticker"] == "T0") & (prices["date"] == pd.Timestamp(exit_day)))]
        other = {}
        tracking.add_signal(other, self.snapshot(), self.calendar)
        self.assertEqual(tracking.settle_signals(other, missing, exit_day)["groups"]["1"]["samples"], 0)

    def test_daily_quote_coverage_checks_the_actual_calendar(self):
        end = self.calendar.date_to_session("2026-12-29")
        dates = self.calendar.sessions_window(end, -release_daily.WARMUP_SESSIONS)
        self.assertEqual(len(dates), 257)
        stocks = {f"U{i}" for i in range(40)}
        essential = set(release_daily.C.BENCHMARKS + release_daily.C.SECTOR_ETFS + ["^VIX"])
        last = pd.DataFrame({"ticker": sorted(stocks | essential), "date": end})
        previous = pd.DataFrame([(t, day) for t in release_daily.C.BENCHMARKS for day in dates[:-1]],
                                columns=["ticker", "date"])
        prices = pd.concat([last, previous], ignore_index=True)
        self.assertEqual(release_daily.check_quotes(prices, self.calendar, end, stocks)[0], stocks)
        with self.assertRaisesRegex(RuntimeError, "거래일 누락"):
            release_daily.check_quotes(prices.iloc[:-1], self.calendar, end, stocks)
        with self.assertRaisesRegex(RuntimeError, "기준시세 누락"):
            release_daily.check_quotes(prices[prices["ticker"] != "^VIX"], self.calendar, end, stocks)
        with self.assertRaisesRegex(RuntimeError, "유니버스 시세 부족"):
            release_daily.check_quotes(prices[~prices["ticker"].isin({"U1", "U2", "U3"})],
                                       self.calendar, end, stocks)

    def test_backtest_gates_partial_or_duplicate_inputs(self):
        days = pd.DatetimeIndex(["2026-12-28", "2026-12-29"])
        symbols = {f"T{i}" for i in range(10)}
        rows = []
        for day in days:
            for ticker in sorted(symbols):
                rows.append(dict(date=day, ticker=ticker, pred_lgb=.1, pred_xgb=.1,
                                 pred_cat=.1, pred_ens=.1))
        pred = pd.DataFrame(rows)
        self.assertEqual(len(release_backtest.review_predictions(pred, symbols, days)), 20)
        with self.assertRaisesRegex(ValueError, "후보가 누락"):
            release_backtest.review_predictions(pred.iloc[:-1], symbols, days)
        with self.assertRaisesRegex(ValueError, "중복"):
            release_backtest.review_predictions(pd.concat([pred, pred.head(1)]), symbols, days)
        pred.loc[0, "pred_cat"] = np.nan
        with self.assertRaisesRegex(ValueError, "구성 모델"):
            release_backtest.review_predictions(pred, symbols, days)

    def test_vcp_helper_uses_existing_engine(self):
        dates = self.calendar.sessions_window("2026-12-29", -release_daily.WARMUP_SESSIONS)
        close = np.linspace(100, 195, len(dates))
        close[-21:-1] = [201, 197, 186, 182, 183, 188, 189, 193, 194, 194,
                         194, 195, 195, 196, 196, 196, 197, 197, 197, 198]
        close[-1] = 203
        prices = pd.DataFrame({"date": dates, "ticker": "AAA", "close": close,
                               "high": close + .5, "low": close - .5, "volume": 100})
        picks = [{"ticker": "AAA"}]
        self.assertEqual(release_daily.vcp_states(picks, prices, dates), {"AAA": "breakout"})
        self.assertEqual(release_daily.vcp_states(picks, prices.iloc[:-1], dates), {})

    def test_earnings_date_pad_and_unavailable(self):
        with patch("yfinance.Ticker", return_value=SimpleNamespace(calendar={
                "Earnings Date": [pd.Timestamp("2026-12-31"), pd.Timestamp("2027-01-04")]})):
            self.assertEqual(release_daily.earnings_window("AAA", "2026-12-29"), ["2026-12-31", "2027-01-04"])
            self.assertIsNone(release_daily.earnings_window("AAA", "2027-01-04"))

    def test_chart_keeps_actual_and_adjusted_prices_on_exchange_day(self):
        price = {"open":[100], "close":[102], "high":[103], "low":[99], "volume":[1000000]}
        payload = {"chart":{"result":[{
            "timestamp":[int(pd.Timestamp("2026-12-28T14:30:00Z").timestamp())],
            "meta":{"exchangeTimezoneName":"America/New_York"},
            "indicators":{"quote":[price], "adjclose":[{"adjclose":[99]}]},
        }]}}
        r = chart_bars(payload,"AAA").iloc[0]
        self.assertEqual(r["date"], pd.Timestamp("2026-12-28"))
        self.assertEqual((r["open"],r["close"],r["adj"]), (100,102,99))

    def test_output_requires_finite_values_and_retains_prior_file(self):
        with tempfile.TemporaryDirectory() as tmp:
            p = Path(tmp) / "daily.json"
            release_daily.write_json(p, {"valid": 5})
            with self.assertRaises(ValueError):
                release_daily.write_json(p, {"invalid": float("nan")})
            self.assertEqual(json.loads(p.read_text()), {"valid": 5})


if __name__ == "__main__":
    unittest.main()
