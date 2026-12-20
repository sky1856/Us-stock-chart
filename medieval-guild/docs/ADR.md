# ADR — 《소금과 소문》 MVP 결정 기록

작성 2026-12-18 · 대상 `medieval-guild/` (SALT_WHISPER) · 정본 기획 `work/medieval-guild/DESIGN_DOC.md`

## ADR-01 · 2D 화면 제거, 100% Three.js 월드
- **결정**: 회장 지시("2d화면을 완전히 없애고 풀 3d로", "바로가야지 3d")에 따라 SVG 지도·마을을 삭제하고 단일 WebGL 캔버스를 화면 전체에 깔았다. 시장·소문·계약·딜레마·장부는 캔버스 위의 플로팅 HUD/드로어로만 존재한다.
- **결과**: 2D 페이지 전환 개념이 사라지고, 모든 상태에서 세계가 살아 움직인다. HUD는 화면을 덮지 않도록 우측 드로어(가로) / 바텀 시트(세로)로 분리.
- **비용**: WebGL 미지원 기기에서는 부트 실패 안내만 남는다(폴백 2D 없음).

## ADR-02 · 가로 게임 모드
- 기준 `844×390`(모바일 가로)·`1440×900`(데스크톱). 상단 46px 상태 바, 하단 52px 독, 나머지는 월드.
- 세로는 미디어쿼리로 2단 상단 바 + 바텀 시트로 재배치하고, 첫 진입에 회전 안내 토스트 1회.
- 카메라 `setViewOffset`으로 드로어가 열리면 월드 중심을 반대편으로 밀어 도시/마차를 가리지 않는다.

## ADR-03 · 적재 초과 — 차단(브리프 우선)
- DESIGN_DOC 5.3은 "적재 초과는 차단하지 않고 이동 +1턴"이나, 이번 작업 브리프의 QA 불변식이 **"적재량 초과 불가"**다. 브리프를 우선해 **20칸 초과 매입을 가드에서 거부**하고, 남은 칸·부족 사유를 버튼/토스트에 표기한다.
- 되돌리려면 `fsm.js` BUY 가드에서 `maxLoadable` 검사를 빼고 `PICK_ROUTE`에 +1턴 페널티를 넣으면 된다(수치 변경 없음).

## ADR-04 · 밸런스 조화 (CSV만 수정)
기획 11장은 "턴당 200 은화"를 요구하지만, 기획 자체 검산(5.2)도 단일 소금 루트로는 3,000 상환이 불가능하다고 적고 있다. **3,000 은화 · 15턴 · 300 시작**은 유지하고, 비용·수요·계약 쪽을 조정했다.

| 항목 | 기획 | MVP | 이유 |
|---|---|---|---|
| 수요 포화 | 단위당 0.4%, 회복 50% | **0.15%, 회복 60%** | 반복 루트가 즉시 죽지 않게, 대신 다른 도시·품목 유도 |
| 잡비 | 12 | **6** | 소액 다회 이동의 고정비 부담 완화 |
| 용병/기병 | 25 / 60 | **18 / 48** | 호위 선택을 실제 선택지로 |
| 대로 통행세 | 3% | **2%** | 대로(안전) vs 지름길(무료) 균형 |
| 계약 물량 | 5 + 신뢰/10 | **7 + 신뢰/10** | 계약을 "정보 접근"이 아닌 실제 수익 축으로 |
| 계약 프리미엄 | +12% | **+18%** | 200/턴 목표에 필요한 차액 |
| 폭리 배율 | 1.35 | **1.45** | 위압 루트의 유혹 강화(후과는 그대로) |

- 결과(정책 AI 100판, 소문 미사용): **상환 62% · 파산 38%**, 평균 상환 12~13턴. 기획 목표(파산 25~35%)에 근접하며, 소문을 쓰는 사람은 더 여유 있다.
- 정본 계수·기준가·스프레드 8%는 그대로 두었다(`coef.*`, `price.*`).

## ADR-05 · Three.js 벤더링
- CDN 런타임 의존은 오프라인/사내망에서 깨진다. `three@0.169.0` 코어 + `EffectComposer`·`UnrealBloomPass`·`OutputPass`·`RoomEnvironment`·`Pass`를 `vendor/three/`에 고정하고 importmap으로 매핑.
- 용량: three.module.min.js 687KB(압축 전). 성능 예산(120KB gzip)은 3D 요구로 초과 — 대신 첫 페인트 후 비동기 로드가 아니라 로컬 파일이라 체감 로딩은 짧다.

## ADR-06 · 사운드
- 음원 0개. Web Audio 합성으로 은화(3음 금속), 양피지, 인장(저음 타격), 소문(종), 출발/도착, 파산/엔딩을 만든다.
- 첫 `pointerdown`에서 컨텍스트 생성(iOS 정책), 탭 숨김 시 suspend, 음소거는 `settings.sfx`에 저장.

## ADR-07 · 정산 멱등
- `trip.settlementId`(시드+턴+출발/도착+경로 해시) + `settledIds` 집합 + 스토어 인플라이트 락. 두 번 눌러도 은화는 한 번만 움직인다(QA #17).

## ADR-08 · 3D 캐릭터/마차 최소 리깅
- 사람: 몸통·머리·팔·다리 6~8 메시. 다리·팔은 `rotation` 사인 스윙, 몸은 미세 바운스.
- 마차: 바퀴 4개(스포크 그룹) 회전, 말 다리 4개 스윙, 랜턴 점광. 도로 커브(CatmullRom)를 따라 이동하며 `rotation.y`로 진행 방향 정렬.
- 도시 주민은 도시 패드 주위 원형 경로를 걷는다(시속 다름). 이동 중에는 카메라가 마차를 추적(radius 20/27, 이벤트 시 정지 프레이밍).

## ADR-09 · 세이브
- `localStorage['sw:save:v1']` + `.bak`. 시드·난수 상태·수요 깊이·소문·계약·여정까지 저장. `beforeunload`/`visibilitychange` 저장.
- 이어하기는 제목 화면 "이어서"로만 진입(새 게임과 분리).

## ADR-10 · 해상 항로 — "1턴 단축"을 턴 규칙으로 (스케일 업 2단계)
- 대항해시대식 해상 무역을 넣으면서, 기존 3경로가 모두 1턴인 상태에서 "1턴 단축"을 만들 방법이 없었다.
- **살트미어↔카스텔 로쉬 구간만 육로(대로·지름길·수로) 2턴, 해상 1턴**으로 정했다. 두 도시는 대륙 양 끝(거리 ≈ 100)이라 해안 절벽을 돌아가는 육로가 두 계절이라는 설정이 자연스럽고, 다른 구간의 밸런스는 그대로다(`route.longHaulTurns`).
- 해상의 두 번째 이점은 **대량 수송 보너스**: 실어 나른 단위수 × `seaBulkPerUnit`(0.6%), 상한 15%. 많이 실을수록 이득이라 "배를 고르는 이유"가 화물량과 연결된다.
- 해상 항로는 `C.seaPairs`(도시 쌍)로만 열린다. `PICK_ROUTE` 가드가 쌍이 아니면 거부하고, UI는 그 쌍에서만 네 번째 카드를 보여준다. 겨울에도 닫지 않는다(항구는 얼지 않는다) — 대신 해적·풍랑 확률(`event.chanceSea` 65%)이 육로보다 높다.
- 3D: 마차 리그를 숨기고 **플레이어 범선**을 바다 커브(해안 26개 부표)에 올린다. 카메라는 진행 방향의 수직(옆)에서 잡아 돛이 보이게 했다.

## ADR-11 · 전술 습격 — 세 갈래가 서로 다른 자원을 쓴다
- 워테일즈식 습격을 텍스트가 아닌 **선택**으로 만들기 위해, 육로 이벤트가 굴러갈 때 `event.ambushChance`(12%)로 일반 사건 대신 '전술 습격'이 나온다(지름길은 이벤트 확률 자체가 높아 습격도 잦다).
- ① **호위 돌격**: 위압 35 이상 또는 기병 호위(2)면 피해 없이 전리품(50~130 은화, 위압 비례). 아니면 화물 22%×호위배율 손실 + 신뢰 −4.
- ② **미끼 분산**: 화물 8%를 버리고 통과. 은화·신뢰 손실 0(위압 +2). "값싼 짐을 버리는" 선택.
- ③ **은화 회유**: 45 은화. 명성 변화 0. 은화가 모자라면 버튼이 잠긴다.
- 카드의 숫자는 하드코딩하지 않고 `B.tactic`에서 계산한다 — CSV를 고치면 카드도 같이 움직인다.
- 해상의 '해적선'은 같은 전술 3택을 쓰되 몸값만 90 은화(`effects.tacticSilver`), '풍랑'은 지연/화물 손실/피신 3택.

## ADR-12 · 판결문 — 결정만 기록한다
- 엔딩을 점수판이 아니라 낭독으로 만들기 위해 `state.verdictLog`에 **결정만** 남긴다: 도착 딜레마 선택(계약/지연/폭리/파기/현물), 전술 선택(돌격/미끼/회유 + 결과), 해상 출항, 해상 사건.
- 매입·매도·상환 같은 반복 거래는 장부(`ledger`)에만 두고 판결문에서는 뺀다. 12줄이 넘으면 앞 3줄 + "… N줄의 결정이 더 있다" + 마지막 9줄로 접는다.
- 칭호는 위에서부터 먼저 맞는 하나: 파산 → *끝나지 않은 장부*, 위압 55↑·신뢰 55↓에 폭리/파기·돌격 2회↑ → *피의 소금왕*, 해상 출항 3회↑ → *바다의 여우*, 신뢰 60↑·폭리/파기/지연 0 → *깨끗한 길드장*, 나머지 → *소문의 상인*.
- 화면: 판결문은 모달 하나로, 980px 이상에서는 2단(낭독 | 통계·최고/최악·다시 시작), 그 아래는 세로 1단. 줄은 0.14초 간격으로 차례로 떠오른다(prefers-reduced-motion에서는 즉시).

## ADR-13 · 야영 연출 — 턴이 넘어갈 때 한 번
- 턴 전환(`NEXT_TURN`)마다 모닥불·천막·장작·둘러앉은 호위 4인이 지도 위 상단 옆에 5.2초 피었다 사라진다(스케일 인/아웃). 카메라는 그동안 모닥불 쪽으로 살짝 붙었다가 원래 구도로 돌아온다.
- 캠프는 한 번만 만들어 재사용한다(매 턴 지오메트리 생성/해제 없음). 위치는 카메라 각도 기준 9m 앞 빈터라 어느 방향에서 보든 시야에 들어온다.
- 연출은 `CAMP` 이펙트 하나로 UI→world에 전달된다(토스트: "모닥불 곁에서 밤을 냈다 · 호위들이 둘러앉았다").

## ADR-14 · HUD 1안 '황동 도크' — 조작을 한 손에 모은다 (UI·조작 개편)
- 문제는 그림이 아니라 **조작**이었다: 하단 독이 글자 버튼 5개(시장·소문·도시·길·장부)라 누를 곳이 많고, 시장은 표 안의 작은 매입/매도 → 수량 시트 → 확인의 3단계였으며, 목적지를 바꾸려면 드로어 안에서 도시를 다시 고르는 길밖에 없었다(ROUTE 단계에는 PLAN_ROUTE 전이 자체가 없었다).
- **하단 도크 = 시장·소문·장부 3탭 + 황금 주 버튼.** 시장/소문은 같은 드로어의 두 얼굴(헤더 탭), 도시·계약·설비·상환은 좌상단 문장 배지로 옮겼다. 탭은 48×52(44px 이상), 주 버튼은 지금 고른 경로를 `돛을 펴라 · 벨카르 · 대로 1턴`처럼 그대로 적는다. 같은 탭 재클릭과 3D 빈 공간 탭이 드로어를 닫는다.
- **원터치 수량**: 시장 표를 카드 행으로 바꾸고 `+1 / +5 / 최대`(매입), `−1 / −5 / 전량`(매도)을 행에 붙였다. 정확한 수량은 기존 시트가 그대로 맡는다(두 손가락 없이도 90%의 거래가 한 번에 끝난다). 매입/매도 버튼은 44px 이상.
- **목적지를 3D로**: 도시 위에 작은 황동 핀(기둥 4.2 · 고리 0.9 · 보석 0.5)을 세우고 레이캐스트로 집는다. 핀을 못 눌러도 도시 건물 자체가 탭 대상이다. 탭은 9px·700ms 기준으로 드래그와 갈라 카메라가 흔들리지 않는다.
- **전이표 확장**: `ROUTE`에 `PLAN_ROUTE`(목적지 재선택)와 `OPEN_MARKET`(시장 잠깐 열기)을 추가했다. 목적지를 잘못 골랐을 때 BACK(→MARKET, dest 초기화)으로 되돌아가던 우회가 사라졌다. 기존 불변식(QA #14·#25)은 그대로 통과한다.
- **겹침 규칙**: 사건·정산 카드가 뜨면 좌하 스트립은 숨고, 시장의 적재 바는 스크롤 본문이 아니라 드로어 **고정 푸터**다. 844×390에서 상단(54) · 중앙 3D(≥240) · 도크(64)가 서로 겹치지 않는 것을 QA #49가 실측한다.
- **레이어 분리**: HUD·드로어는 `touch-action:manipulation/pan-y`이고 캔버스 포인터 핸들러는 `e.target === canvas`일 때만 돈다. QA #48이 도크·스트립·스탯 필 중심점의 `elementFromPoint`가 캔버스가 아님을 확인한다.
- 검증은 `qa/hud.html`(844×390 iframe에 실제 `ui.js` mount) 13항목 — `qa/run.html`이 iframe으로 불러 엔진 37항목과 함께 50/50으로 보고한다.

## ADR-15 · 2안 파트너 대화창 · 3D 지도 안내 · 대륙 1.6배 · 마차 정면 (2안 구현)
- **문제**: 1안 황동 도크는 조작을 모았지만, 처음 켠 사람은 "무엇을 사서 어디로 가야 하는지"를 숫자 표에서 스스로 계산해야 했다. 2안 시안은 그 계산을 **캐릭터의 말**로 옮기고, 지도 위에서 목적지가 **한눈에** 보이게 한다.
- **파트너 대화창은 계산기가 아니라 사람**: `src/partner.js`가 상태에서 `bestTrade`(품목·도시·수량·순이익)를 뽑고 UI는 그리기만 한다. 대사는 `벨카르에서 소금이 비싸요! / 소금 17칸 실으면 +18 은화 남아요`처럼 **버튼이 실행할 그 수량**을 그대로 말한다(말과 실행이 어긋나지 않는다).
- **예비 은화**: 매입 추천은 전 재산을 화물로 바꾸지 않는다 — 은화의 20%(최대 회유값 45)를 남긴다. 사건에서 회유·미끼를 고를 손이 묶이지 않게 하려는 규칙이고, QA #39가 `qty × 매입가 ≤ 보유 은화`를 확인한다.
- **조언자는 상황이 바꾼다**: 이동·사건 → 코르반(전술 추천이 그대로 선택지 버튼), 계약·납기·상환 → 아셀, 도시·시세 → 리아. 확정 캐스트 시트의 얼굴·설정을 그대로 쓰고(리아=소문상, 코르반=은빛 길드 대세) 역할 문구만 "호위/위협 조언"으로 붙였다 — 2막 적대자 설정과 충돌하지 않게 1막에는 '호위를 붙여 주는 권력자' 톤이다.
- **자동 숨김**: 사건·정산 카드가 뜨면 대화창과 이름표는 사라진다. 카드와 캐릭터가 겹쳐 읽히지 않게 하는 규칙은 스트립과 같다.
- **이름표는 DOM, 화살표는 3D**: 도시 이름표는 매 프레임 `camera.project()`로 좌표를 옮기고(5개), 황금 항로·화살촉·빛기둥은 3D 지오메트리로 지형 위에 얹는다. 텍스트를 3D 스프라이트로 만들면 폰트·해상도·번짐이 따라오지 않기 때문이다.
- **지도가 커지면 시야도 커져야 한다**: 대륙을 1.6배로 벌리면서 `MAP=1.6` 하나로 도시 좌표·지형 크기·바다·강·산맥·숲·해상 항로·천구·안개·그림자 카메라·줌 한계(8~320)·초기 부감(280)을 함께 넓혔다. 높이 함수는 `baseHeight(x/MAP, z/MAP)`로 되돌려 **지형의 생김새는 그대로** 두고 크기만 키웠다.
- **목적지 고르기 = 지도 보기**: 목적지 패널을 열면 대륙 전체 뷰(반경 208)로 물러나 모든 도시 이름표가 보이고, 목적지를 고르면 두 도시가 함께 들어오는 구도(거리×1.25)로 좁힌다. 이름표는 이때도 남겨 지도에서 바로 도시를 고를 수 있다.
- **마차가 뒤로 가던 버그**: 회전 수식(`atan2(-dz, dx)`)과 마차 모델 정면(+X)은 맞았고, 실제 원인은 **라이벌 마차가 `dir:-1`로 곡선을 역주행하면서 회전은 +t를 보던 것**이었다. 회전 계산을 `faceAlong(진행 벡터)` 하나로 통일하고, `debug().facingDot`(정면·진행 내적)을 남겨 QA·실측에서 마차·라이벌·범선 전부 1.000임을 확인한다. 곡선이 없던 두 구간(살트미어↔벨카르, 벨카르↔뮈렌)은 도로를 새로 깔지 않고 이동 곡선만 만들어 마차가 멈추지 않게 했다.
- **다음 단계(레벨·스킬·장비·전투·의뢰)**: `PROGRESS_SHAPE`(lv·xp·skills·gear·combat·quests)와 `ACTION_KINDS.next`를 비워 두고, 지금은 lv 1 고정·버튼 종류 6종만 쓴다. 세이브에 `partners`가 없어도 `progressOf()`가 기본값을 돌려주므로 구세이브가 깨지지 않는다.

## ADR-16 · 거점 마을 3D v4.1 풀 리모델링 통합 (town_v4 모듈)
- **편입**: 회장 승인("일단 반영")에 따라 `work/town-v4-upgrade/`의 4개 ES 모듈을 `src/dungeon/town_{core,npcs,props,plaza}_v4.js`로 편입했다(원본 `work/town-v4-upgrade/`는 읽기 전용·무수정). 코드 변경은 dispose 경로만 — ① `town_core_v4.disposeObject` 재작성(오브젝트가 아니라 **머티리얼** `userData.ownMaterial`·모든 SpriteMaterial·**인스턴스 소유 텍스처 `userData.ownTexture`**를 정확히 1회 해제, 공유 PBR/fx 캐시는 보존, Sprite 정적 지오메트리는 건드리지 않음) ② `ownedCanvasTexture()` 추가 → `riftHaloMat`(성문)·초코 여신 스프라이트/모트·`plazaFxTex('fog').clone()` 3장에 표시. `dungeon3d.js` 거점 마을 테마(`theme==='village'`)만 교체하고 다른 테마·기존 로직은 건드리지 않는다.
- **무엇이 바뀌나**: 2.5D 빌보드였던 초코 여신을 3D `createChocoGoddess`로, 대장간·선술집 건물을 v4 props(화덕·모루·오크통·간판·굴뚝 연기)로, 북쪽 성채를 v4 `createGateProps`(고딕 기둥·아치·깃발·횃불·성채+상단 보랏빛 균열 포탈)로, 중앙 원형 광장을 `createPlaza({size:24})`(젖은 부조 돌바닥·물웅덩이·룬 분수·안개·불씨·웨이포인트·천막/모닥불)로, 외곽은 `createOuterScenery`(1.62배 확대 — 성벽 밖)로 바꿨다. 브란·코르반·리아 3D NPC도 배치(브란=대장간, 코르반=선술집, 리아=광장 동쪽).
- **100% 상호 호환**: 시설 앵커 `Rules.VILLAGE_FACILITIES`(12개)·장애물·튜토리얼 좌표(초코 -13,2.3 · 성문 -11.8,1.0)는 그대로다. `villageAssets` 키도 유지(`forge`, `tavern`, `stash`, `gw` + `plaza`, `gateV4`, `outer`, NPC 4인). 천막·모닥불 쉼터(`plaza.parts.camp`)는 '모닥불 & 여관' 앵커(-3.5,6.5)로 옮겨 모닥불 중심이 앵커에 오게 했다. 초코 여신 3D는 상호작용(E/클릭) 시에만 5.4초 'bless' 모션, 브란은 대장간 근처에서 'work'(망치질).
- **조명·환경**: v4 PBR 금속이 검게 죽지 않도록 거점 마을 전용 PMREM 환경맵(`ensureTownEnv`, 1회 생성)을 `scene.environment`에 얹고, 다른 테마로 가면 해제한다. 포인트라이트 예산 — 엔진 횃불은 데스크톱 2·모바일 1개, v4 자체 라이트 13개 중 데스크톱 5개(rune·campfire·forge fire·tavern lantern·rift)·모바일 2개만 켠다. 모바일 티어는 `pointer:coarse` + (작은 화면·저사양) 기준으로 안개 레이어 숨김·비등방성 1·환경맵 0.6.
- **안전장치**: v4 생성이 실패하면 파트별 try/catch로 구 에셋(asset_forge/tavern)·2.5D 스프라이트·폴백 광장으로 내려앉는다. `dispose` 시 v4 핸들·PMREM까지 정리. 구 마을 에셋 `gw`(asset_gate_waypoint)·`stash`(asset_stash)는 각자 소유한 지오메트리·재질·텍스처(폴백·비동기 로드·크롭)를 `dispose()`에서 정확히 1회 해제(멱등)하고, 비동기 TextureLoader 콜백은 종료(disposed) 가드로 종료 후 도착한 텍스처를 그룹에 붙이지 않고 그 자리에서 1회만 해제한다. `disposeVillageAssets`는 핸들마다 1회 `dispose()`를 호출한 뒤 그 그룹을 `floorGroup`에서 먼저 분리해, 이어지는 `disposeFloorInlineGeos` 공통 순회가 같은 geometry를 두 번 해제하지 않게 한다. `disposeFloorInlineGeos`는 인라인 소유 지오메트리만 `seenGeo` Set으로 1회 해제하며, three.js 내부 공유 정적 지오메트리를 쓰는 Sprite와 `userData.keepGeo` 공유 지오메트리(빌보드 `BILLBOARD_GEO`·블롭 `BLOB_GEO`/`BLOB_GEO_ROT`)는 절대 해제하지 않는다. `town_core_v4.disposeObject`는 `seenGeo` Set으로 핸들 내 공유 지오메트리도 1회만 해제하고 keepGeo는 건너뛴다. 필드 바이옴 `dispose()`는 `DirectionalLight.shadow.map` 렌더 타깃을 해제하고, kit의 geos/mats/texs는 Set으로 중복 등재를 제거해 1회만 해제한다. 구 폴백 forge/tavern은 geos Set + 플린스 ExtrudeGeometry 등재(구 폴백만 1회 보조 텍스처 스윕). 모듈 공유 캐시(getTownMaterial·fx·NPC 공유 재질)는 유지. `debug().villageV4`/`debug().mem`(renderer.info.memory)과 `villageV4Tune()`(QA/튜닝) 노출. 마을↔필드 5회 왕복 실측: 워밍업 후 마을 `132 tex / 940 geo`, 필드 `109 tex / 47 geo` 평탄, 사이클별 해제 이벤트 일정 — Texture·Material·BufferGeometry 모두 객체별 **정확히 1회**(normal: tex 245/245, mat 1165/1165, geo 13570/13570 · delayed: tex 490/490, mat 2330/2330, geo 27140/27140 · dup 0, max 1), 재진입 `tris 77,379` 고정(같은 조건의 main은 사이클당 텍스처 +25).

## ADR-17 · 주인공 3D 히어로 v4.3 본편 통합 (`hero3d_v43` 모듈)
- **편입**: `work/ds-v43/`(다크초코 3D 엔진 v4.3)의 히어로 파츠를 `tools/darkchoco-v4/`로 옮기고 `build_hero_module.py`가 단일 ES 모듈 `src/dungeon/hero3d_v43.js`로 합쳐 생성한다(파츠가 정본 · 생성 파일 직접 수정 금지 · `--check`로 동기 검사). `build.py`는 뷰어 HTML(`dark-salt-3d-engine-v4.html`)을 v4.3 그대로 재생성한다.
- **무엇이 바뀌나**: `buildKnight()`의 2.5D 빌보드를 v4.3 경량 LOD 3D 히어로가 대신 구동한다. 게임 직업 매핑 ranger→archer · rogue→assassin(남·여 8종), Idle/Run/Attack 모션 + 3D 검기 VFX(Weapon Trail·Slash Wave·Hit Sparks), 5소켓(Helmet·L/R_Pauldron·R_Sword·L_Shield) 장비 프리셋. 거점 마을·야외 필드·던전·균열 모두 같은 `player` 액터라 씬을 가리지 않는다.
- **three r169 어댑터**: `colorSpace`(SRGBColorSpace) · r169 `RE_Direct(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight)` 시그니처 · `vRoughnessMapUv`/`vMetalnessMapUv` · per-material program cache(프로필 키 `dc43h-*`). PMREM 스튜디오 env를 재질 `envMap`으로 직접 부착해 던전(`scene.environment=null`)에서도 금속이 산다.
- **NaN 노멀 수정**: 엔진 v4.3 지오메트리에 길이 0인 노멀 85개가 있어 three r169에서 `normalize(0)=NaN` → HDR 렌더 타깃의 NaN 픽셀을 UnrealBloomPass 블러가 화면 전체로 퍼뜨려 장면이 통째로 검게 나왔다. `heroSanitizeNormals()`가 해당 정점만 면 노멀(또는 동일 위치 정상 노멀)로 메운다(정점·삼각형 수 불변 · `normalsFixed 85`).
- **안전장치·성능**: 생성 실패 시 기존 2.5D 빌보드 폴백(`heroFailed`), 3D 활성 시 빌보드(`spriteMesh`) 숨김. 텍스처는 클래스별 지연 생성(전사 10세트 · 궁수 15세트), LOD 실측 12,478~14,341 tris(엔진 통계와 일치), Device Tier(`MOBILE_TIER`) 적용. `dispose`에서 리그 geometry/material/texture · VFX · PMREM · 전역 캐시(`disposeHeroAssets`) 해제. 망토 스프링은 순간이동·씬 전환 시 리셋.
- **장비 매핑**: `gearVis`(weaponKind/armorGrade/helmKind/legendary) → 전설: 전사 = 화염 대검·왕관 투구·황금 카이트 실드·용비늘 폴드론 / 궁수 = 서리 활·황금 폴드론 / 마법사 = 룬 지팡이·황금 폴드론 / 암살자 = 그림자 쌍단검·후드 가면·용비늘 폴드론. 희귀: 가시 원형 방패·흑요석 폴드론·서리 서클릿(마법사)·폭풍 창(전사 양손대검).
- **QA**: `qa/hero3d.html` + `qa/hero3d_smoke.py`(11항목 — 8직업 LOD·공격 검기·전설 5소켓·dispose 후 재생성), `qa/live_dungeon.py` 단언 갱신(빌보드→3D 히어로·검기 VFX·전설 프리셋), `debug().sprites.hero3d`.
- 실화면 캡처(`downloads/`): `hero-3d-live-village.png` · `hero-3d-live-combat.png` (+ `-mobile` 844×390).
## ADR-18 · 거점 마을 v4.2 원화풍 리뉴얼 — 넓이·젖은 돌바닥·조명·안개 + 초코 여신 GLB 통합
- **배경**: 라이브 플레이 피드백("마을 별로 바뀌는 게 없는데 / 마을 바닥도 그대로고 / 마을이 좀 더 넓으면 좋겠다, 작아서 답답해 / 원화처럼 만들어 — 지금은 2D 아마추어 게임 느낌"). 기준 원화 `downloads/town-ref-1-diablo.png`(젖은 중세 돌바닥·웅덩이·화톳불 대비), `downloads/town-ref-2-wartales.png`(넓은 성벽·모닥불·소품 밀도).
- **① 넓이(1.3배 확장)**: 성벽을 ±21×±16.8m(41.8×31.8m)로 넓히고 돌벽 본체(5.5m)+흉벽·모서리 탑 4기를 추가, 광장은 `createPlaza({sizeX:42,sizeZ:32})`(21×16 타일)로 확장. 성채·성문·대장간·선술집·집 4채·천막·외곽 경관(innerRadius 27) 모두 새 좌표로 이동·확대하고 외곽 순환로 가로등 9개(글로우 랜턴, 포인트라이트 없음)와 통·상자·자루를 더했다. `Rules.VILLAGE_FACILITIES` 12개 앵커·`VILLAGE.bounds`(20.8×16)·`playerStart`(0,7.3)·`obstacles`·튜토리얼 자동 길찾기 좌표(`dungeon_ui.js` 3곳)를 균등 ×1.3으로 갱신해 동선·상호작용 반경·시설 판정은 그대로다.
- **② 바닥**: `town_core_v4.TownTex.cobble`을 1024px "Wet Medieval Cobble"(6×5 러닝본드 스톤·깊은 줄눈·이끼·젖은 어둠, albedo/roughness 0.14~0.96/normal 20)로 교체하고, 2m 타일을 회전·반전 없이 그대로 이어 붙여(GAP 0.001) 2m 격자 이음매를 없앴다. 타일별 재질 4종(기본/쿨/웜/이끼) 분산, 빗물 웅덩이 16개(블롭 마스크 + 금속성 반사면 roughness 0.05·metalness 0.86 + 축축한 테두리), 비반복 `groundOverlayCanvas` 페인트(이끼·얼룩·먼지)를 얹었다. 투명 레이어는 renderOrder(오버레이 1 → 웅덩이 테두리 2 → 반사면 3 → 안개 5+)로 정렬.
- **③ 조명**: 거점 마을 테마 ambient `0x7b84a0`@1.42 · hemi `0xa9b6cf`/`0x4e3c2c`@1.2 · moon `0xd2d6e6`@2.3 · warm floorFill `0xffc98a`@0.86 · fog `0x0d1526`@0.0042 · bloom 0.58/0.5/0.72. 분수 룬 기둥·건물 외벽이 까맣게 타지 않는다. 포인트라이트 예산(데스크톱 v4 5·모바일 2, 엔진 횃불 2/1)은 그대로.
- **④ 안개**: 광장 안개 레이어 3겹 → 1겹(y0.035·rep3.6·op0.095·`0x7f90ac`), puff 3개(0.06). 모바일 티어는 기존대로 안개 레이어 숨김.
- **⑤ 초코 여신 GLB 통합**: Hunyuan3D-2.1 실사 이미지→3D 변환본(v2 리터치 `downloads/choko-goddess-img23d-v2-mobile.glb` 1.69MB/38.5k tris)을 `medieval-guild/assets/models/choko-goddess.glb`로 편입하고 `town_npcs_v4.createChocoGoddess`가 `GLTFLoader`(`vendor/three/addons/loaders/GLTFLoader.js`·`utils/BufferGeometryUtils.js`, three r169 import 전부 존재 확인)로 비동기 로드한다. 로드 전·실패 시 절차 조립 여신(7.8k tris)이 폴백으로 그대로 보이고, 로드되면 절차 본체·할로·지팡이 글로우만 숨긴다(발밑 룬 아우라 링·글로우·모트·축복 빔은 유지). 모델은 원본 y[-0.998..0.989] → 발을 y0에, 스케일 0.97(약 1.93m), 회전 0.42(마을)+0.16(원본 정면 보정)으로 카메라(남동)를 향한다. 고정 포즈라 상하 부유(0~0.05m, bless 시 +0.17m)·미세 숨쉬기(scaleY ±1.1%)·느린 좌우 흔들림만 얹고 따뜻한 `PointLight 0xffc98a`(intensity 5.2±1.2·distance 6.5)를 단다. `dispose` 시 GLB geometry/material/texture를 Set으로 1회씩 해제하고, dispose 후 도착한 로드 콜백도 그 자리에서 즉시 해제. `debug().chokoGoddess.glb`로 로드 상태·삼각형 노출, `handle.ready`는 GLB 로드(또는 8초 타임아웃) 후 resolve.
- **검증**: 인터랙션 QA desktop 24/24 PASS(12시설 근접 판정·대장간 드로어·선술집 모달·초코 모달+bless→idle·포탈·성문 워크스루→야외 필드→마을 재진입 80,287 tris·콘솔 0건) · mobile 5/5 PASS(Device Tier=mobile·라이트 2·안개 숨김·드로어) · `qa/run_qa_browser.py` 4종 전부 PASS(run 81/81·rpg_muse 46/46·dungeon 115/115·muse_blocks 60/60) · `qa/lint_modules.py` OK · GLB loaded(38,462 tris, 모델 합계 46,264 tris) 콘솔 에러 0. 전/후 비교 시트 `downloads/town-v42-before-after.png`, 미리보기 `downloads/town-v42-preview*.png`.
- **남긴 것**: SwiftShader 캡처에서 WebGL 컨텍스트 손실 후 장면이 어두워지는 기존 현상(v4.1부터)은 이번 범위 밖이라 손대지 않았다(캡처는 페이지 재로드로 우회). 광장 타일 334+α로 삼각형 77,379 → 80,287(+3%) 증가.

## ADR-19 · 마을 v4.3 폴리시 — 원화풍 물웅덩이·성벽 안개·시인성/최적화·[마을] 버튼 숨김·[대화] 강조 + 초코 여신 360° 아틀라스 빌보드
- **배경**: 라이브(?v=69) 플레이 피드백 — "물웅덩이가 회색 패치 같다 / 두꺼운 단색 안개가 시야를 가린다 / 주인공·NPC가 어둡고 배경에 묻힌다 / 마을 안에서도 [마을] 귀환 버튼이 보이고 NPC [대화]가 잘 안 띈다". 이후 지시로 초코 여신을 GLB(39,472 tris)에서 360° 방향 아틀라스 빌보드로 교체("종이처럼 떠 보이면 안 된다" — 접지 그림자·각도 톤·오라·곡면 아치).
- **① 물웅덩이**: `town_core_v4.puddleArtCanvas(512)` 신설 — 블롭 마스크 안쪽에 저녁 하늘 그라데이션·성곽/탑 실루엣 반사(물결 일렁임)·횃불 호박빛 번짐·수채 붓터치·별빛·짙은 젖은 테두리·상단 하이라이트를 그려 알파 블렌딩(`MeshBasicMaterial`, `toneMapped:false`)으로 깖. 텍스처는 2장(A/B)을 16개 웅덩이에 번갈아(세 번째마다 180° 회전) 쓰고, 금속 반사면 16 + 테두리 16 메시를 **그림 2메시 + 글린트 1메시**로 병합(−29 드로우콜). `puddleGlintCanvas(128)` additive 반짝임이 밤 톤에 따라 은은히 명멸. 기존 `puddleBlobCanvas`는 호환용으로 유지.
- **② 안개**: 마을에서 Batch 4 볼류메트릭 안개 2장(`shaderFx.fogGroup`)을 끄고(`theme==='village'`), 광장을 덮던 지면안개 1겹·안개구름 3개를 제거 → `mistBandCanvas(512×160)`로 북쪽 성벽 앞 물안개 3겹(y 3.15/1.95/0.95, z −15.7/−15.05/−14.25) + 성벽 기슭 지면안개 1겹 + 모서리 구름 2개만 남김(모바일 티어는 기존대로 fog 그룹 숨김). `scene.fog` 밀도 0.0042→0.0026, 색 0x0c1422.
- **③ 시인성·최적화**: 마을 조명을 키+림 구도로 재배치 — 달빛(0xbcd2ff@2.35, 위치 (−9,21,−13), 뒤쪽 원경·윤곽 림), 따뜻한 보조광(0xffcf96@1.18, 위치 (7,15,15), 카메라 쪽 키), `playerLight` 마을 전용 2.35·거리16·카메라 쪽 오프셋. 포인트라이트를 늘리지 않고 additive **히어로 글로우**(발밑 금빛 풀 + 펄스 링 + 카메라 반대쪽 쿨 림 후광 `Hero_VisibilityGlow`)와 NPC 4인 발밑 글로우, 주민/경비/AI 모험가 2.5D 셰이더 `uRimIntensity` 0.42→0.74~0.82로 띄운다. `renderer.shadowMap.enabled=false`(마을), 모바일 `setPixelRatio` 상한 1.5→1.25. 테마 전환 시 공유 조명 위치·색·그림자 패스를 기준값으로 리셋해 다른 테마에 새지 않게 함. `debug().townV43` 추가.
- **④ UI**: 마을(floor 0)에서 상단 `#dgTpBtn`([마을] 귀환)을 `hidden`+CSS(`#dungeon[data-floor="0"] .dg-tb-tp{display:none}`)로 숨기고 필드/던전에서는 표시. 대화 NPC·시설(`TALK_FACILITY_IDS`: choko·forge·merc·campfire) 근처에서 시설 라벨에 `💬 대화` 배지(`.dg-vlabel.near.talk::before`), 근접 프롬프트에 `💬 대화` 태그(`.dg-interact.talk`), 큰 상호작용 버튼을 `💬 대화 — 누르거나 E` 호박색 펄스(`.dg-vact.talk-near`)로 강조.
- **⑤ 초코 여신 전용 성소 + 360° 아틀라스 빌보드**: 지훈님 지시("여신은 여신에 맞는 신전에 있어야지"/"위치·크기를 키워")에 따라 게시판 뒤 구석(−16.9, 2.99)을 떠나 **광장 중심축 왼쪽 앞(−7.2, 1.0)**에 `town_plaza_v4.createGoddessShrine()` 성소를 세우고 그 단상 위(y 0.43)에 모신다 — 2단 대리석 팔각 단상(반지름 3.55/2.80·높이 0.40, 룬 인레이 링 2겹·황동 테두리) + 뒤쪽(카메라 반대 방위 223° ±70°·±24°) 반원 석조 기둥 4(높이 2.74) + 아치 상인방(튜브 1개)+정수리 룬 원판 + 양옆 황금 화로 2(불꽃 카드·글로우 스프라이트, 포인트라이트 0). 모든 파츠는 공유 PBR(`getTownMaterial`) + Box/Cyl/Lathe 조합, 약 4~6k tris. 성소 반지름 3.55 안으로 들어오던 주민 2명·AI 모험가 순회 지점 4곳은 성소 밖으로 조정. 상호작용 앵커(`villageFacilities` choko: x −7.2, z 1.0, r 2.9, 라벨 y 4.62 — 상단바에 걸리지 않게)도 함께 이동. 여신 크기는 v4.2 GLB 대비 **1.35배**(아틀라스 2.76m, 접지 그림자 2.06×1.06, 소프트 오라 3.4, 룬 아우라 링 ×1.32, 화로/빛기둥 확대).\n- **⑥ 초코 여신 360° 아틀라스 빌보드**: `assets/choko_goddess_atlas36.webp`(q92 · 1.49MB · 3072² · 6×6 · 36방향 10° · 셀 512px, 발바닥 기준선 503/512)을 로드해 **1536²(셀 256px)로 다운스케일한 CanvasTexture**로 GPU 업로드(모바일 메모리 절감). `CylinderGeometry` 반지름 2.34m·앞면 호 50°(세로 2.04m, 12분할) 곡면 아치에 아틀라스 셀 UV(`repeat 1/6`, `offset col/6, 1-(row+1)/6`)를 매핑하고, 버텍스 컬러로 원통 음영(중앙 밝음→가장자리 어두움·하단 가라앉음)을 구워 종이 느낌 제거. 카메라 수평 방위각 `atan2(cam.x−npc.x, cam.z−npc.z)`를 최단각으로 스무딩 추적해 `k=round(deg/10)%36` 셀 전환, 아치 홀더가 카메라를 향하도록 루트 요 보정. 진한 접지 그림자(타원, 부유 시 옅어짐)·연분홍/금빛 소프트 오라(기존 룬 아우라 링 유지)·미세 부유/숨쉬기·따뜻한 틴트. GLB 로더는 `opts.glbUrl` 명시 시에만 남긴 레거시 경로(`qa/town_goddess_glb_test.html` 25/25 유지), 실게임은 GLB를 로드하지 않는다(−39,472 tris · −1.36MB). `debug().chokoGoddess.atlas` 노출(`qa/live_tutorial_autoequip.py` 단언을 아틀라스로 갱신).
- **⑦ iOS 실플레이 긴급 대응 (v4.3c)**: ① 검은 화면 깜박임 — 모바일 `WebGLRenderer` `antialias:false`·`preserveDrawingBuffer:false`·`stencil:false`(데스크톱 유지), 합성 `EffectComposer` 렌더타겟을 명시적 HalfFloat(RGBA·Linear·depthBuffer·stencilBuffer:false)로 고정, `renderFrame()` 에서 매 프레임 `setRenderTarget(null)`+`setClearColor(0x06070b)` 보장, `contextrestored` 시 `composer.reset()`, 모바일 블룸 강도 ×0.86·블룸 해상도 1/2(`resize()`에서 `bloom.setSize(w·dpr/2)`). ② 상단 메뉴 터치 — 버튼 보이는 크기는 유지하고 `::after` 투명 히트박스(좌우 −1px·상하 ±6px → 실효 36px) + `touch-action:manipulation` + `-webkit-tap-highlight-color:transparent`(coarse/≤960px/≤560px). ③ 초코 여신 안내 말풍선 슬림화 — 좌측 상단(데스크톱 left 150/top 50, 모바일 left 6/top 146, 세로 left 8/top 246)으로 옮기고 배경 `rgba(14,15,22,.58)` 반투명·초상화 36px(모바일 30px)·본문 10.5px 2줄 클램프(**DOM id/클래스 유지**), `[×]`(`#dgTutMin`)로 완전히 접으면 미니 아이콘(`#dgTutReopen`)만 남고 `localStorage dg.tutMin` 으로 닫힘 상태 유지.
- **검증**: `qa/live_town_v43_polish.py` desktop 21/21 · mobile 21/21 (성소·아틀라스 k 전환·마을 버튼·대화 강조·가이드 슬림/접기·상단 메뉴 ±8px 히트박스·연속 터치·모바일 안티앨리어스 OFF/HalfFloat RT/블룸 1/2) · mobile 13/13 PASS(마을 [마을] 버튼 숨김/필드 표시 · 웅덩이 16+글린트 16 · 성벽 안개 4겹+구름 2 · Batch4 안개 OFF · shadowMap OFF · 히어로 글로우 · 아틀라스 k 공식·카메라 이동 시 k 전환 · 대화 강조/비대화 미적용 · 콘솔 0) · `qa/run_qa_browser.py` run 81/81 · rpg_muse 46/46 · dungeon 127/127 · muse_blocks 60/60 · `qa/town_goddess_glb_test.py` 25/25 · `qa/live_hud_menu_p0.py desktop` PASS · `qa/lint_modules.py` OK.
