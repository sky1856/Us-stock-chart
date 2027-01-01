# 아르카 세계 시뮬 고급화 — 다크뮤즈엔진 모듈 v2.0.1

순수 로직. `verified=false`, `applied=false` — 본편 배선·실기기 검증 전 완료 아님.
머지 금지, 닷 exact-head 검수 대기. v1(생활/시대/외교, #1040)과 영역 분리.

## 고급화 내용

- **관계 그래프**: ally/rival/mentor/family/oath, 강도 -100..100, 같은/다른 세력 표류,
  극단 강도에서 결투·서약 사건 유발.
- **다차원 감정**: joy/anger/fear/trust 각 -100..100, 사건으로 변화, 매일 0으로 감쇠.
- **세대교체**: 수명 도달 시 후계자(18세, generation+1) 승계, 관계 강도 절반 상속,
  애도 연쇄.
- **사건 연쇄**: festival→oath, duel→betrayal→duel, rescue→oath, discovery→festival.
  깊이 상한 8, 큐 상한 4096으로 폭주 방지. 모든 기록에 causeSeq로 원인 추적.
- **관찰자 연대기**: `chronicle(minSignificance)` 중요도 필터, 해시체인 기록.

## 계약

- 결정적: 같은 정의+시드 = 같은 역사. 분할 전진 = 일괄 전진.
- `advanceTo(day,{maxDays})` 작업 예산, 같은 날 no-op, 회귀 거부.
- 평문 입력만(getter/Proxy/`__proto__`/위조 플래그 거부·무시).
- 저장/복원: 정의 지문·리비전·해시체인 전체 검증 후 원자 커밋, 롤백 금지.
- 저장 무결성(v2.0.1, 닷 HOLD #1041): `revision===day` 결합, 연대기
  checkpoint/recordSeq/보유 구간·기록 하한·day=0 초기 상태 결합, 전체 상태를
  묶는 `integrity` 해시, 알 수 없는/누락 필드 거부. 같은 revision의 다른
  상태로는 살아있는 인스턴스를 교체할 수 없고(최신 권위), 동일 상태만 멱등
  복원된다. 무결성 해시는 변조 탐지용이지 인증이 아니다 — 새 인스턴스 복원의
  신뢰는 `expectedRevision`/호스트 권위가 정한다.
- 상한: 에이전트 512, 관계 8192, 기록 20000, 1000년.

## QA

```sh
node --test arka-cluster/sim/qa/test_arka_world_sim_v2.mjs
```

16/16 (결정성, 정확히-한-번, 감정/관계 경계 50년, 세대교체, 사건 연쇄 원인 추적,
연대기 필터, 저장·복원·변조 거부, 같은 revision 시간 롤백/연대기 소실 거부,
재봉인 위조 거부, 적대적 입력, 100년 장기 실행).
