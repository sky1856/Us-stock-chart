"""PHASE 3 청산 규칙·마삼룰 검증 트랙 — **준비 코드(회장 지시 전 실행 금지)**.

[2026-12-12 갱신] 이 파일은 **실행용이 아니다.** 청산 예약을 5일 격자일(reb_set)에서만 처리해
격자 밖에서 걸린 ATR·20일선·마삼 청산이 체결되지 않고, 오버레이 진입 가중치가 기존 포지션과
겹쳐 노출이 1을 넘는다. 실제 검증은 이 버그를 고친 슬롯 엔진 `exit_verify.py`로 수행했다
(결과 `REPORT_EXITS.md`). 남겨두는 이유는 마삼 쿨다운(30/60일)·재매수 비교 로직의 참조용이다.

회장 지시(2026-12-12): "사고파는 날짜를 정하는 건 안 좋아 보인다", "나스닥 마삼룰도 적용".
PHASE 2 의 고정 보유일(5/10/20)은 **비교용 실험 설정**이며 실전 청산 규칙이 아니다.
이 모듈은 채택안 하나에만 얹을 청산 오버레이를 언제든 돌릴 수 있게 준비만 해 둔다.

청산 모드
  fixed     : 고정 보유 H거래일(현행 기준선)
  atr_trail : 진입 후 고점(종가) 대비 2×ATR20 아래로 종가 이탈 → 다음 거래일 시가 청산, 최대 40거래일
  ma20      : 종가가 20일선 아래로 이탈 → 다음 거래일 시가 청산, 최대 40거래일
  masan     : 마삼룰 포트폴리오 오버레이
              · 매도: ^IXIC 종가 전일 대비 -3% 이상 하락한 날(마삼일) → 보유 전량 다음 거래일 시가 청산
              · 재매수: 마지막 마삼일로부터 30일(달력) 동안 마삼일이 없으면 재개
              · --panic: 30일 내 마삼일 4회 이상이면 마지막 마삼일로부터 60일 대기
              · 신호는 당일 종가 확인 → 다음 거래일 시가 체결
  신호 소멸(참고, 미구현 실행 금지): 보유 종목이 그날 Top N 밖이면 다음 시가 청산

비용은 왕복 2×cost 로 거래마다 적용한다(기본 0.08% = 수수료 0.03 + 슬리피지 0.05).
기회비용(현금 구간 cash drag·avoided loss·순효과)은 trade_eval.opp_metrics 로 함께 낸다.

사용(회장 지시 후에만 실행)
  python3 scripts/quant_ai/exit_overlays.py --tag h10_A --exit atr_trail --cost 0.0008
  python3 scripts/quant_ai/exit_overlays.py --tag h10_A --exit masan --panic --cost 0.0025
  python3 scripts/quant_ai/exit_overlays.py --tag h10_A --all
  python3 scripts/quant_ai/exit_overlays.py --estimate      # 예상 소요/연산만 출력(백테스트 없음)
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
MAX_HOLD = 40
ATR_MULT = 2.0
MA_LEN = 20


# ---------------------------------------------------------------- 가격·지표
def load_prices_hl(d0, d1):
    p = pd.read_parquet(C.DATA_DIR / "prices.parquet",
                        columns=["date", "ticker", "open", "high", "low", "close"],
                        filters=[("date", ">=", pd.Timestamp(d0)), ("date", "<=", pd.Timestamp(d1))])
    p["date"] = pd.to_datetime(p["date"])
    w = {k: p.pivot_table(index="date", columns="ticker", values=k, aggfunc="last")
         for k in ("open", "high", "low", "close")}
    cal = w["close"]["SPY"].dropna().index
    return {k: v.reindex(cal).sort_index() for k, v in w.items()}


def atr_series(w: dict) -> pd.DataFrame:
    h, l, c = w["high"], w["low"], w["close"]
    pc = c.shift(1)
    tr = pd.concat([(h - l).stack(), (h - pc).abs().stack(), (l - pc).abs().stack()], axis=1).max(axis=1)
    tr = tr.unstack()
    return tr.ewm(alpha=1 / 14, adjust=False, min_periods=14).mean()


# ---------------------------------------------------------------- 마삼룰
def masan_table() -> pd.DataFrame:
    p = C.DATA_DIR / "nasdaq.parquet"
    if not p.exists():
        raise FileNotFoundError("data/nasdaq.parquet 없음 — collect_ixic.py 먼저 실행")
    d = pd.read_parquet(p)
    d["date"] = pd.to_datetime(d["date"])
    d = d.sort_values("date").reset_index(drop=True)
    d["ret"] = d["close"].pct_change()
    d["masan"] = d["ret"] <= -0.03
    return d


def masan_gate(dates: pd.DatetimeIndex, panic: bool = False) -> pd.Series:
    """거래일별 '신규 진입 가능'(1/0). 마삼일 다음 날부터 쿨다운 종료까지 0."""
    cal = masan_table().set_index("date")
    m = cal["masan"].reindex(dates).fillna(False).to_numpy()
    ok = np.ones(len(dates))
    cooldown_until = None
    for j, d in enumerate(dates):
        if m[j]:
            win = (dates >= d - pd.Timedelta(days=30)) & (dates <= d)
            cnt = int(m[win].sum())
            cool = 60 if (panic and cnt >= 4) else 30
            cooldown_until = d + pd.Timedelta(days=cool)
        if cooldown_until is not None and d < cooldown_until:
            ok[j] = 0.0
    return pd.Series(ok, index=dates)


# ---------------------------------------------------------------- 시뮬레이터
def simulate_exit(pred: pd.DataFrame, h: int, exit_mode: str = "fixed", cost: float = 0.0008,
                  top_n: int = C.TOP_N, window: str = "WF", panic: bool = False,
                  exposure: pd.Series | None = None) -> dict:
    d0, d1 = TE.WINDOWS[window]
    d1 = str(pred["date"].max().date())
    w = load_prices_hl(d0, d1)
    o, c = w["open"], w["close"]
    dates = c.index
    cm, om = c.to_numpy("float64"), o.to_numpy("float64")
    tk = {t: i for i, t in enumerate(c.columns)}
    atr = atr_series(w)
    ma20 = c.rolling(MA_LEN, min_periods=15).mean()
    atr_m, ma_m = atr.to_numpy("float64"), ma20.to_numpy("float64")

    gate = masan_gate(dates, panic) if exit_mode == "masan" else pd.Series(1.0, index=dates)
    masan_days = set(masan_table().query("masan")["date"]) if exit_mode == "masan" else set()

    pred = pred[pred["date"].isin(dates)]
    order = pred.sort_values(["date", "pred_ens"], ascending=[True, False])
    picks = {d: [t for t in g["ticker"].head(top_n) if t in tk]
             for d, g in order.groupby("date", sort=False)}

    expo = exposure.reindex(dates).ffill() if exposure is not None else pd.Series(1.0, index=dates)
    nav, navs, cashws = 1.0, [], []
    positions, trades = [], []
    cash_d = C.CASH_RATE / 252
    rebal = h if exit_mode in ("fixed",) else 5      # 청산 오버레이는 5일마다 후보 갱신
    reb_set = set(range(0, len(dates), rebal))

    for j, d in enumerate(dates):
        r = 0.0
        for p in positions:                      # 전일 종가 → 당일 시가
            if p["entry"] < j <= p["exit"]:
                a, b = cm[j - 1, p["i"]], om[j, p["i"]]
                if np.isfinite(a) and np.isfinite(b) and a > 0:
                    r += p["w"] * (b / a - 1)
        if j in reb_set:
            keep = []
            for p in positions:
                if p["exit"] == j:
                    px = om[j, p["i"]] if np.isfinite(om[j, p["i"]]) else p["last_px"]
                    p["exit_px"], p["exit_date"] = float(px), d
                    r -= p["w"] * cost
                    trades.append(p)
                else:
                    keep.append(p)
            positions = keep
            e = float(expo.loc[d]) * (1.0 if float(gate.loc[d]) > 0 else 0.0)
            if e > 0 and j + 1 < len(dates):
                lst = picks.get(dates[j - 1], [])
                if lst:
                    wgt = e / len(lst)
                    for t in lst:
                        i = tk[t]
                        px = om[j, i]
                        if not (np.isfinite(px) and px > 0):
                            continue
                        planned = min(j + (h if exit_mode == "fixed" else MAX_HOLD), len(dates) - 1)
                        positions.append(dict(ticker=t, i=i, entry=j, exit=planned, entry_px=float(px),
                                              w=wgt, entry_date=d, sig_date=dates[j - 1],
                                              reason="hold", runmax=float(px)))
                        r -= wgt * cost
        # 청산 트리거(종가 확인 → 다음 시가)
        for p in positions:
            if p["exit"] <= j + 1:
                continue
            i, k = p["i"], cm[j, i]
            if not np.isfinite(k):
                continue
            if exit_mode == "atr_trail":
                p["runmax"] = max(p["runmax"], k)
                if np.isfinite(atr_m[j, i]) and k < p["runmax"] - ATR_MULT * atr_m[j, i]:
                    p["exit"], p["reason"] = j + 1, "atr"
            elif exit_mode == "ma20":
                if np.isfinite(ma_m[j, i]) and k < ma_m[j, i]:
                    p["exit"], p["reason"] = j + 1, "ma20"
            elif exit_mode == "masan":
                if d in masan_days:
                    p["exit"], p["reason"] = j + 1, "masan"
        for p in positions:                      # 당일 시가 → 종가
            if p["entry"] <= j < p["exit"]:
                a, b = om[j, p["i"]], cm[j, p["i"]]
                if np.isfinite(a) and np.isfinite(b) and a > 0:
                    r += p["w"] * (b / a - 1)
        held = sum(p["w"] for p in positions)
        r += max(0.0, 1.0 - min(held, 1.0)) * cash_d
        cashws.append(float(max(0.0, 1.0 - min(held, 1.0))))
        nav *= (1 + r)
        navs.append(nav)

    for p in positions:
        px = cm[-1, p["i"]] if np.isfinite(cm[-1, p["i"]]) else p["last_px"]
        p["exit_px"], p["exit_date"] = float(px), dates[-1]
        trades.append(p)

    di = {d: k for k, d in enumerate(dates)}
    tr = pd.DataFrame([dict(ticker=p["ticker"], sig_date=p["sig_date"], entry_date=p["entry_date"],
                            exit_date=p["exit_date"], entry_px=p["entry_px"], exit_px=p["exit_px"],
                            w=p["w"], reason=p["reason"],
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

    nav_s = pd.Series(navs, index=dates)
    res = dict(mode=exit_mode, panic=panic, cost=cost, window=window,
               port=TE.port_metrics(nav_s), trade=TE.trade_metrics(tr),
               opp=TE.opp_metrics(pd.Series(cashws, index=dates), TE.bench_returns(c, "SPY")),
               opp_qqq=TE.opp_metrics(pd.Series(cashws, index=dates), TE.bench_returns(c, "QQQ")))
    if exit_mode == "masan":
        # 마삼 청산 → 다음 재진입 가격 비교(몇 번 팔았는지 / 몇 번을 더 비싸게 되샀는지)
        ex = tr[tr["reason"] == "masan"]
        dates_sorted = sorted(tr["entry_date"].unique())
        higher = lower = pairs = 0
        diffs = []
        for d_exit, g in ex.groupby("exit_date"):
            nxt = [x for x in dates_sorted if x > d_exit]
            if not nxt:
                continue
            re_entry = tr[tr["entry_date"] == nxt[0]].set_index("ticker")
            for _, row in g.iterrows():
                if row["ticker"] in re_entry.index:
                    px = float(re_entry.loc[row["ticker"], "entry_px"])
                    pairs += 1
                    diffs.append(px / row["exit_px"] - 1)
                    if px > row["exit_px"]:
                        higher += 1
                    else:
                        lower += 1
        res["masan"] = dict(exits=int(len(ex)), masan_days=int(len(masan_days)),
                            rebuy_pairs=pairs, rebought_higher=higher, rebought_lower=lower,
                            avg_rebuy_diff_pct=float(np.mean(diffs) * 100) if diffs else None)
    return dict(**res, trades=tr, nav=nav_s)


# ---------------------------------------------------------------- 실행
def estimate() -> None:
    print("""[실행 계획 — 아직 돌리지 않음]
- 대상: 채택안 A·20일(h20_A) 예측 26개 파일 재사용, 재학습 없음
- 변형: fixed / atr_trail / ma20 / masan / masan+panic = 5종 × 비용 2단(0.08%·0.25%) = 10회
- 구간: 워크포워드 2017~2026 + 봉인 2022~2026 = 20회 시뮬레이션
- 연산: 시뮬레이션 1회 약 5~10초(2,500거래일 × ~600거래, 40일 캡 스캔) → **총 20회 = 3~4분**
- 추가 연산 없음(재학습·피처 재계산 없음). ^IXIC는 data/nasdaq.parquet(3,089행) 사용.""")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--tag", default="h10_A")
    ap.add_argument("--exit", default="fixed", choices=["fixed", "atr_trail", "ma20", "masan"])
    ap.add_argument("--cost", type=float, default=0.0008)
    ap.add_argument("--panic", action="store_true")
    ap.add_argument("--all", action="store_true")
    ap.add_argument("--estimate", action="store_true")
    a = ap.parse_args()
    if a.estimate:
        estimate()
        return

    modes = [("fixed", False), ("atr_trail", False), ("ma20", False),
             ("masan", False), ("masan", True)] if a.all else [(a.exit, a.panic)]
    costs = (0.0008, 0.0025) if a.all else (a.cost,)
    out = {}
    for window in ("WF", "SEALED"):
        pred = TE.load_preds(a.tag, window)
        if pred.empty:
            print(f"{a.tag}/{window}: 예측 없음 — 건너뜀")
            continue
        for mode, panic in modes:
            for cost in costs:
                t0 = time.time()
                r = simulate_exit(pred, 10, mode, cost=cost, window=window, panic=panic)
                key = f"{a.tag}_{window}_{mode}{'+panic' if panic else ''}_{cost}"
                out[key] = {k: r[k] for k in ("port", "trade", "opp", "opp_qqq")}
                if "masan" in r:
                    out[key]["masan"] = r["masan"]
                t = r["trade"]
                print(f"{window:7} {mode:9}{'+panic' if panic else '':6} cost={cost:.4f} "
                      f"n={t['n']:>5} ex={t['excess_mean']*100:+.3f}% hit={t['hit']:.3f} "
                      f"PF={t['profit_factor']:.2f} tot={r['port']['total']*100:+.1f}% "
                      f"mdd={r['port']['mdd']*100:.1f}% sh={r['port']['sharpe']:.2f} "
                      f"net={r['opp']['net_effect']:+.1f} ({time.time()-t0:.0f}s)", flush=True)
    (OUT / "phase2_exit_track.json").write_text(json.dumps(out, ensure_ascii=False, indent=1, default=float))
    print("saved", OUT / "phase2_exit_track.json")


if __name__ == "__main__":
    main()
