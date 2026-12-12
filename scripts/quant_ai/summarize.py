"""성적표 요약 — NAV 곡선에서 구간별(2017~2021 / 2022~2026) 지표를 다시 계산.

사용: python3 scripts/quant_ai/summarize.py
산출: data/report/summary.json, summary.md
"""
from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pandas as pd

import config as C

OUT = C.DATA_DIR / "report"
WINDOWS = {"2017~2021": ("2017-01-01", "2021-12-31"),
           "2022~2026": ("2022-01-01", "2026-12-31"),
           "전체": ("2017-01-01", "2026-12-31")}

# 기존 추세형 계좌(안정·추세·분산10) — ARCHITECTURE.md 9-4-4 실측치(2026-11-28 재산출)
LEGACY = {
    "total_2017_2021": 1.299, "total_2022_2026": 0.573,
    "yearly": {2017: 0.251, 2018: -0.073, 2019: 0.544, 2020: 0.191, 2021: 0.281,
               2022: -0.296, 2023: 0.270, 2024: 0.386, 2025: 0.196, 2026: 0.188},
    "qqq_2017_2021": 2.336, "qqq_2022_2026": 0.631,
}

FILES = {
    "AI앙상블(전체피처)": "nav_wf_2017_2026.csv",
    "AI앙상블(시장피처 제외)": "nav_wf_nomkt_2017_2026.csv",
    "봉인표본외(전체피처)": "nav_sealed_2022_2026.csv",
    "봉인표본외(시장피처 제외)": "nav_sealed_nomkt_2022_2026.csv",
}


def metrics(nav: pd.Series) -> dict:
    ret = nav.pct_change().dropna()
    yrs = (nav.index[-1] - nav.index[0]).days / 365.25
    cagr = nav.iloc[-1] ** (1 / yrs) - 1 if yrs > 0 else np.nan
    dd = (nav / nav.cummax() - 1).min()
    rf = C.CASH_RATE / 252
    sharpe = (ret.mean() - rf) / ret.std() * np.sqrt(252) if ret.std() > 0 else np.nan
    return dict(total=float(nav.iloc[-1] - 1), cagr=float(cagr), mdd=float(dd),
                sharpe=float(sharpe))


def window(nav: pd.Series, a: str, b: str) -> pd.Series:
    s = nav[(nav.index >= pd.Timestamp(a)) & (nav.index <= pd.Timestamp(b))]
    return s / s.iloc[0] if len(s) else s


def yearly(nav: pd.Series) -> dict:
    g = nav.groupby(nav.index.year).last()
    prev = g.shift(1)
    prev.iloc[0] = nav.iloc[0]
    return {int(y): float(g[y] / prev[y] - 1) for y in g.index}


def main() -> None:
    res = {}
    for name, f in FILES.items():
        p = OUT / f
        if not p.exists():
            continue
        cur = pd.read_csv(p, index_col=0, parse_dates=True)
        res[name] = {}
        for wname, (a, b) in WINDOWS.items():
            block = {}
            for col in cur.columns:
                s = window(cur[col], a, b)
                if len(s) < 5:
                    continue
                block[col] = metrics(s)
            if block:
                res[name][wname] = block

    # 연도 표 — 파일별로 열이 겹치지 않게 접두어를 붙인다
    years = {}
    for name, f in FILES.items():
        p = OUT / f
        if not p.exists():
            continue
        cur = pd.read_csv(p, index_col=0, parse_dates=True)
        short = {"AI앙상블(전체피처)": "WF·전체", "AI앙상블(시장피처 제외)": "WF·제외",
                 "봉인표본외(전체피처)": "봉인·전체", "봉인표본외(시장피처 제외)": "봉인·제외"}[name]
        for col in cur.columns:
            if col in ("QQQ", "SPY", "UNIVERSE_EW"):
                if col == "QQQ":
                    years.setdefault("QQQ", {}).update(yearly(cur[col]))
                continue
            years.setdefault(f"{col}|{short}", {}).update(yearly(cur[col]))

    # 기존 추세형 연도
    legacy_y = {str(k): v for k, v in LEGACY["yearly"].items()}

    md = []
    md.append("# CHOKO QUANT AI — PHASE 1 전진검증 성적표\n")
    for wname in ("2017~2021", "2022~2026"):
        md.append(f"## {wname}\n")
        md.append("| 전략 | 총수익률 | CAGR | MDD | Sharpe |")
        md.append("|---|---|---|---|---|")
        for name, blocks in res.items():
            if wname not in blocks:
                continue
            for col, m in blocks[wname].items():
                md.append(f"| {name} · {col} | {m['total'] * 100:+.1f}% | {m['cagr'] * 100:+.1f}% | "
                          f"{m['mdd'] * 100:.1f}% | {m['sharpe']:.2f} |")
        md.append("")

    md.append("## 연도별 수익률(%)\n")
    order = ["AI_TOP10|WF·전체", "AI_TOP10_REGIME|WF·전체", "MOM60_TOP10|WF·전체",
             "AI_TOP10|봉인·전체", "AI_TOP10_REGIME|봉인·전체", "QQQ", "UNIVERSE_EW"]
    cols = [c for c in order if c in years]
    md.append("| 연도 | " + " | ".join(c.replace("|", " ") for c in cols) + " | 기존 추세형 |")
    md.append("|---" * (len(cols) + 2) + "|")
    for y in range(2017, 2027):
        row = [f"{y}"]
        for c in cols:
            v = years.get(c, {}).get(y)
            row.append(f"{v * 100:+.1f}" if v is not None else "-")
        lv = legacy_y.get(str(y))
        row.append(f"{lv * 100:+.1f}" if lv is not None else "-")
        md.append("| " + " | ".join(row) + " |")

    (OUT / "summary.json").write_text(json.dumps(res, ensure_ascii=False, indent=1))
    (OUT / "summary.md").write_text("\n".join(md))
    print("\n".join(md))


if __name__ == "__main__":
    main()
