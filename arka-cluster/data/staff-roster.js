/* 《아르카 성단》 부하 · 실무진 12개 직위 로스터 (draft)
 * ──────────────────────────────────────────────────────────────────────────
 * 정본 출처: arka-cluster/characters/relationships.md §2 「진영별 지휘 체계 &
 *   부하·실무진 로스터」 (2027-01-01 23:52 KST 정본).
 * 원칙: 고유 이름이 미확정인 직위는 전부 `draft` · 이름 미확정으로 표기한다.
 *   임의의 고유 이름을 지어내지 않으며, MUSE 2차 궁정 12인 원문 수령 시
 *   `charId` 가 있는 슬롯부터 정식 이름으로 매핑한다.
 * 연결: /arka-cluster/ 인물·관계도 탭 로스터 · 항성계 상세 · 기체 상세 ·
 *   살아 있는 성단 교역/정비 로그(담당 슬롯 표기) · MUSE 대표 화보 art/muse-v1/subordinates-4.webp
 * 격리: arka-cluster/ 밖의 어떤 파일도 참조하지 않는다.
 */
(function (global) {
  'use strict';

  var STAFF_META = Object.freeze({
    title: '부하 · 실무진 12개 직위 로스터',
    note: '고유 이름이 미확정인 직위는 전부 draft · 이름 미확정으로 표기합니다. 모든 직위는 4대 항성계의 지휘 체계(기사단·정비반·의전/서기·공방/도제·관측원)에 속한 실무 슬롯이며, MUSE 2차 궁정 12인 원문 수령 시 정식 이름으로 매핑합니다.',
    sourceRef: 'characters/relationships.md §2 (2027-01-01 23:52 KST 정본)',
    status: 'draft',
    art: 'art/muse-v2/subordinates-4-v2.webp',
    artCaption: '부하 4인 대표 — 4대 성계 세로 타로: ① 아우렐리온 의장 근위대장 · ② 셀레네 의회 서기 · ③ 카르카도스 공방 장인 · ④ 이드라 아르카 게이트 기록관 (MUSE #8283715165 arka-roster-v2)'
  });

  /* 12개 직위 — relationships.md §2 표를 그대로 옮긴다 (직위 · 소속/상관 · 연계 · 일과/소문 · 상태) */
  var STAFF_POSITIONS = Object.freeze([
    /* ① 아우렐리온 — 황혼 왕국 아르카디아 (4직위) */
    Object.freeze({
      id: 'aurelion-guard-captain', systemId: 'aurelion', order: 1, status: 'draft',
      title: '의장 근위대장', roleSlot: 'guard_captain',
      superior: '아르카디아 왕실', linkText: '〈황혼 근위 기사기〉 (imperial-guard, 17.4m)',
      linkMachineId: 'imperial-guard', charId: null,
      duty: '왕실 호위 · 서약식 경비 · 추격 명령 수령',
      artNote: 'subordinates-4-v2.webp 1번째 타로(금빛) — 황금 갑주와 성수를 든 의장 근위대장'
    }),
    Object.freeze({
      id: 'aurelion-chief-maintainer', systemId: 'aurelion', order: 2, status: 'draft',
      title: '수석 기체 정비관', roleSlot: 'chief_maintainer',
      superior: '〈황금의 그림자〉 격납고', linkText: '〈황금의 그림자〉 흉부 해치 · 보딩 브리지',
      linkMachineId: 'golden-shadow', charId: null,
      duty: '40년 침묵 기체 유지 · 첫 앰버 맥박 최우선 목격'
    }),
    Object.freeze({
      id: 'aurelion-maintenance-crew', systemId: 'aurelion', order: 3, status: 'draft',
      title: '정비 보조원 2~3인', roleSlot: 'maintenance_crew',
      superior: '수석 기체 정비관', linkText: '하부 프레임 · 냉각수 · 실크 베일 수선',
      linkMachineId: 'golden-shadow', charId: null,
      duty: '격납고 소문 발원지 · 카이로스 편 / 왕실 편 분화'
    }),
    Object.freeze({
      id: 'aurelion-court-herald', systemId: 'aurelion', order: 4, status: 'draft',
      title: '왕실 전령 · 궁정 서기', roleSlot: 'court_herald',
      superior: '아르카디아 왕실', linkText: '황금 운해 성채 · 서약식장',
      linkMachineId: null, charId: null,
      duty: '서약 파탄 기록 · 영지 통보 · 궁정 12인 연결 허브'
    }),

    /* ② 셀레네 — 새벽 공화국 (3직위) */
    Object.freeze({
      id: 'selene-maintenance-director', systemId: 'selene', order: 5, status: 'draft',
      title: '공화국 기체 정비 총괄', roleSlot: 'maintenance_director',
      superior: '루시안 · 루미아', linkText: '〈백은의 새벽〉 (silver-dawn, 18.5m)',
      linkMachineId: 'silver-dawn', charId: null,
      duty: '궤도 엘리베이터 도킹 · 공명 수치 실시간 계측'
    }),
    Object.freeze({
      id: 'selene-council-scribe', systemId: 'selene', order: 6, status: 'draft',
      title: '의회 기술 서기 · 보좌관', roleSlot: 'council_scribe',
      superior: '새벽 공화국 의회', linkText: '3차 〈새벽의 문〉 의회 표결장',
      linkMachineId: null, charId: null,
      duty: '표결 안건 집계 · 파벌 협상 소문 중계',
      artNote: 'subordinates-4-v2.webp 2번째 타로(은빛) — 서책과 펜을 든 의회 기술 서기'
    }),
    Object.freeze({
      id: 'selene-orbit-controller', systemId: 'selene', order: 7, status: 'draft',
      title: '고고도 관제사 · 통신원', roleSlot: 'orbit_controller',
      superior: '궤도 항구 관제탑', linkText: '셀레네 궤도 항구',
      linkMachineId: null, charId: null,
      duty: '항로 선박 입출항 감시 · 아우렐리온 동향 보고'
    }),

    /* ③ 카르카도스 — 변경 자유 봉건령 (3직위) */
    Object.freeze({
      id: 'carcados-forge-master', systemId: 'carcados', order: 8, status: 'draft',
      title: '변경 공방 장인', roleSlot: 'forge_master', charId: 'forge_master',
      superior: '자유 봉건령 공방 길드', linkText: '〈청옥의 공방기사기〉 (carcados-artisan, 16.2m)',
      linkMachineId: 'carcados-artisan',
      duty: '라미나 장갑 단조 · 중립 수리 계약',
      artNote: 'subordinates-4-v2.webp 3번째 타로(청록) — 망치를 든 변경 공방 장인(명장)'
    }),
    Object.freeze({
      id: 'carcados-apprentice', systemId: 'carcados', order: 9, status: 'draft',
      title: '공방 도제 · 부품 운반원', roleSlot: 'apprentice',
      superior: '변경 공방 장인', linkText: '부유 공방 교각',
      linkMachineId: 'carcados-artisan', charId: null,
      duty: '희귀 광물 / 부품 시세 · 타 진영 방문객 소문 전파'
    }),
    Object.freeze({
      id: 'carcados-route-keeper', systemId: 'carcados', order: 10, status: 'draft',
      title: '항로 관측지기', roleSlot: 'route_keeper', charId: 'route_keeper',
      superior: '변경 항로 조합', linkText: '성간 안개 외곽 정거장',
      linkMachineId: null, charId2: null,
      duty: '항행 위험도 측정 · 아르카 게이트 맥박 관측'
    }),

    /* ④ 이드라 — 심연 기록소 (2직위) */
    Object.freeze({
      id: 'idra-gate-archivist', systemId: 'idra', order: 11, status: 'draft',
      title: '아르카 게이트 기록관', roleSlot: 'gate_archivist', charId: 'gate_archivist',
      superior: '심연 기록소', linkText: '〈자수정의 기록자〉 (idra-archivist, 18.8m)',
      linkMachineId: 'idra-archivist',
      duty: '제국력→신력 연대기 봉인 · 금기 유물 감시',
      artNote: 'subordinates-4-v2.webp 4번째 타로(자수정) — 서책을 든 심연 기록관'
    }),
    Object.freeze({
      id: 'idra-record-assistant', systemId: 'idra', order: 12, status: 'draft',
      title: '기록 보조 · 사서', roleSlot: 'record_assistant',
      superior: '아르카 게이트 기록관', linkText: '부유 거울 성소',
      linkMachineId: 'idra-archivist', charId: null,
      duty: '옛 주인의 잔향 로그 대조 · 유실 문서 추적'
    })
  ]);

  /* 교역/정비 로그 담당 슬롯 매핑 (로그에 draft 직위를 연결) */
  var TRADE_CLERK = Object.freeze({
    aurelion: 'aurelion-court-herald',
    selene: 'selene-council-scribe',
    carcados: 'carcados-apprentice',
    idra: 'idra-record-assistant',
    'arka-gate': 'idra-gate-archivist'
  });
  var ROUTE_OBSERVER = 'carcados-route-keeper';
  var MACHINE_STAFF = Object.freeze({
    'golden-shadow': Object.freeze(['aurelion-chief-maintainer', 'aurelion-maintenance-crew']),
    'silver-dawn': Object.freeze(['selene-maintenance-director']),
    'imperial-guard': Object.freeze(['aurelion-guard-captain']),
    'carcados-artisan': Object.freeze(['carcados-forge-master', 'carcados-apprentice']),
    'idra-archivist': Object.freeze(['idra-gate-archivist', 'idra-record-assistant'])
  });

  function byId(id) {
    for (var i = 0; i < STAFF_POSITIONS.length; i++) if (STAFF_POSITIONS[i].id === id) return STAFF_POSITIONS[i];
    return null;
  }
  function bySystem(systemId) {
    return STAFF_POSITIONS.filter(function (p) { return p.systemId === systemId; })
      .sort(function (a, b) { return a.order - b.order; });
  }
  function byMachine(machineId) {
    var ids = MACHINE_STAFF[machineId] || [];
    return ids.map(byId).filter(Boolean);
  }
  function tradeClerk(siteId) { var s = byId(TRADE_CLERK[siteId]); return s ? [s] : []; }
  function routeObserver() { var s = byId(ROUTE_OBSERVER); return s ? [s] : []; }

  var API = {
    META: STAFF_META,
    POSITIONS: STAFF_POSITIONS,
    COUNT: STAFF_POSITIONS.length,
    TRADE_CLERK: TRADE_CLERK,
    ROUTE_OBSERVER: ROUTE_OBSERVER,
    MACHINE_STAFF: MACHINE_STAFF,
    byId: byId, bySystem: bySystem, byMachine: byMachine, tradeClerk: tradeClerk, routeObserver: routeObserver
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  global.ARKA_STAFF = API;
})(typeof window !== 'undefined' ? window : globalThis);
