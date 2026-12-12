"""피처 엔지니어링 — t일 종가까지의 정보만 사용(미래참조 금지).

5축(추세·모멘텀·반전·거래량·가격구조) + 이평 이격도 + RSI + ATR + 돌파/신고가
+ 시장 브레드스 + 섹터 상대강도 + 실적발표 D-day(과거 발표일만) + 거시.

메모리 제약(프로세스 2GB) 때문에 2패스로 만든다.
  패스0: 횡단면 순위에 필요한 4개 기준 피처 + 브레드스 집계
  패스1: 종목 청크별로 전체 피처를 계산해 롱 패널 파트 파일로 저장 → 병합

산출
  data/panel/             : date × ticker 롱 패널(피처 + 라벨, 연도별 파트)
  data/market.parquet     : 날짜별 시장 피처(브레드스·VIX·금리 등)
  data/feature_meta.json  : 피처 목록·라벨 정의·커버리지

사용:
  python3 scripts/quant_ai/features.py
  python3 scripts/quant_ai/features.py --leakcheck   # 미래참조 자동검증
"""
from __future__ import annotations

import gc
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
import config as C

CHUNK = 60
PARTS = C.DATA_DIR / "parts"


def _log(msg: str) -> None:
    print(msg, flush=True)
    with open(C.LOG_DIR / "features.log", "a") as f:
        f.write(msg + "\n")


def trading_dates(p: pd.DataFrame) -> pd.DatetimeIndex:
    """NYSE 거래일 = SPY 가격이 있는 날(BTC 주말 봉 제외)."""
    return pd.DatetimeIndex(sorted(p.loc[p.ticker == "SPY", "date"].unique()))


def _ret(aa: np.ndarray, n: int) -> np.ndarray:
    out = np.full_like(aa, np.nan)
    out[n:] = aa[n:] / aa[:-n] - 1
    return out


def _ma(aa: np.ndarray, n: int) -> np.ndarray:
    return pd.DataFrame(aa).rolling(n, min_periods=max(2, int(n * 0.8))).mean().values


def _rsi(c: np.ndarray, n: int) -> np.ndarray:
    d = np.diff(c, axis=0, prepend=np.nan)
    up = np.where(d > 0, d, 0.0)
    dn = np.where(d < 0, -d, 0.0)
    alpha = 1 / n
    su = np.zeros_like(c)
    sd = np.zeros_like(c)
    for i in range(1, c.shape[0]):
        su[i] = su[i - 1] * (1 - alpha) + up[i] * alpha
        sd[i] = sd[i - 1] * (1 - alpha) + dn[i] * alpha
    rs = su / np.where(sd == 0, np.nan, sd)
    out = 100 - 100 / (1 + rs)
    out[:n] = np.nan
    return np.where(np.isnan(out), 50.0, out)


FEAT_TS = [
    "ret_1", "ret_5", "ret_20", "ret_60", "ret_120", "ret_240",
    "ma5_dist", "ma20_dist", "ma60_dist", "ma120_dist", "ma240_dist",
    "ma20_slope5", "ma60_slope20", "above_ma50", "above_ma200",
    "rsi2", "rsi14", "stoch14", "macd_hist",
    "atr_pct", "atr_ratio", "vol20", "vol_ratio", "range_pct", "close_loc",
    "volu_ratio20", "volu_ratio60", "log_dolvol20",
    "brk_high20", "brk_high60", "dist_low20", "dist_high252", "bb_pctb", "bb_bw",
    "gap1", "overnight5",
    "rs_sector_5", "rs_sector_20", "rs_sector_60",
    "earn_days_since", "earn_recent5", "earn_days_to_est",
    "mkt_breadth50", "mkt_breadth200", "mkt_fear_greed",
]
CS_BASES = ["ret_5", "ret_20", "ret_60", "rs_sector_20"]
ALL_FEATS = FEAT_TS + [f"cs_{b}" for b in CS_BASES]


def build(cutoff: pd.Timestamp | None = None, last_only: bool = False) -> dict:
    p = pd.read_parquet(C.DATA_DIR / "prices.parquet")
    p["date"] = pd.to_datetime(p["date"])
    if cutoff is not None:
        p = p[p["date"] <= cutoff]
    uni = pd.read_json(C.DATA_DIR / "universe.json")
    uni["ticker"] = uni["ticker"].astype(str)
    dates = trading_dates(p)

    # ---------------- 원자료 와이드 행렬
    fields: dict[str, np.ndarray] = {}
    tickers: list[str] = []
    for f in ("adj", "close", "open", "high", "low", "volume"):
        w = p.pivot(index="date", columns="ticker", values=f).reindex(dates)
        if f == "adj":
            tickers = list(w.columns)
        w = w.astype("float32").ffill()
        fields[f] = w.values
        del w
    del p
    gc.collect()
    close, open_, high, low, vol, adj = (fields[k] for k in
                                         ("close", "open", "high", "low", "volume", "adj"))
    a = np.where(np.isnan(adj), close, adj).astype("float32")
    del fields["adj"]
    T, N = close.shape
    col = {t: j for j, t in enumerate(tickers)}

    # ---------------- 섹터 ETF 수익률·시장 피처(소형)
    def sret(n: int) -> dict[str, np.ndarray]:
        return {t: _ret(a[:, [col[t]]], n).ravel() for t in C.SECTOR_ETFS if t in col}

    etf_ret = {n: sret(n) for n in (5, 20, 60)}
    spy = a[:, col["SPY"]]

    mk = pd.DataFrame(index=dates)
    mk["spy_ret5"] = pd.Series(spy, index=dates).pct_change(5)
    mk["spy_ret20"] = pd.Series(spy, index=dates).pct_change(20)
    mk["spy_ma50_dist"] = spy / _ma(spy[:, None], 50).ravel() - 1
    mk["spy_ma200_dist"] = spy / _ma(spy[:, None], 200).ravel() - 1
    if "QQQ" in col:
        mk["qqq_ret20"] = a[:, col["QQQ"]] / np.r_[np.full(20, np.nan), a[:-20, col["QQQ"]]] - 1
    if "^VIX" in col:
        vix = pd.Series(close[:, col["^VIX"]], index=dates)
        mk["vix"] = vix
        mk["vix_chg5"] = vix / vix.shift(5) - 1
        mk["vix_pct1y"] = vix.rolling(252, min_periods=200).rank(pct=True)
    for src, dst in (("^TNX", "tnx"), ("DX-Y.NYB", "dxy"), ("CL=F", "wti"),
                     ("KRW=X", "usdkrw"), ("BTC-USD", "btc")):
        if src in col:
            s = pd.Series(close[:, col[src]], index=dates)
            if dst == "tnx":
                mk["tnx"] = s
                mk["tnx_chg20"] = s.diff(20)
            else:
                mk[f"{dst}_ret20"] = s.pct_change(20)
    if "^TNX" in col and "^IRX" in col:
        mk["spread_10y_3m"] = close[:, col["^TNX"]] - close[:, col["^IRX"]]
        mk["spread_chg20"] = mk["spread_10y_3m"].diff(20)

    # ---------------- 거래 불가 심볼 제외 (지수·선물·환율)
    # ^VIX·^TNX·^IRX·^FVX·DX-Y.NYB·KRW=X·CL=F 는 매수 대상이 아니고,
    # CL=F 는 2020-04 유가 음수로 수익률 계산이 깨진다 → 시장 피처에만 쓰고 종목 패널에서 뺀다.
    n_all = len(tickers)
    keep = [j for j, t in enumerate(tickers) if t not in C.MACRO]
    tickers = [tickers[j] for j in keep]
    close, open_, high, low, vol = (m[:, keep] for m in (close, open_, high, low, vol))
    a = a[:, keep]
    T, N = close.shape
    col = {t: j for j, t in enumerate(tickers)}
    _log(f"거래 가능 심볼 {N}개 (지수·선물·환율 {n_all - N}개 제외)")

    # ---------------- 패스0: 횡단면 기준 피처 + 브레드스
    eq_tks = [t for t in uni.loc[uni["source"].astype(str).str.contains("SP500|NDX"), "ticker"]
              if t in col]
    tic2etf = {t: (e if isinstance(e, str) and e in C.SECTOR_ETFS else "SPY")
               for t, e in zip(uni["ticker"], uni["sector_etf"])}

    base = {b: np.full((T, N), np.nan, dtype="float32") for b in CS_BASES}
    above50 = np.full((T, N), np.nan, dtype="float32")
    above200 = np.full((T, N), np.nan, dtype="float32")
    for n, names in ((5, ["ret_5"]), (20, ["ret_20"]), (60, ["ret_60"])):
        r = _ret(a, n)
        base[names[0]] = r.astype("float32")
    # 섹터 상대강도 20일 (순위 기준)
    base["rs_sector_20"] = _rs(a, 20, tickers, tic2etf, etf_ret[20])
    for n, arr in ((50, above50), (200, above200)):
        m = _ma(a, n)
        arr[:] = np.where(np.isnan(m), np.nan, (a > m).astype("float32"))
    eq_idx = [col[t] for t in eq_tks]
    with np.errstate(invalid="ignore"):
        mk["breadth50"] = np.nanmean(above50[:, eq_idx], axis=1)
        mk["breadth200"] = np.nanmean(above200[:, eq_idx], axis=1)
    mk["breadth50_chg5"] = mk["breadth50"].diff(5)
    mk["breadth200_chg20"] = mk["breadth200"].diff(20)
    parts = [mk["breadth200"].clip(0, 1),
             ((mk["spy_ma200_dist"] / 0.15).clip(-1, 1) + 1) / 2]
    if "vix_pct1y" in mk:
        parts.insert(0, (1 - mk["vix_pct1y"]).clip(0, 1))
    mk["fear_greed_proxy"] = (pd.concat(parts, axis=1).mean(axis=1) * 100).clip(0, 100)

    rank_arrays = {}
    for b in CS_BASES:
        df = pd.DataFrame(base[b])
        rank_arrays[b] = df.rank(axis=1, pct=True).values.astype("float32")
        del df
    del base
    gc.collect()
    _log(f"패스0 완료: {T}거래일 × {N}종목, 브레드스 기준 {len(eq_tks)}종목")

    # 실적발표일
    earn: dict[str, np.ndarray] = {}
    ep = C.DATA_DIR / "earnings.parquet"
    if ep.exists():
        e = pd.read_parquet(ep)
        e["date"] = pd.to_datetime(e["date"])
        if cutoff is not None:
            e = e[e["date"] <= cutoff]
        for tk, g in e.groupby("ticker"):
            earn[tk] = np.sort(g["date"].values)

    # 라벨(전체 기간)
    lab = _labels(open_, dates, col)
    keep_rows = dates >= pd.Timestamp(C.TRAIN_START)
    if last_only:
        keep_rows = np.zeros(T, bool)
        keep_rows[-1] = True

    PARTS = C.DATA_DIR / ("panel_cut" if cutoff is not None else "panel")
    if PARTS.exists():
        for f in PARTS.glob("*.parquet"):
            f.unlink()
    PARTS.mkdir(parents=True, exist_ok=True)

    # ---------------- 패스1: 종목 청크
    for ci in range(0, N, CHUNK):
        tks = tickers[ci:ci + CHUNK]
        idx = list(range(ci, ci + len(tks)))
        c = close[:, idx]; o = open_[:, idx]; hi = high[:, idx]
        lo = low[:, idx]; v = vol[:, idx]; aa = a[:, idx]

        f = {}
        for n in (1, 5, 20, 60, 120, 240):
            f[f"ret_{n}"] = _ret(aa, n)
        for n in (5, 20, 60, 120, 240):
            f[f"ma{n}_dist"] = aa / _ma(aa, n) - 1
        m20, m60 = _ma(aa, 20), _ma(aa, 60)
        f["ma20_slope5"] = np.vstack([np.full((5, len(idx)), np.nan), m20[5:] / m20[:-5] - 1])
        f["ma60_slope20"] = np.vstack([np.full((20, len(idx)), np.nan), m60[20:] / m60[:-20] - 1])
        f["above_ma50"] = above50[:, idx]
        f["above_ma200"] = above200[:, idx]

        f["rsi2"] = _rsi(aa, 2) / 100
        f["rsi14"] = _rsi(aa, 14) / 100
        lo14 = pd.DataFrame(lo).rolling(14).min().values
        hi14 = pd.DataFrame(hi).rolling(14).max().values
        f["stoch14"] = (c - lo14) / np.where(hi14 - lo14 == 0, np.nan, hi14 - lo14)
        ema12 = pd.DataFrame(aa).ewm(span=12, adjust=False).mean().values
        ema26 = pd.DataFrame(aa).ewm(span=26, adjust=False).mean().values
        macd = ema12 - ema26
        sig = pd.DataFrame(macd).ewm(span=9, adjust=False).mean().values
        f["macd_hist"] = (macd - sig) / aa

        pc = np.vstack([np.full((1, len(idx)), np.nan), c[:-1]])
        with np.errstate(invalid="ignore"):
            tr = np.nanmax(np.stack([hi - lo, np.abs(hi - pc), np.abs(lo - pc)]), axis=0)
        atr14 = pd.DataFrame(tr).ewm(alpha=1 / 14, adjust=False, min_periods=14).mean().values
        atr60 = pd.DataFrame(tr).ewm(alpha=1 / 60, adjust=False, min_periods=60).mean().values
        f["atr_pct"] = atr14 / c
        f["atr_ratio"] = atr14 / np.where(atr60 == 0, np.nan, atr60)
        r1 = np.full_like(aa, np.nan); r1[1:] = aa[1:] / aa[:-1] - 1
        sd20 = pd.DataFrame(r1).rolling(20, min_periods=15).std().values
        sd60 = pd.DataFrame(r1).rolling(60, min_periods=45).std().values
        f["vol20"] = sd20 * np.sqrt(252)
        f["vol_ratio"] = sd20 / np.where(sd60 == 0, np.nan, sd60)
        f["range_pct"] = (hi - lo) / c
        f["close_loc"] = np.clip((c - lo) / np.where(hi - lo == 0, np.nan, hi - lo), 0, 1)

        vv = np.where(v == 0, np.nan, v)
        f["volu_ratio20"] = vv / pd.DataFrame(vv).rolling(20, min_periods=15).mean().values
        f["volu_ratio60"] = vv / pd.DataFrame(vv).rolling(60, min_periods=45).mean().values
        f["log_dolvol20"] = np.log1p(pd.DataFrame(c * vv).rolling(20, min_periods=15).mean().values)

        f["brk_high20"] = c / pd.DataFrame(hi).rolling(20, min_periods=15).max().values - 1
        f["brk_high60"] = c / pd.DataFrame(hi).rolling(60, min_periods=45).max().values - 1
        f["dist_low20"] = c / pd.DataFrame(lo).rolling(20, min_periods=15).min().values - 1
        f["dist_high252"] = c / pd.DataFrame(c).rolling(252, min_periods=200).max().values - 1
        bb_sd = pd.DataFrame(aa).rolling(20, min_periods=15).std().values
        f["bb_pctb"] = np.clip((aa - (m20 - 2 * bb_sd)) /
                               np.where(4 * bb_sd == 0, np.nan, 4 * bb_sd), -0.5, 1.5)
        f["bb_bw"] = 4 * bb_sd / m20

        f["gap1"] = o / np.vstack([np.full((1, len(idx)), np.nan), c[:-1]]) - 1
        on = o / np.vstack([np.full((1, len(idx)), np.nan), c[:-1]])
        f["overnight5"] = pd.DataFrame(on).rolling(5, min_periods=4).apply(np.prod, raw=True).values - 1

        for n in (5, 20, 60):
            f[f"rs_sector_{n}"] = _rs(aa, n, tks, tic2etf, etf_ret[n])

        since = np.full_like(aa, np.nan)
        dv = dates.values
        for j, tk in enumerate(tks):
            dts = earn.get(tk)
            if dts is None or len(dts) == 0:
                continue
            pos = np.searchsorted(dts, dv, side="right") - 1
            ok = pos >= 0
            vals = np.full(len(dv), np.nan)
            vals[ok] = (dv[ok] - dts[pos[ok]]) / np.timedelta64(1, "D")
            since[:, j] = vals
        f["earn_days_since"] = np.clip(since, 0, 250) / 250
        f["earn_recent5"] = np.where(np.isnan(since), np.nan, (since <= 5).astype(float))
        f["earn_days_to_est"] = np.clip(91 - since, -30, 91) / 91

        f["mkt_breadth50"] = np.repeat(mk["breadth50"].values[:, None], len(idx), axis=1)
        f["mkt_breadth200"] = np.repeat(mk["breadth200"].values[:, None], len(idx), axis=1)
        f["mkt_fear_greed"] = np.repeat(mk["fear_greed_proxy"].values[:, None], len(idx), axis=1)
        for b in CS_BASES:
            f[f"cs_{b}"] = rank_arrays[b][:, idx]

        # 연 단위로 나눠 저장(파일당 크기↓, 학습 시 연도 필터로 읽기)
        t_all, k_all = np.where(keep_rows[:, None] & ~np.isnan(f["ret_240"]))
        n_sel = len(t_all)
        yv = dates.year.values[t_all]
        for y in np.unique(yv):
            sel = yv == y
            tt, kk = t_all[sel], k_all[sel]
            flat = tt * len(idx) + kk
            cols = {k: f[k].reshape(-1)[flat] for k in FEAT_TS}
            for b in CS_BASES:
                cols[f"cs_{b}"] = f[f"cs_{b}"].reshape(-1)[flat]
            for k in ("label", "label_pos", "fwd_ret", "entry_open"):
                cols[k] = lab[k][:, idx].reshape(-1)[flat]
            cols["label_end"] = lab["label_end"][tt]
            cols["close"] = c.reshape(-1)[flat]
            dv20 = pd.DataFrame((c * vv)).rolling(20, min_periods=15).mean().values
            cols["dollar_vol20"] = dv20.reshape(-1)[flat]
            df = pd.DataFrame(cols)
            df["date"] = dates.values[tt]
            df["ticker"] = pd.Categorical(np.asarray(tks, dtype=object)[kk])
            df.to_parquet(PARTS / f"part_{ci // CHUNK:03d}_{y}.parquet", index=False)
            del df, cols
        _log(f"  패스1 청크 {ci // CHUNK + 1}/{-(-N // CHUNK)} ({len(tks)}종목, {n_sel}행)")
        del f, aa, c, o, hi, lo, v, vv
        gc.collect()

    # ---------------- 병합 없이 데이터셋 디렉터리로 유지(pyarrow 필터 읽기)
    import pyarrow.parquet as pq
    rows = 0
    tkset: set = set()
    dmin, dmax = None, None
    for fpath in sorted(PARTS.glob("part_*.parquet")):
        md = pq.ParquetFile(fpath).metadata
        rows += md.num_rows
        tdf = pq.read_table(fpath, columns=["ticker", "date"]).to_pandas()
        tkset |= set(tdf["ticker"].astype(str).unique())
        dmin = min(dmin, tdf["date"].min()) if dmin is not None else tdf["date"].min()
        dmax = max(dmax, tdf["date"].max()) if dmax is not None else tdf["date"].max()
        del tdf

    out = PARTS
    # 주의(PHASE 2 수정): cutoff 재계산(신선도·미래참조 검증)일 때는 실제 market.parquet 을 덮어쓰지 않는다.
    # PHASE 1 에서 --leakcheck 의 마지막 cutoff(2024-03-15) 가 시장 피처 파일을 잘라 저장해
    # 커밋본 market.parquet 의 마지막 날짜가 2024-03-15 로 남는 사고가 있었다.
    mk_path = C.DATA_DIR / ("market_cut.parquet" if cutoff is not None else "market.parquet")
    mk.reset_index().rename(columns={"index": "date"}).to_parquet(mk_path, index=False)

    meta = dict(rows=int(rows), tickers=len(tkset),
                date_min=str(pd.Timestamp(dmin).date()), date_max=str(pd.Timestamp(dmax).date()),
                features=ALL_FEATS, horizon=C.HORIZON,
                label=f"t+1 시가 진입 → t+1+{C.HORIZON} 시가 청산 수익률 − SPY 동일 구간 수익률",
                market_features=list(mk.columns), panel_dir=str(out))
    if cutoff is None:
        (C.DATA_DIR / "feature_meta.json").write_text(
            json.dumps(meta, ensure_ascii=False, indent=1))
        _log(f"피처 패널 {rows}행 · {meta['tickers']}종목 → {out}")
        _log(f"기간 {meta['date_min']} ~ {meta['date_max']} · 피처 {len(ALL_FEATS)}")
    return meta


def _rs(aa, n, tks, tic2etf, etf_values) -> np.ndarray:
    """섹터 ETF 대비 n일 초과수익."""
    base = _ret(aa, n)
    out = np.full_like(base, np.nan)
    for j, tk in enumerate(tks):
        e = tic2etf.get(tk, "SPY")
        er = etf_values.get(e)
        if er is None:
            er = etf_values.get("SPY")
        if er is None:
            continue
        out[:, j] = base[:, j] - er
    return out


def _labels(open_, dates, col) -> dict:
    entry = np.full_like(open_, np.nan)
    entry[:-C.ENTRY_LAG] = open_[C.ENTRY_LAG:]
    exit_ = np.full_like(open_, np.nan)
    h = C.ENTRY_LAG + C.HORIZON
    exit_[:-h] = open_[h:]
    b = open_[:, col[C.BENCH_FOR_LABEL]]
    b_entry = np.full_like(b, np.nan); b_entry[:-C.ENTRY_LAG] = b[C.ENTRY_LAG:]
    b_exit = np.full_like(b, np.nan); b_exit[:-h] = b[h:]
    with np.errstate(invalid="ignore", divide="ignore"):
        fwd = exit_ / entry - 1
        bfwd = b_exit / b_entry - 1
    lab = fwd - bfwd[:, None]
    end = np.full(len(dates), np.datetime64("NaT"), dtype="datetime64[ns]")
    end[:-h] = dates.values[h:]
    return {
        "label": lab.astype("float32"),
        "label_pos": (lab > 0).astype("float32"),
        "fwd_ret": fwd.astype("float32"),
        "entry_open": entry.astype("float32"),
        "label_end": end,          # 날짜 단위(1D) → 청크에서 그대로 인덱싱
    }


def leakcheck() -> None:
    """T까지만 쓴 피처 == 전체 데이터 피처의 T행 이어야 한다(다르면 미래참조)."""
    rng = np.random.default_rng(C.SEED)
    tests = fails = 0
    for cutoff in ("2019-06-14", "2021-11-30", "2024-03-15"):
        T0 = pd.Timestamp(cutoff)
        full = pd.read_parquet(str(C.DATA_DIR / "panel"), columns=["date", "ticker"] + ALL_FEATS,
                               filters=[("date", ">=", T0 - pd.Timedelta(days=10)),
                                        ("date", "<=", T0)])
        r = build(T0, last_only=True)
        cut = pd.read_parquet(str(C.DATA_DIR / "panel_cut"))
        for tk in rng.choice(sorted(cut["ticker"].astype(str).unique()), 6, replace=False):
            a = full[(full.ticker.astype(str) == tk) & (full.date <= T0)].tail(1)
            b = cut[cut.ticker.astype(str) == tk]
            if a.empty or b.empty:
                continue
            tests += 1
            for c in r["features"]:
                x, y = float(a[c].iloc[0]), float(b[c].iloc[0])
                if np.isnan(x) and np.isnan(y):
                    continue
                if abs(x - y) > 1e-4 * max(1.0, abs(x)):
                    fails += 1
                    print(f"  !! 누설 의심 {tk} {cutoff} {c}: full={x:.6f} cut={y:.6f}")
                    break
    print(f"미래참조 검증: {tests}개(티커×시점) 비교 · 불일치 {fails}건")


if __name__ == "__main__":
    if "--leakcheck" in sys.argv:
        leakcheck()
    else:
        build()
