"""PHASE 3 청산 규칙·마삼룰 검증 — 실제 백테스트 엔진.

채택안(A안 46피처 · 20거래일 보유 · Top10 동일가중 · t+1 시가) 위에 청산 오버레이 4종을 얹어
워크포워드(2017~2026)와 봉인(2022~2026) 두 구간, 편도 비용 0.08%·0.25% 두 단계로 평가한다.

  fixed        고정 20거래일(현행) — PHASE 2 엔진(trade_eval.simulate) 그대로
  atr_trail    고점(종가) 대비 2×ATR14 이탈 → 다음 거래일 시가 청산, 최대 40거래일
  ma20         종가 20일선 이탈 → 다음 거래일 시가 청산, 최대 40거래일
  masan        ^IXIC -3% 이상 하락일(마삼일) 종가 확인 → 다음 시가 전량 청산,
               마지막 마삼일로부터 30일간 마삼일이 없으면 재진입 (--panic: 30일 내 4회 이상 → 60일)

오버레이 변형은 슬롯(최대 10) 포트폴리오로 돌린다: 슬롯이 비면 그날 시가에 직전일 신호 상위종목으로
보충한다(현금 비중은 빈 슬롯만큼). 고정 20일 기준선은 현행 엔진과 수치가 같아야 하므로
trade_eval.simulate 를 그대로 쓴다(동일성 검증 포함).

사용
  python3 scripts/quant_ai/exit_verify.py --validate   # 기준선 동일성 검사만
  python3 scripts/quant_ai/exit_verify.py --all        # 20회 시뮬레이션 + JSON
  python3 scripts/quant_ai/exit_verify.py --grid       # 보유기간 격자 5·10·20·40·60일 (부가: hold_grid_extras.py)
"""
from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
import config as C
import trade_eval as TE

OUT = C.DATA_DIR / "report"
OUT.mkdir(parents=True, exist_ok=True)

TOP_N = C.TOP_N
MAX_HOLD = 40
ATR_MULT = 2.0
MA_LEN = 20
WARM_DAYS = 200
FIRST_ENTRY_OFFSET = 20          # 기준선과 같은 워밍업(첫 진입은 창 시작 20거래일 뒤)


# ---------------------------------------------------------------- 가격·지표
def load_prices_hl(d0, d1):
    start = pd.Timestamp(d0) - pd.Timedelta(days=WARM_DAYS)
    p = pd.read_parquet(C.DATA_DIR / "prices.parquet",
                        columns=["date", "ticker", "open", "high", "low", "close"],
                        filters=[("date", ">=", start), ("date", "<=", pd.Timestamp(d1))])
    p["date"] = pd.to_datetime(p["date"])
    w = {k: p.pivot_table(index="date", columns="ticker", values=k, aggfunc="last")
         for k in ("open", "high", "low", "close")}
    cal = w["close"]["SPY"].dropna().index
    return {k: v.reindex(cal).sort_index() for k, v in w.items()}


def atr_series(w: dict) -> pd.DataFrame:
    h, l, c = w["high"], w["low"], w["close"]
    pc = c.shift(1)
    tr = pd.concat([(h - l).stack(), (h - pc).abs().stack(), (l - pc).abs().stack()], axis=1).max(axis=1)
    return tr.unstack().ewm(alpha=1 / 14, adjust=False, min_periods=14).mean()


def masan_table() -> pd.DataFrame:
    d = pd.read_parquet(C.DATA_DIR / "nasdaq.parquet")
    d["date"] = pd.to_datetime(d["date"])
    d = d.sort_values("date").reset_index(drop=True)
    d["ret"] = d["close"].pct_change()
    d["masan"] = d["ret"] <= -0.03
    return d


def masan_gate(dates: pd.DatetimeIndex, panic: bool = False) -> pd.Series:
    """거래일별 신규 진입 가능(1/0). 마삼일 당일부터 쿨다운 종료 전일까지 0."""
    m = masan_table().set_index("date")["masan"].reindex(dates).fillna(False).to_numpy()
    ok = np.ones(len(dates))
    until = None
    for j, d in enumerate(dates):
        if m[j]:
            win = (dates >= d - pd.Timedelta(days=30)) & (dates <= d)
            cnt = int(m[win].sum())
            until = d + pd.Timedelta(days=60 if (panic and cnt >= 4) else 30)
        if until is not None and d < until:
            ok[j] = 0.0
    return pd.Series(ok, index=dates)


# ---------------------------------------------------------------- 오버레이 시뮬레이터
def sim_overlay(pred: pd.DataFrame, mode: str, cost: float, window: str, panic: bool = False,
                max_hold: int | None = None, first_offset: int | None = None) -> dict:
    """슬롯(최대 TOP_N) 포트폴리오 + 청산 오버레이. 신호 t 종가 → t+1 시가 진입/청산."""
    d0, d1 = TE.WINDOWS[window]
    d1 = str(pred["date"].max().date())
    w = load_prices_hl(d0, d1)
    o, cm_ = w["open"], w["close"]
    dates = cm_.index
    n = len(dates)
    j0 = int(np.argmax(dates >= pd.Timestamp(d0)))

    om = o.to_numpy("float64")
    cm = cm_.to_numpy("float64")
    tk = {t: i for i, t in enumerate(cm_.columns)}
    atr_m = atr_series(w).to_numpy("float64")
    ma_m = cm_.rolling(MA_LEN, min_periods=15).mean().to_numpy("float64")

    cap = max_hold or (MAX_HOLD if mode in ("atr_trail", "ma20") else 20)
    gate = masan_gate(dates, panic) if mode == "masan" else pd.Series(1.0, index=dates)
    gate_v = gate.to_numpy()
    masan_days = set(masan_table().query("masan")["date"]) if mode == "masan" else set()

    pred = pred[pred["date"].isin(dates)]
    order = pred.sort_values(["date", "pred_ens"], ascending=[True, False])
    picks = {d: [t for t in g["ticker"].head(TOP_N * 3) if t in tk]
             for d, g in order.groupby("date", sort=False)}

    cash_d = C.CASH_RATE / 252
    nav, navs, cashws = 1.0, [], []
    positions, trades = [], []
    first = j0 + (FIRST_ENTRY_OFFSET if first_offset is None else first_offset)

    for j in range(j0, n):
        d = dates[j]
        r = 0.0
        # 1) 전일 종가 → 당일 시가 (당일 청산분 포함)
        for p in positions:
            if p["entry"] < j <= p["exit"]:
                a, b = cm[j - 1, p["i"]], om[j, p["i"]]
                if np.isfinite(a) and np.isfinite(b) and a > 0:
                    r += p["w"] * (b / a - 1)
        # 2) 시가 청산
        keep = []
        for p in positions:
            if p["exit"] <= j:
                px = om[j, p["i"]] if np.isfinite(om[j, p["i"]]) else p["last_px"]
                p["exit_px"], p["exit_date"] = float(px), d
                r -= p["w"] * cost
                trades.append(p)
            else:
                keep.append(p)
        positions = keep
        # 3) 시가 보충 — 빈 슬롯을 직전일 신호 상위종목으로
        if j >= first and gate_v[j] > 0 and j + 1 < n:
            free = TOP_N - len(positions)
            if free > 0:
                held = {p["ticker"] for p in positions}
                lst = [t for t in picks.get(dates[j - 1], []) if t not in held]
                for t in lst[:free]:
                    i = tk[t]
                    px = om[j, i]
                    if not (np.isfinite(px) and px > 0):
                        continue
                    positions.append(dict(ticker=t, i=i, entry=j, exit=min(j + cap, n - 1),
                                          entry_px=float(px), last_px=float(px), w=1.0 / TOP_N,
                                          entry_date=d, sig_date=dates[j - 1],
                                          reason="hold", runmax=float(px)))
                    r -= (1.0 / TOP_N) * cost
        # 4) 당일 시가 → 종가
        for p in positions:
            if p["entry"] <= j < p["exit"]:
                a, b = om[j, p["i"]], cm[j, p["i"]]
                if np.isfinite(a) and np.isfinite(b) and a > 0:
                    r += p["w"] * (b / a - 1)
        # 5) 종가 확인 청산 트리거 → 다음 거래일 시가
        for p in positions:
            if p["exit"] <= j + 1:
                continue
            i = p["i"]           # 주의: 튜플 대입으로 쓰면 직전 루프의 i 로 읽힌다
            k = cm[j, i]
            if not np.isfinite(k):
                continue
            if mode == "atr_trail":
                p["runmax"] = max(p["runmax"], k)
                if np.isfinite(atr_m[j, i]) and k < p["runmax"] - ATR_MULT * atr_m[j, i]:
                    p["exit"], p["reason"] = j + 1, "atr"
            elif mode == "ma20":
                if np.isfinite(ma_m[j, i]) and k < ma_m[j, i]:
                    p["exit"], p["reason"] = j + 1, "ma20"
            elif mode == "masan":
                if d in masan_days:
                    p["exit"], p["reason"] = j + 1, "masan"
        held_w = sum(p["w"] for p in positions)
        cw = float(max(0.0, 1.0 - min(held_w, 1.0)))
        r += cw * cash_d
        cashws.append(cw)
        nav *= (1 + r)
        navs.append(nav)

    for p in positions:                      # 마지막 날 잔여 포지션은 종가 평가
        px = cm[-1, p["i"]] if np.isfinite(cm[-1, p["i"]]) else p["last_px"]
        p["exit_px"], p["exit_date"] = float(px), dates[-1]
        p["reason"] = "end" if p["reason"] == "hold" else p["reason"]
        trades.append(p)

    di = {d: k for k, d in enumerate(dates)}
    tr = pd.DataFrame([dict(ticker=p["ticker"], sig_date=p["sig_date"], entry_date=p["entry_date"],
                            exit_date=p["exit_date"], entry_px=p["entry_px"], exit_px=p["exit_px"],
                            w=p["w"], reason=p["reason"], cap_exit=bool(p["reason"] == "hold"),
                            ret_gross=p["exit_px"] / p["entry_px"] - 1,
                            days=di[p["exit_date"]] - di[p["entry_date"]]) for p in trades])
    if len(tr):
        spy_i = tk["SPY"]
        spy_e = np.array([om[di[t], spy_i] for t in tr["entry_date"]])
        spy_x = np.array([om[di[t], spy_i] for t in tr["exit_date"]])
        tr["spy_ret"] = spy_x / spy_e - 1
        tr["ret_net"] = tr["ret_gross"] - 2 * cost
        tr["excess_net"] = tr["ret_gross"] - tr["spy_ret"] - 2 * cost
        tr = tr.sort_values("entry_date").reset_index(drop=True)

    nav_s = pd.Series(navs, index=dates[j0:])
    bench = cm_["SPY"].pct_change().reindex(nav_s.index)
    return dict(trades=tr, nav=nav_s, cash_w=pd.Series(cashws, index=dates[j0:]),
                bench=bench, bench_qqq=cm_["QQQ"].pct_change().reindex(nav_s.index)
                if "QQQ" in cm_.columns else pd.Series(dtype=float))


# ---------------------------------------------------------------- 평가
def turnover(tr: pd.DataFrame, nav: pd.Series) -> dict:
    yrs = max((nav.index[-1] - nav.index[0]).days / 365.25, 1e-9)
    oneway = len(tr) * 2                       # 진입+청산
    return dict(trades_per_year=oneway / yrs, slot_turns_per_year=oneway / yrs / TOP_N,
                rebalances_per_year=len(tr) / yrs)


def exit_mix(tr: pd.DataFrame) -> dict:
    r = tr["reason"].value_counts().to_dict() if len(tr) else {}
    return {k: int(v) for k, v in sorted(r.items())}


def masan_stats(tr: pd.DataFrame) -> dict:
    ex = tr[tr["reason"] == "masan"]
    later = sorted(tr["entry_date"].unique())
    higher = lower = pairs = 0
    diffs = []
    for d_exit, g in ex.groupby("exit_date"):
        nxt = [x for x in later if x > d_exit]
        if not nxt:
            continue
        re_entry = tr[tr["entry_date"] == nxt[0]].set_index("ticker")
        for _, row in g.iterrows():
            if row["ticker"] in re_entry.index:
                px = float(re_entry.loc[row["ticker"], "entry_px"])
                pairs += 1
                diffs.append(px / row["exit_px"] - 1)
                higher += int(px > row["exit_px"])
                lower += int(px <= row["exit_px"])
    return dict(exit_trades=int(len(ex)), exit_days=int(ex["exit_date"].nunique()),
                rebuy_pairs=pairs, rebought_higher=higher, rebought_lower=lower,
                avg_rebuy_diff_pct=float(np.mean(diffs) * 100) if diffs else None)


def run_all() -> dict:
    res = {}
    variants = [("fixed", None), ("fixed40", None), ("atr_trail", None), ("atr20", None),
                ("ma20", None), ("masan", False), ("masan", True)]
    for window in ("WF", "SEALED"):
        pred = TE.load_preds("h20_A", window)
        if pred.empty:
            print(f"h20_A/{window}: 예측 없음")
            continue
        d0, d1 = TE.WINDOWS[window]
        d1 = str(pred["date"].max().date())
        for mode, panic in variants:
            for cost in (0.0008, 0.0025):
                t0 = time.time()
                key = f"{window}|{mode}{'+panic' if panic else ''}|{cost}"
                base_mode = {"fixed40": "none", "atr20": "atr_trail"}.get(mode, mode)
                if mode == "fixed":
                    o, c, _ = TE.load_prices(d0, d1)
                    sim = TE.simulate(pred, o, c, 20, rebalance=20, cost=cost)
                    nav, tr, cw = sim["nav"], sim["trades"], sim["cash_w"]
                    bench = TE.bench_returns(c, "SPY")
                    bench_q = TE.bench_returns(c, "QQQ")
                    extra = {}
                else:
                    mh = {"fixed40": 40, "atr20": 20}.get(mode)
                    sim = sim_overlay(pred, base_mode, cost, window, panic=panic or False,
                                      max_hold=mh)
                    nav, tr, cw = sim["nav"], sim["trades"], sim["cash_w"]
                    bench, bench_q = sim["bench"], sim["bench_qqq"]
                    extra = dict(exit_mix=exit_mix(tr))
                    if mode == "masan":
                        extra["masan"] = masan_stats(tr)
                pm = TE.port_metrics(nav)
                tm = TE.trade_metrics(tr)
                opp = TE.opp_metrics(cw, bench)
                opp_q = TE.opp_metrics(cw, bench_q)
                tv = turnover(tr, nav)
                res[key] = dict(mode=mode, panic=panic, window=window, cost=cost,
                                port=pm, trade=tm, opp=opp, opp_qqq=opp_q, turnover=tv,
                                avg_days=float(tr["days"].mean()) if len(tr) else None,
                                **extra)
                print(f"{window:7} {mode:9}{'+panic' if panic else '':6} cost={cost:.4f} "
                      f"n={tm['n']:>5} ex={tm['excess_mean']*100:+.3f}% hit={tm['hit']:.3f} "
                      f"PF={tm['profit_factor']:.2f} tot={pm['total']*100:+.1f}% "
                      f"cagr={pm['cagr']*100:+.1f}% mdd={pm['mdd']*100:.1f}% sh={pm['sharpe']:.2f} "
                      f"cash={opp['avg_cash']*100:.1f}% net={opp['net_effect']:+.1f} "
                      f"days={res[key]['avg_days']:.1f} ({time.time()-t0:.0f}s)", flush=True)
    (OUT / "phase2_exit_verify.json").write_text(
        json.dumps(res, ensure_ascii=False, indent=1, default=float))
    print("saved", OUT / "phase2_exit_verify.json")
    return res


HOLD_CAPS = (5, 10, 20, 40, 60)
REF_SIGNALS = ("h5_A", "h10_A")     # 이미 저장된 예측(재학습 없음) — 타겟 자체를 바꾼 대조행
REF_CAPS = (5, 10, 20)
COSTS = (0.0008, 0.0025)


def yearly_stats(nav: pd.Series, tr: pd.DataFrame) -> dict:
    """연도별 수익률·MDD(연중 고점 대비)·거래 통계."""
    out = {}
    for y in sorted({d.year for d in nav.index}):
        nv = nav[nav.index.year == y]
        if not len(nv):
            continue
        prev = nav[nav.index < nv.index[0]]
        base = float(prev.iloc[-1]) if len(prev) else 1.0
        rel = nv / base
        d = dict(total=float(rel.iloc[-1] - 1),
                 mdd=float((rel / rel.cummax() - 1).min()))
        ty = tr[pd.to_datetime(tr["entry_date"]).dt.year == y] if len(tr) else tr
        if len(ty):
            d.update(n=int(len(ty)), excess_mean=float(ty["excess_net"].mean()),
                     hit=float((ty["excess_net"] > 0).mean()))
        out[int(y)] = d
    return out


def run_grid() -> dict:
    """5·10·20·40·60거래일 고정 보유 격자 — 동일 신호(h20_A) · 비용 2단 · 구간 2개."""
    res = {"grid": {}, "reference": {}, "meta": {}}

    def one(pred, window, cap, cost, sig_tag):
        d0, d1 = TE.WINDOWS[window]
        d1 = str(pred["date"].max().date())
        t0 = time.time()
        sim = sim_overlay(pred, "none", cost, window, max_hold=cap)
        nav, tr, cw = sim["nav"], sim["trades"], sim["cash_w"]
        pm, tm = TE.port_metrics(nav), TE.trade_metrics(tr)
        opp = TE.opp_metrics(cw, sim["bench"])
        tv = turnover(tr, nav)
        row = dict(signal=sig_tag, window=window, cap=cap, cost=cost, port=pm, trade=tm,
                   opp=opp, turnover=tv,
                   avg_days=float(tr["days"].mean()) if len(tr) else None,
                   yearly=yearly_stats(nav, tr))
        print(f"{window:7} {sig_tag:6} cap={cap:<3} cost={cost:.4f} n={tm['n']:>5} "
              f"ex={tm['excess_mean']*100:+.3f}% med={tm['excess_median']*100:+.3f}% "
              f"hit={tm['hit']:.3f} PF={tm['profit_factor']:.2f} avgL={tm['avg_loss']*100:+.2f}% "
              f"p5={tm['p5_loss']*100:+.2f}% seq={tm['max_consec_loss']} "
              f"tot={pm['total']*100:+.1f}% cagr={pm['cagr']*100:+.1f}% mdd={pm['mdd']*100:.1f}% "
              f"sh={pm['sharpe']:.2f} turns={tv['trades_per_year']:.0f} "
              f"days={row['avg_days']:.1f} ({time.time()-t0:.0f}s)", flush=True)
        return row

    for window in ("WF", "SEALED"):
        pred = TE.load_preds("h20_A", window)
        if pred.empty:
            print(f"h20_A/{window}: 예측 없음")
            continue
        res["meta"][window] = dict(pred_first=str(pred["date"].min().date()),
                                   pred_last=str(pred["date"].max().date()),
                                   pred_days=int(pred["date"].nunique()),
                                   pred_rows=int(len(pred)))
        for cap in HOLD_CAPS:
            for cost in COSTS:
                res["grid"][f"{window}|h20_A|{cap}|{cost}"] = one(pred, window, cap, cost, "h20_A")

    for window in ("WF", "SEALED"):
        for sig in REF_SIGNALS:
            pred = TE.load_preds(sig, window)
            if pred.empty:
                print(f"{sig}/{window}: 예측 없음(참고행 생략)")
                continue
            for cap in REF_CAPS:
                for cost in COSTS:
                    res["reference"][f"{window}|{sig}|{cap}|{cost}"] = one(
                        pred, window, cap, cost, sig)

    (OUT / "phase2_hold_grid.json").write_text(
        json.dumps(res, ensure_ascii=False, indent=1, default=float))
    print("saved", OUT / "phase2_hold_grid.json")
    return res


def validate() -> None:
    """고정 20일 기준선이 PHASE 2 결과와 같은지 확인."""
    base = json.loads((OUT / "phase2_matrix.json").read_text())
    for window in ("WF", "SEALED"):
        pred = TE.load_preds("h20_A", window)
        d0, d1 = TE.WINDOWS[window]
        d1 = str(pred["date"].max().date())
        o, c, _ = TE.load_prices(d0, d1)
        sim = TE.simulate(pred, o, c, 20, rebalance=20, cost=0.0008)
        pm, tm = TE.port_metrics(sim["nav"]), TE.trade_metrics(sim["trades"])
        ref = base[f"A_h20_{window}"]
        print(f"{window}: total {pm['total']*100:+.1f}% vs {ref['port']['total']*100:+.1f}% | "
              f"ex {tm['excess_mean']*100:+.3f}% vs {ref['trade']['excess_mean']*100:+.3f}% | "
              f"n {tm['n']} vs {ref['trade']['n']} | mdd {pm['mdd']*100:.1f}% vs "
              f"{ref['port']['mdd']*100:.1f}%")
    # 슬롯 엔진이 고정 20일을 재현하는지(엔진 자체 점검)
    for window in ("WF", "SEALED"):
        pred = TE.load_preds("h20_A", window)
        sim = sim_overlay(pred, "fixed", 0.0008, window, max_hold=20)
        pm, tm = TE.port_metrics(sim["nav"]), TE.trade_metrics(sim["trades"])
        print(f"[slot engine, cap=20] {window}: n={tm['n']} ex={tm['excess_mean']*100:+.3f}% "
              f"tot={pm['total']*100:+.1f}% mdd={pm['mdd']*100:.1f}%")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--all", action="store_true")
    ap.add_argument("--grid", action="store_true")
    ap.add_argument("--validate", action="store_true")
    a = ap.parse_args()
    if a.validate:
        validate()
    elif a.grid:
        run_grid()
    elif a.all:
        run_all()
    else:
        print(__doc__)
