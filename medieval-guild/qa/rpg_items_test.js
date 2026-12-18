// 전설 아이템 모듈 테스트 — node medieval-guild/qa/rpg_items_test.js
import assert from 'node:assert/strict';
import {
  RARITIES, SLOTS, ITEM_TEMPLATES, SETS, GEMS, AFFIXES, STAT_CAPS,
  createRng, drawRng, rollRarity, rollAffixes, generateItem,
  itemStats, aggregateStats, countSetPieces, setBonuses,
  insertGem, extractGem, getTemplate, makeDropId, assignDropId,
  insertGemWithInventory, extractGemToInventory,
  hasDropId, isPreviewItem, requireDropId, validatePersistableItems,
  grantItem, equipItem, dismantleItem, makeGemTxId,
} from '../src/rpg/items_legendary.js';

let checks = 0;
const eq = (a, b, msg) => { assert.deepEqual(a, b, msg); checks++; };
const ok = (v, msg) => { assert.ok(v, msg); checks++; };

// 카탈로그 규모: 등급 5단계, 부위 7종, 템플릿 24종 이상, 부위마다 최소 1종
eq(RARITIES.length, 5, '등급 5단계');
eq(SLOTS.length, 7, '부위 7종');
ok(ITEM_TEMPLATES.length >= 24, `템플릿 24종+ (실제 ${ITEM_TEMPLATES.length})`);
for (const slot of SLOTS) ok(ITEM_TEMPLATES.some((t) => t.slot === slot.id), `부위 ${slot.id} 템플릿 존재`);
for (const r of RARITIES) ok(ITEM_TEMPLATES.some((t) => t.rarity === r.id), `등급 ${r.id} 템플릿 존재`);
for (const t of ITEM_TEMPLATES) ok(t.maxSockets >= 1 && t.maxSockets <= 2, `${t.id} 소켓 1~2`);
ok(GEMS.length >= 4 && AFFIXES.length >= 12, '보석/접사 풀 규모');
for (const s of SETS) {
  const pieces = ITEM_TEMPLATES.filter((t) => t.setId === s.id);
  ok(pieces.length >= 4, `세트 ${s.id} 4피스 이상`);
  eq(new Set(pieces.map((p) => p.slot)).size, pieces.length, `세트 ${s.id} 부위 중복 없음`);
}

// 닷 반례 1: 같은 시드 → 같은 옵션 재현 (엔진형 {next()} / 함수형 양쪽)
const a1 = generateItem(createRng(12345), { rarity: 'legendary' });
const a2 = generateItem(createRng(12345), { rarity: 'legendary' });
eq(a1, a2, '같은 시드 같은 아이템');
const fnRng = (() => { const r = createRng(12345); return () => r.next(); })();
eq(generateItem(fnRng, { rarity: 'legendary' }), a1, '함수형 RNG도 같은 결과');
eq(rollAffixes(createRng(7), 'epic'), rollAffixes(createRng(7), 'epic'), '같은 시드 같은 접사');
ok(generateItem(createRng(999), { rarity: 'legendary' }).contentKey !== a1.contentKey ||
   JSON.stringify(generateItem(createRng(999), { rarity: 'legendary' })) !== JSON.stringify(a1),
   '다른 시드는 다른 결과(가능성)');
eq(a1.uid, null, 'dropId 미지정 시 uid는 null (옵션 조합을 식별자로 쓰지 않음)');
eq(drawRng(null), 0, '잘못된 RNG는 0');
eq(drawRng(() => 2), 0.999999, 'RNG 값 클램프');

// 접사: 등급별 개수, 스탯 중복 없음, 값 범위 안(등급 배율 포함)
for (const r of RARITIES) {
  for (let seed = 1; seed <= 30; seed++) {
    const affixes = rollAffixes(createRng(seed * 31), r.id);
    eq(affixes.length, r.affixCount, `${r.id} 접사 ${r.affixCount}개`);
    eq(new Set(affixes.map((x) => x.stat)).size, affixes.length, '접사 스탯 중복 없음');
    for (const x of affixes) ok(x.value > 0, '접사 값 양수');
  }
}
// 등급 뽑기 분포 sanity: 전설이 일반보다 드물다
{
  const rng = createRng(42); const counts = {};
  for (let i = 0; i < 20000; i++) { const r = rollRarity(rng); counts[r] = (counts[r] || 0) + 1; }
  ok(counts.common > counts.legendary * 5, `등급 분포 ${JSON.stringify(counts)}`);
}

// 생성 아이템: 소켓 1~2, 필터 동작
for (let seed = 1; seed <= 100; seed++) {
  const item = generateItem(createRng(seed));
  ok(item.sockets.length >= 1 && item.sockets.length <= 2, '소켓 1~2개');
  ok(item.sockets.every((s) => s === null), '생성 직후 소켓 비어 있음');
}
eq(generateItem(createRng(1), { templateId: 'ashfall_greatsword' }).slot, 'weapon', '템플릿 지정');
eq(generateItem(createRng(1), { slot: 'ring' }).slot, 'ring', '부위 필터');

// 닷 반례 2: 같은 장비 중복 참조는 세트 수를 늘리지 않는다
const helm = generateItem(createRng(11), { templateId: 'ash_warden_helm', uid: 'h1' });
const plate = generateItem(createRng(12), { templateId: 'ash_warden_plate', uid: 'p1' });
const gaunt = generateItem(createRng(13), { templateId: 'ash_warden_gauntlets', uid: 'g1' });
const greaves = generateItem(createRng(14), { templateId: 'ash_warden_greaves', uid: 'b1' });
eq(countSetPieces([helm, helm, helm]), { ash_warden: 1 }, '중복 참조 세트 수 무증가');
eq(countSetPieces([helm, { ...helm }]), { ash_warden: 1 }, '같은 uid 복사본도 무증가');
eq(countSetPieces([helm, { ...helm, uid: 'h2' }]), { ash_warden: 1 }, '같은 부위 2개도 무증가');
eq(countSetPieces([helm, plate]), { ash_warden: 2 }, '2피스');
eq(setBonuses([helm, plate]).ash_warden.active, [2], '2세트 발동');
eq(setBonuses([helm, plate, gaunt, greaves]).ash_warden.active, [2, 4], '4세트 발동');
ok(aggregateStats([helm, plate]).def > itemStats(helm).def + itemStats(plate).def,
  '세트 보너스가 합산에 반영');
eq(aggregateStats([helm, helm]), aggregateStats([helm]), '중복 참조 합산 무증가');

// 닷 반례 3: 보석 장착/추출 반복해도 스탯 무증가, 원본 불변
{
  let item = generateItem(createRng(21), { templateId: 'crown_of_embers', uid: 'crown1' });
  if (item.sockets.length < 2) item = { ...item, sockets: [null, null] };
  const baseStats = itemStats(item);
  for (let i = 0; i < 50; i++) {
    const ins = insertGem(item, 'ruby', 0);
    ok(ins.ok, '장착 성공');
    eq(item.sockets[0], null, '원본 소켓 불변');
    const withGem = itemStats(ins.item);
    eq(withGem.atk, (baseStats.atk || 0) + 4, '루비 공격 +4 (누적 없음)');
    const ext = extractGem(ins.item, 0);
    ok(ext.ok && ext.gemId === 'ruby', '추출 성공·보석 반환');
    eq(itemStats(ext.item), baseStats, '추출 후 원래 스탯');
    item = ext.item;
  }
  // 가득 찬 소켓/빈 소켓/없는 보석은 원본 그대로
  const full = insertGem(insertGem(item, 'ruby', 0).item, 'diamond', 1).item;
  const blocked = insertGem(full, 'topaz');
  ok(!blocked.ok && blocked.item === full, '소켓 가득 차면 무변경');
  const empty = extractGem(item, 0);
  ok(!empty.ok && empty.item === item, '빈 소켓 추출 무변경');
  ok(!insertGem(item, 'no_such_gem').ok, '없는 보석 거부');
  ok(!insertGem(item, 'ruby', 9).ok, '범위 밖 소켓 거부');
  // 두 보석 동시 장착 합산
  eq(itemStats(full).def, (baseStats.def || 0) + 5, '다이아몬드 방어 +5');
}

// 닷 반례 4: 쿨감/흡혈 합산 상한
{
  const mk = (uid, slot) => ({
    uid, slot, setId: null, base: { cooldownReduction: 0.30, lifesteal: 0.20, crit: 0.60 },
    affixes: [{ stat: 'cooldownReduction', value: 0.20 }, { stat: 'lifesteal', value: 0.15 }],
    sockets: ['sapphire', 'emerald'],
  });
  const items = [mk('x1', 'weapon'), mk('x2', 'helm'), mk('x3', 'armor')];
  const total = aggregateStats(items);
  eq(total.cooldownReduction, STAT_CAPS.cooldownReduction, '쿨감 상한 40%');
  eq(total.lifesteal, STAT_CAPS.lifesteal, '흡혈 상한 25%');
  eq(total.crit, STAT_CAPS.crit, '치명타 상한 75%');
  ok(itemStats(items[0]).cooldownReduction <= STAT_CAPS.cooldownReduction, '단일 장비도 상한');
  // 세트 보너스까지 합쳐도 상한 유지
  const setItems = [helm, plate, gaunt, greaves].map((it) => ({
    ...it, base: { ...it.base, cooldownReduction: 0.35, lifesteal: 0.24 },
  }));
  const setTotal = aggregateStats(setItems);
  eq(setTotal.cooldownReduction, STAT_CAPS.cooldownReduction, '세트 포함 쿨감 상한');
  eq(setTotal.lifesteal, STAT_CAPS.lifesteal, '세트 포함 흡혈 상한');
}

// 닷 반례 5: 시드 34·40 일반 장비 — contentKey가 같아도 드롭 식별자는 분리된다
{
  const d34 = generateItem(createRng(34), { rarity: 'common' });
  const d40 = generateItem(createRng(40), { rarity: 'common' });
  eq(d34.contentKey, d40.contentKey, '닷 반례 재현: 옵션 조합 지문 동일');
  eq([d34.uid, d40.uid], [null, null], '기본 uid 충돌 없음 (둘 다 미부여)');
  const i34 = generateItem(createRng(34), { rarity: 'common', dropId: makeDropId('save1', 34) });
  const i40 = generateItem(createRng(40), { rarity: 'common', dropId: makeDropId('save1', 40) });
  ok(i34.uid !== i40.uid, '고유 드롭 ID는 서로 다름');
  eq(i34.uid, 'drop_save1_34', 'makeDropId 형식');
  eq(makeDropId('bad id!', 1), null, '잘못된 saveId 거부');
  eq(makeDropId('save1', -1), null, '음수 카운터 거부');
  eq(makeDropId('save1', 1.5), null, '비정수 카운터 거부');
  // uid 없는 서로 다른 드롭 2개는 합산에서 하나로 접히지 않는다
  eq(aggregateStats([d34, d40]).def, itemStats(d34).def * 2, 'uid null 드롭 2개 합산 유지');
  // assignDropId: 부여 후 다른 ID로 덮어쓰기 금지, 같은 ID 재부여는 멱등
  const assigned = assignDropId(d34, makeDropId('save1', 7));
  ok(assigned.ok && assigned.item.uid === 'drop_save1_7' && d34.uid === null, 'assignDropId 부여·원본 불변');
  ok(assignDropId(assigned.item, 'drop_save1_7').ok, '같은 ID 재부여 멱등');
  const overwrite = assignDropId(assigned.item, 'drop_save1_8');
  ok(!overwrite.ok && overwrite.item === assigned.item, '다른 ID 덮어쓰기 차단·무변경');
}

// 닷 반례 6: 보석 인벤토리 차감/반환 + 소켓 갱신 원자 처리, 총량 보존
{
  let item = generateItem(createRng(21), { templateId: 'crown_of_embers', dropId: 'drop_save1_99' });
  if (item.sockets.length < 2) item = { ...item, sockets: [null, null] };
  let inv = Object.freeze({ ruby: 1, diamond: 2 });
  const totalGems = (it, iv) => Object.values(iv).reduce((a, b) => a + b, 0)
    + it.sockets.filter(Boolean).length;
  eq(totalGems(item, inv), 3, '초기 보석 총량');
  const ins = insertGemWithInventory(item, inv, 'ruby', 0);
  ok(ins.ok && ins.gemInventory.ruby === 0 && ins.item.sockets[0] === 'ruby', '장착+차감 동시');
  eq(totalGems(ins.item, ins.gemInventory), 3, '장착 후 총량 보존');
  eq(inv.ruby, 1, '원본 인벤토리 불변');
  // 보석 부족: item/inventory 원본 참조 그대로 (부분 반영 없음)
  const lack = insertGemWithInventory(ins.item, ins.gemInventory, 'ruby', 1);
  ok(!lack.ok && lack.reason === 'not_enough_gems'
    && lack.item === ins.item && lack.gemInventory === ins.gemInventory, '보석 부족 무변경');
  // 소켓 점유: 차감도 일어나지 않는다
  const occupied = insertGemWithInventory(ins.item, ins.gemInventory, 'diamond', 0);
  ok(!occupied.ok && occupied.gemInventory === ins.gemInventory, '소켓 점유 시 차감 없음');
  const ext = extractGemToInventory(ins.item, ins.gemInventory, 0);
  ok(ext.ok && ext.gemId === 'ruby' && ext.gemInventory.ruby === 1
    && ext.item.sockets[0] === null, '추출+반환 동시');
  eq(totalGems(ext.item, ext.gemInventory), 3, '추출 후 총량 보존');
  // 이중 추출로 보석 복제 불가
  const ext2 = extractGemToInventory(ext.item, ext.gemInventory, 0);
  ok(!ext2.ok && ext2.gemInventory === ext.gemInventory && ext2.item === ext.item, '이중 추출 무변경');
  // 반복 장착/추출해도 총량 불변
  item = ext.item; inv = ext.gemInventory;
  for (let i = 0; i < 50; i++) {
    const a = insertGemWithInventory(item, inv, 'diamond', 1);
    ok(a.ok, '반복 장착 성공');
    const b = extractGemToInventory(a.item, a.gemInventory, 1);
    ok(b.ok, '반복 추출 성공');
    item = b.item; inv = b.gemInventory;
    eq(totalGems(item, inv), 3, '반복 후 총량 보존');
  }
}


// 닷 반례 7: uid:null은 미리보기·테스트 전용 — 지급/장착/분해/저장 거부
{
  const preview = generateItem(createRng(34), { rarity: 'common' });
  ok(isPreviewItem(preview) && !hasDropId(preview), 'uid:null은 미리보기');
  for (const action of ['grant', 'equip', 'dismantle', 'persist']) {
    const r = requireDropId(preview, action);
    ok(!r.ok && r.reason === 'missing_drop_id', `uid:null ${action} 거부`);
  }
  ok(!requireDropId(preview, 'sell').ok, '알 수 없는 action 거부');
  const inv0 = Object.freeze([]);
  const gBad = grantItem(inv0, preview);
  ok(!gBad.ok && gBad.items === inv0, 'uid:null 지급 무변경');
  const eq0 = Object.freeze({});
  const eBad = equipItem(eq0, preview);
  ok(!eBad.ok && eBad.equipment === eq0, 'uid:null 장착 무변경');
  ok(!validatePersistableItems([preview]).ok, 'uid:null 저장본 검증 실패');
  ok(!validatePersistableItems([{ ...preview, uid: '' }]).ok, '빈 uid 저장 거부');
  const real = assignDropId(preview, makeDropId('save1', 100)).item;
  ok(validatePersistableItems([real]).ok, '고유 ID 저장본 통과');
  ok(!validatePersistableItems([real, { ...real }]).ok, '중복 uid 저장본 거부');
  // 지급 멱등: 같은 uid 재지급 차단, 분해는 1회만 제거
  const g1 = grantItem(inv0, real);
  ok(g1.ok && g1.items.length === 1, '고유 ID 지급');
  const g2 = grantItem(g1.items, real);
  ok(!g2.ok && g2.reason === 'already_granted' && g2.items === g1.items, '같은 uid 재지급 차단');
  const eq1 = equipItem(eq0, real);
  ok(eq1.ok && eq1.equipment[real.slot].uid === real.uid, '고유 ID 장착');
  ok(equipItem(eq1.equipment, real).equipment === eq1.equipment, '같은 장착 요청 멱등');
  const dis = dismantleItem(g1.items, real.uid);
  ok(dis.ok && dis.items.length === 0 && dis.removed.uid === real.uid, '분해로 원래 장비 1개 제거');
  const dis2 = dismantleItem(dis.items, real.uid);
  ok(!dis2.ok && dis2.reason === 'not_found' && dis2.items === dis.items, '분해 재요청 무변경');
  ok(!dismantleItem(g1.items, null).ok, 'uid 없는 분해 거부');
  // 보석 인벤토리 거래도 uid:null 미리보기에는 불가
  const gemBad = insertGemWithInventory(preview, { ruby: 1 }, 'ruby', 0);
  ok(!gemBad.ok && gemBad.reason === 'missing_drop_id', 'uid:null 보석 장착 거래 거부');
}

// 닷 반례 8: 보석 반환 멱등성 — 같은 요청 재도착·저장 재로딩 후에도 1회만
{
  let item = generateItem(createRng(21), { templateId: 'crown_of_embers', dropId: 'drop_save1_200' });
  if (item.sockets.length < 2) item = { ...item, sockets: [null, null] };
  const total = (it, iv) => Object.values(iv).reduce((a, b) => a + b, 0)
    + it.sockets.filter(Boolean).length;
  const insTx = makeGemTxId(item.uid, 0, 1);
  eq(insTx, 'gemtx_drop_save1_200_0_1', 'makeGemTxId 형식');
  eq(makeGemTxId(null, 0, 1), null, 'uid 없으면 tx id 없음');
  const ins = insertGemWithInventory(item, { ruby: 1 }, 'ruby', 0,
    { requestId: insTx, processedGemTxIds: [] });
  ok(ins.ok && ins.processedGemTxIds.includes(insTx), '장착 tx 원장 기록');
  // 같은 장착 요청 재도착: 차감·소켓 모두 무변경
  const insAgain = insertGemWithInventory(ins.item, ins.gemInventory, 'ruby', 0,
    { requestId: insTx, processedGemTxIds: ins.processedGemTxIds });
  ok(!insAgain.ok && insAgain.reason === 'already_processed'
    && insAgain.item === ins.item && insAgain.gemInventory === ins.gemInventory,
    '장착 요청 재도착 무변경');
  const extTx = makeGemTxId(item.uid, 0, 2);
  const ext = extractGemToInventory(ins.item, ins.gemInventory, 0,
    { requestId: extTx, processedGemTxIds: ins.processedGemTxIds });
  ok(ext.ok && ext.gemInventory.ruby === 1 && total(ext.item, ext.gemInventory) === 1,
    '반환 1회 반영');
  // 저장 -> 재로딩(JSON 왕복) 후 같은 반환 요청 재도착
  const save = JSON.parse(JSON.stringify({
    item: ext.item, gemInventory: ext.gemInventory,
    processedGemTxIds: ext.processedGemTxIds,
  }));
  const replay = extractGemToInventory(save.item, save.gemInventory, 0,
    { requestId: extTx, processedGemTxIds: save.processedGemTxIds });
  ok(!replay.ok && replay.reason === 'already_processed'
    && replay.gemInventory.ruby === 1 && total(replay.item, replay.gemInventory) === 1,
    '재로딩 후 반환 재요청 무변경');
  // 옛 아이템 상태(보석 장착본)를 다시 써도 원장이 있으면 반환 복제 불가
  const staleReplay = extractGemToInventory(ins.item, save.gemInventory, 0,
    { requestId: extTx, processedGemTxIds: save.processedGemTxIds });
  ok(!staleReplay.ok && staleReplay.reason === 'already_processed'
    && staleReplay.gemInventory === save.gemInventory, '옛 상태 재생도 원장으로 차단');
  // 잘못된 requestId는 무변경 거부, 새 tx로는 정상 재장착 가능
  const badTx = extractGemToInventory(save.item, save.gemInventory, 0,
    { requestId: '', processedGemTxIds: save.processedGemTxIds });
  ok(!badTx.ok && badTx.reason === 'invalid_request_id', '빈 requestId 거부');
  const reIns = insertGemWithInventory(save.item, save.gemInventory, 'ruby', 0,
    { requestId: makeGemTxId(item.uid, 0, 3), processedGemTxIds: save.processedGemTxIds });
  ok(reIns.ok && total(reIns.item, reIns.gemInventory) === 1, '새 tx 재장착 정상·총량 보존');
}

// 템플릿 조회 실패는 null
eq(getTemplate('nope'), null, '없는 템플릿 null');

console.log(`rpg_items_test: ${checks} checks passed`);
