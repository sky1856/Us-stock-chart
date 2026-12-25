// 《잿빛 길드: 심연의 상인》 — 길드 금고·뉴게임+ 이관 순수 모듈 (MUSE, 블록29)
// 뉴게임+ 시작 시 이전 회차에서 전설 장비(슬롯 상한 내)·은화 일부·도감을
// 금고(vault)에 봉인해 새 회차로 이관한다.
// 규칙: DOM 접근 없음, Math.random 금지, 상태 저장 없음(입력 -> 새 상태 반환).
// 난수는 인자 rng만 사용하며 두 형식을 모두 받는다:
//   - 함수형: rng() -> [0,1)
//   - 엔진형: rng.next() -> [0,1)   (src/rng.js createRng)
// rng는 슬롯 초과 시 opts.pick==='rng' 인 경우에만 쓰인다(기본은 입력 순서).
// rng가 없거나 잘못된 값을 주면 0으로 취급해 결정적으로 동작한다.
// 본체 조립(state 연결·연출)은 통합 담당이 맡는다. 수치는 테스트 가설이다.
//
// 이관 규약:
//   - 전설(rarity==='legendary') 장비만 이관한다. 그 외 등급은 제외 목록에 남긴다.
//   - uid는 그대로 보존한다(재발급 금지). uid 누락 전설은 이관하지 않고
//     rejected에 남기며, 원본 내 uid 중복(충돌)은 첫 개체만 남기고 나머지를 거부한다.
//   - 슬롯 상한은 하드 상한 LEGACY_RULES.slotCap을 넘을 수 없다(opts로 줄이는 것만 가능).
//     상한을 넘는 전설은 overflow에 uid를 남긴다(조용한 소실 금지).
//   - 은화 잔액(원본·대상)은 유한 비음수 소수를 그대로 보존한다(소수 내림 금지,
//     #82·#96 원장 기준). 음수·NaN·Infinity·비숫자 잔액은 원자 거부한다.
//   - 승계액만 별도 규칙: silverCarried = min(floor(보유 * carryRate), silverCap)
//     (LEGACY_RULES.silverCarryRounding='floor', 정수 은화만 승계). 잔액 자체를
//     절삭하는 것이 아니라 승계 비율 적용 결과의 반올림 규칙이다.
//   - 도감은 id 집합으로 정규화해 중복 없이 이관하고, 적용 시 기존 도감과 합집합한다.
//   - 중복 이관 차단: 적용된 vaultId는 새 세이브 appliedLegacyVaultIds에 기록되고,
//     같은 vault를 다시 적용하면 already_applied로 거부한다. 반환된 vault도
//     status:'applied'가 되어 재사용이 막힌다. 대상 세이브에 같은 uid 장비가
//     이미 있으면 uid_collision으로 원자 거부한다(은화·도감도 함께 안 들어감).
//   - 거부(ok:false) 시에는 입력 save 참조를 그대로 돌려준다(무변경).
//   - 옛 save를 재생(replay)하는 것은 순수 함수로 막을 수 없으므로, 저장된 최신
//     save를 다시 넣는 재시도(재접속·재로딩 포함)만 멱등을 보장한다.
//
// 입력 형식:
//   save  = { runId?, silver, items: [item...], codex }
//   item  = { uid, rarity, ... }            (items_legendary 형식)
//   codex = ['id', ...] | { [id]: true|{...} } | { entries: [...] }

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const isInt = (v) => typeof v === 'number' && Number.isInteger(v);
// 잔액 검증: 유한 비음수 소수 허용(보존), 음수·NaN·Infinity·비숫자 거부.
const isValidSilver = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const isId = (v) => typeof v === 'string' && v.length > 0;
const clone = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));

export const LEGACY_RULES = Object.freeze({
  slotCap: 12, // 전설 장비 이관 슬롯 하드 상한
  silverCarryRate: 0.1, // 은화 이관 비율
  silverCap: 50000, // 은화 이관 상한(정수)
  silverCarryRounding: 'floor', // 승계액 반올림: floor(보유*비율) 정수만 승계(잔액 소수는 보존)
});

// rng 양쪽 호환 추첨. 반환값은 [0, 1) 로 고정한다(1이 와도 마지막 칸을 넘지 않음).
export function drawRng(rng) {
  const v = typeof rng === 'function' ? rng()
    : rng && typeof rng.next === 'function' ? rng.next() : NaN;
  return Number.isFinite(v) ? clamp(v, 0, 0.999999) : 0;
}

export const isLegendary = (item) => !!item && item.rarity === 'legendary';

// 도감을 정렬된 id 배열로 정규화한다. 잘못된 항목은 버리고 개수를 센다.
function normalizeCodex(codex) {
  const ids = new Set();
  let dropped = 0;
  const add = (v) => {
    const id = isId(v) ? v : v && isId(v.id) ? v.id : null;
    if (id) ids.add(id); else dropped++;
  };
  if (Array.isArray(codex)) codex.forEach(add);
  else if (codex && Array.isArray(codex.entries)) codex.entries.forEach(add);
  else if (codex && typeof codex === 'object') {
    for (const [id, v] of Object.entries(codex)) {
      if (v === false || v === null || v === undefined) { dropped++; continue; }
      if (isId(id)) ids.add(id); else dropped++;
    }
  } else if (codex !== undefined && codex !== null) dropped++;
  return { ids: [...ids].sort(), dropped };
}

const effectiveSlotCap = (opts) => (isInt(opts.slotCap)
  ? clamp(opts.slotCap, 0, LEGACY_RULES.slotCap)
  : LEGACY_RULES.slotCap);

// 금고 생성. save를 변형하지 않는다.
// opts: { vaultId, slotCap, silverRate, silverCap, selectedUids, pick:'first'|'rng', rng, now }
// selectedUids를 주면 그 uid의 전설만(주어진 순서대로) 후보가 된다.
export function createLegacyVault(save, opts = {}) {
  const fail = (reason) => ({
    ok: false, reason, vault: null, rejected: [], overflow: [], skippedNonLegendary: [],
  });
  if (!save || typeof save !== 'object') return fail('no_save');
  if (!isValidSilver(save.silver)) return fail('invalid_silver');
  const rate = opts.silverRate === undefined ? LEGACY_RULES.silverCarryRate : opts.silverRate;
  if (typeof rate !== 'number' || !Number.isFinite(rate) || rate < 0 || rate > 1) {
    return fail('invalid_silver_rate');
  }
  const silverCap = opts.silverCap === undefined ? LEGACY_RULES.silverCap : opts.silverCap;
  if (!isInt(silverCap) || silverCap < 0) return fail('invalid_silver_cap');
  const slotCap = effectiveSlotCap(opts);

  const items = Array.isArray(save.items) ? save.items : [];
  const rejected = [];
  const skippedNonLegendary = [];
  const seenUids = new Set();
  const candidates = [];
  for (const item of items) {
    if (!isLegendary(item)) {
      skippedNonLegendary.push(item && isId(item.uid) ? item.uid : null);
      continue;
    }
    if (!isId(item.uid)) { rejected.push({ uid: null, reason: 'missing_uid' }); continue; }
    if (seenUids.has(item.uid)) { rejected.push({ uid: item.uid, reason: 'duplicate_uid' }); continue; }
    seenUids.add(item.uid);
    candidates.push(item);
  }

  // 후보 선정: 명시 선택 > rng 추첨(슬롯 초과 시) > 입력 순서.
  let pool = candidates;
  if (Array.isArray(opts.selectedUids)) {
    const byUid = new Map(candidates.map((it) => [it.uid, it]));
    pool = [];
    const picked = new Set();
    for (const uid of opts.selectedUids) {
      if (!isId(uid) || picked.has(uid)) {
        rejected.push({ uid: isId(uid) ? uid : null, reason: 'invalid_selection' });
        continue;
      }
      picked.add(uid);
      const item = byUid.get(uid);
      if (!item) { rejected.push({ uid, reason: 'not_legendary_or_missing' }); continue; }
      pool.push(item);
    }
  } else if (opts.pick === 'rng' && candidates.length > slotCap) {
    pool = [...candidates];
    // 부분 Fisher-Yates: 앞 slotCap개만 추첨으로 정한다.
    for (let i = 0; i < slotCap; i++) {
      const j = i + Math.floor(drawRng(opts.rng) * (pool.length - i));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
  }

  const kept = pool.slice(0, slotCap);
  const overflow = pool.slice(slotCap).map((it) => it.uid);
  const codex = normalizeCodex(save.codex);

  const vault = {
    vaultId: isId(opts.vaultId) ? opts.vaultId
      : isId(save.runId) ? `legacy_${save.runId}` : 'legacy_vault_1',
    sourceRunId: isId(save.runId) ? save.runId : null,
    status: 'sealed',
    slotCap,
    // uid 보존: 원본 필드를 그대로 복제하고 이관 표시만 덧붙인다.
    items: kept.map((it) => ({ ...clone(it), legacy: true })),
    silverCarried: Math.min(Math.floor(save.silver * rate), silverCap),
    codex: codex.ids,
    sealedAt: Number.isFinite(opts.now) ? opts.now : null,
  };
  return {
    ok: true, vault, rejected, overflow, skippedNonLegendary,
    droppedCodexEntries: codex.dropped,
  };
}

// 금고 자체 검증(저장본·변조 반례용). 오류를 모두 모아 돌려준다.
export function validateLegacyVault(vault) {
  const errors = [];
  if (!vault || typeof vault !== 'object') return { ok: false, errors: ['no_vault'] };
  if (!isId(vault.vaultId)) errors.push('missing_vault_id');
  if (!Array.isArray(vault.items)) errors.push('invalid_items');
  else {
    if (vault.items.length > LEGACY_RULES.slotCap) errors.push('exceeds_slot_cap');
    const seen = new Set();
    for (const item of vault.items) {
      if (!isLegendary(item)) errors.push('non_legendary_item');
      if (!item || !isId(item.uid)) errors.push('missing_uid');
      else if (seen.has(item.uid)) errors.push('duplicate_uid');
      else seen.add(item.uid);
    }
  }
  // 승계액은 floor 규칙상 정수여야 한다(소수 승계액·음수·NaN은 변조로 거부).
  if (!isInt(vault.silverCarried) || vault.silverCarried < 0) errors.push('invalid_silver');
  if (vault.codex !== undefined && !Array.isArray(vault.codex)) errors.push('invalid_codex');
  return { ok: errors.length === 0, errors };
}

// 금고를 새 회차 세이브에 적용한다. 원자적: 하나라도 어긋나면 전부 거부.
// save: { silver, items, codex, appliedLegacyVaultIds?, legacyGeneration? }
export function applyLegacyVault(save, vault) {
  const fail = (reason) => ({ ok: false, reason, save, vault, applied: null });
  if (!save || typeof save !== 'object') return fail('no_save');
  if (!isValidSilver(save.silver)) return fail('invalid_silver');
  const check = validateLegacyVault(vault);
  if (!check.ok) return fail(check.errors[0]);
  if (vault.status === 'applied') return fail('already_applied');

  const appliedIds = Array.isArray(save.appliedLegacyVaultIds)
    ? save.appliedLegacyVaultIds.filter(isId) : [];
  if (appliedIds.includes(vault.vaultId)) return fail('already_applied');

  const existingItems = Array.isArray(save.items) ? save.items : [];
  const existingUids = new Set(
    existingItems.map((it) => it && it.uid).filter(isId),
  );
  const collision = vault.items.find((it) => existingUids.has(it.uid));
  if (collision) return fail('uid_collision');

  const codex = normalizeCodex(save.codex);
  const mergedCodex = [...new Set([...codex.ids, ...normalizeCodex(vault.codex).ids])].sort();
  const nextSave = {
    ...save,
    silver: save.silver + vault.silverCarried,
    items: [...existingItems, ...vault.items.map((it) => clone(it))],
    codex: mergedCodex,
    appliedLegacyVaultIds: [...appliedIds, vault.vaultId],
    legacyGeneration: (isInt(save.legacyGeneration) && save.legacyGeneration >= 0
      ? save.legacyGeneration : 0) + 1,
  };
  return {
    ok: true,
    save: nextSave,
    vault: { ...vault, status: 'applied' },
    applied: {
      vaultId: vault.vaultId,
      itemUids: vault.items.map((it) => it.uid),
      silverCarried: vault.silverCarried,
      codexAdded: mergedCodex.length - codex.ids.length,
    },
  };
}
