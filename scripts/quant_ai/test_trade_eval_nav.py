"""AIQ-NAV 반례 테스트 — 합성 데이터만 사용, 원본 가격·예측 파일 불필요.

실행: python3 -m pytest scripts/quant_ai/test_trade_eval_nav.py
또는: python3 scripts/quant_ai/test_trade_eval_nav.py
"""
from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
import config as C
import trade_eval as T

C.CASH_RATE = 0.0  # 반례는 비용·이자 0 조건


def _run(opens, closes, cost=0.0):
    dates = pd.bdate_range("2024-01-01", periods=len(opens))
    o = pd.DataFrame({"AAA": opens, "SPY": [100.0] * len(opens),
                      "QQQ": [100.0] * len(opens)}, index=dates, dtype=float)
    c = pd.DataFrame({"AAA": closes, "SPY": [100.0] * len(closes),
                      "QQQ": [100.0] * len(closes)}, index=dates, dtype=float)
    pred = pd.DataFrame({"date": [dates[1]], "ticker": ["AAA"], "pred_ens": [1.0]})
    # rebalance=2 → 진입일 index2, 청산 index4
    return T.simulate(pred, o, c, horizon=2, rebalance=2, top_n=1, cost=cost)


def test_counterexample_gap_down_up():
    # 전일 종가 100 → 시가 50 → 종가 100, 100% 보유·비용 0: 실현수익 0%
    sim = _run([100, 100, 100, 50, 100], [100, 100, 100, 100, 100])
    assert abs(sim["nav"].iloc[-1] - 1.0) < 1e-9, sim["nav"].tolist()
    assert abs(sim["trades"].iloc[0]["ret_net"]) < 1e-9


def test_counterexample_gap_up_down():
    # 반대 경로 100 → 200 → 100 도 동일하게 0%
    sim = _run([100, 100, 100, 200, 100], [100, 100, 100, 100, 100])
    assert abs(sim["nav"].iloc[-1] - 1.0) < 1e-9, sim["nav"].tolist()


def test_cost_once_each_side():
    # 가격 불변, 비용 1%씩: NAV = (1-0.01)/(1+0.01)
    sim = _run([100] * 5, [100] * 5, cost=0.01)
    assert abs(sim["nav"].iloc[-1] - 0.99 / 1.01) < 1e-9, sim["nav"].tolist()
    assert abs(sim["trades"].iloc[0]["ret_net"] - (0.99 / 1.01 - 1)) < 1e-9


def test_no_open_defers_exit_not_entry_price():
    # 청산일(index4) 시가 없음 → 다음 날 시가 120으로 청산, 진입가 청산 아님
    sim = _run([100, 100, 100, 100, np.nan, 120], [100, 100, 100, 100, 110, 120])
    tr = sim["trades"].iloc[0]
    assert tr["exit_px"] == 120.0
    assert tr["deferred_no_open"] >= 1
    assert abs(sim["nav"].iloc[-1] - 1.2) < 1e-9


def test_pf_split_absolute_vs_excess():
    tr = pd.DataFrame({
        "ret_net": [0.10, -0.05, 0.02],
        "excess_net": [-0.02, -0.05, 0.01],
        "spy_ret": [0.12, 0.0, 0.01],
        "entry_date": pd.bdate_range("2024-01-01", periods=3),
        "reason": ["hold"] * 3, "days": [20] * 3,
        "marked_not_exited": [False] * 3,
    })
    m = T.trade_metrics(tr)
    assert abs(m["profit_factor_abs"] - 0.12 / 0.05) < 1e-9
    assert abs(m["profit_factor_excess"] - 0.01 / 0.07) < 1e-9
    assert m["profit_factor"] == m["profit_factor_excess"]


def test_bench_buy_hold_same_cost():
    dates = pd.bdate_range("2024-01-01", periods=3)
    o = pd.DataFrame({"SPY": [100.0, 100.0, 110.0]}, index=dates)
    c = pd.DataFrame({"SPY": [100.0, 105.0, 110.0]}, index=dates)
    m = T.bench_buy_hold(o, c, "SPY", cost=0.01)
    assert abs(m["total"] - (1.1 * 0.99 / 1.01 - 1)) < 1e-9


def test_marked_not_exited_excluded_from_realized_stats():
    # 닷 검수 반례 ①: 마지막 날 시가 없어 미청산인 포지션은 NAV 종가 평가에만
    # 들어가고 거래 수·PF 등 실현 통계에서는 빠져야 한다.
    sim = _run([100, 100, 100, 100, np.nan], [100, 100, 100, 100, 150])
    tr = sim["trades"].iloc[0]
    assert bool(tr["marked_not_exited"]) is True
    assert abs(sim["nav"].iloc[-1] - 1.5) < 1e-9          # NAV에는 종가 평가 반영
    m = T.trade_metrics(sim["trades"])
    assert m["n"] == 0 and m["marked_not_exited"] == 1     # 실현 통계에는 미포함
    # 실현 거래와 섞여도 미청산의 큰 평가이익이 PF를 부풀리지 않는다
    mixed = pd.DataFrame({
        "ret_net": [0.10, -0.05, 0.50],
        "excess_net": [0.10, -0.05, 0.50],
        "spy_ret": [0.0, 0.0, 0.0],
        "entry_date": pd.bdate_range("2024-01-01", periods=3),
        "reason": ["hold"] * 3, "days": [20] * 3,
        "marked_not_exited": [False, False, True],
    })
    m2 = T.trade_metrics(mixed)
    assert m2["n"] == 2 and m2["marked_not_exited"] == 1
    assert abs(m2["profit_factor_abs"] - 0.10 / 0.05) < 1e-9
    assert abs(m2["profit_factor_excess"] - 0.10 / 0.05) < 1e-9


def test_bench_entry_day_close_evaluated_mdd():
    # 닷 검수 반례 ②: QQQ/SPY 진입일 시가 100 → 당일 종가 50 → 회복.
    # 진입일 종가를 1로 덮으면 MDD 0%, 첫 종가부터 평가하면 MDD -50%.
    dates = pd.bdate_range("2024-01-01", periods=3)
    for col in ("QQQ", "SPY"):
        o = pd.DataFrame({col: [100.0, 100.0, 100.0]}, index=dates)
        c = pd.DataFrame({col: [50.0, 100.0, 100.0]}, index=dates)
        m = T.bench_buy_hold(o, c, col, cost=0.0)
        assert abs(m["mdd"] - (-0.5)) < 1e-9, (col, m)
        assert abs(m["total"]) < 1e-9, (col, m)


def test_fixed_hold_beyond_window_is_marked():
    sim = _run([100, 100, 100, 100], [100, 100, 100, 110])
    tr = sim["trades"].iloc[0]
    assert bool(tr["marked_not_exited"])
    assert abs(sim["nav"].iloc[-1] - 1.1) < 1e-9


def test_costs_keep_weights_equal():
    days = pd.bdate_range("2024-01-01", periods=5)
    o = pd.DataFrame({"AAA": 100.0, "BBB": 100.0, "SPY": 100.0}, index=days)
    c = o.copy()
    o.loc[days[4], "BBB"] = c.loc[days[4], "BBB"] = 120.0
    pred = pd.DataFrame({"date": [days[1], days[1]], "ticker": ["AAA", "BBB"], "pred_ens": [2, 1]})
    sim = T.simulate(pred, o, c, horizon=2, top_n=2, cost=0.01)
    assert abs(sim["nav"].iloc[-1] - 1.1 * .99 / 1.01) < 1e-9


if __name__ == "__main__":
    for name, fn in sorted(globals().items()):
        if name.startswith("test_"):
            fn(); print("PASS", name)
