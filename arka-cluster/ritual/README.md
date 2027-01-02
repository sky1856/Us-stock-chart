# 아르카 의식·공명 v1
순수 로직, 렌더 초코 담당, verified=false applied=false

## 파일
- `arka-ritual-sequence-v1.js` — 의식 15종(머신 5 × 3티어) 시퀀스
- `arka-resonance-sync-v1.js` — 공명(rate 0..100)·해금·과부하
- `qa/test_arka_ritual_v1.mjs` — `node --test qa/test_arka_ritual_v1.mjs`

## 호스트 계약 (DOT HOLD #1051 수정)
의식은 공명 해금 없이는 실행되지 않는다. 공명은 생성 시점에 바인딩한다:

```js
import { createRitualSystem } from "./arka-ritual-sequence-v1.js";
const { ritual, resonance } = createRitualSystem({ resonanceInit: 50 });
// 또는 직접: createRitual(RITUALS, createResonance(50))
ritual.start("ritual-15", {}); // tier3: 공명 >= 85 필요, 아니면 {ok:false, reason:"locked"}
```

- 티어: 머신별 1/2/3번째 의식 = tier 1/2/3. 해금 임계값 30/60/85
  (`ritual-tier1/2/3`, 85부터 `awakening`).
- 호스트 미바인딩 시 `start`는 fail-closed: `reason:"resonance-required"`.
- `start(id, req)`의 req는 빈 plain object만 허용. 호출별 `{unlocked:[...]}`
  같은 자기 신고는 권위가 아니며 스키마 오류로 거부된다.
- 매 `start`마다 호스트 스냅샷을 다시 읽어 검증한다: `unlocked`가 rate에서
  유도되는 값과 정확히 일치해야 한다(rate 0이 tier3 주장 시
  `reason:"resonance-invalid"`). 호스트는 공명을 자기 `createResonance()`
  상태에서 공급해야 하며, 클라이언트 입력에서 가져오면 안 된다.

## 과부하 (overload)
- rate >= 95 진입 시 `overloaded=true`, `status:"overloaded"`.
- rate < 85로 떨어져야 해제(히스테리시스). 과부하 중 양수 delta 거부,
  의식 시작 거부(`reason:"overloaded"`).
- 해소: 음수 delta로 배출하거나 `rest()`(과부하 중 -3/tick 배출 후 회복).
- `rest()` 회복은 94(`REST_CEILING`)를 넘지 않아 휴식만으로 과부하가 되지 않는다.

## 정의 스키마·불변 복사
외부 정의는 생성 시 검증 후 동결 복사본만 내부에 보관한다. 호출자가 원본
정의/배열/`list()` 결과를 나중에 바꿔도 동작은 변하지 않는다.
필수 키 정확히 11개: `id, machine, name, windup, active, recovery, energy,
heat, haloStage, tier, cooldown`. 범위: energy/heat 0..100(음수 에너지로
에너지 생성 불가), 단계 1..3600틱, haloStage 0..6, tier 1..3,
cooldown 0..10000. 중복 id, getter, 추가/누락 키는 throw.

## 예산 경계
- `advance(n)` / `rest(n)`: 0..1,000,000틱, 초과 시 throw + 상태 무변경.
  해석적(analytic) 진행이라 최대값도 O(단계 수)로 즉시 끝난다.
- 이벤트는 최근 256개만 보관(링), `eventsDropped`와 `seq`로 절단이 명시되며
  스냅샷 JSON은 64KiB 예산 이내다.
