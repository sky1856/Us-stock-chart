# 다크 솔트 (DARK SALT) — 레고 블록 조립 현황 (BLOCKS LIST)

> 《다크 솔트 (DARK SALT)》 = **다크 RPG 3D 핵앤슬래시(메인)** + 상인 무역(서브) 풀 RPG.
> 이 문서는 PR 생성 시점의 모듈 조립 현황과, 뮤즈·닷·초코가 나눠 만든 블록의 연결 상태를 기록한다.

## 1. 초코 본체 블록 (이 브랜치 `choco/medieval-guild-diablo-dungeon`에서 구현 완료)

| 블록 | 파일 | 상태 | 요약 |
|---|---|---|---|
| 심연 스키마 | `src/dungeon/schema.js` | ✅ | 장비 6슬롯·인벤토리·강화석·용병/스토리 동료·연대기·원정(floor 0=거점 마을, 1~3층) 정규화(구세이브 안전) |
| 심연 규칙 | `src/dungeon/rules.js` | ✅ | 3층 던전·적 5종(아즈고라스 포함)·장비 20종·드롭/분해·플레이어 스탯(장비 즉시 반영)·스킬/물약·주인공 클래스 3종 스킬·용병 4종·스토리 동료 3인·거점 시설 7종 |
| 스토리 3막 | `src/dungeon/story.js` | ✅ | ACTS 1~3 · STORY_BEATS(선택지·호감도 포함 8비트) · chronicle/pendingBeats/storyProgress · WORLD_CONTEXT |
| Gemini BYOK | `src/dungeon/banter.js` | ✅ | 동료 대사 선택 기능. 키는 `sessionStorage`(탭 세션)에만 임시 보관·창 닫으면 소멸, 콘솔 로그·하드코딩·영구 저장 없음. 실패·타임아웃·오프라인 시 로컬 대사 즉시 폴백 |
| 3D 핵앤슬래시 엔진 | `src/dungeon3d.js` | ✅ | Three.js + UnrealBloomPass, 쿼터뷰 추적 카메라, 3D 거점 마을(고딕 가옥 7채·룬 광장·깃발·모닥불 연기·포탈), 1층 지하묘지/2층 피의 회랑/3층 불타는 심연 제단(아즈고라스 레이드: 예고 장판·광폭화 50%·돌진/휩쓸기/지옥불 폭격), 파티 AI(리아·코르반+동료/용병 최대 5인), POE2식 구르기 회피(무적 프레임, Space/회피 버튼), 적 처치 플라스크 자동 충전, 직업별 3D 무기/망토/후드/스킬 이펙트, CanvasTexture 석조(1024px, bump/roughness) |
| 다크 RPG HUD·UI | `src/dungeon_ui.js` + `styles/dungeon.css` | ✅ | HP/MP 구체, 6슬롯 철제 스킬바+XP, 원형 미니맵, 보스 HP 바(광폭화 태그), 대상 바, 파티 HP 바, 퀘스트/층 트래커, 전리품 빛기둥 라벨, 장비/동료/연대기 드로어, 스토리 모달·컷신 MP4(3편, 소리 켜기/건너뛰기/연대기 재생), 승리/패배 배너, 거점 시설 패널, BGM 2곡(town/battle) |
| 상태 전이 | `src/fsm.js` | ✅ | DUNGEON 페이즈 및 ENTER_DUNGEON/DUNGEON_KILL·PICKUP·DESCEND·VICTORY·NEXT_RUN·DEFEAT·EXIT·WARP·TO_VILLAGE·INN·BUY_POTION·HIRE·TOGGLE_ALLY·EQUIP/UNEQUIP/SALVAGE·STORY_SEEN/CHOICE |
| 성장 확장 | `src/rpg/progression.js` | ✅ | `state.rpg.dungeon` 기본값 · `heroClass: warrior|mage|rogue` (+구세이브 정규화). 다른 폴더 import 없이 폴더 경계 유지 |
| UI 통합 | `src/ui.js` + `index.html` | ✅ | 타이틀 《다크 솔트》·클래스 선택 카드 3종, 시작 → 거점 마을 직행, HUD에서 「세계지도 · 상인 거래」 서브 전환, 심연 장비 드로어 탭, 의뢰/이벤트의 "심연 던전으로 출동" 버튼, Gemini 설정(키 입력 type=password) |
| 세계지도 3D | `src/world3d.js` | ✅ | `MAP = 2.2`, 심연 랜드마크 3종(고딕 지하묘지·불타는 심연 제단(레이드)·잊힌 심연의 관문) 탭 진입, EffectComposer/Bloom 실패 시 `renderer.render` 폴백 + 컨텍스트 로스트 복구 |
| 오디오 | `src/audio.js` + `assets/audio/` | ✅ | Web Audio SFX 추가(타격·치명타·스킬·포탈·전설 등) + BGM MP3 2곡(`guild-bgm-town.mp3`, `guild-bgm-battle.mp3`) 자동 전환·음소거 연동 |
| 컷신 영상 | `assets/videos/` | ✅ | `guild-cutscene-act1.mp4`(1막 시작) · `act2.mp4`(2막 심연 돌입) · `act3.mp4`(3막 보스 조우) — 재인코딩 없이 복사, `<video playsinline autoplay muted>` + 소리 켜기/건너뛰기 |
| 자동 QA | `qa/dungeon.html` · `qa/dungeon_tests.js` · `qa/live_dungeon.py` · `qa/run_qa_browser.py` | ✅ | 단위/전이/스토리/BYOK 48건 + 실화면 E2E(데스크톱 1440×900·모바일 844×390, 콘솔 에러·404 0건) |

## 2. 뮤즈 PR #76 머지 완료 블록 (origin/main `0084b3cd`)

| 블록 | 파일 | 상태 | 본체와의 연결 |
|---|---|---|---|
| 동료/연대기 모듈 | `src/rpg/companions.js` | ✅ 머지됨 | 본체는 `src/dungeon/rules.js`의 `STORY_COMPANIONS`·`companionLevel`/`companionAffinity`·`activeExtraAllies`와 같은 의미 모델을 쓴다. 조립 단계에서 companions.js API → rules.js 브리지 어댑터로 교체·병합 가능(상태 필드 `state.rpg.dungeon.comp.{joined,active,xp,affinity}` 공유) |
| | `src/rpg/chronicle.js` | ✅ 머지됨 | 본체 `src/dungeon/story.js`의 `chronicle(state)`/`pendingBeats`/`storyProgress`가 화면 드로어 [연대기] 탭과 스토리 모달을 담당. chronicle.js는 같은 연대기 배열 포맷으로 조립 단계에서 합친다 |
| | `qa/rpg_companions_test.js` | ✅ 머지됨 | 기존 QA(run.html 81/81·rpg_muse.html 46/46)와 함께 통과 유지 |

> 두 파일은 이 브랜치에서 수정하지 않았다(충돌 0). 조립 시 `src/dungeon/story.js`·`rules.js`의 데이터를 companions.js/chronicle.js 인터페이스로 옮겨 달아주면 된다.

## 3. 뮤즈 추가 배정 4종 (아직 미머지 — 본체에 임시 구현 존재)

| 블록 | 뮤즈 배정 | 본체 임시 구현 위치 | 조립 방식 |
|---|---|---|---|
| `hero_classes.js` | 주인공 클래스 3종 | `src/dungeon/rules.js` — `HERO_CLASSES`, `HERO_CLASS_ORDER`, `CLASS_SKILLS`, `classSkills()`, `classSkillBars()`, `heroClassOf()` + `dungeon3d.js` `applyHeroClass()` | `state.rpg.heroClass` ('warrior'|'mage'|'rogue')와 스킬 id만 맞으면 그대로 교체 가능. 스킬 fx 종류(`spin/cone/dash/buff/meteor`)를 유지하면 엔진 수정 없이 동작 |
| `boss_raids.js` | 보스 레이드(아즈고라스·광폭화·예고 장판) | `src/dungeon/rules.js` `ENEMIES.azgorath`, `BOSS_ENRAGE_PCT`, `RAID_FLOOR`, `RAID_REWARD` + `dungeon3d.js` `BOSS_PATTERN`, `updateBoss()` | 패턴 표(PATTERN)를 모듈로 빼면 `updateBoss`가 읽는 형태 그대로 교체 |
| `alchemy_craft.js` | 연금술/제작(물약·전투 영약·강화석) | `src/dungeon/rules.js` — `POTION_CHARGES`, `DUNGEON_BUY_POTION`(fsm), `salvageValue()`, `dg.stones` | 제작(강화) UI는 드로어 [장비] 탭에 "강화석 사용 강화" 버튼으로 붙일 자리만 남김(현재 강화석 적립·표시·분해까지 구현) |
| `items_legendary.js` | 전설 아이템 세트·어픽스 | `src/dungeon/rules.js` — `DUNGEON_GEAR` 20종(일반 6·희귀 7·전설 7), `DROP_TABLES`, `rollKillLoot()` | 장비 id·슬롯·stats 키(atk/def/hp/mp/crit/speed)만 유지하면 드롭·분해·스탯 반영이 자동 연결 |

## 4. 닷(DOT) 검수 · 밸런스 기준 (반영 확인)

- [x] **BYOK 보안**: Gemini 키는 저장소 코드·영구 저장소(`localStorage`)·로그에 남지 않음. `sessionStorage` 임시 보관 + `AbortController`+타임아웃(기본 3.5s) 폴백. 키 입력은 `type=password`·마스킹 표시. (`qa/dungeon_tests.js` D43~D48이 소스 스캔까지 검증)
- [x] **키 없이 기본 플레이 가능**: Gemini 미설정·오프라인·할당량 초과·타임아웃 모두 로컬 대사로 폴백. 실시간 전투 판단은 100% 로컬(시드 PRNG `vr()`), `Math.random` 사용 0건(`qa/lint_modules.py` 통과).
- [x] **완전 격리(초코↔닷·뮤즈 [RULE 0])**: 모든 변경은 `medieval-guild/` 안에만 존재. `index.html`·`ai-quant/`·`hq/`·`scripts/` 등 저장소 다른 경로 무변경.
- [x] **엔진 순수성**: `src/rpg/*.js`는 다른 폴더를 import하지 않고 DOM·전역·난수 없음. 상태 변경은 fsm 복제본에서만.
- [x] **밸런스(데이터 드리븐)**: 적·보스 HP/공격, 스킬 마나·쿨다운, 드롭 확률·등급, 은화 보상은 `rules.js` 상수로 분리. 50% 광폭화에서 패턴 주기가 짧아짐.
- [x] **QA 불변식 유지**: `qa/run.html` 81/81 · `qa/rpg_muse.html` 46/46 · `qa/dungeon.html` 48/48 · 실화면 E2E 통과.

## 5. 최종 조립 체크리스트 (앞으로 할 일)

- [ ] 뮤즈 `companions.js` · `chronicle.js` ↔ `src/dungeon/rules.js`/`story.js` 데이터 브리지 연결(중복 정의 제거)
- [ ] 뮤즈 `hero_classes.js` · `boss_raids.js` · `alchemy_craft.js` · `items_legendary.js` 머지 후 본체 임시 구현과 스키마 diff 확인 → 테스트 통과 시 교체
- [ ] 강화석 장비 강화(대장간) UI — 드로어 [장비] 탭에 추가(스키마 `stones`, `salvageValue` 준비됨)
- [ ] 스토리 동료 전용 스킬 3종 연출 고도화(카엘라 화염 폭발·세라 치유 성역·발렌 창 돌격) — 현재 기본 kind(fire/holy/spear) 동작
- [ ] 라이브 배포 후 모바일 실기기에서 BGM·컷신 자동재생 정책(첫 터치 후 재생) 확인
- [ ] `qa/run_qa_browser.py`가 `run.html`의 81/81을 DOM 텍스트로도 판정하도록 결과 추출 보강(현재 PASS 텍스트 확인)
