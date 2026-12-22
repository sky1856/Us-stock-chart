// socket_aura_composer.js — 다크초코엔진 업그레이드 참고 모듈 II3 (로컬 제작본)
//
// 목적:
//   5개 장비 소켓의 오라 기여를 출처 태그 기준으로 합성하고, 중복 출처 차단,
//   명시적 상한(cap) 단계, 등급별 실루엣 티어, 양손무기 시 방패 오라 억제를
//   결정론적으로 산출한다. 순수 ES module이며 브라우저 API와 난수를 쓰지 않는다.
//
// 통합 가이드:
//   1) 본편은 장비 데이터를 아래 입력 형태로 변환해 composeSocketAura()를 호출한다.
//      렌더러는 반환값의 sockets[소켓].intensityPostCap(문자열 십진수)과
//      silhouetteTier만 읽으면 된다. 빈 소켓과 억제된 방패 소켓은 null이다.
//   2) 강도(intensity)는 반드시 십진 문자열로 넘긴다(예: "0.1"). 숫자형 소수는
//      이진 부동소수점 오차를 이미 품고 있어 거부한다. 내부에서는 10^6 스케일
//      정수로 정확히 합산하므로 "0.1" + "0.2" === "0.3"이 보장된다.
//      소수점 아래 최대 6자리까지 허용한다.
//   3) 같은 소켓 + 같은 출처(sourceTag) 중복은 "최댓값 1개만 유지" 정책이다.
//      버려진 값은 duplicateReport에 기록된다. 출처가 다르면 정상 가산된다.
//   4) 상한은 합산과 분리된 명시적 단계(applyExplicitCaps)에서만 적용된다.
//      capReport가 소켓별·전체 상한 적용 여부와 깎인 양을 보고한다.
//      전체 상한은 총량 천장(ceiling)으로만 적용되고 소켓별로 재배분되지 않는다.
//      렌더러는 전체 밝기 상한으로 totals.postCapIntensity를, 소켓별 표현에는
//      각 소켓의 intensityPostCap을 쓴다. 재배분이 필요해지면 별도 정책 결정이 필요하다.
//   5) 양손무기(twoHandedWeapon: true)면 L_ShieldSocket 오라는 억제되어
//      sockets에서는 null이 되고 suppressed 배열에 사유와 함께 기록된다.
//   6) L_ShieldSocket은 본편 통합 전이므로 integrationStatus: "engine_preview"로
//      구분을 유지한다. 나머지 소켓은 "mainline"이다. 본편 통합이 확정되면
//      이 구분을 제거하는 변경을 별도로 검토해야 한다.
//   7) 입력은 변경하지 않으며, 반환값은 깊은 복사본을 깊게 동결한 것이다.
//      알 수 없는 소켓/등급/출처, 오염된 키(__proto__ 등), 접근자(getter),
//      순환 참조, 스키마 외 키는 모두 fail-closed로 거부한다.
//
// 수치 주의:
//   아래 상한·티어 매핑·기여 상한은 전부 테스트 가설이다. 본편 밸런스 확정값이
//   아니며, 본편 수치 확정 시 HYPOTHESIS와 입력 caps로 교체·조정해야 한다.
//
// 미검증 명시:
//   실제 렌더(실루엣 발광 표현, 실기기 화면)는 검증되지 않았다. 이 모듈은
//   수치 합성 규칙만 다루며, 반환값의 renderVerified는 항상 false이다.

export const SOCKETS = Object.freeze([
  "HelmetSocket",
  "L_PauldronSocket",
  "R_PauldronSocket",
  "R_SwordSocket",
  "L_ShieldSocket",
]);

export const SOURCE_TAGS = Object.freeze([
  "rarity",
  "set",
  "affix",
  "gem",
  "rune",
  "orb",
  "enchant",
]);

export const RARITIES = Object.freeze([
  "common",
  "uncommon",
  "rare",
  "epic",
  "legendary",
  "mythic",
]);

export const SILHOUETTE_TIERS = Object.freeze([
  "none",
  "subtle",
  "glowing",
  "intense",
]);

export const INTENSITY_DECIMAL_PLACES = 6;
export const INTENSITY_SCALE = 1000000;

// 테스트 가설 수치 — 본편 밸런스 확정값 아님.
export const HYPOTHESIS = Object.freeze({
  note: "테스트 가설이며 본편 밸런스 확정값이 아님",
  perSocketCap: "2",
  totalCap: "6",
  maxContributionIntensity: "10",
  maxCapValue: "100",
  duplicatePolicy: "max-only",
  tierByRarity: Object.freeze({
    common: "none",
    uncommon: "subtle",
    rare: "subtle",
    epic: "glowing",
    legendary: "intense",
    mythic: "intense",
  }),
});

const TIER_LABEL_KO = Object.freeze({
  none: "없음",
  subtle: "미세",
  glowing: "발광",
  intense: "강렬",
});

// 본편 표기(common~mythic) + 별칭. 키는 소문자·트림 정규화 후 조회한다.
const RARITY_ALIASES = new Map([
  ["common", "common"],
  ["normal", "common"],
  ["일반", "common"],
  ["uncommon", "uncommon"],
  ["magic", "uncommon"],
  ["고급", "uncommon"],
  ["rare", "rare"],
  ["희귀", "rare"],
  ["epic", "epic"],
  ["heroic", "epic"],
  ["영웅", "epic"],
  ["legendary", "legendary"],
  ["전설", "legendary"],
  ["mythic", "mythic"],
  ["mythical", "mythic"],
  ["신화", "mythic"],
]);

const SOCKET_SET = new Set(SOCKETS);
const SOURCE_SET = new Set(SOURCE_TAGS);
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const SCALE = 1000000n;
const MAX_CONTRIBUTION_MICRO = 10n * SCALE;
const MAX_CAP_MICRO = 100n * SCALE;
const MAX_CONTRIBUTIONS_PER_SOCKET = 64;

function fail(code, message) {
  const error = new TypeError(message);
  error.code = code;
  throw error;
}

function isPlainObject(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function deepFreeze(value) {
  if (value !== null && typeof value === "object" && !Object.isFrozen(value)) {
    for (const key of Object.keys(value)) {
      deepFreeze(value[key]);
    }
    Object.freeze(value);
  }
  return value;
}

// 오염 입력 fail-closed 스캔: 금지 키, 심볼 키, 접근자, 비열거 속성,
// 순환 참조, undefined/함수/심볼/bigint 값을 어디에 있든 거부한다.
function scanValue(value, label, stack) {
  const type = typeof value;
  if (value === null || type === "string" || type === "boolean") {
    return;
  }
  if (type === "number") {
    if (!Number.isFinite(value)) {
      fail("POLLUTED_INPUT", `${label}: 유한하지 않은 숫자 거부`);
    }
    return;
  }
  if (type !== "object") {
    fail("POLLUTED_INPUT", `${label}: 허용되지 않는 값 타입(${type}) 거부`);
  }
  if (stack.has(value)) {
    fail("POLLUTED_INPUT", `${label}: 순환 참조 거부`);
  }
  stack.add(value);
  try {
    if (Object.getOwnPropertySymbols(value).length > 0) {
      fail("POLLUTED_INPUT", `${label}: 심볼 키 거부`);
    }
    const descriptors = Object.getOwnPropertyDescriptors(value);
    for (const key of Object.keys(descriptors)) {
      if (FORBIDDEN_KEYS.has(key)) {
        fail("POLLUTED_INPUT", `${label}: 오염 키(${key}) 거부`);
      }
      const descriptor = descriptors[key];
      if (!("value" in descriptor)) {
        fail("POLLUTED_INPUT", `${label}: 접근자 속성(${key}) 거부`);
      }
      if (!descriptor.enumerable && !(Array.isArray(value) && key === "length")) {
        fail("POLLUTED_INPUT", `${label}: 비열거 속성(${key}) 거부`);
      }
      scanValue(descriptor.value, `${label}.${key}`, stack);
    }
  } finally {
    stack.delete(value);
  }
}

function assertPlainObject(value, label) {
  if (!isPlainObject(value)) {
    fail("INVALID_INPUT", `${label}: 일반 객체여야 함`);
  }
}

function assertKeys(value, required, optional, label) {
  const allowed = new Set([...required, ...optional]);
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) {
      fail("UNKNOWN_KEY", `${label}: 알 수 없는 키(${key}) 거부`);
    }
  }
  for (const key of required) {
    if (!Object.prototype.hasOwnProperty.call(value, key)) {
      fail("MISSING_KEY", `${label}: 필수 키(${key}) 누락`);
    }
  }
}

// 십진 문자열 -> 10^6 스케일 정수(BigInt). 숫자형 소수는 거부한다.
function parseIntensityMicro(value, label) {
  if (typeof value !== "string") {
    fail(
      "INVALID_INTENSITY",
      `${label}: 강도는 십진 문자열이어야 함(숫자형 소수는 정밀도 문제로 거부)`,
    );
  }
  const match = /^(0|[1-9]\d{0,5})(?:\.(\d{1,6}))?$/.exec(value);
  if (match === null) {
    fail(
      "INVALID_INTENSITY",
      `${label}: 강도 형식 오류(${JSON.stringify(value)}); 음수·지수표기·소수점 7자리 이상 거부`,
    );
  }
  const whole = BigInt(match[1]) * SCALE;
  const fraction =
    match[2] === undefined ? 0n : BigInt(match[2].padEnd(6, "0"));
  return whole + fraction;
}

function formatMicro(micro) {
  const whole = micro / SCALE;
  const fraction = micro % SCALE;
  if (fraction === 0n) {
    return whole.toString();
  }
  const fractionText = fraction.toString().padStart(6, "0").replace(/0+$/, "");
  return `${whole.toString()}.${fractionText}`;
}

// 강도 문자열을 스케일 정수 문자열로 변환한다(정밀 보존 확인용 공개 API).
export function intensityToScaledInteger(value) {
  return parseIntensityMicro(value, "intensity").toString();
}

// 스케일 정수 문자열을 강도 문자열로 되돌린다.
export function scaledIntegerToIntensity(value) {
  if (typeof value !== "string" || !/^(0|[1-9]\d*)$/.test(value)) {
    fail("INVALID_INTENSITY", "scaledInteger: 음이 아닌 정수 문자열이어야 함");
  }
  return formatMicro(BigInt(value));
}

// 등급 표기(본편 표기 + 별칭)를 정규 등급으로 변환한다. 알 수 없으면 거부.
export function normalizeRarity(value) {
  if (typeof value !== "string") {
    fail("UNKNOWN_RARITY", "rarity: 문자열이어야 함");
  }
  const canonical = RARITY_ALIASES.get(value.trim().toLowerCase());
  if (canonical === undefined) {
    fail("UNKNOWN_RARITY", `rarity: 알 수 없는 등급(${JSON.stringify(value)}) 거부`);
  }
  return canonical;
}

function resolveCaps(capsInput, label) {
  let perSocketCap = HYPOTHESIS.perSocketCap;
  let totalCap = HYPOTHESIS.totalCap;
  if (capsInput !== undefined) {
    assertPlainObject(capsInput, label);
    assertKeys(capsInput, [], ["perSocket", "total"], label);
    if (Object.prototype.hasOwnProperty.call(capsInput, "perSocket")) {
      perSocketCap = capsInput.perSocket;
    }
    if (Object.prototype.hasOwnProperty.call(capsInput, "total")) {
      totalCap = capsInput.total;
    }
  }
  const perSocketMicro = parseIntensityMicro(perSocketCap, `${label}.perSocket`);
  const totalMicro = parseIntensityMicro(totalCap, `${label}.total`);
  if (perSocketMicro > MAX_CAP_MICRO || totalMicro > MAX_CAP_MICRO) {
    fail("INVALID_CAP", `${label}: 상한은 가설 상한 ${HYPOTHESIS.maxCapValue} 이하여야 함`);
  }
  return { perSocketMicro, totalMicro };
}

// 명시적 cap 단계: 합산 결과와 분리되어, 소켓별 상한 -> 전체 상한 순으로
// 적용하고 적용 여부와 깎인 양을 보고한다. 전체 상한은 총량 천장으로만
// 적용되며 소켓별로 재배분하지 않는다(allocation: "none-total-ceiling-only").
export function applyExplicitCaps(entries, capsInput) {
  scanValue(entries, "entries", new Set());
  if (capsInput !== undefined) {
    scanValue(capsInput, "caps", new Set());
  }
  if (!Array.isArray(entries)) {
    fail("INVALID_INPUT", "entries: 배열이어야 함");
  }
  if (entries.length > SOCKETS.length) {
    fail("INVALID_INPUT", "entries: 소켓 수보다 많은 항목 거부");
  }
  const caps = resolveCaps(capsInput, "caps");
  const seen = new Set();
  const normalized = entries.map((entry, index) => {
    const label = `entries[${index}]`;
    assertPlainObject(entry, label);
    assertKeys(entry, ["socket", "intensity"], [], label);
    if (typeof entry.socket !== "string" || !SOCKET_SET.has(entry.socket)) {
      fail("UNKNOWN_SOCKET", `${label}.socket: 알 수 없는 소켓 거부`);
    }
    if (seen.has(entry.socket)) {
      fail("DUPLICATE_SOCKET", `${label}.socket: 중복 소켓(${entry.socket}) 거부`);
    }
    seen.add(entry.socket);
    return {
      socket: entry.socket,
      preCapMicro: parseIntensityMicro(entry.intensity, `${label}.intensity`),
    };
  });
  normalized.sort(
    (a, b) => SOCKETS.indexOf(a.socket) - SOCKETS.indexOf(b.socket),
  );

  let sumBeforePerSocketCap = 0n;
  let sumAfterPerSocketCap = 0n;
  const cappedEntries = normalized.map((entry) => {
    const postCapMicro =
      entry.preCapMicro > caps.perSocketMicro
        ? caps.perSocketMicro
        : entry.preCapMicro;
    sumBeforePerSocketCap += entry.preCapMicro;
    sumAfterPerSocketCap += postCapMicro;
    return {
      socket: entry.socket,
      preCapIntensity: formatMicro(entry.preCapMicro),
      postCapIntensity: formatMicro(postCapMicro),
      capApplied: postCapMicro < entry.preCapMicro,
      cappedAmount: formatMicro(entry.preCapMicro - postCapMicro),
    };
  });

  const totalPostCapMicro =
    sumAfterPerSocketCap > caps.totalMicro
      ? caps.totalMicro
      : sumAfterPerSocketCap;

  return deepFreeze({
    stage: "explicit-cap",
    allocation: "none-total-ceiling-only",
    caps: {
      perSocket: formatMicro(caps.perSocketMicro),
      total: formatMicro(caps.totalMicro),
    },
    entries: cappedEntries,
    total: {
      sumBeforePerSocketCap: formatMicro(sumBeforePerSocketCap),
      sumAfterPerSocketCap: formatMicro(sumAfterPerSocketCap),
      postCapIntensity: formatMicro(totalPostCapMicro),
      capApplied: totalPostCapMicro < sumAfterPerSocketCap,
      cappedAmount: formatMicro(sumAfterPerSocketCap - totalPostCapMicro),
    },
  });
}

// 소켓 오라 합성 본체.
// 입력: {
//   sockets: { [소켓]: null | { rarity, contributions: [{ sourceTag, intensity }] } },
//   twoHandedWeapon?: boolean,
//   caps?: { perSocket?: string, total?: string },
// }
// 누락된 소켓은 빈 소켓으로 취급하고, 출력에서는 항상 5소켓 전부를 명시한다.
export function composeSocketAura(input) {
  scanValue(input, "input", new Set());
  assertPlainObject(input, "input");
  assertKeys(input, ["sockets"], ["twoHandedWeapon", "caps"], "input");
  assertPlainObject(input.sockets, "input.sockets");
  for (const key of Object.keys(input.sockets)) {
    if (!SOCKET_SET.has(key)) {
      fail("UNKNOWN_SOCKET", `input.sockets: 알 수 없는 소켓(${key}) 거부`);
    }
  }
  let twoHandedWeapon = false;
  if (Object.prototype.hasOwnProperty.call(input, "twoHandedWeapon")) {
    if (typeof input.twoHandedWeapon !== "boolean") {
      fail("INVALID_INPUT", "input.twoHandedWeapon: boolean이어야 함");
    }
    twoHandedWeapon = input.twoHandedWeapon;
  }

  const duplicateReport = [];
  const suppressed = [];
  const capEntries = [];
  const prepared = new Map();

  for (const socket of SOCKETS) {
    const raw = Object.prototype.hasOwnProperty.call(input.sockets, socket)
      ? input.sockets[socket]
      : null;
    if (raw === null) {
      prepared.set(socket, null);
      continue;
    }
    const label = `input.sockets.${socket}`;
    assertPlainObject(raw, label);
    assertKeys(raw, ["rarity", "contributions"], [], label);
    const rarity = normalizeRarity(raw.rarity);
    if (!Array.isArray(raw.contributions)) {
      fail("INVALID_INPUT", `${label}.contributions: 배열이어야 함`);
    }
    if (raw.contributions.length > MAX_CONTRIBUTIONS_PER_SOCKET) {
      fail("INVALID_INPUT", `${label}.contributions: 기여 수 상한 초과 거부`);
    }

    // 출처별 그룹화 후 같은 소켓+같은 출처는 최댓값 1개만 유지한다.
    const bySource = new Map();
    raw.contributions.forEach((contribution, index) => {
      const cLabel = `${label}.contributions[${index}]`;
      assertPlainObject(contribution, cLabel);
      assertKeys(contribution, ["sourceTag", "intensity"], [], cLabel);
      if (
        typeof contribution.sourceTag !== "string" ||
        !SOURCE_SET.has(contribution.sourceTag)
      ) {
        fail(
          "UNKNOWN_SOURCE",
          `${cLabel}.sourceTag: 알 수 없는 출처 거부(허용: ${SOURCE_TAGS.join("/")})`,
        );
      }
      const micro = parseIntensityMicro(
        contribution.intensity,
        `${cLabel}.intensity`,
      );
      if (micro > MAX_CONTRIBUTION_MICRO) {
        fail(
          "INVALID_INTENSITY",
          `${cLabel}.intensity: 기여 상한(가설 ${HYPOTHESIS.maxContributionIntensity}) 초과 거부`,
        );
      }
      const group = bySource.get(contribution.sourceTag) ?? [];
      group.push(micro);
      bySource.set(contribution.sourceTag, group);
    });

    const kept = [];
    let preCapMicro = 0n;
    for (const sourceTag of SOURCE_TAGS) {
      const group = bySource.get(sourceTag);
      if (group === undefined) {
        continue;
      }
      const sortedDesc = [...group].sort((a, b) =>
        a < b ? 1 : a > b ? -1 : 0,
      );
      const keptMicro = sortedDesc[0];
      kept.push({ sourceTag, intensity: formatMicro(keptMicro) });
      preCapMicro += keptMicro;
      if (sortedDesc.length > 1) {
        duplicateReport.push({
          socket,
          sourceTag,
          policy: "max-only",
          kept: formatMicro(keptMicro),
          dropped: sortedDesc.slice(1).map(formatMicro),
        });
      }
    }

    const record = {
      rarity,
      rarityInput: raw.rarity,
      contributions: kept,
      preCapMicro,
    };

    if (twoHandedWeapon && socket === "L_ShieldSocket") {
      suppressed.push({
        socket,
        reason: "two-handed-weapon",
        integrationStatus: "engine_preview",
        rarity,
        preSuppressionIntensity: formatMicro(preCapMicro),
        contributions: kept.map((item) => ({ ...item })),
      });
      prepared.set(socket, null);
      continue;
    }

    prepared.set(socket, record);
    capEntries.push({ socket, intensity: formatMicro(preCapMicro) });
  }

  // 상한은 합산과 분리된 명시적 단계에서만 적용한다.
  const capReport = applyExplicitCaps(capEntries, input.caps);
  const capBySocket = new Map(
    capReport.entries.map((entry) => [entry.socket, entry]),
  );

  const sockets = {};
  for (const socket of SOCKETS) {
    const record = prepared.get(socket);
    if (record === null) {
      sockets[socket] = null;
      continue;
    }
    const cap = capBySocket.get(socket);
    const postCapMicro = parseIntensityMicro(
      cap.postCapIntensity,
      "internal.postCapIntensity",
    );
    const tier =
      postCapMicro === 0n ? "none" : HYPOTHESIS.tierByRarity[record.rarity];
    sockets[socket] = {
      socket,
      integrationStatus:
        socket === "L_ShieldSocket" ? "engine_preview" : "mainline",
      rarity: record.rarity,
      rarityInput: record.rarityInput,
      contributions: record.contributions.map((item) => ({ ...item })),
      intensityPreCap: cap.preCapIntensity,
      intensityPostCap: cap.postCapIntensity,
      capApplied: cap.capApplied,
      cappedAmount: cap.cappedAmount,
      silhouetteTier: tier,
      silhouetteTierLabelKo: TIER_LABEL_KO[tier],
      tierBasis: "rarity+post-cap-intensity>0",
    };
  }

  const preCapTotalMicro = parseIntensityMicro(
    capReport.total.sumBeforePerSocketCap,
    "internal.sumBeforePerSocketCap",
  );
  const postCapTotalMicro = parseIntensityMicro(
    capReport.total.postCapIntensity,
    "internal.postCapIntensity",
  );

  return deepFreeze({
    schemaVersion: 1,
    kind: "socket-aura-composition",
    renderVerified: false,
    hypothesis: {
      note: HYPOTHESIS.note,
      perSocketCap: capReport.caps.perSocket,
      totalCap: capReport.caps.total,
      duplicatePolicy: HYPOTHESIS.duplicatePolicy,
      tierByRarity: { ...HYPOTHESIS.tierByRarity },
    },
    socketIntegration: {
      HelmetSocket: "mainline",
      L_PauldronSocket: "mainline",
      R_PauldronSocket: "mainline",
      R_SwordSocket: "mainline",
      L_ShieldSocket: "engine_preview",
    },
    sockets,
    totals: {
      preCapIntensity: capReport.total.sumBeforePerSocketCap,
      postCapIntensity: capReport.total.postCapIntensity,
      capApplied:
        capReport.entries.some((entry) => entry.capApplied) ||
        capReport.total.capApplied,
      cappedAmount: formatMicro(preCapTotalMicro - postCapTotalMicro),
    },
    capReport: {
      stage: capReport.stage,
      allocation: capReport.allocation,
      caps: { ...capReport.caps },
      perSocket: capReport.entries.map((entry) => ({ ...entry })),
      total: { ...capReport.total },
    },
    duplicateReport,
    suppressed,
    integrationNotes: [
      "L_ShieldSocket은 본편 통합 전 engine_preview 구분 유지",
      "실제 렌더 미검증: 실루엣 표현은 렌더러 통합 후 실화면 확인 필요",
      "전체 상한은 총량 천장으로만 적용되며 소켓별 재배분 없음",
    ],
  });
}
