// 블록29 guild_vault_legacy 반례 테스트 — node qa/rpg_guild_vault_legacy_test.js
import { readFileSync } from 'node:fs';
import {
  LEGACY_RULES, drawRng, isLegendary,
  createLegacyVault, validateLegacyVault, applyLegacyVault,
} from '../src/rpg/guild_vault_legacy.js';

let pass = 0, fail = 0;
const check = (n, c) => { if (c) pass++; else { fail++; console.log('FAIL', n); } };
const clone = (v) => JSON.parse(JSON.stringify(v));
const leg = (uid, extra = {}) => ({ uid, rarity: 'legendary', templateId: 'ashfall_greatsword', level: 30, affixes: [{ id: 'atk', value: 12 }], ...extra });

const save0 = {
  runId: 'run_7',
  silver: 123456,
  items: [
    leg('uid_a'),
    { uid: 'uid_rare', rarity: 'rare', templateId: 'iron_sword' },
    leg('uid_b'),
    { uid: null, rarity: 'legendary', templateId: 'crown_of_embers' },
    leg('uid_a', { level: 99 }), // 원본 uid 충돌
  ],
  codex: ['wolf', 'wolf', 'slime', '', { id: 'golem' }, null],
};

// ---------------------------------------------------------- 금고 생성
const c0 = createLegacyVault(save0, { now: 1000 });
check('금고 생성 ok·sealed·vaultId 파생', c0.ok && c0.vault.status === 'sealed'
  && c0.vault.vaultId === 'legacy_run_7' && c0.vault.sourceRunId === 'run_7');
check('전설만 이관·uid 보존·legacy 표시', c0.vault.items.map((i) => i.uid).join() === 'uid_a,uid_b'
  && c0.vault.items.every((i) => i.legacy === true && i.rarity === 'legendary'));
check('비전설 제외 목록', c0.skippedNonLegendary.join() === 'uid_rare');
check('uid 누락 전설 거부 기록', c0.rejected.some((r) => r.reason === 'missing_uid' && r.uid === null));
check('원본 uid 충돌은 첫 개체만·나머지 거부', c0.vault.items[0].level === 30
  && c0.rejected.some((r) => r.reason === 'duplicate_uid' && r.uid === 'uid_a'));
check('은화 일부 이관 floor(10%)', c0.vault.silverCarried === 12345);
check('도감 중복 제거·정렬·불량 항목 계수', c0.vault.codex.join() === 'golem,slime,wolf'
  && c0.droppedCodexEntries === 2);
check('입력 무변형·복제본 분리', save0.items.length === 5 && save0.silver === 123456
  && c0.vault.items[0] !== save0.items[0]
  && (c0.vault.items[0].affixes[0].value = 999, save0.items[0].affixes[0].value === 12));
c0.vault.items[0].affixes[0].value = 12;

// 은화 상한·비율 경계
check('은화 이관 상한', createLegacyVault({ silver: 10_000_000, items: [], codex: [] }).vault.silverCarried === LEGACY_RULES.silverCap);
check('은화 0 이관 0', createLegacyVault({ silver: 0, items: [] }).vault.silverCarried === 0);
check('은화 비율 0/1 경계', createLegacyVault({ silver: 777, items: [] }, { silverRate: 0 }).vault.silverCarried === 0
  && createLegacyVault({ silver: 777, items: [] }, { silverRate: 1 }).vault.silverCarried === 777);

// 닷 보완(#108): 잔액은 유한 비음수 소수 보존, 승계액만 floor 정수 규칙
check('소수 잔액 287.20896 금고 생성 성공·원본 보존', (() => {
  const src = { runId: 'run_frac', silver: 287.20896, items: [leg('uid_frac')], codex: [] };
  const r = createLegacyVault(src);
  return r.ok && src.silver === 287.20896 && r.vault.items[0].uid === 'uid_frac';
})());
check('승계액 반올림 규칙 floor 고정', LEGACY_RULES.silverCarryRounding === 'floor'
  && createLegacyVault({ silver: 287.20896, items: [] }).vault.silverCarried === 28
  && createLegacyVault({ silver: 287.20896, items: [] }, { silverRate: 1 }).vault.silverCarried === 287
  && createLegacyVault({ silver: 9.99, items: [] }).vault.silverCarried === 0);
check('소수 대상 잔액 보존 적용', (() => {
  const v = createLegacyVault({ silver: 287.20896, items: [], codex: [] }).vault;
  const dst = { silver: 10.5, items: [], codex: [] };
  const r = applyLegacyVault(dst, v);
  return r.ok && r.save.silver === 38.5 && dst.silver === 10.5;
})());
// 반례: 음수·NaN·Infinity 은화는 금고 생성 원자 거부 무변경
check('음수 은화 거부 무변경', (() => { const src = { silver: -1, items: [leg('x')] }; const r = createLegacyVault(src); return !r.ok && r.reason === 'invalid_silver' && r.vault === null && src.silver === -1 && src.items.length === 1; })());
check('NaN/Infinity/비숫자 은화 거부 무변경', [NaN, Infinity, -Infinity, '100', undefined, null]
  .every((silver) => { const src = { silver, items: [] }; const r = createLegacyVault(src); return r.reason === 'invalid_silver' && r.vault === null && Object.is(src.silver, silver); }));
check('잘못된 은화 비율/상한 거부', createLegacyVault({ silver: 10, items: [] }, { silverRate: 1.5 }).reason === 'invalid_silver_rate'
  && createLegacyVault({ silver: 10, items: [] }, { silverRate: -0.1 }).reason === 'invalid_silver_rate'
  && createLegacyVault({ silver: 10, items: [] }, { silverCap: -5 }).reason === 'invalid_silver_cap');
check('save 없음 거부', createLegacyVault(null).reason === 'no_save');

// ---------------------------------------------------------- 슬롯 상한
const many = { silver: 0, items: Array.from({ length: 20 }, (_, i) => leg(`uid_${i}`)), codex: [] };
const cMany = createLegacyVault(many);
check('슬롯 하드 상한 12·overflow uid 기록', cMany.vault.items.length === LEGACY_RULES.slotCap
  && cMany.overflow.length === 8 && cMany.overflow[0] === 'uid_12');
check('opts slotCap 축소 가능', createLegacyVault(many, { slotCap: 3 }).vault.items.length === 3);
check('opts slotCap 하드 상한 초과 불가', createLegacyVault(many, { slotCap: 999 }).vault.items.length === LEGACY_RULES.slotCap);
check('slotCap 0이면 장비 없음·전부 overflow', (() => { const r = createLegacyVault(many, { slotCap: 0 }); return r.vault.items.length === 0 && r.overflow.length === 20; })());

// 명시 선택
const cSel = createLegacyVault(save0, { selectedUids: ['uid_b', 'uid_rare', 'ghost', 'uid_b'] });
check('명시 선택만 이관', cSel.vault.items.map((i) => i.uid).join() === 'uid_b');
check('선택 반례 기록(비전설/없음/중복선택)', cSel.rejected.filter((r) => r.reason === 'not_legendary_or_missing').length === 2
  && cSel.rejected.some((r) => r.reason === 'invalid_selection'));

// rng 양쪽 형식: 같은 수열이면 같은 선정
const seq = [0.9, 0.1, 0.5, 0.3, 0.7, 0.2, 0.8, 0.4, 0.6, 0.05, 0.95, 0.15];
const fnRng = () => { let i = 0; return () => seq[i++ % seq.length]; };
const objRng = () => { let i = 0; return { next: () => seq[i++ % seq.length] }; };
const pickFn = createLegacyVault(many, { pick: 'rng', rng: fnRng() });
const pickObj = createLegacyVault(many, { pick: 'rng', rng: objRng() });
check('rng 함수형/엔진형 동일 선정', pickFn.vault.items.map((i) => i.uid).join()
  === pickObj.vault.items.map((i) => i.uid).join()
  && pickFn.vault.items.length === LEGACY_RULES.slotCap
  && new Set(pickFn.vault.items.map((i) => i.uid)).size === LEGACY_RULES.slotCap);
check('rng 없음/불량값 결정적', createLegacyVault(many, { pick: 'rng' }).vault.items[0].uid === 'uid_0'
  && drawRng(() => 1) < 1 && drawRng({ next: () => NaN }) === 0 && drawRng(null) === 0);

// 도감 형식 3종
check('도감 맵 형식', createLegacyVault({ silver: 0, items: [], codex: { wolf: true, slime: { seen: 2 }, ghost: false } }).vault.codex.join() === 'slime,wolf');
check('도감 entries 형식', createLegacyVault({ silver: 0, items: [], codex: { entries: [{ id: 'bat' }, 'ant'] } }).vault.codex.join() === 'ant,bat');

// ---------------------------------------------------------- 적용 (뉴게임+)
const newSave = { silver: 500, items: [{ uid: 'uid_starter', rarity: 'common' }], codex: ['slime', 'rat'] };
const a1 = applyLegacyVault(newSave, c0.vault);
check('적용 ok·은화 가산', a1.ok && a1.save.silver === 500 + 12345);
check('적용 장비 uid 보존 합류', a1.save.items.map((i) => i.uid).join() === 'uid_starter,uid_a,uid_b');
check('도감 합집합·추가 수', a1.save.codex.join() === 'golem,rat,slime,wolf' && a1.applied.codexAdded === 2);
check('적용 기록·세대 증가·vault applied', a1.save.appliedLegacyVaultIds.join() === 'legacy_run_7'
  && a1.save.legacyGeneration === 1 && a1.vault.status === 'applied');
check('적용 입력 무변형', newSave.silver === 500 && newSave.items.length === 1 && c0.vault.status === 'sealed');

// 중복 이관 차단: 반환 vault 재사용 / 옛 sealed vault + 최신 save / 재로딩 복제본
check('반환 vault 재적용 차단 무변경', (() => { const r = applyLegacyVault(a1.save, a1.vault); return !r.ok && r.reason === 'already_applied' && r.save === a1.save; })());
check('옛 sealed vault 재적용 차단(적용 기록)', (() => { const r = applyLegacyVault(a1.save, c0.vault); return !r.ok && r.reason === 'already_applied' && r.save.silver === a1.save.silver; })());
check('재로딩 후 중복 이관 차단', applyLegacyVault(clone(a1.save), clone(c0.vault)).reason === 'already_applied');

// 반례: 대상 uid 충돌은 원자 거부(은화·도감도 안 들어감)
const clashSave = { silver: 100, items: [leg('uid_a')], codex: [] };
check('대상 uid 충돌 원자 거부', (() => { const r = applyLegacyVault(clashSave, c0.vault); return !r.ok && r.reason === 'uid_collision' && r.save === clashSave && r.save.silver === 100; })());

// 반례: 변조 vault
const tamper = (patch) => ({ ...clone(c0.vault), vaultId: 'legacy_tamper', ...patch });
check('변조: 음수 은화 거부', applyLegacyVault(newSave, tamper({ silverCarried: -100 })).reason === 'invalid_silver');
check('변조: uid 누락 거부', applyLegacyVault(newSave, tamper({ items: [{ rarity: 'legendary' }] })).reason === 'missing_uid');
check('변조: 비전설 혼입 거부', applyLegacyVault(newSave, tamper({ items: [{ uid: 'z', rarity: 'rare' }] })).reason === 'non_legendary_item');
check('변조: 슬롯 상한 초과 거부', applyLegacyVault(newSave, tamper({
  items: Array.from({ length: LEGACY_RULES.slotCap + 1 }, (_, i) => leg(`t_${i}`)),
})).reason === 'exceeds_slot_cap');
check('변조: 금고 내 uid 중복 거부', applyLegacyVault(newSave, tamper({ items: [leg('d'), leg('d')] })).reason === 'duplicate_uid');
check('대상 음수 은화 거부 무변경', (() => { const s = { silver: -50, items: [], codex: [] }; const r = applyLegacyVault(s, c0.vault); return !r.ok && r.reason === 'invalid_silver' && r.save === s; })());
check('대상 NaN/Infinity 은화 거부 무변경', [NaN, Infinity].every((silver) => {
  const s = { silver, items: [], codex: [] }; const r = applyLegacyVault(s, c0.vault);
  return !r.ok && r.reason === 'invalid_silver' && r.save === s;
}));
check('변조: 소수 승계액 거부(floor 규칙)', applyLegacyVault(newSave, tamper({ silverCarried: 28.720896 })).reason === 'invalid_silver');

// validateLegacyVault
check('정상 vault 검증 통과', validateLegacyVault(c0.vault).ok);
check('빈 vault 검증 오류 수집', validateLegacyVault(null).errors.length === 1
  && validateLegacyVault({}).errors.includes('missing_vault_id'));
check('isLegendary 판정', isLegendary(leg('a')) && !isLegendary({ rarity: 'epic' }) && !isLegendary(null));

// 순수성: DOM·Math.random 호출 없음
const src = readFileSync(new URL('../src/rpg/guild_vault_legacy.js', import.meta.url), 'utf8');
check('DOM/Math.random 호출 없음', !/Math\.random\s*\(/.test(src)
  && !/\b(document|window|localStorage)\b/.test(src));

console.log(`guild_vault_legacy: ${pass} pass, ${fail} fail`);
if (fail) process.exit(1);
