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

## 3. Batch 1 — 1차 5블록 본체 조립 완료 (`choco/dark-salt-batch-1`, origin/main `77ed92c` 기준)

> 뮤즈 PR #77·#79·#80·#81·#82 의 `src/rpg/*.js` + `qa/rpg_*_test.js` 만 `git fetch` 후 checkout으로 흡수했다(뮤즈 PR 자체는 머지하지 않고, 본 PR 머지 후 superseded로 닫는다).
> 본체의 기존 6슬롯 장비·24칸 인벤토리·`state.rpg` 저장 형식·기존 QA(81/81·46/46)는 깨지지 않게 **어댑터**(`src/dungeon/rules.js`, `src/fsm.js`)로 경계를 맞췄다.

| 블록 (뮤즈 PR) | 파일 | 본체 어댑터(연결 지점) | 상태 |
|---|---|---|---|
| `hero_classes.js` (#79) | `src/rpg/hero_classes.js` · `qa/rpg_hero_classes_test.js` | `rules.js` — `HERO_CLASS_MUSE_ID`(warrior↔ash_knight·mage↔flame_mage·rogue↔shadow_assassin) · `HERO_CLASSES`/`CLASS_SKILLS`를 뮤즈 `HERO_CLASSES`·`getSkill`·`classStats`에서 생성(스킬 id·fx 슬롯은 3D 엔진 계약 유지). `heroTitleOf`·`heroLineOf`·`heroMuseStats` 노출. UI 타이틀·HUD 스킬바·드로어에 뮤즈 이름/칭호(예: `아셀 · Lv.1 · 잿빛 순례자`) 표시 | ✅ 조립 완료 |
| `boss_raids.js` (#80) | `src/rpg/boss_raids.js` · `qa/rpg_boss_raids_test.js` | `rules.js` — `BOSS_RAID_OF_ENEMY { azgorath: 'azgoras' }` · `bossRaidPhase`(70/40/15%·enrageSec) · `bossRaidPattern`(페이즈별 풀, 결정론 turn 순환) · `bossRaidDamage`(본체 보스 dmg 스케일 0.55배 어댑터) · `bossPartyScale`(3인 파티=1.0 정규화). `dungeon3d.js updateBoss`가 페이즈 전환 연출·패턴(원형 장판 `abyss_rift`/`salt_storm`, 직선 `lord_judgement`)을 뮤즈 패턴표로 고름 | ✅ 조립 완료 |
| `alchemy_craft.js` (#81) | `src/rpg/alchemy_craft.js` · `qa/rpg_alchemy_craft_test.js` | `rules.js` — `enhanceQuote`/`enhanceAttempt`(강화석 `dg.stones`=뮤즈 `iron_scrap` 1:1 + `salt_shard` + 은화, 성공률 95→35%, 실패 시 레벨 유지) · `craftQuote`. FSM `DUNGEON_ENHANCE`·`DUNGEON_CRAFT`. UI — 드로어 [장비] 탭 `⚒ 강화 +N → +N+1` 버튼, 대장간 시설=드로어, 연금술사 모달에 레시피 7종 제작 버튼(체력/마나 물약·힘/수호/활력 영약·숫돌·갑옷 보강재). 분해 시 `dismantle` 등급별 재료 추가 산출 | ✅ 조립 완료 |
| `items_legendary.js` (#77) | `src/rpg/items_legendary.js` · `qa/rpg_items_test.js` | `rules.js` — `LEGEND_SLOT_TO_BODY`(helm→helmet, amulet→ring: 7부위를 본체 6슬롯으로 매핑) · `museItemOf`/`gearOfInstance`/`equippedGearStats`(접사 5·보석 소켓·세트 2/4 합산, `aggregateStats` 상한) · `legendInstanceOf` · `rollKillLoot`가 전설 등급에 `generateItem({rarity:'legendary', dropId: makeDropId('dg', seq)})` + 동반 보석을 붙임. `DUNGEON_PICKUP`이 고유 uid 인스턴스 지급, FSM `DUNGEON_SOCKET_GEM`/`DUNGEON_EXTRACT_GEM`(makeGemTxId·processedGemTxIds 원장), 분해·장착·비교·UI 표시 호환 | ✅ 조립 완료 |
| `world_events.js` (#82) | `src/rpg/world_events.js` · `qa/rpg_world_events_test.js` | `fsm.js resolveFloorWorldEvent` — 1·2·3층 진입(입장·포탈·하강)마다 비밀 보물방(5%)·보물 고블린(8%, 턴 제한)·저주받은 궤짝(12%)을 결정론 rng로 굴려 정산. 보상 은화는 `settleWorldEventReward`로 `claimedEventIds` 원장과 함께 반영(중복 수령 차단), 성소 4종은 `activeShrines`로 층마다 `tickShrineEffects`·`shrineModifiers`가 `playerStats`에 반영. **닷 #82 리뷰 반영: 소수 은화 잔액 보존** — `Number.isSafeInteger` 제거 → `Number.isFinite(n) && n >= 0` (287.20896 + 18 = 305.20896), 어댑터 `settleSilver`도 반올림 제거 | ✅ 조립 완료 |

### 닷(#105) 후속 리뷰 2건 반영
- **`src/dungeon/banter.js` BYOK 보안 강화**: `sessionStorage`/`localStorage`/쿠키/IndexedDB **0건**(소스 주석까지 제거). Gemini 키는 사용자가 설정(☰)에서 `키 켜고 저장`을 누른 **현재 탭의 JS 메모리 변수(`memKey`)에만** 유지 → 새로고침·탭 종료 시 즉시 소멸. 설정 모달에 `GEMINI_NOTICE`("외부(Google Gemini)로 프롬프트가 전송되며 API 요금이 발생할 수 있고, 새로고침 시 키가 초기화됩니다") 명시. 키가 없으면 외부 호출 0회(단위 QA D44·D45 + 실화면 E2E에서 스파이 fetch 0회 확인).
- **`src/main.js` WebGL 실패 안내 분리**: `bootError(err, kind)` — `location.protocol === 'file:'` 일 때만 로컬 서버(`python3 -m http.server 8080`) 안내, 공개 HTTPS에서는 최신 브라우저·하드웨어 가속(GPU) 안내(`bootError('...', 'webgl')`).

### Batch 1 검증 결과 (2026-12-18)
| 스위트 | 결과 |
|---|---|
| `qa/run.html` (엔진 불변식 + HUD) | **81/81 PASS** |
| `qa/rpg_muse.html` | **46/46 PASS** |
| `qa/dungeon.html` (48 → **57건**: BYOK 6건 갱신 + D49~D57 Batch 1 9건) | **57/57 PASS** |
| `qa/muse_blocks.html` (흡수한 뮤즈 5블록 + companions/chronicle 단위 테스트, 브라우저 실행 하네스) | **6/6 파일 PASS** — hero_classes 34 · boss_raids 62 · alchemy_craft 41 · items_legendary 1479 checks · world_events 80(+소수 은화 4) · companions+chronicle 56 |
| `qa/lint_modules.py` | ✅ OK (모듈 27개) |
| `qa/live_dungeon.py --lite` 실화면 E2E | **데스크톱 36/36 · 모바일 35/35 PASS** (콘솔 에러 0 · HTTP 404 0) |
| 스크린샷 | `downloads/dark-salt-b1-village.png` · `dark-salt-b1-upgrade.png` · `dark-salt-b1-dungeon.png` (+ `-mobile` 3종) |

> 참고: 뮤즈 `qa/rpg_*_test.js` 는 `node:assert/strict`·`process.exit` 를 쓰는 node 전용 테스트라, 이 환경에 node 가 없어 `qa/muse_blocks.html`(importmap 으로 `node:assert/strict` 를 `qa/muse_assert_shim.js` 로 매핑)으로 브라우저에서 원문 그대로 실행했다. 파일 자체는 뮤즈 PR 원본과 동일(수정 없음).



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

- [x] **Batch 1 (1차 5블록)** — `hero_classes` · `boss_raids` · `alchemy_craft` · `items_legendary` · `world_events` 본체 어댑터 연결 + `#105` 리뷰 2건(BYOK 메모리 전용 · WebGL 안내 분리) + `#82` 소수 은화 보존 반영 (PR `choco/dark-salt-batch-1`, 사용자 승인 후 머지)
- [ ] 뮤즈 `companions.js` · `chronicle.js` ↔ `src/dungeon/rules.js`/`story.js` 데이터 브리지 연결(중복 정의 제거)
- [x] 강화석 장비 강화(대장간) UI — 드로어 [장비] 탭 + 연금술사 모달 제작 UI (Batch 1)
- [x] **Batch 2 (2차 5블록)** — `achievements`(#83) · `endgame_abyss`(#84) · `poe_gems_orbs`(#78) · `guild_base`(#86) · `monster_bestiary`(#88) 본체 어댑터(`src/dungeon/guild_modules.js`) 연결 + 닷 #112 리뷰 3건(화면 은화 정수 통일 · world_events 멱등 · ashen:geminiKey 1회 삭제) + 그래픽 2단 점프(장비 3D 실시간 외형 · 3안 리모델링 · 타격감/조명 · 전체 비율 조화 1.5배·카메라 0.62~0.69배) + 아이폰 전체화면/안전영역 + 솔로 시작·동료 순차 합류 (PR `choco/dark-salt-batch-2`, 사용자 승인 후 머지)
- [ ] 뮤즈 PR #77·#79·#80·#81·#82 — 본 PR 머지 후 superseded로 닫기(내용은 전부 이 브랜치에 흡수됨)
- [ ] `DUNGEON_KILL` 드롭의 전설 등급 외(rare/epic) 뮤즈 아이템 등급 확장 — 현재는 전설 등급만 뮤즈 `generateItem` 사용
- [ ] 스토리 동료 전용 스킬 3종 연출 고도화(카엘라 화염 폭발·세라 치유 성역·발렌 창 돌격) — 현재 기본 kind(fire/holy/spear) 동작
- [ ] 라이브 배포 후 모바일 실기기에서 BGM·컷신 자동재생 정책(첫 터치 후 재생) 확인
- [ ] `qa/run_qa_browser.py`가 `run.html`의 81/81을 DOM 텍스트로도 판정하도록 결과 추출 보강(현재 PASS 텍스트 확인)


## 6. Batch 2 — 2차 5블록(블록 6~10) 조립 현황 (2026-12-18)

| 블록 | 파일 | 상태 | 본체 연결 |
|---|---|---|---|
| 6 업적 #83 | `src/rpg/achievements.js` | ✅ | `state.rpg.guild.achievements` · 37종 평가 → 영구 보너스 `playerStats` 합산 · [길드] 탭 |
| 7 심연 균열 #84 | `src/rpg/endgame_abyss.js` | ✅ | `state.rpg.guild.abyss` · 아즈고라스 처치 후 1~20단계 · 1층 정화 1회 정산(completionId) · 포탈 모달 |
| 8 poe 젬·오브·패시브 #78 | `src/rpg/poe_gems_orbs.js` | ✅ | `guild.orbs`·`gemLinks`·`passives` · 오브→`equippedGearStats`, 젬 more→`cast()`, 패시브→`playerStats` · [제작] 탭 |
| 9 거점 시설 #86 | `src/rpg/guild_base.js` | ✅ | `guild.base` 5시설 0~5단계 · 강화 할인·물약 효능·용병 슬롯·창고·드롭 · 출전 5인 고정 |
| 10 정예 도감 #88 | `src/rpg/monster_bestiary.js` | ✅ | `guild.bestiary` · 종족 4종·killId 멱등·도감 보상(dmg/drop) 반영 |
| 어댑터 | `src/dungeon/guild_modules.js` | ✅ | 정규화·구세이브 마이그레이션(save.js)·매핑·헬퍼 |
| 그래픽 2단 점프 | `src/dungeon3d.js` | ✅ | 장비 3D 실시간 외형(무기 5종·등급·투구 3종·견갑·오라) · 3안 리모델링(영웅/동료/해골/악마/아즈고라스 날개) · 스워드 트레일·지면 균열·스파크 · 조명/바닥 대비 · `worldRoot` 1.5배+카메라 줌 인(비율 조화) |
| 아이폰 전체화면 | `index.html`·`manifest.webmanifest`·`styles/dungeon.css`·`src/ui.js` | ✅ | PWA 메타/매니페스트 · ☰ 시트 전체화면 버튼·안내 · safe-area · 모바일 퀘스트 박스 접기/펼치기(마나 구체 비겹침) |
| 솔로 시작·순차 합류 | `src/fsm.js`·`src/dungeon3d.js` | ✅ | 시작 아셀 1인 → 리아(1층 2처치)·코르반(1층 정화/2층)·카엘라·세라·발렌 |
| QA | `qa/dungeon_tests.js`(D58~D64) · `qa/live_dungeon.py`(45+45) · `qa/muse_blocks.html`(11파일) | ✅ | 전부 PASS |

## 7. Batch 3 — 3차 5블록(블록 11~15) + 그래픽·UI 2단 점프 (2026-12-18)

기준 `origin/main` `0e5577e`(PR #116) → 브랜치 `choco/dark-salt-batch-3`. 변경 파일 100% `medieval-guild/` 내부.

| 블록 | 뮤즈 PR | 파일 | 본체 연결 |
|---|---|---|---|
| 11 시즌 시련 | #87 `muse/rpg-seasons-trials` | `src/rpg/seasons_trials.js` (+`qa/rpg_seasons_trials_test.js`) | `state.rpg.guild.trials` · `run.hitsTaken/potionsUsed/elapsedSec`(fsm 인텐트 `DUNGEON_HIT`·`DUNGEON_POTION_USED`, 엔진 `runTelemetry()`) → `settleVictoryTrials` · 0층→1층 진입 시 지표 초기화 |
| 12 세력 평판 | #90 `muse/rpg-faction-reputation` | `src/rpg/faction_reputation.js` (+test) | `state.rpg.guild.factions` — 거래(BUY/SELL)·의뢰·처치(정예)·승리·시련으로 평판 누적 · `factionDiscountRateOf`/`factionQuote` 할인 · `GUILD_FACTION_UNLOCK` |
| 13 용병 전술 | #89 `muse/rpg-mercenary-tactics` | `src/rpg/mercenary_tactics.js` (+test) | `state.rpg.guild.tactics` · `GUILD_SET_STANCE`(진형 3종) · `resolvePartyCombo`(태그 조합 콤보) → `GUILD_COMBO_RESULT` → 엔진 `applyComboBonus` |
| 14 전리품 필터·도감 | #91 `muse/rpg-loot-filter-codex` | `src/rpg/loot_filter_codex.js` (+test) | `state.rpg.guild.lootFilter.settings` · `lootViewOfDrop` · 자동 분해(`autoDismantle` + `processedDropIds`, `DUNGEON_PICKUP_RESULT autoDismantled`) · `GUILD_LOOT_FILTER` |
| 15 인챈트·룬워드 | #92 `muse/rpg-enchant-runewords` | `src/rpg/enchant_runewords.js` (+test) | `state.rpg.guild.runes` · 인스턴스 `socketCount/runes/runewordId/enchantLevel` · `rollKillRune`(killId 결정론 시드) · `GUILD_RUNE_SYNTHESIZE`·`GUILD_ENCHANT`·`GUILD_SOCKET_RUNE` · `equippedGearStats` 룬 보너스 합산 |
| 어댑터 | — | `src/dungeon/guild_modules.js` 확장 | `normalizeGuildModules` 구세이브 마이그레이션 · `validateBatch3Modules` · 어댑터 헬퍼(`trialStatusOf`·`repFaction`·`guildRankOf`·`setPartyStance`·`resolvePartyCombo`·`setLootFilter`·`lootViewOfDrop`·`rollKillRune`·`runeStatsOfInstance`·`socketRunesCheck`·`synthesizeRune`…) |

### 3차 그래픽·UI·플레이 (steering 반영)
- **2.5D 실사 스프라이트 빌보드 11종** — `assets/sprites/sprite-{warrior,warrior-f,mage,mage-f,rogue,rogue-f,ranger,ranger-f,lia,skel,boss}.png`. 카메라를 바라보는 알파 빌보드 + 발밑 그림자 + 좌우 반전 + 통통 바운스·숨쉬기·공격 돌진 + 피격 흰색 플래시. 주인공 `setHeroVisual`(직업·성별), 장비 `applyEquipmentVisual`(등급 틴트·오라) 계약 유지.
- **남·여 4직업(궁수 ranger·활 bow)** — `rules.js` `HERO_CLASSES.ranger`(`multishot`/`pierce_shot`/`evade`/`hawk_eye`, `weaponType:'bow'`) · `state.rpg.heroGender`(`'M'|'F'`, `SET_HERO_GENDER`) · 타이틀에 성별 토글 · 화살 투사체(`fireArrowVisual`/`updateArrows` 벽 바운스).
- **거점 마을 3안 리모델링** — 성벽 크레넬·4 감시탑, 북쪽 고딕 성채(쌍탑·박공·정문), 중앙 석조 룬 광장(회전 룬 서클·4 오벨리스크·수정 분수), 가옥 6채(굴뚝 연기), 대장간(화로·모루·무기 거치대), 연금술 노점(천막·가마솥·약병·증류기), 선술집(2층 목조), 여관 모닥불·텐트, 거래소, 게시판, 포탈(보라/진홍 빔), NPC 7명(스프라이트).
- **경량 3D 물리 `src/dungeon/physics3d.js`** — `PHYSICS_VERSION=1` · 원-장애물/원-AABB 해소 · 액터 쌍 분리(`resolveBodies`) · 넉백 적분(`applyKnockback`/`integrateBody`) · 전리품 스폰 바운스(`spawnLootBounce`/`stepLootBounce`) · 투사체 바운스(`stepProjectile`).
- **AI 모험가** — 마을 8명(순찰·시설 방문·인사), 던전 층별 1~2명(1층 2·2층 2·3층 1, 인사·교전·피해·플레이어 추종), 말풍선(`.dg-ai-bubble`) + banter 풀(`ai_user_town/greet/combat/leave`·`companion_chat`·`tactic_stance`·`loot_dismantle`·`rune_craft`·`faction`).
- **banter 제미나이 무료 BYOK** — `GEMINI_TIER='free'`·`GEMINI_NOTICE` 요금·새로고침·Google Gemini·무료 티어 문구, 키는 탭 메모리(`memKey`)만(구 `ashen:geminiKey` 1회 삭제), 키 없으면 외부 호출 0, 로컬 폴백.
- **소금·상인 턴제 UI 제거 → `🗺️ 액트 지도`** — 디아블로2식 웨이포인트(ACT I~IV) 모달(`assets/act-map.png` 1280×720 배경 + 랜드마크 핀 4개 `data-dg-act="actmap-go" data-act="act1..act4"` + 지역 카드 4장 + 균열 단계 ±). 핀 클릭 즉시 출정(마을 밖이면 `DUNGEON_TO_VILLAGE` 후 `DUNGEON_WARP`, ACT IV는 `GUILD_ABYSS_RIFT`). 포탈/상인거래소/게시판 시설 라벨도 액트 지도/길드로 연결. 무역 HUD 테스트는 `qa/hud.html` `legacyMerchantHud:true` 옵트인으로 유지.
- **가로모드 잠금·세로 회전 안내** — `lockDungeonLandscape()`(`screen.orientation.lock('landscape')` 시도) · 세로 화면에서 `#dgRotate` 오버레이(닫기 가능 `data-dg-rotate-keep`).
- **모바일 HUD 《디아블로 이모탈》 식(엄지 동선)** — 좌하단 반투명 룬 문양 가상 조이스틱 · 우하단 대형 원형 기본공격(94px) 중심의 왼쪽→위 반원 부채꼴(arc) 스킬 1~4(56px)·회피·물약 Q/E(44px, 쿨다운 시계방향 conic 음영·충전 배지) · 좌상단 영웅 초상화(직업·성별 스프라이트)+레벨+HP/MP/XP 바(`.dg-mhud`) · 우상단 원형 미니맵+`🗺️ 액트 지도`· compact 메뉴. 모바일에서는 하단 일자형 스킬바·구체를 숨긴다. 황동/다크골드 베벨·음영 마감.
- **전투 연출·조명 검수 반영** — 보호막을 불투명 구체에서 얇은 그라데이션 룬 링 2겹(`TEX.ring`·`TEX.rune`, AdditiveBlending, opacity ≤ 0.30)으로 교체 · `spawnRing` 0.72·버프 오라 0.30 완화 · 지하묘지/회랑 앰비언트·문라이트 상향 + 중앙 횃불 포인트 라이트 2개 · 탭 백그라운드 시 2D 캔버스가 비워져도 바닥·벽 텍스처를 자동 재생성(`texBlank` 복구).
- **`boss_raids` E2E 안정화** — 패턴 표본 스텝 45 → 80.

### 검증 (Batch 3)
| 스위트 | 결과 |
|---|---|
| `qa/run.html` | 81/81 PASS |
| `qa/rpg_muse.html` | 46/46 PASS |
| `qa/dungeon.html` (D65~D73 신규 9건) | 73/73 PASS |
| `qa/muse_blocks.html` (Batch 3 뮤즈 5파일 추가 · 16파일) | 16/16 PASS |
| `qa/lint_modules.py` | ✅ OK (모듈 37개) |
| `qa/isolation_check.sh origin/main` | ✅ 격리 OK |
| `qa/live_dungeon.py --lite` 데스크톱 1280×800 | **49/49 PASS** · 콘솔 에러 0 · 404 0 |
| `qa/live_dungeon.py --lite` 모바일 844×390 | **51/51 PASS** · 콘솔 에러 0 · 404 0 |

- 실화면 캡처: `downloads/dark-salt-b3-village.png` · `dark-salt-b3-combat.png` · `dark-salt-b3-female-ranger.png` · `dark-salt-b3-mobile.png` · `dark-salt-b3-actmap.png`.

---

## Batch 4 — 《다크 솔트》 4차 조립 (전직 · 디아2 핵심 · 개인창고 · 차세대 2.5D 셰이더)

### 1. 정본 4차 블록 + 마을 개인창고 (뮤즈 PR #93·#94·#95·#97·#108)
| 블록 | 출처 PR | 파일 | 연결 |
|---|---|---|---|
| 투기장 3:3 | #93 | `src/rpg/pvp_arena.js` (+test) | `state.rpg.guild.pvp` · `GUILD_PVP_DUEL`(거점 마을) → `simulateDuel`/`applyDuelResult` · ELO 등급·연승·명예·훈장 · 대시보드 [모험] 탭 |
| 대기 용병 파견 | #94 | `src/rpg/expedition_offline.js` (+test) | `state.rpg.guild.expedition` + `expeditionClock`(층 정화·보스 처치 +1) · `GUILD_EXPEDITION_DISPATCH/SETTLE/RECALL` · 보상 은화 + 자원(광산→철 조각, 정찰→수정, 유적→심연 정수) |
| 유물 감정 | #95 | `src/rpg/relic_appraisal.js` (+test) | `state.rpg.guild.appraisal{scrolls,relics,appraisals}` · `GUILD_RELIC_BUY`(120 은화)·`GUILD_APPRAISE`(스크롤 우선→은화 100, 소수 은화 보존) · 등급·축복/양날 저주 → 공격·드롭·방어·이동 스탯 반영 |
| 심연 부적 격자 | #97 | `src/rpg/abyss_talents.js` (+test) | `state.rpg.guild.charms{grid 6×4,bag}` · 처치 드랍 `rollKillCharm`(killId 결정론) · `GUILD_CHARM_PLACE/RETURN` · 패시브(생명·마나·이동·저항·골드·드롭 상한 200%p)가 `playerStats`에 반영 |
| 마을 창고(개인 보관함) | #108 | `src/rpg/guild_vault_legacy.js` (+test) | `state.rpg.guild.vault`·`vaultApplied` · `GUILD_VAULT_DEPOSIT/WITHDRAW`(전설만·최대 `LEGACY_RULES.slotCap`·장착 중 거부·uid 보존, 본체 전설은 `{uid,itemId,lv}` 형태로 왕복) · 거점 '마을 창고' 상자 |

> 19번 `guild_caravan`은 사용자 지시로 제외하고, 대신 PR #108 창고를 **마을 창고 상자**로 배치했다.

### 2. 디아2 핵심 블록 (4직업 전직 1순위) — PR #120·#117·#118·#119
| 블록 | 출처 PR | 파일 | 연결 |
|---|---|---|---|
| 4직업 전직·최종 각성 | #120 | `src/rpg/class_advancement.js` (+test) | `state.rpg.guild.advancement{classId,branchId,awakened,awakeningId}` · Lv.5 1차 전직(전사 광전사/수호자 · 마법사 화염술사/서리술사 · 도적 암살자/트릭스터 · 궁수 명사수/야수왕, 재선택 불가) · Lv.10 최종 각성(궁극기 해금) · `GUILD_ADVANCE/GUILD_AWAKEN` · 스탯 보너스가 `playerStats`에 누적 |
| 타운 포탈 · 벨트 4슬롯 | #117 | `src/rpg/town_portal_belt.js` (+test) | `state.rpg.guild.portalBelt` · `GUILD_TOWN_PORTAL`(던전 1층+ → run.floor=0 유지·재진입 대기) → `GUILD_PORTAL_REENTER`(생성 지점 층 복귀·포탈 소모) · `GUILD_BELT_STOCK`(거점 연금술사·모험 탭, 6종) · `GUILD_BELT_USE`(Z/X/C/V 또는 HUD 4슬롯 → `GUILD_BELT_EFFECT` → 엔진 HP/MP 적용, `run.potionsUsed` 증가) |
| 난이도 3단 | #118 | `src/rpg/difficulty_modes.js` (+test) | `state.rpg.guild.difficulty{unlocked,cleared,bossDefeated}`·`difficultySelected` · `createFinalBossResult`→`recordFinalBossClear`(발급 객체만 인정·위조/건너뛰기 차단) · 보통→악몽→지옥 해금 · `Rules.scaledEnemyStats`(HP·ATK 배율)가 엔진 적 스폰에 적용 · 난이도 전용 드랍(악몽의 인장·지옥불 핵·심연의 유물) |
| 호라드릭 큐브 | #119 | `src/rpg/horadric_cube.js` (+test) | `state.rpg.guild.cube{inventory,silver,ledger}` · `GUILD_CUBE_TRANSMUTE`(txId 멱등) · 같은 룬/보석/물약 3→1, 체력+마나→회복 물약 · 처치 드랍으로 재료 수집(결정론 killId 시드) · [모험] 탭 조합 UI |

### 3. 차세대 2.5D GLSL 셰이더 & 다방향 리그 (`src/dungeon/shader_fx.js` 신규)
- **액터 셰이더**(`ACTOR_VS/FS`): 하이트맵 5-tap 유사노멀(중앙차분) · 이동형 횃불 점광원(감쇠·wrap diffuse) · 금속 스페큘러 이중 로브 · 심연 블루 프레넬 림라이트 · 달빛 보조 림 · 피격 백열(`uHitFlash`) · ACES 톤맵 + 감마. `dungeon3d.js`의 `makeSpriteActor`가 `ShaderMaterial`로 교체(Basic 폴백 유지), `setSprite`/`tint`/`opacity`/`updateActorSprite` 계약은 uniform(`uMapA/uMapB/uMix/uTexel/uTint/uOpacity/uHitFlash`)으로 유지.
- **다층 볼류메트릭 안개**(`FOG_VS/FS`): 2층 평면 + fbm 노이즈 드리프트, 원경(z 2.5~9.5)에만 옅게 깔림, 횃불 근처는 따뜻하게 물듦.
- **GPU 불씨** 150개(`EMBER_VS/FS`): 위치·수명 전부 vertex shader(결정론 시드), `fxRoot`에서 상승.
- **히트 버스트**(`BURST_VS/FS`): 풀 64 GPU Points, 기존 `burst()`가 함께 방출.
- **검기 리본**(`ARC_VS/FS`): 부채꼴 아크 지오메트리 + `uProgress` 헤드/트레일, `spawnSlash`와 같은 궤적.
- **다방향 전환 리그**: `sectorFromAngle`(4섹터 front/side/back + flip) · `createDirectionalRig`(텍스처 크로스페이드·flip 보간·tilt·걷기 바운스·호흡) — 마을 AI 모험가에 적용(정면/측면/후면 텍스처 훅).
- 이동 횃불 uniform은 플레이어 주변을 선회·깜박이며 액터·안개에 동시 반영.

### 4. 닷(Dot) 리뷰 후속 2건
- **PR #127 후속 — 시련 180초 계측**: `runTelemetry()`를 프레임 상한(0.05s)·시간 배율과 분리한 **실경과 타이머**(`telemetry.realAccum`, rAF `now` 델타)로 교체. 프리즈(승리/패배·일시정지)·숨김 탭(`visibilityState`)·층 전환/로딩을 제외, 0→1층 진입 시 리셋. 반환은 **반올림 전 값**(`elapsedSec`) + 표시용 `elapsedSecRounded`·`elapsedSimSec`(debug). `dungeon_ui` 승리 타이머 dispatch는 반올림 전 값을 `DUNGEON_VICTORY.elapsedSec`으로 전달.
- **PR #126 후속 — 구세이브 회귀 테스트**: `qa/dungeon_tests.js` `D88` — 상인·마차 데이터(HUB/MARKET/TRANSIT/ENDING · cargo·warehouse·contract·trip·dest·offers·ledger·event) + `rpg`(구 직업 `ash_knight`→`warrior` 매핑) 포함 구세이브를 `Save.load()`로 로드 → 상인 데이터·은화 소수·보유 장비·성장 보존, `guild`(Batch 2~4) 정규화 기본값 마이그레이션, 로드본에서 마을·던전 입장 동작 확인.

### 5. 은화 표기 규칙
- 내부 장부는 소수 그대로 유지(예: 287.20896 → 충전/조합/감정 후 소수 보존), 화면 표기는 `format.js` `silverInt()`(정수, `Math.trunc`)로 통일 — 모험 탭·퀘스트·액트 지도 등 신규 UI 모두 `silverInt` 사용.

### 검증 (Batch 4)
| 스위트 | 결과 |
|---|---|
| `qa/run.html` | 81/81 PASS |
| `qa/rpg_muse.html` | 46/46 PASS |
| `qa/dungeon.html` (D75~D88 신규 14건) | 88/88 PASS |
| `qa/muse_blocks.html` (Batch 4 뮤즈 9파일 추가 · 25파일) | 25/25 PASS |
| `qa/lint_modules.py` | ✅ OK (모듈 48개) |
| `qa/isolation_check.sh origin/main` | ✅ 격리 OK |
| `qa/live_dungeon.py --lite --desktop-only` (1280×800) | **49/49 PASS** · 콘솔 에러 0 · 404 0 |
| `qa/live_dungeon.py --lite --mobile-only` (844×390) | **51/51 PASS** · 콘솔 에러 0 · 404 0 (boss_raids 표본 80→220 스텝 안정화) |

- 실화면 캡처: `downloads/dark-salt-b4-village.png`(마을 창고 라벨) · `dark-salt-b4-adventure.png`/`dark-salt-b4-advance.png`(모험 탭·전직) · `dark-salt-b4-vault.png`/`dark-salt-b4-cube.png`(창고·큐브·난이도·벨트) · `dark-salt-b4-dungeon.png`(셰이더 전투·벨트 HUD) · `dark-salt-b4-actmap.png`(난이도 버튼) · `dark-salt-b4-mobile.png`(모바일 HUD) · `dark-salt-b4-mobile-adventure.png`.

---

## Batch 5 — 《다크 솔트》 5차 조립 (새 마을 · 야외 필드 · 모닥불 캐릭터 선택 · 3D 투사체 · 자동 사냥 · 가방 3단 · 프리미엄 HUD)

### 1. 거점 마을 리모델링 (`src/dungeon/asset_{forge,tavern,stash,gate_waypoint}.js` + `tex-*.png`·`mat-*.png`)
- `dungeon3d.js` 마을 빌더에 고딕 대장간(`createForge` -10.2,-6.8) · 붉은 등불 선술집(`createTavern` -5.8,-8.8) · 철제 개인창고(`createStash` 12.5,-8.5) · 성문+웨이포인트(`createGateWaypoint` 서쪽 벽 -15.5,1.0) 배치. 매 프레임 `update(t,dt)`, 씬 전환 `dispose()`.
- 포인트라이트 예산: 마을 횃불 ≤ 4 · 에셋 자체 조명 최소(대장간 1/3 · 선술집 1/2 · 창고 0 · 성문 1/4 · 웨이포인트 0).
- **남쪽(+Z, 카메라 쪽) 성벽은 높이 0.6 난간으로 낮추고**, 성문·고딕 건물은 북/서/동쪽 위주로 배치해 카메라 시야를 가리지 않는다(던전도 남벽 난간화 · 남쪽 기둥 스텁 0.58).
- 성문 상호작용 → 야외 사냥 필드 3종 선택 모달 → `DUNGEON_ENTER_FIELD`(fsm) → `town_field_gates` 어댑터 기록.

### 2. 야외 사냥 필드 3바이옴 (`src/dungeon/field_biomes.js`)
- Act I 피의 황야(biome 0 `blood_moor`) · Act II~III 저주받은 숲·묘비(biome 1 `cursed_forest`) · Act IV 지옥 성채 황무지(biome 2 `infernal_wastes`).
- `Rules.FIELDS`·`fieldConfig(act)`·`runConfig(run)`·`clearTargetForRun(run)`. `activeRun.field`(0..2/null) · `theme:'field'`로 기존 전투 파이프라인 재사용, 진입 시 `fieldBiomes.applyTo(scene,renderer)` + 매 프레임 `animate(t)`, 씬 전환 dispose.

### 3. 접속 흐름 — 36초 트레일러(Skip) + 디아2 모닥불 캐릭터 선택 (`src/charselect.js` · `styles/charselect.css`)
- `assets/videos/dark-salt-trailer-complete.mp4` 첫 진입 모달 자동 재생 + `Skip` + 다시보기(`#csTrailerBtn`) · `localStorage ds:trailerSeen:v1`.
- 모닥불 캔버스 배경 위 **남·여 4직업(전사·마법사·암살자·궁수) 8종 실사 스프라이트**, 선택 캐릭터 확대 강조 + 이름 입력(`SET_HERO_NAME`) + 모험 시작 / 세이브 시 `이어하기`·`새 캐릭터` 분기.

### 4. 직업별 3D 투사체 풀 40 + 신규 블록 11 + BGM 2곡
- `src/dungeon/projectile_pool3d.js` — 화살(멀티샷 부채꼴)·파이어볼(불씨 꼬리/폭발)·메테오·회전 독단검(잔상)·검기 파동. 40슬롯 고정 풀, 시드 rng.
- 뮤즈 N~S 6블록(`town_field_gates`·`shrines_curses`·`paragon_endless_rift`·`projectile_skills`·`act_boss_mechanics`·`npc_services_lore`) + 정본 5차 5블록(`skill_mastery`·`pet_companions`·`cursed_pacts`·`daily_bounties`·`transmog_titles`) → `batch5_blocks.js` 어댑터, `guild_modules.js` `b5` 상태. (19번 `guild_caravan`·28번 `tavern_cooking` 제외.)
- BGM `guild-bgm-boss.mp3`(보스전) · `guild-bgm-field.mp3`(야외 필드) 자동 재생.

### 5. 🤖 자동 사냥(AUTO) · 자동 조준 · 자석 루팅 · 보스 처치 연출
- HUD `🤖 자동 ON/OFF` 토글(던전·야외 필드, 마을 숨김). 가장 가까운 적 추적(원거리 직업 사거리 유지) · 기본 공격+쿨 스킬 자동 발사 · 보스 예고 장판 회피(구르기) · HP 35% 이하 체력 물약(플라스크→벨트) · 드롭 우선 회수. 수동 입력(이동/공격/클릭) 즉시 우선.
- 수동 공격·투사체 스킬도 `aimDir()`로 가장 가까운 적 자동 조준.
- 자석 자동 루팅: 반경 **4.5m** 드롭이 부드럽게 흡인 → 0.95m 자동 획득(수동/자동 공통). 터치 편의용 드롭 라벨 크기·히트박스 강화.
- 보스 처치: 화면 플래시 + 대형 폭발·충격파 + **전리품 분수**(vy 7.5~10.5) → 2.8초 여운 후 **BOSS SLAIN 정산 모달**(처치 경과 시간·처치 수·은화·경험치·강화석·전설·레이드 보상·획득 전리품 아이콘 목록·다음 행선지 안내·`[계속 탐험]`/`[마을로 귀환]`/`[액트 지도]`).

### 6. 모바일 실기기 피드백 (아이폰 Safari 가로)
- 겹침 3건: AI 말풍선은 HUD safe-zone에서 opacity 0(z-index 7) · 미니맵 상단 66px · 퀘스트/안내는 상단 중앙 접힌 칩 · 부채꼴(Q·E·1~4·회피·공격) 52px 재배치(중심 간 52px↑)·하단 safe-area 8~10px 여백. 마을은 전투 버튼 대신 큼직한 `상호작용` 버튼(모바일).
- iOS 확대 방지: viewport `maximum-scale=1.0, user-scalable=no, viewport-fit=cover` · `touch-action:none`·user-select 차단(드로어 리스트만 pan-y) · `gesturestart/change`·`dblclick`·멀티터치 preventDefault · `visualViewport` resize → `--vvh`(100dvh) 캔버스 동기화.
- 이동 속도 `PLAYER_SPEED_SCALE=0.68`(약 68%) + 조이스틱 `pow(mag,1.4)` 곡선.

### 7. 가방 3단 UI + 고퀄리티 아이콘 + 프리미엄 HUD
- `[장비]` 3단(모바일 가로 최적화): 좌 캐릭터 전신 실사 스프라이트+착용 6칸(등급 테두리) / 중앙 56px+ 아이콘 격자(3~4열)+`일반·매직 일괄 판매` / 우 고정 상세 패널(큰 글씨·등급 컬러·현재 장착 vs 선택 나란히 비교 ▲/▼·`교체 추천` 뱃지·룬/소켓/접사·`[장착]`/`[판매]`/`[창고 보관]`/`[강화]`).
- 아이콘: `assets/icons/*.png` 9종(무기 4종·투구·갑옷·방패·반지·목걸이) → 가방 격자·장착 슬롯·상세 패널·드롭 라벨·BOSS SLAIN 전리품 카드. `assets/skills/*.png` 9종 → 스킬 슬롯·물약 Q/E·벨트(Z/X/C/V)·모험 탭 직업 스킬 카드.
- 버튼 고급화: 이중 황동·흑철 베젤 원형 버튼 · `:active scale(.93)` · conic-gradient 쿨타임 오버레이 + 숫자 · 흑철+금빛 헤어라인 상단 메뉴/드로어 · 룬 원반 황동 조이스틱.
- 4차 셰이더 톤 보완: ACTOR_FS 이중 톤매핑·이중 감마 제거(OutputPass 단일 적용) → 실사 갑옷 질감 선명. 림 0.42·블룸 0.46·노출 1.3.

### 검증 (Batch 5)
| 스위트 | 결과 |
|---|---|
| `qa/run.html` | 81/81 PASS |
| `qa/rpg_muse.html` | 46/46 PASS |
| `qa/dungeon.html` (D18 갱신 + D89 신규) | 89/89 PASS |
| `qa/muse_blocks.html` (뮤즈 N~S+정본 5차 11파일 추가 · 36파일) | 36/36 PASS |
| `qa/lint_modules.py` | ✅ OK (모듈 61개) |
| `qa/live_batch5.py` (1440×900 + 844×390) | **25/25 PASS** · 콘솔 에러 0 · 404 0 |

- 실화면 캡처(`downloads/`): `dark-salt-b5-charselect.png` · `dark-salt-b5-village.png` · `dark-salt-b5-village-gate.png` · `dark-salt-b5-field-combat.png` · `dark-salt-b5-boss-slain.png` · `dark-salt-b5-mobile.png` · `dark-salt-b5-mobile-charselect.png` · `dark-salt-b5-inventory.png`.
- Dot #139 리뷰 보완: 창고 인출 nonce(`depositSeq`+인출 순번)·확장 필드 보존(D81) · 포탈 왕복 시련 타이머 누적 유지 · `resume.js applyContinue`(ENDING 유지/TRANSIT 마을 재저장 보존, D88).
- Dot #147 리뷰 3건 반영:
  1. **잠긴 필드 진입(D89)**: `DUNGEON_ENTER_FIELD`는 `batch5EnterField()`(성문 `enterViaGate → via:'gate'` 무료)가 `ok===true`일 때만 원정·층·위치·`DUNGEON_DESCEND_RESULT`를 바꾼다. `can()`도 `batch5FieldGateState`(같은 원천 `b5.townField`)로 먼저 거부해 `act_locked` 등 실패 시 상태·보상·원장 무변경. 진행도 원천은 게임 액트 정화(`DUNGEON_KILL` 1·2층 정화 → 안다리엘·두리엘, `DUNGEON_VICTORY` 아즈고라스 → 메피스토, 균열 정화 → 디아블로)뿐이며, 구세이브(`clears>0`)는 `Save.load` 보정(`batch5SyncTownProgress`). 야외 필드 귀환(`DUNGEON_TO_VILLAGE`·`DUNGEON_EXIT`·타운 포탈)은 관문 위치를 같은 액트 마을로 되돌리고, 성문 필드 모달·모험 탭 필드 버튼·액트 지도(야외 사냥터 표시·Act IV 개방)가 모두 `batch5FieldGateStates`/`batch5ActProgress`를 읽는다.
  2. **D81 4차 저장 호환**: 4차 인출 ID `vaultId:uid`(`vault-1:va`)가 `vaultApplied`에 기록돼 재인출이 `already_applied`로 막히던 저장을 그대로 `Save.save/load` 후, 새 인출 ID(`vaultId:uid:d<depositSeq>:w<seq>`)로 별도 초기화 없이 인출·확장 필드 보존 확인.
  3. **가방 추천 라벨**: `compareWithEquipped`(기본 장비 스탯 점수만·룬·오브·세트 제외)임을 드러내도록 `▲ 기본 장비 점수 기준 추천` / `▼ 기본 장비 점수 기준 현 장비가 더 좋음` + 툴팁으로 수정.
