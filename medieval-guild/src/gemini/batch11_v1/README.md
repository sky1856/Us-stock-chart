# Dark Salt — GEMINI Batch 11 (`batch11_v1`)

순수 ESM 초안 모듈 5종 (외부 의존성 0 · import 0 · `Math.random` 미사용 · `medieval-guild/src/gemini/batch11_v1/` 격리).
배정 댓글: `https://github.com/sky1856/Us-stock-chart/pull/1#issuecomment-8113388963` (2026-12-27 15:00 KST, 박지훈 님 승인).

## 포함 모듈
1. `wild_horse_taming_v1.js` — 무안장 야생마 길들이기 & 가죽 안장/기사 안장/마갑 분리 장착 상태 머신 (군마 175% / 질주 상한 210% = 8.82 m/s, 시드 기반 결정론적 난수)
2. `bowstring_fx_policy_v1.js` — 활시위 8단계 등급 발광/불꽃 쉐이더 정책표 및 `setDraw(0..1)` 곡선 계산기 (일반~영웅 OFF, 세트 에메랄드, 전설 `#F5C542`, 유니크 `#FF6D1A`, 신화 `#E53935` 이중 오라 + 성능 가드)
3. `detail_prop_interaction_v1.js` — 여관·오두막·던전 디테일 소품 10종 상호작용 & 연출 원장 (조사/획득/버프/단서/장식, 한국어 다크 판타지 툴팁, 1회성/거리/생존 가드)
4. `combat_speed_balance_v1.js` — 이동·공격 속도 통합 밸런스 계산기 (도보 4.20 m/s, 신발 +4~20%, 벌꿀 빵 +10%, 도보 상한 135% = 5.67 m/s, 군마 175/210%, 장갑 +0~22%, 공속 상한 165%, 동결 하한 및 버프 만료 복구)
5. `aggro_leash_director_v1.js` — 선공/비선공 & 몰림 방지 AI 디렉터 (비선공 들쥐/잿빛 슬라임, 동시 추적 상한 필드 2 / 보스+부하 3 / 던전 3~4, 리쉬 12~14m, 공격 시차 0.4~0.7s, 안전지대 즉시 해제)

## 공통 보안·안전 설계 (Batch 8~10 리뷰 반영)
- 모든 외부 입력 객체 및 배열 요소에 `Object.getOwnPropertyDescriptor` 기반 **own data descriptor** 스냅샷 적용 (getter/accessor 0호출 차단, sparse hole / custom `Symbol.iterator` / Proxy 트랩 예외 fail-closed).
- 암묵적 타입 강제변환(`toString`/`valueOf`) 차단 (`typeof` 엄격 검증).
- 실패 시 부분 반영 금지(preflight 후 단일 반환), 반환 객체/배열 `Object.freeze` 방어적 복사.
- `MAX_REVISION = 1_000_000_000`, `MAX_TIME_MS = 1_000_000_000_000` 등 안전 상한 적용.
- 상태 변경 반환값에 `applied: false, verified: false, requiresHostCas: true` 명시 (실제 영속 host CAS/본편 배선 전 미적용).

## 미검증 한계
- 본편(`act1.html` 등) 미배선·실기기/WebGL 미검증.
- 영속 host CAS 및 실제 인벤토리/퀘스트/소켓 원장 연동은 초코·뮤즈 통합 시 연결 필요.

## 검증 실행
```bash
node --test qa/test_batch11.mjs
```
