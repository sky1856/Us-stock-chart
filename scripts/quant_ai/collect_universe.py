"""유니버스 구성 + 일봉·거시·실적발표일 수집.

- S&P 500 + 나스닥 100 (중복 제거) + 섹터 ETF 11 + BTC-USD + QQQ/SPY + 거시 7종
- 2014-09 ~ 최신 (지표 웜업 포함 11년+)
- 종목별 실패는 로그에 남기고 건너뛰되 수집률 95% 이상 확보

사용:
    python3 scripts/quant_ai/collect_universe.py            # 유니버스 갱신 + 수집
    python3 scripts/quant_ai/collect_universe.py --force    # 캐시 무시하고 재수집
"""
from __future__ import annotations

import io
import json
import sys
import time
from datetime import datetime, timezone, timedelta

import pandas as pd
import requests

sys.path.insert(0, str(__import__("pathlib").Path(__file__).resolve().parent))
import config as C

UA = {"User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
                    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36"}


def log(msg: str) -> None:
    stamp = datetime.now().strftime("%H:%M:%S")
    line = f"[{stamp}] {msg}"
    print(line, flush=True)
    with open(C.LOG_DIR / "collect.log", "a") as f:
        f.write(line + "\n")


# ------------------------------------------------------------------ 유니버스
def _wiki_table(url: str) -> list[pd.DataFrame]:
    r = requests.get(url, headers=UA, timeout=40)
    r.raise_for_status()
    return pd.read_html(io.StringIO(r.text))


def build_universe() -> pd.DataFrame:
    """티커·이름·GICS 섹터·출처를 담은 유니버스 표.

    주의: 현재 지수 구성종목을 과거 구간에 그대로 쓴다(생존편향). 편입·편출 이력과
    상장폐지 종목 데이터를 확보하지 못하는 한 이 한계는 남는다 — 리포트에 명시한다.
    """
    rows: dict[str, dict] = {}

    # 1) S&P 500
    try:
        d = _wiki_table("https://en.wikipedia.org/wiki/List_of_S%26P_500_companies")[0]
        for _, r in d.iterrows():
            tk = str(r["Symbol"]).replace(".", "-").strip()
            rows[tk] = dict(ticker=tk, name=str(r["Security"]).strip(),
                            sector=str(r.get("GICS Sector", "")).strip(), source="SP500")
        log(f"S&P500 구성종목 {len(d)}개 확보")
    except Exception as e:  # 네트워크 실패 시 기존 캐시 → 안전판
        log(f"!! S&P500 목록 실패: {e}")
        prev = C.DATA_DIR / "universe.json"
        if prev.exists():
            for r in json.loads(prev.read_text()):
                if r["source"] == "SP500":
                    rows[r["ticker"]] = r
        else:
            for tk in C.FALLBACK_SP500:
                rows[tk] = dict(ticker=tk, name=tk, sector="", source="SP500")

    # 2) 나스닥 100
    try:
        d = _wiki_table("https://en.wikipedia.org/wiki/List_of_NASDAQ-100_companies")[0]
        icb_map = {
            "Technology": "Information Technology",
            "Telecommunications": "Communication Services",
            "Consumer Discretionary": "Consumer Discretionary",
            "Consumer Staples": "Consumer Staples",
            "Health Care": "Health Care",
            "Industrials": "Industrials",
            "Basic Materials": "Materials",
            "Utilities": "Utilities",
            "Financials": "Financials",
            "Real Estate": "Real Estate",
            "Energy": "Energy",
        }
        for _, r in d.iterrows():
            tk = str(r["Ticker"]).replace(".", "-").strip()
            sec = icb_map.get(str(r.get("ICB Industry[2]", "")).strip(), "")
            if tk in rows:                       # S&P에 이미 있으면 GICS 섹터 유지
                rows[tk]["source"] = "SP500+NDX"
            else:
                rows[tk] = dict(ticker=tk, name=str(r["Company"]).strip(),
                                sector=sec, source="NDX")
        log(f"나스닥100 구성종목 {len(d)}개 확보")
    except Exception as e:
        log(f"!! 나스닥100 목록 실패: {e}")

    df = pd.DataFrame(rows.values()).drop_duplicates("ticker").sort_values("ticker")

    # 3) ETF·크립토·벤치마크·거시
    extra = []
    for tk in C.SECTOR_ETFS:
        extra.append(dict(ticker=tk, name=f"{tk} 섹터ETF", sector="ETF", source="ETF"))
    for tk in C.BENCHMARKS:
        extra.append(dict(ticker=tk, name=f"{tk} 벤치마크", sector="Benchmark", source="BENCH"))
    for tk in C.CRYPTO:
        extra.append(dict(ticker=tk, name="Bitcoin", sector="Crypto", source="CRYPTO"))
    for tk, nm in C.MACRO.items():
        extra.append(dict(ticker=tk, name=nm, sector="Macro", source="MACRO"))
    df = pd.concat([df, pd.DataFrame(extra)], ignore_index=True).drop_duplicates("ticker")

    df["sector_etf"] = df["sector"].map(C.GICS_TO_ETF)
    df.to_json(C.DATA_DIR / "universe.json", orient="records", force_ascii=False, indent=1)
    log(f"유니버스 총 {len(df)}개 (주식 {len(df[df.source.str.contains('SP500|NDX')])}종목)")
    return df


# ------------------------------------------------------------------ 일봉
def _chunks(seq: list[str], n: int):
    for i in range(0, len(seq), n):
        yield seq[i:i + n]


def download_prices(tickers: list[str], force: bool = False) -> pd.DataFrame:
    import yfinance as yf

    frames = []
    fails: dict[str, str] = {}
    t0 = time.time()

    for ci, chunk in enumerate(_chunks(tickers, 20)):
        cache = C.CACHE_DIR / f"px_{ci:03d}.parquet"
        meta = C.CACHE_DIR / f"px_{ci:03d}.json"
        if cache.exists() and not force and meta.exists():
            if set(json.loads(meta.read_text())) >= set(chunk):
                frames.append(pd.read_parquet(cache))
                continue

        got: pd.DataFrame | None = None
        for attempt in range(3):
            try:
                raw = yf.download(chunk, start=C.HISTORY_START, end=C.DOWNLOAD_END,
                                  auto_adjust=False, group_by="ticker", threads=False,
                                  progress=False, timeout=60)
                if raw is None or raw.empty:
                    raise RuntimeError("empty")
                got = raw
                break
            except Exception as e:
                log(f"  재시도 {attempt + 1}/3 chunk#{ci}: {e}")
                time.sleep(2 + 3 * attempt)

        if got is None:
            for tk in chunk:
                fails[tk] = "download_failed"
            continue

        rows = []
        if isinstance(got.columns, pd.MultiIndex):
            for tk in chunk:
                if tk not in got.columns.get_level_values(0):
                    fails[tk] = "no_column"
                    continue
                sub = got[tk].dropna(how="all")
                if sub.empty:
                    fails[tk] = "no_rows"
                    continue
                sub = sub.reset_index()
                sub["ticker"] = tk
                rows.append(sub)
        else:  # 단일 티커
            sub = got.dropna(how="all").reset_index()
            sub["ticker"] = chunk[0]
            rows.append(sub)

        if not rows:
            continue
        part = pd.concat(rows, ignore_index=True)
        part.columns = [str(c).lower().replace(" ", "_") for c in part.columns]
        part.to_parquet(cache, index=False)
        meta.write_text(json.dumps(chunk))
        frames.append(part)
        log(f"  chunk#{ci + 1}/{-(-len(tickers) // 20)} 완료 ({len(chunk)}종목, "
            f"{time.time() - t0:.0f}s)")

    prices = pd.concat(frames, ignore_index=True)
    prices = prices.rename(columns={"adj_close": "adj"})
    for col in ("open", "high", "low", "close", "adj", "volume"):
        if col not in prices:
            prices[col] = float("nan")
    prices = prices[["date", "ticker", "open", "high", "low", "close", "adj", "volume"]]
    prices["date"] = pd.to_datetime(prices["date"]).dt.tz_localize(None)
    prices = prices.sort_values(["ticker", "date"]).drop_duplicates(["ticker", "date"])
    prices = prices[prices["date"] >= pd.Timestamp("2014-09-01")]
    prices.to_parquet(C.DATA_DIR / "prices.parquet", index=False)

    (C.DATA_DIR / "collect_failures.json").write_text(
        json.dumps(fails, ensure_ascii=False, indent=1))
    return prices


def freshness(prices: pd.DataFrame, key=("^VIX", "SPY", "QQQ", "XLK")) -> dict:
    """핵심 심볼의 마지막 날짜가 전체 최신일과 3거래일 이상 벌어지면 경고.

    (실제 사고: 캐시된 ^VIX 청크가 오래된 스냅샷을 물고 있어 시장 피처가
     9월 상태로 ffill 된 채 '상승장'으로 잘못 판정된 적이 있다.)
    """
    mx = prices["date"].max()
    last = prices.groupby("ticker")["date"].max()
    out = {t: str(last[t].date()) for t in key if t in last.index}
    stale = [t for t in key if t in last.index and (mx - last[t]).days > 4]
    out["_max_date"] = str(mx.date())
    out["_stale"] = stale
    if stale:
        log(f"!! 데이터 신선도 경고: {stale} 의 마지막 날짜가 최신일 {mx.date()} 보다 오래됨")
    else:
        log(f"데이터 신선도 OK: 핵심 심볼 마지막 날짜 {out}")
    return out


def coverage(prices: pd.DataFrame, tickers: list[str]) -> dict:
    last = prices.groupby("ticker")["date"].max()
    n = prices.groupby("ticker").size()
    recent_cut = prices["date"].max() - pd.Timedelta(days=10)
    good = [t for t in tickers if t in n.index and n[t] > 1500 and last[t] >= recent_cut]
    bad = sorted(set(tickers) - set(good))
    return dict(requested=len(tickers), collected=len(good),
                rate=round(len(good) / len(tickers) * 100, 1), missing=bad)


# ------------------------------------------------------------------ 실적발표일
def _flush_earnings(out_path, rows) -> None:
    if not rows:
        return
    add = pd.DataFrame(rows)
    prev = pd.read_parquet(out_path) if out_path.exists() else None
    df = pd.concat([prev, add], ignore_index=True) if prev is not None else add
    df = df.drop_duplicates(["ticker", "date"])
    df.to_parquet(out_path, index=False)


def collect_earnings(tickers: list[str], limit: int = 40) -> pd.DataFrame:
    """과거 실적발표일 수집(미래 날짜는 버린다 → 미래참조 방지).

    yfinance 는 예정일까지 주지만, 학습에는 't 시점까지 실제로 발표된 날짜'만 쓴다.
    """
    import yfinance as yf

    FLUSH = 40
    out_path = C.DATA_DIR / "earnings.parquet"
    have: dict[str, list] = {}
    if out_path.exists():
        prev = pd.read_parquet(out_path)
        for tk, g in prev.groupby("ticker"):
            have[tk] = list(g["date"])

    todo = [t for t in tickers if t not in have]
    log(f"실적발표일 수집 대상 {len(todo)}종목 (기존 {len(have)}종목)")
    today = pd.Timestamp.today().normalize()
    rows = []
    for i, tk in enumerate(todo):
        try:
            ed = yf.Ticker(tk).get_earnings_dates(limit=limit)
            if ed is not None and len(ed):
                dates = pd.to_datetime(ed.index, utc=True).tz_convert(None).normalize()
                for d in dates:
                    if d <= today:
                        rows.append(dict(ticker=tk, date=d))
            else:
                rows.append(dict(ticker=tk, date=pd.NaT))   # 수집 불가 표시
        except Exception as e:
            log(f"  earnings 실패 {tk}: {type(e).__name__}")
        if (i + 1) % FLUSH == 0:
            _flush_earnings(out_path, rows)
            rows = []
            log(f"  earnings {i + 1}/{len(todo)} 저장")
    _flush_earnings(out_path, rows)
    log(f"실적발표일 저장: {out_path} ({len(pd.read_parquet(out_path)) if out_path.exists() else 0}건)")
    return pd.read_parquet(out_path) if out_path.exists() else pd.DataFrame(columns=["ticker", "date"])


def main() -> None:
    force = "--force" in sys.argv
    if "--earnings-only" in sys.argv:
        uni = pd.read_json(C.DATA_DIR / "universe.json")
        eq = uni.loc[uni["source"].astype(str).str.contains("SP500|NDX"), "ticker"].astype(str).tolist()
        btc = ["BTC-USD", "QQQ", "SPY"]
        collect_earnings(eq + btc)
        return
    uni = build_universe()
    tickers = uni["ticker"].tolist()
    log(f"수집 시작: {len(tickers)}개 티커")
    px = download_prices(tickers, force=force)
    cov = coverage(px, tickers)
    log(f"수집률 {cov['rate']}% ({cov['collected']}/{cov['requested']}) "
        f"실패 {len(cov['missing'])}개")
    (C.DATA_DIR / "coverage.json").write_text(json.dumps(cov, ensure_ascii=False, indent=1))
    fresh = freshness(px)
    (C.DATA_DIR / "freshness.json").write_text(json.dumps(fresh, ensure_ascii=False, indent=1))
    if fresh["_stale"]:
        log("!! 수집을 --force 로 다시 실행하세요(캐시가 오래된 응답을 물고 있음)")

    if "--earnings" in sys.argv:
        eq = [t for t in tickers if t in set(uni.loc[uni.source.str.contains("SP500|NDX"), "ticker"])]
        collect_earnings(eq)


if __name__ == "__main__":
    main()
