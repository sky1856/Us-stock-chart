#!/usr/bin/env python3
"""AI 퀀트 규칙 상태판 — 규칙 5종이 오늘 각각 어떤 신호를 내는지 한 파일로 모은다.

    python3 scripts/ai_quant_rules_state.py            # ai-quant/data/rules_state.json 생성
    python3 scripts/ai_quant_rules_state.py --print     # 화면에 요약만 (파일 쓰지 않음)

목적: 하나의 답을 강요하지 않는다. 규칙마다 답이 갈릴 때가 사람이 판단할 지점이다.
      그래서 규칙별로 '지금 할 일 / 룰 설명 / 주의문구'를 함께 남긴다.
      그리고 규칙마다 '원천 기준일(asOf)'을 같이 남겨, 값이 언제 것인지 화면에서 바로 보이게 한다.

집계 규칙(화면에도 같은 문장을 적는다)
  · 분자·분모: state 가 unknown 이 아니고, 자체 관측일(공포탐욕)·원천 기준일이 있고,
    '최신 원천 기준일'보다 STALE_DAYS(3)일 이상 뒤처지지 않은 규칙만 센다.
    확인 불가·관측일 없음·오래된 값은 빼고 제외 건수를 따로 적는다.
  · 분자(경계 신호): tone == risk 인 규칙. 공포탐욕의 '극단적 공포'도 규칙상 경계(매수 참고) 단계라
    여기에 포함된다 — 그래서 '위험 신호'가 아니라 '경계 신호'라 부르고, 방향 신호가 아님을 함께 적는다.

원천
  · ^IXIC(나스닥 종합) · ^VIX — yfinance 일봉 (없으면 unknown 처리, 추측하지 않음)
  · QQQ 종가·100/200일선, 공포탐욕 점수 — hq/ckq_market.js (검색기와 같은 data.js·같은 엔진)
  · 공포탐욕 관측일 — hq/ckq_market.js 의 fg.observedAt (원천: CNN Fear & Greed 의 timestamp).
    전체 asOf 를 쓰지 않는다: CNN 수집이 실패하면 update_data.py 가 **직전 값을 그대로 이어 쓰므로**
    점수는 며칠 전 것인데 ckq asOf 는 최신일 수 있다. 관측일이 없으면 값은 표시하되 집계에서 뺀다.

규칙 계산은 아침 브리핑의 rules.py · masam.py 와 같은 기준(임계값·대기일수)을 쓴다.
종료코드: 0 정상(일부 규칙 unknown 포함), 1 파일 생성 실패, 2 전부 확인 불가로 기존 파일 유지
"""
import json
import os
import re
import sys
from datetime import datetime, timedelta, timezone

try:                                      # 관측 시각 → 美 동부 날짜. 없으면 UTC 날짜로 대신한다.
    from zoneinfo import ZoneInfo
    US_EAST = ZoneInfo("America/New_York")
except Exception:  # noqa: BLE001
    US_EAST = None

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
MARKET_JS = os.path.join(ROOT, "hq", "ckq_market.js")
OUT_PATH = os.path.join(ROOT, "ai-quant", "data", "rules_state.json")

THRESHOLD = -3.0      # 마삼일 기준 (^IXIC 전일 대비 %)
RULE_WAIT = 30        # 기본 대기(달력일)
PANIC_WAIT = 60       # 공황 변형 대기
PANIC_COUNT = 4       # 최근 30일 마삼일 4회 이상이면 공황
STALE_DAYS = 3        # 최신 원천 기준일보다 이만큼(달력일) 이상 뒤처지면 '오래된 값' → 집계 제외
LAG_WARN_DAYS = 4     # 최신 원천 기준일이 오늘(KST)보다 이만큼 지나면 '갱신 멈춤' 경고
NOTE = "참고 지표이며 투자 권유 아님"
NO_ASOF_REASON = "자체 관측일 없음"   # 값은 있지만 그 값이 언제 것인지 확인할 수 없을 때
BASIS = ("주의·위험 단계(극단적 공포 포함)를 합산한 경계 신호 수이며 매수/매도 방향 신호가 아닙니다. "
         "확인 불가이거나 자체 관측일이 없는 규칙, "
         f"기준일이 최신 원천 기준일보다 {STALE_DAYS}일 이상 뒤처진 규칙은 집계에서 뺍니다.")

KST = timezone(timedelta(hours=9))
WARNINGS = []


def warn(msg):
    WARNINGS.append(msg)
    print("[ai_quant_rules_state] " + msg, file=sys.stderr)


# ── 원천 읽기 ────────────────────────────────────────────────────────────
def read_ckq():
    """hq/ckq_market.js 의 window.CKQ_MARKET = {...}; 를 그대로 읽는다."""
    try:
        with open(MARKET_JS, encoding="utf-8") as f:
            s = f.read()
        m = re.search(r"window\.CKQ_MARKET\s*=\s*(\{.*?\});", s, re.S)
        if m:
            return json.loads(m.group(1))
        warn("hq/ckq_market.js 에서 CKQ_MARKET 을 찾지 못했습니다 (QQQ·공포탐욕 확인 불가)")
    except Exception as e:  # noqa: BLE001
        warn(f"hq/ckq_market.js 읽기 실패: {e} (QQQ·공포탐욕 확인 불가)")
    return None


def read_index(symbol, period="8mo"):
    """yfinance 로 일봉 종가 시리즈를 받는다. 실패하면 None."""
    try:
        import yfinance as yf
    except Exception as e:  # noqa: BLE001
        warn(f"yfinance 없음: {e} ({symbol} 확인 불가)")
        return None
    try:
        df = yf.download(symbol, period=period, progress=False, auto_adjust=False)
    except Exception as e:  # noqa: BLE001
        warn(f"{symbol} 조회 실패: {e} (확인 불가)")
        return None
    if df is None or len(df) < 5:
        warn(f"{symbol} 데이터 부족 (확인 불가)")
        return None
    if hasattr(df.columns, "nlevels") and df.columns.nlevels > 1:
        df.columns = df.columns.get_level_values(0)
    closes = df["Close"].dropna()
    if len(closes) < 5:
        warn(f"{symbol} 종가 부족 (확인 불가)")
        return None
    return closes


def d(ts):
    return ts.date() if hasattr(ts, "date") else ts


def ymd(day):
    return f"{day:%Y-%m-%d}" if day else ""


def observed_day(iso):
    """관측 시각(ISO 8601)을 美 동부 날짜 YYYY-MM-DD 로 바꾼다. 형식이 깨졌거나 없으면 "".

    공포탐욕은 美 장 마감 무렵 값이라 날짜도 美 동부 기준으로 읽어야 ckq asOf·지수 일봉과
    같은 달력에서 비교된다(KST 로 바꾸면 같은 값이 하루 뒤로 밀린다).
    """
    s = str(iso or "").strip()
    if not s:
        return ""
    try:
        ts = datetime.fromisoformat(s.replace("Z", "+00:00"))
    except ValueError:
        return ""
    if ts.tzinfo is None:
        ts = ts.replace(tzinfo=timezone.utc)
    if US_EAST is not None:
        ts = ts.astimezone(US_EAST)
    else:
        ts = ts.astimezone(timezone.utc)
    return f"{ts:%Y-%m-%d}"


# ── 규칙 1) 마삼룰 ───────────────────────────────────────────────────────
def rule_masam(closes):
    src = "^IXIC 일봉"
    if closes is None:
        return {
            "id": "masam", "name": "마삼룰", "state": "unknown", "label": "확인 불가", "tone": "unknown",
            "asOf": "", "source": src,
            "detail": "^IXIC 일봉을 받지 못해 오늘은 계산하지 않았습니다",
            "action": "지수 데이터가 없어 이 규칙은 오늘 판단에서 뺐습니다. 연결이 돌아오면 자동으로 다시 표시됩니다.",
            "rule": "나스닥 종합지수(^IXIC)가 전일 종가보다 -3% 이상 떨어진 날을 '마삼일'로 봅니다. 마삼일이 나면 전량 청산하고, 마지막 마삼일로부터 30일 동안 마삼일이 없어야 다시 들어갑니다. 최근 30일 안에 마삼일이 4회 이상이면 대기는 60일로 늘어납니다.",
            "caution": "지수 한 줄만 보는 규칙이라 종목 사정과 무관하게 팔게 됩니다. 재진입일에 기계적으로 사지 말고 그날 시세를 다시 확인하세요.",
        }

    rets = closes.pct_change() * 100.0
    masam_days = [(d(i), float(v)) for i, v in rets.items() if v <= THRESHOLD]
    last_close = float(closes.iloc[-1])
    last_market = d(closes.index[-1])

    base = {
        "id": "masam", "name": "마삼룰",
        "asOf": ymd(last_market), "source": src,
        "rule": "나스닥 종합지수(^IXIC)가 전일 종가보다 -3% 이상 떨어진 날을 '마삼일'로 봅니다. 마삼일이 나면 전량 청산하고, 마지막 마삼일로부터 30일 동안 마삼일이 없어야 다시 들어갑니다. 최근 30일 안에 마삼일이 4회 이상이면 대기는 60일로 늘어납니다.",
        "caution": "지수 한 줄만 보는 규칙이라 종목 사정과 무관하게 팔게 됩니다. 재진입일에 기계적으로 사지 말고 그날 시세를 다시 확인하세요.",
    }

    if not masam_days:
        base.update({
            "state": "hold", "label": "보유", "tone": "ok",
            "detail": f"최근 8개월 마삼일 없음 · 나스닥 {last_close:,.2f} ({last_market:%Y-%m-%d})",
            "action": "규칙상 매수 가능 구간입니다. 다만 다른 규칙이 방어 신호를 내면 비중부터 확인하세요.",
        })
        return base

    last_date, last_ret = masam_days[-1]
    days_since = (last_market - last_date).days
    window_start = last_date - timedelta(days=30)
    recent = [x for x, _ in masam_days if window_start <= x <= last_date]
    panic = len(recent) >= PANIC_COUNT
    wait = PANIC_WAIT if panic else RULE_WAIT
    remain = wait - days_since
    flag = " · 공황 변형(30일 내 4회 이상)" if panic else ""

    if remain > 0:
        reentry = last_date + timedelta(days=wait)
        base.update({
            "state": "cash", "label": "현금", "tone": "risk",
            "detail": f"마지막 마삼일 {last_date:%Y-%m-%d}({last_ret:+.2f}%) · {days_since}일 경과 · 재진입 {reentry:%Y-%m-%d}({remain}일 남음){flag}",
            "action": "신규 매수는 보류하고 보유분은 규칙대로 청산 상태를 유지하세요. 재진입일 전에 마삼일이 또 나오면 대기 기간이 처음부터 다시 시작됩니다.",
        })
    else:
        base.update({
            "state": "hold", "label": "보유", "tone": "ok",
            "detail": f"마지막 마삼일 {last_date:%Y-%m-%d}({last_ret:+.2f}%) 이후 {days_since}일 무마삼일 · 재진입 조건 충족{flag}",
            "action": "재진입 조건이 채워졌습니다. 한 번에 다 들어가지 말고 다른 규칙의 방어 신호와 함께 비중을 정하세요.",
        })
    return base


# ── 규칙 2)·3) QQQ 이동평균 ──────────────────────────────────────────────
def rule_qqq_ma(ckq, days):
    rid = f"qqq{days}"
    name = f"QQQ {days}일선"
    src = "hq/ckq_market.js · QQQ 종가·이동평균"
    rule_txt = {
        100: "QQQ(나스닥100 ETF) 종가가 100일 이동평균 위에 있으면 중기 상승 추세, 아래면 조정으로 봅니다. 검색기는 이 선 아래일 때 신규 진입을 제한합니다.",
        200: "QQQ 종가가 200일 이동평균 위에 있으면 장기 상승, 아래면 장기 조정으로 봅니다. 추세 판단에 가장 널리 쓰이는 장기선입니다.",
    }[days]
    caution_txt = {
        100: "이동평균은 뒤를 보는 지표라 이미 크게 빠진 뒤에 이탈로 잡힙니다. 이탈 자체보다 이탈 뒤 회복 여부를 함께 보세요.",
        200: "장기선이라 신호가 늦습니다. 반등 초입에는 여전히 아래에 있을 수 있어 이것만으로 바닥을 판단하지 마세요.",
    }[days]

    q = (ckq or {}).get("qqq") or {}
    last = q.get("last")
    ma = q.get(f"ma{days}")
    above = q.get(f"above{days}")
    as_of = str((ckq or {}).get("asOf") or "")

    if last is None or ma is None:
        return {
            "id": rid, "name": name, "state": "unknown", "label": "확인 불가", "tone": "unknown",
            "asOf": as_of, "source": src,
            "detail": "QQQ 시세 스냅샷이 없어 오늘은 계산하지 않았습니다",
            "action": "시세 스냅샷이 없어 이 규칙은 오늘 판단에서 뺐습니다. 다음 갱신에서 다시 표시됩니다.",
            "rule": rule_txt, "caution": caution_txt,
        }

    gap = (last / ma - 1) * 100 if ma else 0
    if above is False or (above is None and last < ma):
        return {
            "id": rid, "name": name, "state": "below", "label": "이탈", "tone": "risk",
            "asOf": as_of, "source": src,
            "detail": f"{last:,.2f} < {ma:,.2f} ({gap:+.1f}%) · " + ("중기 추세선 아래" if days == 100 else "장기 추세선 아래"),
            "action": ("검색기 기준 '진입 제한' 구간입니다. 신규 진입은 미루고 보유분은 손절선부터 확인하세요."
                       if days == 100 else
                       "장기 추세가 꺾인 자리입니다. 비중을 늘리기 전에 이 선을 다시 회복하는지 확인하세요."),
            "rule": rule_txt, "caution": caution_txt,
        }
    return {
        "id": rid, "name": name, "state": "above", "label": "위", "tone": "ok",
        "asOf": as_of, "source": src,
        "detail": f"{last:,.2f} > {ma:,.2f} ({gap:+.1f}%) · 추세선 위",
        "action": "추세는 살아 있는 구간입니다. 다만 변동성·공포 지표가 방어 신호면 비중을 한 번 더 점검하세요.",
        "rule": rule_txt, "caution": caution_txt,
    }


# ── 규칙 4) 공포탐욕 ────────────────────────────────────────────────────
def rule_feargreed(ckq):
    rule_txt = "공포탐욕지수는 시장 참여 심리를 0~100으로 나타냅니다. 25 이하는 극단적 공포, 75 이상은 탐욕(과열)로 봅니다."
    caution_txt = "심리 지표는 시점을 맞히지 못합니다. 극단적 공포가 오래 이어질 수 있고, 탐욕도 더 과열될 수 있습니다."
    src = "hq/ckq_market.js · 공포탐욕 점수 · 관측시각(fg.observedAt ← CNN Fear & Greed timestamp)"
    fg = (ckq or {}).get("fg") or {}
    score = fg.get("score")
    rating = fg.get("rating") or ""
    # 공포탐욕 날짜는 ckq 전체 asOf 가 아니라 공포탐욕 자체 관측 시각에서만 가져온다.
    #   CNN 수집이 실패하면 update_data.py 가 직전 값을 이어 쓰기 때문에, asOf 를 빌리면 옛 점수가 최신으로 보인다.
    observed = str(fg.get("observedAt") or "")
    as_of = observed_day(observed)
    if score is None:
        return {
            "id": "feargreed", "name": "공포탐욕", "state": "unknown", "label": "확인 불가", "tone": "unknown",
            "asOf": "", "source": src, "observedAt": observed or None,
            "detail": "공포탐욕 점수가 없어 오늘은 표시하지 않습니다",
            "action": "점수가 없어 이 규칙은 오늘 판단에서 뺐습니다. 다음 갱신에서 다시 표시됩니다.",
            "rule": rule_txt, "caution": caution_txt,
        }
    score = float(score)
    if score <= 25:
        state, label, tone = "extreme_fear", "극단적 공포", "risk"
        action = "공포가 극단입니다. 규칙상 매수 쪽 신호지만, 지수 추세 규칙이 이탈이면 '떨어지는 칼'이 될 수 있어 분할로만 접근하세요."
    elif score <= 45:
        state, label, tone = "fear", "공포", "warn"
        action = "심리가 얼어붙은 구간입니다. 신규 진입은 나눠서, 손절선은 미리 정해두세요."
    elif score < 75:
        state, label, tone = "neutral", "중립", "ok"
        action = "심리 지표는 중립입니다. 방향은 추세·변동성 규칙 쪽을 더 보세요."
    else:
        state, label, tone = "greed", "탐욕", "warn"
        action = "과열 구간입니다. 추격 매수보다 보유분의 이익 보호(분할 청산·손절선 상향)를 먼저 보세요."
    observed_txt = f" · 관측 {as_of}" if as_of else " · 관측일 미확인(집계 제외)"
    return {
        "id": "feargreed", "name": "공포탐욕", "state": state, "label": label, "tone": tone,
        "asOf": as_of, "source": src, "observedAt": observed or None,
        "detail": f"{score:.1f} {rating}".strip() + observed_txt + " · 0~100 (25 이하 공포 / 75 이상 탐욕)",
        "action": action, "rule": rule_txt, "caution": caution_txt,
    }


# ── 규칙 5) VIX ─────────────────────────────────────────────────────────
def rule_vix(closes):
    rule_txt = "VIX는 S&P500 옵션 가격으로 계산한 30일 기대 변동성입니다. 20 아래는 안정, 20~30은 경계, 30 이상은 공포 구간으로 봅니다."
    caution_txt = "VIX는 방향이 아니라 흔들림의 크기입니다. 높다고 바닥이 아니고, 낮다고 안전하지도 않습니다."
    src = "^VIX 일봉"
    if closes is None:
        return {
            "id": "vix", "name": "VIX", "state": "unknown", "label": "확인 불가", "tone": "unknown",
            "asOf": "", "source": src,
            "detail": "^VIX 일봉을 받지 못해 오늘은 계산하지 않았습니다",
            "action": "변동성 데이터가 없어 이 규칙은 오늘 판단에서 뺐습니다. 연결이 돌아오면 다시 표시됩니다.",
            "rule": rule_txt, "caution": caution_txt,
        }
    v = float(closes.iloc[-1])
    as_of = ymd(d(closes.index[-1]))
    chg = ""
    if len(closes) >= 2:
        prev = float(closes.iloc[-2])
        chg = f" · 전일 대비 {v - prev:+.2f}"
    if v >= 30:
        state, label, tone = "panic", "공포(30↑)", "risk"
        action = "변동성이 공포 구간입니다. 신규 진입은 멈추고 보유분의 손절선·비중을 먼저 점검하세요."
    elif v >= 20:
        state, label, tone = "wary", "경계(20~30)", "risk"
        action = "변동성이 커지는 구간입니다. 진입은 나눠서 하고, 손절선을 넓히지 마세요."
    else:
        state, label, tone = "calm", "안정(20↓)", "ok"
        action = "변동성은 낮은 구간입니다. 다만 낮은 변동성이 오래가면 급변동 전조일 수 있어 지수 추세를 함께 보세요."
    return {
        "id": "vix", "name": "VIX", "state": state, "label": label, "tone": tone,
        "asOf": as_of, "source": src,
        "detail": f"{v:.2f}{chg} · 20 미만 안정 / 20~30 경계 / 30 이상 공포",
        "action": action, "rule": rule_txt, "caution": caution_txt,
    }


# ── 조립 ────────────────────────────────────────────────────────────────
def mark_freshness(rules):
    """최신 원천 기준일을 찾아 규칙마다 stale/excluded 를 정한다.

    · asOf 가 비어 있으면 집계에서 뺀다. state 가 unknown 이면 '확인 불가',
      값은 있는데 그 값의 관측일을 모르면 '자체 관측일 없음'(공포탐욕이 이 경우다).
    · (최신 기준일 - 규칙 기준일).days >= STALE_DAYS 이면 '오래된 값'으로 보고 집계에서 뺀다.
      주말·휴장으로 1~2일 벌어지는 것은 정상이라 3일부터 오래된 값으로 본다.
    """
    dates = [r.get("asOf") or "" for r in rules]
    valid_dates = [x for x in dates if re.match(r"^\d{4}-\d{2}-\d{2}$", x)]
    ref = max(valid_dates) if valid_dates else None
    ref_day = datetime.strptime(ref, "%Y-%m-%d").date() if ref else None

    for r in rules:
        as_of = r.get("asOf") or ""
        r["stale"] = False
        r["excluded"] = False
        r["excludeReason"] = None
        if r.get("state") == "unknown" or not as_of:
            r["excluded"] = True
            r["excludeReason"] = "확인 불가" if r.get("state") == "unknown" else NO_ASOF_REASON
            if r.get("state") != "unknown":
                warn(f"{r['name']}: 자체 관측일이 없어 집계에서 제외")
            continue
        if ref_day is None:
            continue
        try:
            lag = (ref_day - datetime.strptime(as_of, "%Y-%m-%d").date()).days
        except ValueError:
            r.update({"stale": True, "excluded": True, "excludeReason": "기준일 형식 오류"})
            warn(f"{r['name']}: 기준일 형식 오류({as_of}) — 집계에서 제외")
            continue
        r["lagDays"] = lag
        if lag >= STALE_DAYS:
            r["stale"] = True
            r["excluded"] = True
            r["excludeReason"] = f"기준일 오래됨({lag}일)"
            warn(f"{r['name']}: 기준일 {as_of} 가 최신 기준일 {ref} 보다 {lag}일 뒤 — 집계에서 제외")
    return ref, ref_day


def build():
    ckq = read_ckq()
    ixic = read_index("^IXIC")
    vix = read_index("^VIX")

    rules = [
        rule_masam(ixic),
        rule_qqq_ma(ckq, 100),
        rule_qqq_ma(ckq, 200),
        rule_feargreed(ckq),
        rule_vix(vix),
    ]

    as_of, ref_day = mark_freshness(rules)

    counted = [r for r in rules if not r["excluded"]]
    risk = sum(1 for r in counted if r["tone"] == "risk")
    total = len(counted)
    excluded = len(rules) - total
    stale_n = sum(1 for r in rules if r["stale"])
    unknown_n = sum(1 for r in rules if r.get("state") == "unknown")
    noasof_n = sum(1 for r in rules if r.get("excludeReason") == NO_ASOF_REASON)

    now = datetime.now(KST)
    lag_days = (now.date() - ref_day).days if ref_day else None
    if lag_days is not None and lag_days >= LAG_WARN_DAYS:
        warn(f"최신 원천 기준일 {as_of} 가 오늘보다 {lag_days}일 지났습니다 — 자동 갱신이 멈췄는지 확인하세요")

    if excluded == 0:
        text = f"경계 신호 {risk} / 유효 {total}"
    else:
        parts = []
        if stale_n:
            parts.append(f"오래됨 {stale_n}")
        if unknown_n:
            parts.append(f"확인 불가 {unknown_n}")
        if noasof_n:
            parts.append(f"관측일 없음 {noasof_n}")
        text = f"경계 신호 {risk} / 유효 {total} · 제외 {excluded}({', '.join(parts)})"

    return {
        "asOf": as_of,
        "generatedAt": now.isoformat(timespec="seconds"),
        "generatedAtKst": f"{now:%Y-%m-%d %H:%M} KST",
        "lagDays": lag_days,
        "staleDays": STALE_DAYS,
        "runner": "stock_daily_update.sh · 매일 07:15 KST",
        "source": {
            "market": {"file": "hq/ckq_market.js", "asOf": (ckq or {}).get("asOf")},
            "fearGreed": {
                "file": "hq/ckq_market.js", "field": "fg.observedAt",
                "observedAt": ((ckq or {}).get("fg") or {}).get("observedAt"),
                "asOf": next((r.get("asOf") for r in rules if r.get("id") == "feargreed"), None),
            },
            "index": {"symbol": "^IXIC", "asOf": ymd(d(ixic.index[-1])) if ixic is not None else None},
            "vix": {"symbol": "^VIX", "asOf": ymd(d(vix.index[-1])) if vix is not None else None},
        },
        "summary": {
            "risk": risk,
            "total": total,
            "checked": len(rules),
            "excluded": excluded,
            "excludedStale": stale_n,
            "excludedUnknown": unknown_n,
            "excludedNoAsOf": noasof_n,
            "text": text,
            "hint": "규칙끼리 답이 갈릴 때가 판단할 지점입니다",
            "basis": BASIS,
        },
        "note": NOTE,
        "rules": rules,
        "warnings": WARNINGS,
    }


def main() -> int:
    # 이 스크립트는 저장소 체크아웃에서 돈다. 화면(ai-quant/index.html)이 아직 없는
    # 체크아웃(main 에 PR 이 머지되기 전)에서 데이터만 만들면 러너가 그 파일만 커밋해
    # main 에 화면 없는 JSON 이 생긴다 — 그래서 화면이 있을 때만 만든다.
    if not os.path.exists(os.path.join(ROOT, "ai-quant", "index.html")):
        print("[ai_quant_rules_state] ai-quant 화면이 없는 체크아웃 — 건너뜀", file=sys.stderr)
        return 0

    state = build()
    if "--print" in sys.argv:
        print(f"asOf {state['asOf']} · 생성 {state['generatedAtKst']} · {state['summary']['text']}")
        for r in state["rules"]:
            mark = " (집계 제외 — %s)" % r["excludeReason"] if r["excluded"] else ""
            print(f"· {r['name']:<12} {r['label']:<10} 기준일 {r['asOf'] or '—':<10} {r['detail']}{mark}")
        print(BASIS)
        print(NOTE)
        return 0

    # 모든 규칙이 확인 불가면 직전 정상 스냅샷을 지우지 않는다(기준일이 화면에 남아 오래된 값임을 알 수 있다).
    if state["summary"]["total"] == 0 and os.path.exists(OUT_PATH):
        print("[ai_quant_rules_state] 모든 규칙 확인 불가 — 기존 rules_state.json 유지(덮어쓰지 않음)", file=sys.stderr)
        return 2

    try:
        os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
        with open(OUT_PATH, "w", encoding="utf-8") as f:
            json.dump(state, f, ensure_ascii=False, indent=2)
            f.write("\n")
    except Exception as e:  # noqa: BLE001
        print(f"[ai_quant_rules_state] 쓰기 실패: {e}", file=sys.stderr)
        return 1

    print(f"[ai_quant_rules_state] {os.path.relpath(OUT_PATH, ROOT)} asOf={state['asOf']} "
          f"생성={state['generatedAtKst']} {state['summary']['text']} "
          f"unknown={state['summary']['excludedUnknown']} stale={state['summary']['excludedStale']} "
          f"noasof={state['summary']['excludedNoAsOf']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
