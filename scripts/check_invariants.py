#!/usr/bin/env python3
"""문서·화면·상수 자동 대조 — build.py 가 매 빌드마다 실행한다.

    python3 scripts/check_invariants.py [--quiet]

실패가 하나라도 있으면 종료코드 1 (빌드 중단). 검사 항목은 모두
"예전에 실제로 어긋났던 것" 또는 "숫자와 문구가 갈라지면 안 되는 것" 이다.
"""
import json
import os
import re
import shutil
import subprocess
import sys
from datetime import datetime, timezone

try:                                      # 관측 시각(ISO) → 美 동부 날짜 — 규칙 스크립트와 같은 기준
    from zoneinfo import ZoneInfo
    US_EAST = ZoneInfo('America/New_York')
except Exception:  # noqa: BLE001
    US_EAST = None

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)

FAILS = []
PASS = []


def read(p):
    with open(p, encoding='utf-8') as f:
        return f.read()


def check(name, cond, detail=''):
    (PASS if cond else FAILS).append((name, detail))
    return cond


def read_hq_bundle(hqp):
    """hq/index.html + 그것이 <link>/<script src> 로 불러오는 모듈을 **문서 순서 그대로** 이어붙인다.

    2026-12-01 연계모듈 분리 이후 hq/index.html 은 외부 스타일과 모듈을 로드한다.
    이 함수로 예전과 같은 '한 덩어리 문자열'을 만들어 기존 검사 항목을 그대로 쓴다.
    """
    html = read(hqp)
    base = os.path.dirname(hqp)

    def load(rel):
        rel = rel.split('?')[0].split('#')[0]
        if rel.startswith('http://') or rel.startswith('https://') or rel.startswith('//'):
            return ''
        p = os.path.join(base, rel)
        return read(p) if os.path.exists(p) else ''

    def css(m):
        return '<style>\n' + load(m.group(1)) + '\n</style>'

    def js(m):
        return '<script>\n' + load(m.group(1)) + '\n</script>'

    html = re.sub(r'<link[^>]+rel="stylesheet"[^>]+href="([^"]+)"[^>]*>', css, html)
    html = re.sub(r'<script[^>]+src="([^"]+)"[^>]*>\s*</script>', js, html)
    return html


def const_num(src, key, default=None):
    m = re.search(r'\b' + key + r'\s*:\s*([0-9.]+)', src)
    return float(m.group(1)) if m else default


JS_MH = r"""
globalThis.window = globalThis;
var M = window.MARKET, out = { mh: [], acct: null };
['NVDA', 'LLY', 'GOOGL'].forEach(function (t) {
  var si = M.series[t]; if (!si) return;
  var ser = { d: M.dates.slice(si.off), o: si.o, h: si.h, l: si.l, c: si.c, v: si.v };
  var ind = QE.computeIndicators(ser), sc = QE.scoreSeries(ser, ind), ws = QE.wBottom(ser);
  var a = { series: ser, ind: ind, scoreSeries: sc, wsig: ws };
  var o1 = QE.riskOpts('safe'); o1.bars = 126;
  var o2 = QE.riskOpts('safe'); o2.bars = 126;
  var s6 = QE.strategyOf(a, 'swing', 126, 'safe'), s5 = QE.strategyOf(a, 'swing', 1255, 'safe');
  var t6 = QE.strategyOf(a, 'trend', 126, 'safe'), t5 = QE.strategyOf(a, 'trend', 1255, 'safe');
  out.mh.push({ t: t, s6: s6.stats.totalReturn, s5: s5.stats.totalReturn,
    d6: QE.swingBacktest(ser, ind, o1, ws).stats.totalReturn,
    t6: t6.stats.totalReturn, t5: t5.stats.totalReturn,
    dt6: QE.backtest(ser, ind, sc, o2).stats.totalReturn });
});
var c = []; for (var i = 0; i < 100; i++) c.push(100 + i * 0.1);
var rows = [{ t: 'X', rank: 1, sec: 'a', off: 0, c: c, trades: [
  { eG: 25, xG: 35, eP: 100, xP: 101, hold: 10, w: 1 },
  { eG: 70, xG: 80, eP: 100, xP: 101, hold: 10, w: 1 }] }];
var ar = QE_ACCT.run(rows, { n: 1, cap: 0 }, { bars: 40, G: 100, warm: 40, dates: null, panic: null });
out.acct = { closed: ar.closed, warmClosed: ar.warmClosed, entries: ar.entries, win: ar.win };
JSON.stringify(out);
"""


def js_invariants(eng, acct, data):
    """수치 불변규칙 — 엔진·계좌 엔진을 실제로 돌려 확인한다(quickjs).

    · 실전보유 6M 창이 5Y 와 다르고, **직접 돌린 126봉 백테스트와 정확히 같다**
    · 계좌 거래·승률은 웜스타트 구간 청산을 세지 않는다
    quickjs 가 없으면(다른 환경) 이 항목은 건너뛴다 — 구조 검사는 위에서 따로 한다.
    """
    try:
        import quickjs
    except Exception:
        print('  skip  수치 불변규칙 (quickjs 없음 — JS 엔진 실행 불가)')
        return []
    import json
    if not data:
        return [('수치 불변규칙 — data.js 필요', False, 'scripts/data.js 가 없습니다')]
    try:
        ctx = quickjs.Context()
        ctx.eval('globalThis.window = globalThis;')
        ctx.eval(eng)
        ctx.eval(acct)
        ctx.eval(data)
        res = json.loads(ctx.eval(JS_MH))
    except Exception as e:  # 엔진이 깨졌거나 문법 오류
        return [('수치 불변규칙 실행', False, str(e)[:200])]
    out = []
    mh = res.get('mh') or []
    need = max(2, (len(mh) + 1) // 2)
    diff = [x for x in mh if abs(x['s6'] - x['s5']) > 0.02 and abs(x['t6'] - x['t5']) > 0.02]
    same6 = all(abs(x['s6'] - x['d6']) < 1e-9 and abs(x['t6'] - x['dt6']) < 1e-9 for x in mh)
    out.append(('실전보유 6M 창 ≠ 5Y', len(diff) >= need,
                '%d/%d 종목에서 다름 (예 NVDA 스윙 6M %.3f vs 5Y %.3f)' %
                (len(diff), len(mh), mh[0]['s6'], mh[0]['s5']) if mh else '데이터 없음'))
    out.append(('실전보유 6M = 실제 126봉 백테스트', same6 and bool(mh),
                'strategyOf(126) 가 swingBacktest/backtest(bars=126) 와 소수점까지 같아야 한다'))
    a = res.get('acct') or {}
    out.append(('계좌 거래·승률 = 창 내부만', a.get('closed') == 1 and a.get('warmClosed') == 1 and a.get('entries') == 1,
                '웜 1건 + 창 1건을 넣었을 때 closed=%s warmClosed=%s entries=%s (기대 1/1/1)' %
                (a.get('closed'), a.get('warmClosed'), a.get('entries'))))
    return out


def hq_checks(html, base):
    """Check local assets and queue order; independent late modules need not use the queue."""
    from html.parser import HTMLParser

    class Assets(HTMLParser):
        def __init__(self):
            super().__init__()
            self.styles = []
            self.scripts = []
            self.inline_style = False

        def handle_starttag(self, tag, attrs):
            attrs = dict(attrs)
            if tag == 'style':
                self.inline_style = True
            if tag == 'link' and 'stylesheet' in (attrs.get('rel') or '').lower().split():
                self.styles.append(attrs.get('href') or '')
            if tag == 'script' and attrs.get('src'):
                self.scripts.append(attrs['src'])

    def local(refs):
        return [re.split('[?#]', ref, maxsplit=1)[0] for ref in refs
                if not re.match(r'^(?:[\w+.-]+:|//)', ref)]

    parser = Assets()
    parser.feed(html)
    styles, scripts = local(parser.styles), local(parser.scripts)
    missing = [x for x in styles + scripts if not os.path.isfile(os.path.join(base, x))]
    check('🧩 HQ = 외부 스타일과 실제 파일', not parser.inline_style
          and 'css/hq_layout.css' in styles and not missing, ', '.join(missing))
    boot = 'js/hq_boot.js'
    modules = [x for x in scripts if x.startswith('js/hq_')]
    check('🧩 HQ 모듈 = 중복 없이 필수 진입점 로드', len(modules) == len(set(modules))
          and all('js/' + x + '.js' in modules for x in
                  ('hq_data', 'hq_chat', 'hq_quest_ui', 'hq_meetroom', 'hq_private_chat', 'hq_boot')))
    queued = [x for x in modules if x != boot and os.path.isfile(os.path.join(base, x))
              and re.search(r'__HQ_BOOT[^\n]*?\.\s*push\s*\(', read(os.path.join(base, x)))]
    check('🧩 HQ 부트 큐 = 등록 이후 실행', modules.count(boot) == 1 and bool(queued)
          and all(modules.index(x) < modules.index(boot) for x in queued),
          '독립 실행 모듈은 부트 뒤에도 로드할 수 있다')


def hq_runtime(base):
    """Run exact handler bodies in isolated fixtures: no DOM, wallet or server writes."""
    def bodies(module, *names):
        source = read(os.path.join(base, 'js', module + '.js'))
        out = []
        for name in names:
            start = re.search(r'^  function ' + name + r'\(', source, re.M)
            if not start:
                raise ValueError(module + ': missing ' + name)
            tail = source[start.start():]
            end = re.search(r'^  }$|^  function ', tail[tail.index('\n'):] if '\n' in tail else '', re.M)
            first = tail.split('\n', 1)[0]
            if first.rstrip().endswith('}'):
                out.append(first)
            elif end:
                out.append(tail[:tail.index('\n') + end.end() - (len(end.group()) if end.group() != '  }' else 0)])
            else:
                raise ValueError(module + ': unterminated ' + name)
        return '\n'.join(out)

    def thresholds(module, pattern):
        source = read(os.path.join(base, 'js', module + '.js'))
        return '\n'.join(re.findall(pattern, source))

    try:
        blocks = [
            bodies('hq_quest_ui', 'openRoom', 'hqRoomCloseWithBack'),
            bodies('hq_meetroom', 'meetRoomOffice', 'meetOfficeKey', 'meetNeedOk', 'meetPurchaseStatus'),
            bodies('hq_bank_office', 'coPriceNow', 'coGateOf', 'paintCompany', 'companyFound', 'companyRename',
                   'coNameKey', 'coNameOwner', 'coNameReserved', 'coNameNotice'),
            bodies('hq_chat_ai', 'dailyAgendaDay', 'dailyAgendaTemplates', 'dailyAgendaPick',
                   'dailyAgendaDone', 'dailyAgendaStamp', 'dailyAgendaTick'),
            thresholds('hq_bank_office', r'\bCO_(?:PRICE|PRICE_DISCOUNT|TIER_PNL|GATE_PNL|GATE_NET)\s*=\s*\w+;'),
            thresholds('hq_bank_office', r'\bCO_OFFICIAL_KEYS\s*=\s*\[[^\]]*\];'),
        ]
        expression = '(function () {\n' + '\n'.join(blocks) + '\n' + HQ_FIXTURES + '\n})()'
        try:
            import quickjs
        except ImportError:
            node = shutil.which('node')
            if not node:
                raise RuntimeError('HQ 동작 검증에 quickjs 또는 Node.js가 필요합니다')
            result = subprocess.run([node], input='console.log(JSON.stringify(' + expression + '));',
                                    capture_output=True, text=True, timeout=20, check=True).stdout
        else:
            result = quickjs.Context().eval('JSON.stringify(' + expression + ')')
        for title, ok, detail in json.loads(result):
            check(title, ok, detail)
    except subprocess.CalledProcessError as exc:
        check('HQ 동작 검사 실행', False, exc.stderr[:500])
    except Exception as exc:
        check('HQ 동작 검사 실행', False, str(exc)[:500])


HQ_FIXTURES = r"""
var checks = [];
function test(title, fn) {
  try { fn(); checks.push([title, true, '']); }
  catch (e) { checks.push([title, false, String(e)]); }
}
function require(ok, detail) { if (!ok) throw new Error(detail); }

var SHOP = { company: '회사', office: 'garage' }, HQ_ROOMS = { guest: 1, hall: 1, visit: 1 },
    HQ_HIST = {}, HQ_ROOM_STACK = [], rooms = {};
function fakeRoom() {
  var n = { open: false, body: { scrollTop: 0 } };
  n.classList = { contains: function () { return n.open; }, add: function () { n.open = true; } };
  n.querySelector = function (sel) { return sel === '.hq-body' ? n.body : null; };
  n.setAttribute = function () {};
  return n;
}
Object.keys(HQ_ROOMS).forEach(function (key) { rooms[key] = fakeRoom(); });
function hqRoomEl(key) { return rooms[key]; }
function hqStaffRoomLocked() { return false; }
function closeRoomEl(el) { el.open = false; }
function syncRoomBtns() {}
var document = { activeElement: null };
test('🪜 하위 창 닫기 = 부모 스크롤 복원 · 상단 메뉴 = 상위 스택 초기화', function () {
  openRoom('guest', { nav: true });
  rooms.guest.body.scrollTop = 78;
  openRoom('hall');
  hqRoomCloseWithBack(rooms.hall);
  require(rooms.guest.open && !rooms.hall.open && rooms.guest.body.scrollTop === 78, '게스트룸 복귀 및 스크롤 복원');
  openRoom('hall');
  openRoom('visit', { nav: true });
  hqRoomCloseWithBack(rooms.visit);
  require(!rooms.guest.open && !rooms.hall.open && !rooms.visit.open, '상단 메뉴 이후 닫으면 이전 방 복귀 금지');
});

var adm = false, owned = false, other = [], balance = 1000;
function adminMode() { return adm; }
function meetRoomOwned() { return owned; }
function meetOtherOwned() { return other; }
function hqNum(x) { return Number(x) || 0; }
function shopBalance() { return balance; }
test('🏢 회의실 = 사무실 1:1 전용 · 기존 회의실 매각 전 구매 금지', function () {
  var room = { k: 'B', off: 'large', price: 1200 };
  adm = true;
  require(!meetPurchaseStatus(room).ok, '관리자도 타 사무실 전용 구매 금지');
  SHOP.office = 'large'; other = ['X'];
  require(!meetPurchaseStatus(room).ok, '기존 방은 먼저 매각');
  other = []; owned = true;
  require(!meetPurchaseStatus(room).ok, '보유 중인 방 재구매 금지');
  owned = false;
  require(meetPurchaseStatus(room).ok, '관리자는 자기 사무실 방만 구매 가능');
  adm = false;
  require(!meetPurchaseStatus(room).ok, '일반 잔액 부족');
  balance = 1200;
  require(meetPurchaseStatus(room).ok && meetPurchaseStatus(room).cost === 1200, '일반인은 차액이 아닌 정가');
  SHOP.company = '';
  require(!meetPurchaseStatus(room).ok, '회사 없는 방 구매 금지');
});

var pnl = 0, net = 0, free = 0, CO_GATE_TIER = '팀장';
function shopPnl() { return pnl; }
function hqTotalNet() { return net; }
function freeCash() { return free; }
function hqUSD(x) { return '$' + x; }
function hqGold(x) { return x + ' G'; }   /* 게임 머니 표기(골드) — 2026-12-07 $→G 통일 */
function bank() { return {loan: balance - free}; }
function hqToast() {}
function hqAcceptPlayerText() { return true; }
function shopSave() {}
function applyOffice() {}
function paintShop() {}
function lbPush() {}
function esc(x) { return x; }
var boxValue = '검증회사';
var box = { markup: '', offsetParent: {}, getAttribute: function () {}, setAttribute: function () {},
  querySelector: function () { return { value: boxValue }; } };
document.querySelector = function () { return null; };
document.querySelectorAll = function () { return [box]; };
test('🚪 창업 = 총수익 또는 총순자산 + 자유현금 · 관리자도 기준 유지, 비용만 0', function () {
  SHOP.company = ''; SHOP.spent = 0; balance = 10000; adm = true;
  pnl = 4999; net = 12999; free = 0;
  paintCompany(); require(box.innerHTML.indexOf('aria-disabled="true"') >= 0, '관리자 미충족 버튼 잠금');
  companyFound(); require(!SHOP.company && SHOP.spent === 0, '관리자 자격 우회 금지');
  net = 13000;
  paintCompany(); require(box.innerHTML.indexOf('aria-disabled="true"') < 0, '관리자 자격 충족');
  companyFound(); require(SHOP.company && SHOP.spent === 0, '관리자 창업비 면제');
  SHOP.company = ''; adm = false; net = 12999; pnl = 5000; free = 1999;
  companyFound(); require(!SHOP.company && SHOP.spent === 0, '게스트 자유현금 검증');
  free = 2000;
  companyFound(); require(SHOP.company && SHOP.spent === 2000, '게스트 수익 자격 및 팀장 할인');
  SHOP.company = ''; SHOP.spent = 0; pnl = 4999; net = 13000; free = 3000;
  companyFound(); require(SHOP.company && SHOP.spent === 3000, '게스트 총순자산 자격 및 정가');
});

/* 🔒 2026-12-06 회장님 승인 #43063 — 본사 공식 사명 중복 창업·사명 변경 차단 */
var window = { prompt: function () { return ''; } };
test('🔒 창업 = 본사 공식 사명(변형 포함) 차단 · 일반 사명 통과', function () {
  chair = false; adm = false; pnl = 5000; net = 13000; free = 3000;
  var bad = ['초코퀀트', '초코 퀀트', '초코-퀀트', 'Choko QUANT', 'chokoquantleague',
             'ＣＨＯＫＯＱＵＡＮＴ', '초코퀀트 본사', '초코퀀트 리그', '초코퀀트2'];
  bad.forEach(function (n) {
    SHOP.company = ''; SHOP.spent = 0; boxValue = n;
    companyFound();
    require(!SHOP.company && SHOP.spent === 0, '차단 «' + n + '»');
  });
  boxValue = '정우 퀀트'; companyFound();
  require(SHOP.company === '정우 퀀트' && SHOP.spent === 2000, '일반 사명 통과');
  boxValue = '초코 리서치'; SHOP.company = ''; SHOP.spent = 0;
  companyFound(); require(SHOP.company === '초코 리서치', '초코 단독 이름은 허용');
});
test('🔒 회사명 변경 = 같은 기준표로 차단 · 일반 사명 변경 통과', function () {
  chair = false;
  var asked = 'Choko-Quant';
  window.prompt = function () { return asked; };
  SHOP.company = '정우 퀀트';
  companyRename(); require(SHOP.company === '정우 퀀트', '사명 변경 차단 «Choko-Quant»');
  asked = '문현 퀀트';
  companyRename(); require(SHOP.company === '문현 퀀트', '일반 사명 변경 통과');
});

var DAILY_AG_KEY = 'fixture', DAILY_AG_LAST, day = '2026-12-06', chair = false, local = {}, registered = [],
    remote = false, reads = 0, PEOPLE = {}, MSGS = [], extra = [];
var localStorage = { getItem: function (k) { return local[k]; },
  setItem: function (k, v) { local[k] = v; } };
function hqChair() { return chair; }
function quizToday() { return day; }
function dailyAgendaMarket() { return ''; }
function dailyAgendaServerHas(d, cb) { reads++; cb(remote); }
function hqStaffKey(k) { return k; }
function registerAgenda(item) { registered.push(item); return true; }
test('📋 결재안건 = 현재 네 역할 순환 · 회장 기기에서 중복 상정 방지', function () {
  var ts = dailyAgendaTemplates(), owners = ts.map(function (x) { return x.owner; });
  var roles = ['디자이너', '수석 고문', '운영팀장', '개발팀장'];
  require(roles.every(function (r) { return owners.indexOf(r) >= 0; }) &&
          owners.every(function (r) { return roles.indexOf(r) >= 0; }), '지정 역할로만 자동 상정');
  require(dailyAgendaPick(day).title === dailyAgendaPick(day).title, '날짜별 결정적 선택');
  dailyAgendaTick(); require(reads === 0 && registered.length === 0, '게스트 금지');
  chair = true; remote = true;
  dailyAgendaTick(); require(reads === 1 && registered.length === 0, '서버의 기존 안건 감지');
  remote = false; day = '2026-12-07';
  dailyAgendaTick(); dailyAgendaTick();
  require(registered.length === 1 && registered[0].day === day, '같은 날 재진입에서 중복 금지');
});
return checks;
"""


def main():
    quiet = '--quiet' in sys.argv
    arch = read(os.path.join(ROOT, 'ARCHITECTURE.md'))
    tpl = read(os.path.join(HERE, 'template.html'))
    ui = read(os.path.join(HERE, 'ui.js'))
    acct = read(os.path.join(HERE, 'acct.js'))
    eng = read(os.path.join(HERE, 'engine.js'))
    build = read(os.path.join(HERE, 'build.py'))
    idx_path = os.path.join(ROOT, 'index.html')
    idx = read(idx_path) if os.path.exists(idx_path) else ''
    data_path = os.path.join(HERE, 'data.js')
    data = read(data_path) if os.path.exists(data_path) else ''
    wf_path = os.path.join(HERE, 'wfdata.js')
    wf = read(wf_path) if os.path.exists(wf_path) else ''

    # ---------- 1. 문서 드리프트 ----------
    check('ARCHITECTURE 승률 = 52.8%', '승률 52.8%' in arch and '승률 53.2%' not in arch,
          '3차 재채점 실측 0.5285 — 문서에 53.2%가 남아 있으면 안 된다')
    check('ARCHITECTURE 전략 라벨 = 3 전략', '`3 전략`' in arch and '`2 전략`' not in arch,
          '화면 라벨은 3 전략(성향·투자방식·전략 중 세 번째)')
    check('패닉 정의 = 추세 100 · 스윙 200', '추세 100일선 · 스윙 200일선' in arch)
    check('FAQ 문구 = 1Y 성과가 같아', '1Y 성과가 같아' in ui and '5년 성과가 같아' not in ui)
    check('ARCHITECTURE 예전 QQQ 벤치 문구 없음', '창 첫날 종가)' not in arch,
          '벤치는 창 첫날 시가 기준으로 정렬됐다')

    # ---------- 2. 상수 ↔ 화면 문구 ----------
    fee = const_num(acct, 'fee', 0)
    panic = const_num(acct, 'panic', 0)
    warm = const_num(acct, 'warm', 0)
    slip = const_num(acct, 'slip', 0)
    gap = const_num(acct, 'gap', 0)
    check('수수료 상수 = 0.03%/편도', abs(fee - 0.0003) < 1e-9)
    check('패닉 투입 상한 = 70%', abs(panic - 0.70) < 1e-9)
    check('웜스타트 = 250봉', abs(warm - 250) < 1e-9)
    check('슬리피지 상수 = 0.15%/편도', abs(slip - 0.0015) < 1e-9)
    check('갭 충격 상수 = 10%', abs(gap - 0.10) < 1e-9)
    check('화면 가정 문구 — 왕복 0.06%', '왕복 0.06%' in ui)
    check('화면 가정 문구 — 연 4% 이자', '현금 연 4%' in ui)
    check('한계 탭 — 웜스타트 250봉', '250봉' in tpl)
    check('한계 탭 — 슬리피지 왕복 0.3%', '왕복 0.3%' in tpl)
    check('한계 탭 — −10% 갭', '−10% 갭' in tpl)
    check('한계 탭 — 생존편향', '생존편향' in tpl)

    # ---------- 3. 표본 안정화(MH) ----------
    check('MH 다중 창 = 21·63·126', re.search(r'MH_WINS\s*=\s*\{\s*trend:\s*\[252\],\s*swing:\s*\[21,\s*63,\s*126\]', ui) is not None)
    check('청산 표본 최소 2건(추천)', 'MH_RECO_SAMPLE = 2' in ui)
    check('표본 표기 = 표본 N건(청산)', '표본 ' in ui and '건(청산)' in ui)
    check('표본 부족 표기', '표본 부족' in ui)
    check('3창 합의 조건', 'MH_RECO_AGREE' in ui and 'agree < need' in ui)

    # ---------- 4. 계좌 창 정합 ----------
    check('계좌 엔진 단일 구현(acct.js)', 'QE_ACCT.run' in ui and 'function run(rows, slot, opt)' in acct)
    check('패닉 이평선 분리 함수', 'acctPanicMa' in ui and re.search(r"=== 'swing' \? 200 : 100", ui) is not None)
    check('스트레스 토글 존재', 'acctToggleStress' in ui and 'id="acStress"' in tpl)
    check('벤치 시가 정렬', "baseKind: (s.o && s.o[i0] > 0) ? '시가' : '전일 종가'" in ui)
    check('차트 = 백테스트 봉 수', 'chart.setRange(BT_WIN[String(n)] || btBars())' in ui)

    # ---------- 5. 구조·빌드 ----------
    check('빌드 토큰 __ACCT__', '__ACCT__' in tpl and "'acct.js'" in build)
    check('빌드 토큰 __WFDATA__', '__WFDATA__' in tpl and "'wfdata.js'" in build)
    check('빌드는 불변규칙 대조를 실행', 'check_invariants.py' in build)
    check('탭 매핑 64→63 · 128→126 · 501→504',
          re.search(r"BT_WIN\s*=\s*\{\s*'64':\s*63,\s*'128':\s*126,\s*'252':\s*252,\s*'501':\s*504", ui) is not None)
    bars = 0
    if data:
        m = re.search(r'"dates":\[', data)
        if m:
            seg = data[m.end():m.end() + 400000]
            bars = seg.count('"20')
    check('data.js 봉 수 ≥ 1,505(웜스타트 250 + 5Y 1,255)', bars >= 1505, 'found %d' % bars)

    # ---------- 5-1. 가상화폐 = 주말 포함 연속 일봉 (2026-12-05 사용자 지시 "비트코인은 주말까지 포함") ----------
    upd_txt = read(os.path.join(HERE, 'update_data.py')) if os.path.exists(os.path.join(HERE, 'update_data.py')) else ''
    check('가상화폐 3종(BTC·ETH·SOL) 유니버스',
          "CRYPTO = ('BTC-USD', 'ETH-USD', 'SOL-USD')" in upd_txt, 'update_data.py CRYPTO')
    check('가상화폐 전용 캘린더 cals.crypto', '"cals":{"crypto":{' in data)
    check('가상화폐 3종 = cal crypto', data.count('"cal":"crypto"') == 3, str(data.count('"cal":"crypto"')))
    check('화면 = 종목별 캘린더(series[t].cal)', 'function calDates(t)' in ui and 'calDates(t).slice(s.off)' in ui)
    check('화면 = 기간 달력일 환산(CRY_BARS)', 'CRY_BARS' in ui and 'winBars(' in ui)
    if data:
        mc = re.search(r'"cals":\{"crypto":\{"dates":\[(.*?)\]', data)
        cds = re.findall(r'"(\d{4}-\d{2}-\d{2})"', mc.group(1)) if mc else []
        import datetime as _dt
        wk = [d for d in cds if _dt.date.fromisoformat(d).weekday() >= 5]
        gaps = [1 for a, b in zip(cds, cds[1:])
                if (_dt.date.fromisoformat(b) - _dt.date.fromisoformat(a)).days != 1]
        check('가상화폐 캘린더 = 주말 봉 포함', len(wk) >= 400, '%d일(토·일)' % len(wk))
        check('가상화폐 캘린더 = 빈 날 없는 연속 일봉', bool(cds) and not gaps,'%d칸, 끊긴 곳 %d' % (len(cds), len(gaps)))
    check('index.html 존재', bool(idx))
    if idx:
        check('index.html — 한계 탭 포함', 'data-nx="lim"' in idx)
        check('index.html — 성적표 패널 포함', 'id="wfTable"' in idx)
        check('index.html — 예전 벤치 문구 없음', '마지막 날 종가 ÷ 창 첫날 종가' not in idx)

    # ---------- 6. 표본외 데이터 ----------
    if check('wfdata.js 존재', bool(wf), 'scripts/wf_build.py 로 생성'):
        yrs = re.findall(r'"y":"(\d{4})"', wf)
        check('표본외 연도 = 2017~2026', yrs[:1] == ['2017'] and yrs[-1:] == ['2026'], str(yrs[:2] + yrs[-2:]))
        for k in ('"oos"', '"crash"', '"recent"'):
            check('표본외 블록 %s' % k, k in wf)
        check('표본외 벤치 QQQ·SPY', '"qqq"' in wf and '"spy"' in wf)
        check('표본외 슬롯 3종', wf.count('"conc1"') == 0 and 'safe|trend|conc1' in wf)

    # ---------- 7. 실전보유 창 정합(P0 · 2026-11-28) ----------
    check('MH 창 재사용은 5Y(1,255봉) 한정',
          "bars === FULL && spec.profile === 'safe'" in ui and 'FULL = (QE.BT_BARS || 1255)' in ui,
          'a.strategy 는 언제나 5Y 전 구간 결과 — 6M(126) 라벨에 5Y 숫자가 다시 붙으면 안 된다')
    check('MH 캐시 키에 창·성향 포함',
          re.search(r"var key = t \+ '\|' \+ mhAsOf\(t\) \+ '\|' \+ rule \+ '\|' \+ spec\.profile \+ '\|' \+ bars", ui) is not None)
    check('엔진 단일 창함수 strategyOf', 'function strategyOf(a, strat, bars, profile)' in eng and 'strategyOf: strategyOf' in eng,
          'ui.js·wf 생성기가 같은 함수로 창을 돌린다')
    check('계좌 거래·승률은 창 내부만', 'if (g >= start) {' in acct and 'warmClosed' in acct,
          '웜스타트 250봉 청산이 거래·승률·평균보유에 섬이면 안 된다')
    check('중앙값 투표에서 청산 0건 창 제외', 'var votes = wins.filter(function (w) { return w.closed >= MH_SAMPLE_MIN; });' in ui)
    numeric = js_invariants(eng, acct, data)
    for nm, ok, det in numeric:
        check(nm, ok, det)

    # ---------- 8. 표본외 웜업 · 카드 전환 (2026-11-28) ----------
    if wf:
        wms = re.findall(r'"warm":(\d+)', wf)
        check('표본외 모든 창 웜업 250봉', bool(wms) and all(int(x) >= 250 for x in wms), str(sorted(set(wms))))
        check('표본외 데이터 시작 ≤ 2015', bool(re.search(r'"from":"20(1[0-5])-', wf)),
              '2017년 창이 250봉 워밍업을 채우려면 2015년부터 필요하다')
    check('성적표 카드 전환 칩(추세·스윙·성향)',
          'id="wfMode"' in tpl and 'data-wfstrat' in ui and 'data-wfrisk' in ui and 'data-wfsync' in ui,
          '#wfCard 안에서 추세↔스윙 · 안정↔공격을 바꿔 10년 성적을 비교')
    check('성적표는 카드 전용 상태(독립)', 'wfInited' in ui and 'wfStratSel = stratKey(); wfRiskSel = riskProfile();' in ui,
          '상단 성향·전략을 바꾸면 위 화면만 바뀌고 이 카드는 그대로여야 한다')
    check('모바일 성적표 가로 스크롤 힌트', 'id="wfHint"' in tpl and 'wfHint' in ui and "classList.toggle('over', over)" in ui)
    check('스트레스 버튼 옆 1줄 설명', 'id="acStressHint"' in tpl and 'acStressHint' in ui and '악조건 버팀 시험' in tpl)

    # ---------- 9. 회의실 지갑 회계 — P0-1 · P0-2 · P1-7 (2026-11-29) ----------
    hqp = os.path.join(ROOT, 'hq', 'index.html')
    hqs = read_hq_bundle(hqp) if os.path.exists(hqp) else ''
    check('P0-1 검색기 현금식 = 회의실 shopCashRaw',
          '+ (Number(o.earn) || 0)' in ui and 'HQ_BASE + shopPnl() + hqNum(SHOP.earn) - hqNum(SHOP.spent)' in hqs,
          'earn(퀴즈·일급·예금이자)이 빠지면 두 화면이 같은 지갑을 다른 잔액으로 덮어쓴다')
    check('P0-2 매도 원금 하한', 'Math.max(0, spent0 - basis)' in ui and 'Math.min(basis, Math.max(0, spent0))' in ui,
          '되돌릴 원금은 min(원금, spent) 까지 — 현금 변화 = 되돌린 원금 + 실현손익')
    check('P0-2 초기화·파산 가드', 'function hqGuard()' in ui and 'spent + Math.max(1, basis * 0.01) < basis' in ui
          and "['resetAt', 'reset']" in ui and "['bankruptAt', 'bankrupt']" in ui,
          'spent < 원금 또는 resetAt/bankruptAt/bankrupts 증가면 보유 정산')
    check('P0-2 가드 호출 지점', ui.count('hqGuard()') >= 4,
          '부팅·storage·매매 직전·그리기 직전에서 불러야 한다 (현재 %d곳)' % ui.count('hqGuard()'))
    check('P1-7 invest_val 동기화', 'hqWalletInvestSync' in ui and 'invest_val' in ui
          and "query: '?select=*&order=balance.desc&limit=50'" in ui,
          'select=* 로 컬럼 유무를 확인해 없는 컬럼을 select/POST 해 400 이 나지 않게 한다')

    # ---------- 10. 회의실 🏁 대회 관리 — 대회 시작 + 대회 초기화 한 카드 (2026-11-30) ----------
    check('🏁 대회 관리 카드 = 시작·초기화·AI 참가자 한 묶음',
          'data-race-panel' in hqs and 'data-race-start="1"' in hqs and 'data-race-reset="1"' in hqs
          and 'data-race-list' in hqs and "data-race-emp=" in hqs,
          '관리자 창의 한 카드에 대회 시작·대회 초기화·AI 참가자 선택이 함께 있어야 한다')
    check('🏁 대회 시작 = 시즌 기록 · 참가자 시드 · 공지',
          'ckq-hq-season-v1' in hqs and 'function raceSeasonNote' in hqs and 'function raceStartNow' in hqs
          and 'function raceNotice' in hqs and "START_MARK = '[대회 시작]'" in hqs,
          '새 시즌 번호·시작일(로컬 + 서버 note 표식) 과 대회 공지 등록이 한 흐름이어야 한다')
    check('🏁 대회 시작 = 두 번 눌러 실행(오조작 방지)',
          "data-armed" in hqs and "b.getAttribute('data-armed') === '1'" in hqs
          and "Array.prototype.forEach.call(document.querySelectorAll('[data-race-start][data-armed],[data-race-reset][data-armed]')" in hqs,
          '대회 시작도 대회 초기화처럼 4초 안에 한 번 더 눌러야 실행되어야 한다')

    # ---------- 11. 🗓️ 시뮬레이션 기간 — 최신 시장일(asOf) 기준 역산 (2026-11-30 #28951·#28969) ----------
    mktp = os.path.join(ROOT, 'hq', 'ckq_market.js')
    mkt = read(mktp) if os.path.exists(mktp) else ''
    m_asof = re.search(r'"asOf"\s*:\s*"([0-9]{4}-[0-9]{2}-[0-9]{2})"', mkt)
    market_asof = m_asof.group(1) if m_asof else ''
    check('🗓️ 시뮬 기간 = 최신 시장일(asOf) 기준 역산',
          'function simMarketAsOf()' in hqs and 'function simDateTable(' in hqs
          and 'meetToday = function () { return simDates[' in hqs and 'basis: { asOf: simAsOf' in hqs,
          'runFullSim 이 CKQ_MARKET.asOf 로 날짜표를 만들어야 한다')
    check('🗓️ 시뮬 구간 = 최신일에서 끝난다(고정 날짜 금지)',
          'Date.UTC(2026, 11, 1)' not in hqs and 'simDates = simDateTable(simAsOf, days)' in hqs,
          '시작일을 고정하면 시세 기준일(asOf)과 어긋난다 — 최신일-(N거래일) ~ 최신일')
    sim_blob = re.search(r'\bHQ_SIM = (\{.*?\});\n', hqs, re.S)
    sim_ok, sim_detail = False, 'HQ_SIM 없음'
    if sim_blob:
        try:
            simd = json.loads(sim_blob.group(1))
            ends = sorted({str(v.get('asOf') or '') for v in simd.values()})
            starts_ok = all(str(v.get('start') or '') < str(v.get('asOf') or '') for v in simd.values())
            sim_ok = len(ends) == 1 and bool(ends[0]) and starts_ok
            sim_detail = '%s개 구간 종료일 %s · 시장 asOf %s' % (len(simd), ','.join(ends), market_asof or '—')
            if sim_ok and market_asof and ends[0] != market_asof:
                sim_detail += ' (시장 데이터가 더 최신 — 관리자 시뮬 재생성 필요)'
        except Exception as e:
            sim_detail = 'HQ_SIM 파싱 실패: %s' % e
    check('🗓️ 관리자 시뮬 1·3·6·12개월 = 모두 같은 최신일에서 끝난다', sim_ok, sim_detail)
    check('🏁 대회 시작 = 금일 날짜 기준 실시간(시뮬 기준일과 분리)',
          re.search(r'\bseason = \{ n: \(prev\.n \|\| 0\) \+ 1, start: quizToday\(\) \};', hqs) is not None
          and 'function quizToday()' in hqs and 'var d = new Date();' in hqs,
          '대회 시작은 오늘 날짜로 개시 — asOf(시세 기준일) 역산을 쓰지 않는다')

    # ---------- 12. 🏛️ 사무실 사다리 — 3단계 월가($3,000) · 4단계 오션뷰($7,000) (2026-11-30 통째 교체) ----------
    offs = re.findall(r"\{ k: '(garage|wall|sky|cyber|salon)', em: '[^']*', nm: '([^']*)', price: (\d+)", hqs)
    order = [(k, nm, int(p)) for k, nm, p in offs]
    check('🏛️ 사무실 순서·가격 = 단칸방 → 월가($3,000) → 오션뷰($7,000) → 사이버 → 살롱',
          order == [('garage', '낡은 스타트업 단칸방', 0), ('wall', '월가 트레이딩 플로어', 3000),
                    ('sky', '오션뷰 스카이 라운지', 7000), ('cyber', '사이버 퀀트 커맨드', 14000),
                    ('salon', '프라이빗 스위스 살롱', 28000)], str(order))
    check('🏛️ 사다리 혜택 = $7,000 오션뷰가 더 높다(팀원 30 · 고문 2 · 등급 5)',
          'crewCap: { default: 5, garage: 5, wall: 15, sky: 30' in hqs
          and 'advCap: { garage: 1, default: 1, wall: 1, sky: 2' in hqs
          and 'grade: { office: { garage: 0, default: 1, wall: 2, sky: 3' in hqs
          and 'OFFICE_GRADE = { garage: 1, default: 2, wall: 4, sky: 5' in hqs,
          '정원·고문·등급이 가격 순서와 같이 올라가야 한다')
    check('🏛️ 해금 = 황소상·소파 $3,000 월가 / 아쿠아리움·바·🔴 US $7,000 오션뷰',
          "FURN_MIN = { espresso: 'garage', desk6: 'garage', bull: 'wall', sofa: 'wall', aqua: 'sky', bar: 'sky' }" in hqs
          and "specialMinOffice: 'sky'" in hqs
          and 'myOfficeGrade() >= OFFICE_GRADE.sky' in hqs,
          '가구·US 해금 조건이 사다리와 어긋나면 안 된다')

    # ---------- 13. 🏢 회의실 5종 = 사무실 1:1 · 매각 70% · 기업가치 인재가치 (2026-12-01) ----------
    rooms = re.findall(r"\{ k: '(C|B|A|S|SS)', em: '[^']*', nm: '([^']*)', price: (\d+), cap: (\d+)", hqs)
    check('🏢 회의실 5종 = C·B·A·S·SS ($2,500/6,000/12,000/26,000/50,000)',
          [(k, int(p)) for k, nm, p, cap in rooms] ==
          [('C', 2500), ('B', 6000), ('A', 12000), ('S', 26000), ('SS', 50000)], str(rooms))
    offmap = re.findall(r"asset: 'meet-[a-z]+', off: '(garage|wall|sky|cyber|salon)'", hqs)
    check('🏢 회의실 = 사무실 1:1 (garage·wall·sky·cyber·salon)',
          offmap == ['garage', 'wall', 'sky', 'cyber', 'salon'], str(offmap))
    check('🏢 내 사무실 전용 회의실만 활성',
          'return meetRoomOffice(r) === meetOfficeKey();' in hqs and 'function meetOwnRoom()' in hqs,
          '사무실을 옮기면 이전 회의실은 이월되지 않는다')
    check('💸 매각 = 구매가 70% · garage 매각 불가',
          'SELL_RATE = 0.7;' in hqs and "if (!k || k === 'default' || k === 'garage') return false;" in hqs,
          '무료 창업 선물 garage 로 돈을 만들 수 없어야 한다')
    check('💸 매각 중복 회수 차단 = 보유 플래그 먼저 삭제',
          'delete meetOwnedMap()[k];' in hqs and 'delete SHOP.offices[k];' in hqs,
          '회수 전에 보유를 지우지 않으면 같은 자산을 두 번 판다')
    def hq_function(name):
        # Match one top-level HQ function, not similar calls elsewhere in the bundle.
        hit = re.search(r'^  function ' + re.escape(name) + r'\([^\n]*?\) \{(.*?)^  \}', hqs, re.M | re.S)
        return hit.group(1) if hit else ''

    def has_all(body, *parts):
        return all(part in body for part in parts)

    check('💸 총순자산 = 보유 사무실·회의실 구매가의 70%',
          has_all(hq_function('assetValueMine'), 'v += officeAssetValueMine();', 'v += meetAssetValueMine();')
          and has_all(hq_function('officeAssetValueMine'), 'OFFICES.forEach(', 'v += officeSellValue(o.k);')
          and has_all(hq_function('meetAssetValueMine'), 'MEET_ROOMS.forEach(', 'v += meetRoomSellValue(r.k);')
          and has_all(hq_function('officeSellValue'), 'if (!officeOwned(k)) return 0;', 'SHOP.officePaid', 'sell70(basis == null ? o.price : basis)')
          and has_all(hq_function('meetRoomSellValue'), 'if (!meetRoomOwned(k)) return 0;', 'meetState().paid', 'sell70(paid && paid[k] != null ? paid[k] : r.price)')
          and 'return Math.round(hqNum(price) * SELL_RATE * 100) / 100;' in hqs)
    check('📈 기업가치 = 인재가치(팀원·비서·고문 몸값 50%)',
          'function talentValueMine()' in hqs and 'function talentValueOfRow(r)' in hqs
          and 'return Math.round(v * 50) / 100;' in hqs)
    check('📈 기업가치 = 차량·전용 회의실 승계 포함',
          'function rowAssetTable(r)' in hqs and 'v += t.meet;' in hqs and 'v += t.car;' in hqs
          and 'function rowOfficeAsset(r)' in hqs and 'function rowCarAsset(r)' in hqs,
          '회사 방문 지분·M&A 인수가가 같은 기준표(rowAssetTable — 사무실·회의실 70 · 차량 잔존)를 본다')
    check('🗣️ 회장 본인 기기 = 직급 회장(사원님 금지)',
          'adminMode() || admKnownDevice() || hqChairQuick()' in hqs,
          '아이폰에서 이름이 게스트1이어도 박지훈 사원님으로 부르면 안 된다')
    check('💬 최근 대화 = 전문 표시(말줌임 없음)',
          "replace(/\\s+/g, ' ').slice(0, 80)" not in hqs and 'text-overflow:clip' in hqs,
          '최근 대화는 잘리지 않고 스크롤로 끝까지 읽렸야 한다')
    check('🗣️ 지금 발언 = 머리 고정 · 본문만 스크롤',
          '.bs-now .tx span#bsMsg{max-height' in hqs and '.room.is3d .bstage .bs-now{max-height:88px; overflow:hidden}' in hqs)
    check('📱 퀘스트 배지 = 글자를 가리지 않는다',
          'top:-4px;right:-4px' in hqs.replace(' ', ''),
          '빨간 배지가 퀘스트 글자를 덮으면 안 된다')
    check('📱 브리핑 스크린 툴바 = 모바일 2단(겹침 없음)',
          'position:relative; top:auto; right:auto; align-self:flex-end' in hqs,
          'CHO KO QUANT · BRIEFING 글자와 판서 툴바가 겹치면 안 된다')
    # 2026-12-02 — 초코 좌석 아바타만 최신 분홍 프로필(choko-pink-thumb)로 바뀌어 face-* 는 5명분.
    check('🏛️ 좌석 아바타 = 배경 사진 얼굴(face-*) + 초코 = 최신 분홍 프로필',
          hqs.count("img:'face-") == 5 and hqs.count("img:'choko-pink-thumb'") >= 1
          and 'data-key="face-qa"' in hqs and 'data-key="face-designer"' in hqs
          and 'data-key="choko-pink-thumb"' in read(hqp),
          '6석 명패 이름과 프로필 아바타가 1:1 로 맞아야 한다 — 초코만 분홍 프로필')

    # ---------- 15. 2026-12-06 본사 공식 사명 중복 창업 방지 (회장님 승인 #43063) ----------
    check('🔒 회사명 = 본사 공식 사명 차단(창업·사명 변경 한 기준표)',
          'function coNameKey(' in hqs and 'function coNameReserved(' in hqs
          and "CO_OFFICIAL_KEYS = ['초코퀀트', 'chokoquant'];" in hqs
          and hqs.count('coNameReserved(nm)') == 2,
          '#43063 — 게스트가 초코퀀트·ChoKo QUANT(공백·특수문자·대소문자 변형)로 창업·사명 변경 못 하게')

    # ---------- 14. 2026-12-01 연계모듈 분리 · 회장 진입/무대 정리 ----------
    hq_checks(read(hqp), os.path.dirname(hqp))
    hq_runtime(os.path.dirname(hqp))
    check('👑 상석 명패(.tplate.bossb) 없음 — 전 화면', 'if (s.boss) return \'\';' in hqs
          and '.tplate.boss, .tplate.bossb{display:none' in hqs,
          '#32674 · 상석에는 금빛 실루엣만 남긴다')
    check('👑 6개 방 상석 = 큰 정장 실루엣 WebP', "boss-seat-photo" in hqs
          and os.path.exists(os.path.join(ROOT, 'hq', 'assets', 'boardrooms', 'boss-seated.webp')),
          '#32725·#32730 — asset/boardrooms/boss-seated.webp (금빛 림라이트)')
    check('🗣️ 무대 위 말풍선·지시선 제거', 'function holoMarkup(s) {' in hqs
          and '무대 위 말풍선(발언 카드)을 **완전히 삭제**' in hqs and 'if (!svg) return;' in hqs,
          '#32685·#32688 — 카드와 SVG 곡선·점을 모두 걷어낸다')
    check('💬 최근 대화 = 제목 고정 · 목록만 스크롤', '<div class="bsr-h">💬 최근 대화</div><div class="bsr-body">' in hqs
          and '.bs-recent .bsr-body{flex:0 1 auto' in hqs,
          'IMG_3350 — 스크롤할 때 대화가 제목 위로 겹치면 안 된다')
    check('👑 회장 진입 = 로고 2연속 클릭 → PIN 7301', 'data-dev-logo' in read(hqp)
          and 'function logoSecret()' in hqs and 'taps < 2' in hqs and '.brand, .mark' in hqs
          and 'devChairBind()' not in hqs                      # 옛 캡처 단계 더블탭 핸들러 = PIN 무단 통과 원인
          and "PIN_HASH_DEFAULT = 'dd223df8';" in hqs,
          '#7301 — 2회(1.5초) · 마크와 .brand 글자 어디든 · PIN 7301(dd223df8) · 우회 핸들러 없음')
    check('👑 회장 기기 자동 입장(adm-known)', "localStorage.getItem('ckq.adm.known')" in hqs
          and "localStorage.setItem('ckq.my.name', '박지훈')" in hqs,
          '#32754 — 새로고침마다 게스트1/2 로 빠지지 않는다')
    check('👑 일반 지인 = 관리자 UI 비노출', 'body:not(.adm-known) .adm-toggle' in hqs
          and read(hqp).count('data-adm-auth') == 0,
          '#32845 — 👑·PIN 창은 인증된 기기에만')
    check('🔄 내 테스트 초기화 = 로컬만', 'function devTestReset()' in hqs and 'data-dev-reset="1"' in read(hqp)
          and "KEEP = ['ckq.adm.known'" in hqs,
          '#32973 — 회장 권한은 유지, 서버는 건드리지 않는다')

    check('📦 서적 보관함 = 구매 → 보관 → 꺼내 쓰기', 'function bookBag()' in hqs and 'function useBagBook(k)' in hqs
          and 'SHOP.bookBag' in hqs and 'data-xpuse' in hqs and 'data-bookbag' in read(hqp),
          '#33137·#33149 — 구매는 보관함으로, 사용하기는 대상 선택 모달(추가 비용 0원)')
    check('📦 보관함 = 상점·게스트룸 두 곳에 표시', read(hqp).count('data-bookbag') >= 2,
          '상점 경험치 책 영역 + 게스트룸 교본·서적 영역')

    # ---------- 15. 2026-12-01 ✉️ 메일함 · 🆔 제거 · 🔐 로그 필터 · 관리자 UI 정리 ----------
    html_hq = read(hqp)
    check('✉️ 인게임 메일함 = 모듈·상단 ✉️ 메일·빨간 배지',
          'src="js/hq_mail.js' in html_hq and 'css/hq_mail.css' in html_hq
          and html_hq.count('data-hq-mail') >= 2 and 'data-mail-badge' in html_hq
          and "var MAIL_ROOM = '__mail__';" in hqs and 'function mailClaim(mid)' in hqs,
          '상단 바 ✉️ 메일(모바일·PC) + 미수령 숫자 배지 + 전용 방(__mail__)')
    check('✉️ 선물 수령 = 지갑(SHOP.earn) · 서적(SHOP.bookBag) · 아이템(ck5)',
          "if (g.kind === 'cash')" in hqs and 'SHOP.earn = Math.round((hqNum(SHOP.earn) + amt)' in hqs
          and 'bagAdd(k, 1)' in hqs and 'ck5Set(cat).own[key] = 1' in hqs,
          '현금·서적·아이템 세 갈래가 각자의 보관처로 들어가야 한다')
    check('✉️ 관리자 메일 발송 = 전체/특정 + 제목·본문·선물',
          'id="mailScope"' in html_hq and 'id="mailToName"' in html_hq and 'id="mailTitleIn"' in html_hq
          and 'id="mailBodyIn"' in html_hq and 'id="mailGiftKind"' in html_hq and 'data-mail-send="1"' in html_hq
          and 'function mailSend()' in hqs,
          '👑 관리자 창 안 ✉️ 메일 발송 섹션')
    check('✉️ 자동 알림 = 스카우트 · 지분/M&A · 시즌 정산',
          hqs.count('mailNotify(') >= 3 and hqs.count('mailSendTo(') >= 3,
          'poachConsume·ck6Buy·champAward 가 메일함으로 통보')
    check('🆔 피클 ID 입력·표시 전부 제거',
          'nameBannerPid' not in html_hq and 'nameBannerPid' not in hqs
          and 'data-gr="pid"' not in html_hq and 'myPickleId' not in hqs
          and 'ckq.my.pickleId' not in hqs,
          '입장은 이름 + 캐릭터만 — 입력칸·게스트룸 표시·URL ?pid= 모두 없음')
    check('🔐 접속 로그 = 회장·자동검수(Linux/Headless/webdriver) 제외',
          'function visitorHidden(name, dev)' in hqs and 'if (visitorHidden(name, dt.dev)) return;' in hqs
          and '/headless/i.test(d)' in hqs and 'navigator.webdriver' in hqs,
          '기록·실시간 목록·최근 기록 세 곳에서 진짜 게스트만 남긴다')
    check('👑 상단 관리자 버튼 1개 + adm-known PIN 생략',
          'admWinHead' not in html_hq and 'mbarAdm' not in html_hq and 'data-adm-win="1"' not in html_hq
          and 'if (adminMode() || known) {' in hqs and "known = !!admKnownDevice();" in hqs,
          '#33534·#33559 — 상단 👑 하나가 PIN 없이 관리자 창을 연다')
    check('🧪 관리자 창 테스트 도구 = 현재 잔액 · +1,000,000 G · 올오픈 · 초기화(10,000 G)',
          'data-test-balance' in html_hq and 'data-test-money="1"' in html_hq
          and 'data-allopen="1"' in html_hq and 'data-dev-reset="1"' in html_hq
          and 'hqNum(SHOP.bonus) + 1000000' in hqs and '(10,000 G)' in html_hq,
          '#33559·#33641·#33686 — 누를 때마다 현재 테스트 잔액이 바로 바뀐다')
    check('🏛️ 참석 인원 = 7명(회장 1 + 임원 6) + 게스트',
          'HQ_STAFF_N = 7;' in hqs and '사진 속 임직원 10명' not in hqs,
          '#33672 — 10명으로 굳어 있으면 참석 10/11명으로 보인다')
    check('🗣️ 지금 발언 = 사진·이름·글이 함께 스크롤(최근 10건)',
          'id="bsFeed"' in html_hq and 'function bsFeedPush(k, m)' in hqs
          and 'slice(-10)' in hqs and '.bs-feed{flex:1 1 auto' in hqs
          and 'host.scrollTop = host.scrollHeight' in hqs,
          '#33932·#33937·#33940 — 배지 머리만 고정, [사진+이름+직책+본문] 세트가 함께 넘어간다')
    check('🗣️ 지금 발언 = 390px 158px(짧은 화면 142px) + 아바타 36px',
          '.room.is3d .bstage .bs-now{max-height:158px' in hqs
          and '.room.is3d .bstage .bs-now{max-height:142px' in hqs
          and '.bs-it .av{width:36px; height:36px' in hqs,
          '#33706 → #34305·#34320 — 208px 는 아이폰 Safari 에서 입력창을 화면 밖으로 밀었다')
    check('⌨️ 입력창 안내문 = 모바일 한 줄(둘째 줄 잘림 없음)',
          'narrow ? \'회장님, 한마디 남겨보세요\'' in hqs
          and '#input::placeholder{white-space:nowrap' in hqs,
          'paintComposerHint 가 폭에 맞춰 짧은 문구를 쓴다')
    check('👑 상석 실루엣 = 무대(사진) 폭 비례 — 의자 안에 딱(전 6방)',
          'scale:.34' not in hqs
          and '.seat.boss .pod.pod-chair .cfig{width:calc(var(--pw, 390px) * .04674)' in hqs
          and '--boss-lift:calc(var(--pw, 390px) * -.00637)' in hqs,
          '#34305 — 66px 고정 + scale.62 는 390px 무대에서 사진 폭의 21.6%(PC의 2.6배)로 솟았다')
    check('🎬 무대 하단 = 디자이너 명패 라인에서 자름(아래 빈 대리석 없음)',
          'height:calc(45.06vw + 10px); min-height:calc(45.06vw + 10px)' in hqs,
          '#34320 → #34493·#34498 — 사진 높이 56.25vw 의 80.1%(디자이너 명패 아랫변) + 10px(명패 바닥 안 잘림)')
    check('🧊 게스트 홀로그램 = 디자이너 명패 라인 · 잘리지 않음',
          'designer: [79.67, 78.10' in hqs and '{ x: 41.6, feet: 79.0 }' in hqs,
          '#33736·#33742 — 명패 아랫변을 디자이너 명패와 나란히')
    check('🏆 명예의 전당 = 창 전환 중 history.back 금지',
          'HQ_HIST.switching' in hqs and 'data-room-open="hall"' in html_hq,
          '#33847 — 다른 창을 닫는 순간 back() 이 걸려 방금 연 창까지 닫히던 문제')
    check('🏁 대회 초기화 = AI 시드 6명 자동 부활 차단(표식 행)',
          "RACE_ROW = '__race__';" in hqs and 'LB.raceMark' in hqs and 'function lgRaceMarkPost(note)' in hqs,
          '#33769 — 순위표를 비운 뒤 마커 행이 없으면 lbMergeStaff 가 시드 6명을 되살린다')

    # ---------- 14. 🚀 2026-12-01 5건 일괄 개선 ----------
    # ① #34219 — 상단 '내 회의실' → '내 회사', 회사 화면 안에 🏛️ 내 회의실 입장 버튼
    check('🏢 내 회사 = 상단 메뉴 3곳 이름 변경 + 화면 안 내 회의실 버튼 (#34219)',
          html_hq.count('data-room-open="company"') >= 3
          and '<span>내 회사</span>' in html_hq
          and '<span>내 회의실</span>' not in html_hq
          and 'id="hqMeetBtn"' in html_hq
          and "if (opk === 'company')" in hqs and "try { meetView('office'); }" in hqs,
          '#34219 — 누르면 회의실 창이 아니라 내 사무실(회사) 화면이 열리고, 그 안 버튼으로 회의실에 들어간다')

    # ② #34453 — 시뮬 저장 시 pnl = 총순자산 − 시작자본($10,000) → 정상 승진
    check('🏁 시뮬 AI 누적 수익 pnl = 총순자산 − $10,000 (#34453)',
          'var gain = Math.round(net - HQ_BASE);' in hqs
          and 'pnl: gain' in hqs
          and "name: '디자이너', balance: 13923, pnl: 3923" in hqs
          and "name: 'QA 팀장', balance: 13921, pnl: 3921" in hqs,
          '#34453 — $13,923(+$3,923)이 [수석](기준 $3,000)으로 진급한다. 매매손익만 담으면 [사원]')

    # ③ #34478·#34493·#34498 — 무대 테마 바 제거 → ≡ 참여자 옆 🏛️ 테마 1개 드롭다운
    check('🏛️ 테마 = 무대 위 테마 바 없음 + 메뉴 1개 버튼 펼침/자동 접힘 (#34478·#34493)',
          'id="roomThemePick"' not in html_hq
          and 'id="roomThemePickM"' in html_hq and 'id="roomThemePickD"' in html_hq
          and 'data-theme-dd="m"' in html_hq
          and 'body.adm-on .wall-live{top:calc(28.75% + 18px)}' not in hqs
          and 'function roomThemeCloseDd' in hqs
          and "['roomThemePick', 'roomThemePickM', 'roomThemePickD'].forEach" in hqs
          and 'try { roomThemeCloseDd(); } catch (e2) {}' in hqs,
          '#34478·#34493·#34498 — LIVE 1위 TV 를 가리던 바를 걷어내고 고르면 자동으로 1개 버튼으로 접힌다')

    # ④ #34518·#34523·#34528 — 하위 창 ✕ → 직전 부모 창 복귀
    # ⑤ #34547 — 모바일 빠른 질문 5개 제거 → 💬 최근 대화 확대
    check('📱 모바일 빠른 질문 5개 제거 → 최근 대화 확대 (#34547)',
          '.composer .quick{display:none !important}' in hqs
          and '.room.is3d .bstage .bs-recent{max-height:124px}' in hqs
          and 'max-height:132px; min-width:0;' in hqs
          and html_hq.count('data-say="') >= 5,
          '#34547 — 모바일에서만 퀵칩을 걷고(PC 유지) 그 높이를 💬 최근 대화 카드로 돌린다')

    # ⑥ #34589 — 회사방문 스카우트 창 '최고 · 평균 · 최하' = 팀원 일일 수익률 통계 저장
    check('📈 스카우트 창 = 팀원 일일 수익률(최고·평균·최하) 통계 저장 (#34589)',
          'function simCrewRet(key, lv, books)' in hqs
          and 'function simCrewStatsRet(cs)' in hqs
          and 'var cs = simCrewStatsRet(r.cs || {});' in hqs and 'crew_stats: cs, deposit: r.dep || 0' in hqs
          and 'if (typeof simCrewStatsRet === \'function\') cs = simCrewStatsRet(cs);' in hqs
          and 'st.ret && hqNum(st.ret.n)' in hqs,
          '#34589 — 시뮬이 pnl 만 저장해 — · — · — 로 나오던 것을 최근 63거래일 QQQ 일봉 재계산으로 채운다')

    # ---------- 16. 2026-12-01 🏛️ 타사 회의실·비서실·고문실 구경 · 방문 질문 3회 · 성별 배지 ----------
    check('🏛️ 타사 구경 = 새 모듈 + 창(무대·탭·질문·알림·데스크)',
          'src="js/hq_visit_room.js' in html_hq and 'css/hq_visit_room.css' in html_hq
          and 'id="vrModal"' in html_hq and 'id="vrTabs"' in html_hq and 'id="vrBody"' in html_hq
          and 'id="vrPing"' in html_hq and 'id="vrDesk"' in html_hq
          and 'function vrOpen(nm, tab)' in hqs and 'function vrPaint()' in hqs,
          '#34916·#34921·#35022 — 회의실·비서실·고문실을 한 창에서 탭으로 구경')
    check('🏛️ 구경 버튼 = 전용 회의실(_meet) · 비서(_sec) · 고문(_adv) 보유 시',
          'function visitRoomButtonsHTML(nm, r)' in hqs and "cs._meet" in hqs
          and 'function vrSecOf(r, nm)' in hqs and "cs._sec" in hqs and 'function vrAdvOf(r, nm)' in hqs and "cs._adv" in hqs
          and 'data-vr-open=' in hqs and '🏛️ 회의실 구경' in hqs and '💎 비서실 구경' in hqs and '🎯 전략실 구경' in hqs,
          '없는 방은 🔒 대신 "회의실 없음" — 있는 것만 버튼')
    check('🚪 방문 질문 = 방문 1회 통합 3회 · 내 회사는 무제한 (단일 기준)',
          'var VR_QMAX = 3;' in hqs and 'function vrSessionOf(host)' in hqs and 'function vrLeft(host)' in hqs
          and 'if (!mine && vrLeft(host) <= 0)' in hqs and 'VR.session !== host' in hqs
          and "'shop-' + mode" not in hqs.split('var VR_QMAX = 3;')[1][:4000],
          '#34926·#34936·#34941·#35027·#35032 — 회의실·비서실·고문실을 오가도 같은 카운터')
    check('🟢 접속 중 / ⚫ 자리비움 = 대표 전신 vs 빈 자리(자리비움)',
          'function vrHostOnline(nm)' in hqs and 'LIVE.peers' in hqs and 'presenceState()' in hqs
          and "'대표 · 🟢 ' + (vrIsAIHost(host) && !mine ? '집무 중' : '접속 중')" in hqs
          and 'vr-empty' in hqs and '⚫ 자리비움' in hqs
          and '자리비움</b>' in hqs,
          '#34951·#34956·#34987 — 미접속이면 대표 자리는 비고 비서·고문이 대리 응대')
    check('✉️ 자리비움 방문 보고 = 메일함(방문자·질문·대리 답변)',
          "vrMailReport(host, item, item.a)" in hqs and "'🏛️ 방문 보고 — '" in hqs
          and "방문자: ' + vrMe()" in hqs and '대리 답변(' in hqs,
          '#34962 — 오프라인 대리 답변 뒤 메일함으로 보고')
    check('🚪 접속 중 실시간 알림 + 대표 직접 답장(양방향)',
          "vrPost('visit_ping'" in hqs and "vrPost('visit_reply'" in hqs
          and "row.role === 'visit_ping' || row.role === 'visit_reply'" in hqs
          and 'function hqVisitLiveRow(row)' in hqs and '🏛️ 회의실 열기' in hqs
          and 'function vrDeskReply(id)' in hqs and '대표 직접 답장' in hqs,
          '#34967·#34972·#34977 — 손님 질문 → 대표 답장이 손님 화면에 바로 반영')
    check('🧊 방문객 홀로그램 = 뒤 줄(대표·비서·고문·팀원)과 분리된 앞 줄',
          '.vr-back{position:relative;z-index:2;height:58%' in hqs and '.vr-front{position:relative;z-index:3;height:40%' in hqs
          and 'id="vrBack"' in hqs and 'id="vrFront"' in hqs,
          '#35006 — 두 줄은 flex 형제라 캐릭터·명패가 0px도 겹치지 않는다(QA bbox 검증)')
    check('❓ 안내 문구 = 게임 설명란 + 회의실·비서실·전략실 배지',
          'data-gm-visit-note' in html_hq and '남의 회사 방문 시 회의실·비서실·전략실 질문 3회 가능' in html_hq
          and html_hq.count('vr-note-badge') >= 3 and '방문자 질문 3회 가능' in hqs,
          '#35041·#35049 — 설명란 + 각 방 화면 안내 배지')
    check('👤 캐릭터 고유 성별 = lookSexOf 단일 기준 (내 성별로 덮지 않음)',
          'function lookSexOf(g, fit)' in hqs and 'var sex = lookSexOf(g);' in hqs
          and 'var sexKey = lookSexOf(look);' in hqs and 'sex: lookSexOf(o)' in hqs
          and 'mySex(' not in hqs,
          '#35064 — 옷장·입어보기·전신 컷·액세서리 착용이 모두 같은 기준표를 본다')
    check('👨 👩 🤝 성별 배지·필터 = 상점·옷장 공통(모든 아이템 표시)',
          'function sexBadgeHTML(it, cls)' in hqs and 'function sexFilterList(list, key, base)' in hqs
          and 'var SEX_FILTER = {};' in hqs and 'data-sexfilter=' in hqs
          and 'function sexRank(it, base)' in hqs and 'data-sexbar=' in hqs,
          '#35183·#35189·#35201 — 전부 보이고 배지로 구분 · 보는 사람 성별 우선 정렬')
    check('🗂️ 상점 = 큰 탭 3개(패션·회사·아이템) + 소탭 (가로 스크롤 없음)',
          'var SHOP_TABS = [' in hqs and "k: 'fashion'" in hqs and "k: 'company'" in hqs and "k: 'items'" in hqs
          and "nm: '대표몰'" in hqs and "nm: '사무실'" in hqs
          and "nm: '회의실'" in hqs and "nm: 'AI 팀원·비서·고문'" in hqs and "nm: '가구·인테리어'" in hqs
          and "nm: '선물'" in hqs and "nm: '서적·기타'" in hqs
          and '#shopModal .shop-views{display:grid; grid-template-columns:repeat(3,minmax(0,1fr))' in hqs
          and 'data-shop-pane="meet"' in html_hq and 'data-shop-tab=' in hqs,
          '#35248·#35257·#35269·#35281·#35286 — 3칸 큰 탭 + 소탭, 390px 한 줄')
    # 🛍️ 2026-12-01 #35763·#35774·#35788 — 비서몰·비서실 소품·전략실 소품은 일반 상점에서 완전히 빼고
    # 비서실·전략실 안에서만 산다. 일반 상점에는 위치 안내 카드만 남긴다.
    check('🛍️ 일반 상점 = 비서몰·비서실/전략실 소품 목록 없음 + 위치 안내 카드만',
          "nm: '비서몰'" not in hqs
          and 'data-shop-pane="mall"' not in html_hq
          and 'data-furn-zone="sec"' not in html_hq and 'data-furn-zone="adv"' not in html_hq
          and 'class="shop-room-tip"' in html_hq
          and 'data-ck5-shop="mall"' in hqs and 'data-furn-zone="sec"' in hqs and 'data-furn-zone="adv"' in hqs,
          '#35763·#35774·#35788 — 상품은 방 안에서만 · 상점은 안내만')
    # 2026-12-02 회장님 지시 — 고용은 방 안에서. 미고용이어도 방은 열리고(빈 방+고용 목록),
    # 상점 [회사 → 👥 AI 팀원·비서·고문]은 프로필 카탈로그만(고용 버튼 없음 + 안내 1줄).
    check('👥 비서·고문 고용 = 방 안(비서실·전략실) + 상점은 카탈로그 · 이름 해시 자동 배정 금지',
          "if (k === 'sec' || k === 'adv')" in hqs and '이 방에서 바로 고용할 수 있습니다' in hqs
          and '이 방에서 바로 영입할 수 있습니다' in hqs
          and 'function paintStaffRoomLocks()' in hqs
          and 'data-sec-shop-room' in hqs and 'data-adv-shop-room' in hqs
          and "secShopHTML({ hire: false })" in hqs and "secShopHTML({ hire: true, gridOnly: true })" in hqs
          and '비서는 💼 비서실에서, 고문은 🎯 전략실에서 고용할 수 있습니다' in html_hq
          and '고문실' not in hqs
          and 'h % pool.length' not in hqs and 'ADV[(h + 5) % ADV.length]' not in hqs
          and '미고용 — 비서실 잠김' in hqs and '미고용 — 전략실 잠김' in hqs,
          '#37543 — 실제 고용한 비서·고문만(해시 금지) · 고용은 각 방에서 · 상점은 스펙만')
    check('👕 상점에서 보유 의상·액세서리·세트 = 눌러서 바로 착용',
          'function shopWearMe(kind, k)' in hqs and 'data-shopwear="fit:' in hqs
          and 'data-shopwear="acc:' in hqs and 'data-shopwear="set:' in hqs
          and '\'착용 중\'' in hqs,
          '#35298 — "보유 중" 막힌 표시 대신 착용/착용 중 버튼(대표몰·비서몰 동일)')
    check('🏢 회의실 = 차액 업그레이드 문구 없음',
          '차액 업그레이드' not in html_hq and '업그레이드 — 차액' not in hqs)

    # ---------- 17. 2026-12-02 3건 일괄(창업 조건 · 일일 결재안건 · 모바일 와이드 TV) + 이름 5자 ----------
    check('📋 같은 날 중복 상정 금지 = 로컬 날짜표 + 오늘 자 안건 + 서버(role=decision)',
          'function dailyAgendaDone(day)' in hqs and 'm.day === day' in hqs and 'function dailyAgendaServerHas(day, cb)' in hqs
          and "role=eq.decision" in hqs,
          '회장님 PC·폰 두 기기에서 동시에 열어도 오늘 1건만 올라간다')
    check('📺 모바일 LIVE 1위 = 검은 베젤 와이드 TV · 오른쪽 끝 고정 · 이름이 길면 왼쪽 확장',
          hqs.count('right:51.0%; top:12%; width:max-content; min-width:11.4%; max-width:28%') == 3
          and hqs.count('#0b0e14') >= 3,
          'hq_wall_tv.css · hq_pb_talk.css · hq_first3min.css 3개 동일 블록 · PC .wall-live 는 그대로(left 32.6%)')
    check('📺 모바일 LIVE 1위 = 폰트를 먼저 줄이지 않는다(확장 우선)',
          'nEl.scrollWidth > nEl.clientWidth + 0.5' in hqs and 'fs > 6.6' in hqs,
          '이름이 길면 왼쪽으로 넓어지고, 최대 폭(28%)에 닿았을 때만 8 → 6.6px')
    check('🪪 캐릭터 이름 = 5자 제한(입력칸 maxlength=5 + JS 검증)',
          html_hq.count('maxlength="5"') == 3 and 'id="slotNameIn" maxlength="5"' in hqs
          and 'HQ_NAME_MAX = 5;' in hqs
          and 'function hqNameClean(v)' in hqs and 'function hqNameLong(v)' in hqs and 'function hqNameRuleText()' in hqs
          and 'if (typeof hqNameLong === \'function\' && hqNameLong(v))' in hqs,
          '입장 배너 · ✏️ 이름 변경 · 게스트 라운지 · 게스트 초대 · 보조 캐릭터(#slotNameIn) — 초과 입력은 자르지 않고 안내 후 차단')

    # ---------- 🧭 전략 체결 팀원 12장 (레벨1 6 + 고레벨 6) 본편 연결 ----------
    #   2026-12-06 회장님 지시 — "팀원으로 만들어 넣어" · "#42774 12개월 돌리기 삭제" · "#42791 레벨1 6명 고레벨 6명"
    #   QQQ 공통 등락 대체 지급은 절대 금지(실제 체결 실현손익만) — 이 규칙은 계속 유지한다.
    paper_engine = read(os.path.join(ROOT, 'hq', 'js', 'hq_crew_strategy_paper.js')) \
        if os.path.exists(os.path.join(ROOT, 'hq', 'js', 'hq_crew_strategy_paper.js')) else ''
    paper_panel = os.path.join(ROOT, 'hq', 'js', 'hq_crew_paper_replay.mjs')
    check('🧭 전략 체결 팀원 12장 = 룰 단일 소스(hq_crew_short_paper.mjs · hq_crew_chart_legend.mjs) 연결',
          'js/hq_crew_strategy_paper.js' in html_hq and 'hq_crew_short_paper.mjs' in html_hq
          and 'hq_crew_chart_legend.mjs' in html_hq
          and os.path.exists(os.path.join(ROOT, 'hq', 'js', 'hq_crew_short_paper.mjs'))
          and os.path.exists(os.path.join(ROOT, 'hq', 'js', 'hq_crew_chart_legend.mjs'))
          and 'install({ short: m[0], legend: m[1] })' in html_hq,
          '닷 검증 모듈을 복사하지 않고 import 로 주입 — 버전·사유가 다르면 install 거부')
    check('🗑️ 12개월 모의 패널 = 완전 삭제(상점 회사 탭은 팀원 카드만)',
          not os.path.exists(paper_panel) and 'hq_crew_paper_replay.mjs' not in html_hq
          and 'data-crew-paper-replay' not in html_hq and '12개월' not in html_hq,
          'hq/js/hq_crew_paper_replay.mjs · index.html <details> · module 호출 모두 제거')
    check('🧭 전략 체결 팀원 = QQQ 공통 등락 대체 지급 하드 가드(유지)',
          'function crewPayoutBlocked(k)' in hqs and 'if (c.strategy) return 0;' in hqs
          and 'crewPayoutBlocked(p.role)) return 0' in hqs
          and 'qqq_fallback_forbidden' in paper_engine and 'realized_fills_of_bar' in paper_engine
          and 'marketChg' not in paper_engine and 'CKQ_WALL' not in paper_engine
          and 'CKQ_MARKET' not in paper_engine,
          'personDayNet 은 시장 등락을 읽기 전에 0 · 지급은 settleDay() 실체결만 · registerFallback 은 예외')
    check('🧭 전략 체결 팀원 = 레벨1 6인 + 고레벨 6인 채용·정산 연결',
          'RECRUIT' in paper_engine and 'enabled: true' in paper_engine
          and "k: 'hl_' + c.k" in paper_engine and 'HIGH_GRADE' in paper_engine
          and 'function crewStrategySettle(p)' in hqs and 'crewStrategySettle(p)' in hqs
          and 'function crewCardHTML(c, owner, bal)' in hqs and 'data-crewbuy=' in hqs
          and 'c.strategy && !c.grade' in hqs and '!!c.grade' in hqs
          and 'ckq.crew.strategy.days.v1' in paper_engine and 'idempotency_conflict' in paper_engine,
          '상점 카드(레벨1 6 · 고레벨 6)가 같은 함수로 data-crewbuy 를 그리고, 정산은 거래일 멱등')
    check('🧭 전략 체결 팀원 정산 = 검색기와 같은 일봉(CKQ_CREW_BARS) · 일일 갱신기에 포함',
          'window.CKQ_CREW_BARS' in read(os.path.join(ROOT, 'hq', 'ckq_market.js'))
          and 'CREW_BARS' in read(os.path.join(ROOT, 'scripts', 'hq_market.js'))
          and 'SYMBOLS' in paper_engine and 'settleDay' in paper_engine,
          'scripts/hq_market.js 가 data.js 에서 4종목 최근 300봉을 생성 — 임의 시세로 대신하지 않는다')

    # ---------- 🧭 AI 퀀트 규칙 상태판 (ai-quant/) ----------
    #   2026-12-12 — 규칙 5종이 오늘 각각 다른 답을 낼 수 있다. 데이터가 깨진 채 배포되면
    #   화면이 조용히 틀린 신호를 보여주므로, 배포 전에 스키마를 여기서 막는다.
    #   확인 불가(unknown)는 숫자를 지어내지 않았다는 표시이므로 실패가 아니다.
    rs_path = os.path.join(ROOT, 'ai-quant', 'data', 'rules_state.json')
    try:
        with open(rs_path, encoding='utf-8') as f:
            rs = json.load(f)
    except Exception:
        rs = None
    RULE_IDS = ['masam', 'qqq100', 'qqq200', 'feargreed', 'vix']
    RULE_FIELDS = ['id', 'name', 'state', 'label', 'tone', 'detail', 'action', 'rule', 'caution', 'source']
    RULE_STATES = {
        'masam': {'cash', 'hold', 'unknown'},
        'qqq100': {'above', 'below', 'unknown'},
        'qqq200': {'above', 'below', 'unknown'},
        'feargreed': {'extreme_fear', 'fear', 'neutral', 'greed', 'unknown'},
        'vix': {'panic', 'wary', 'calm', 'unknown'},
    }
    TONES = {'risk', 'warn', 'ok', 'unknown'}
    rl = (rs or {}).get('rules') or []
    sumry = (rs or {}).get('summary') or {}
    ymd_ok = lambda v: bool(re.match(r'^\d{4}-\d{2}-\d{2}$', str(v or '')))
    stale_days = (rs or {}).get('staleDays')
    # 원천 기준일이 최신 기준일보다 stale_days(3)일 이상 뒤처지면 집계에서 뺀다 — 화면과 같은 규칙.
    ref = str((rs or {}).get('asOf') or '')
    ref_d = datetime.strptime(ref, '%Y-%m-%d').date() if ymd_ok(ref) else None

    def lag_of(r):
        v = str(r.get('asOf') or '')
        if not (ref_d and ymd_ok(v)):
            return None
        return (ref_d - datetime.strptime(v, '%Y-%m-%d').date()).days

    def stale_of(r):
        lg = lag_of(r)
        return bool(isinstance(stale_days, int) and stale_days > 0 and lg is not None and lg >= stale_days)

    # 자체 관측일이 없어 제외된 규칙(공포탐욕) — 값은 표시하되 집계에서만 뺏다.
    NO_ASOF = '자체 관측일 없음'

    def noasof_of(r):
        return r.get('excludeReason') == NO_ASOF

    valid = [r for r in rl if r.get('state') != 'unknown' and not noasof_of(r) and not stale_of(r)]
    check('🧭 AI 퀀트 규칙 상태판 = 데이터 파일 존재 · 규칙 5종 · 필수 필드 + 원천 기준일',
          isinstance(rs, dict) and [r.get('id') for r in rl] == RULE_IDS
          and all(all(isinstance(r.get(k), str) and r.get(k).strip() for k in RULE_FIELDS) for r in rl)
          and all((r.get('asOf') == '' if (r.get('state') == 'unknown' or noasof_of(r))
                   else ymd_ok(r.get('asOf'))) for r in rl),
          'ai-quant/data/rules_state.json — 규칙마다 asOf(원천 기준일)·source, 확인 불가·관측일 없음 규칙은 asOf 없음')
    check('🧭 AI 퀀트 규칙 상태판 = asOf·생성시각 형식 · 집계는 확인 불가/오래된 값 제외',
          ymd_ok((rs or {}).get('asOf'))
          and bool(re.match(r'^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$', str((rs or {}).get('generatedAt', ''))))
          and ymd_ok(str((rs or {}).get('generatedAt', ''))[:10])
          and all(r.get('state') in RULE_STATES.get(r.get('id'), set()) for r in rl)
          and all(r.get('tone') in TONES for r in rl)
          and all((r.get('tone') == 'unknown') == (r.get('state') == 'unknown') for r in rl)
          and all(isinstance(r.get('stale'), bool) and isinstance(r.get('excluded'), bool) for r in rl)
          and all(r.get('stale') == stale_of(r) for r in rl)
          and all(r.get('excluded') == (r.get('state') == 'unknown' or noasof_of(r) or stale_of(r)) for r in rl)
          and all((r.get('excludeReason') == NO_ASOF) == (noasof_of(r) and r.get('state') != 'unknown') for r in rl)
          and sumry.get('total') == len(valid)
          and sumry.get('risk') == sum(1 for r in valid if r.get('tone') == 'risk')
          and sumry.get('checked') == len(rl)
          and sumry.get('excluded') == len(rl) - len(valid)
          and sumry.get('excludedStale') == sum(1 for r in rl if stale_of(r))
          and sumry.get('excludedUnknown') == sum(1 for r in rl if r.get('state') == 'unknown')
          and sumry.get('excludedNoAsOf') == sum(1 for r in rl if noasof_of(r))
          and (rs or {}).get('note') == '참고 지표이며 투자 권유 아님'
          and '매수/매도 방향 신호가 아닙니다' in str(sumry.get('basis') or '')
          and '자체 관측일이 없는 규칙' in str(sumry.get('basis') or ''),
          'asOf YYYY-MM-DD · generatedAt ISO(KST) · 분모=확인 불가/관측일 없음/기준일 오래됨 제외 · basis 문구 고정')
    aq = read(os.path.join(ROOT, 'ai-quant', 'index.html'))
    # 공포탐욕 날짜는 ckq 전체 asOf 가 아니라 **자기 관측시각(fg.observedAt = CNN timestamp)** 에서 나와야 한다.
    #   update_data.py 는 CNN 수집 실패 시 직전 값을 이어 쓰므로, asOf 를 빌리면 옛 점수가 최신으로 보인다(Dot 리뷰).
    try:
        mkt = json.loads(re.search(r'window\.CKQ_MARKET\s*=\s*(\{.*?\});',
                                   read(os.path.join(ROOT, 'hq', 'ckq_market.js')), re.S).group(1))
    except Exception:
        mkt = {}
    fg = mkt.get('fg') if isinstance(mkt.get('fg'), dict) else {}
    fg_obs = str((fg or {}).get('observedAt') or '')
    try:
        ts = datetime.fromisoformat(fg_obs.replace('Z', '+00:00'))
        if ts.tzinfo is None:
            ts = ts.replace(tzinfo=timezone.utc)
        fg_day = (ts.astimezone(US_EAST) if US_EAST else ts.astimezone(timezone.utc)).strftime('%Y-%m-%d')
    except Exception:
        fg_day = ''
    rg = next((r for r in rl if r.get('id') == 'feargreed'), {})
    rs_src = read(os.path.join(HERE, 'ai_quant_rules_state.py'))
    fg_block = rs_src.split('def rule_feargreed')[1].split('def rule_vix')[0] if 'def rule_feargreed' in rs_src else ''
    check('🧭 AI 퀀트 공포탐욕 = 자기 관측일(fg.observedAt) 사용 · 없으면 집계 제외',
          'observedAt' in (fg or {})
          and ((fg.get('score') is None and rg.get('state') == 'unknown')
               or (fg_day and rg.get('asOf') == fg_day)
               or (not fg_day and noasof_of(rg)))
          and 'fg.observedAt' in fg_block and 'observed_day(' in fg_block
          and "(ckq or {}).get('asOf')" not in fg_block and '(ckq or {}).get("asOf")' not in fg_block
          and 'NO_ASOF_REASON' in rs_src,
          'hq/ckq_market.js fg.observedAt(CNN timestamp) → 美 동부 날짜 → feargreed.asOf · 규칙 스크립트가 ckq 전체 asOf 를 빌리지 않아야 한다')
    check('🧭 AI 퀀트 규칙 상태판 = 화면이 같은 데이터를 읽고 배지 5개 · 기준일·집계 기준 표시',
          "fetch('data/rules_state.json'" in aq
          and all(('data-id="%s"' % i) in aq for i in RULE_IDS)
          and aq.count('class="rb"') == 5
          and aq.count('class="af"') == 5
          and 'id="rules-asof"' in aq and 'id="rules-gen"' in aq and 'id="rp-asof"' in aq
          and 'id="rules-excl"' in aq and 'id="rules-basis"' in aq
          and '경계 신호' in aq
          and '참고 지표이며 투자 권유 아님' in aq
          and '규칙끼리 답이 갈릴 때가 판단할 지점' in aq
          and '매수/매도 방향 신호가 아닙니다' in aq
          and '3일 이상 뒤처진 규칙은 집계에서 뺍니다' in aq
          and '자체 관측일이 없는 규칙' in aq
          and '관측일 미확인' in aq and 'excludedNoAsOf' in aq,
          'ai-quant/index.html — 배지 5개(원천 기준일 포함) · 생성 시각 · 경계 신호/유효/제외 · 집계 기준 한 줄')
    check('🧭 AI 퀀트 = 공개 배포 문구(시안 제거) · 자동 갱신 시각은 실제 러너(07:15 KST)와 일치',
          '<title>ChoKo QUANT — AI 퀀트 V2.0</title>' in aq
          and '시안' not in aq
          and '07:15' in aq
          and '16:10' not in aq,
          'ai-quant/index.html — title 공개 문구 · 시안 문구 0건 · 러너 실제 실행 07:15 KST 표기')

    # 2026-12-13 — PHASE 2 실데이터 연동: ai_latest.json 스키마와 화면 연결을 배포 전에 막는다.
    #   파일을 못 읽거나 값이 비면 화면이 — 를 유지해야 하고, 숫자를 지어내면 안 된다.
    try:
        with open(os.path.join(ROOT, 'ai-quant', 'data', 'ai_latest.json'), encoding='utf-8') as f:
            al = json.load(f)
    except Exception:
        al = None
    apicks = (al or {}).get('picks') or []
    a_num = lambda v: isinstance(v, (int, float)) and not isinstance(v, bool)
    check('🧭 AI 퀀트 실데이터 = ai_latest.json 스키마 · 후보 10 · 실제 필드',
          isinstance(al, dict) and str((al or {}).get('schema_version', ''))[:1] == '0'
          and ymd_ok((al or {}).get('as_of'))
          and bool(re.match(r'^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$', str((al or {}).get('generated_at', ''))))
          and ymd_ok(str((al or {}).get('generated_at', ''))[:10])
          and len(apicks) == 10
          and [p.get('rank') for p in apicks] == list(range(1, 11))
          and all(isinstance(p.get('ticker'), str) and p.get('ticker') for p in apicks)
          and all(a_num(p.get('score')) and a_num(p.get('expected_20d_excess_pct')) for p in apicks)
          and all(isinstance(p.get('model_split'), dict)
                  and {'lgb', 'xgb', 'cat'} <= set(p.get('model_split') or {}) for p in apicks)
          and all(p.get('liqGrade') in (None, 'A', 'B', 'C', 'D') for p in apicks)
          and ((al or {}).get('model') or {}).get('top_n') == len(apicks),
          'as_of YYYY-MM-DD · generated_at ISO(KST) · picks 10(rank 1..10 · score · expected_20d_excess_pct · model_split) · top_n=10')
    amkt = (al or {}).get('market') or {}
    aval = (al or {}).get('validation') or {}
    check('🧭 AI 퀀트 실데이터 = 시장 국면 · 검증(WF·봉인) 실측 · 고지 문구',
          a_num(amkt.get('ai_recommended_exposure')) and 0 <= amkt['ai_recommended_exposure'] <= 1
          and isinstance(amkt.get('ai_regime'), str) and bool(amkt.get('ai_regime'))
          and isinstance(amkt.get('ckq_regime'), str) and bool(amkt.get('ckq_regime'))
          and all(isinstance(aval.get(w), dict) and isinstance(aval[w].get('port'), dict)
                  and a_num(aval[w]['port'].get('total')) and a_num(aval[w]['port'].get('mdd'))
                  and isinstance(aval[w].get('trade'), dict) and a_num(aval[w]['trade'].get('hit'))
                  and a_num(aval[w]['trade'].get('profit_factor')) for w in ('WF', 'SEALED'))
          and isinstance((al or {}).get('hit_rate_by_score_bucket'), dict)
          and '미래 수익을 보장하지 않습니다' in str((al or {}).get('disclaimer', ''))
          and '생존편향' in str((al or {}).get('disclaimer', '')),
          'ai_recommended_exposure 0~1 · WF/SEALED port(total·mdd)·trade(hit·profit_factor) · disclaimer 고지')
    check('🧭 AI 퀀트 = 화면이 ai_latest.json 을 읽어 렌더링 · 실패 시 — 폴백 · 규칙판과 파일 분리',
          "fetch('data/ai_latest.json'" in aq
          and "fetch('data/rules_state.json'" in aq
          and 'id="pick-body"' in aq and 'id="ai-score-v"' in aq
          and 'id="wf-ret"' in aq and 'id="se-ret"' in aq
          and 'clearChart' in aq and "data-aiq" in aq
          and '참고 지표이며 투자 권유 아님' in aq
          and '보정 전 순위용' in aq
          and 'PREVIEW' not in aq,
          'ai-quant/index.html — ai_latest.json fetch · 후보/근거/성적표 렌더 · 실패 시 — 유지 · rules_state.json 과 별도 경로')
    # 2026-12-13 — Dot 리뷰: 두 표기를 의미에 맞게 고정한다.
    #   ① hist_hit_rate 는 종목별 상승 확률이 아니라 동일 점수 구간의 과거 SPY 초과 적중률이다.
    #   ② 검증 숫자가 있다는 것만으로 '검증 완료'처럼 적지 않는다(독립 재검증 전 = 백테스트 결과).
    check('🧭 AI 퀀트 표기 = 구간 적중률(종목별 확률 아님) · 백테스트 결과(독립 재검증 전)',
          '상승 확률' not in aq
          and '검증 완료' not in aq
          and '구간 적중률' in aq
          and '동일 점수 구간 과거 SPY 초과 적중률(종목별 확률 아님)' in aq
          and '과거 구간 적중률(vs SPY)' in aq
          and aq.count('과거 구간 적중률(vs SPY)') >= 2
          and '백테스트 결과' in aq
          and '독립 재검증 전' in aq,
          'ai-quant/index.html — 상승 확률·검증 완료 0건 · 표 헤더=구간 적중률 · 상세 칩=과거 구간 적중률(vs SPY) · 상태=백테스트 결과(독립 재검증 전)')

    if not quiet:
        for n, d in PASS:
            print('  ok   %s' % n)
    for n, d in FAILS:
        print('  FAIL %s%s' % (n, ('  — ' + d) if d else ''))
    print('check_invariants: %d pass · %d fail' % (len(PASS), len(FAILS)))
    return 1 if FAILS else 0


if __name__ == '__main__':
    sys.exit(main())
