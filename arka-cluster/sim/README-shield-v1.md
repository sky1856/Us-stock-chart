# 아르카 실드 다크엔진 모듈 v1.0.0

아르카 성단(게임이 아닌 독립 세계, 우주 테라리움 / 다크 솔트와 분리)의 실드 순수 로직 모듈.
빔·미사일 모듈과는 독립이며 이 모듈은 실드만 담당한다.

- **verified=false / applied=false** — 본편 배선·렌더·실기기 미검증. 모듈 QA 통과는
  머지 승인, 호스트 통합, 실기기 검증이 아니다.
- 파일: `arka-shield-v1.js` (순수 로직), `qa/test_arka_shield_v1.mjs` (QA)
- 실행: `node --test qa/test_arka_shield_v1.mjs`
- 로딩: CommonJS `require` 또는 브라우저 전역 `ArkaShieldV1` (배선은 아직 없음)

## 행성별 특성

| 행성 | 방식 | 특성 |
|---|---|---|
| 아우렐리온 `aurelion` | 대칭 고출력 | 용량 ×1.4, 8섹터 균등, 피격 흡수를 전 섹터에 균등 분산(섹터 지정 무관), 과부하 임계 최고 |
| 셀레네 `selene` | 사선 고속충전 | 용량 ×0.85, 충전 ×1.9, 사선 입사(incidence ≥ 0.65) 시 편향 + 흡수량의 10% 충전 버스트, 쿨다운 최단 |
| 카르카도스 `karkados` | 비대칭 모듈형 | 용량 ×1.1, 시드 기반 비대칭 6모듈, 모듈별 독립 붕괴/재가동(다른 모듈 무영향) |
| 이드라 `idra` | 동심링 다층 | 용량 ×1.25, 외/중/내 3링(50/30/20%) 순차 캐스케이드 흡수, 링별 충전 속도·쿨다운 독립 |

## 모델

- 상태: 세그먼트별 `charge`(현재 에너지)/`capacity`/`heat`/`state`(online|cooldown).
- `advance({steps|toTick, powerInput, budget})`: 틱 전진. 충전(전력 입력 비례) − 누설,
  과충전 초과분은 과부하 열로 전환, 열은 틱마다 감쇠. 열이 임계를 넘으면 과부하 붕괴.
  `budget`(세그먼트-스텝 단위)만큼만 부분 전진하고, 남은 전진은 `advance({budget})`로 재개한다.
  부분 전진 중에는 피격/방전을 명시 거부한다(`ADVANCE_PENDING`).
- `applyHit({hitId, tick, energy, sector?, incidence?})`: 흡수/관통/편향으로 분해되며
  `absorbed + penetrated + deflected = energy`. 과살상(관통 발생 + 입사 에너지가
  보유 충전의 과살상 배율 이상)이거나 열 임계 초과 시 해당 세그먼트 붕괴 →
  쿨다운 후 재가동 비율만큼 충전된 상태로 복귀.
- `discharge({dischargeId, tick, amount, sector?})`: 자발 방전. 보유 충전 부족 시
  부분 방전 없이 원자 거부(`INSUFFICIENT_CHARGE`).
- 결정성: 같은 행성+시드+입력열이면 항상 같은 상태/지문. 카르카도스 비대칭 가중치는
  시드에서 파생된다.

## 계약 하드닝

- 평문 입력만: getter/setter, Proxy(취소된 Proxy 포함), `__proto__`/`constructor`/`prototype`
  키, 클래스 인스턴스, 알 수 없는 키, NaN/Infinity, 음수/범위 밖 값을 명시 거부한다.
  입력 스냅샷 도중의 재진입 호출도 거부한다(`REENTRANT`).
- 원자성: 검증 완료 후 클론에 적용해 한 번에 커밋. 거부된 호출은 상태와 리비전을
  바이트 단위로 바꾸지 않는다.
- 정확히-한-번: 피격/방전 id 원장(최대 4096건). 같은 id+같은 내용 재호출은 부작용 없는
  `duplicate`, 같은 id+다른 내용은 `ID_CONFLICT` 거부. 원장이 가득 차면 새 항목은
  `LEDGER_FULL`로 명시 거부(중복 확인은 계속 가능).
- 틱 단조성: 과거 틱 회귀/미래 틱 피격 거부. 같은 목표 틱 재전진은 같은 입력이면
  no-op(`duplicate`), 다른 입력이면 `SAME_TICK_CONFLICT` 거부.
- 저장/복원: `serialize()`는 지문(fingerprint)을 포함한다. `restore(snapshot, {expectedRevision})`와
  `restoreShield(snapshot)`는 평문 검증, 파생 레이아웃 재계산 대조(용량/가중치 위조 탐지),
  범위 검증, 지문 검증을 모두 통과한 뒤에만 원자 커밋한다. 더 낮은 리비전 복원은
  롤백으로 거부(`ROLLBACK_REJECTED`), 같은 리비전 다른 상태는 `REVISION_CONFLICT`,
  다른 행성/시드/설정 스냅샷은 `IDENTITY_MISMATCH`.
  지문은 변조 탐지용일 뿐 호스트 권위(authority)가 아니다.
- `getState()`는 깊이 동결된 사본을 반환한다. 외부 변조가 내부 상태에 닿지 않는다.

## 미검증 범위

본편(호스트) 배선, 렌더링, 실기기 성능/동작, 빔·미사일 모듈과의 상호작용은
이 모듈에서 검증하지 않았다. 닷 exact-head 검수 전 머지 금지.
