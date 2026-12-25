// verdict.js — 『상인의 장부 판결문』. 결정 로그(verdictLog)와 칭호 판정.
// 엔진은 여기에만 기록하고, 화면은 이 결과를 낭독하듯 펼치기만 한다(계산 없음).
import { silverInt } from './format.js';

export const KIND_LABEL = {
  contract: '계약 이행',
  delay: '지연 납품',
  greed: '현물 폭리',
  break: '파기',
  spot: '현물 판매',
  slay: '호위 돌격',
  'slay-fail': '돌격 실패',
  bait: '미끼 분산',
  toll: '은화 회유',
  sea: '해상 항로',
  wreck: '풍랑',
  battle: '전투',
  quest: '길드 의뢰',
  dungeon: '심연 던전',
  note: '기록',
};

/** 결정 한 줄을 시간순 장부에 남긴다. 같은 턴에 여러 줄이 와도 순서대로 쌓인다. */
export function recordVerdict(state, entry) {
  if (!Array.isArray(state.verdictLog)) state.verdictLog = [];
  if (!entry || !entry.text) return null;
  const line = {
    turn: entry.turn != null ? entry.turn : state.turn,
    kind: entry.kind || 'note',
    text: String(entry.text).slice(0, 160),
  };
  state.verdictLog.push(line);
  if (state.verdictLog.length > 80) state.verdictLog.shift();
  return line;
}

export function verdictStats(state) {
  const logs = state.verdictLog || [];
  const count = (k) => logs.filter((l) => l.kind === k).length;
  return {
    lines: logs.length,
    contract: count('contract'),
    delay: count('delay'),
    greed: count('greed'),
    break: count('break'),
    spot: count('spot'),
    slay: count('slay'),
    slayFail: count('slay-fail'),
    bait: count('bait'),
    toll: count('toll'),
    sea: count('sea'),
    wreck: count('wreck'),
    battle: count('battle'),
    quest: count('quest'),
  };
}

/** 칭호 규칙 — 위에서부터 먼저 맞는 하나. 데이터(content.json verdict.titles)의 id를 고른다. */
export function pickTitle(state, stats, C) {
  const titles = (C && C.verdict && C.verdict.titles) || [];
  const find = (id) => titles.find((t) => t.id === id) || { id, name: id, line: '' };
  const bankrupt = !!(state.ending && state.ending.id === 'bankrupt');
  const dirty = stats.greed + stats.break;
  if (bankrupt) return find('debtor');
  if (state.awe >= 55 && state.trust < 55 && (dirty >= 1 || stats.slay >= 2)) return find('saltking');
  if (stats.sea >= 3) return find('seafox');
  if (state.trust >= 60 && dirty === 0 && stats.delay === 0) return find('clean');
  return find('merchant');
}

const MAX_LINES = 12;

/** 시간순 낭독 줄 — 너무 길면 앞 4줄 + 마지막 13줄만 남기고 생략 표시. */
export function narrationLines(state) {
  const logs = (state.verdictLog || []).filter((l) => l.kind !== 'note');
  if (logs.length <= MAX_LINES) return logs.map((l) => ({ ...l }));
  const head = logs.slice(0, 3);
  const tail = logs.slice(logs.length - (MAX_LINES - 4));
  const skipped = logs.length - head.length - tail.length;
  return [...head, { turn: null, kind: 'skip', text: '… ' + skipped + '줄의 결정이 더 있다' }, ...tail];
}

export function buildVerdict(state, ctx) {
  const { C } = ctx;
  const stats = verdictStats(state);
  const title = pickTitle(state, stats, C);
  const v = (C && C.verdict) || {};
  const cleared = !!(state.ending && state.ending.id === 'cleared');
  const closing = cleared
    ? { kind: 'seal', text: '빚의 장부가 닫혔다 · ' + Number(state.turn > 15 ? 15 : state.turn) + '번째 계절, 남은 빚 0 은화' }
    : { kind: 'seal', text: '마지막 장 · 남은 빚 ' + silverInt(state.debt) + ' 은화, 은화 ' + silverInt(state.silver) };
  return {
    kicker: v.kicker || 'CHAPTER I · 판결',
    heading: v.title || '상인의 장부 판결문',
    lede: v.lede || '',
    titleId: title.id,
    titleName: title.name,
    titleLine: title.line,
    stats,
    lines: [...narrationLines(state), closing],
  };
}
