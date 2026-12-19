"""PHASE 2 거래 단위 평가 — 거래당 수익·실패 지표·손절·유동성·비용 민감도.

거래 정의
  신호일 t 종가에 점수 상위 N → t+1 시가 진입 → t+1+H 시가 청산(보유 H거래일)
  리밸런스 주기 R(기본=H, 즉 겹치지 않는 보유)마다 새 거래
  손절(SL): 보유 중 종가가 진입가 대비 −SL 이하로 이탈하면 **다음 거래일 시가 청산**(보수적)
  수익률: 총수익(비용 전)과 비용 후(진입·청산 비용 각 1회), 벤치마크는 SPY/QQQ 동일 구간·동일 비용
  NAV: 갭/장중 수익률 합산이 아니라 현금 + 보유 수량 × 종가로 평가한다 (AIQ-NAV)

사용:
  python3 scripts/quant_ai/trade_eval.py matrix     # A/B × 타겟 5·10·20
  python3 scripts/quant_ai/trade_eval.py extras     # 국면·손절·유동성·비용·D안
  python3 scripts/quant_ai/trade_eval.py tables     # REPORT_PHASE2.md 용 표 생성
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
import config as C

OUT = C.DATA_DIR / "report"
OUT.mkdir(parents=True, exist_ok=True)
WINDOWS = {"WF": ("2017-01-01", "2026-12-31"), "SEALED": ("2022-01-01", "2026-12-31")}
# 2022–26은 A·20일 선택에 쓰인 구간이라 완전 미사용 검증이 아니다 (AIQ-NAV, 닷 검수)
WINDOW_LABELS = {
    "WF": "워크포워드 2017–2026",
    "SEALED": "2022–2026 선택 사용 구간 (완전 미사용 검증 아님)",
}
VARIANTS = {"A": "nomkt", "B": "nomkt_noearn"}
TARGETS = (5, 10, 20)
LIQ_GRADES = [("A", 472e6), ("B", 227e6), ("C", 122e6), ("D", 0.0)]   # 유니버스 분포 75/50/25% 분위


# ---------------------------------------------------------------- 데이터
def load_prices(d0, d1):
    p = pd.read_parquet(C.DATA_DIR / "prices.parquet",
                        columns=["date", "ticker", "open", "close", "volume"],
                        filters=[("date", ">=", pd.Timestamp(d0)), ("date", "<=", pd.Timestamp(d1))])
    p["date"] = pd.to_datetime(p["date"])
    o = p.pivot_table(index="date", columns="ticker", values="open", aggfunc="last")
    c = p.pivot_table(index="date", columns="ticker", values="close", aggfunc="last")
    cal = c["SPY"].dropna().index
    return o.reindex(cal).sort_index(), c.reindex(cal).sort_index(), p


def dolvol_table(p: pd.DataFrame, cal: pd.DatetimeIndex | None = None) -> pd.DataFrame:
    """(date, ticker) 별 5일·20일 평균 달러거래대금과 비율.

    주의: BTC 주말 봉이 섞인 달력으로 rolling 하면 창 안의 실제 거래일이 15개 미만이 되어
    대부분 NaN 이 된다 → NYSE 달력(SPY 가격이 있는 날)으로 먼저 자른 뒤 계산한다.
    """
    p = p.copy()
    p["dv"] = p["close"].astype("float64") * p["volume"].astype("float64")
    w = p.pivot_table(index="date", columns="ticker", values="dv", aggfunc="last").sort_index()
    if cal is not None:
        w = w.reindex(cal)
    d20 = w.rolling(20, min_periods=15).mean()
    d5 = w.rolling(5, min_periods=4).mean()
    s20 = d20.stack().rename("dolvol20")
    s5 = d5.stack().rename("dolvol5")
    out = pd.concat([s20, s5], axis=1).dropna()
    out["dolvol5_20"] = out["dolvol5"] / out["dolvol20"]
    out = out.reset_index()
    out.columns = ["date", "ticker", "dolvol20", "dolvol5", "dolvol5_20"]
    return out[["date", "ticker", "dolvol5", "dolvol20", "dolvol5_20"]]


def liq_grade(v: float) -> str:
    for g, th in LIQ_GRADES:
        if v >= th:
            return g
    return "D"


# ---------------------------------------------------------------- 시뮬레이터
def simulate(pred: pd.DataFrame, o: pd.DataFrame, c: pd.DataFrame, horizon: int,
             rebalance: int | None = None, top_n: int = C.TOP_N, cost: float = C.FEE + C.SLIP,
             exposure: pd.Series | None = None, liq_min: float = 0.0,
             stop_loss: float | None = None, score_col: str = "pred_ens",
             tradable: set | None = None) -> dict:
    """고정 보유 시뮬레이터.

    청산은 **매 거래일** 시가에 처리한다(예정일 도달 또는 손절 예약). 진입은 리밸런스일 시가에만.
    손절: 보유 중 종가가 진입가 대비 −SL 이하 → 다음 거래일 시가 청산.
    """
    rebalance = rebalance or horizon
    dates = c.index
    n = len(dates)
    cm = c.to_numpy("float64")
    om = o.reindex(index=dates, columns=c.columns).to_numpy("float64")
    tk = {t: i for i, t in enumerate(c.columns)}
    spy_i = tk["SPY"]

    pred = pred[pred["date"].isin(dates)].copy()
    if liq_min > 0:
        pred = pred[pred["dollar_vol20"] >= liq_min]
    order = pred.sort_values(["date", score_col], ascending=[True, False])
    picks: dict[pd.Timestamp, list[str]] = {}
    for dd, g in order.groupby("date", sort=False):
        picks[dd] = [t for t in g["ticker"].head(top_n) if t in tk and
                     (tradable is None or t in tradable)]

    expo = (exposure.reindex(dates).ffill() if exposure is not None
            else pd.Series(1.0, index=dates))
    reb_set = set(range(0, n, rebalance))
    cash_d = C.CASH_RATE / 252

    # --- AIQ-NAV: 현금 + 보유 수량으로 평가한다 ---
    # 갭 수익률과 장중 수익률을 더하면 100→50→100 같은 경로에서 실현수익 0%인데
    # NAV가 +50%로 부풀 수 있다. 수량 기반으로 바꾸면 그런 왜곡이 사라진다.
    positions: list[dict] = []
    trades: list[dict] = []
    cash = 1.0
    navs, cashws = [], []

    def mark(px_row, fallback_close_row):
        total = cash
        for p in positions:
            px = px_row[p["i"]]
            if not (np.isfinite(px) and px > 0):
                px = fallback_close_row[p["i"]] if fallback_close_row is not None else np.nan
            if not (np.isfinite(px) and px > 0):
                px = p["last_px"]
            total += p["qty"] * float(px)
        return total

    for j, d in enumerate(dates):
        # 1) 시가 청산(예정·손절 모두) — 매일 확인.
        #    시가가 없으면 진입가/직전가로 청산하지 않고 다음 거래일로 미룬다.
        keep = []
        for p in positions:
            if p["exit"] <= j:
                px = om[j, p["i"]]
                if np.isfinite(px) and px > 0:
                    cash += p["qty"] * float(px) * (1 - cost)   # 청산 비용 1회
                    p["exit_px"], p["exit_date"] = float(px), d
                    trades.append(p)
                elif j + 1 < n:
                    p["exit"] = j + 1
                    p["deferred_no_open"] = p.get("deferred_no_open", 0) + 1
                    keep.append(p)
                else:
                    keep.append(p)  # 마지막 날까지 시가 없음 → 종가 평가로 남김
            else:
                keep.append(p)
        positions = keep
        # 2) 시가 진입(리밸런스일) — 진입 시점 NAV 대비 비중만큼 수량을 산다
        if j in reb_set and j + 1 < n:
            e = float(expo.loc[d])
            lst = picks.get(dates[j - 1], []) if j > 0 else []
            if e > 0 and lst:
                nav_open = mark(om[j], cm[j - 1] if j > 0 else None)
                w = e / len(lst)
                for t in lst:
                    i = tk[t]
                    px = om[j, i]
                    if not (np.isfinite(px) and px > 0):
                        continue
                    notional = nav_open * w
                    spend = notional * (1 + cost)               # 진입 비용 1회
                    if spend > cash:                            # 현금 부족 시 축소
                        if cash <= 0:
                            continue
                        notional = cash / (1 + cost)
                        spend = cash
                    cash -= spend
                    positions.append(dict(ticker=t, i=i, entry=j, exit=min(j + rebalance, n - 1),
                                          entry_px=float(px), last_px=float(px), w=w,
                                          qty=notional / float(px), notional=float(notional),
                                          entry_date=d, reason="hold", sig_date=dates[j - 1]))
        # 3) 손절 판정(종가) → 다음 거래일 시가 청산 예약
        if stop_loss is not None:
            for p in positions:
                if p["exit"] > j + 1 and p["reason"] == "hold":
                    px = cm[j, p["i"]]
                    if np.isfinite(px) and px / p["entry_px"] - 1 <= -stop_loss:
                        p["exit"], p["reason"] = j + 1, "sl"
        # 4) 종가 평가: NAV = 현금 + Σ 수량 × 종가. 현금은 하루치 이자 반영.
        for p in positions:
            px = cm[j, p["i"]]
            if np.isfinite(px) and px > 0:
                p["last_px"] = float(px)
        cash *= (1 + cash_d)
        nav = mark(cm[j], None)
        held_value = nav - cash
        cashws.append(float(cash / nav) if nav > 0 else 1.0)
        navs.append(nav)

    for p in positions:      # 마지막 날 남은 포지션은 종가 평가(청산 아님을 표시)
        px = cm[-1, p["i"]] if np.isfinite(cm[-1, p["i"]]) else p["last_px"]
        p["exit_px"], p["exit_date"] = float(px), dates[-1]
        p["marked_not_exited"] = True
        trades.append(p)

    di = {d: k for k, d in enumerate(dates)}
    tr = pd.DataFrame([dict(ticker=p["ticker"], sig_date=p["sig_date"], entry_date=p["entry_date"],
                            exit_date=p["exit_date"], entry_px=p["entry_px"], exit_px=p["exit_px"],
                            w=p["w"], reason=p["reason"],
                            ret_gross=p["exit_px"] / p["entry_px"] - 1,
                            marked_not_exited=bool(p.get("marked_not_exited", False)),
                            deferred_no_open=int(p.get("deferred_no_open", 0)),
                            days=di[p["exit_date"]] - di[p["entry_date"]]) for p in trades])
    if len(tr):
        # 비용은 진입·청산 각 1회: 순수익 = (청산가/진입가)·(1−cost)/(1+cost) − 1
        cost_factor = (1 - cost) / (1 + cost)
        tr["ret_net"] = (tr["exit_px"] / tr["entry_px"]) * cost_factor - 1
        for col, name in (("SPY", "spy"), ("QQQ", "qqq")):
            if col in tk:
                bi = tk[col]
                b_e = np.array([om[di[t], bi] for t in tr["entry_date"]], dtype=float)
                b_x = np.array([om[di[t], bi] for t in tr["exit_date"]], dtype=float)
                tr[f"{name}_ret"] = b_x / b_e - 1
                tr[f"{name}_ret_net"] = (b_x / b_e) * cost_factor - 1
            else:
                tr[f"{name}_ret"] = np.nan
                tr[f"{name}_ret_net"] = np.nan
        tr["excess_gross"] = tr["ret_gross"] - tr["spy_ret"]
        tr["excess_net"] = tr["ret_net"] - tr["spy_ret_net"]
        tr = tr.sort_values("entry_date").reset_index(drop=True)
    return dict(trades=tr, nav=pd.Series(navs, index=dates),
                cash_w=pd.Series(cashws, index=dates))


def port_metrics(nav: pd.Series) -> dict:
    ret = nav.pct_change().dropna()
    yrs = (nav.index[-1] - nav.index[0]).days / 365.25
    total = float(nav.iloc[-1] - 1)
    cagr = float(nav.iloc[-1] ** (1 / yrs) - 1) if yrs > 0 else np.nan
    # 초기 자본 1도 고점 기준에 포함한다 — 진입일 첫 종가가 바로 반토막이면
    # 시리즈 첫 값(0.5)이 고점이 되어 MDD가 0으로 사라지기 때문이다 (닷 검수 반례).
    dd = (nav / np.maximum(nav.cummax(), 1.0) - 1).min()
    rf = C.CASH_RATE / 252
    sharpe = float((ret.mean() - rf) / ret.std() * np.sqrt(252)) if ret.std() > 0 else np.nan
    yearly = {}
    g = nav.groupby(nav.index.year).last()
    prev = g.shift(1); prev.iloc[0] = nav.iloc[0]
    for y in g.index:
        yearly[int(y)] = float(g[y] / prev[y] - 1)
    return dict(total=total, cagr=cagr, mdd=float(dd), sharpe=sharpe,
                vol=float(ret.std() * np.sqrt(252)), yearly=yearly)


def _pf(values: np.ndarray) -> float:
    gains = values[values > 0].sum()
    losses = values[values <= 0].sum()
    if losses == 0:
        return float(np.inf) if gains > 0 else float("nan")
    return float(gains / abs(losses))


def trade_metrics(tr: pd.DataFrame) -> dict:
    if not len(tr):
        return {}
    # 미청산(marked_not_exited) 포지션의 종가 평가액은 NAV에만 반영하고,
    # 거래 수·PF 등 청산 체결(실현) 통계에서는 제외한다 (닷 검수 반례).
    marked = (tr["marked_not_exited"].fillna(False).astype(bool)
              if "marked_not_exited" in tr.columns
              else pd.Series(False, index=tr.index))
    n_marked = int(marked.sum())
    tr = tr[~marked]
    if not len(tr):
        return dict(n=0, marked_not_exited=n_marked)
    ex = tr["excess_net"].to_numpy(float)   # 벤치마크 초과수익 기준
    rt = tr["ret_net"].to_numpy(float)      # 절대수익 기준 — PF를 섞지 않는다
    win = ex > 0
    win_abs = rt > 0
    avg_w = float(ex[win].mean()) if win.any() else 0.0
    avg_l = float(ex[~win].mean()) if (~win).any() else 0.0
    avg_w_abs = float(rt[win_abs].mean()) if win_abs.any() else 0.0
    avg_l_abs = float(rt[~win_abs].mean()) if (~win_abs).any() else 0.0
    hit = float(win.mean())
    # 연속 손실 최대 길이(진입일 순, 초과수익 기준)
    s = pd.Series((~win).astype(int))
    grp = (s != s.shift()).cumsum()
    max_consec = int(s.groupby(grp).sum().max()) if len(s) else 0
    # 손실 집중도: 진입 월 SPY 수익률이 음수인 달의 손실 비율
    ml = tr.assign(ym=pd.to_datetime(tr["entry_date"]).dt.to_period("M"))
    spy_m = ml.groupby("ym")["spy_ret"].mean()
    down_months = set(spy_m[spy_m < 0].index)
    in_down = ml["ym"].isin(down_months)
    loss_in_down = float((~ml.loc[in_down, "excess_net"].gt(0)).mean()) if in_down.any() else np.nan
    loss_in_up = float((~ml.loc[~in_down, "excess_net"].gt(0)).mean()) if (~in_down).any() else np.nan
    q = ml.assign(q=pd.to_datetime(ml["entry_date"]).dt.to_period("Q"))
    lq = q[~q["excess_net"].gt(0)].groupby("q")["excess_net"].sum()
    worst_q_share = float(lq.min() / lq.sum()) if len(lq) and lq.sum() != 0 else np.nan
    return dict(
        n=int(len(tr)),
        excess_mean=float(ex.mean()), excess_median=float(np.median(ex)), excess_std=float(ex.std()),
        abs_mean=float(rt.mean()), abs_std=float(rt.std()),
        hit=hit, loss_rate=1 - hit, hit_abs=float(win_abs.mean()),
        avg_win=avg_w, avg_loss=avg_l,
        avg_win_abs=avg_w_abs, avg_loss_abs=avg_l_abs,
        payoff=float(avg_w / abs(avg_l)) if avg_l != 0 else np.inf,
        payoff_abs=float(avg_w_abs / abs(avg_l_abs)) if avg_l_abs != 0 else np.inf,
        # PF 분리: 절대수익 PF와 초과수익 PF를 각각 일관되게 계산한다
        profit_factor_abs=_pf(rt),
        profit_factor_excess=_pf(ex),
        profit_factor=_pf(ex),   # 하위 호환 별칭 = 초과수익 PF
        expectancy=float(hit * avg_w + (1 - hit) * avg_l),
        excess_expectancy=float(ex.mean()),
        max_loss=float(rt.min()), p5_loss=float(np.percentile(rt, 5)),
        max_consec_loss=max_consec,
        sl_exits=int((tr["reason"] == "sl").sum()),
        marked_not_exited=n_marked,   # 실현 통계에서 제외된 미청산 건수
        loss_rate_down_months=loss_in_down, loss_rate_up_months=loss_in_up,
        worst_quarter_loss_share=worst_q_share,
        avg_days=float(tr["days"].mean()),
    )


def signal_stats(preds: pd.DataFrame, top_q: float = 0.99) -> dict:
    """상위 1% 신호 구간의 초과수익(비용 전) — PHASE 1 과 같은 정의."""
    d = preds.dropna(subset=["label", "pred_ens"]).copy()
    if not len(d):
        return {}
    d["pct"] = d.groupby("date")["pred_ens"].rank(pct=True)
    top = d[d["pct"] >= top_q]
    from scipy.stats import spearmanr
    ics = [spearmanr(x["pred_ens"], x["label"]).statistic
           for _, x in d.groupby("date") if len(x) > 20]
    return dict(ic=float(np.nanmean(ics)), top_excess=float(top["label"].mean()),
                top_hit=float((top["label"] > 0).mean()), top_n=int(len(top)),
                days=int(d["date"].nunique()))


# ---------------------------------------------------------------- 예측 로더
def load_preds(tag: str, window: str) -> pd.DataFrame:
    """tag 예: 'h10_A'. WF = fold_*_{tag}, SEALED = sealed_{tag}"""
    files = (sorted((C.DATA_DIR / "preds").glob(f"fold_*_{tag}.parquet")) if window == "WF"
             else [C.DATA_DIR / "preds" / f"sealed_{tag}.parquet"])
    files = [f for f in files if f.exists()]
    if not files:
        return pd.DataFrame()
    d = pd.concat([pd.read_parquet(f) for f in files], ignore_index=True)
    d["date"] = pd.to_datetime(d["date"])
    d["ticker"] = d["ticker"].astype(str)
    a, b = WINDOWS[window]
    return d[(d["date"] >= pd.Timestamp(a)) & (d["date"] <= pd.Timestamp(b))].sort_values(["date", "ticker"])


def regime_ladder(mk: pd.DataFrame) -> pd.Series:
    """PHASE 1 규칙: SPY 200일선 + 브레드스200 사다리(0.35~1.0)."""
    up = mk["spy_ma200_dist"] > 0
    b = mk["breadth200"]
    e = pd.Series(0.35, index=mk.index)
    e[up & (b >= 0.45)] = 0.6
    e[up & (b >= 0.55)] = 1.0
    e[(~up) & (b >= 0.55)] = 0.75
    e[(~up) & (b >= 0.45)] = 0.5
    return e


def regime_ckq(mk: pd.DataFrame, mode: str = "and") -> pd.Series:
    """검색기 규칙: QQQ 100·200일선. below → 0%(진입 제한).
    mode 'and': 100·200 둘 다 위일 때만 100%
    mode 'ladder': 둘 다 위 1.0 / 하나만 위 0.5 / 둘 다 아래 0.0"""
    a1, a2 = mk["qqq_above100"], mk["qqq_above200"]
    if mode == "and":
        return pd.Series(np.where(a1 & a2, 1.0, 0.0), index=mk.index)
    return pd.Series(np.select([a1 & a2, a1 | a2], [1.0, 0.5], 0.0), index=mk.index)


def regime_merged(mk: pd.DataFrame) -> pd.Series:
    """통합안: PHASE 1 사다리 × 검색기 게이트(QQQ 100·200 둘 다 아래면 0)."""
    base = regime_ladder(mk)
    gate = pd.Series(np.where(mk["qqq_above100"] | mk["qqq_above200"], 1.0, 0.0), index=mk.index)
    return (base * gate)


def market_frame(d0: str, d1: str) -> pd.DataFrame:
    mk = pd.read_parquet(C.DATA_DIR / "market.parquet")
    mk["date"] = pd.to_datetime(mk["date"])
    mk = mk[(mk["date"] >= pd.Timestamp(d0)) & (mk["date"] <= pd.Timestamp(d1))].set_index("date")
    # QQQ 이평 위 여부(검색기 규칙 재현)
    p = pd.read_parquet(C.DATA_DIR / "prices.parquet", columns=["date", "ticker", "close"],
                        filters=[("ticker", "==", "QQQ")])
    p["date"] = pd.to_datetime(p["date"])
    q = p.set_index("date")["close"].sort_index().reindex(mk.index).ffill()
    mk["qqq_above100"] = q > q.rolling(100, min_periods=80).mean()
    mk["qqq_above200"] = q > q.rolling(200, min_periods=160).mean()
    return mk


# ---------------------------------------------------------------- 기회비용
def opp_metrics(cash_w: pd.Series, bench_ret: pd.Series) -> dict:
    """현금 구간의 기회비용·손실 회피(누적 %p). 순효과가 플러스여야 규칙이 값을 한 것."""
    cw = cash_w.reindex(bench_ret.index).fillna(0.0)
    br = bench_ret.fillna(0.0)
    mean_d = float(br.mean())
    drag = float((cw * mean_d).sum() * 100)
    avoided = float(-(cw * br).sum() * 100)
    return dict(avg_cash=float(cw.mean()), cash_drag=drag, avoided_loss=avoided,
                net_effect=avoided - drag)


def bench_buy_hold(o: pd.DataFrame, c: pd.DataFrame, col: str,
                   cost: float = C.FEE + C.SLIP) -> dict:
    """같은 기간·같은 비용(진입·청산 각 1회)의 벤치마크 보유 NAV 지표."""
    if col not in c.columns or col not in o.columns:
        return {}
    oo = o[col].reindex(c.index)
    cc = c[col]
    valid = oo[(oo > 0) & np.isfinite(oo)]
    if len(valid) < 2:
        return {}
    entry_day = valid.index[0]
    entry_px = float(valid.iloc[0])
    qty = 1.0 / (entry_px * (1 + cost))       # 진입 비용 1회
    nav = qty * cc.ffill()
    # 진입 전만 1로 두고 진입일 첫 종가부터 평가한다. 진입일 종가를 1로 덮으면
    # 시가 100→종가 50→회복 경로의 최대낙폭이 -50%가 아니라 0%가 된다 (닷 검수 반례).
    nav.loc[nav.index < entry_day] = 1.0
    # 마지막 날 청산 비용 1회 반영
    last_px = float(cc.ffill().iloc[-1])
    nav.iloc[-1] = qty * last_px * (1 - cost)
    return port_metrics(nav.astype(float))


def bench_returns(c: pd.DataFrame, col: str = "SPY") -> pd.Series:
    return c[col].pct_change() if col in c.columns else pd.Series(dtype=float)


# ---------------------------------------------------------------- 실험 러너
COMBOS = [(v, h) for v in ("A", "B") for h in TARGETS] + [("BASE", 10)]


def combo_tag(v: str, h: int) -> str:
    return f"h{h}_base" if v == "BASE" else f"h{h}_{v}"


def run_one(v: str, h: int, window: str, cost: float = C.FEE + C.SLIP,
            rebalance: int | None = None, exposure: pd.Series | None = None,
            liq_min: float = 0.0, stop_loss: float | None = None,
            score_col: str = "pred_ens", d0=None, d1=None) -> dict | None:
    tag = combo_tag(v, h)
    pred = load_preds(tag, window)
    if pred.empty:
        return None
    a, b = WINDOWS[window]
    d0 = d0 or a
    d1 = d1 or str(pred["date"].max().date())
    o, c, p = load_prices(d0, d1)
    sim = simulate(pred, o, c, h, rebalance=rebalance, cost=cost, exposure=exposure,
                   liq_min=liq_min, stop_loss=stop_loss, score_col=score_col)
    pm = port_metrics(sim["nav"])
    tm = trade_metrics(sim["trades"])
    # 거래 분포도 실현(청산 체결) 거래만 — 미청산 종가 평가는 NAV에만 반영
    realized = sim["trades"]
    if len(realized) and "marked_not_exited" in realized.columns:
        realized = realized[~realized["marked_not_exited"].fillna(False).astype(bool)]
    om = opp_metrics(sim["cash_w"], bench_returns(c, "SPY"))
    om_q = opp_metrics(sim["cash_w"], bench_returns(c, "QQQ"))
    return dict(combo=f"{v}_h{h}", window=window, window_label=WINDOW_LABELS.get(window, window),
                horizon=h, cost=cost,
                port=pm, trade=tm, opp=om, opp_qqq=om_q,
                bench_spy=bench_buy_hold(o, c, "SPY", cost),
                bench_qqq=bench_buy_hold(o, c, "QQQ", cost),
                trade_dist=dict(mean=float(realized["excess_net"].mean()),
                                median=float(realized["excess_net"].median()),
                                std=float(realized["excess_net"].std()))
                if len(realized) else {})


def run_matrix() -> None:
    res = {}
    for v, h in COMBOS:
        for window in ("WF", "SEALED"):
            tag = combo_tag(v, h)
            pred = load_preds(tag, window)
            if pred.empty:
                continue
            r = run_one(v, h, window, rebalance=h)   # 보유기간과 같은 주기 → 겹치지 않는 고정 보유
            ss = signal_stats(pred)
            r["signal"] = ss
            res[f"{v}_h{h}_{window}"] = r
            print(f"{v}_h{h:<3} {window:<7} n={r['trade'].get('n', 0):>5} "
                  f"excess={r['trade'].get('excess_mean', np.nan)*100:+.3f}% "
                  f"hit={r['trade'].get('hit', np.nan):.3f} "
                  f"PFex={r['trade'].get('profit_factor_excess', np.nan):.2f} "
                  f"PFabs={r['trade'].get('profit_factor_abs', np.nan):.2f} "
                  f"tot={r['port']['total']*100:+.1f}% mdd={r['port']['mdd']*100:.1f}% "
                  f"sharpe={r['port']['sharpe']:.2f} | sig1%={ss.get('top_excess', np.nan)*100:+.2f}% "
                  f"n={ss.get('top_n', 0)} IC={ss.get('ic', np.nan):.4f}", flush=True)
    # PHASE 1 규칙 그대로(5일 리밸런스·회전 비용) 재현 — 엔진 검증용 참고 행
    for v in ("BASE", "A"):
        for window in ("WF", "SEALED"):
            pred = load_preds(combo_tag(v, 10), window)
            if pred.empty:
                continue
            a, b = WINDOWS[window]
            o, c, _ = load_prices(a, str(pred["date"].max().date()))
            sim = simulate(pred, o, c, 10, rebalance=C.REBALANCE_DAYS, cost=C.FEE + C.SLIP)
            pm = port_metrics(sim["nav"]); tm = trade_metrics(sim["trades"])
            key = f"{v}_h10_{window}_reb5"
            res[key] = dict(combo=f"{v}_h10", window=window, horizon=10, rebalance=5,
                            port=pm, trade=tm,
                            opp=opp_metrics(sim["cash_w"], bench_returns(c, "SPY")))
            print(f"[참고 reb=5] {v}_h10 {window}: tot={pm['total']*100:+.1f}% "
                  f"mdd={pm['mdd']*100:.1f}% sh={pm['sharpe']:.2f} n={tm['n']}", flush=True)

    (OUT / "phase2_matrix.json").write_text(json.dumps(res, ensure_ascii=False, indent=1, default=float))
    print("saved", OUT / "phase2_matrix.json")
