// test_socket_aura_composer.js — II3 소켓 오라 합성 모듈 자체 테스트.
// 실행: node medieval-guild/qa/test_socket_aura_composer.js
// 수치(상한·티어 등)는 전부 테스트 가설이며 본편 밸런스 확정값이 아니다.

import assert from "node:assert/strict";
import {
  SOCKETS,
  SOURCE_TAGS,
  RARITIES,
  composeSocketAura,
  applyExplicitCaps,
  normalizeRarity,
  intensityToScaledInteger,
  scaledIntegerToIntensity,
} from "../src/socket_aura_composer.js";

let pass = 0;
let fail = 0;

function check(name, fn) {
  try {
    fn();
    pass += 1;
  } catch (error) {
    fail += 1;
    console.error(`FAIL: ${name}\n  ${error.message}`);
  }
}

function expectCode(code, fn) {
  assert.throws(fn, (error) => error.code === code);
}

function equip(rarity, contributions) {
  return { rarity, contributions };
}

function contrib(sourceTag, intensity) {
  return { sourceTag, intensity };
}

// --- 기본 합성 / 빈 소켓 -------------------------------------------------

check("빈 입력: 5소켓 전부 null로 명시", () => {
  const result = composeSocketAura({ sockets: {} });
  assert.deepEqual(Object.keys(result.sockets), [...SOCKETS]);
  for (const socket of SOCKETS) {
    assert.equal(result.sockets[socket], null);
  }
  assert.equal(result.totals.postCapIntensity, "0");
});

check("명시적 null 소켓도 null 유지", () => {
  const result = composeSocketAura({
    sockets: { HelmetSocket: null, R_SwordSocket: null },
  });
  assert.equal(result.sockets.HelmetSocket, null);
  assert.equal(result.sockets.R_SwordSocket, null);
});

check("단일 소켓 합성: 서로 다른 출처는 가산", () => {
  const result = composeSocketAura({
    sockets: {
      HelmetSocket: equip("rare", [contrib("rarity", "0.3"), contrib("gem", "0.2")]),
    },
  });
  assert.equal(result.sockets.HelmetSocket.intensityPostCap, "0.5");
  assert.equal(result.totals.postCapIntensity, "0.5");
});

check("기여 없음 장비: 소켓은 non-null, 강도 0, 티어 없음", () => {
  const result = composeSocketAura({
    sockets: { HelmetSocket: equip("mythic", []) },
  });
  assert.notEqual(result.sockets.HelmetSocket, null);
  assert.equal(result.sockets.HelmetSocket.intensityPostCap, "0");
  assert.equal(result.sockets.HelmetSocket.silhouetteTier, "none");
});

check("기여 강도 0이면 등급이 높아도 티어 없음", () => {
  const result = composeSocketAura({
    sockets: { HelmetSocket: equip("legendary", [contrib("rarity", "0")]) },
  });
  assert.equal(result.sockets.HelmetSocket.silhouetteTier, "none");
});

// --- 십진 정밀도 ----------------------------------------------------------

check("반례 0.1+0.2: 문자열 합산은 정확히 0.3", () => {
  const result = composeSocketAura({
    sockets: {
      HelmetSocket: equip("rare", [contrib("rarity", "0.1"), contrib("affix", "0.2")]),
    },
  });
  assert.equal(result.sockets.HelmetSocket.intensityPostCap, "0.3");
  assert.notEqual(result.sockets.HelmetSocket.intensityPostCap, String(0.1 + 0.2));
});

check("스케일 정수 변환 왕복 정밀 보존", () => {
  assert.equal(intensityToScaledInteger("0.1"), "100000");
  assert.equal(intensityToScaledInteger("1.234567"), "1234567");
  assert.equal(scaledIntegerToIntensity("1234567"), "1.234567");
  assert.equal(scaledIntegerToIntensity(intensityToScaledInteger("2.500000")), "2.5");
});

check("후행 0 정규화: 0.500000 -> 0.5", () => {
  const result = composeSocketAura({
    sockets: { HelmetSocket: equip("rare", [contrib("gem", "0.500000")]) },
  });
  assert.equal(result.sockets.HelmetSocket.intensityPostCap, "0.5");
});

check("숫자형 소수 강도는 거부(정밀도 fail-closed)", () => {
  expectCode("INVALID_INTENSITY", () =>
    composeSocketAura({
      sockets: { HelmetSocket: equip("rare", [contrib("gem", 0.1)]) },
    }),
  );
});

check("음수·지수표기·소수점 7자리 강도 거부", () => {
  for (const bad of ["-0.1", "1e-1", "0.1234567", ".5", "01.5", ""]) {
    expectCode("INVALID_INTENSITY", () =>
      composeSocketAura({
        sockets: { HelmetSocket: equip("rare", [contrib("gem", bad)]) },
      }),
    );
  }
});

check("기여 상한(가설 10) 초과 거부", () => {
  expectCode("INVALID_INTENSITY", () =>
    composeSocketAura({
      sockets: { HelmetSocket: equip("rare", [contrib("gem", "10.000001")]) },
    }),
  );
});

// --- 중복 출처 차단 --------------------------------------------------------

check("같은 소켓+같은 출처 중복: 최댓값 1개만 유지", () => {
  const result = composeSocketAura({
    sockets: {
      HelmetSocket: equip("epic", [
        contrib("gem", "0.3"),
        contrib("gem", "0.8"),
        contrib("gem", "0.5"),
      ]),
    },
  });
  assert.equal(result.sockets.HelmetSocket.intensityPostCap, "0.8");
  assert.equal(result.sockets.HelmetSocket.contributions.length, 1);
});

check("중복 출처는 duplicateReport에 kept/dropped 기록", () => {
  const result = composeSocketAura({
    sockets: {
      HelmetSocket: equip("epic", [contrib("gem", "0.3"), contrib("gem", "0.8")]),
    },
  });
  assert.deepEqual(result.duplicateReport, [
    {
      socket: "HelmetSocket",
      sourceTag: "gem",
      policy: "max-only",
      kept: "0.8",
      dropped: ["0.3"],
    },
  ]);
});

check("동일 값 중복도 1개만 유지", () => {
  const result = composeSocketAura({
    sockets: {
      HelmetSocket: equip("epic", [contrib("rune", "0.4"), contrib("rune", "0.4")]),
    },
  });
  assert.equal(result.sockets.HelmetSocket.intensityPostCap, "0.4");
  assert.equal(result.duplicateReport[0].dropped.length, 1);
});

check("다른 소켓의 같은 출처는 중복이 아님", () => {
  const result = composeSocketAura({
    sockets: {
      HelmetSocket: equip("rare", [contrib("gem", "0.4")]),
      R_SwordSocket: equip("rare", [contrib("gem", "0.4")]),
    },
  });
  assert.equal(result.totals.postCapIntensity, "0.8");
  assert.equal(result.duplicateReport.length, 0);
});

check("출처 태그 누락 거부", () => {
  expectCode("MISSING_KEY", () =>
    composeSocketAura({
      sockets: { HelmetSocket: equip("rare", [{ intensity: "0.1" }]) },
    }),
  );
});

check("알 수 없는 출처 거부", () => {
  expectCode("UNKNOWN_SOURCE", () =>
    composeSocketAura({
      sockets: { HelmetSocket: equip("rare", [contrib("curse", "0.1")]) },
    }),
  );
});

check("허용 출처 7종 전부 가산 가능", () => {
  const result = composeSocketAura({
    sockets: {
      HelmetSocket: equip(
        "mythic",
        SOURCE_TAGS.map((tag) => contrib(tag, "0.1")),
      ),
    },
    caps: { perSocket: "10", total: "10" },
  });
  assert.equal(result.sockets.HelmetSocket.intensityPostCap, "0.7");
});

// --- 상한(cap) 명시 단계 ---------------------------------------------------

check("소켓별 상한 초과: cap 단계에서 깎이고 보고됨", () => {
  const result = composeSocketAura({
    sockets: {
      HelmetSocket: equip("mythic", [contrib("rarity", "1.5"), contrib("set", "1.5")]),
    },
  });
  const helmet = result.sockets.HelmetSocket;
  assert.equal(helmet.intensityPreCap, "3");
  assert.equal(helmet.intensityPostCap, "2");
  assert.equal(helmet.capApplied, true);
  assert.equal(helmet.cappedAmount, "1");
  assert.equal(result.capReport.stage, "explicit-cap");
});

check("상한 이하: capApplied false, cappedAmount 0", () => {
  const result = composeSocketAura({
    sockets: { HelmetSocket: equip("rare", [contrib("gem", "0.5")]) },
  });
  assert.equal(result.sockets.HelmetSocket.capApplied, false);
  assert.equal(result.sockets.HelmetSocket.cappedAmount, "0");
  assert.equal(result.totals.capApplied, false);
});

check("전체 상한 초과: 총량 천장 적용·보고, 소켓별 값은 재배분 없음", () => {
  const sockets = {};
  for (const socket of SOCKETS) {
    sockets[socket] = equip("legendary", [contrib("rarity", "2")]);
  }
  const result = composeSocketAura({ sockets });
  assert.equal(result.capReport.total.sumAfterPerSocketCap, "10");
  assert.equal(result.totals.postCapIntensity, "6");
  assert.equal(result.capReport.total.capApplied, true);
  assert.equal(result.capReport.total.cappedAmount, "4");
  assert.equal(result.sockets.HelmetSocket.intensityPostCap, "2");
  assert.equal(result.capReport.allocation, "none-total-ceiling-only");
});

check("caps 입력으로 상한 조정 가능", () => {
  const result = composeSocketAura({
    sockets: { HelmetSocket: equip("epic", [contrib("gem", "1")]) },
    caps: { perSocket: "0.25", total: "0.25" },
  });
  assert.equal(result.sockets.HelmetSocket.intensityPostCap, "0.25");
  assert.equal(result.hypothesis.perSocketCap, "0.25");
});

check("applyExplicitCaps 직접 호출: 정렬·상한·보고", () => {
  const report = applyExplicitCaps(
    [
      { socket: "R_SwordSocket", intensity: "3" },
      { socket: "HelmetSocket", intensity: "1" },
    ],
    { perSocket: "2", total: "2.5" },
  );
  assert.deepEqual(
    report.entries.map((entry) => entry.socket),
    ["HelmetSocket", "R_SwordSocket"],
  );
  assert.equal(report.entries[1].capApplied, true);
  assert.equal(report.total.postCapIntensity, "2.5");
});

check("applyExplicitCaps 중복 소켓 거부", () => {
  expectCode("DUPLICATE_SOCKET", () =>
    applyExplicitCaps([
      { socket: "HelmetSocket", intensity: "1" },
      { socket: "HelmetSocket", intensity: "1" },
    ]),
  );
});

check("상한 0이면 강도 0·티어 없음", () => {
  const result = composeSocketAura({
    sockets: { HelmetSocket: equip("mythic", [contrib("rarity", "1")]) },
    caps: { perSocket: "0", total: "0" },
  });
  assert.equal(result.sockets.HelmetSocket.intensityPostCap, "0");
  assert.equal(result.sockets.HelmetSocket.silhouetteTier, "none");
});

// --- 등급 / 실루엣 티어 ----------------------------------------------------

check("등급별 티어 매핑(가설): common~mythic", () => {
  const expected = {
    common: "none",
    uncommon: "subtle",
    rare: "subtle",
    epic: "glowing",
    legendary: "intense",
    mythic: "intense",
  };
  for (const rarity of RARITIES) {
    const result = composeSocketAura({
      sockets: { HelmetSocket: equip(rarity, [contrib("rarity", "0.5")]) },
    });
    assert.equal(result.sockets.HelmetSocket.silhouetteTier, expected[rarity]);
  }
});

check("티어 한글 라벨 동반", () => {
  const result = composeSocketAura({
    sockets: { HelmetSocket: equip("epic", [contrib("rarity", "0.5")]) },
  });
  assert.equal(result.sockets.HelmetSocket.silhouetteTierLabelKo, "발광");
});

check("등급 별칭: 한글 표기 수용", () => {
  assert.equal(normalizeRarity("일반"), "common");
  assert.equal(normalizeRarity("희귀"), "rare");
  assert.equal(normalizeRarity("영웅"), "epic");
  assert.equal(normalizeRarity("신화"), "mythic");
});

check("등급 별칭: 영문 별칭·대소문자·공백 수용", () => {
  assert.equal(normalizeRarity(" Normal "), "common");
  assert.equal(normalizeRarity("HEROIC"), "epic");
  assert.equal(normalizeRarity("mythical"), "mythic");
});

check("별칭 입력 시 정규 등급과 원본 표기 함께 기록", () => {
  const result = composeSocketAura({
    sockets: { HelmetSocket: equip("전설", [contrib("rarity", "0.5")]) },
  });
  assert.equal(result.sockets.HelmetSocket.rarity, "legendary");
  assert.equal(result.sockets.HelmetSocket.rarityInput, "전설");
  assert.equal(result.sockets.HelmetSocket.silhouetteTier, "intense");
});

check("알 수 없는 등급 거부", () => {
  expectCode("UNKNOWN_RARITY", () =>
    composeSocketAura({
      sockets: { HelmetSocket: equip("godlike", [contrib("rarity", "0.5")]) },
    }),
  );
});

// --- 소켓 검증 / 방패 억제 / preview 구분 ----------------------------------

check("알 수 없는 소켓 거부", () => {
  expectCode("UNKNOWN_SOCKET", () =>
    composeSocketAura({
      sockets: { BootsSocket: equip("rare", [contrib("gem", "0.1")]) },
    }),
  );
});

check("양손무기: 방패 오라 억제, null + suppressed 기록", () => {
  const result = composeSocketAura({
    twoHandedWeapon: true,
    sockets: {
      R_SwordSocket: equip("legendary", [contrib("rarity", "1")]),
      L_ShieldSocket: equip("epic", [contrib("rarity", "0.6"), contrib("gem", "0.2")]),
    },
  });
  assert.equal(result.sockets.L_ShieldSocket, null);
  assert.equal(result.suppressed.length, 1);
  assert.equal(result.suppressed[0].socket, "L_ShieldSocket");
  assert.equal(result.suppressed[0].reason, "two-handed-weapon");
  assert.equal(result.suppressed[0].preSuppressionIntensity, "0.8");
  assert.equal(result.totals.postCapIntensity, "1");
});

check("양손무기 + 방패 빈 소켓: suppressed 기록 없음", () => {
  const result = composeSocketAura({
    twoHandedWeapon: true,
    sockets: { R_SwordSocket: equip("rare", [contrib("gem", "0.5")]) },
  });
  assert.equal(result.sockets.L_ShieldSocket, null);
  assert.equal(result.suppressed.length, 0);
});

check("한손무기(기본): 방패 오라 정상 합성", () => {
  const result = composeSocketAura({
    sockets: { L_ShieldSocket: equip("epic", [contrib("rarity", "0.6")]) },
  });
  assert.equal(result.sockets.L_ShieldSocket.intensityPostCap, "0.6");
  assert.equal(result.suppressed.length, 0);
});

check("L_ShieldSocket은 engine_preview, 나머지는 mainline", () => {
  const result = composeSocketAura({
    sockets: {
      HelmetSocket: equip("rare", [contrib("gem", "0.1")]),
      L_ShieldSocket: equip("rare", [contrib("gem", "0.1")]),
    },
  });
  assert.equal(result.sockets.L_ShieldSocket.integrationStatus, "engine_preview");
  assert.equal(result.sockets.HelmetSocket.integrationStatus, "mainline");
  assert.equal(result.socketIntegration.L_ShieldSocket, "engine_preview");
});

check("방패 빈 소켓이어도 socketIntegration에서 preview 구분 유지", () => {
  const result = composeSocketAura({ sockets: {} });
  assert.equal(result.socketIntegration.L_ShieldSocket, "engine_preview");
});

check("twoHandedWeapon 비-boolean 거부", () => {
  expectCode("INVALID_INPUT", () =>
    composeSocketAura({ sockets: {}, twoHandedWeapon: "yes" }),
  );
});

// --- 오염 입력 fail-closed -------------------------------------------------

check("오염 입력: __proto__ 키 거부", () => {
  const polluted = JSON.parse(
    '{"sockets":{"HelmetSocket":{"rarity":"rare","contributions":[],"__proto__":{"x":1}}}}',
  );
  expectCode("POLLUTED_INPUT", () => composeSocketAura(polluted));
});

check("오염 입력: constructor 키 거부", () => {
  const polluted = JSON.parse('{"sockets":{},"constructor":{"x":1}}');
  expectCode("POLLUTED_INPUT", () => composeSocketAura(polluted));
});

check("오염 입력: getter 속성 거부", () => {
  const input = { sockets: {} };
  Object.defineProperty(input, "caps", {
    enumerable: true,
    get() {
      return { perSocket: "1" };
    },
  });
  expectCode("POLLUTED_INPUT", () => composeSocketAura(input));
});

check("오염 입력: 순환 참조 거부", () => {
  const input = { sockets: {} };
  input.self = input;
  expectCode("POLLUTED_INPUT", () => composeSocketAura(input));
});

check("스키마 외 키 거부(최상위·장비·기여)", () => {
  expectCode("UNKNOWN_KEY", () => composeSocketAura({ sockets: {}, extra: 1 }));
  expectCode("UNKNOWN_KEY", () =>
    composeSocketAura({
      sockets: {
        HelmetSocket: { rarity: "rare", contributions: [], name: "x" },
      },
    }),
  );
  expectCode("UNKNOWN_KEY", () =>
    composeSocketAura({
      sockets: {
        HelmetSocket: equip("rare", [
          { sourceTag: "gem", intensity: "0.1", color: "red" },
        ]),
      },
    }),
  );
});

check("클래스 인스턴스 입력 거부", () => {
  class Fake {
    constructor() {
      this.sockets = {};
    }
  }
  expectCode("INVALID_INPUT", () => composeSocketAura(new Fake()));
});

check("sockets 누락·비객체 거부", () => {
  expectCode("MISSING_KEY", () => composeSocketAura({}));
  expectCode("INVALID_INPUT", () => composeSocketAura({ sockets: [] }));
  expectCode("INVALID_INPUT", () => composeSocketAura(null));
});

// --- 입력 무변경 / 반환 동결 / 결정론 --------------------------------------

check("입력 무변경: 호출 전후 JSON 동일, 입력은 동결되지 않음", () => {
  const input = {
    twoHandedWeapon: true,
    sockets: {
      HelmetSocket: equip("epic", [contrib("gem", "0.3"), contrib("gem", "0.8")]),
      L_ShieldSocket: equip("rare", [contrib("rune", "0.2")]),
    },
  };
  const before = JSON.stringify(input);
  composeSocketAura(input);
  assert.equal(JSON.stringify(input), before);
  assert.equal(Object.isFrozen(input), false);
  assert.equal(Object.isFrozen(input.sockets.HelmetSocket), false);
});

check("반환 깊은 동결: 중첩 객체·배열 전부 frozen", () => {
  const result = composeSocketAura({
    sockets: {
      HelmetSocket: equip("epic", [contrib("gem", "0.3"), contrib("gem", "0.8")]),
    },
  });
  assert.equal(Object.isFrozen(result), true);
  assert.equal(Object.isFrozen(result.sockets), true);
  assert.equal(Object.isFrozen(result.sockets.HelmetSocket), true);
  assert.equal(Object.isFrozen(result.sockets.HelmetSocket.contributions), true);
  assert.equal(Object.isFrozen(result.sockets.HelmetSocket.contributions[0]), true);
  assert.equal(Object.isFrozen(result.capReport.perSocket), true);
  assert.equal(Object.isFrozen(result.duplicateReport[0].dropped), true);
  assert.throws(() => {
    result.totals.postCapIntensity = "99";
  }, TypeError);
});

check("순서 무관성: 소켓 키·기여 순서가 달라도 결과 동일", () => {
  const a = composeSocketAura({
    sockets: {
      HelmetSocket: equip("epic", [contrib("gem", "0.3"), contrib("affix", "0.2"), contrib("gem", "0.8")]),
      R_SwordSocket: equip("rare", [contrib("rune", "0.1")]),
    },
  });
  const b = composeSocketAura({
    sockets: {
      R_SwordSocket: equip("rare", [contrib("rune", "0.1")]),
      HelmetSocket: equip("epic", [contrib("gem", "0.8"), contrib("gem", "0.3"), contrib("affix", "0.2")]),
    },
  });
  assert.deepEqual(a, b);
});

check("결정론: 같은 입력 반복 호출 결과 동일", () => {
  const input = {
    sockets: {
      L_PauldronSocket: equip("uncommon", [contrib("set", "0.15")]),
      R_PauldronSocket: equip("uncommon", [contrib("set", "0.15")]),
    },
  };
  assert.deepEqual(composeSocketAura(input), composeSocketAura(input));
});

check("기여 출력은 출처 정규 순서로 정렬", () => {
  const result = composeSocketAura({
    sockets: {
      HelmetSocket: equip("mythic", [
        contrib("enchant", "0.1"),
        contrib("rarity", "0.1"),
        contrib("gem", "0.1"),
      ]),
    },
  });
  assert.deepEqual(
    result.sockets.HelmetSocket.contributions.map((item) => item.sourceTag),
    ["rarity", "gem", "enchant"],
  );
});

// --- 메타 보고 --------------------------------------------------------------

check("renderVerified false + 가설 명시 + 통합 노트 포함", () => {
  const result = composeSocketAura({ sockets: {} });
  assert.equal(result.renderVerified, false);
  assert.match(result.hypothesis.note, /가설/);
  assert.ok(result.integrationNotes.some((note) => note.includes("engine_preview")));
  assert.ok(result.integrationNotes.some((note) => note.includes("미검증")));
});

check("양쪽 견갑 동시 합성 총합", () => {
  const result = composeSocketAura({
    sockets: {
      L_PauldronSocket: equip("rare", [contrib("set", "0.25")]),
      R_PauldronSocket: equip("rare", [contrib("set", "0.25")]),
    },
  });
  assert.equal(result.totals.postCapIntensity, "0.5");
  assert.equal(result.sockets.L_PauldronSocket.silhouetteTier, "subtle");
});

console.log(`${pass} pass, ${fail} fail`);
if (fail > 0) {
  process.exit(1);
}
