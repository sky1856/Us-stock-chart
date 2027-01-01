# 아르카 폭발 다크엔진 모듈 v1.0.0

순수 로직 모듈. 폭발 반경/감쇠·연쇄 폭발·차폐/방향성·행성별 폭발 특성만 담당한다.
빔·미사일·실드·비행·충돌·렌더·호스트·네트워크는 담당하지 않는다.

- 파일: `arka-explosion-v1.js` (의존성 없음, ESM)
- QA: `qa/test_arka_explosion_v1.mjs` — `node --test qa/test_arka_explosion_v1.mjs` (23/23)
- **verified=false, applied=false** — 본편 배선·렌더·실기기 미검증. 모듈 QA 통과는
  머지 승인·호스트 통합·실기기 검증이 아니다.

## 행성별 특성

| 진영 | 구조 | 핵심 |
|---|---|---|
| 아우렐리온 | 태양륜 방사 | 고리(annulus) 프로파일(중심 400‰ → 고리 정점 1000‰) + 잔류 방사 구역 30틱 |
| 셀레네 | 사선 관통 | 방향 필수 광선형, 차폐 무시, 수직 폭 밖·후방 무효 |
| 카르카도스 | 용광로 연쇄 | 연쇄 깊이 +4, 연쇄 위력 ×1.25, 휘발성 개체는 hull 50% 손상에서도 기폭 |
| 이드라 | 기록 파동 | 무기 없음 원칙 — 피해 0, 동심링(0–3) 기록·선명도만, 연쇄 없음 |
| neutral | 표준 구형 | (1−d/R)² 감쇠 |

## 계약

- 결정적: 정수 고정소수점(‰), 시드+seq 파생 파편 메타데이터, `Math.random` 없음.
  같은 정의·같은 명령열은 항상 같은 결과.
- 정확히-한-번: `seq` 원장. 동일 seq+동일 payload 재호출은 부작용 없는 replay 영수증,
  동일 seq+다른 payload는 충돌 거부. 원장은 직렬화에 포함돼 복원 후에도 유지된다.
- 틱: `detonate`는 현재 틱에서만, `advance`는 단조 증가(같은 틱 no-op, 역행 거부,
  구간 상한 10000). 방사 구역은 틱마다 1회만 적용되고 만료된다.
- 연쇄: 휘발성 개체는 평생 1회만 기폭. 깊이 상한 8(+카르카도스 4), 큐 상한 256.
  상한 초과는 조용히 버리지 않고 `chain-truncated` 이벤트와 `truncated` 수로 남긴다.
  모든 연쇄 이벤트는 `causeSeq`/`rootSeq`/`depth`로 원인을 추적할 수 있다.
- 차폐: 차폐 원이 선분을 가로막으면 opacity‰만큼 감쇠(다중 차폐 곱연산). 셀레네만 관통.
- 방향성: `dirX/dirY`+`coneCosMilli` 원뿔 밖 개체는 무효(중심 개체 제외).
- 입력 하드닝: 평문만 허용. getter/Proxy 트랩/`__proto__`/클래스 인스턴스/미지 키/
  NaN/Infinity/음수/비정수 거부. 스냅샷 중 재진입 거부, 도중 dispose 시 커밋 중단.
  거부된 호출은 상태를 바꾸지 않는다.
- 저장/복원: 지문(fingerprint) 검증 후 원자 커밋. 롤백 금지(리비전 역행·동일 리비전
  상이 내용·원장 이력 소실 거부). 새 인스턴스 복원은 `expectedRevision` 권위 기대값 필수.
  지문은 변조 탐지용이며 호스트 권위가 아니다.

## 사용 예

```js
import { createArkaExplosion } from './arka-explosion-v1.js';
const sim = createArkaExplosion({
  seed: 42,
  bodies: [{ id: 'keg', faction: 'karkados', x: 0, y: 0, hull: 100,
             volatile: { power: 80, radius: 100 } }],
  blockers: [{ id: 'wall', x: 50, y: 0, radius: 10, opacityMilli: 500 }],
});
const receipt = sim.detonate({ seq: 'boom-1', tick: 0, faction: 'karkados',
                               x: 0, y: 0, power: 60, radius: 10 });
sim.advance({ toTick: 10 });
const snap = sim.serialize(); // restore(snap, { expectedRevision: snap.revision })
```
