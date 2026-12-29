"""장마감 후보를 보관하고 예정된 시가로 전진 성과를 정산한다."""
from datetime import datetime, time, timezone

import numpy as np
import pandas as pd

from config import BENCH_FOR_LABEL, FEE, SLIP

HORIZON = 20
TOP_GROUPS = (1, 3, 10)
COST = FEE + SLIP


def session_date(session) -> str:
    return pd.Timestamp(session).date().isoformat()


def completed_session(calendar, now: datetime):
    date = pd.Timestamp(now).tz_convert("America/New_York").date().isoformat()
    session = calendar.date_to_session(date, direction="previous")
    return session if calendar.session_close(session) <= now else calendar.previous_session(session)


def add_signal(records: dict, snapshot: dict, calendar) -> None:
    day = snapshot["as_of"]
    if day in records:
        return
    entry = calendar.next_session(day)
    exit_session = calendar.session_offset(entry, HORIZON)
    if pd.Timestamp(snapshot["generated_at"]) >= calendar.session_open(entry):
        raise ValueError("다음 거래일 시가가 지난 후보는 전진 기록에 등록할 수 없습니다.")
    records[day] = {
        "generated_at": snapshot["generated_at"],
        "model_version": snapshot["model"]["version"],
        "entry": session_date(entry),
        "exit": session_date(exit_session),
        "picks": [{key: pick[key] for key in ("rank", "ticker", "score")} for pick in snapshot["picks"]],
    }


def settle_signals(records: dict, prices: pd.DataFrame, as_of: str) -> dict:
    due = [record for record in records.values() if record["exit"] <= as_of and "result" not in record]
    dates = {r[key] for r in due for key in ("entry", "exit")}
    tickers = {p["ticker"] for r in due for p in r["picks"]} | {BENCH_FOR_LABEL}
    sources = pd.to_datetime(sorted(dates))
    prices = prices.loc[prices["ticker"].isin(tickers) & prices["date"].isin(sources)]
    # 배당 조정 시가를 종목과 SPY에 동일하게 적용한다.
    adj_open = (prices["open"] * prices["adj"] / prices["close"]).where(
        (prices["open"] > 0) & (prices["adj"] > 0) & (prices["close"] > 0))
    lookup = dict(zip(zip(prices["ticker"], prices["date"].dt.strftime("%Y-%m-%d")), adj_open))
    cost_factor = (1 - COST) / (1 + COST)

    def net_return(ticker, entry, exit_day):
        start, end = lookup.get((ticker, entry)), lookup.get((ticker, exit_day))
        if start is None or end is None or not (np.isfinite(start) and np.isfinite(end)):
            return None
        return float(end / start * cost_factor - 1)

    for record in due:
        entry, exit_day = record["entry"], record["exit"]
        benchmark = net_return(BENCH_FOR_LABEL, entry, exit_day)
        if benchmark is None:
            continue
        for pick in record["picks"]:
            if "excess" in pick:
                continue
            value = net_return(pick["ticker"], entry, exit_day)
            if value is not None:
                pick["excess"] = round(value - benchmark, 8)
        if all("excess" in pick for pick in record["picks"]):
            record["result"] = True

    groups = {}
    for size in TOP_GROUPS:
        averages = []
        for record in records.values():
            picks = record["picks"][:size]
            if len(picks) == size and all("excess" in pick for pick in picks):
                averages.append(sum(pick["excess"] for pick in picks) / size)
        groups[str(size)] = {
            "samples": len(averages),
            "mean_excess": round(float(np.mean(averages)), 8) if averages else None,
            "hit_rate": round(float(np.mean(np.array(averages) > 0)), 8) if averages else None,
        }

    recent = []
    for day, record in sorted(records.items(), reverse=True)[:10]:
        top = record["picks"][0]
        status = ("settled" if record.get("result") else
                  "missing_prices" if record["exit"] <= as_of else "pending")
        recent.append({"as_of": day, "exit": record["exit"], "ticker": top["ticker"],
                       "status": status, "excess": top.get("excess")})
    return {"groups": groups, "recent": recent, "horizon_days": HORIZON, "cost_per_side": COST}


def next_release_deadline(calendar, session) -> str:
    next_day = pd.Timestamp(calendar.next_session(session)).date()
    return datetime.combine(next_day, time(23, 55), tzinfo=timezone.utc).isoformat()
