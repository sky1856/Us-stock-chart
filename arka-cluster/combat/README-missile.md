# 아르카 미사일 다크엔진 모듈 v1.0.0

순수 로직. 렌더·본편 배선 없음. `verified=false`, `applied=false`.

- 파일: `arka-missile-v1.js`, QA `qa/test_arka_missile_v1.mjs` (18/18)
- 유도: 예측 위치 조준 + 선회율 상한, 정수 고정소수점, 결정적 시드
- 근접신관·무장 지연·연료(수명)·기만(ECM vs 내성, 시커 진입 시 1회 판정)
- 근접방어 요격(사거리·쿨다운·결정적 판정), 탄약·살보·재장전
- 행성 프리셋 4종은 속도/선회/신관/살보/기만내성 구조가 다름
- 발사 `requestId` 멱등(같은 페이로드 no-op, 다른 페이로드 충돌 거부)
- 피해는 `detonated-hit` 후보 사건(`applied:false`)으로만 내보냄, 적용은 호스트 몫
- 평문 입력만(getter/Proxy/`__proto__` 거부), 저장 복원 원자 커밋·롤백 금지·해시체인 검증

```js
import { createMissileSystem } from './arka-missile-v1.js';
const sys = createMissileSystem({
  seed: 42,
  launchers: [{ id: 'fighter-1', preset: 'selene', pos: { x: 0, y: 0, z: 0 }, ammo: 10 }],
  defenses: [{ id: 'pd-1', pos: { x: 50000, y: 0, z: 0 }, range: 60000, killPermille: 500 }],
});
sys.launch({ requestId: 'r1', launcherId: 'fighter-1', targetId: 'enemy-1', targetPos: { x: 100000, y: 0, z: 0 } });
const { events } = sys.step({ targets: [{ id: 'enemy-1', pos: { x: 100000, y: 0, z: 0 }, ecmPermille: 200 }] });
```
