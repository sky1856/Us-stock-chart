/* ============================================================================
 * act1_item_tile.js — 《다크 솔트: 꺼져가는 등불의 순례》 1막 #85
 *   전 화면 공통 등급별 유리광 타일 헬퍼 (클래식 스크립트 · 의존성 0)
 *   · 정본 CSS: act1_item_tile.css (등급 팔레트 --rc/--rt/--rhi/--rglow/--tin + .a1-itile)
 *   · 사용 화면: 가방 · 공유 창고 48칸 · 떠돌이 상인 오르반 · 스킬책 상점 · 캐릭터 창
 *   · 전역: window.Act1ItemTile (ES 모듈에서도 import 없이 그대로 읽는다)
 *       rarityKey · rarityName · tileClass · statLine · effectLine
 * ========================================================================== */
(function () {
  'use strict';
  var RARITIES = {
    common: { ko: '일반' }, uncommon: { ko: '고급' }, rare: { ko: '희귀' }, epic: { ko: '영웅' },
    set: { ko: '세트' }, legendary: { ko: '전설' }, unique: { ko: '유니크' }, mythic: { ko: '신화' }
  };
  var ORDER = ['common', 'uncommon', 'rare', 'epic', 'set', 'legendary', 'unique', 'mythic'];
  var ALIASES = { silver: 'uncommon', bronze: 'uncommon', green: 'set', blue: 'rare', purple: 'epic', gold: 'legendary', heirloom: 'legendary' };
  var STAT_KO = { atk: '공격력', def: '방어력', hp: '생명력', mp: '마력', crit: '치명타', speed: '이동속도' };
  var STAT_KEYS = ['atk', 'def', 'hp', 'mp', 'crit', 'speed'];

  function rarityKey(r) {
    var k = String(r == null ? 'common' : r).toLowerCase().trim();
    if (ALIASES[k]) k = ALIASES[k];
    return RARITIES[k] ? k : 'common';
  }
  function rarityName(r) { return RARITIES[rarityKey(r)].ko; }
  /* 타일 클래스 — 'a1-itile r-<등급>' (+ 선택 시 'sel') */
  function tileClass(r, extra) { return 'a1-itile r-' + rarityKey(r) + (extra ? ' ' + extra : ''); }

  function fmtStat(k, v) {
    if (!v) return '';
    if (k === 'crit') return STAT_KO[k] + ' +' + Math.round(v * 100) + '%';
    return STAT_KO[k] + ' +' + v;
  }
  /* 능력치 한 줄 — '공격력 +24 · 치명타 +3%' */
  function statLine(stats) {
    if (!stats || typeof stats !== 'object') return '';
    var out = [];
    for (var i = 0; i < STAT_KEYS.length; i++) { var k = STAT_KEYS[i]; var s = fmtStat(k, stats[k]); if (s) out.push(s); }
    return out.join(' · ');
  }
  /* 대표 능력치 키 — 무기는 공격력, 그 밖은 방어력 우선(없으면 가진 첫 능력치) */
  function primaryStat(stats, slot) {
    if (!stats) return null;
    var want = (slot === 'weapon') ? ['atk', 'def'] : ['def', 'atk'];
    for (var i = 0; i < want.length; i++) if (stats[want[i]]) return want[i];
    for (var j = 0; j < STAT_KEYS.length; j++) if (stats[STAT_KEYS[j]]) return STAT_KEYS[j];
    return null;
  }

  window.Act1ItemTile = {
    VERSION: '1.0.0',
    RARITIES: RARITIES, ORDER: ORDER, STAT_KO: STAT_KO,
    rarityKey: rarityKey, rarityName: rarityName, tileClass: tileClass,
    statLine: statLine, primaryStat: primaryStat
  };
})();
