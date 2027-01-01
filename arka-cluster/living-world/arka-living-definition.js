/* 《아르카 성단》 살아 있는 성단 — 승인된 정의 데이터 (Living World v1 입력)
 * ──────────────────────────────────────────────────────────────────────────
 * Living World v1 어댑터(living-world-core.js)에 넘기는 승인 정의.
 *   · 거점(sites)   : 4대 항성계 + 아르카 게이트 (초기 소유 진영 · 재고 · 생산 · 소비 · 용량)
 *   · 교역로(links) : 3D 씬의 항로와 1:1 — 외곽 순환 4(①→②→③→④→①) + 게이트 항로 4(게이트→4대 항성계)
 *   · 기체(rigs)    : 정본 5기체 (초기 소유 진영 · 소재 항성계 · 부품 목록)
 *   · 출처(sources) : 초기 정의의 정본 문서(user-reviewed) + 시뮬레이션 사건(fictional · 비정본)
 *
 * [정직 표기] 생산·소비·재고 수치는 우주 테라리움 관측용 절차적 시뮬레이션 값이며
 *   정본 설정 수치가 아니다. 소유권 · 항로 개폐 · 기체 위치/관할 이동만 출처 고정 사건이
 *   결정하며, 아래 시뮬레이션 사건은 전부 비정본(fictional)으로 표시된다.
 * [격리] arka-cluster/ 밖의 어떤 파일도 참조하지 않는다.
 */
(function (global) {
  'use strict';

  var SRC_CANON_REL = 'arka-relationships-s2';
  var SRC_CANON_CODEX = 'arka-machines-codex';
  var SRC_SIM = 'arka-living-sim';

  var SOURCES = [
    { id: SRC_CANON_REL, title: '아르카 성단 인물·부하·기체 관계도 §2 (지휘 체계·부하 실무진 로스터)', edition: '2027-01-01 23:52 KST 정본', locator: 'arka-cluster/characters/relationships.md §2', status: 'user-reviewed' },
    { id: SRC_CANON_CODEX, title: '아르카 성단 기체 도감 — 정본 2기체 + 가칭 초안 3기체', edition: '2027-01-01 정본', locator: 'arka-cluster/machines/README.md · golden-shadow.md · silver-dawn.md · imperial-guard.md · carcados-artisan.md · idra-archivist.md', status: 'user-reviewed' },
    { id: SRC_SIM, title: '살아 있는 성단 시뮬레이션 시나리오 (비정본 예시 — 항로 차단/재개 · 시험기 이동)', edition: 'living-world sim v1', locator: 'arka-cluster/living-world/arka-living-definition.js events', status: 'fictional' }
  ];

  var FACTIONS = [
    { id: 'arcadia', name: '황혼 왕국 아르카디아' },
    { id: 'dawn', name: '새벽 공화국' },
    { id: 'marches', name: '변경 자유 봉건령' },
    { id: 'archive', name: '심연 기록소' }
  ];

  /* 거점 — 하루 생산 총합 116 = 하루 소비 총합 116 (정상 개통 시 완전 균형 · 넘침 0) */
  var SITES = [
    { id: 'aurelion', name: '① 아우렐리온', owner: 'arcadia', stock: 120, production: 30, demand: 26, capacity: 320 },
    { id: 'selene', name: '② 셀레네', owner: 'dawn', stock: 0, production: 22, demand: 28, capacity: 300 },
    { id: 'carcados', name: '③ 카르카도스', owner: 'marches', stock: 110, production: 34, demand: 30, capacity: 360 },
    { id: 'idra', name: '④ 이드라', owner: 'archive', stock: 0, production: 14, demand: 22, capacity: 240 },
    { id: 'arka-gate', name: '아르카 게이트', owner: 'archive', stock: 160, production: 16, demand: 10, capacity: 600 }
  ];

  /* 교역로 — 외곽 순환 4 + 게이트 4 (모두 방향 수송 · 용량은 하루 수송 상한) */
  var LINKS = [
    { id: 'aurelion-selene', from: 'aurelion', to: 'selene', capacity: 4 },
    { id: 'selene-carcados', from: 'selene', to: 'carcados', capacity: 6 },
    { id: 'carcados-idra', from: 'carcados', to: 'idra', capacity: 4 },
    { id: 'idra-aurelion', from: 'idra', to: 'aurelion', capacity: 6 },
    { id: 'gate-aurelion', from: 'arka-gate', to: 'aurelion', capacity: 10 },
    { id: 'gate-selene', from: 'arka-gate', to: 'selene', capacity: 6 },
    { id: 'gate-carcados', from: 'arka-gate', to: 'carcados', capacity: 10 },
    { id: 'gate-idra', from: 'arka-gate', to: 'idra', capacity: 8 }
  ];

  /* 기체 5기 — 초기 소유 진영 · 소재 항성계는 정본 문서(relationships.md §2 · machines/*.md) 기준 */
  var RIGS = [
    { id: 'golden-shadow', name: '〈황금의 그림자〉', owner: 'arcadia', site: 'aurelion', parts: ['amber-core', 'porcelain-plate', 'silk-veil', 'heel-sabaton'] },
    { id: 'silver-dawn', name: '〈백은의 새벽〉', owner: 'dawn', site: 'selene', parts: ['dawn-core', 'pearl-plate', 'dusk-lance', 'silk-veil'] },
    { id: 'imperial-guard', name: '〈황혼 근위 기사기〉(가칭)', owner: 'arcadia', site: 'aurelion', parts: ['brass-glaive', 'ivory-plate', 'smoked-veil', 'laurel-halo'] },
    { id: 'carcados-artisan', name: '〈청옥의 공방기사기〉(가칭)', owner: 'marches', site: 'carcados', parts: ['astrolabe-polearm', 'patina-plate', 'copper-ring', 'teal-veil'] },
    { id: 'idra-archivist', name: '〈자수정의 기록자〉(가칭)', owner: 'archive', site: 'idra', parts: ['seal-lance', 'obsidian-plate', 'amethyst-veil', 'twin-constellation-ring'] }
  ];

  /* 출처 고정 사건 — 전부 비정본 시뮬레이션(fictional)이며 정본 연표를 바꾸지 않는다.
   *   day 6~11  gate-selene 차단 → 셀레네 부족 2/일 → day 12 재개 시 0 회복
   *   day 15~20 gate-idra 차단   → 이드라 부족 4/일 → day 21 재개 시 0 회복
   *   day 10~17 시험기 carcados-artisan 이 게이트로 이동 + 심연 기록소 임시 관할 → day 18 복귀
   */
  var SIM_EVENTS = [
    { day: 6, sequence: 1, type: 'link-open', target: 'gate-selene', value: false, sourceId: SRC_SIM, note: '궤도 엘리베이터 도킹 정비 — 새벽 항로(게이트→셀레네) 임시 차단' },
    { day: 10, sequence: 1, type: 'rig-site', target: 'carcados-artisan', value: 'arka-gate', sourceId: SRC_SIM, note: '변경 공방 시험기, 게이트 항로 관측을 위해 아르카 게이트 교각으로 이동' },
    { day: 10, sequence: 2, type: 'rig-owner', target: 'carcados-artisan', value: 'archive', sourceId: SRC_SIM, note: '이동 기간 임시 관할 — 심연 기록소 기록 검증 보관' },
    { day: 12, sequence: 1, type: 'link-open', target: 'gate-selene', value: true, sourceId: SRC_SIM, note: '도킹 정비 완료 — 새벽 항로(게이트→셀레네) 재개' },
    { day: 15, sequence: 1, type: 'link-open', target: 'gate-idra', value: false, sourceId: SRC_SIM, note: '기록소 봉인 점검 — 심연 항로(게이트→이드라) 임시 차단' },
    { day: 18, sequence: 1, type: 'rig-site', target: 'carcados-artisan', value: 'carcados', sourceId: SRC_SIM, note: '관측 종료 — 변경 공방 교각으로 복귀' },
    { day: 18, sequence: 2, type: 'rig-owner', target: 'carcados-artisan', value: 'marches', sourceId: SRC_SIM, note: '임시 관할 해제 — 변경 자유 봉건령 복귀' },
    { day: 21, sequence: 1, type: 'link-open', target: 'gate-idra', value: true, sourceId: SRC_SIM, note: '봉인 점검 완료 — 심연 항로(게이트→이드라) 재개' }
  ];

  var EVENTS = SIM_EVENTS.map(function (e) {
    return { day: e.day, sequence: e.sequence, type: e.type, target: e.target, value: e.value, sourceId: e.sourceId };
  });

  var EVENT_NOTES = {};
  SIM_EVENTS.forEach(function (e) { EVENT_NOTES[e.day + ':' + e.sequence] = e.note; });

  var META = {
    title: '《아르카 성단》 살아 있는 성단 정의',
    contractRef: 'DOT PR #1038 DarkEngine Living World v1 (VERSION 1.0.0)',
    simNote: '생산·소비·재고 수치는 관측용 절차적 시뮬레이션이며 정본 설정 수치가 아니다. 소유권·항로 개폐·기체 위치/관할 이동만 출처 고정 사건이 결정하고, 시뮬레이션 사건은 전부 비정본(fictional)이다. 정본 연표(chronicles/)는 바뀌지 않는다.',
    siteInfo: {
      aurelion: { glyph: '①', nameKo: '아우렐리온', accent: '#e8c47a', realm: '황혼 왕국 아르카디아' },
      selene: { glyph: '②', nameKo: '셀레네', accent: '#b8e4f5', realm: '새벽 공화국' },
      carcados: { glyph: '③', nameKo: '카르카도스', accent: '#5ea8b4', realm: '변경 자유 봉건령' },
      idra: { glyph: '④', nameKo: '이드라', accent: '#9b7cc4', realm: '심연 기록소' },
      'arka-gate': { glyph: '✦', nameKo: '아르카 게이트', accent: '#e8d9b8', realm: '심연 기록소 관할 · 항로 기점' }
    },
    siteOrder: ['aurelion', 'selene', 'carcados', 'idra', 'arka-gate'],
    linkInfo: {
      'aurelion-selene': { from: 'aurelion', to: 'selene', label: '외곽 순환 ①→② · 아우렐리온 → 셀레네' },
      'selene-carcados': { from: 'selene', to: 'carcados', label: '외곽 순환 ②→③ · 셀레네 → 카르카도스' },
      'carcados-idra': { from: 'carcados', to: 'idra', label: '외곽 순환 ③→④ · 카르카도스 → 이드라' },
      'idra-aurelion': { from: 'idra', to: 'aurelion', label: '외곽 순환 ④→① · 이드라 → 아우렐리온' },
      'gate-aurelion': { from: 'arka-gate', to: 'aurelion', label: '게이트 항로 · 아르카 게이트 → 아우렐리온' },
      'gate-selene': { from: 'arka-gate', to: 'selene', label: '게이트 항로 · 아르카 게이트 → 셀레네' },
      'gate-carcados': { from: 'arka-gate', to: 'carcados', label: '게이트 항로 · 아르카 게이트 → 카르카도스' },
      'gate-idra': { from: 'arka-gate', to: 'idra', label: '게이트 항로 · 아르카 게이트 → 이드라' }
    },
    linkGroups: [
      { id: 'ring', label: '외곽 순환 항로 ①→②→③→④→①', ids: ['aurelion-selene', 'selene-carcados', 'carcados-idra', 'idra-aurelion'] },
      { id: 'gate', label: '아르카 게이트 항로 — 게이트 → 4대 항성계', ids: ['gate-aurelion', 'gate-selene', 'gate-carcados', 'gate-idra'] }
    ],
    partsLabel: {
      'amber-core': '앰버 노심', 'porcelain-plate': '도자기 흉갑', 'silk-veil': '실크 베일', 'heel-sabaton': '하이힐 사바톤',
      'dawn-core': '새벽 노심', 'pearl-plate': '펄 화이트 장갑', 'dusk-lance': 'Dawn Lance 장창',
      'brass-glaive': '쌍날 의장 창', 'ivory-plate': '아이보리 펄 장갑', 'smoked-veil': '스모크드 네이비 베일', 'laurel-halo': '월계 광배',
      'astrolabe-polearm': '천체의 폴암', 'patina-plate': '파티나 틸 장갑', 'copper-ring': '코퍼 아밀러리 링', 'teal-veil': '청록 실크 베일',
      'seal-lance': '육각 봉인 장창', 'obsidian-plate': '옵시디언 장갑', 'amethyst-veil': '담자수정 베일', 'twin-constellation-ring': '이중 성좌 링'
    },
    eventNotes: EVENT_NOTES,
    events: SIM_EVENTS
  };

  global.ARKA_LIVING_DEFINITION = {
    meta: META,
    sources: SOURCES,
    factions: FACTIONS,
    sites: SITES,
    links: LINKS,
    rigs: RIGS,
    events: EVENTS
  };
})(typeof window !== 'undefined' ? window : globalThis);
