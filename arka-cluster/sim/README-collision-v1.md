# 아르카 충돌 다크엔진 모듈 v1.0.0

순수 로직 충돌 모듈. 아르카 성단(독립 세계, 우주 테라리움)용이며 다크 솔트와 분리된다.
빔·미사일·실드·폭발·비행은 별도 모듈 담당이고 이 모듈은 충돌만 다룬다.

- **상태: verified=false, applied=false**
- 본편 배선·렌더·실기기 **미검증**. 모듈 QA 통과는 머지/배선/기기 승인 아님.
- 닷 exact-head 검수 전 머지 금지.

## 파일

- `arka-collision-v1.js` — 모듈 본체 (의존성 없음, ESM)
- `qa/test_arka_collision_v1.mjs` — QA (`node --test qa/test_arka_collision_v1.mjs`, 44/44)
- `README-collision-v1.md` — 이 문서

## 기능

- 원(2D)/구(3D) 충돌 판정 — `z`/`vz` 생략 시 0, 같은 코드 경로
- 균일 그리드 광역 단계 — swept AABB(이전→현재 위치 + 반경)를 셀에 삽입,
  거대 개체는 전용 버킷으로 셀 폭주 방지, 후보 쌍 중복 제거 + id 정렬
- 상대속도 기반 충돌 강도 — `impactSpeed`(법선 방향 접근 속도),
  `intensity = min(1, impactSpeed / 100)`
- 분리/반발 해소 — 침투량을 역질량 비율로 나눠 접촉 상태로 분리,
  반발 계수(restitution) 임펄스, 접선 속도 유지(마찰 없음), 정적 개체 불동
- 터널링 방지 — 상대 운동 구간 vs 반경 합 구의 swept TOI 검사,
  통과 충돌 시 접촉 시점 위치로 되돌린 뒤 분리/반발
- 결정적 틱 — Date/random 미사용, 판정은 적분 직후 스냅샷 기준 일괄 수집 후
  id 정렬 순서로 순차 해소
- 정확히-한-번 이벤트 — 접촉 에피소드 단위. 접촉 지속 중 재발행 없음,
  분리 후 재접촉 시 재발행. 활성 쌍은 저장/복원에 포함

## API

```js
import {
  createCollisionWorld, addEntity, removeEntity, setVelocity,
  step, serialize, restore, getState, disposeWorld, circlesOverlap,
} from './arka-collision-v1.js';

const { world } = createCollisionWorld({ cellSize: 64, maxEntities: 1024, restitution: 0.5 });
addEntity(world, { id: 'ship-1', x: 0, y: 0, vx: 10, vy: 0, radius: 12, mass: 3 });
addEntity(world, { id: 'planet', x: 200, y: 0, radius: 80, static: true });
const r = step(world, { tick: 0, dt: 1 / 60 });
// r.events: [{ type:'collision', tick, aId, bId, impactSpeed, intensity,
//              normal:{x,y,z}, penetration, swept, toi }]
const { snapshot } = serialize(world);
restore(world, snapshot, { expectedRevision: snapshot.revision });
```

모든 호출은 `{ ok:true, ... }` 또는 `{ ok:false, error:{ code, message } }`를 반환하고,
실패 시 상태는 바뀌지 않는다.

## 계약 하드닝

- 평문 입력만: getter/setter, `__proto__`/`constructor`/`prototype` 키, 심볼 키,
  알 수 없는 필드, 클래스 인스턴스 거부. 입력은 own-property 디스크립터로
  스냅샷하며 caller getter를 호출하지 않는다. Proxy 트랩이 던지거나 재진입하면
  typed rejection으로 fail-closed (무해한 Proxy 데이터도 평문 복사본만 보관).
- 숫자 경계: NaN/Infinity 거부, 반경 `(0, 1e4]`, 좌표 `±1e6`, 속도 `±1e5`,
  질량 `(0, 1e6]`, `dt (0, 1]`, 틱은 음이 아닌 안전 정수.
- 개체 수 상한: `maxEntities` 기본 1024, 최대 4096. 상한 초과 추가 거부.
- 틱: 단조 증가. 같은 틱+같은 dt 재호출은 no-op(`replayed:true`, 이벤트 재발행 없음),
  같은 틱+다른 dt는 `TICK_CONFLICT`, 역행은 `TICK_REGRESSION`.
- 저장 복원: 전체 스키마 + 지문(fingerprint) + 리비전 검증 후 원자 커밋.
  `expectedRevision` 필수. 리비전 롤백 금지(`ROLLBACK_REJECTED`),
  같은 리비전+다른 지문은 `LINEAGE_CONFLICT`, 같은 지문은 no-op.
  지문은 무키 해시라 변조 탐지용일 뿐 호스트 권한 증명이 아니다.
- 재진입 펜스: 스냅샷 도중 nested mutator 거부, dispose가 끼어들면 바깥 커밋 중단.
- 위조 월드 객체 거부 (WeakSet 레지스트리).

## QA 범위

`node --test` 44건: 판정 경계(접촉/겹침/분리), 3D 구, 강도 단조성·상한,
질량비 분리, 정적/양쪽 정적, 중심 일치 결정적 법선, 터널링(단방향/양방향/빗나감),
정확히-한-번(지속/재접촉/복원 후), 쌍 중복 방지, 결정성(지문 동일),
틱 replay/conflict/regression/경계, 적대적 입력(NaN·getter·Proxy·`__proto__`·재진입·
스냅샷 중 dispose), id 계약, 개체 상한 경계, 복원 변조/롤백/라인리지,
그리드 vs brute-force 쌍 완전성, 1024개체 성능 경계, 밀집 클러스터 쌍 유일성.

## 미검증 / 다음 단계

- 본편(아르카 화면) 배선, 렌더 연동, 실기기 성능 — 전부 미검증
- 마찰, 회전, 비구형 형상, 연속 접촉 솔버 반복 — v1 비범위
- 닷 exact-head 검수 대기
