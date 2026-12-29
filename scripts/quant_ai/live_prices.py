"""일봉 원천을 수집하고 재시도에 사용할 당일 응답을 보관한다."""
from __future__ import annotations

from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
import json
import sys
import time
from urllib.error import HTTPError, URLError
from urllib.parse import quote, urlencode
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo

import pandas as pd

import config as C

CHART = "https://query1.finance.yahoo.com/v8/finance/chart/"
HEADERS = {"User-Agent": "Mozilla/5.0", "Accept": "application/json"}
MIN_REQUEST_SPACING = 0.5


def chart_bars(payload: dict, ticker: str) -> pd.DataFrame | None:
    results = payload["chart"].get("result")
    if not results or not results[0].get("timestamp"):
        return None
    result = results[0]
    ind = result["indicators"]
    quotes = ind["quote"][0]
    adjusted = (ind.get("adjclose") or [{}])[0].get("adjclose", quotes["close"])
    data = pd.DataFrame({**quotes, "adj": adjusted})
    tz = ZoneInfo(result["meta"]["exchangeTimezoneName"])
    data["date"] = (pd.to_datetime(result["timestamp"], unit="s", utc=True)
                    .tz_convert(tz).tz_localize(None).normalize())
    data["ticker"] = ticker
    return data[["date", "ticker", "open", "high", "low", "close", "adj", "volume"]]


def price_bars(tickers: list[str], start: str, end: str) -> pd.DataFrame:
    params = urlencode({"interval": "1d", "includePrePost": "false",
                        "period1": int(pd.Timestamp(start, tz="UTC").timestamp()),
                        "period2": int(pd.Timestamp(end, tz="UTC").timestamp())})
    cache = C.CACHE_DIR / f"charts_{start}_{end}"
    cache.mkdir(parents=True, exist_ok=True)
    latest = (pd.Timestamp(end) - pd.Timedelta(days=1)).date().isoformat()
    results = []
    next_request = 0.0
    for index, ticker in enumerate(tickers, 1):
        name = quote(ticker, safe="")
        key = cache / (name + ".parquet")
        if key.exists():
            rows = pd.read_parquet(key)
        else:
            rows = None
            request = Request(CHART + name + "?" + params, headers=HEADERS)
            for attempt in range(3):
                time.sleep(max(0, next_request - time.monotonic()))
                next_request = time.monotonic() + MIN_REQUEST_SPACING
                try:
                    with urlopen(request, timeout=18) as response:
                        rows = chart_bars(json.load(response), ticker)
                    break
                except HTTPError as error:
                    if error.code in (404, 422):
                        break
                    if error.code == 429:
                        if attempt == 2:
                            raise RuntimeError("시세 제공처 요청 제한이 계속돼 오늘 후보 갱신을 보류했습니다.") from error
                        header = error.headers.get("Retry-After", "")
                        try:
                            delay = float(header)
                        except ValueError:
                            delay = ((parsedate_to_datetime(header) - datetime.now(timezone.utc)).total_seconds()
                                     if header else 60.0 * (attempt + 1))
                        if delay > 600:
                            raise RuntimeError("시세 제공처가 10분 이상 대기를 요청했습니다.") from error
                        next_request = time.monotonic() + max(MIN_REQUEST_SPACING, delay)
                    else:
                        next_request = time.monotonic() + 2 * (attempt + 1)
                except (URLError, TimeoutError, KeyError, ValueError, IndexError) as error:
                    if attempt == 2:
                        print(f"{ticker} 일봉 미확인: {type(error).__name__}", file=sys.stderr)
                    next_request = time.monotonic() + 2 * (attempt + 1)
            # 동일 거래일 재실행에서 누락 시세는 다시 조회한다.
            if rows is not None and rows["date"].max().date().isoformat() >= latest:
                partial = key.with_suffix(".tmp")
                rows.to_parquet(partial, index=False)
                partial.replace(key)
        if rows is not None:
            results.append(rows)
        if index % 50 == 0 or index == len(tickers):
            print(f"일봉 수집 {index}/{len(tickers)} · 응답 {len(results)}종목", flush=True)
    if not results:
        raise RuntimeError("수집된 일봉이 없습니다.")
    return pd.concat(results, ignore_index=True).sort_values(["date", "ticker"]).drop_duplicates(["date", "ticker"])
