/* ═════════════════════════════════════════════════════════════════════════════
   《다크 솔트 : 꺼져가는 등불의 순례》 2막 — 아덴성 외곽 대도시 3단계 (@MUSE Batch 27·28 SF3D .glb 소품 실배치)
   arden_outer_city_v1.js  (2026-12-29 · 격리 모듈 · 기존 act1.html 0줄 충돌)

   설계 기준
     · notes/medieval-urbanism-and-quadruped-rig.md (카르카손·로텐부르크 중세 도시학)
     · src/shared/dark_salt_arden_urbanism_data_v1.js (제미나이 Batch 13 배치·경로 데이터)
     · downloads/arden-outer-city-honest-webgl-full.png (확정 WebGL 목표 기준선 구도)

   2단계 보완 4종 (PR #960 1단계 위에)
     ① 밀밭 3곳 입체화 — 고랑(furrow) PBR 지면 + 황금 이삭 다발 InstancedMesh 1320 + 통나무 울타리 + 짚단/건초더미
     ② 성채 언덕 — 언덕 콘 14.6~19.4m 로 좁힘 + 선형보정 흙갈색 기슭 완충띠 + 옹벽 워프 ≥1.0 + 계단 통로 절토 → 연둣빛 지형 조각 제거
     ③ 부르가주 연속 가로벽 — 성문 가도 모서리 인필 6동 + 빨랫줄·차양·벽등롱·간판·통·상자·손수레·화분·덤불 / 츠빙거 순찰 포석로 링·천막 8동·화로 8기·깃발·과녁·수레바퀴 자국 / 부두 적재품·등롱·말뚝·울타리
     ④ 창문 아틀라스(십자 멀리온·격자 납유리·온기 그라데이션) + 장미 창 + 분수 잔물결 GLSL·물줄기 파티클 + 스트라이프 천막·진열 소품 + 단철 브래킷 등롱·바닥 빛풀(가산 Points 1콜)

   3단계 (@MUSE Batch 27·28 원화 20종 중 11종 → SF3D remesh → 톤 복원 → 평탄화 → .glb)
     · 실배치 15 인스턴스: 분수·노점 4(천막 2·갑옷 2)·우물·하역 크레인·손수레 (절차 폴백 교체, 미로드 시 절차 PBR 유지)
       + 걸개 간판·주철 가로등 2·오크통/상자 더미 2·나룻배·곡물 포대 더미 (신규)
     · 텍스처 256~512 캡 · bottom-center 정규화 · 다크 판타지 톤다운(면적 채도·휘도 원화 일치)
     · models/arden/b27-*.glb · b28-*.glb (assets/models/arden/)

   3.5단계 눈 검수 보정 (PR #964 라이브 눈 검수 3건 + 성벽 풍화 업그레이드 · 3.0.0 → 3.1.0)
     ① 강변 부두 흰 네모 판 2장 — 2단계 절차 정박 범선 2척(px+7.0/pz+6.6 · jx+6.6/jz-4.0)이 3단계 부두·크레인 잔교 데크와 겹쳐
        선체가 데크 아래로 묻히고 얇은 clothCream 돛 박스(0.08×2.8×2.0m)만 데크 위로 튀어나와 흰 판 2장처럼 보이던 잔재 → 범선 루프 제거
     ② NPC scholar(-7.4, 13.0)가 SW 노점 글병 GLB 안에 묻히던 겹침 → 노점 앞 광장 통로(-9.25, 9.4 · 성당 동측 회랑·가로등 사이)로 이동, POI 도 동기화
     ③ GLB 분수 하단 가는 기둥(r 0.28~0.42m · 1m 높이)이 공중에 뜬 것처럼 보임 → GLB 원본·좌표는 그대로 두고
        대야 밑면(G+1.0~1.1m)까지 받치는 팔각 화강암 단차 기단 2단(절차 PBR · base/trim)을 아래에 추가, GLSL 잔물결·물줄기 FX 앵커는 GLB 기준 그대로 정합
     ④ 성벽·성탑 '시멘트 느낌' 제거 — paintAshlar 전면 개편(행마다 다른 블록 폭·높이, 풍화 석회암·오커·슬레이트 블록별 색 편차, 빗물 세로 얼룩,
        지의류·이끼, 깊은 줄눈·높은 bump 대비 + roughnessMap) + 하단 습기·이끼 그라데이션(월드 y 기반 셰이더) + 파라펫 아래 그을음 AO 밴드(soot)
        + paintSlate 더 짙고 차가운 청회색 세로 겹침 음영

   3.2단계 흰성 1안 컬러 적용 (사용자 선택: "아덴성은 밝은느낌이 좋은데" · "흰색" → 3.1.0 → 3.2.0)
     · 절차 텍스처 팔레트·조명 밸런스만 교체 (지오메트리·충돌·NPC·GLB·HUD·수치 0줄, 드로우콜/삼각형/VRAM 증가 0)
     · paintAshlar — 따뜻한 아이보리·오프화이트·연한 크림 석회암 + 베이지/웜그레이/연슬레이트 블록 편차 + 선명한 어두운 줄눈
       (비정형 블록 패턴·베벨·세로 빗물 얼룩·지의류·bumpScale·roughnessMap 대비 유지)
     · paintSlate — 짙은 로열 블루 슬레이트 지붕 (기와 겹침 음영·노린 끝 하이라이트 유지)
     · soot AO 밴드·하단 습기/이끼 셰이더는 백석 위에서 과하게 시커멓지 않은 자연스러운 농도로 미세 조정
     · 기준 시안: downloads/arden-white-1-royal-blue.png (1안 · 아이보리 백석 + 로열 블루 지붕)

   3.3단계 내성 둔턱 잔디 + 완전 백색성 (사용자 지시 "내성 밑에 둔턱 잔디좀 깔고" · "완전 백색성(연한 줄눈 · 맑은 백회암 · 성능 증가 0)" · 3.2.0 → 3.3.0)
     ① 내성 성채 흙 둔턱(옹벽 slopeBand) 전용 재질 'mound' — paintMoundGrass(5m 타일 절차 PBR: 웜 중세 초원 잔디 + 마른풀·클로버·노출 흙 반점)
        + 월드 좌표 블렌드 셰이더(기슭·성벽 trim 바로 밑 림·남쪽 계단 절토면·저주파 노출 흙 패치는 흙/이끼 톤 유지, 완만한 사면 가운데는 잔디) · 지오메트리·충돌·삼각형 0줄, 드로우콜 +1(옹벽 전용 메시)·+1(잔디 포기 InstancedMesh)·텍스처 512 2장
        · 작은 잔디 포기 InstancedMesh 1콜(168기 · 둔턱 해석식 표면에 4cm 뭍어 고정 · 흙 패치·계단 옆·림·기슭 제외 · 큰 관목/조각 없음) — 연두색 각진 조각 돌출 재발 0
     ② 완전 백색성 — paintAshlar 를 맑은 백회암/대리석 화이트(쿨그레이·푸른 기운 그림자 대비)로, 줄눈은 훨씬 얇고 연한 쿨그레이(폭 0.060→0.042 · 명도 0.27→0.64)로 완화
        · stone/base/trim/soot 석재 색 승수만 쿨 화이트로 조정 · bump/roughnessMap·은은한 빗물·이끼 풍화 유지 · 지오메트리/충돌/성능 0
        · 기준 시안: downloads/arden-pure-white-concept.png

   3.3.1단계 내성 둔턱·주변 집 겹침 수정 + 내성 본관 정문 (사용자 지시 "집이 둔턱에 묻혔어" · "내성에 문이없다" · 3.3.0 → 3.3.1)
     ① 내성 둔턱 파묻힘 0 — v3.3.0 에서 NW·NE 북쪽 두 구역 끝자리 부르가주 4채(구 b21·b22 · b23·b24)가 둔턱 기슭 안(최소 -6.13m · 4채)에 파묻혀 있었다
        · 데이터 모듈의 부르가주 구역을 NW 194°~219.5° · NE 320.5°~346°(각 4채 · 8.5° 간격)로 재배치 → 모든 집 처마까지 둔턱 기슭 밖 여유 ≥ 2.19m (겹침 0)
        · 성문 가도 모서리 인필 6채·SE/SW 구역·둔턱 지오메트리·잔디 포기 168기·계단·성벽은 0줄 변경(퇴행 0)
        · 빨랫줄·차양·화분 각도표를 새 필지 각도로 동기화(북쪽 구역 차양은 반경 42.75m 로 바로잡아 정면 벽에 붙임) · 집 처마 외곽 박스를 stats 에 기록해 QA 회귀 단언
     ② 내성 본관(천수각) 정문 — 정면 벽(z=-32) 중앙 바닥에 백회암 아치 문틀(4.9×6.3m · 열폭 3.3m · 스프링 3.7m) + 다크 오크 양여닫이 아치 문짝(tympanum 포함) + 금빛 문장·징·문고리
        + 석재 계단 2단 + 양옆 벽부 등롱 2기(호박빛 글로우·바닥 빛풀) · 본관 기단(z=-31.55)에 밀착 정렬 · 통행 충돌 박스 + POI 'keepDoor'(왕성 알현실 · 준비 중)

   3.4.0단계 성벽 순찰로(allure) 석재 계단 4곳 + 왕도 대문 포탈 (사용자 지시 "내성 외성 위로 올라가는 계단 누락" · "성짓는거 공부했는데 구조안맞게" · 3.3.1 → 3.4.0)
     ① 중세 성곽도시(카르카손·로텐부르크) 구조대로 — 성벽 상단은 순찰로(상단 통로면)이고, 거기 오르는 석재 계단은 성벽 '안쪽 면'에 붙여 세운다.
        · 외성벽(높이 9.8m · r 68) 계단 2곳: 남문 진입 뒤 츠빙거 좌·우 — outer_east(28.6°→45.4°) · outer_west(331.4°→314.6°) · 36단 · 27.0° 경사 · 폭 2.2m
        · 내성벽(높이 14.5m · r 50) 계단 2곳: 서쪽 빈 통로(west lane) 끝 inner_west(279.4°→261.0°) · 남문 대가로 동측 골목 inner_se(20.6°→39.3°) · 40단 · 43.2° 경사
        · 계단 = 땅에 0.45m 묻은 속 찬 석재 디딤판(공중 부양 0) + 안쪽 계단식 석재 난간(파라펫 0.9m·코핑) + 기초 옹벽(받침 기단) + 밑·꼭대기 새기둥 · 백회암 trim/base 재질(새 머티리얼 0 · 드로우콜 +0)
        · 둔턱·부르가주 집·성당·탑·텐트·화로·가로수와 겹침 0 (계단 발판 둘레 전수 실측 — stats.stage34.wallStairs.minClearanceM)
     ② 성벽 위 실제 도보 이동 — groundHeight() 높이장에 계단 램프 4곳과 성벽 상단 순찰로 띠(외성 r 66.6~68.8 · 내성 r 48.4~51.0 · 총안 안쪽까지)를 넣고,
        blocked(x,z,y) 가 y(발높이)에 따라 — 지상에서는 벽체 고체(기존 그대로), 상단에서는 순찰로 보행 띠만 허용(안쪽 낙하·바깥 총안 추락 차단, 성문 탑·성탑 충돌원은 그대로 충돌), 계단 발판 위에서만 오르내림 허용 — 으로 동작
        · 높이장 단차(>1.05m) 차단으로 계단 측면·벽면·순찰로 밖으로는 못 넘어간다 · 안쪽 환상 초록 덤불 2그루(26°·37°, inner_se 계단 자리)만 152.5°·202.5° 빈 자리로 이동(개수·반경 유지)
     ③ 내성 본관 왕도 대문(keepDoor) — [E] 확인 대사 뒤 한 번 더 [E]로 포탈 이동. act2_throne_room.html 이 아직 없으면(HEAD 404) 안내 문구만 남기고 이동하지 않는다

   3.4.1단계 아덴 대성당 정문 포탈 (사용자 지시 "대성당 입구 포탈 연결" · 3.4.0 → 3.4.1)
     ① 2단계의 평면 아치 패널 + 검은 개구부 상자를 **첨두(고딕) 아치 정문**으로 교체 — 등변 첨두 개구부(폭 2.4 · 스프링 3.5 · 정점 5.58m)
        + 아치볼트 띠(0.36m · 앞면 0.06m 돌출) + 문설주 원통 기둥 2본(주두·기초돌) + 상단 코니스 + 장미 창 메달리온(로즈 텍스처 0.56m)
     ② 다크 오크 양여닫이 첨두 문짝(문틀 안 0.15m) + 청철 경첩 띠 3줄×2 + 금빛 장식 징 40발 + 금빛 문고리 2 + 문지방 · 석재 계단 2단(상면 0.79 / 1.13m · 앞 끝 x -8.50) · 바닥에 0.02m 묻어 고정
     ③ 벽부 등롱 2기(호박빛 글로우 · 바닥 빛풀) + 통행 충돌 박스(계단 앞 x -8.48 → 영웅은 x ≈ -8.06 에서 정지) + POI 'cathedralDoor'(아덴 대성당 문 · r 1.5)
     ④ [E] 1차 안내 대사 → 프롬프트 「대성당으로 들어가기 · 이동」 → 2차 [E] → fetch('act2_cathedral.html', HEAD) 200 확인 후 act2_cathedral.html 실제 이동
        · 기존 POI 'cathedral'(아덴 대성당)은 정문 앞 광장 안내(-7.0, 6.0 · r 2.6)로 유지해 두 POI 가 겹치지 않게 접근 동선을 나눈다 · 성능: 새 머티리얼 0 · 드로우콜 +0 · 삼각형 +1,894(292,274 → 294,168)

   3.5.0단계 (@MUSE Batch 30) — 수목·정원·조경 교체 (원화 10종 → SF3D → 감량·재베이크·톤 복원 .glb · 3.4.1 → 3.5.0)
     ① 3.4.1 까지의 절차 저폴리 나무(icosahedron 20t 잎 · cone 12t 침엽 · 원기둥 줄기 · ico 덤불) 인스턴스 462기+30기 전면 철거(0기)
     ② SF3D .glb 10종(assets/models/batch30/): royal-oak · cypress · pine · courtyard-shrub · flower-planter · garden-bench ·
        trimmed-hedge · stone-arch-trellis · angel-statue · wooden-fence-gate — 종류당 InstancedMesh 1콜 · bottom-center 정규화(바닥 밀착 0.000m)
     ③ 실배치: 수목 30기(외곽 숲·바비칸 진입로·츠빙거 회랑·성안 중정·광장 북 모서리) + 정원 소품 12기(중앙 광장·대성당 앞·성채 둔턱 앞 빈 공간) + 목책 문 2기(밀밭 입구)
     ④ 텍스처 256~512 캡 · 감마 톤 복원(원화 면적 채도·휘도 일치) · 충돌/NPC/문 겹침 0(stats.stage4.batch30.decor/tree.minGapM)

   3.5.1단계 왕실 고급 문장 깃발 교체 (사용자 실캡처 IMG_3648 "깃발좀" · "문양도 중세 고급문양" · 3.5.0 → 3.5.1)
     ① 기존 128×256 막대기(Y)+세모 왕관 배너 → 512×768 RGBA 알파 컷아웃 절차 캔버스 — 딥 로열 블루 벨벳 다마스크(주름·직조 결) ·
        이중 앤티크 골드 브로케이드 보더(비드 격자·베벨·내측 필릿) · 제비꼬리(swallowtail) 천 + 금술 프린지·태슬 3기
     ② 중앙 왕실 문장(중세 정통 헤럴드리): 4분할 고딕 방패(아주르 아잔 3백합 / 궬 람판트 사자) + 금장 테두리·사파이어/루비 보석
        + 3D 음영 골드 고딕 왕관(벨벳 캡·아치·플뢰롱 5·보석 4·구슬) + 등불 불꽃 피니얼(아덴 등불 모티프) + 황금 월계수 화환 + 아칸서스 만틀링 서포터 + 모토 리본 'LUX IN TENEBRIS'
     ③ 깃발 메시 전면 교체 — 8×9 세그먼트 천(144 tris × 19기) + 버텍스 셰이더 바람 물결(상단 크로스바 고정 → 하단으로 갈수록 파도 ·
        주름 명암) · 깃대 다크 오크(oakDark) + 황금 가로 크로스바 + 금빛 창끝/보석 피니얼(cone+octahedron) — 성문 4 · 탑 6 · 츠빙거 6 · 천수각 1 · 대성당 2 = 19기 일괄
     ④ 성능: 새 머티리얼 0(공유 'banner' 1장 · alphaTest 컷아웃) · 드로우콜 +0 · 텍스처 VRAM 58.2 → 60.0MB(512×768 · 예산 60MB 이내) · 삼각형 +3,274 (overview 395,870 → 399,144 · stats.stage451.bannerHeraldry)

   3.6.0단계 (@MUSE Batch 31 10종 실배치 + DOT 04:30 P1/P0 외성 보완 · 3.5.1 → 3.6.0)
     ① @MUSE Batch 31 SF3D .glb 10종(assets/models/batch31/) — 빵집 진열대·게시판·비둘기장·걸이 꽃바구니·짚단 더미·물약 진열장·왕실 의전 마차·석조 음수대·왕실 무기 거치대·나무 손수레
        · 개별 메시 10콜 · bottom-center 정규화(바닥 밀착 0.000m) · 꽃바구니 1종만 길드홀 서벽 걸이(지면 위 2.45m 벽부 브래킷)
        · texCap 160 — VRAM 60MB 예산 재분배(B30 oak 512→384 · pine/planter 384→256) 후 59.9MB · 삼각형 +12,300(게임 뷰 316,452→328,752 · overview 399,144→411,444)
        · solid proxy 9종(원형 8 + 왕실 마차 OBB 1) — 걸이 꽃바구니는 지면 충돌 없음 · NPC·문·기존 소품 최소 여유 실측
     ② DOT 04:30 P1 — Batch 30 소품 13·수목 35기 solid proxy 등록(트렁크/수관 분리 · 아치 트레일리스는 기둥 2개만 막고 개구부 통로 유지 · 목책 문은 실제 폭 박스)
        · trunk 와 canopy 반경을 따로 기록(참나무 수관 반폭 4.20m / 소나무 2.75m · 줄기 1.15m / 0.34m) · 수관-건물 여유 canopyMinGapM 정직 표기
        · Batch 30 로더 전부 실패(0/10) 시 status.state='degraded' · stats.degraded=true (조용한 0기 ready 금지)
     ③ DOT 04:30 P0/P1 — 외성 강 (114,0) 지면 -3.5m 물속 통과 차단(수역 경계: 지면 < WATER_Y-0.2 · 도개교 2곳만 예외) · 분수 fallback 물판 G+0.95(1.40m) 가 기단 상단 G+1.12(1.57m) 아래 매몰 → 절차 분수 통째로 기단 위로 lift(FX 앵커 동기화)
     ④ dispose 를 Set 기반 1회 해제로 재작성 — B30 geo 10종 2회 dispose 수정 · 공유 재질·텍스처·Points·인스턴스 지오메트리 누락 0 · 2회 호출 무해

   3.6.0 + DarkEngine 터치업 엔진 v1.1 (act2_arden.html 부팅 말미 · preset 'castle_day' · 2026-12-31)
     · 공통 엔진 src/shared/darkengine_touchup_v1.js v1.1.0 — PMREM 공유 환경맵(256×128 equirect → CubeUV 336×256 · generator 즉시 dispose) · PBR 수치 교정
       (metalness 0/1 이분법 · 단철 죽은 검정 구제 #2e3138→#6c7075급 · 금장 roughness 0.28·env 1.25 · 유리 roughness 0.12 · 금속 env 하한) · Warm Key vs Cool Fill · FogExp2 · ACES · restore() 전면 롤백
     · 보존: GLB 소품(B27·B28 lift/fill) · Batch 30 수목·정원 · Batch 31 생활 소품 · 밀 이삭·둔턱 잔디 포기(정점 색)는 userData.touchupSkip = true 로 손튜닝 색감 불변
     · 석재 4종(stone/base/trim/soot)은 userData.pbrKind='stone_ashlar' 명시 — 'arden_trim' 이 금장(gold)으로 오분류되는 것을 차단
     · VRAM 예산: furrow 512→256(2.0MB 절감) 으로 PMREM 0.88MB 수용 → 메시 텍스처 57.9 + PMREM 0.88 = 58.8MB (≤ 60.0MB)
     · 모듈 버전 문자열 3.6.0 은 기존 QA(capture_act2_arden.py) 버전 단언과 같게 유지 — 적용 상태는 window.__ARDEN_TOUCHUP__ / probe.touchup.stats 로 노출

   3.7.0단계 (@MUSE Batch 36 정상 7종 실배치 · 2026-12-31 · 모듈 버전 문자열 3.6.0 유지)
     · PR #1007 SF3D .glb 10종 중 정상 7종만 실배치 — ① 물레방아(부두↔창고 강변 제방 102.0,−6.8 · ry −90° 바퀴 면을 동쪽 강물로)
       ② 목제 형툴(시장 광장 남동 모서리 10.3,18.8) ③ 석제 이정표(남문 바비칸 밖 갈림길 잔디 4.9,99.9) ④ 약제사 작업대(북동 노점 앞 광장 5.6,5.5)
       ⑤ 목수 작업대(대가로 북측 부르가주 기옥 처마 앞 7.0,29.0) ⑥ 성 종탑 거치대(내성문 경비병 초소 옆 즈빙거 4.4,55.2) ⑦ 길드 두루마리 설교대(대성당·학자 옆 −6.6,10.9)
     · 주의 3종(saddle-rack-stand · barrel-hoop-stack · candle-dipping-rack) 은 결함(SF3D 파편·바닥 흰 판·리본 양초)으로 이번 배치 제외 — 로드하지 않는다
     · texCap 160(512→160 리샘플 7장 × 0.1304MB = +0.91MB) → 메시 텍스처 57.9 → 58.8MB (+PMREM 0.88 = 59.7MB ≤ 60.0MB) · 드로우콜 92→99 · 삼각형 328,752→339,152
     · bottom-center 정규화(바닥 밀착 0.000m) · solid proxy 원형 7기(반경 1.05·0.80·0.48·0.80·0.85·0.86·0.62) · 배치 전 여유 실측(기존 충돌체·POI·B30·B31) · userData.touchupSkip = true · 건물·NPC·분수·도로·통행 차단 0
     · 신규 stats.stage6.batch36 (로드 7/7 · 좌표·rotY·baseSize·bottomGapM·gapM·poiGapM·collider·centerBlocked) · world.b36 / world.b36Props

   3.7.1단계 물·흙길·부두 경계선 스무스화 (사용자 IMG_3651 "물 길 도로 경계선을 선처럼 짜르면 이상함" · notes/darkengine-boundary-smoothing-study.md 표준안 · 2026-12-31 · 모듈 버전 문자열 3.6.0 유지)
     · ① 흙길↔잔디: addRibbon('dirt') 직사각 테이프 16장(외성 도로 12 + 츠빙거 바퀴자국 4) 전부 제거 → 지형/잔디링 프래그먼트 스플랫(applyGroundSplat · arden-ground-splat-v1)
       - 선분 캡슐 SDF + smooth-min 필렛(교차로 90° 모서리 → 둥근 곡선) + fbm 요철(0.95/0.42/0.26m) · 흙→자갈→마른 풀 전환 띠 · 수레바퀴 자국(가장자리 평행 띠 · 주기 1.9m) · 부두 앞 흙/자갈 마당(apron 5캡슐)
       - 기존 tex.dirt.map 256×256 재사용(새 텍스처 0 · 추가 알파 오버드로우 0 · 드로우콜 +0) · 흙 텍스처는 textureVramMB 에 정직 합산
     · ② 물↔땅: 지형 정점 높이장 125×125 R32F(62.5KB · 지형 메시와 같은 삼각 보간)로 수면 depth(m) 정확 산출 → 소프트 알파 페이드(0.16~0.46m · 기준 0.28m 주변을 노이즈로 폭·임계 변조) · 얕은 청록→깊은 청남 램프(0.02~0.50 / 0.70~2.05m) · 호안 물거품 레이스(0.02~0.44m) · 수면 transparent·depthWrite=false
       - 지형 셰이더: WATER_Y 위 0~0.68m 젖은 호안(알베도 0.56× · mud 혼합 0.52 · roughness 0.36 하향 · 노이즈 요철) + 물속 진흙 바닥 0.88 혼합
     · ③ 부두↔물/잔디: 데크·잔교 외곽 SDF 접선 거품(0~0.42m · 노이즈 레이스) + 접선 AO(0~1.25m · 0.36) · 말뚝·데크 하부 젖은 목재(applyWetWoodShader · arden-wet-wood-v1 · 0.40× + 이끼) · 부두 서쪽/물레방아/잔교 가장자리 흙·자갈 apron 으로 직각 절단 완화
     · 물리 0줄: waterDepth·terrainHeight·blocked(강 통과 차단 · 도개교 5/5)·solid proxy·도개교·NPC·POI·물레방아 위치(102.0,−6.8) 그대로 · stats.stage37.boundarySmooth

   구성
     지형   : 도시 대지(+0.45) · 습식 해자(74~84m) · 구불구불 강 12구간 · 절벽 위 내성 대지(+8.5m)
     방어   : 외성벽(r=68 · 기단 경사면 · 총안) + 내성벽(r=50) + 츠빙거(완충 회랑)
              원형 탑 8+12기 (원뿔 슬레이트 지붕) · 바비칸 쌍탑 성문 · 도개교 2기 · 문루 아치 4기
     내성   : 절벽 바위 기단 위 성채 성벽(r=15) + 망루 4기 + 4모서리 소탑 사각 천수각 · 석조 계단
     광장   : 2단 석조 분수 · 고딕 대성당(종탑 첨탑 최고점) · 길드홀 · 시장 노점 4 · 우물
     시가   : 부르가주 필지 24+인필 6채(1층 석조 + 2·3층 목조 제티 돌출 + 슬레이트/점토 기와 + 격자 창)
              + 내부 중정 4곳 + 골목 담장 + 거리 소품
     포부르 : 강변 부두 · 하역 크레인 · 창고 · 마구간 · 회전 풍차 2기 · 입체 밀밭 3곳 · 민가 클러스터
     대기   : 황혼 역광 DirectionalLight · FogExp2 · ACES tone mapping · 절차 PBR 텍스처 12종
   ═════════════════════════════════════════════════════════════════════════════ */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  ARDEN_URBANISM_DATA, getLotCorners, createSeededRng,
  MODULE_ID as URBANISM_MODULE_ID, MODULE_VERSION as URBANISM_MODULE_VERSION
} from '../shared/dark_salt_arden_urbanism_data_v1.js?v=2';

export const MODULE_ID = 'arden_outer_city_v1';
export const MODULE_VERSION = '3.6.0';
export const URBANISM_DATA = ARDEN_URBANISM_DATA;
export { URBANISM_MODULE_ID, URBANISM_MODULE_VERSION };

const D = ARDEN_URBANISM_DATA;
const G = 0.45;                 // 도시 대지 높이
const WATER_Y = D.moat.waterSurfaceY; // -1.1
const BED_Y = -3.5;
const R_OUT = D.outerWall.radiusM;      // 68
const R_IN = D.innerWall.radiusM;       // 50
const T_OUT = D.outerWall.thicknessM;   // 2.8
const T_IN = D.innerWall.thicknessM;    // 3.2
const H_OUT = D.outerWall.heightM;      // 9.8
const H_IN = D.innerWall.heightM;       // 14.5
const MOAT_IN = D.moat.innerRadiusM;    // 74
const MOAT_OUT = D.moat.outerRadiusM;   // 84
const CIT = D.citadel;                  // center [0,-34] · elevationM 8.5 · wallRadiusM 15
const CIT_X = CIT.center[0], CIT_Z = CIT.center[1], CIT_Y = G + CIT.elevationM; // 8.95? → 8.5 상단
const CIT_TOP = 8.5;
const PLAZA = D.marketSquare;
const WORLD_R = 118;                    // 플레이어 이동 반경 상한
/* 3.5단계: GLB 분수 하단 화강암 단차 기단 2단 치수 (G 기준 상대 y · m)
   GLB 분수 대야 밑면은 GLB 바닥(도시 대지 G)에서 1.00~1.12m — 2단 상단을 G+1.12 로 맞춰 대야가 기단 위에 묻히도록 받친다 */
const FOUNTAIN_PLINTH = Object.freeze({
  t1r: 3.02, t1rt: 2.94, t1y0: -0.06, t1y1: 0.46,   // 아래 단 (팔각 화강암 1단 · 잔디/포석에 0.06m 묻힘)
  t2r: 2.56, t2rt: 2.44, t2y0: 0.46, t2y1: 1.12     // 위 단 (팔각 화강암 2단 · 상단이 GLB 대야 밑면에 닿음)
});

/* 강 12구간 (ax, az, bx, bz, 반폭 m) — JS 지형·GLSL 물 셰이더가 같은 표를 읽는다 */
const RIVER = Object.freeze([
  [-8, -230, -12, -170, 15],
  [-12, -170, -30, -122, 14],
  [-30, -122, -50, -68, 13],
  [116, -150, 114, -70, 13],
  [114, -70, 114, -20, 12],
  [114, -20, 114, 24, 12],
  [114, 24, 124, 74, 13],
  [124, 74, 150, 130, 14],
  [150, 130, 196, 190, 15],
  [54, 64.4, 68, 92, 11],
  [68, 92, 86, 124, 11.5],
  [86, 124, 108, 164, 12.5]
]);

/* ═════════════════════════════════════════════════════════════════════════════
   1-a. 3.7.1 경계선 스무스 — 흙길 지형 스플랫 기준표 (JS · GLSL 공용 1개 표)
   · 기존 addRibbon('dirt') 직사각 테이프(지형 위 +0.12m · 90° 직각 모서리 · 칼선)를 전부 제거하고,
     지형 프래그먼트 셰이더가 월드 좌표 SDF(선분 캡슐 + smooth-min 필렛) + fbm 요철로
     흙 → 자갈/풀포기 전환 띠를 직접 그린다 (드로우콜 +0 · 추가 알파 패스 0 · 새 텍스처 0).
   · 교차로 90° 모서리는 smooth-min(k=1.15m) 이 자동으로 둥근 곡선(fillet)으로 합친다.
   · 같은 표를 buildRoads(리본 제거) · 셰이더(GLSL 배열) · stats(검증 수치) 가 함께 읽는다. */
const DIRT_ROAD_WIDTH = Object.freeze({
  high_street: 5.8, east_street: 4.6, west_lane: 3.4, narrow_alley: 2.4, approach: 6.0, gate: 5.6,
  zwinger_ring: 3.2, bridge: 0, plaza: 0, dock: 0, citadel: 0,
  faubourg_road: 4.6, country_road: 3.6, mill_hill: 2.8, field_track: 2.6
});
function collectDirtRoads() {
  const nodeById = new Map(D.streetGraph.nodes.map((n) => [n.id, n]));
  const roads = [];
  for (const e of D.streetGraph.edges) {
    if (e.roadClass === 'zwinger_ring') continue;
    const w = DIRT_ROAD_WIDTH[e.roadClass]; if (!w) continue;
    const a = nodeById.get(e.from).pos, b = nodeById.get(e.to).pos;
    const rMid = Math.hypot((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
    const bothOuter = Math.hypot(a[0], a[1]) > MOAT_OUT + 1 && Math.hypot(b[0], b[1]) > MOAT_OUT + 1;
    if (rMid > MOAT_IN - 4 && !bothOuter) continue;   // 해자·성문·도개교 구간은 성벽/다리가 담당
    if (rMid < MOAT_IN - 4) continue;                 // 성안 도로는 포석 리본(addRibbon 'paving') 유지
    roads.push(Object.freeze({ a: Object.freeze([a[0], a[1]]), b: Object.freeze([b[0], b[1]]), w, kind: 'road' }));
  }
  // 바비칸 앞 광장 흙길(forecourt 원형) + 남쪽 가도
  roads.push(Object.freeze({ a: Object.freeze([-10, 95.5]), b: Object.freeze([10, 95.5]), w: 7.0, kind: 'road' }));
  roads.push(Object.freeze({ a: Object.freeze([0, 96]), b: Object.freeze([0, 118]), w: 6.4, kind: 'road' }));
  return roads;
}
const DIRT_ROADS = Object.freeze(collectDirtRoads());
/* 츠빙거 통행로 수레바퀴 자국 4줄 — 기존 addRibbon('dirt') 리본을 지형(잔디 링) 스플랫으로 이관 */
const DIRT_RUTS = Object.freeze([
  Object.freeze({ a: Object.freeze([-0.9, 66.2]), b: Object.freeze([-0.9, 52.0]), w: 0.85 }),
  Object.freeze({ a: Object.freeze([0.9, 66.2]), b: Object.freeze([0.9, 52.0]), w: 0.85 }),
  Object.freeze({ a: Object.freeze([52.0, -0.78]), b: Object.freeze([66.2, -0.78]), w: 0.75 }),
  Object.freeze({ a: Object.freeze([52.0, 0.78]), b: Object.freeze([66.2, 0.78]), w: 0.75 })
]);
/* 부두 · 물레방아 · 잔교 가장자리에 둘러 칼선 절단을 완화하는 흙/자갈 전환 띠 (캡슐 + 노이즈 페더링) */
const DIRT_APRONS = Object.freeze([
  Object.freeze({ a: Object.freeze([99.5, -3.0]), b: Object.freeze([99.5, 3.0]), w: 2.6 }),   // 부두 서쪽 가장자리(99.7) 아래 잔디→흙/자갈
  Object.freeze({ a: Object.freeze([95.2, -0.9]), b: Object.freeze([99.3, 0.0]), w: 2.3 }),   // 동쪽 가도 ↔ 부두 연결 마당
  Object.freeze({ a: Object.freeze([99.9, -5.6]), b: Object.freeze([101.2, -7.2]), w: 2.4 }), // 물레방아(102,-6.8) · 부두 남서 모서리
  Object.freeze({ a: Object.freeze([101.6, 5.4]), b: Object.freeze([101.7, 10.2]), w: 1.9 }), // 크레인 잔교 서쪽 가장자리
  Object.freeze({ a: Object.freeze([102.0, 4.8]), b: Object.freeze([103.6, 4.8]), w: 1.9 })  // 크레인 잔교 남쪽 가장자리
]);
function buildGroundSplatGLSL() {
  const f = (v) => v.toFixed(2);
  const segs = (arr) => arr.map((r) => `vec4(${f(r.a[0])},${f(r.a[1])},${f(r.b[0])},${f(r.b[1])})`).join(',');
  const ws = (arr) => arr.map((r) => f(r.w)).join(',');
  return {
    nRoad: DIRT_ROADS.length, nRut: DIRT_RUTS.length, nApron: DIRT_APRONS.length,
    roadSeg: segs(DIRT_ROADS), roadW: ws(DIRT_ROADS),
    rutSeg: segs(DIRT_RUTS), rutW: ws(DIRT_RUTS),
    apronSeg: segs(DIRT_APRONS), apronW: ws(DIRT_APRONS)
  };
}

/* ═════════════════════════════════════════════════════════════════════════════
   0. 절차 노이즈 · 결정론 (Math.random 0)
   ═════════════════════════════════════════════════════════════════════════════ */
function mod(a, n) { return ((a % n) + n) % n; }
function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
function c8(v) { return Math.max(0, Math.min(255, Math.round(v * 255))); }
function smoothT(a, b, x) { const t = clamp01((x - a) / (b - a || 1)); return t * t * (3 - 2 * t); }
function hash2i(x, y, seed) {
  let h = Math.imul((x | 0) + 1013, 374761393) ^ Math.imul((y | 0) + 7919, 668265263) ^ Math.imul((seed | 0) + 17, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245); h ^= h >>> 16;
  return ((h >>> 0) % 100003) / 100003;
}
function tileNoise(u, v, period, seed) {
  const x = u * period, y = v * period, x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const xa = mod(x0, period), xb = mod(x0 + 1, period), ya = mod(y0, period), yb = mod(y0 + 1, period);
  const a = hash2i(xa, ya, seed), b = hash2i(xb, ya, seed), c = hash2i(xa, yb, seed), d = hash2i(xb, yb, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}
function tileFbm(u, v, period, seed, oct = 3) {
  let s = 0, amp = 1, norm = 0, p = period;
  for (let o = 0; o < oct; o++) { s += amp * tileNoise(u, v, p, seed + o * 131); norm += amp; amp *= 0.5; p *= 2; }
  return s / norm;
}
function rnd(seed) { const s = Math.sin(seed * 12.9898 + 78.233) * 43758.5453; return s - Math.floor(s); }

/* ═════════════════════════════════════════════════════════════════════════════
   1. 지형 · 수심 함수 (메시 · 충돌 · GLSL 셰이더 공용)
   ═════════════════════════════════════════════════════════════════════════════ */
function segDist(px, pz, s) {
  const ax = s[0], az = s[1], bx = s[2], bz = s[3];
  const dx = bx - ax, dz = bz - az;
  const t = clamp01(((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1));
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}
/** 수면 아래 정도 0..1 (해자 환상 + 강 12구간) — terrain 과 GLSL 이 같은 곡선을 쓴다 */
function waterDepth(x, z) {
  const r = Math.hypot(x, z);
  let f = smoothT(MOAT_IN - 1.6, MOAT_IN + 1.6, r) * (1 - smoothT(MOAT_OUT - 1.6, MOAT_OUT + 1.6, r));
  for (const s of RIVER) {
    const d = segDist(x, z, s);
    const k = 1 - smoothT(s[4] - 2.2, s[4] + 1.0, d);
    if (k > f) f = k;
  }
  return clamp01(f);
}
function landHeight(x, z) {
  const r = Math.hypot(x, z);
  if (r < MOAT_IN) return G;
  const n = tileFbm((x + 400) / 420, (z + 400) / 420, 9, 811, 3);
  const slope = Math.min(7.5, Math.max(0, r - 86) * 0.042);
  return 0.62 + 1.25 * (n - 0.42) + slope * (0.35 + 0.95 * n);
}
function citadelFactor(x, z) {
  // 2단계: 언덕 콘을 14.6~19.4m 로 좁혀 잡아 거친 지형 격자(3.79m)가 기슭 밖으로 부풀어 오르지 않게 한다.
  // (석조 옹벽 skirt 는 16.25~22.4m+ 를 덮으므로 언덕 전면이 옹벽 뒤에 숨는다.)
  const dc = Math.hypot(x - CIT_X, z - CIT_Z);
  return 1 - smoothT(14.6, 19.4, dc);
}
function terrainHeight(x, z) {
  let h = (Math.hypot(x, z) < MOAT_IN) ? G : landHeight(x, z);
  const cf = citadelFactor(x, z);
  if (cf > 0) h += (CIT_TOP - h) * cf;
  // 2단계: 석조 계단 통로 아래 흙은 계단면보다 항상 0.55m 낮게 깔아 흙이 계단 디딤판을 뚫고 나오지 않게 한다.
  if (Math.abs(x) < 4.4 && z > -19.75 && z < -10.0) {
    const t = clamp01((z + 10.4) / (-19.8 + 10.4));
    const sy = G + (CIT_TOP - G) * t - 0.55;
    if (h > sy) h = sy;
  }
  const wd = waterDepth(x, z);
  if (wd > 0) h += (BED_Y - h) * wd;
  return h;
}
/** 석조 계단(내성 남문 → 시가지) 높이 */
function stairHeight(x, z) {
  if (Math.abs(x) > 2.3 || z < -19.8 || z > -10.4) return null;
  const t = clamp01((z + 10.4) / (-19.8 + 10.4));
  return G + (CIT_TOP - G) * t;
}
/* ═════════════════════════════════════════════════════════════════════════════
   1-b. 3.4.0 — 성벽 순찰로(allure) 계단 4곳 기준표 (높이장 · 충돌 · 지오메트리 · QA 공용)
   · 중세 성곽도시(카르카손·로텐부르크): 성벽 상단은 순찰로(상단 통로면)이고, 거기 오르는 석재 계단은 성벽 '안쪽 면'에 붙인다.
   · 각도는 x = sinθ·r, z = cosθ·r (0° = 남 · 90° = 동 · 180° = 북 · 270° = 서).
   ═════════════════════════════════════════════════════════════════════════════ */
const DEG = Math.PI / 180;
function wrapAngle(a) { a = (a + Math.PI) % (Math.PI * 2); if (a < 0) a += Math.PI * 2; return a - Math.PI; }
const WALL_WALK = Object.freeze({
  outer: Object.freeze({
    key: 'outer', R: R_OUT, T: T_OUT, rIn: R_OUT - T_OUT / 2, rOut: R_OUT + T_OUT / 2,        // 66.6 … 69.4
    topY: G + H_OUT, crenelIn: R_OUT + T_OUT / 2 - 0.32 - 0.55 / 2,                           // 10.25 · 총안 안쪽 면 68.805 (통로 폭 2.205m)
    gateZones: Object.freeze([Object.freeze([0, 6.0 * DEG]), Object.freeze([Math.PI / 2, 6.0 * DEG])]),   // 문루 패널(±5.06°·±4.63°) + 여유
    innerPad: 0.25, edgePad: 0.42                                                             // 보행 중심 띠 r ∈ [rIn+0.25, crenelIn−0.42]
  }),
  inner: Object.freeze({
    key: 'inner', R: R_IN, T: T_IN, rIn: R_IN - T_IN / 2, rOut: R_IN + T_IN / 2,              // 48.4 … 51.6
    topY: G + H_IN, crenelIn: R_IN + T_IN / 2 - 0.32 - 0.55 / 2,                              // 14.95 · 총안 안쪽 면 51.005 (통로 폭 2.605m)
    gateZones: Object.freeze([Object.freeze([0, 8.5 * DEG]), Object.freeze([Math.PI / 2, 8.0 * DEG])]),   // 문루 패널(±7.82°·±6.89°) + 여유
    innerPad: 0.25, edgePad: 0.42
  })
});
/* 계단 4곳 — thBottom(지면 0.45) → thTop(성벽 상단 순찰로 높이) · 폭 2.2m(성벽 안쪽 면에 밀착)
   bay= 양옆 성탑·성문 탑 충돌원과의 여유는 stats.stage34.wallStairs 로 실측(최소 0.68m) */
const WALL_STAIRS = Object.freeze([
  Object.freeze({ id: 'outer_east', wall: 'outer', thBottom: 28.6 * DEG,  thTop: 45.4 * DEG,  width: 2.2, steps: 36, bay: '남문 진입 뒤 우측(동) 츠빙거 · 외성벽 안쪽 면' }),
  Object.freeze({ id: 'outer_west', wall: 'outer', thBottom: 331.4 * DEG, thTop: 314.6 * DEG, width: 2.2, steps: 36, bay: '남문 진입 뒤 좌측(서) 츠빙거 · 외성벽 안쪽 면' }),
  Object.freeze({ id: 'inner_west', wall: 'inner', thBottom: 279.4 * DEG, thTop: 261.0 * DEG, width: 2.2, steps: 40, bay: '서쪽 빈 통로(west lane) 끝 · 내성벽 안쪽 면' }),
  Object.freeze({ id: 'inner_se',   wall: 'inner', thBottom: 20.6 * DEG,  thTop: 39.3 * DEG,  width: 2.2, steps: 40, bay: '남문 대가로 동측 성벽 골목 · 내성벽 안쪽 면' })
]);
const STAIR_JOIN = 0.45;   // 계단 꼭대기와 순찰로가 겹치는 접합 깊이 (보행 중심 띠가 rIn+0.45 까지 이어짐)
function inGateZone(w, th) {
  for (let i = 0; i < w.gateZones.length; i++) if (Math.abs(wrapAngle(th - w.gateZones[i][0])) <= w.gateZones[i][1]) return true;
  return false;
}
/** 성벽 계단 발판 위(벽체 띠 안쪽 폭) + 꼭대기 접합부 — r ∈ [rIn − width − 0.05, rIn] 은 계단 구간 전체, 벽체 두께 위로의 접합(rIn…rIn+STAIR_JOIN)은 꼭대기 3% 구간만 */
function onWallStair(w, x, z, r) {
  if (r < w.rIn - 4.0 || r > w.rIn + STAIR_JOIN) return false;
  const th = Math.atan2(x, z);
  for (let i = 0; i < WALL_STAIRS.length; i++) {
    const s = WALL_STAIRS[i]; if (WALL_WALK[s.wall] !== w) continue;
    if (r < w.rIn - s.width - 0.05) continue;
    const t = wrapAngle(th - s.thBottom) / wrapAngle(s.thTop - s.thBottom);
    if (t < 0 || t > 1) continue;
    if (r > w.rIn && t < 0.97) continue;      // 계단 입구 쪽 벽체 두께 위 공간(허공)으로는 못 건넌다
    return true;
  }
  return false;
}
/** (x,z)가 성벽 계단 램프(발판) 위 → { s, t } 또는 null. r ∈ [rIn − width, rIn] */
function stairSample(x, z) {
  const r = Math.hypot(x, z);
  for (let i = 0; i < WALL_STAIRS.length; i++) {
    const s = WALL_STAIRS[i], w = WALL_WALK[s.wall];
    if (r < w.rIn - s.width || r > w.rIn) continue;
    const t = wrapAngle(Math.atan2(x, z) - s.thBottom) / wrapAngle(s.thTop - s.thBottom);
    if (t < 0 || t > 1) continue;
    return { s, t };
  }
  return null;
}
/** 성벽 상단 순찰로(상단 통로면) 위 → topY 또는 null (성문 문루 구간 제외 · 총안 안쪽까지) */
function wallWalkSample(x, z) {
  const r = Math.hypot(x, z);
  for (const key of ['outer', 'inner']) {
    const w = WALL_WALK[key];
    if (r < w.rIn || r > w.crenelIn) continue;
    if (inGateZone(w, Math.atan2(x, z))) continue;
    return w.topY;
  }
  return null;
}
/** 플레이어 지면 높이 (도개교 · 내성 계단 · 성벽 순찰로 계단·상단 통로 포함) */
function groundHeight(x, z) {
  if (Math.abs(x) <= 3.2 && z > 72.4 && z < 85.6) return 0.68;      // 남쪽 도개교
  if (Math.abs(z) <= 2.8 && x > 72.4 && x < 85.6) return 0.68;      // 동쪽 도개교
  const ws = stairSample(x, z);                                     // 3.4.0: 성벽 순찰로 계단 램프
  if (ws) { const w = WALL_WALK[ws.s.wall]; return G + (w.topY - G) * ws.t; }
  const ww = wallWalkSample(x, z);                                  // 3.4.0: 성벽 상단 순찰로
  if (ww !== null) return ww;
  const sh = stairHeight(x, z);
  if (sh !== null) return sh;
  return terrainHeight(x, z);
}

/* ═════════════════════════════════════════════════════════════════════════════
   2. 절차 PBR 텍스처 페인터 (외부 이미지 0 · 결정론 · 512/256)
   ═════════════════════════════════════════════════════════════════════════════ */
function makeTex(size, fn, tileM, name) {
  const rgba = new Uint8Array(size * size * 4), hgt = new Uint8Array(size * size * 4), rgh = new Uint8Array(size * size * 4);
  let hasRough = false, sumR = 0, sumG = 0, sumB = 0;
  for (let y = 0; y < size; y++) {
    const v = (y + 0.5) / size;
    for (let x = 0; x < size; x++) {
      const c = fn((x + 0.5) / size, v), i = (y * size + x) * 4;
      rgba[i] = c8(c[0]); rgba[i + 1] = c8(c[1]); rgba[i + 2] = c8(c[2]); rgba[i + 3] = 255;
      sumR += c[0]; sumG += c[1]; sumB += c[2];
      const hh = c8(c[3]); hgt[i] = hgt[i + 1] = hgt[i + 2] = hh; hgt[i + 3] = 255;
      // 3.5단계: 페인터가 5번째 값(거칠기)을 주면 roughnessMap 도 함께 굽는다 (G 채널 사용)
      if (c.length > 4) hasRough = true;
      const rr = c8(c.length > 4 ? c[4] : 0.9); rgh[i] = rgh[i + 1] = rgh[i + 2] = rr; rgh[i + 3] = 255;
    }
  }
  const toCv = (buf) => {
    const cv = document.createElement('canvas'); cv.width = cv.height = size;
    const ctx = cv.getContext('2d'); const img = ctx.createImageData(size, size); img.data.set(buf); ctx.putImageData(img, 0, 0);
    return cv;
  };
  const mk = (cv, srgb, suffix = '') => {
    const t = new THREE.CanvasTexture(cv);
    t.name = name + (srgb ? '_map' : '_bump') + suffix;
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / tileM, 1 / tileM);
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
    t.anisotropy = 4; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.needsUpdate = true;
    return t;
  };
  const res = { map: mk(toCv(rgba), true), bumpMap: mk(toCv(hgt), false) };
  if (hasRough) res.roughnessMap = mk(toCv(rgh), false, '_rough');
  const np = size * size;
  res.meanRGB = [+(sumR / np).toFixed(4), +(sumG / np).toFixed(4), +(sumB / np).toFixed(4)];   // 3.3단계: 평균 색(측정값) — QA 백색도 단언용
  return res;
}

/* ① 아덴 석재 벽돌 — 3m 타일 · 6단 애쉴러 (행마다 다른 블록 폭·높이 — 찍어낸 시멘트 블록 틀 깨기)
   3.5단계: 풍화 석회암·베이지·오커·짙은 슬레이트 블록별 색 편차 + 빗물 세로 얼룩 + 지의류/이끼 + 깊은 줄눈
   return [r, g, b, height, roughness] — 5번째 값은 roughnessMap(G) */
const ASHLAR_ROWS = [0.168, 0.150, 0.184, 0.158, 0.176, 0.164];   // 행 높이 비율 (합 1.0)
const ASHLAR_ROWCOLS = [4, 5, 4, 3, 5, 4];                         // 행마다 블록 수 (폭 0.75~1.0m)
const ASHLAR_ROWOFF = [0.00, 0.37, 0.55, 0.12, 0.64, 0.30];         // 줄맞춤 어긋냄
function paintAshlar(u, v, seed = 311) {
  let row = 0, ry0 = 0, ry1 = ASHLAR_ROWS[0];
  while (row < 5 && v >= ry1) { row++; ry0 = ry1; ry1 += ASHLAR_ROWS[row]; }
  const fy = clamp01((v - ry0) / (ry1 - ry0));
  const cols = ASHLAR_ROWCOLS[row];
  const cu = u * cols + ASHLAR_ROWOFF[row], col = Math.floor(cu), fx = cu - col;
  const rc = row, cc = mod(col, cols);
  const bw = 3 / cols, bh = 3 * ASHLAR_ROWS[row];
  const dx = Math.min(fx, 1 - fx) * bw, dy = Math.min(fy, 1 - fy) * bh;
  const edge = Math.min(dx, dy);
  // 3.3단계(완전 백색성): 줄눈을 더 얇게(0.060 → 0.042m) — 맑은 백회암에 나는 가는 쿨그레이 회색 줄
  const jt = 1 - smoothT(0.009, 0.042, edge);
  const r1 = hash2i(cc, rc, seed + 5), r2 = hash2i(cc, rc, seed + 17), r3 = hash2i(cc, rc, seed + 23), r4 = hash2i(cc, rc, seed + 41);
  const nMac = tileFbm(u, v, 3, seed + 31, 3), nMid = tileFbm(u, v, 11, seed + 43, 2), nFin = tileFbm(u, v, 46, seed + 57, 2);
  // 3.3단계(완전 백색성): 맑은 백회암·대리석 화이트 — 쿨그레이·푸른 기운의 미세 블록 편차(아이보리/베이지 기운 제거)
  const pal = [
    [0.940, 0.945, 0.950], [0.965, 0.965, 0.960], [0.905, 0.915, 0.930], [0.985, 0.980, 0.970],
    [0.880, 0.895, 0.920], [0.845, 0.865, 0.900], [0.955, 0.948, 0.930]
  ];
  const pa = pal[Math.floor(r1 * pal.length) % pal.length], pb = pal[Math.floor(r2 * pal.length) % pal.length];
  const mx = 0.25 + 0.5 * r3;
  let r = pa[0] + (pb[0] - pa[0]) * mx, g = pa[1] + (pb[1] - pa[1]) * mx, b = pa[2] + (pb[2] - pa[2]) * mx;
  // 블록별 명도 편차(±8%) + 따뜻/차가운 미세 색온도 편차 (흰 석재에서도 블록마다 다른 결을 남긴다)
  const bv = 0.92 + 0.16 * r4, warm = (hash2i(cc, rc, seed + 59) - 0.5) * 0.020;
  r = (r + warm) * bv; g = g * bv; b = (b - warm * 0.8) * bv;
  // 베벨 · 상단 하이라이트 · 블록 아래쪽 먼지 그늘(AO) — 밝은 백석은 중간 톤을 낮춰 하이라이트가 날아가지 않게 한다
  const bevel = smoothT(0.0, 0.10, edge);
  const topHi = 1 - smoothT(0.0, 0.18, fy), botAO = smoothT(0.60, 1.0, fy);
  const shade = (0.72 + 0.28 * bevel) * (0.86 + 0.26 * nMac) * (0.915 + 0.17 * nMid) * (0.94 + 0.12 * nFin) * (1 + 0.06 * topHi - 0.13 * botAO);
  r *= shade; g *= shade; b *= shade;
  // 세로 빗물 얼룩 — 길게 흐른 쿨그레이 물때 + 좁은 빗물 자국 (백석 위에서 은은하게)
  const streak = tileFbm(u * 2.4, v * 0.34, 7, seed + 71, 3);
  const st = clamp01((streak - 0.50) * 2.4) * 0.14;
  const drip = tileFbm(u * 13.0, v * 0.22, 13, seed + 89, 2);
  const dr = clamp01((drip - 0.58) * 3.2) * 0.09;
  const stain = clamp01(st + dr);
  r *= 1 - stain * 0.96; g *= 1 - stain * 0.95; b *= 1 - stain * 0.90;
  // 지의류/이끼 얼룩 — 연한 회녹/회청 반점 (줄눈 제외 · 백석 위에서 은은하게)
  const lich = tileFbm(u, v, 5, seed + 103, 3);
  const lichM = clamp01((lich - 0.60) * 3.4) * (0.55 + 0.45 * nFin) * (1 - jt);
  const lichWarm = hash2i(cc, rc, seed + 113) > 0.5;
  r += ((lichWarm ? 0.815 : 0.790) - r) * lichM * 0.32; g += ((lichWarm ? 0.815 : 0.820) - g) * lichM * 0.32; b += ((lichWarm ? 0.740 : 0.790) - b) * lichM * 0.32;
  // 줄눈 — 얇고 연한 쿨그레이 모르타르 + 아주 옅은 이끼 낀 자리 (검은 체커보드 느낌 제거)
  const jn = 0.86 + 0.26 * nMid;
  let jr = 0.615 * jn, jg = 0.635 * jn, jb = 0.675 * jn;
  const moss = clamp01((tileFbm(u, v, 4, seed + 83, 2) - 0.52) * 2.6) * (0.45 + 0.55 * nFin);
  jr += (0.470 - jr) * moss * 0.34; jg += (0.540 - jg) * moss * 0.34; jb += (0.420 - jb) * moss * 0.34;
  const outR = r + (jr - r) * jt, outG = g + (jg - g) * jt, outB = b + (jb - b) * jt;
  // 높이(bump) — 블록 면은 울퉁불퉁 돌출, 줄눈은 완만하게 파임(얇은 줄이 과하게 검게 보이지 않도록)
  const hs = 0.56 + 0.30 * bevel + 0.14 * (nMid - 0.5) + 0.12 * (nFin - 0.5) + 0.12 * (r2 - 0.5);
  const hj = 0.13 + 0.08 * nMid + 0.05 * nFin;
  // 거칠기 — 블록 면 매트(0.80~0.92) · 빗물 자국은 살짝 매끄럽게 · 줄눈·이끼는 최대 거침
  const rough = clamp01((0.88 - 0.12 * r2 + 0.06 * (nFin - 0.5)) * (1 - 0.40 * st) + lichM * 0.10 - jt * 0.02 + jt * 0.10 + moss * 0.06);
  return [clamp01(outR), clamp01(outG), clamp01(outB), clamp01(hs + (hj - hs) * jt), rough];
}

/* ② 부정형 판석/코블스톤 — 4m 타일 (act1-west-village 판석 PBR 계열) */
function paintFlagstone(u, v, seed = 7411) {
  const Gg = 6, gx = u * Gg, gy = v * Gg, cx = Math.floor(gx), cy = Math.floor(gy);
  let f1 = 9, f2 = 9, cid = 0, ox1 = 0, oy1 = 0;
  for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
    const nx = cx + ox, ny = cy + oy, wxn = mod(nx, Gg), wyn = mod(ny, Gg);
    const jx = 0.16 + 0.68 * hash2i(wxn, wyn, seed + 3), jy = 0.16 + 0.68 * hash2i(wxn, wyn, seed + 17);
    const dx = gx - (nx + jx), dy = gy - (ny + jy), d = Math.hypot(dx, dy);
    if (d < f1) { f2 = f1; f1 = d; cid = wxn + wyn * Gg + 1; ox1 = dx; oy1 = dy; }
    else if (d < f2) f2 = d;
  }
  const edge = f2 - f1;
  const nMacro = tileFbm(u, v, 4, seed + 21, 2), nMid = tileFbm(u, v, 12, seed + 33, 2), nFine = tileFbm(u, v, 44, seed + 45, 2);
  const jointW = 0.030 + 0.030 * nMid + 0.016 * nMacro;
  const jointT = 1 - smoothT(jointW, jointW + 0.046, edge);
  const pal = [[0.60, 0.565, 0.505], [0.535, 0.515, 0.475], [0.635, 0.585, 0.495], [0.49, 0.475, 0.445], [0.58, 0.54, 0.46], [0.56, 0.53, 0.50]];
  const r1 = hash2i(cid, 11, seed + 5), r2 = hash2i(cid, 23, seed + 9), r3 = hash2i(cid, 37, seed + 13);
  const pa = pal[Math.floor(r1 * pal.length) % pal.length], pb = pal[Math.floor(r2 * pal.length) % pal.length];
  const mixv = 0.35 * r3;
  const baseR = pa[0] + (pb[0] - pa[0]) * mixv, baseG = pa[1] + (pb[1] - pa[1]) * mixv, baseB = pa[2] + (pb[2] - pa[2]) * mixv;
  const bevel = smoothT(0.0, 0.17, edge);
  const tilt = 1 + (ox1 * 0.06 + oy1 * 0.09) * 0.6;
  const shade = (0.83 + 0.17 * bevel) * (0.90 + 0.2 * nMacro) * (0.93 + 0.14 * nMid) * (0.96 + 0.08 * nFine) * (0.87 + 0.26 * r2) * tilt;
  let sr = baseR * shade + (nFine - 0.5) * 0.055, sg = baseG * shade + (nFine - 0.5) * 0.05, sb = baseB * shade + (nFine - 0.5) * 0.04;
  const dustT = (1 - bevel) * clamp01((tileFbm(u, v, 7, seed + 55, 2) - 0.42) * 1.8) * 0.55;
  sr += (0.40 - sr) * dustT; sg += (0.35 - sg) * dustT; sb += (0.27 - sb) * dustT;
  const jn = 0.86 + 0.32 * nMid;
  let jr = 0.30 * jn, jg = 0.265 * jn, jb = 0.21 * jn;
  const mossT = clamp01((tileFbm(u, v, 5, seed + 77, 2) - 0.56) * 2.6) * (0.55 + 0.45 * nFine);
  jr += (0.20 - jr) * mossT * 0.7; jg += (0.255 - jg) * mossT * 0.7; jb += (0.125 - jb) * mossT * 0.7;
  const r = sr + (jr - sr) * jointT, g = sg + (jg - sg) * jointT, b = sb + (jb - sb) * jointT;
  const hs = 0.34 + 0.5 * bevel + 0.09 * (nMid - 0.5) + 0.05 * (nFine - 0.5), hj = 0.10 + 0.08 * nMid + 0.05 * nFine;
  return [clamp01(r), clamp01(g), clamp01(b), clamp01(hs + (hj - hs) * jointT)];
}

/* ③ 슬레이트(짙은 청회) 기와 — 2m 타일 · 3.5단계: 더 짙고 차가운 청회색 + 겹침 음영·앞판 하이라이트 강화(성벽 따뜻한 석재와 대비) */
function paintSlate(u, v, seed = 515) {
  const rows = 10, cols = 7;
  const rv = v * rows, row = Math.floor(rv), fy = rv - row;
  const cu = u * cols + (row % 2) * 0.5, col = Math.floor(cu), fx = cu - col;
  const rc = mod(row, rows), cc = mod(col, cols);
  const r1 = hash2i(cc, rc, seed + 3), r2 = hash2i(cc, rc, seed + 11), r3 = hash2i(cc, rc, seed + 37);
  const n = tileFbm(u, v, 14, seed + 27, 2), nW = tileFbm(u * 1.5, v * 0.5, 5, seed + 49, 2);
  const gapX = 1 - smoothT(0.0, 0.075, Math.min(fx, 1 - fx));
  // 기와 겹침 음영: 행 위의 기와 노린 끝(fy→1)이 아래 행 머리(fy→0)를 덮으므로 머리쪽이 그늘
  const occl = 1 - smoothT(0.0, 0.34, fy);
  const tone = (r3 - 0.5) * 0.05;                          // 판마다 따뜻/차가운 미세 편차
  // 3.2단계(흰성 1안): 짙은 로열 블루 슬레이트 — 흰 백석 성벽과 대비되는 선명한 왕도 지붕
  let r = 0.112 + 0.050 * r1 + 0.028 * (n - 0.5) + tone * 0.5, g = 0.165 + 0.065 * r1 + 0.028 * (n - 0.5), b = 0.385 + 0.120 * r1 + 0.042 * (n - 0.5) - tone * 0.4;
  // 물때 낀 판은 살짝 밝은 청록빛으로 탈색
  const dampT = clamp01((nW - 0.56) * 2.6) * 0.30;
  r += (0.19 - r) * dampT; g += (0.25 - g) * dampT; b += (0.38 - b) * dampT;
  // 노린 끝 하이라이트 (아래로 갈수록 밝은 판 끝)
  const hi = smoothT(0.74, 0.97, fy) * 0.11;
  r += hi; g += hi; b += hi * 1.08;
  const sh = 1 - gapX * 0.55 - occl * 0.42;
  r *= sh; g *= sh; b *= sh;
  const h = 0.18 + 0.50 * smoothT(0.0, 0.92, fy) + 0.14 * r2 - gapX * 0.22;
  return [clamp01(r), clamp01(g), clamp01(b), clamp01(h)];
}

/* ④ 점토 기와(테라코타) — 2.4m 타일 */
function paintTerracotta(u, v, seed = 627) {
  const rows = 8, cols = 7;
  const rv = v * rows, row = Math.floor(rv), fy = rv - row;
  const cu = u * cols + (row % 2) * 0.5, col = Math.floor(cu), fx = cu - col;
  const rc = mod(row, rows), cc = mod(col, cols);
  const r1 = hash2i(cc, rc, seed + 3), r2 = hash2i(cc, rc, seed + 19);
  const n = tileFbm(u, v, 12, seed + 31, 2);
  const gapX = 1 - smoothT(0.0, 0.08, Math.min(fx, 1 - fx));
  const edgeY = 1 - smoothT(0.0, 0.16, 1 - fy);
  const bulge = 0.5 + 0.5 * Math.sin(fx * Math.PI);
  let r = 0.575 + 0.11 * r1 + 0.04 * (n - 0.5), g = 0.315 + 0.075 * r1 + 0.03 * (n - 0.5), b = 0.19 + 0.05 * r1 + 0.02 * (n - 0.5);
  const hi = smoothT(0.70, 0.95, fy) * 0.09 + bulge * 0.05;
  r += hi; g += hi * 0.8; b += hi * 0.6;
  r *= 1 - gapX * 0.45 - edgeY * 0.30; g *= 1 - gapX * 0.45 - edgeY * 0.30; b *= 1 - gapX * 0.45 - edgeY * 0.30;
  const h = 0.28 + 0.35 * fy + 0.22 * bulge + 0.1 * r2 - gapX * 0.2;
  return [clamp01(r), clamp01(g), clamp01(b), clamp01(h)];
}

/* ⑤ 회반죽 — 3m 타일 */
function paintPlaster(u, v, seed = 733) {
  const n1 = tileFbm(u, v, 3, seed, 3), n2 = tileFbm(u, v, 9, seed + 13, 2), nf = tileFbm(u, v, 40, seed + 29, 2);
  const shade = 0.86 + 0.20 * n1 + 0.10 * (n2 - 0.5) + 0.05 * (nf - 0.5);
  let r = 0.845 * shade, g = 0.785 * shade, b = 0.665 * shade;
  const damp = smoothT(0.54, 0.72, tileFbm(u, v, 2, seed + 41, 2)) * 0.34;
  r += (0.55 - r) * damp; g += (0.50 - g) * damp; b += (0.40 - b) * damp;
  const crack = smoothT(0.0, 0.010, 0.010 - Math.abs(tileFbm(u, v, 9, seed + 53, 2) - 0.5)) * 0.20;
  r *= 1 - crack; g *= 1 - crack; b *= 1 - crack;
  return [clamp01(r), clamp01(g), clamp01(b), clamp01(0.42 + 0.34 * n1 + 0.12 * nf - crack * 0.3)];
}

/* ⑥ 목재 판자(세로결) — 2m 타일 */
function paintWood(u, v, seed = 839) {
  const cols = 8, cu = u * cols, col = Math.floor(cu), fx = cu - col, cc = mod(col, cols);
  const r1 = hash2i(cc, 7, seed + 3), r2 = hash2i(cc, 13, seed + 11);
  const gap = 1 - smoothT(0.0, 0.10, Math.min(fx, 1 - fx));
  const grain = tileFbm(u * 3.0, v * 0.5, 18, seed + 23, 3);
  const shade = 0.80 + 0.25 * grain + 0.10 * r1;
  let r = 0.335 * shade, g = 0.235 * shade, b = 0.145 * shade;
  r *= 1 - gap * 0.55; g *= 1 - gap * 0.55; b *= 1 - gap * 0.55;
  return [clamp01(r), clamp01(g), clamp01(b), clamp01(0.4 + 0.3 * grain + 0.2 * r2 - gap * 0.25)];
}

/* ⑦-b 3.3단계: 내성 성채 둔턱 잔디 — 5m 타일 (웜 중세 초원 잔디 + 마른풀·클로버·노출 흙 반점)
   바깥 초원 잔디(paintGrass)와 같은 계열이되 둔턱 사면에서 한층 또렷하게 읽히도록 결을 살짝 키웠다. 흙/이끼 블렌드는 셰이더(applyMoundGrassShader)가 월드 좌표로 맡는다 */
function paintMoundGrass(u, v, seed = 1621) {
  const n1 = tileFbm(u, v, 4, seed, 3), n2 = tileFbm(u, v, 13, seed + 17, 3), n3 = tileFbm(u, v, 46, seed + 37, 2);
  const dry = smoothT(0.50, 0.72, tileFbm(u, v, 3, seed + 51, 2));
  let r = 0.325 + 0.115 * n2 + 0.060 * (n3 - 0.5), g = 0.465 + 0.115 * n2 + 0.065 * (n3 - 0.5), b = 0.195 + 0.065 * n2;
  // 볕에 바랜 마른풀 반점
  r += (0.585 - r) * dry * 0.46; g += (0.545 - g) * dry * 0.46; b += (0.295 - b) * dry * 0.46;
  // 짙은 클로버·풀숲 패치
  const lush = smoothT(0.55, 0.78, tileFbm(u, v, 5, seed + 71, 2));
  r += (0.235 - r) * lush * 0.44; g += (0.420 - g) * lush * 0.44; b += (0.160 - b) * lush * 0.44;
  const s = 0.84 + 0.32 * n1 + 0.10 * (n3 - 0.5);
  r *= s; g *= s; b *= s;
  // 드문드문 드러난 흙·모래 반점(평탄한 카펫 느낌 제거)
  const bare = smoothT(0.69, 0.84, tileFbm(u, v, 8, seed + 97, 3)) * 0.72;
  r += (0.435 - r) * bare; g += (0.360 - g) * bare; b += (0.250 - b) * bare;
  // 높이(bump) — 풀 덩이 솟고 흙 반점은 살짝 꺼짐
  const h = clamp01(0.42 + 0.30 * n2 + 0.26 * (n3 - 0.5) - 0.16 * bare + 0.10 * n1);
  return [clamp01(r), clamp01(g), clamp01(b), h];
}

/* ⑦ 잔디 — 8m 타일 */
function paintGrass(u, v, seed = 947) {
  const n1 = tileFbm(u, v, 4, seed, 3), n2 = tileFbm(u, v, 14, seed + 17, 3), n3 = tileFbm(u, v, 48, seed + 37, 2);
  const dry = smoothT(0.52, 0.70, tileFbm(u, v, 3, seed + 51, 2));
  let r = 0.33 + 0.12 * n2 + 0.05 * (n3 - 0.5), g = 0.455 + 0.11 * n2 + 0.05 * (n3 - 0.5), b = 0.20 + 0.06 * n2;
  r += (0.56 - r) * dry * 0.45; g += (0.52 - g) * dry * 0.45; b += (0.30 - b) * dry * 0.45;
  const s = 0.86 + 0.30 * n1;
  return [clamp01(r * s), clamp01(g * s), clamp01(b * s), clamp01(0.4 + 0.3 * n2 + 0.3 * n3)];
}

/* ⑧ 밀밭 — 4m 타일 */
function paintWheat(u, v, seed = 1051) {
  const n1 = tileFbm(u, v, 5, seed, 3), n2 = tileFbm(u, v, 22, seed + 13, 2);
  const row = 0.5 + 0.5 * Math.sin(u * Math.PI * 2 * 16 + n1 * 3.0);
  const s = 0.80 + 0.30 * n1 + 0.14 * (row - 0.5) + 0.08 * (n2 - 0.5);
  return [clamp01(0.80 * s), clamp01(0.655 * s), clamp01(0.30 * s), clamp01(0.35 + 0.4 * row + 0.2 * n2)];
}

/* ⑧-b 밀밭 고랑(furrow) PBR — 4m 타일 · v(폭) 방향으로 이랑 8줄(0.5m 간격) · 흙 골 + 황금 그루터기 이랑 */
function paintFurrow(u, v, seed = 1451) {
  const rows = 8, p = v * rows, fy = p - Math.floor(p);
  const ridge = 0.5 + 0.5 * Math.sin(fy * Math.PI * 2);
  const n1 = tileFbm(u, v, 5, seed, 3), n2 = tileFbm(u, v, 26, seed + 13, 2), n3 = tileFbm(u, v, 68, seed + 29, 2);
  const ridgeW = clamp01(ridge + 0.10 * (n1 - 0.5));
  const k = smoothT(0.30, 0.82, ridgeW);
  // 흙 골: 진한 갈색 / 이랑: 잘린 밀 그루터기 황금빛
  const sr = 0.285 + 0.07 * n2, sg = 0.195 + 0.05 * n2, sb = 0.115 + 0.03 * n2;
  const yr = 0.70 + 0.14 * n2, yg = 0.565 + 0.10 * n2, yb = 0.255 + 0.06 * n2;
  let r = sr + (yr - sr) * k, g = sg + (yg - sg) * k, b = sb + (yb - sb) * k;
  const s = 0.86 + 0.24 * n1 + 0.10 * (n3 - 0.5);
  const ripe = smoothT(0.42, 0.68, tileFbm(u * 1.5, v * 0.5, 3, seed + 41, 2));
  r *= s; g *= s * (0.92 + 0.10 * ripe); b *= s;
  return [clamp01(r), clamp01(g), clamp01(b), clamp01(0.14 + 0.74 * k + 0.10 * (n2 - 0.5) + 0.08 * (n3 - 0.5))];
}

/* ⑨ 절벽 바위 — 6m 타일 */
function paintRock(u, v, seed = 1153) {
  const strata = tileFbm(u * 0.6, v * 2.4, 6, seed, 3), n1 = tileFbm(u, v, 5, seed + 19, 3), n2 = tileFbm(u, v, 20, seed + 41, 2);
  const band = 0.5 + 0.5 * Math.sin((v * 7 + strata * 2.2) * Math.PI * 2);
  const s = 0.72 + 0.34 * n1 + 0.22 * (band - 0.5) + 0.10 * (n2 - 0.5);
  const moss = smoothT(0.60, 0.76, tileFbm(u, v, 4, seed + 61, 2)) * 0.22;
  let r = 0.475 * s, g = 0.435 * s, b = 0.385 * s;
  r += (0.24 - r) * moss; g += (0.30 - g) * moss; b += (0.17 - b) * moss;
  return [clamp01(r), clamp01(g), clamp01(b), clamp01(0.35 + 0.35 * n1 + 0.3 * band)];
}

/* ⑩ 초가 — 3m 타일 */
function paintThatch(u, v, seed = 1259) {
  const cols = 10, rv = v * 4, row = Math.floor(rv), fy = rv - row;
  const grain = tileFbm(u * 6.0, v * 0.6, 14, seed, 3), n = tileFbm(u, v, 6, seed + 23, 2);
  const edge = 1 - smoothT(0.0, 0.2, 1 - fy);
  const s = (0.78 + 0.34 * grain + 0.12 * n) * (1 - edge * 0.35);
  return [clamp01(0.63 * s), clamp01(0.50 * s), clamp01(0.28 * s), clamp01(0.3 + 0.4 * grain + 0.25 * fy)];
}

/* ⑪ 흙길 — 5m 타일 */
function paintDirt(u, v, seed = 1361) {
  const n1 = tileFbm(u, v, 4, seed, 3), n2 = tileFbm(u, v, 16, seed + 17, 3), nf = tileFbm(u, v, 48, seed + 31, 2);
  const s = 0.80 + 0.30 * n1 + 0.14 * (n2 - 0.5) + 0.10 * (nf - 0.5);
  const peb = smoothT(0.66, 0.80, nf);
  let r = 0.505 * s, g = 0.415 * s, b = 0.295 * s;
  r += (0.56 - r) * peb * 0.6; g += (0.52 - g) * peb * 0.6; b += (0.44 - b) * peb * 0.6;
  return [clamp01(r), clamp01(g), clamp01(b), clamp01(0.35 + 0.3 * n1 + 0.3 * n2)];
}

/* ⑫ 아덴 왕국 왕실 고급 문장 배너 (512×768 · RGBA 알파 컷아웃 · 절차 캔버스 · 3.5.1)
   ― 딥 로열 블루 벨벳 다마스크 + 이중 앤티크 골드 브로케이드 보더 + 제비꼬리(swallowtail) + 금술 프린지·태슬
   ― 중앙 왕실 문장: 4분할 고딕 방패(아주르 백합 / 궬 람판트 사자) · 음영 골드 고딕 왕관+보석 · 등불 불꽃 피니얼
     · 황금 월계수 화환 · 아칸서스 만틀링 서포터 · 모토 리본(LUX IN TENEBRIS) */
function paintRoyalBanner(cv) {
  const W = 512, H = 768;
  cv.width = W; cv.height = H;
  const x = cv.getContext('2d');
  let _sd = 9127;
  const rnd = () => { _sd = (_sd * 1664525 + 1013904223) >>> 0; return _sd / 4294967296; };

  /* ── 팔레트 ── */
  const C = {
    navD: '#081536', nav: '#10265c', navM: '#183478', navL: '#25499c', navH: '#3f68c6',
    gueD: '#4a0a14', gue: '#7a1522', gueL: '#a3242f', gueH: '#c23a40',
    gSh: '#4a3110', gDp: '#7a5118', gM: '#b7842b', gB: '#e0b04a', gL: '#f6d987', gW: '#fff3c8',
    ink: '#22150a'
  };
  const gold = (x0, y0, x1, y1, k = 1) => {
    const g = x.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, k >= 1 ? C.gL : C.gB);
    g.addColorStop(0.28, k >= 1 ? C.gB : C.gM);
    g.addColorStop(0.52, k >= 1 ? C.gW : C.gL);
    g.addColorStop(0.76, k >= 1 ? C.gB : C.gM);
    g.addColorStop(1, k >= 1 ? C.gDp : C.gSh);
    return g;
  };
  const goldV = (y0, y1, k = 1) => {
    const g = x.createLinearGradient(0, y0, 0, y1);
    g.addColorStop(0, k >= 1 ? C.gW : C.gL);
    g.addColorStop(0.22, k >= 1 ? C.gL : C.gB);
    g.addColorStop(0.55, k >= 1 ? C.gB : C.gM);
    g.addColorStop(0.86, k >= 1 ? C.gM : C.gDp);
    g.addColorStop(1, k >= 1 ? C.gDp : C.gSh);
    return g;
  };

  /* ── 폴리곤 유틸 (화면 좌표 y-아래 · 시계방향) ── */
  const CLOTH = [[0, 0], [512, 0], [512, 688], [446, 768], [256, 632], [66, 768], [0, 688]];
  const poly = (pts) => { const p = new Path2D(); pts.forEach((q, i) => i ? p.lineTo(q[0], q[1]) : p.moveTo(q[0], q[1])); p.closePath(); return p; };
  function insetPoly(pts, d) {
    const n = pts.length, edges = [];
    for (let i = 0; i < n; i++) {
      const a = pts[i], b = pts[(i + 1) % n], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
      const nx = -dy / L, ny = dx / L;   // 안쪽 법선 (시계방향 폴리곤)
      edges.push({ px: a[0] + nx * d, py: a[1] + ny * d, dx, dy });
    }
    const out = [];
    for (let i = 0; i < n; i++) {
      const e1 = edges[(i - 1 + n) % n], e2 = edges[i];
      const det = e1.dx * e2.dy - e1.dy * e2.dx;
      const rx = e2.px - e1.px, ry = e2.py - e1.py;
      const t = (rx * e2.dy - ry * e2.dx) / det;
      out.push([e1.px + e1.dx * t, e1.py + e1.dy * t]);
    }
    return out;
  }
  const outerPath = poly(CLOTH);
  const bandPath = (d0, d1) => { const p = new Path2D(); p.addPath(poly(insetPoly(CLOTH, d0))); p.addPath(poly(insetPoly(CLOTH, d1))); return p; };

  /* ═══ 1. 천 기본 — 딥 로열 블루 벨벳·다마스크·세로 주름 ═══ */
  x.save(); x.clip(outerPath);
  let g = x.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#1d3d86'); g.addColorStop(0.35, C.navM); g.addColorStop(0.72, C.nav); g.addColorStop(1, C.navD);
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  // 세로 주름(벨벳 명암) — 은은한 사인 밴드
  for (let xi = 0; xi < W; xi += 4) {
    const u = xi / W;
    const fold = Math.sin(u * Math.PI * 7.0 + 0.7) * 0.55 + Math.sin(u * Math.PI * 13.0 + 2.1) * 0.25;
    const a = Math.max(0, fold) * 0.16, s = Math.max(0, -fold) * 0.30;
    if (a > 0.004) { x.fillStyle = `rgba(120,165,255,${a.toFixed(3)})`; x.fillRect(xi, 0, 4, H); }
    if (s > 0.004) { x.fillStyle = `rgba(2,6,26,${s.toFixed(3)})`; x.fillRect(xi, 0, 4, H); }
  }
  // 다마스크(오gee 격자 + 왕실 백합) 타일 패턴
  {
    const t = document.createElement('canvas'); t.width = 64; t.height = 80;
    const tx = t.getContext('2d');
    tx.strokeStyle = 'rgba(90,130,220,0.55)'; tx.lineWidth = 2.2;
    tx.beginPath(); tx.moveTo(32, 0); tx.quadraticCurveTo(58, 20, 32, 40); tx.quadraticCurveTo(6, 60, 32, 80); tx.stroke();
    tx.beginPath(); tx.moveTo(0, 40); tx.quadraticCurveTo(16, 20, 32, 0); tx.moveTo(64, 40); tx.quadraticCurveTo(48, 20, 32, 0); tx.stroke();
    tx.beginPath(); tx.moveTo(0, 40); tx.quadraticCurveTo(16, 60, 32, 80); tx.moveTo(64, 40); tx.quadraticCurveTo(48, 60, 32, 80); tx.stroke();
    // 작은 백합 모티프
    tx.fillStyle = 'rgba(110,150,235,0.55)';
    for (const [fx, fy, sc] of [[32, 40, 2.1], [0, 0, 1.5], [64, 0, 1.5], [0, 80, 1.5], [64, 80, 1.5]]) {
      tx.save(); tx.translate(fx, fy); tx.scale(sc, sc);
      tx.beginPath(); tx.moveTo(0, -10); tx.quadraticCurveTo(5, -2, 0, 3); tx.quadraticCurveTo(-5, -2, 0, -10); tx.fill();
      tx.beginPath(); tx.moveTo(0, 0); tx.quadraticCurveTo(10, -6, 11, 1); tx.quadraticCurveTo(5, 2, 2, 2); tx.fill();
      tx.beginPath(); tx.moveTo(0, 0); tx.quadraticCurveTo(-10, -6, -11, 1); tx.quadraticCurveTo(-5, 2, -2, 2); tx.fill();
      tx.fillRect(-4, 2, 8, 2.2);
      tx.beginPath(); tx.moveTo(0, 4); tx.lineTo(2.6, 4); tx.lineTo(0, 12); tx.lineTo(-2.6, 4); tx.fill();
      tx.restore();
    }
    const pat = x.createPattern(t, 'repeat');
    x.save(); x.globalAlpha = 0.62; x.fillStyle = pat; x.fillRect(0, 0, W, H); x.restore();
  }
  // 직조 결 (미세 세로실 + 가로실 + 노이즈)
  for (let xi = 0; xi < W; xi += 2) { x.fillStyle = xi % 4 ? 'rgba(255,255,255,0.018)' : 'rgba(0,0,10,0.05)'; x.fillRect(xi, 0, 1, H); }
  for (let yi = 0; yi < H; yi += 3) { x.fillStyle = 'rgba(0,0,12,0.035)'; x.fillRect(0, yi, W, 1); }
  for (let i = 0; i < 5200; i++) {
    const px = rnd() * W, py = rnd() * H, a = rnd();
    x.fillStyle = a > 0.5 ? `rgba(255,255,255,${(0.03 + a * 0.04).toFixed(3)})` : `rgba(0,0,14,${(0.04 + a * 0.08).toFixed(3)})`;
    x.fillRect(px, py, 1.4, 1.4);
  }
  // 가장자리 비네트
  g = x.createRadialGradient(W / 2, H * 0.46, 110, W / 2, H * 0.46, 470);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.62, 'rgba(0,4,20,0.10)'); g.addColorStop(1, 'rgba(0,2,14,0.42)');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  x.restore();

  /* ═══ 2. 앤티크 골드 브로케이드 이중 보더 ═══ */
  let bp = bandPath(0, 4.5); x.fillStyle = '#211306'; x.fill(bp, 'evenodd');
  x.save(); x.clip(bandPath(4.5, 26), 'evenodd');
  let bg = x.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#b9862c'); bg.addColorStop(0.12, '#f6d987'); bg.addColorStop(0.25, '#c69432');
  bg.addColorStop(0.4, '#f2cf78'); bg.addColorStop(0.55, '#a3711f'); bg.addColorStop(0.7, '#e6bd5c');
  bg.addColorStop(0.85, '#8a5d1a'); bg.addColorStop(1, '#d7a843');
  x.fillStyle = bg; x.fillRect(0, 0, W, H);
  // 브로케이드 격자 무늬 (다이아·구슬)
  x.fillStyle = 'rgba(74,49,14,0.42)'; x.strokeStyle = 'rgba(255,240,190,0.50)'; x.lineWidth = 1.2;
  for (let yy = -30; yy < H + 30; yy += 16) {
    for (let xx = -30 + ((Math.round(yy / 16) % 2) ? 9 : 0); xx < W + 30; xx += 18) {
      x.beginPath(); x.moveTo(xx, yy - 4.5); x.lineTo(xx + 4.5, yy); x.lineTo(xx, yy + 4.5); x.lineTo(xx - 4.5, yy); x.closePath(); x.fill();
    }
  }
  x.restore();
  // 브로케이드 양각 베벨
  x.save(); x.strokeStyle = 'rgba(255,244,205,0.55)'; x.lineWidth = 1.6; x.stroke(poly(insetPoly(CLOTH, 5.8)));
  x.strokeStyle = 'rgba(40,26,8,0.75)'; x.lineWidth = 2.2; x.stroke(poly(insetPoly(CLOTH, 25.5))); x.restore();
  // 내측 어두운 홈 + 밝은 필릿
  x.fillStyle = '#1e1206'; x.fill(bandPath(26, 29), 'evenodd');
  g = x.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#fff0b8'); g.addColorStop(0.2, '#e3b654'); g.addColorStop(0.5, '#fff1bd'); g.addColorStop(0.8, '#d3a03c'); g.addColorStop(1, '#8e6119');
  x.fillStyle = g; x.fill(bandPath(29, 33), 'evenodd');

  /* ═══ 3. 필드 내부 장식 클립 ═══ */
  const FIELD = poly(insetPoly(CLOTH, 33));
  x.save(); x.clip(FIELD);
  // 필드 안쪽 그림자(보더가 누르는 명암)
  x.save(); x.strokeStyle = 'rgba(0,2,14,0.55)'; x.lineWidth = 16; x.stroke(poly(insetPoly(CLOTH, 40))); x.restore();

  /* ── 유틸: 금속 채움 (그라디언트 + 어두운 외곽선 + 하이라이트) ── */
  const fillGold = (path, bbox, k = 1, lw = 2.2) => {
    const [x0, y0, x1, y1] = bbox;
    x.save();
    x.fillStyle = gold(x0, y0, x1, y1, k); x.fill(path);
    x.strokeStyle = C.ink; x.lineWidth = lw; x.lineJoin = 'round'; x.stroke(path);
    x.restore();
  };

  /* ── 왕실 백합(Fleur-de-lis) 경로 (단위 높이 1, 중심 0,0) ── */
  function fleurPath() {
    const p = new Path2D();
    // 중앙 꽃잎
    p.moveTo(0, -0.50); p.bezierCurveTo(0.10, -0.36, 0.115, -0.18, 0.05, -0.02);
    p.lineTo(-0.05, -0.02); p.bezierCurveTo(-0.115, -0.18, -0.10, -0.36, 0, -0.50); p.closePath();
    // 좌우 꽃잎 (바깥으로 말리는 곡선)
    for (const s of [1, -1]) {
      p.moveTo(s * 0.03, -0.05);
      p.bezierCurveTo(s * 0.10, -0.14, s * 0.17, -0.32, s * 0.27, -0.37);
      p.bezierCurveTo(s * 0.33, -0.26, s * 0.30, -0.08, s * 0.19, 0.00);
      p.bezierCurveTo(s * 0.12, 0.04, s * 0.06, 0.02, s * 0.03, -0.05); p.closePath();
    }
    // 띠(토르)
    p.moveTo(-0.17, -0.03); p.lineTo(0.17, -0.03); p.lineTo(0.17, 0.05); p.lineTo(-0.17, 0.05); p.closePath();
    // 아래 꼬리 — 중앙 검형 + 좌우 말림
    p.moveTo(-0.035, 0.05); p.lineTo(0, 0.30); p.lineTo(0.035, 0.05); p.closePath();
    for (const s of [1, -1]) {
      p.moveTo(s * 0.09, 0.05); p.bezierCurveTo(s * 0.17, 0.10, s * 0.24, 0.18, s * 0.27, 0.29);
      p.bezierCurveTo(s * 0.19, 0.26, s * 0.11, 0.17, s * 0.05, 0.08); p.closePath();
    }
    return p;
  }
  const FLEUR = fleurPath();
  function drawFleur(cx, cy, size, rot = 0, k = 1) {
    x.save(); x.translate(cx, cy); x.rotate(rot); x.scale(size, size);
    x.fillStyle = gold(-0.3, -0.5, 0.3, 0.5, k); x.fill(FLEUR);
    x.strokeStyle = C.ink; x.lineWidth = 0.028; x.lineJoin = 'round'; x.stroke(FLEUR);
    // 하이라이트 결
    x.strokeStyle = 'rgba(255,248,214,0.85)'; x.lineWidth = 0.014;
    x.beginPath(); x.moveTo(0, -0.44); x.lineTo(0, -0.08); x.stroke();
    x.beginPath(); x.moveTo(0.06, -0.12); x.quadraticCurveTo(0.17, -0.25, 0.25, -0.33); x.stroke();
    x.beginPath(); x.moveTo(-0.06, -0.12); x.quadraticCurveTo(-0.17, -0.25, -0.25, -0.33); x.stroke();
    x.restore();
  }

  /* ── 코너 백합 장식 ── */
  drawFleur(84, 92, 62, -0.06, 0.92);
  drawFleur(428, 92, 62, 0.06, 0.92);
  drawFleur(80, 590, 46, -0.16, 0.86);
  drawFleur(432, 590, 46, 0.16, 0.86);

  /* ── 고딕 방패 경로 ── */
  function shieldPath(cx, top, hw, h) {
    const p = new Path2D();
    p.moveTo(cx - hw, top);
    p.quadraticCurveTo(cx - hw * 0.45, top - h * 0.045, cx, top - h * 0.030);
    p.quadraticCurveTo(cx + hw * 0.45, top - h * 0.045, cx + hw, top);
    p.bezierCurveTo(cx + hw * 1.04, top + h * 0.34, cx + hw * 0.90, top + h * 0.64, cx, top + h);
    p.bezierCurveTo(cx - hw * 0.90, top + h * 0.64, cx - hw * 1.04, top + h * 0.34, cx - hw, top);
    p.closePath();
    return p;
  }
  const SC = { cx: 256, top: 228, hw: 102, h: 256 };
  const SH_OUT = shieldPath(SC.cx, SC.top, SC.hw, SC.h);
  const SH_IN = shieldPath(SC.cx, SC.top + 15, SC.hw - 15, SC.h - 30);

  /* ── 아칸서스 만틀링 (방패 좌우 황금 잎 서포터) — 곡선 척추 + 로브 + 끝 소용돌이 ── */
  function acanthusFrond(bx, by, cx, cy, tx, ty, width, lobes, k = 0.9, curlDir = 1) {
    const N = 96;
    const P = (t) => { const u = 1 - t; return [u * u * bx + 2 * u * t * cx + t * t * tx, u * u * by + 2 * u * t * cy + t * t * ty]; };
    const Tg = (t) => { const u = 1 - t; const dx = 2 * u * (cx - bx) + 2 * t * (tx - cx), dy = 2 * u * (cy - by) + 2 * t * (ty - cy); const L = Math.hypot(dx, dy) || 1; return [dx / L, dy / L]; };
    const env = (t) => Math.pow(Math.sin(Math.PI * Math.pow(Math.min(1, Math.max(0, t)), 0.70)), 0.66);
    const wAt = (t) => width * env(t) * (0.66 + 0.44 * Math.pow(Math.abs(Math.sin(t * Math.PI * lobes)), 0.7));
    // 끝 소용돌이 경로 (척추 연장)
    const [tdx, tdy] = Tg(1);
    const R0 = width * 0.58;
    const ccx = tx - tdy * curlDir * R0, ccy = ty + tdx * curlDir * R0;
    const a0 = Math.atan2(ty - ccy, tx - ccx);
    // 1) 소용돌이 (뒤에 먼저)
    x.save();
    const spiral = (sc) => {
      x.beginPath();
      for (let i = 0; i <= 30; i++) {
        const t = i / 30, a = a0 + curlDir * t * Math.PI * 1.45, rr = R0 * (1 - 0.74 * t) * sc;
        const px = ccx + Math.cos(a) * rr, py = ccy + Math.sin(a) * rr;
        i ? x.lineTo(px, py) : x.moveTo(px, py);
      }
    };
    x.lineCap = 'round'; x.lineJoin = 'round';
    spiral(1); x.strokeStyle = C.ink; x.lineWidth = width * 0.36 + 4.5; x.stroke();
    spiral(1); x.strokeStyle = gold(ccx - R0, ccy - R0, ccx + R0, ccy + R0, k); x.lineWidth = width * 0.36; x.stroke();
    spiral(0.92); x.strokeStyle = 'rgba(255,246,206,0.7)'; x.lineWidth = 1.8; x.stroke();
    x.restore();
    // 2) 본체 잎
    const p = new Path2D();
    for (let i = 0; i <= N; i++) {
      const t = i / N, [px, py] = P(t), [dx, dy] = Tg(t), w = wAt(t);
      const qx = px - dy * w, qy = py + dx * w;
      i ? p.lineTo(qx, qy) : p.moveTo(qx, qy);
    }
    for (let i = N; i >= 0; i--) {
      const t = i / N, [px, py] = P(t), [dx, dy] = Tg(t), w = wAt(t);
      p.lineTo(px + dy * w, py - dx * w);
    }
    p.closePath();
    x.save();
    x.fillStyle = gold(bx, by, tx, ty, k); x.fill(p);
    // 안쪽 음영(척추 아래쪽 어둡게) → 입체감
    x.save(); x.clip(p);
    const [ndx, ndy] = Tg(0.5);
    const sg = x.createLinearGradient(bx - ndy * width, by + ndx * width, bx + ndy * width, by - ndx * width);
    sg.addColorStop(0, 'rgba(40,24,6,0.34)'); sg.addColorStop(0.45, 'rgba(40,24,6,0)'); sg.addColorStop(1, 'rgba(255,248,214,0.28)');
    x.fillStyle = sg; x.fill(p);
    x.restore();
    x.strokeStyle = C.ink; x.lineWidth = 2.4; x.lineJoin = 'round'; x.stroke(p);
    // 척추 잎맥 (잎 안쪽만)
    x.save(); x.clip(p);
    x.strokeStyle = 'rgba(255,246,206,0.8)'; x.lineWidth = 2.1; x.beginPath();
    for (let i = 4; i <= N - 8; i++) { const [px, py] = P(i / N); i === 4 ? x.moveTo(px, py) : x.lineTo(px, py); }
    x.stroke();
    x.strokeStyle = 'rgba(84,52,12,0.5)'; x.lineWidth = 1.3;
    for (let l = 0; l < lobes; l++) {
      const t0 = (l + 0.5) / lobes; const [px, py] = P(t0), [dx, dy] = Tg(t0);
      x.beginPath(); x.moveTo(px, py); x.lineTo(px - dy * width * 0.95, py + dx * width * 0.95); x.stroke();
      x.beginPath(); x.moveTo(px, py); x.lineTo(px + dy * width * 0.95, py - dx * width * 0.95); x.stroke();
    }
    x.restore();
    x.restore();
  }
  // 좌우 대칭 만틀링 — 방패 뒤에서 바깥으로 흐르며 끝이 소용돌이치는 아칸서스 잎 3쌍
  acanthusFrond(202, 244, 126, 156, 72, 222, 23, 3, 0.94, 1);
  acanthusFrond(190, 330, 104, 296, 52, 372, 24, 3, 0.86, 1);
  acanthusFrond(196, 462, 124, 492, 68, 540, 19, 3, 0.82, -1);
  acanthusFrond(310, 244, 386, 156, 440, 222, 23, 3, 0.94, -1);
  acanthusFrond(322, 330, 408, 296, 460, 372, 24, 3, 0.86, -1);
  acanthusFrond(316, 462, 388, 492, 444, 540, 19, 3, 0.82, 1);

  /* ── 황금 월계수 화환 (위쪽 트임 · 방패 둘레) ── */
  const WR = { cx: 256, cy: 362, r: 146 };
  function laurelBranch(aStart, aEnd, flip) {
    // 줄기
    const pts = [];
    const n = 26;
    for (let i = 0; i <= n; i++) {
      const t = i / n, a = aStart + (aEnd - aStart) * t;
      pts.push([WR.cx + Math.cos(a) * WR.r, WR.cy + Math.sin(a) * WR.r]);
    }
    // 줄기 (뒤 → 밝은 앞)
    x.save(); x.lineCap = 'round';
    for (const [col, lw] of [[C.ink, 7.5], [C.gM, 4.6], [C.gL, 1.7]]) {
      x.strokeStyle = col; x.lineWidth = lw; x.beginPath();
      pts.forEach((q, i) => i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1])); x.stroke();
    }
    x.restore();
    // 잎 (줄기에서 양갈래)
    for (let i = 2; i <= n; i++) {
      const t = i / n, a = aStart + (aEnd - aStart) * t;
      const px = WR.cx + Math.cos(a) * WR.r, py = WR.cy + Math.sin(a) * WR.r;
      const tang = a + (aEnd > aStart ? Math.PI / 2 : -Math.PI / 2);
      const sz = 1 - 0.46 * t;
      for (const side of [1, -1]) {
        const la = tang + side * 0.62 * (flip ? -1 : 1);
        const ll = (side > 0 ? 23 : 20) * sz, lw = 8.4 * sz;
        x.save(); x.translate(px, py); x.rotate(la);
        const p = new Path2D();
        p.moveTo(0, 0); p.quadraticCurveTo(ll * 0.45, -lw, ll, 0); p.quadraticCurveTo(ll * 0.45, lw, 0, 0); p.closePath();
        x.fillStyle = gold(0, -lw, ll, lw, 0.8 + 0.2 * (side > 0 ? 1 : 0)); x.fill(p);
        x.strokeStyle = 'rgba(34,20,8,0.85)'; x.lineWidth = 1.5; x.stroke(p);
        x.strokeStyle = 'rgba(255,246,206,0.7)'; x.lineWidth = 1.0; x.beginPath(); x.moveTo(1, 0); x.lineTo(ll * 0.86, 0); x.stroke();
        x.restore();
      }
      // 베리(구슬) — 4개마다
      if (i % 4 === 2) {
        const bx = WR.cx + Math.cos(a) * (WR.r - 4), by = WR.cy + Math.sin(a) * (WR.r - 4);
        const rg = x.createRadialGradient(bx - 2, by - 2.5, 0.5, bx, by, 6);
        rg.addColorStop(0, '#fff8d8'); rg.addColorStop(0.5, C.gB); rg.addColorStop(1, C.gDp);
        x.fillStyle = rg; x.beginPath(); x.arc(bx, by, 5.2, 0, Math.PI * 2); x.fill();
        x.strokeStyle = C.ink; x.lineWidth = 1.2; x.stroke();
      }
    }
  }
  // 왼쪽 가지: 아래(90°) → 왼쪽 위(213°) · 오른쪽 가지: 아래(90°) → 오른쪽 위(-33°)
  laurelBranch(Math.PI * 0.52, Math.PI * 1.19, 1);
  laurelBranch(Math.PI * 0.48, -Math.PI * 0.19, -1);
  // 화환 아래 매듭 구슬
  {
    const kx2 = 256, ky2 = 512;
    const rg3 = x.createRadialGradient(kx2 - 3, ky2 - 3, 1, kx2, ky2, 11);
    rg3.addColorStop(0, C.gW); rg3.addColorStop(0.5, C.gB); rg3.addColorStop(1, C.gDp);
    x.fillStyle = rg3; x.beginPath(); x.arc(kx2, ky2, 10.5, 0, Math.PI * 2); x.fill();
    x.strokeStyle = C.ink; x.lineWidth = 2.4; x.stroke();
    x.strokeStyle = 'rgba(72,46,12,0.6)'; x.lineWidth = 1.6;
    x.beginPath(); x.arc(kx2, ky2, 4.6, 0, Math.PI * 2); x.stroke();
  }

  /* ── 고딕 방패 (4분할 · 사자·백합 · 보석) ── */
  // 금장 테두리(뒤): 바깥 방패 금속
  {
    const rim = gold(SC.cx - SC.hw, SC.top, SC.cx + SC.hw, SC.top + SC.h);
    x.save(); x.fillStyle = rim; x.fill(SH_OUT); x.strokeStyle = C.ink; x.lineWidth = 4; x.lineJoin = 'round'; x.stroke(SH_OUT); x.restore();
    // 테두리 비드(구슬 못) — 방패 외곽선을 따라
    x.save(); x.strokeStyle = 'rgba(58,36,8,0.85)'; x.lineWidth = 3; x.stroke(SH_IN); x.restore();
    // 상단 중앙 사파이어 + 좌우 루비 (테두리 보석)
    const gem = (gx, gy, r, c0, c1, c2) => {
      x.save();
      x.fillStyle = gold(gx - r, gy - r, gx + r, gy + r, 1); x.beginPath(); x.arc(gx, gy, r * 1.42, 0, Math.PI * 2); x.fill();
      x.strokeStyle = C.ink; x.lineWidth = 1.8; x.stroke();
      const rg = x.createRadialGradient(gx - r * 0.32, gy - r * 0.36, r * 0.08, gx, gy, r);
      rg.addColorStop(0, c0); rg.addColorStop(0.42, c1); rg.addColorStop(1, c2);
      x.fillStyle = rg; x.beginPath(); x.arc(gx, gy, r, 0, Math.PI * 2); x.fill();
      x.strokeStyle = 'rgba(20,10,4,0.8)'; x.lineWidth = 1.4; x.stroke();
      x.fillStyle = 'rgba(255,255,255,0.92)'; x.beginPath(); x.ellipse(gx - r * 0.34, gy - r * 0.38, r * 0.26, r * 0.16, -0.6, 0, Math.PI * 2); x.fill();
      x.restore();
    };
    gem(SC.cx, SC.top + 8, 11, '#cfe6ff', '#2a63d8', '#0b1e5a');
    gem(SC.cx - SC.hw * 0.66, SC.top - 2, 6.4, '#ffd6d0', '#c1202c', '#5a0c14');
    gem(SC.cx + SC.hw * 0.66, SC.top - 2, 6.4, '#ffd6d0', '#c1202c', '#5a0c14');
  }
  // 내부 필드
  x.save(); x.clip(SH_IN);
  {
    const bx = SC.cx - SC.hw, by = SC.top + 15, bw = (SC.hw - 15) * 2, bh = SC.h - 30;
    const mx = SC.cx, my = by + bh * 0.46;
    // 4분할 — 좌상·우하 아주르(백합) / 우상·좌하 궬(사자)
    const azure = (x0, y0, x1, y1) => {
      const gg = x.createLinearGradient(x0, y0, x1, y1);
      gg.addColorStop(0, '#2a4fa4'); gg.addColorStop(0.5, '#16347c'); gg.addColorStop(1, '#0c1f54');
      x.fillStyle = gg; x.fillRect(x0, y0, x1 - x0, y1 - y0);
    };
    const gules = (x0, y0, x1, y1) => {
      const gg = x.createLinearGradient(x0, y0, x1, y1);
      gg.addColorStop(0, '#a82733'); gg.addColorStop(0.5, '#7c1622'); gg.addColorStop(1, '#4c0a13');
      x.fillStyle = gg; x.fillRect(x0, y0, x1 - x0, y1 - y0);
    };
    azure(bx, by, mx, my); gules(mx, by, bx + bw, my);
    gules(bx, my, mx, by + bh); azure(mx, my, bx + bw, by + bh);
    // 미세 다마스크 (필드 위)
    for (let i = 0; i < 180; i++) {
      const px = bx + rnd() * bw, py = by + rnd() * bh;
      x.fillStyle = 'rgba(255,220,160,0.05)'; x.fillRect(px, py, 2, 2);
    }
    // 분할 금장 십자 (수직·수평)
    const bar = (x0, y0, x1, y1) => {
      x.fillStyle = gold(x0 === x1 ? x0 - 7 : x0, y0 === y1 ? y0 - 7 : y0, x0 === x1 ? x0 + 7 : x1, y0 === y1 ? y0 + 7 : y1, 1);
      x.fillRect(x0, y0, x1 - x0, y1 - y0);
      x.strokeStyle = C.ink; x.lineWidth = 1.6; x.strokeRect(x0, y0, x1 - x0, y1 - y0);
    };
    bar(mx - 6.5, by, mx + 6.5, by + bh);
    bar(bx, my - 6.5, bx + bw, my + 6.5);

    // 아주르 분할 — 금빛 백합 (2+1)
    const qf = (qx, qy) => {
      drawFleur(qx, qy - 22, 34, 0, 0.9);
      drawFleur(qx - 22, qy + 10, 30, 0, 0.85);
      drawFleur(qx + 22, qy + 10, 30, 0, 0.85);
    };
    qf(bx + 48, by + 56); qf(mx + 48, my + 54);

    // 람판트 사자 (우상·좌하 궬 분할)
    function drawLion(cx, cy, s, flipX) {
      x.save(); x.translate(cx, cy); x.scale(flipX ? -s : s, s); x.translate(-60, -70);
      const ops = [];
      const limb = (pts, w) => {
        const p = new Path2D(); pts.forEach((q, i) => i ? p.lineTo(q[0], q[1]) : p.moveTo(q[0], q[1]));
        ops.push({ t: 's', p, w });
      };
      const blob = (p) => ops.push({ t: 'f', p });
      const circle = (ccx, ccy, r) => { const p = new Path2D(); p.arc(ccx, ccy, r, 0, Math.PI * 2); return p; };
      // 꼬리 (등 뒤로 말려 올라감)
      limb([[88, 84], [106, 70], [112, 52], [102, 34], [110, 18], [100, 10]], 6.2);
      limb([[104, 16], [96, 22]], 5.0);
      // 몸통 (가슴 → 허벅지)
      blob(new Path2D('M 36 34 C 52 30, 70 46, 84 66 C 94 82, 88 100, 74 98 C 60 96, 44 76, 34 58 C 28 46, 28 36, 36 34 Z'));
      // 허벅지 볼륨
      blob(circle(78, 82, 16));
      // 앞다리 1 (높이 치켜든 앞발)
      limb([[42, 42], [30, 30], [16, 12]], 10.5);
      limb([[16, 12], [9, 8]], 7.6);
      // 앞다리 2 (앞으로 뻗은 앞발)
      limb([[44, 58], [28, 54], [14, 46]], 10.0);
      limb([[14, 46], [8, 43]], 7.2);
      // 뒷다리 1 (디딘 다리)
      limb([[76, 94], [80, 112], [70, 128]], 11.5);
      limb([[70, 128], [58, 132]], 8.4);
      // 뒷다리 2 (내민 다리)
      limb([[66, 92], [52, 108], [42, 124]], 10.5);
      limb([[42, 124], [31, 128]], 7.8);
      // 갈기 (불꽃 모양 빗살)
      const mane = new Path2D();
      const M = [[44, 26], [50, 14], [40, 10], [46, 2], [36, 4], [34, 14], [26, 8], [28, 20], [18, 16], [24, 28], [16, 32], [28, 36], [30, 46], [40, 40], [48, 46], [52, 34]];
      M.forEach((q, i) => i ? mane.lineTo(q[0], q[1]) : mane.moveTo(q[0], q[1])); mane.closePath();
      blob(mane);
      // 머리
      blob(new Path2D('M 30 20 C 38 16, 44 22, 42 30 C 40 38, 30 38, 24 34 L 10 28 L 12 22 L 8 18 L 18 16 L 26 14 Z'));
      // 발톱 (삼각)
      for (const [fx, fy, a] of [[6, 8, 2.5], [10, 6, 2.1], [5, 12, 2.7], [5, 42, 2.8], [6, 46, 2.5], [28, 127, 2.4], [55, 131, 2.4]]) {
        const p = new Path2D(); p.moveTo(fx, fy); p.lineTo(fx - 7, fy - 1.6); p.lineTo(fx - 1, fy + 3.4); p.closePath(); blob(p);
      }
      // 그리기: 외곽선 패스 → 금속 패스
      x.lineJoin = 'round'; x.lineCap = 'round';
      for (const pass of [0, 1]) {
        for (const o of ops) {
          if (o.t === 's') {
            x.strokeStyle = pass ? gold(-40, -40, 120, 140, 1) : C.ink; x.lineWidth = pass ? o.w : o.w + 5.0;
            x.stroke(o.p);
          } else {
            x.fillStyle = pass ? gold(-40, -40, 120, 140, 1) : C.ink; x.fill(o.p);
            x.strokeStyle = pass ? gold(-40, -40, 120, 140, 1) : C.ink; x.lineWidth = pass ? 1.4 : 4.6; x.stroke(o.p);
          }
        }
      }
      // 눈·콧구멍 (어두운 점)
      x.fillStyle = '#2a1808'; x.beginPath(); x.arc(29, 23, 1.8, 0, Math.PI * 2); x.fill();
      // 근육 하이라이트
      x.strokeStyle = 'rgba(255,246,200,0.7)'; x.lineWidth = 1.8;
      x.beginPath(); x.moveTo(42, 40); x.quadraticCurveTo(64, 52, 76, 70); x.stroke();
      x.restore();
    }
    drawLion(302, 296, 0.60, false);
    drawLion(228, 384, 0.47, false);

    // 방패 안쪽 비네트·베벨
    x.save(); x.strokeStyle = 'rgba(0,0,0,0.35)'; x.lineWidth = 14; x.stroke(SH_IN); x.restore();
    const vg = x.createLinearGradient(0, by, 0, by + bh);
    vg.addColorStop(0, 'rgba(255,255,255,0.10)'); vg.addColorStop(0.25, 'rgba(255,255,255,0)'); vg.addColorStop(1, 'rgba(0,0,10,0.30)');
    x.fillStyle = vg; x.fillRect(bx, by, bw, bh);
  }
  x.restore();   // SH_IN 클립 끝

  /* ── 3D 음영 골드 고딕 왕관 + 보석 ── */
  function drawCrown(cx, baseY, w, h) {
    const hw = w / 2;
    // 홍단(벨벳 캡)
    x.save();
    const cap = new Path2D();
    cap.moveTo(cx - hw * 0.78, baseY - 24); cap.quadraticCurveTo(cx - hw * 0.6, baseY - h * 0.82, cx, baseY - h * 0.80);
    cap.quadraticCurveTo(cx + hw * 0.6, baseY - h * 0.82, cx + hw * 0.78, baseY - 24); cap.closePath();
    const cg = x.createLinearGradient(cx - hw, baseY - h, cx + hw, baseY);
    cg.addColorStop(0, '#b02e3a'); cg.addColorStop(0.4, '#7e1622'); cg.addColorStop(0.7, '#5a0d18'); cg.addColorStop(1, '#8e1f2a');
    x.fillStyle = cg; x.fill(cap); x.strokeStyle = C.ink; x.lineWidth = 3; x.stroke(cap);
    // 캡 주름
    x.strokeStyle = 'rgba(40,4,10,0.45)'; x.lineWidth = 2.4;
    for (const t of [-0.45, -0.16, 0.16, 0.45]) { x.beginPath(); x.moveTo(cx + hw * t * 0.6, baseY - h * 0.76); x.quadraticCurveTo(cx + hw * t, baseY - h * 0.45, cx + hw * t * 0.8, baseY - 26); x.stroke(); }
    x.strokeStyle = 'rgba(255,150,150,0.25)'; x.lineWidth = 1.6;
    for (const t of [-0.3, 0.0, 0.3]) { x.beginPath(); x.moveTo(cx + hw * t * 0.6, baseY - h * 0.74); x.quadraticCurveTo(cx + hw * t, baseY - h * 0.45, cx + hw * t * 0.8, baseY - 28); x.stroke(); }
    x.restore();

    // 뒤쪽 아치 (보석 없는 장식 띠)
    x.save();
    for (const s of [-1, 1]) {
      const p = new Path2D();
      p.moveTo(cx + s * hw * 0.92, baseY - 26);
      p.bezierCurveTo(cx + s * hw * 0.86, baseY - h * 0.66, cx + s * hw * 0.36, baseY - h * 0.80, cx, baseY - h * 0.78);
      p.lineWidth = 11;
      x.strokeStyle = C.ink; x.lineWidth = 15; x.lineCap = 'round'; x.stroke(p);
      x.strokeStyle = s < 0 ? gold(cx - hw, baseY - h, cx, baseY, 1) : gold(cx, baseY - h, cx + hw, baseY, 1); x.lineWidth = 10; x.stroke(p);
      x.strokeStyle = 'rgba(255,246,206,0.7)'; x.lineWidth = 2.4; x.stroke(p);
    }
    x.restore();

    // 5개 플뢰롱(백합형 왕관 뾰족장식) — 좌우 대칭
    function fleuron(fx, height, wd, k) {
      const p = new Path2D();
      const ty = baseY - 24;
      p.moveTo(fx - wd, ty);
      p.bezierCurveTo(fx - wd * 0.95, ty - height * 0.42, fx - wd * 0.55, ty - height * 0.60, fx - wd * 0.30, ty - height * 0.34);
      p.bezierCurveTo(fx - wd * 0.30, ty - height * 0.62, fx - wd * 0.16, ty - height * 0.84, fx, ty - height);
      p.bezierCurveTo(fx + wd * 0.16, ty - height * 0.84, fx + wd * 0.30, ty - height * 0.62, fx + wd * 0.30, ty - height * 0.34);
      p.bezierCurveTo(fx + wd * 0.55, ty - height * 0.60, fx + wd * 0.95, ty - height * 0.42, fx + wd, ty);
      p.closePath();
      x.save();
      const gg = x.createLinearGradient(fx - wd, ty - height, fx + wd, ty);
      gg.addColorStop(0, k ? C.gW : C.gL); gg.addColorStop(0.35, k ? C.gL : C.gB); gg.addColorStop(0.68, C.gM); gg.addColorStop(1, C.gDp);
      x.fillStyle = gg; x.fill(p); x.strokeStyle = C.ink; x.lineWidth = 3.0; x.lineJoin = 'round'; x.stroke(p);
      // 중심 능선·하이라이트
      x.strokeStyle = 'rgba(255,250,224,0.85)'; x.lineWidth = 1.8;
      x.beginPath(); x.moveTo(fx, ty - height * 0.90); x.lineTo(fx, ty - height * 0.14); x.stroke();
      x.strokeStyle = 'rgba(80,50,12,0.5)'; x.lineWidth = 1.5;
      x.beginPath(); x.moveTo(fx - wd * 0.18, ty - height * 0.36); x.quadraticCurveTo(fx - wd * 0.52, ty - height * 0.42, fx - wd * 0.66, ty - height * 0.24); x.stroke();
      x.beginPath(); x.moveTo(fx + wd * 0.18, ty - height * 0.36); x.quadraticCurveTo(fx + wd * 0.52, ty - height * 0.42, fx + wd * 0.66, ty - height * 0.24); x.stroke();
      // 끝 구슬
      const pg = x.createRadialGradient(fx - 2.2, ty - height - 4.5, 0.6, fx, ty - height - 2, 6);
      pg.addColorStop(0, '#fffbe8'); pg.addColorStop(0.45, C.gL); pg.addColorStop(1, C.gDp);
      x.fillStyle = pg; x.beginPath(); x.arc(fx, ty - height - 2, 5.2, 0, Math.PI * 2); x.fill();
      x.strokeStyle = C.ink; x.lineWidth = 1.6; x.stroke();
      x.restore();
    }
    fleuron(cx - hw * 0.80, h * 0.42, 13, 0.8);
    fleuron(cx + hw * 0.80, h * 0.42, 13, 0.8);
    fleuron(cx - hw * 0.41, h * 0.66, 16, 0.9);
    fleuron(cx + hw * 0.41, h * 0.66, 16, 0.9);
    fleuron(cx, h * 0.94, 19, 1);

    // 서클릿(머리띠) — 아래쪽 금띠
    x.save();
    const band = new Path2D();
    const bTop = baseY - 27, bBot = baseY;
    band.moveTo(cx - hw, bTop); band.quadraticCurveTo(cx, bTop + 9, cx + hw, bTop);
    band.lineTo(cx + hw * 0.985, bBot - 4); band.quadraticCurveTo(cx, bBot + 7, cx - hw * 0.985, bBot - 4); band.closePath();
    x.fillStyle = goldV(bTop - 6, bBot + 6, 1); x.fill(band); x.strokeStyle = C.ink; x.lineWidth = 3.2; x.stroke(band);
    // 상·하단 구슬 테
    for (let i = 0; i <= 16; i++) {
      const t = i / 16, px = cx - hw + t * 2 * hw, py = bTop + 7.5 - Math.sin(t * Math.PI) * 0 + 4 * Math.sin(t * Math.PI) * 0.5;
      const pyy = bTop + (1 - Math.pow(2 * t - 1, 2)) * 2.2 + 6.5;
      x.fillStyle = C.gL; x.beginPath(); x.arc(px, pyy, 2.7, 0, Math.PI * 2); x.fill();
      x.strokeStyle = 'rgba(40,24,8,0.7)'; x.lineWidth = 1; x.stroke();
    }
    // 보석 플레이트 (사파이어·루비·에메랄드)
    const gems = [[-0.58, 0.0, '#cfe6ff', '#2a63d8', '#0b1e5a'], [-0.20, 0.0, '#ffd0d0', '#c1202c', '#5a0c14'], [0.20, 0.0, '#ffd0d0', '#c1202c', '#5a0c14'], [0.58, 0.0, '#cfe6ff', '#2a63d8', '#0b1e5a']];
    for (const [t, _, c0, c1, c2] of gems) {
      const gx = cx + t * hw, gy = bTop + 19;
      x.fillStyle = gold(gx - 12, gy - 12, gx + 12, gy + 12); x.beginPath(); x.arc(gx, gy, 12.5, 0, Math.PI * 2); x.fill();
      x.strokeStyle = C.ink; x.lineWidth = 2; x.stroke();
      const rg = x.createRadialGradient(gx - 3.4, gy - 3.6, 0.8, gx, gy, 8.6);
      rg.addColorStop(0, c0); rg.addColorStop(0.45, c1); rg.addColorStop(1, c2);
      x.fillStyle = rg; x.beginPath(); x.arc(gx, gy, 8.4, 0, Math.PI * 2); x.fill();
      x.strokeStyle = 'rgba(20,10,4,0.8)'; x.lineWidth = 1.4; x.stroke();
      x.fillStyle = 'rgba(255,255,255,0.95)'; x.beginPath(); x.ellipse(gx - 2.8, gy - 3.0, 2.4, 1.5, -0.6, 0, Math.PI * 2); x.fill();
    }
    // 중앙 대형 사파이어(하트)
    x.restore();

    // 꼭대기 피니얼 — 황금 등불(영원한 불꽃) 장식
    const fx0 = 0, fyy = baseY - h * 0.94 - 10;
    x.save();
    const cup = new Path2D(); cup.moveTo(cx - 13, fyy + 2); cup.quadraticCurveTo(cx, fyy + 16, cx + 13, fyy + 2); cup.closePath();
    x.fillStyle = gold(cx - 14, fyy, cx + 14, fyy + 14); x.fill(cup); x.strokeStyle = C.ink; x.lineWidth = 2.4; x.stroke(cup);
    const glow = x.createRadialGradient(cx, fyy - 17, 1, cx, fyy - 17, 34);
    glow.addColorStop(0, 'rgba(255,244,190,0.95)'); glow.addColorStop(0.35, 'rgba(255,200,90,0.55)'); glow.addColorStop(1, 'rgba(255,170,60,0)');
    x.fillStyle = glow; x.beginPath(); x.arc(cx, fyy - 17, 34, 0, Math.PI * 2); x.fill();
    const fl = new Path2D();
    fl.moveTo(cx, fyy - 38); fl.bezierCurveTo(cx + 12, fyy - 24, cx + 11, fyy - 6, cx, fyy - 1);
    fl.bezierCurveTo(cx - 11, fyy - 6, cx - 12, fyy - 24, cx, fyy - 38); fl.closePath();
    const fg = x.createLinearGradient(cx, fyy - 38, cx, fyy);
    fg.addColorStop(0, '#fffbe0'); fg.addColorStop(0.45, '#ffd75e'); fg.addColorStop(1, '#ff8a2a');
    x.fillStyle = fg; x.fill(fl); x.strokeStyle = '#7a3a08'; x.lineWidth = 1.8; x.stroke(fl);
    const fl2 = new Path2D();
    fl2.moveTo(cx, fyy - 26); fl2.bezierCurveTo(cx + 6, fyy - 17, cx + 5, fyy - 6, cx, fyy - 4); fl2.bezierCurveTo(cx - 5, fyy - 6, cx - 6, fyy - 17, cx, fyy - 26); fl2.closePath();
    x.fillStyle = '#fffdf0'; x.fill(fl2);
    x.restore();
  }
  drawCrown(256, 226, 186, 112);

  /* ── 모토 리본 (LUX IN TENEBRIS) ── */
  function ribbon(cx, cy, w, h, text) {
    const hw = w / 2;
    x.save();
    // 뒤쪽 꼬리 (양끝 접힘)
    for (const s of [-1, 1]) {
      const tx = cx + s * (hw - 6);
      const p = new Path2D();
      p.moveTo(tx, cy - h * 0.26); p.lineTo(tx + s * 42, cy - h * 0.34); p.lineTo(tx + s * 32, cy); p.lineTo(tx + s * 44, cy + h * 0.34);
      p.lineTo(tx, cy + h * 0.30); p.closePath();
      x.fillStyle = gold(tx, cy - h * 0.3, tx + s * 44, cy + h * 0.3, 0.72); x.fill(p); x.strokeStyle = C.ink; x.lineWidth = 2.6; x.lineJoin = 'round'; x.stroke(p);
      // 접힘 그늘
      const sg = x.createLinearGradient(tx, cy, tx + s * 26, cy);
      sg.addColorStop(0, 'rgba(50,30,8,0.55)'); sg.addColorStop(1, 'rgba(50,30,8,0)');
      x.fillStyle = sg; x.fill(p);
    }
    // 앞면 띠 (가운데 살짝 휘어짐)
    const f = new Path2D();
    f.moveTo(cx - hw, cy - h * 0.34); f.quadraticCurveTo(cx, cy - h * 0.34 + 12, cx + hw, cy - h * 0.34);
    f.lineTo(cx + hw, cy + h * 0.34); f.quadraticCurveTo(cx, cy + h * 0.34 + 12, cx - hw, cy + h * 0.34); f.closePath();
    const gg = x.createLinearGradient(0, cy - h * 0.4, 0, cy + h * 0.5);
    gg.addColorStop(0, C.gW); gg.addColorStop(0.18, C.gL); gg.addColorStop(0.5, C.gB); gg.addColorStop(0.82, C.gM); gg.addColorStop(1, C.gDp);
    x.fillStyle = gg; x.fill(f); x.strokeStyle = C.ink; x.lineWidth = 3.0; x.lineJoin = 'round'; x.stroke(f);
    // 띠 테두리 필릿
    x.save(); x.clip(f);
    x.strokeStyle = 'rgba(80,50,14,0.75)'; x.lineWidth = 3; x.beginPath(); x.moveTo(cx - hw, cy - h * 0.34 + 6); x.quadraticCurveTo(cx, cy - h * 0.34 + 18, cx + hw, cy - h * 0.34 + 6); x.stroke();
    x.beginPath(); x.moveTo(cx - hw, cy + h * 0.34 - 6); x.quadraticCurveTo(cx, cy + h * 0.34 + 6, cx + hw, cy + h * 0.34 - 6); x.stroke();
    x.restore();
    // 모토 (음각 세리프)
    x.font = '700 21px Georgia, "Times New Roman", "DejaVu Serif", serif';
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillStyle = 'rgba(255,246,210,0.55)'; x.fillText(text, cx, cy + 1.4);
    x.fillStyle = '#3a2308'; x.fillText(text, cx, cy - 0.6);
    x.restore();
  }
  ribbon(256, 552, 268, 46, 'LUX IN TENEBRIS');

  x.restore();   // FIELD 클립 끝

  /* ═══ 4. 금술 프린지(술장식) — 꼬리·제비꼬리 가장자리 ═══ */
  const fringeEdge = (A, Bp, outSign, lenBase) => {
    const dx = Bp[0] - A[0], dy = Bp[1] - A[1], L = Math.hypot(dx, dy);
    const ux = dx / L, uy = dy / L;               // 변 방향
    const nx = uy * outSign, ny = -ux * outSign;  // 바깥 법선
    const n = Math.max(4, Math.round(L / 4.6));
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, px = A[0] + dx * t, py = A[1] + dy * t;
      const jl = lenBase * (0.72 + 0.5 * rnd());
      const jx = nx * jl * 0.86 + ux * (rnd() - 0.5) * 2.0, jy = ny * jl * 0.86 + 3.2;
      // 그림자 실
      x.strokeStyle = 'rgba(46,28,8,0.95)'; x.lineWidth = 3.4; x.lineCap = 'round';
      x.beginPath(); x.moveTo(px, py); x.lineTo(px + jx, py + jy); x.stroke();
      // 금실
      x.strokeStyle = gold(px, py, px + jx, py + jy, 1); x.lineWidth = 1.9;
      x.beginPath(); x.moveTo(px, py); x.lineTo(px + jx, py + jy); x.stroke();
      // 뿌리 구슬
      const rg = x.createRadialGradient(px - 1, py - 1, 0.4, px, py, 3.2);
      rg.addColorStop(0, C.gW); rg.addColorStop(0.6, C.gB); rg.addColorStop(1, C.gDp);
      x.fillStyle = rg; x.beginPath(); x.arc(px, py, 2.7, 0, Math.PI * 2); x.fill();
    }
  };
  // 시계방향: (512,688)→(446,768)→(256,632)→(66,768)→(0,688) — 각 변의 바깥쪽은 outSign +1
  fringeEdge([512, 688], [446, 768], 1, 12);
  fringeEdge([446, 768], [256, 632], 1, 13);
  fringeEdge([256, 632], [66, 768], 1, 13);
  fringeEdge([66, 768], [0, 688], 1, 12);
  // 꼬리 끝 술(태슬) 2기 + 노치 정점 펜던트
  const tassel = (tx, ty, len, big) => {
    x.save();
    x.strokeStyle = 'rgba(46,28,8,0.95)'; x.lineWidth = big ? 9 : 7; x.lineCap = 'round';
    x.beginPath(); x.moveTo(tx, ty); x.lineTo(tx, ty + len * 0.36); x.stroke();
    x.strokeStyle = gold(tx - 8, ty, tx + 8, ty + len * 0.4, 1); x.lineWidth = big ? 6 : 4.6;
    x.beginPath(); x.moveTo(tx, ty); x.lineTo(tx, ty + len * 0.36); x.stroke();
    // 술 머리(구슬)
    const kr = big ? 7.6 : 6;
    const rg = x.createRadialGradient(tx - 2.4, ty + len * 0.40 - 2.6, 0.8, tx, ty + len * 0.40, kr + 1);
    rg.addColorStop(0, C.gW); rg.addColorStop(0.5, C.gB); rg.addColorStop(1, C.gDp);
    x.fillStyle = rg; x.beginPath(); x.arc(tx, ty + len * 0.40, kr, 0, Math.PI * 2); x.fill();
    x.strokeStyle = C.ink; x.lineWidth = 1.8; x.stroke();
    // 술 다발
    for (let i = -4; i <= 4; i++) {
      const sp = i * (big ? 2.1 : 1.7), ln = len * (0.52 + 0.16 * rnd());
      x.strokeStyle = 'rgba(40,24,8,0.9)'; x.lineWidth = 3.6; x.lineCap = 'round';
      x.beginPath(); x.moveTo(tx + sp * 0.5, ty + len * 0.42); x.quadraticCurveTo(tx + sp, ty + len * 0.62, tx + sp * 1.15, ty + len * 0.42 + ln); x.stroke();
      x.strokeStyle = i % 2 ? C.gB : C.gL; x.lineWidth = 2.1;
      x.beginPath(); x.moveTo(tx + sp * 0.5, ty + len * 0.42); x.quadraticCurveTo(tx + sp, ty + len * 0.62, tx + sp * 1.15, ty + len * 0.42 + ln); x.stroke();
    }
    // 매듭 띠
    x.fillStyle = gold(tx - 8, ty + len * 0.30, tx + 8, ty + len * 0.42, 1);
    x.fillRect(tx - (big ? 7 : 5.5), ty + len * 0.32, big ? 14 : 11, 5);
    x.strokeStyle = C.ink; x.lineWidth = 1.4; x.strokeRect(tx - (big ? 7 : 5.5), ty + len * 0.32, big ? 14 : 11, 5);
    x.restore();
  };
  tassel(486, 712, 30, true);
  tassel(26, 712, 30, true);
  // 꼬리 끝 금빛 구슬 마감
  for (const [tx2, ty2] of [[446, 762], [66, 762]]) {
    const rg2 = x.createRadialGradient(tx2 - 2, ty2 - 2, 0.6, tx2, ty2, 6.4);
    rg2.addColorStop(0, C.gW); rg2.addColorStop(0.55, C.gB); rg2.addColorStop(1, C.gDp);
    x.fillStyle = rg2; x.beginPath(); x.arc(tx2, ty2, 6.0, 0, Math.PI * 2); x.fill();
    x.strokeStyle = C.ink; x.lineWidth = 1.8; x.stroke();
  }
  // 노치 정점 — 작은 금빛 매듭 + 술
  tassel(256, 630, 26, false);

  /* ═══ 5. 미세 골드 스파클(글린트) — 왕관 보석 주변 ═══ */
  const spark = (sx, sy, r) => {
    x.save(); x.translate(sx, sy);
    const gr = x.createRadialGradient(0, 0, 0, 0, 0, r * 2.2);
    gr.addColorStop(0, 'rgba(255,250,220,0.95)'); gr.addColorStop(0.4, 'rgba(255,230,150,0.45)'); gr.addColorStop(1, 'rgba(255,220,120,0)');
    x.fillStyle = gr; x.beginPath(); x.arc(0, 0, r * 2.2, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#fffbe8';
    x.beginPath(); x.moveTo(0, -r); x.quadraticCurveTo(r * 0.14, -r * 0.14, r, 0); x.quadraticCurveTo(r * 0.14, r * 0.14, 0, r); x.quadraticCurveTo(-r * 0.14, r * 0.14, -r, 0); x.quadraticCurveTo(-r * 0.14, -r * 0.14, 0, -r); x.fill();
    x.restore();
  };
  spark(256, 126, 12);
  spark(336, 172, 7);
  spark(180, 190, 6);
  spark(256, 244, 7.5);
}

function makeBannerTexture() {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 768;
  paintRoyalBanner(cv);
  const t = new THREE.CanvasTexture(cv);
  t.name = 'arden_banner_map';
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true;
  t.userData = {
    w: 512, h: 768, alphaCutout: true, tail: 'swallowtail', fringe: 'gold-bullion tassels', border: 'double antique gold brocade',
    crown: 'gothic gold 3D + gems', crownGems: 4, finial: 'eternal lantern flame', shield: 'quartered gothic escutcheon',
    charges: ['rampant lion', 'fleur-de-lis x3'], wreath: 'gold laurel', mantling: 'acanthus fronds', ribbon: 'LUX IN TENEBRIS', folds: 'velvet damask'
  };
  t.needsUpdate = true;
  return t;
}
function makeSmokeTexture() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 64;
  const x = cv.getContext('2d'); const g = x.createRadialGradient(32, 32, 2, 32, 32, 32);
  g.addColorStop(0, 'rgba(240,236,228,0.85)'); g.addColorStop(0.45, 'rgba(226,220,208,0.42)'); g.addColorStop(1, 'rgba(210,205,196,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true;
  return t;
}
function makeGlowTexture() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 64;
  const x = cv.getContext('2d'); const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,236,190,1)'); g.addColorStop(0.35, 'rgba(255,196,110,0.55)'); g.addColorStop(1, 'rgba(255,160,70,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true;
  return t;
}
/* ⑬ 창문 아틀라스 (1024×256 · 4변형) — 십자 멀리온 + 격자 납유리 + 내부 온기 그라데이션
   변형 0: 밝은 호박빛 / 1: 커튼+어두운 유리 일부 / 2: 가장 밝은 촛불 / 3: 불 꺼진 푸른 유리(winDim) */
function makeWindowAtlas() {
  const W = 1024, H = 256;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const x = cv.getContext('2d');
  const vars = [
    { seed: 11, bright: 1.00, drapes: false, dark: 0.06, dim: false },
    { seed: 29, bright: 0.86, drapes: true, dark: 0.16, dim: false },
    { seed: 47, bright: 1.10, drapes: false, dark: 0.03, dim: false },
    { seed: 71, bright: 0.0, drapes: false, dark: 0.0, dim: true }
  ];
  const cols = 3, rows = 4;
  vars.forEach((v, vi) => {
    const ox = vi * 256;
    x.save(); x.beginPath(); x.rect(ox, 0, 256, 256); x.clip(); x.translate(ox, 0);
    if (v.dim) {
      const g = x.createLinearGradient(0, 0, 0, 256);
      g.addColorStop(0, '#a7bbcc'); g.addColorStop(0.42, '#65788f'); g.addColorStop(1, '#2c3846');
      x.fillStyle = g; x.fillRect(0, 0, 256, 256);
    } else {
      const b = v.bright;
      const g = x.createRadialGradient(128, 182, 8, 128, 148, 214);
      g.addColorStop(0, `rgb(${Math.round(Math.min(255, 255 * b))},${Math.round(Math.min(255, 228 * (0.9 + 0.1 * b)))},${Math.round(Math.min(255, 168 * b))})`);
      g.addColorStop(0.34, `rgb(${Math.round(Math.min(255, 246 * b))},${Math.round(Math.min(255, 184 * b))},${Math.round(Math.min(255, 98 * b))})`);
      g.addColorStop(0.70, `rgb(${Math.round(206 * b)},${Math.round(124 * b)},${Math.round(52 * b)})`);
      g.addColorStop(1, `rgb(${Math.round(104 * b)},${Math.round(56 * b)},${Math.round(26 * b)})`);
      x.fillStyle = g; x.fillRect(0, 0, 256, 256);
      // 위쪽 벽 그림자로 내부가 아래(촛불)에서 밝게 올라오는 온기 그라데이션
      const top = x.createLinearGradient(0, 0, 0, 150);
      top.addColorStop(0, 'rgba(34,16,6,0.58)'); top.addColorStop(1, 'rgba(34,16,6,0.0)');
      x.fillStyle = top; x.fillRect(0, 0, 256, 150);
    }
    // 격자 유리판 — 판마다 밝기 차이 + 어두운 판 + 유리 비침
    const pw = 256 / cols, ph = 256 / rows;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const r1 = rnd(v.seed + r * 13 + c * 7), r2 = rnd(v.seed * 3 + r * 5 + c * 11);
      const px = c * pw + 4, py = r * ph + 4, ww = pw - 8, wh = ph - 8;
      if (v.dim) {
        x.fillStyle = `rgba(${r1 > 0.5 ? '190,210,228' : '40,52,66'},${0.07 + 0.16 * r2})`;
        x.fillRect(px, py, ww, wh);
      } else {
        if (r1 < v.dark) { x.fillStyle = 'rgba(26,14,8,0.46)'; x.fillRect(px, py, ww, wh); }
        else if (r1 > 0.80) { x.fillStyle = 'rgba(255,240,200,0.20)'; x.fillRect(px, py, ww, wh); }
        // 유리 비침 대각선
        x.beginPath(); x.moveTo(px, py + wh * 0.9); x.lineTo(px + ww * 0.55, py); x.lineTo(px + ww * 0.8, py); x.lineTo(px + ww * 0.22, py + wh); x.lineTo(px, py + wh); x.closePath();
        x.fillStyle = v.dim ? 'rgba(220,235,250,0.10)' : 'rgba(255,248,228,0.09)'; x.fill();
      }
    }
    if (v.drapes) {
      x.fillStyle = 'rgba(98,34,24,0.55)';
      x.beginPath(); x.moveTo(6, 6); x.lineTo(92, 6); x.quadraticCurveTo(52, 120, 22, 250); x.lineTo(6, 250); x.closePath(); x.fill();
      x.beginPath(); x.moveTo(250, 6); x.lineTo(166, 6); x.quadraticCurveTo(206, 120, 236, 250); x.lineTo(250, 250); x.closePath(); x.fill();
      x.strokeStyle = 'rgba(40,12,8,0.45)'; x.lineWidth = 3;
      for (const fx of [30, 52, 76, 226, 204, 180]) { x.beginPath(); x.moveTo(fx, 8); x.quadraticCurveTo(fx + (fx < 128 ? -12 : 12), 120, fx + (fx < 128 ? -16 : 16), 248); x.stroke(); }
    }
    // 납봉(리드 케임) 격자
    x.strokeStyle = v.dim ? 'rgba(16,22,30,0.9)' : 'rgba(22,13,8,0.92)'; x.lineWidth = 5;
    for (let c = 1; c < cols; c++) { x.beginPath(); x.moveTo(c * pw, 0); x.lineTo(c * pw, 256); x.stroke(); }
    for (let r = 1; r < rows; r++) { x.beginPath(); x.moveTo(0, r * ph); x.lineTo(256, r * ph); x.stroke(); }
    // 십자 멀리온 (세로 18px + 가로 14px)
    x.fillStyle = '#170f09'; x.fillRect(119, 0, 18, 256); x.fillRect(0, 119, 256, 14);
    x.fillStyle = 'rgba(255,222,170,0.20)'; x.fillRect(119, 0, 3, 256); x.fillRect(0, 119, 256, 2);
    x.fillStyle = '#2c1c11'; x.beginPath(); x.arc(128, 126, 11, 0, Math.PI * 2); x.fill();
    // 바깥 창틀
    x.strokeStyle = '#120b06'; x.lineWidth = 12; x.strokeRect(3, 3, 250, 250);
    x.restore();
  });
  const t = new THREE.CanvasTexture(cv);
  t.name = 'arden_window_atlas'; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}
/* ⑭ 대성당 장미 창 (128×128) — 고딕 트레이서리 + 스테인드글라스 */
function makeRoseTexture() {
  const S = 128; const cv = document.createElement('canvas'); cv.width = cv.height = S; const x = cv.getContext('2d');
  const g = x.createRadialGradient(64, 64, 4, 64, 64, 64);
  g.addColorStop(0, '#ffe7b0'); g.addColorStop(0.4, '#f2ac52'); g.addColorStop(0.78, '#b05a2a'); g.addColorStop(1, '#4a2412');
  x.fillStyle = g; x.fillRect(0, 0, S, S);
  const cols = ['#c2463a', '#3e63ad', '#e8b24a', '#7a3a8f', '#3f8a6a'];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2, px = 64 + Math.cos(a) * 40, py = 64 + Math.sin(a) * 40;
    x.beginPath(); x.arc(px, py, 11, 0, Math.PI * 2); x.fillStyle = cols[i % cols.length]; x.globalAlpha = 0.85; x.fill(); x.globalAlpha = 1;
  }
  x.strokeStyle = '#1b110a'; x.lineWidth = 5;
  x.beginPath(); x.arc(64, 64, 60, 0, Math.PI * 2); x.stroke();
  x.lineWidth = 4; x.beginPath(); x.arc(64, 64, 30, 0, Math.PI * 2); x.stroke();
  x.beginPath(); x.arc(64, 64, 8, 0, Math.PI * 2); x.stroke();
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; x.beginPath(); x.moveTo(64 + Math.cos(a) * 8, 64 + Math.sin(a) * 8); x.lineTo(64 + Math.cos(a) * 60, 64 + Math.sin(a) * 60); x.stroke(); }
  for (let i = 0; i < 12; i++) { const a = ((i + 0.5) / 12) * Math.PI * 2; x.beginPath(); x.arc(64 + Math.cos(a) * 40, 64 + Math.sin(a) * 40, 12, 0, Math.PI * 2); x.lineWidth = 3; x.stroke(); }
  const t = new THREE.CanvasTexture(cv); t.name = 'arden_rose_window'; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
/* ⑮ 천막 스트라이프 (64×64 타일) */
function makeStripeTexture(c1, c2, name) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 64; const x = cv.getContext('2d');
  x.fillStyle = c2; x.fillRect(0, 0, 64, 64);
  x.fillStyle = c1; x.save(); x.translate(32, 32); x.rotate(-Math.PI / 4); x.translate(-46, -46);
  for (let i = 0; i < 6; i++) x.fillRect(i * 18, 0, 9, 92);
  x.restore();
  // 천 결 노이즈
  for (let i = 0; i < 160; i++) { x.fillStyle = `rgba(${i % 2 ? '255,255,255' : '0,0,0'},0.045)`; x.fillRect((i * 37) % 64, (i * 53) % 64, 2, 6); }
  const t = new THREE.CanvasTexture(cv); t.name = name; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / 0.9, 1 / 0.9);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
/* ⑯ 물방울 스프라이트 (48×48) — 분수 파티클 */
function makeDropletTexture() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 48; const x = cv.getContext('2d');
  const g = x.createRadialGradient(24, 24, 1, 24, 24, 22);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.4, 'rgba(235,247,252,0.62)'); g.addColorStop(1, 'rgba(200,230,242,0)');
  x.fillStyle = g; x.fillRect(0, 0, 48, 48);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true;
  return t;
}

/* ═════════════════════════════════════════════════════════════════════════════
   3. 지오메트리 헬퍼 (미터 UV · 병합 배처)
   ═════════════════════════════════════════════════════════════════════════════ */
function scaleBoxUV(g, w, h, d) {
  const uv = g.attributes.uv, dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let i = 0; i < uv.count; i++) { const f = Math.floor(i / 4); uv.setXY(i, uv.getX(i) * dims[f][0], uv.getY(i) * dims[f][1]); }
  return g;
}
function boxG(w, h, d) { return scaleBoxUV(new THREE.BoxGeometry(w, h, d), w, h, d); }
function scaleCylUV(g, r, h) {
  const uv = g.attributes.uv, circ = Math.PI * 2 * r;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * circ, uv.getY(i) * h);
  return g;
}
function cylG(rt, rb, h, seg = 12) { return scaleCylUV(new THREE.CylinderGeometry(rt, rb, h, seg, 1), Math.max(rt, rb), h); }
function openCylG(rt, rb, h, seg = 14) { return scaleCylUV(new THREE.CylinderGeometry(rt, rb, h, seg, 1, true), Math.max(rt, rb), h); }
function coneG(r, h, seg = 12) { return scaleCylUV(new THREE.ConeGeometry(r, h, seg), r, Math.hypot(r, h)); }
/** 3.5단계: 팔각 화강암 단 — index 해제 후 면별 노말 재계산(면이 반듯하게 꺾인 석재 단차) */
function octG(rt, rb, h, sides = 8) {
  const g = new THREE.CylinderGeometry(rt, rb, h, sides, 1);
  scaleCylUV(g, Math.max(rt, rb), h);
  const ng = g.toNonIndexed(); g.dispose(); ng.computeVertexNormals();
  return ng;
}
function circleG(r, seg = 48) {
  const g = new THREE.CircleGeometry(r, seg); g.rotateX(-Math.PI / 2);
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2 * r, uv.getY(i) * 2 * r);
  return g;
}
function discWaterG(r, seg = 32) { return circleG(r, seg); }
/** 수직 원반 (XY 평면 · +Z 향함 · UV 0..1) — 장미 창 등 */
function discFaceG(r, seg = 24) { return new THREE.CircleGeometry(r, seg); }

/** 환형 성벽 링(속 찬 기둥 없음 — 외벽면·내벽면·상단면·양 끝 캡) — uv 미터 */
function ringWallG(rIn, rOut, y0, y1, th0, th1, seg = 96) {
  const P = [], N = [], U = [];
  const push = (x, y, z, nx, ny, nz, u, v) => { P.push(x, y, z); N.push(nx, ny, nz); U.push(u, v); };
  const rM = (rIn + rOut) / 2;
  for (let i = 0; i < seg; i++) {
    const a0 = th0 + (th1 - th0) * i / seg, a1 = th0 + (th1 - th0) * (i + 1) / seg;
    const s0 = Math.sin(a0), c0 = Math.cos(a0), s1 = Math.sin(a1), c1 = Math.cos(a1);
    const u0 = a0 * rM, u1 = a1 * rM;
    // 외벽면
    push(rOut * s0, y0, rOut * c0, s0, 0, c0, u0, y0); push(rOut * s1, y0, rOut * c1, s1, 0, c1, u1, y0); push(rOut * s1, y1, rOut * c1, s1, 0, c1, u1, y1);
    push(rOut * s0, y0, rOut * c0, s0, 0, c0, u0, y0); push(rOut * s1, y1, rOut * c1, s1, 0, c1, u1, y1); push(rOut * s0, y1, rOut * c0, s0, 0, c0, u0, y1);
    // 내벽면
    push(rIn * s0, y0, rIn * c0, -s0, 0, -c0, u0, y0); push(rIn * s1, y1, rIn * c1, -s1, 0, -c1, u1, y1); push(rIn * s1, y0, rIn * c1, -s1, 0, -c1, u1, y0);
    push(rIn * s0, y0, rIn * c0, -s0, 0, -c0, u0, y0); push(rIn * s0, y1, rIn * c0, -s0, 0, -c0, u0, y1); push(rIn * s1, y1, rIn * c1, -s1, 0, -c1, u1, y1);
    // 상단 통로면
    const x00 = rIn * s0, z00 = rIn * c0, x01 = rOut * s0, z01 = rOut * c0, x10 = rIn * s1, z10 = rIn * c1, x11 = rOut * s1, z11 = rOut * c1;
    push(x00, y1, z00, 0, 1, 0, x00, z00); push(x01, y1, z01, 0, 1, 0, x01, z01); push(x11, y1, z11, 0, 1, 0, x11, z11);
    push(x00, y1, z00, 0, 1, 0, x00, z00); push(x11, y1, z11, 0, 1, 0, x11, z11); push(x10, y1, z10, 0, 1, 0, x10, z10);
  }
  // 양 끝 수직 캡
  const cap = (th, sign) => {
    const s = Math.sin(th), c = Math.cos(th), nx = sign * c, nz = sign * -s;
    const x0i = rIn * s, z0i = rIn * c, x0o = rOut * s, z0o = rOut * c;
    push(x0i, y0, z0i, nx, 0, nz, 0, y0); push(x0o, y0, z0o, nx, 0, nz, rOut - rIn, y0); push(x0o, y1, z0o, nx, 0, nz, rOut - rIn, y1);
    push(x0i, y0, z0i, nx, 0, nz, 0, y0); push(x0o, y1, z0o, nx, 0, nz, rOut - rIn, y1); push(x0i, y1, z0i, nx, 0, nz, 0, y1);
  };
  cap(th0, 1); cap(th1, -1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  return g;
}

/** 성벽 기단 경사면(Glacis/Battered base) — 바깥면만 */
function slopeBandG(rBot, rTop, yBot, yTop, th0, th1, seg = 96, warp = null) {
  const P = [], N = [], U = [];
  const L = Math.hypot(rBot - rTop, yTop - yBot);
  const nR = (yTop - yBot) / L, nY = (rBot - rTop) / L;
  const push = (x, y, z, nx, ny, nz, u, v) => { P.push(x, y, z); N.push(nx, ny, nz); U.push(u, v); };
  const rM = (rBot + rTop) / 2;
  const wB = (a) => warp ? warp(a, 0) : 1, wT = (a) => warp ? warp(a, 1) : 1;
  for (let i = 0; i < seg; i++) {
    const a0 = th0 + (th1 - th0) * i / seg, a1 = th0 + (th1 - th0) * (i + 1) / seg;
    const s0 = Math.sin(a0), c0 = Math.cos(a0), s1 = Math.sin(a1), c1 = Math.cos(a1);
    const u0 = a0 * rM, u1 = a1 * rM;
    const rb0 = rBot * wB(a0), rb1 = rBot * wB(a1), rt0 = rTop * wT(a0), rt1 = rTop * wT(a1);
    push(rb0 * s0, yBot, rb0 * c0, nR * s0, nY, nR * c0, u0, 0); push(rb1 * s1, yBot, rb1 * c1, nR * s1, nY, nR * c1, u1, 0); push(rt1 * s1, yTop, rt1 * c1, nR * s1, nY, nR * c1, u1, L);
    push(rb0 * s0, yBot, rb0 * c0, nR * s0, nY, nR * c0, u0, 0); push(rt1 * s1, yTop, rt1 * c1, nR * s1, nY, nR * c1, u1, L); push(rt0 * s0, yTop, rt0 * c0, nR * s0, nY, nR * c0, u0, L);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  return g;
}

/** 아치 문루 패널 — 바깥 사각형에서 반원 아치 개구부를 뚫은 압출 (로컬: X 폭, Y 0..H, Z 두께) */
function archPanelG(W, H, openW, springY, depth) {
  const shape = new THREE.Shape();
  shape.moveTo(-W / 2, -1.0); shape.lineTo(W / 2, -1.0); shape.lineTo(W / 2, H); shape.lineTo(-W / 2, H); shape.closePath();
  const hole = new THREE.Path();
  hole.moveTo(-openW / 2, -0.6); hole.lineTo(-openW / 2, springY); hole.absarc(0, springY, openW / 2, Math.PI, 0, true); hole.lineTo(openW / 2, -0.6); hole.closePath();
  shape.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 10 });
  g.translate(0, 0, -depth / 2);
  return g;
}
/** 3.4.1: 첨두(고딕) 아치 패널 — 바깥 사각형에서 등변 첨두 아치 개구부를 뚫은 압출 (로컬: X 폭, Y 0..H, Z 두께 · 아래 1m 땅에 묻힘) */
function pointedArchPanelG(W, H, openW, springY, depth) {
  const shape = new THREE.Shape();
  shape.moveTo(-W / 2, -1.0); shape.lineTo(W / 2, -1.0); shape.lineTo(W / 2, H); shape.lineTo(-W / 2, H); shape.closePath();
  const hole = new THREE.Path();
  hole.moveTo(-openW / 2, -0.6); hole.lineTo(-openW / 2, springY);
  hole.absarc(openW / 2, springY, openW, Math.PI, Math.PI * 2 / 3, true);
  hole.absarc(-openW / 2, springY, openW, Math.PI / 3, 0, true);
  hole.lineTo(openW / 2, -0.6); hole.closePath();
  shape.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 8 });
  g.translate(0, 0, -depth / 2);
  return g;
}
/** 3.4.1: 첨두 아치 아치볼트 띠(테두리) — 바깥 첨두 아치와 안쪽 첨두 아치 사이의 닫힌 띠 폴리곤을 압출 (구멍 0 · 삼각분할 안전) */
function pointedArchRingG(openW, springY, band, bottomY, depth) {
  const W2 = openW + band * 2;
  const sh = new THREE.Shape();
  sh.moveTo(-W2 / 2, bottomY); sh.lineTo(-W2 / 2, springY);
  sh.absarc(W2 / 2, springY, W2, Math.PI, Math.PI * 2 / 3, true);
  sh.absarc(-W2 / 2, springY, W2, Math.PI / 3, 0, true);
  sh.lineTo(W2 / 2, bottomY); sh.lineTo(openW / 2, bottomY); sh.lineTo(openW / 2, springY);
  sh.absarc(-openW / 2, springY, openW, 0, Math.PI / 3, false);
  sh.absarc(openW / 2, springY, openW, Math.PI * 2 / 3, Math.PI, false);
  sh.lineTo(-openW / 2, bottomY); sh.closePath();
  const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false, curveSegments: 6 });
  g.translate(0, 0, -depth / 2);
  return g;
}

/** 박공 지붕(용마루 = 로컬 Z) — 지붕 경사면 2장 + 용마루 + 박공 삼각 벽 프리즘 */
function addGable(B, roofKey, wallKey, Mh, span, ridgeLen, yEave, roofH, overhang = 0.45) {
  const slope = Math.atan2(roofH, span / 2);
  const run = span / 2 + overhang, len = Math.hypot(run, roofH + overhang * Math.tan(slope));
  for (const sx of [-1, 1]) {
    const g = boxG(len, 0.24, ridgeLen + overhang * 2);
    const M = new THREE.Matrix4().multiplyMatrices(Mh, trsM(sx * run / 2, yEave + roofH - (roofH + overhang * Math.tan(slope)) / 2, 0, 0, 0, -sx * slope));
    B.push(roofKey, g, M);
  }
  B.push(roofKey, boxG(0.36, 0.28, ridgeLen + overhang * 2), new THREE.Matrix4().multiplyMatrices(Mh, trsM(0, yEave + roofH + 0.04, 0)));
  if (wallKey) {
    const tri = new THREE.Shape();
    tri.moveTo(-span / 2, 0); tri.lineTo(span / 2, 0); tri.lineTo(0, roofH); tri.closePath();
    const g = new THREE.ExtrudeGeometry(tri, { depth: ridgeLen, bevelEnabled: false, curveSegments: 1 });
    g.translate(0, 0, -ridgeLen / 2);
    B.push(wallKey, g, new THREE.Matrix4().multiplyMatrices(Mh, trsM(0, yEave, 0)));
  }
}

const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s1 = new THREE.Vector3(1, 1, 1);
function trsM(x, y, z, rx = 0, ry = 0, rz = 0) {
  _e.set(rx, ry, rz, 'YXZ'); _q.setFromEuler(_e); _v.set(x, y, z);
  return new THREE.Matrix4().compose(_v, _q, _s1);
}
function mulM(a, b) { return new THREE.Matrix4().multiplyMatrices(a, b); }
/** 두 점 사이 목재/쇠 빔 지오메트리 매트릭스 */
/** 창문 쿼드 — UV 0..1 을 아틀라스 변형(0..3) 타일로 매핑 */
function winQuadG(w, h, variant = 0) {
  const g = new THREE.PlaneGeometry(w, h);
  const uv = g.attributes.uv, u0 = (variant & 3) * 0.25;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + 0.002 + uv.getX(i) * 0.246, 0.002 + uv.getY(i) * 0.992);
  return g;
}
/** 수평 환형 띠 (평면 · 미터 UV) — 츠빙거 순찰 포석로 등 */
function ringFlatG(rIn, rOut, y, th0, th1, seg = 48) {
  const P = [], N = [], U = [];
  const push = (x, z) => { P.push(x, y, z); N.push(0, 1, 0); U.push(x, z); };
  for (let i = 0; i < seg; i++) {
    const a0 = th0 + (th1 - th0) * i / seg, a1 = th0 + (th1 - th0) * (i + 1) / seg;
    const s0 = Math.sin(a0), c0 = Math.cos(a0), s1 = Math.sin(a1), c1 = Math.cos(a1);
    push(rIn * s0, rIn * c0); push(rOut * s0, rOut * c0); push(rOut * s1, rOut * c1);
    push(rIn * s0, rIn * c0); push(rOut * s1, rOut * c1); push(rIn * s1, rIn * c1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  return g;
}
/** 구체 (반지름 축별 스케일) — 자루·빵·갑옷 어깨 등 */
function sphG(rx, ry, rz, seg = 8) {
  const g = new THREE.SphereGeometry(1, seg, Math.max(4, seg - 2)); g.scale(rx, ry, rz); return g;
}
function beamM(a, b, w, h) {
  const dir = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const len = dir.length(); dir.normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
  const p = new THREE.Vector3((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  return { m: new THREE.Matrix4().compose(p, q, _s1), len, w, h };
}
function addBeam(B, key, a, b, w, h) {
  const bm = beamM(a, b, w, h);
  B.push(key, boxG(w, h, bm.len), bm.m);
}
/* 통나무 울타리 — 꼭지점 목록을 따라 기둥 + 가로 통나무 2단 (지형 고저 추종) */
function addLogFence(B, pts, o = {}) {
  const gy = o.groundY || (() => G), h = o.h ?? 1.0, key = o.key || 'wood', r = o.r ?? 0.10, closed = !!o.closed;
  const list = closed ? pts.concat([pts[0]]) : pts;
  for (let s = 0; s < list.length - 1; s++) {
    const [ax, az] = list[s], [bx, bz] = list[s + 1];
    const len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len / (o.span ?? 1.9)));
    let prev = null;
    for (let i = 0; i <= n; i++) {
      const t = i / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t, y = gy(x, z);
      B.add(key, cylG(r, r + 0.02, h + 0.3, 6), x, y + (h + 0.3) / 2 - 0.12, z);
      if (prev) {
        for (const ry of [h * 0.42, h * 0.84]) addBeam(B, key, [prev[0], prev[1] + ry, prev[2]], [x, y + ry, z], r * 1.15, r * 1.15);
      }
      prev = [x, y, z];
    }
  }
}
/* 오크통 — 배가 부른 통 + 쇠 테 2줄 */
function addBarrel(B, x, y, z, s = 1, ry = 0) {
  B.add('wood', cylG(0.30 * s, 0.25 * s, 0.80 * s, 10), x, y + 0.40 * s, z, 0, ry, 0);
  B.add('wood', cylG(0.335 * s, 0.335 * s, 0.28 * s, 10), x, y + 0.40 * s, z, 0, ry, 0);
  B.add('iron', openCylG(0.335 * s, 0.318 * s, 0.07 * s, 10), x, y + 0.64 * s, z);
  B.add('iron', openCylG(0.318 * s, 0.30 * s, 0.07 * s, 10), x, y + 0.16 * s, z);
}
/* 목상자 — 판자 상자 + 모서리 쇠띠 */
function addCrate(B, x, y, z, w = 0.8, h = 0.7, d = 0.8, ry = 0) {
  B.add('wood', boxG(w, h, d), x, y + h / 2, z, 0, ry, 0);
  B.add('trim', boxG(w + 0.05, 0.08, d + 0.05), x, y + h - 0.05, z, 0, ry, 0);
  B.add('iron', boxG(0.07, h + 0.02, 0.07), x + Math.cos(ry) * w * 0.38, y + h / 2, z - Math.sin(ry) * w * 0.38, 0, ry, 0);
  B.add('iron', boxG(0.07, h + 0.02, 0.07), x - Math.cos(ry) * w * 0.38, y + h / 2, z + Math.sin(ry) * w * 0.38, 0, ry, 0);
}
/* 곡물 자루 (부풀린 포대) */
function addSack(B, x, y, z, s = 1, ry = 0, key = 'clothCream', lying = false) {
  const g = lying ? sphG(0.36 * s, 0.22 * s, 0.26 * s, 8) : sphG(0.26 * s, 0.34 * s, 0.24 * s, 8);
  B.add(key, g, x, y + (lying ? 0.22 : 0.30) * s, z, 0, ry, 0);
  if (!lying) B.add(key, cylG(0.09 * s, 0.13 * s, 0.14 * s, 6), x, y + 0.66 * s, z);
}
/* 쇠 화로 (불 피운 대야) + 글로우 */
function addBrazier(B, x, y, z, glowList, s = 1) {
  for (let i = 0; i < 3; i++) {
    const a = i * Math.PI * 2 / 3 + 0.4;
    addBeam(B, 'iron', [x + Math.sin(a) * 0.42 * s, y, z + Math.cos(a) * 0.42 * s], [x + Math.sin(a) * 0.16 * s, y + 0.86 * s, z + Math.cos(a) * 0.16 * s], 0.06 * s, 0.06 * s);
  }
  B.add('iron', cylG(0.46 * s, 0.30 * s, 0.34 * s, 10), x, y + 0.96 * s, z);
  B.add('iron', openCylG(0.5 * s, 0.47 * s, 0.1 * s, 10), x, y + 1.14 * s, z);
  B.add('gold', sphG(0.30 * s, 0.12 * s, 0.30 * s, 7), x, y + 1.13 * s, z);
  B.add('glass', sphG(0.15 * s, 0.22 * s, 0.15 * s, 6), x, y + 1.24 * s, z);
  if (glowList) glowList.push([x, y + 1.34 * s, z, 2.3 * s, 1.0, 0.62, 0.28]);
}
/* 천막 (막사) — 용마루형 캔버스 + 골조 기둥 + 당김줄 + 안쪽 어둠 */
function addTent(B, o) {
  const { x, z, ry = 0, w = 3.2, d = 3.8, h = 2.25, cloth = 'clothCream', seed = 1, baseY = G + 0.05 } = o;
  const M = trsM(x, baseY, z, 0, ry, 0);
  const P = (key, geo, lx, ly, lz, rx = 0, ry2 = 0, rz = 0) => B.push(key, geo, mulM(M, trsM(lx, ly, lz, rx, ry2, rz)));
  const roofH = 1.15, slope = Math.atan2(roofH, w / 2), len = Math.hypot(w / 2 + 0.18, roofH + 0.18 * Math.tan(slope));
  for (const sx of [-1, 1]) {
    P(cloth, boxG(len, 0.07, d + 0.36), sx * (w / 4 + 0.09), roofH / 2 + 0.02, 0, 0, 0, -sx * slope);
  }
  // 용마루 덮개 + 박공 삼각벽
  P(cloth, boxG(0.26, 0.1, d + 0.4), 0, roofH + 0.04, 0);
  const tri = new THREE.Shape(); tri.moveTo(-w / 2, 0); tri.lineTo(w / 2, 0); tri.lineTo(0, roofH); tri.closePath();
  for (const sz of [-1, 1]) {
    const g = new THREE.ExtrudeGeometry(tri, { depth: 0.05, bevelEnabled: false, curveSegments: 1 });
    g.translate(0, 0, -0.025);
    P(cloth, g, 0, 0, sz * (d / 2 - 0.02));
  }
  // 기둥 4 + 용마루 지지대 2
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) P('wood', cylG(0.055, 0.07, h, 6), sx * (w / 2 - 0.05), h / 2, sz * (d / 2 - 0.05));
  for (const sz of [-1, 1]) P('wood', cylG(0.055, 0.07, roofH + 0.1, 6), 0, roofH / 2, sz * (d / 2 - 0.02));
  // 뒤쪽 천막 벽(반쯤 닫힘) + 안쪽 어둠
  P(cloth, boxG(w - 0.12, h - 0.5, 0.05), 0, (h - 0.5) / 2 + 0.02, -d / 2 + 0.04);
  P('dark', boxG(w - 0.3, h - 0.45, 0.03), 0, (h - 0.45) / 2, d / 2 - 0.2);
  // 당김줄 4
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    addBeam(B, 'clothCream', [x + Math.cos(ry) * sx * (w / 2) - Math.sin(ry) * sz * (d / 2), baseY + h - 0.08, z - Math.sin(ry) * sx * (w / 2) - Math.cos(ry) * sz * (d / 2)],
      [x + Math.cos(ry) * sx * (w / 2 + 0.5) - Math.sin(ry) * sz * (d / 2 + 0.6), baseY + 0.05, z - Math.sin(ry) * sx * (w / 2 + 0.5) - Math.cos(ry) * sz * (d / 2 + 0.6)], 0.03, 0.03);
  }
  // 화살통·방패 같은 막사 소품
  if (rnd(seed) > 0.4) P('wood', boxG(0.5, 0.42, 0.36), 0.9, 0.21, d / 2 + 0.12, 0, 0.3, 0);
  return null;
}

class Batch {
  constructor(mats, name) { this.mats = mats; this.name = name; this.geos = {}; this.count = 0; this.keyCounts = {}; }
  push(key, geo, M) {
    if (!this.mats[key]) key = 'stone';
    let g = geo.index ? geo.toNonIndexed() : geo;
    if (M) g.applyMatrix4(M);
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    (this.geos[key] || (this.geos[key] = [])).push(g);
    this.keyCounts[key] = (this.keyCounts[key] || 0) + 1;
    this.count += 1;
    return g;
  }
  add(key, geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) { return this.push(key, geo, trsM(x, y, z, rx, ry, rz)); }
  finalize() {
    const group = new THREE.Group(); group.name = this.name;
    let tris = 0;
    for (const key of Object.keys(this.geos)) {
      const list = this.geos[key];
      const merged = mergeGeometries(list, false);
      for (const g of list) g.dispose();
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, this.mats[key]);
      mesh.name = this.name + ':' + key;
      mesh.castShadow = true; mesh.receiveShadow = true;
      tris += merged.index ? merged.index.count / 3 : merged.attributes.position.count / 3;
      group.add(mesh);
    }
    this.geos = {};
    group.userData.tris = Math.round(tris);
    group.userData.parts = group.children.length;
    group.userData.keyCounts = this.keyCounts;
    return group;
  }
}

/* ═════════════════════════════════════════════════════════════════════════════
   4. 물 GLSL 셰이더 — 해자 환상 + 강 12구간 (stylized 청록 · 은은한 잔물결·스페큘러)
   ═════════════════════════════════════════════════════════════════════════════ */
const TERRAIN_SIZE = 470, TERRAIN_SEG = 124;   // 지형 PlaneGeometry(470m · 124×124) — 물 셰이더 높이장 정합용
const RIVER_GLSL = RIVER.map((s) => `vec4(${s[0].toFixed(1)},${s[1].toFixed(1)},${s[2].toFixed(1)},${s[3].toFixed(1)})`).join(',');
const RIVER_R_GLSL = RIVER.map((s) => s[4].toFixed(1)).join(',');

const WATER_VERT = /* glsl */`
#include <fog_pars_vertex>
varying vec3 vWatWorld;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWatWorld = wp.xyz;
  vec4 mv = viewMatrix * wp;
  vFogDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}
`;
const WATER_FRAG = /* glsl */`
uniform float uTime;
uniform sampler2D uNoise;
uniform sampler2D uTerrainH;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uShallow;
uniform vec3 uMid;
uniform vec3 uDeep;
uniform vec3 uSkyHorizon;
uniform vec3 uSkyZenith;
uniform vec3 uFoam;
uniform float uWave;
varying vec3 vWatWorld;
#include <fog_pars_fragment>

const vec4 RV[12] = vec4[12](${RIVER_GLSL});
const float RR[12] = float[12](${RIVER_R_GLSL});
/* 3.7.1: 물–땅 경계 스무스 — 수면 depth = WATER_Y − 지형 높이(높이장, 지형 메시와 같은 삼각 보간) */
const float W_Y = ${WATER_Y.toFixed(2)};
const float W_X0 = ${(-TERRAIN_SIZE / 2).toFixed(1)};
const float W_STEP = ${(TERRAIN_SIZE / TERRAIN_SEG).toFixed(6)};
const float W_N = ${TERRAIN_SEG.toFixed(1)};

float segDist(vec2 p, vec4 s) {
  vec2 d = s.zw - s.xy;
  float t = clamp(dot(p - s.xy, d) / dot(d, d), 0.0, 1.0);
  return length(p - (s.xy + d * t));
}
float watDepth01(vec2 p) {
  float r = length(p);
  float moat = smoothstep(${(MOAT_IN - 1.6).toFixed(1)}, ${(MOAT_IN + 1.6).toFixed(1)}, r) * (1.0 - smoothstep(${(MOAT_OUT - 1.6).toFixed(1)}, ${(MOAT_OUT + 1.6).toFixed(1)}, r));
  float f = moat;
  for (int i = 0; i < 12; i++) {
    float d = segDist(p, RV[i]);
    f = max(f, 1.0 - smoothstep(RR[i] - 2.2, RR[i] + 1.0, d));
  }
  return clamp(f, 0.0, 1.0);
}
/* 지형 메시(PlaneGeometry SEG×SEG)와 같은 정점 높이장을 같은 삼각 분할로 보간 — 수면–지형 실제 교차선과 정확히 맞는 depth
   (분할: (iu+iv≤1) → h00,h10,h01 삼각 / 나머지 → h11,h01,h10 삼각) */
float meshTerrainH(vec2 p) {
  float u = (p.x - W_X0) / W_STEP, v = (p.y - W_X0) / W_STEP;
  float fi = clamp(floor(u), 0.0, W_N - 1.0), fj = clamp(floor(v), 0.0, W_N - 1.0);
  ivec2 ij = ivec2(int(fi), int(fj));
  float fu = clamp(u - fi, 0.0, 1.0), fv = clamp(v - fj, 0.0, 1.0);
  float h00 = texelFetch(uTerrainH, ij, 0).r;
  float h10 = texelFetch(uTerrainH, ij + ivec2(1, 0), 0).r;
  float h01 = texelFetch(uTerrainH, ij + ivec2(0, 1), 0).r;
  float h11 = texelFetch(uTerrainH, ij + ivec2(1, 1), 0).r;
  return (fu + fv <= 1.0) ? (h00 + fu * (h10 - h00) + fv * (h01 - h00)) : (h11 + (1.0 - fu) * (h01 - h11) + (1.0 - fv) * (h10 - h11));
}
/* 부두 데크(99.7..112.7 × −3.7..3.7) · 크레인 잔교(101.2..109.6 × 4.2..10.8) 외곽 거리 (0 = 가장자리) */
float ardenBoxDist(vec2 p, vec2 c, vec2 h) { vec2 d = abs(p - c) - h; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }

void main() {
  vec2 p = vWatWorld.xz;
  float depth01 = watDepth01(p);
  float depth = W_Y - meshTerrainH(p);           // 수면 아래 실제 깊이(m) — 지형 메시 정합
  if (depth <= 0.0) discard;                      // 지형 위 = 수면 없음 (지형이 이미 그 픽셀을 덮음)
  vec2 fl = vec2(0.0, 1.0);
  vec3 nA = texture2D(uNoise, vec2(p.x * 0.200, p.y * 0.095) + fl * uTime * 0.050).rgb;
  vec3 nB = texture2D(uNoise, p * 0.42 + vec2(0.50, 0.30) * uTime * 0.040).rgb;
  vec3 nC = texture2D(uNoise, p * 0.85 + fl * uTime * 0.120).rgb;
  vec2 g = (nA.rg * 2.0 - 1.0) * 0.52 + (nB.rg * 2.0 - 1.0) * 0.40 + (nC.rg * 2.0 - 1.0) * 0.20;
  float shallowK = smoothstep(0.0, 1.2, depth);
  float rough = mix(0.32, 1.0, shallowK);
  vec3 N = normalize(vec3(g.x * uWave * rough, 1.0, g.y * uWave * rough));

  vec3 V = normalize(cameraPosition - vWatWorld);
  float ndv = clamp(dot(N, V), 0.0, 1.0);
  float fres = pow(1.0 - ndv, 5.0);

  // 얕은 청록 → 중간 청록 → 깊은 청남 (깊이 m 기준)
  vec3 body = mix(uShallow, uMid, smoothstep(0.02, 0.50, depth));
  body = mix(body, uDeep, smoothstep(0.70, 2.05, depth));
  body *= 0.88 + 0.20 * nA.b + 0.07 * (nC.b - 0.5);
  body += uMid * 0.20 * smoothstep(0.55, 0.82, nA.b) * depth01;

  // 부두·잔교 접선 음영(데크 아래 그늘) — 가장자리 0~1.2m
  float deckD = ardenBoxDist(p, vec2(106.2, 0.0), vec2(6.5, 3.7));
  float jetD = ardenBoxDist(p, vec2(105.4, 7.5), vec2(4.2, 3.3));
  float contD = min(deckD, jetD);
  float aoD = 1.0 - 0.36 * (1.0 - smoothstep(0.0, 1.25, contD + (nB.b - 0.5) * 0.45));
  body *= aoD;

  vec3 R = reflect(-V, N);
  float up = clamp(R.y, 0.0, 1.0);
  vec3 sky = mix(uSkyHorizon, uSkyZenith, pow(up, 0.45)) * 0.9;
  float sunGlow = pow(max(dot(R, uSunDir), 0.0), 5.0);
  sky += uSunColor * sunGlow * 0.14;
  float fk = clamp(0.03 + 0.97 * fres, 0.0, 0.36) * smoothstep(0.0, 0.35, depth);
  vec3 col = mix(body, sky, fk);

  vec3 Hh = normalize(uSunDir + V);
  float ndh = max(dot(N, Hh), 0.0);
  float spec = pow(ndh, 220.0) * 0.80 + pow(ndh, 42.0) * 0.05;
  float sparkle = smoothstep(0.80, 0.97, texture2D(uNoise, p * 1.1 + vec2(uTime * 0.042, uTime * 0.018)).a);
  col += uSunColor * (spec + ndh * ndh * sparkle * 0.18 * rough) * smoothstep(0.0, 0.25, depth);

  // ① 호안 물거품 레이스 — 얕은 깊이(0~0.44m)에서만 노이즈로 구멍 뚫린 띠 (fbm 도메인 워핑)
  float fnA = texture2D(uNoise, vec2(p.x * 0.62, p.y * 0.36) + fl * uTime * vec2(0.045, 0.200) + vec2(0.31, 0.17)).b;
  float fnB = texture2D(uNoise, p * 1.55 - fl * uTime * 0.105).a;
  float shore = 1.0 - smoothstep(0.02, 0.44, depth + (fnA - 0.5) * 0.24);
  float lace = smoothstep(0.38, 0.92, shore * (0.38 + 1.12 * fnA)) * (0.35 + 0.65 * fnB);
  // ② 부두 데크·잔교 접선 거품 — 목재 가장자리 0~0.42m, 노이즈로 조각난 레이스 (물 깊이 3cm 이상만)
  float contBand = 1.0 - smoothstep(0.0, 0.42, contD + (fnB - 0.5) * 0.30);
  float cf = contBand * smoothstep(0.35, 0.80, fnA * (0.50 + 0.95 * fnB)) * smoothstep(0.03, 0.12, depth);
  float foam = clamp(lace * 0.58 + cf * 0.55, 0.0, 1.0);
  col = mix(col, uFoam, foam);

  // 깊이 기반 소프트 알파 페이드 — 교차선(0m)에서 0 → 깊이 0.18~0.66m(노이즈로 폭·임계 변조)에서 1
  float fadeN = texture2D(uNoise, p * 0.37 + vec2(0.21, 0.57)).r;
  float fadeN2 = texture2D(uNoise, p * 0.63 + vec2(0.44, 0.12)).b;
  float fadeW = 0.16 + 0.30 * fadeN;
  float depthW = depth + (fadeN2 - 0.5) * 0.14;
  float alpha = clamp(smoothstep(0.0, fadeW, depthW), 0.0, 1.0) * smoothstep(0.0, 0.06, depth);

  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;
function makeWaterNoiseTexture(size = 256) {
  const data = new Uint8Array(size * size * 4), H = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) H[y * size + x] = tileFbm((x + 0.5) / size, (y + 0.5) / size, 6, 4711, 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const xm = (x - 1 + size) % size, xp = (x + 1) % size, ym = (y - 1 + size) % size, yp = (y + 1) % size;
    const dx = (H[y * size + xp] - H[y * size + xm]) * 7.0, dy = (H[yp * size + x] - H[ym * size + x]) * 7.0;
    const i = (y * size + x) * 4, u = (x + 0.5) / size, v = (y + 0.5) / size;
    data[i] = Math.round(clamp01(0.5 + dx) * 255); data[i + 1] = Math.round(clamp01(0.5 + dy) * 255);
    data[i + 2] = Math.round(clamp01(H[y * size + x]) * 255); data[i + 3] = Math.round(clamp01(tileFbm(u, v, 24, 9137, 2)) * 255);
  }
  const cv = document.createElement('canvas'); cv.width = cv.height = size;
  const ctx = cv.getContext('2d'); const img = ctx.createImageData(size, size); img.data.set(data); ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true; tex.colorSpace = THREE.NoColorSpace; tex.anisotropy = 2; tex.needsUpdate = true;
  return tex;
}
function createWaterMaterial(noiseTex, heightTex) {
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(-86, 82, 102).normalize() },
    uSunColor: { value: new THREE.Color(0xffd2a0).multiplyScalar(1.45) },
    uShallow: { value: new THREE.Color(0x4fb0a6) },
    uMid: { value: new THREE.Color(0x2b8694) },
    uDeep: { value: new THREE.Color(0x19546c) },
    uSkyHorizon: { value: new THREE.Color(0xd9c3a4) },
    uSkyZenith: { value: new THREE.Color(0x6f8fb2) },
    uFoam: { value: new THREE.Color(0xd2e6e2) },
    uWave: { value: 0.26 }
  }]);
  uniforms.uNoise = { value: noiseTex };
  uniforms.uTerrainH = { value: heightTex };
  const mat = new THREE.ShaderMaterial({
    name: 'ArdenOuterWaterGLSL', uniforms, vertexShader: WATER_VERT, fragmentShader: WATER_FRAG,
    fog: true, transparent: true, depthWrite: false, side: THREE.FrontSide
  });
  mat.extensions = { derivatives: true };
  return mat;
}

/* ═════════════════════════════════════════════════════════════════════════════
   5. 대기 — 하늘 돔 그라데이션 · 먼 능선 · 황혼 지평선
   ═════════════════════════════════════════════════════════════════════════════ */
function buildAtmosphere(scene) {
  const R = 760;
  const geo = new THREE.SphereGeometry(R, 36, 20);
  const pos = geo.attributes.position, colors = new Float32Array(pos.count * 3);
  const cTop = new THREE.Color(0x506d97), cMid = new THREE.Color(0x9fb0c2), cHor = new THREE.Color(0xf0cf9e), cLow = new THREE.Color(0x57493a);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / R;
    if (y < 0) c.copy(cHor).lerp(cLow, Math.min(1, -y * 4.0));
    else if (y < 0.22) c.copy(cHor).lerp(cMid, y / 0.22);
    else c.copy(cMid).lerp(cTop, Math.min(1, (y - 0.22) / 0.5));
    colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const sky = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
  sky.name = 'ArdenOuterSkyDome'; sky.renderOrder = -10; scene.add(sky);

  const seg = 96, RR = 460; const rpos = [], rcol = [], ridx = [];
  const cLo = new THREE.Color(0x6a6e78), cHi = new THREE.Color(0x9aa0b4);
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    const cx = Math.cos(a) * RR, cz = Math.sin(a) * RR - 10;
    const h = 30 + 24 * Math.abs(Math.sin(i * 0.37)) + 14 * Math.sin(a * 3.1 + 0.8) + 8 * Math.sin(a * 7.3 + 0.2);
    rpos.push(cx, -26, cz, cx, h, cz);
    rcol.push(cLo.r, cLo.g, cLo.b, cHi.r, cHi.g, cHi.b);
    if (i < seg) { const p = i * 2; ridx.push(p, p + 2, p + 1, p + 1, p + 2, p + 3); }
  }
  const rg = new THREE.BufferGeometry();
  rg.setAttribute('position', new THREE.Float32BufferAttribute(rpos, 3));
  rg.setAttribute('color', new THREE.Float32BufferAttribute(rcol, 3));
  rg.setIndex(ridx); rg.computeVertexNormals();
  const ridge = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ vertexColors: true, fog: true, side: THREE.DoubleSide }));
  ridge.name = 'ArdenOuterDistantRidge'; scene.add(ridge);

  const far = new THREE.Mesh(new THREE.CircleGeometry(940, 48), new THREE.MeshBasicMaterial({ color: 0x56653f, fog: true }));
  far.rotation.x = -Math.PI / 2; far.position.set(0, -3.6, 20); far.name = 'ArdenOuterFarGround'; scene.add(far);
}

/* ═════════════════════════════════════════════════════════════════════════════
   6. 지형 · 물 · 도시 바닥
   ═════════════════════════════════════════════════════════════════════════════ */
/* ═════════════════════════════════════════════════════════════════════════════
   6-a. 3.7.1 경계선 스무스 — 지형 프래그먼트 스플랫 셰이더 (지형 · 잔디 링 공용)
   · ① 흙길: 선분 캡슐 SDF + smooth-min 필렛(교차로 둥근 곡선) + fbm 요철 · 흙→자갈→마른 풀 전환 띠 ·
        수레바퀴 자국(가장자리와 나란한 다져진 띠) · 부두 앞 흙/자갈 마당(apron) · 츠빙거 바퀴 자국
   · ② 물가: WATER_Y 위 0~0.62m 젖은 호안(알베도 0.58× · roughness 0.36 하향 · 노이즈 요철) + 물속 진흙 바닥
   · 새 텍스처 0(기존 tex.dirt.map 을 지형 셰이더에서 샘플) · 드로우콜 +0 · 추가 알파 패스 0 */
function applyGroundSplat(m, dirtMap) {
  const g = buildGroundSplatGLSL();
  m.userData = m.userData || {};
  m.userData.ardenDirtMap = dirtMap || null;
  m.userData.ardenExtraTextures = dirtMap ? [dirtMap] : [];
  m.userData.ardenBoundaryShader = 'arden-ground-splat-v1';
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uArdenDirtMap = { value: dirtMap };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vArdenWPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vArdenWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vArdenWPos;
uniform sampler2D uArdenDirtMap;
float ardenWetK = 0.0;
float ardenSegDist(vec2 p, vec4 s) {
  vec2 d = s.zw - s.xy;
  float t = clamp(dot(p - s.xy, d) / max(dot(d, d), 1e-4), 0.0, 1.0);
  return length(p - (s.xy + d * t));
}
float ardenSMin(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}
float ardenHash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float ardenVNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = ardenHash21(i), b = ardenHash21(i + vec2(1.0, 0.0)), c = ardenHash21(i + vec2(0.0, 1.0)), d = ardenHash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
const vec4 ARDEN_RD[${g.nRoad}] = vec4[${g.nRoad}](${g.roadSeg});
const float ARDEN_RW[${g.nRoad}] = float[${g.nRoad}](${g.roadW});
const vec4 ARDEN_RT[${g.nRut}] = vec4[${g.nRut}](${g.rutSeg});
const float ARDEN_RTW[${g.nRut}] = float[${g.nRut}](${g.rutW});
const vec4 ARDEN_AP[${g.nApron}] = vec4[${g.nApron}](${g.apronSeg});
const float ARDEN_APW[${g.nApron}] = float[${g.nApron}](${g.apronW});
float ardenRoadSDF(vec2 p) {
  float d = 1.0e5;
  for (int i = 0; i < ${g.nRoad}; i++) d = ardenSMin(d, ardenSegDist(p, ARDEN_RD[i]) - ARDEN_RW[i] * 0.5, 1.15);
  return d;
}
float ardenRutSDF(vec2 p) {
  float d = 1.0e5;
  for (int i = 0; i < ${g.nRut}; i++) d = ardenSMin(d, ardenSegDist(p, ARDEN_RT[i]) - ARDEN_RTW[i] * 0.5, 0.35);
  return d;
}
float ardenApronSDF(vec2 p) {
  float d = 1.0e5;
  for (int i = 0; i < ${g.nApron}; i++) d = ardenSMin(d, ardenSegDist(p, ARDEN_AP[i]) - ARDEN_APW[i] * 0.5, 1.40);
  return d;
}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  {
    vec2 ap = vArdenWPos.xz;
    float ay = vArdenWPos.y;
    /* ── ① 흙길 스플랫: SDF(smooth-min 필렛) + fbm 요철 — 교차로 90° 모서리를 둥근 곡선으로 ── */
    float aN1 = ardenVNoise(ap * 0.17 + vec2(3.1, 7.7)) * 0.62 + ardenVNoise(ap * 0.47 + vec2(1.3, 4.9)) * 0.38;
    float aN2 = ardenVNoise(ap * 1.45 + vec2(9.2, 2.4));
    float aN3 = ardenVNoise(ap * 3.60 + vec2(5.1, 8.3));
    float aRD = ardenRoadSDF(ap) + (aN1 - 0.5) * 0.95 + (aN2 - 0.5) * 0.42 + (aN3 - 0.5) * 0.26;   // 음수 = 길 안쪽
    float aRT = ardenRutSDF(ap) + (aN1 - 0.5) * 0.45 + (aN2 - 0.5) * 0.22;
    float aRTA = (1.0 - smoothstep(-0.12, 0.42, aRT)) * 0.86;
    float aAPT = ardenApronSDF(ap) + (aN1 - 0.5) * 0.95 + (aN2 - 0.5) * 0.45;
    float aAPA = (1.0 - smoothstep(-0.30, 0.42, aAPT)) * 0.92;
    float aDirtA = 1.0 - smoothstep(-0.28, 0.42, aRD);
    float aBelt = (1.0 - smoothstep(-0.25, 1.05, aRD)) * (1.0 - aDirtA);
    /* 흙 텍스처(5m 타일) — 선형 공간 샘플 (기존 리본 머티리얼 색 승수 0xd8c4a4 계열) */
    vec3 aDTex = texture2D(uArdenDirtMap, ap * 0.2).rgb;
    vec3 aDirt = aDTex * vec3(0.76, 0.62, 0.44);
    aDirt *= 0.88 + 0.24 * ardenVNoise(ap * 0.11 + vec2(2.0, 6.0));
    /* 수레바퀴 자국 — 가장자리와 나란한 다져진 어두운 띠(간격 1.9m · 노이즈로 흐트러짐) */
    float aRutBand = sin(aRD * 3.3 + (aN2 - 0.5) * 1.6);
    float aRut = smoothstep(0.30, 0.90, aRutBand) * aDirtA;
    aDirt *= 1.0 - 0.18 * aRut;
    aDirt = mix(aDirt, aDirt * vec3(1.12, 1.06, 0.94), smoothstep(-0.55, 0.15, aRD) * (1.0 - aRut));   // 가장자리 마른 먼지빛
    vec3 aGrav = mix(vec3(0.115, 0.095, 0.070), aDTex * vec3(0.92, 0.82, 0.66), 0.62);
    float aPeb = smoothstep(0.50, 0.80, aN2 * 0.55 + aN3 * 0.45);
    float aGravA = clamp((1.0 - smoothstep(0.0, 0.80, aRD + (aN3 - 0.5) * 0.55)) * (1.0 - aDirtA) * mix(0.25, 1.0, aPeb), 0.0, 1.0);
    vec3 aGrass = diffuseColor.rgb;
    aGrass = mix(aGrass, aGrass * vec3(1.10, 1.02, 0.84), aBelt * 0.50);          // 전환띠 잔디는 마른 풀빛
    vec3 aCol = mix(aGrass, aGrav, aGravA);
    vec3 aRoadCol = mix(aDirt, aGrav, 0.20);
    aCol = mix(aCol, aRoadCol, aDirtA);
    aCol = mix(aCol, mix(aDirt, aGrav, 0.55), aAPA);
    aCol = mix(aCol, mix(aDirt, aGrav, 0.50), aRTA);
    diffuseColor.rgb = aCol;
    /* ── ② 물가 젖은 호안(수면 위 0~0.62m) + 물속 진흙 바닥 ── */
    float aWN = ardenVNoise(ap * 0.85 + vec2(4.7, 1.9));
    float aWY = ay + (aWN - 0.5) * 0.24 - (${WATER_Y.toFixed(2)});
    float aBed = 1.0 - smoothstep(-0.34, 0.02, aWY);
    float aWet = (1.0 - smoothstep(0.0, 0.68, aWY)) * (1.0 - aBed);
    vec3 aMud = vec3(0.150, 0.112, 0.072) * (0.80 + 0.40 * aN2);
    vec3 aWetCol = mix(diffuseColor.rgb * vec3(0.56, 0.53, 0.47), aMud, 0.52);
    diffuseColor.rgb = mix(diffuseColor.rgb, aWetCol, aWet * 0.90);
    diffuseColor.rgb = mix(diffuseColor.rgb, aMud, aBed * 0.88);
    ardenWetK = clamp(aWet * 0.90 + aBed, 0.0, 1.0);
  }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = mix(roughnessFactor, 0.36, ardenWetK * 0.85);');
  };
  m.customProgramCacheKey = () => 'arden-ground-splat-v1';
  m.needsUpdate = true;
  return m;
}

/* 3.7.1 부두 말뚝 · 데크 하부 — 월드 y 기반 젖은 목재 어둡게 + 이끼 톤 (물에 닿는 하단부 보강) */
function applyWetWoodShader(m) {
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vArdenWPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vArdenWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vArdenWPos;')
      .replace('#include <color_fragment>', `#include <color_fragment>
  {
    float aWY = vArdenWPos.y - (${WATER_Y.toFixed(2)});
    float aWN = sin(vArdenWPos.x * 1.7 + vArdenWPos.z * 1.3) * sin(vArdenWPos.z * 2.1 - vArdenWPos.x * 0.9);
    float aWet = 1.0 - smoothstep(-0.10, 0.62 + 0.14 * aWN, aWY);
    float aAlgae = aWet * smoothstep(0.10, 0.80, 0.5 + 0.5 * aWN);
    diffuseColor.rgb *= mix(vec3(1.0), vec3(0.40, 0.43, 0.37), aWet);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.70, 0.86, 0.60), aAlgae * 0.65);
  }`);
  };
  m.customProgramCacheKey = () => 'arden-wet-wood-v1';
  m.needsUpdate = true;
  return m;
}

function buildTerrain(tex) {
  const SIZE = TERRAIN_SIZE, SEG = TERRAIN_SEG;
  const geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position, uv = geo.attributes.uv, col = new Float32Array(pos.count * 3);
  // 3.7.1: 물 셰이더 depth 정합용 정점 높이장 (SEG+1)² — 지형 메시와 같은 정점·같은 삼각 분할 (125×125 R32F = 62.5KB)
  const HN = SEG + 1, hdata = new Float32Array(HN * HN);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const h = terrainHeight(x, z); hdata[i] = h;
    pos.setY(i, h);
    uv.setXY(i, x, z);
    const r = Math.hypot(x, z), wd = waterDepth(x, z);
    const dcx = x - CIT_X, dcz = z - CIT_Z, dci = Math.hypot(dcx, dcz);
    const n = tileFbm((x + 400) / 300, (z + 400) / 300, 7, 4409, 2);
    let cr = 0.80 + 0.30 * n, cg = 0.86 + 0.26 * n, cb = 0.70 + 0.20 * n;
    if (r < MOAT_IN) { cr = 1.42; cg = 1.12; cb = 0.72; }                             // 도시 바닥 밑 흙(판석 디스크 아래)
    // 2단계: 잔디 텍스처(선형 공간에서 곱해짐)를 홈뱅이 아닌 흙 갈색으로 비트는 배율 (R≫G)
    if (wd > 0.005) { const k = smoothT(0.0, 0.06, wd); cr += (2.25 - cr) * k; cg += (0.86 - cg) * k; cb += (1.55 - cb) * k; } // 물가 진흙 둔덕(물가 가장자리까지 빨리 흙빛으로)
    // 2단계: 성채 언덕 기슭 흙·자갈 완충띠 (dci 21.2~25.5m) — 연둣빛 지형 조각 대신 흙빛 기단
    const apron = 1 - smoothT(21.2, 25.5, dci);
    if (apron > 0.01) { cr += (2.35 - cr) * apron; cg += (0.86 - cg) * apron; cb += (1.62 - cb) * apron; }
    col[i * 3] = cr; col[i * 3 + 1] = cg; col[i * 3 + 2] = cb;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals(); geo.computeBoundingSphere();
  const mat = new THREE.MeshStandardMaterial({
    name: 'ArdenOuterTerrain', map: tex.grass.map, bumpMap: tex.grass.bumpMap, bumpScale: 1.0,
    roughness: 1.0, metalness: 0, vertexColors: true, color: 0xffffff
  });
  /* 3.7.1: 흙길 리본 제거 → 지형 프래그먼트 스플랫(흙길·바퀴자국·부두 마당·젖은 호안). 흙 텍스처는 기존 tex.dirt.map 재사용 */
  applyGroundSplat(mat, tex.dirt.map);
  const mesh = new THREE.Mesh(geo, mat); mesh.name = 'ArdenOuterTerrain'; mesh.receiveShadow = true; mesh.castShadow = false;
  // 물 셰이더용 정점 높이장 (R32F · nearest texelFetch + 수동 삼각 보간 → 필터 확장 불필요)
  const htex = new THREE.DataTexture(hdata, HN, HN, THREE.RedFormat, THREE.FloatType);
  htex.name = 'ArdenTerrainHeightField'; htex.magFilter = THREE.NearestFilter; htex.minFilter = THREE.NearestFilter;
  htex.wrapS = htex.wrapT = THREE.ClampToEdgeWrapping; htex.generateMipmaps = false; htex.needsUpdate = true;
  return { mesh, mat, htex, heightField: { w: HN, h: HN, bytes: HN * HN * 4 }, tris: Math.round(geo.index.count / 3) };
}

function buildWater(noiseTex, heightTex) {
  const geo = new THREE.PlaneGeometry(470, 470, 1, 1);
  geo.rotateX(-Math.PI / 2);
  const mat = createWaterMaterial(noiseTex, heightTex);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'ArdenOuterWater'; mesh.position.y = WATER_Y; mesh.renderOrder = 2; mesh.receiveShadow = false;
  return { mesh, mat };
}

/* ═════════════════════════════════════════════════════════════════════════════
   7. 성벽 · 탑 · 성문 · 도개교 · 바비칸
   ═════════════════════════════════════════════════════════════════════════════ */
function addCrenels(B, r, y, th0, th1, opts = {}) {
  const w = opts.w ?? 1.0, h = opts.h ?? 0.85, d = opts.d ?? 0.55, gap = opts.gap ?? 1.15;
  const arc = (th1 - th0) * r, n = Math.max(1, Math.floor(arc / (w + gap)));
  const cx = opts.cx || 0, cz = opts.cz || 0;
  for (let i = 0; i < n; i++) {
    const th = th0 + (th1 - th0) * (i + 0.5) / n;
    B.add(opts.mat || 'stone', boxG(w, h, d), cx + Math.sin(th) * r, y + h / 2, cz + Math.cos(th) * r, 0, th, 0);
  }
}

/* 3.5.1 왕실 깃발 유닛 — 파도치는 세그먼트 천(8×9 = 144 tris) + 황금 가로 크로스바 + 다크 오크 깃대 + 금빛 창끝/보석 피니얼
   · 천은 공유 'banner' 머티리얼(512×768 왕실 문장 텍스처 · alphaTest 컷아웃 · 버텍스 셰이더 바람 물결)
   · M = 천 중심 월드 행렬 · poleX/poleBot/poleTop = 천 중심 기준 로컬 깃대 좌표 */
const BANNER_GEO = { segX: 8, segY: 9, texW: 512, texH: 768 };
function addRoyalBanner(B, o) {
  const { M, w, h } = o;
  const bs = B.bannerStat || (B.bannerStat = { count: 0, panelTris: 0, crossbars: 0, crossbarTris: 0, finials: 0, finialTris: 0, poles: 0, poleTris: 0 });
  // ① 천 — 8×9 세그먼트(uv 0..1) · 상단 크로스바 고정 → 셰이더가 하단으로 갈수록 물결
  B.push('banner', new THREE.PlaneGeometry(w, h, BANNER_GEO.segX, BANNER_GEO.segY), M);
  bs.count += 1; bs.panelTris += BANNER_GEO.segX * BANNER_GEO.segY * 2;
  // ② 황금 가로 크로스바 (천 상단 봉)
  B.push('gold', boxG(w + 0.34, 0.085, 0.085), mulM(M, trsM(0, h / 2 + 0.055, 0)));
  bs.crossbars += 1; bs.crossbarTris += 12;
  // ③ 다크 오크 깃대 + 금빛 창끝(cone) + 보석 피니얼(octahedron)
  if (o.pole !== false) {
    const px = o.poleX ?? -(w / 2 + 0.065);
    const top = o.poleTop ?? (h / 2 + 0.40), bot = o.poleBot ?? -(h / 2 + 0.5);
    const seg = o.poleSeg ?? 5;
    B.push('oakDark', cylG(0.055, 0.075, top - bot, seg), mulM(M, trsM(px, (top + bot) / 2, 0)));
    B.push('gold', coneG(0.095, 0.40, 6), mulM(M, trsM(px, top + 0.20, 0)));
    B.push('gold', new THREE.OctahedronGeometry(0.085, 0), mulM(M, trsM(px, top + 0.44, 0)));
    bs.poles += 1; bs.poleTris += seg * 4;
    bs.finials += 1; bs.finialTris += 20;
  }
}

function addRoundTower(B, o) {
  const { x, z, baseY, r, h, roofH, flag, cols } = o;
  B.add('base', cylG(r + 0.42, r + 0.62, 1.3, 14), x, baseY + 0.65, z);
  B.add('stone', cylG(r * 0.97, r, h, 14), x, baseY + h / 2, z);
  B.add('trim', cylG(r + 0.5, r + 0.05, 0.85, 14), x, baseY + h - 0.55, z);
  // 3.5단계: 파라펫 돌림띠 바로 밑 그을음·음영 AO 밴드(soot) — 총안 아래 그늘이 성탑을 입체적으로 만든다
  B.add('soot', openCylG(r + 0.055, r + 0.02, 1.05, 14), x, baseY + h - 1.5, z);
  B.add('stone', cylG(r + 0.5, r + 0.5, 1.0, 14), x, baseY + h + 0.4, z);
  const nMt = Math.max(6, Math.round(2 * Math.PI * (r + 0.5) / 2.1));
  for (let i = 0; i < nMt; i++) {
    const a = (i / nMt) * Math.PI * 2 + 0.3;
    B.add('stone', boxG(0.95, 0.8, 0.5), x + Math.sin(a) * (r + 0.32), baseY + h + 1.25, z + Math.cos(a) * (r + 0.32), 0, a, 0);
  }
  B.add('slate', coneG(r + 0.4, roofH, 14), x, baseY + h + 0.9 + roofH / 2, z);
  B.add('gold', coneG(0.15, 0.7, 6), x, baseY + h + 0.9 + roofH + 0.32, z);
  // 석궁 구멍 + 따뜻한 창 (2단계: 십자 멀리온 격자 유리 쿼드)
  const a1 = o.winAngle ?? 0.9;
  B.add('dark', boxG(0.3, 1.1, 0.16), x + Math.sin(a1) * (r * 0.93), baseY + h * 0.6, z + Math.cos(a1) * (r * 0.93), 0, a1, 0);
  const a2 = a1 + 2.4;
  B.add('dark', boxG(0.5, 0.94, 0.14), x + Math.sin(a2) * (r * 0.92), baseY + h * 0.78, z + Math.cos(a2) * (r * 0.92), 0, a2, 0);
  B.push('winLit', winQuadG(0.36, 0.8, 2), trsM(x + Math.sin(a2) * (r * 0.92 + 0.075), baseY + h * 0.78, z + Math.cos(a2) * (r * 0.92 + 0.075), 0, a2, 0));
  if (flag) {
    // 3.5.1 왕실 고급 문장 배너 — 탑 지붕 위 깃대 + 크로스바 + 금빛 피니얼
    addRoyalBanner(B, { M: trsM(x + 0.72, baseY + h + 0.9 + roofH + 2.3, z), w: 1.35, h: 2.3, poleBot: -2.45 });
  }
  if (cols) cols.push({ x, z, r: r + 0.55 });
}

function addGatehouse(B, o, cols) {
  const { x, z, ry = 0, y0 = G, panelW, panelH, openW, springY, depth } = o;
  const Mh = trsM(x, y0, z, 0, ry, 0);
  B.push('stone', archPanelG(panelW, panelH, openW, springY, depth), Mh);
  B.push('trim', boxG(panelW + 0.5, 0.34, depth + 0.42), mulM(Mh, trsM(0, panelH + 0.17, 0)));
  const nM = Math.max(3, Math.floor(panelW / 2.1));
  for (let i = 0; i < nM; i++) {
    const lx = -panelW / 2 + (i + 0.5) * panelW / nM;
    for (const sz of [-1, 1]) B.push('stone', boxG(0.95, 0.82, 0.5), mulM(Mh, trsM(lx, panelH + 0.78, sz * (depth / 2 - 0.3))));
  }
  // 아치 쐐기돌(voussoir)
  for (let i = 0; i < 7; i++) {
    const a = Math.PI * (i + 0.5) / 7, rr = openW / 2 + 0.24;
    B.push('trim', boxG(0.46, 0.52, depth + 0.2), mulM(Mh, trsM(Math.cos(a) * rr, springY + Math.sin(a) * rr, 0, 0, 0, a - Math.PI / 2)));
  }
  // 아치 안쪽 좌우 기둥 띠
  for (const sx of [-1, 1]) B.push('trim', boxG(0.34, springY + 0.1, depth + 0.16), mulM(Mh, trsM(sx * (openW / 2 + 0.12), springY / 2 - 0.1, 0)));
  // 올려진 쇠창살(portcullis) — 아치 상단 그리드
  if (o.portcullis) {
    const topY = springY + 2.0;
    for (let i = -2; i <= 2; i++) B.push('iron', boxG(0.11, 2.5, 0.11), mulM(Mh, trsM(i * 0.95, springY + 0.65, 0)));
    for (const hy of [springY + 0.55, springY + 1.55]) B.push('iron', boxG(4.4, 0.12, 0.14), mulM(Mh, trsM(0, hy, 0)));
  }
  // 문루 위 깃대 + 배너
  if (o.banner) {
    // 3.5.1 왕실 고급 문장 배너 — 문루 지붕 위 깃대(다크 오크) + 황금 크로스바 + 금빛 창끝 피니얼
    addRoyalBanner(B, { M: mulM(Mh, trsM(0.8, panelH + 3.2, 0)), w: 1.5, h: 2.5, poleBot: -2.4 });
  }
  // 쌍탑
  for (const t of (o.towers || [])) {
    const lx = t.lx ?? 0, lz = t.lz ?? 0;
    const wx = x + lx * Math.cos(ry) + lz * Math.sin(ry);
    const wz = z - lx * Math.sin(ry) + lz * Math.cos(ry);
    addRoundTower(B, { x: wx, z: wz, baseY: y0, r: t.r, h: t.h, roofH: t.roofH, flag: t.flag, cols, winAngle: t.winAngle ?? (ry + 0.6) });
  }
}

function addDrawbridge(B, o) {
  const { cx, cz, ry, width, length, posts } = o;
  const Mh = trsM(cx, 0, cz, 0, ry, 0);
  const yD = 0.68;
  B.push('wood', boxG(width, 0.26, length), mulM(Mh, trsM(0, yD, 0)));
  for (const sx of [-1, 1]) B.push('wood', boxG(0.32, 0.5, length), mulM(Mh, trsM(sx * (width / 2 - 0.16), yD - 0.16, 0)));
  const nPl = Math.round(length / 1.6);
  for (let i = 0; i < nPl; i++) B.push('wood', boxG(width + 0.1, 0.1, 0.26), mulM(Mh, trsM(0, yD + 0.16, -length / 2 + (i + 0.5) * length / nPl)));
  // 양쪽 교두 쇠사슬 권양기
  for (const sx of posts) {
    B.push('stone', boxG(0.6, 1.0, 0.6), mulM(Mh, trsM(sx, 0.5, -length / 2 - 1.4)));
    B.push('wood', boxG(0.34, 2.6, 0.34), mulM(Mh, trsM(sx, 2.1, -length / 2 - 1.4)));
    B.push('iron', boxG(0.42, 0.2, 0.42), mulM(Mh, trsM(sx, 3.45, -length / 2 - 1.4)));
    const a = mulM(Mh, trsM(sx, 3.3, -length / 2 - 1.4)).elements;
    const b = mulM(Mh, trsM(sx * 0.82, 1.1, -length / 2 + 0.7)).elements;
    addBeam(B, 'iron', [a[12], a[13], a[14]], [b[12], b[13], b[14]], 0.09, 0.09);
  }
}

function buildFortifications(B, circles, boxColliders, glowSpots, out) {
  const halfS_out = Math.asin(3.0 / R_OUT), halfE_out = Math.asin(2.5 / R_OUT);
  const halfS_in = Math.asin(3.0 / R_IN), halfE_in = Math.asin(2.5 / R_IN);
  const arcsOut = [[halfS_out, Math.PI / 2 - halfE_out], [Math.PI / 2 + halfE_out, Math.PI * 2 - halfS_out]];
  const arcsIn = [[halfS_in, Math.PI / 2 - halfE_in], [Math.PI / 2 + halfE_in, Math.PI * 2 - halfS_in]];

  // ① 외성벽 (낮음 · 기단 경사면 · 총안)
  const oOut = R_OUT + T_OUT / 2, oIn = R_OUT - T_OUT / 2, yOut = G + H_OUT;
  // ② 내성벽 (더 높음 · 조밀한 탑)
  const iOut = R_IN + T_IN / 2, iIn = R_IN - T_IN / 2, yIn = G + H_IN;
  for (const [A, set] of [
    [arcsOut, { rIn: oIn, rOut: oOut, y0: G, y1: yOut, glacis: true }],
    [arcsIn, { rIn: iIn, rOut: iOut, y0: G, y1: yIn, glacis: false }]
  ]) {
    for (const [a0, a1] of A) {
      B.push('stone', ringWallG(set.rIn, set.rOut, set.y0, set.y1, a0, a1, 88));
      B.push('trim', ringWallG(set.rIn - 0.06, set.rOut + 0.1, set.y1 - 0.42, set.y1 - 0.12, a0, a1, 88));
      // 3.5단계: 상단 돌림띠·총안 길쮽 밑 그을음·음영 AO 밴드(soot)
      B.push('soot', ringWallG(set.rIn - 0.025, set.rOut + 0.035, set.y1 - 1.18, set.y1 - 0.42, a0, a1, 88));
      addCrenels(B, set.rOut - 0.32, set.y1, a0, a1);
      if (set.glacis) {
        B.push('base', slopeBandG(set.rOut + D.outerWall.glacis.baseOffsetM + 0.4, set.rOut + 0.02, G - 1.7, G + D.outerWall.glacis.heightM, a0, a1, 88));
      }
    }
  }
  // ③ 탑 — 데이터 좌표 그대로 (외성 8기 · 내성 12기)
  for (const t of D.outerWall.towers) {
    addRoundTower(B, { x: t.pos[0], z: t.pos[1], baseY: G, r: t.radiusM, h: t.heightM, roofH: 5.2, flag: (Math.abs(t.angleDeg - 90) < 1 || Math.abs(t.angleDeg - 270) < 1), cols: circles, winAngle: (t.angleDeg * Math.PI / 180) });
  }
  for (const t of D.innerWall.towers) {
    addRoundTower(B, { x: t.pos[0], z: t.pos[1], baseY: G, r: t.radiusM, h: t.heightM, roofH: 6.2, flag: false, cols: circles, winAngle: (t.angleDeg * Math.PI / 180) });
  }

  // ④ 문루 4기 (남 · 동 외성/내성)
  addGatehouse(B, { x: 0, z: R_OUT, ry: 0, y0: G, panelW: 12.0, panelH: 11.0, openW: 6.0, springY: 5.8, depth: 4.4, portcullis: true, banner: true,
    towers: [{ lx: -7.2, r: 3.4, h: 14.5, roofH: 4.8 }, { lx: 7.2, r: 3.4, h: 14.5, roofH: 4.8, flag: true }] }, circles);
  addGatehouse(B, { x: 0, z: R_IN, ry: 0, y0: G, panelW: 13.6, panelH: 13.0, openW: 6.0, springY: 6.4, depth: 4.8, portcullis: true, banner: true,
    towers: [{ lx: -8.1, r: 3.8, h: 18.0, roofH: 5.6, flag: true }, { lx: 8.1, r: 3.8, h: 18.0, roofH: 5.6 }] }, circles);
  addGatehouse(B, { x: R_OUT, z: 0, ry: Math.PI / 2, y0: G, panelW: 11.0, panelH: 10.5, openW: 5.0, springY: 5.2, depth: 4.0, portcullis: true,
    towers: [{ lx: -6.5, r: 3.3, h: 13.8, roofH: 4.6 }, { lx: 6.5, r: 3.3, h: 13.8, roofH: 4.6, flag: true }] }, circles);
  addGatehouse(B, { x: R_IN, z: 0, ry: Math.PI / 2, y0: G, panelW: 12.0, panelH: 12.5, openW: 5.0, springY: 5.8, depth: 4.4,
    towers: [{ lx: -7.2, r: 3.6, h: 17.0, roofH: 5.4 }, { lx: 7.2, r: 3.6, h: 17.0, roofH: 5.4 }] }, circles);

  // ⑤ 바비칸(성문 앞 전초 쌍탑 요새) — 해자 바깥 남쪽 (0, 89.5)
  const bc = D.moat.barbican;
  addGatehouse(B, { x: bc.pos[0], z: bc.pos[1], ry: 0, y0: G, panelW: 11.0, panelH: 9.4, openW: bc.gatePassageWidthM, springY: 5.6, depth: 3.0, portcullis: true, banner: true,
    towers: bc.twinTowers.map((t, i) => ({ lx: t.pos[0], r: t.radiusM, h: t.heightM, roofH: 4.4, flag: i === 1 })) }, circles);
  // 바비칸 앞 전초 낮은 방벽 (양 옆 전개)
  for (const sx of [-1, 1]) {
    B.add('stone', boxG(5.0, 3.4, 1.2), sx * 9.6, G + 1.7, bc.pos[1] + 0.4, 0, sx * 0.22, 0);
    B.add('trim', boxG(5.2, 0.3, 1.5), sx * 9.6, G + 3.5, bc.pos[1] + 0.4, 0, sx * 0.22, 0);
    for (let i = 0; i < 2; i++) B.add('stone', boxG(0.9, 0.75, 0.5), sx * (8.0 + i * 1.6), G + 4.0, bc.pos[1] + 0.4 - sx * (i * 0.35), 0, sx * 0.22, 0);
  }

  // ⑥ 도개교 2기 (남 · 동) — 해자(74..84) 가로지름 + 12.6m
  addDrawbridge(B, { cx: 0, cz: 79.0, ry: 0, width: 6.0, length: 12.6, posts: [-3.5, 3.5] });
  addDrawbridge(B, { cx: 79.0, cz: 0, ry: Math.PI / 2, width: 5.0, length: 12.6, posts: [-2.9, 2.9] });

  // ⑦ 츠빙거 회랑 — 잔디 완충 회랑 (내성벽~외성벽 사이 · 가운데 순찰 포석로는 buildZwingerDetail 이 담당)
  B.push('grassPatch', ringWallG(iOut + 0.1, oIn - 0.1, G + 0.005, G + 0.05, 0.02, Math.PI * 2 - 0.02, 60));
}

/* ═════════════════════════════════════════════════════════════════════════════
   7-b0. 3.4.0 — 성벽 순찰로(allure) 석재 계단 4곳 (백회암 · 지면에 묻은 속 찬 디딤판 + 안쪽 난간 + 기초 옹벽 + 새기둥)
   · 위치·치수는 WALL_STAIRS/WALL_WALK 한 표만 읽는다 (groundHeight·blocked 와 같은 기준)
   · 새 머티리얼 0 · 드로우콜 0 (기존 trim/base 배치에 병합) · 계단당 36~40단
   ═════════════════════════════════════════════════════════════════════════════ */
function buildWallWalkStairs(B, out) {
  const SINK = 0.45;                       // 계단 속을 땅에 0.45m 묻어 공중 부양 0
  const PAR_T = 0.36, PAR_H = 0.90, COP_W = 0.46, COP_T = 0.14;
  const list = [];
  for (const s of WALL_STAIRS) {
    const w = WALL_WALK[s.wall];
    const W = s.width, rIn = w.rIn, rC = rIn - W / 2, rPara = rIn - W + 0.18;
    const baseY = G, topY = w.topY, rise = (topY - baseY) / s.steps;
    const dth = wrapAngle(s.thTop - s.thBottom);
    const tread = Math.abs(dth) * rC / s.steps;
    const ryOf = (th) => th - Math.PI / 2;    // 박스 로컬 X = 방사 방향(폭 W) · 로컬 Z = 접선 방향(디딤면)
    for (let i = 0; i < s.steps; i++) {
      const th = s.thBottom + dth * (i + 0.5) / s.steps;
      const sn = Math.sin(th), cs = Math.cos(th);
      const yTop = baseY + (i + 1) * rise;
      // ① 디딤판 — 지면 아래까지 속 찬 석재 블록
      const hStep = yTop - (baseY - SINK);
      B.add('trim', boxG(W, hStep, tread + 0.035), sn * rC, baseY - SINK + hStep / 2, cs * rC, 0, ryOf(th), 0);
      // ② 안쪽 난간(계단식 석재 파라펫 + 코핑) — 발판 위 0.9m
      const hPar = (yTop + PAR_H) - (baseY - SINK);
      B.add('trim', boxG(PAR_T, hPar, tread + 0.035), sn * rPara, baseY - SINK + hPar / 2, cs * rPara, 0, ryOf(th), 0);
      B.add('trim', boxG(COP_W, COP_T, tread + 0.05), sn * rPara, yTop + PAR_H + COP_T / 2, cs * rPara, 0, ryOf(th), 0);
      // ③ 기초 옹벽(받침 기단) — 안쪽으로 0.12m 내민 base 1단, 지면에 0.1m 드러남
      B.add('base', boxG(W + 0.12, 0.55, tread + 0.035), sn * (rC - 0.06), baseY - SINK + 0.275, cs * (rC - 0.06), 0, ryOf(th), 0);
    }
    // ④ 밑·꼭대기 새기둥 (0.6m 방형 · 난간보다 추 0.25m)
    {
      const thB = s.thBottom, thT = s.thTop;
      B.add('base', boxG(0.6, 1.4, 0.6), Math.sin(thB) * rPara, baseY - SINK + 0.7, Math.cos(thB) * rPara, 0, ryOf(thB), 0);
      B.add('trim', boxG(0.72, 0.16, 0.72), Math.sin(thB) * rPara, baseY - SINK + 1.48, Math.cos(thB) * rPara, 0, ryOf(thB), 0);
      B.add('base', boxG(0.6, 1.5, 0.6), Math.sin(thT) * rPara, topY - SINK + 0.75, Math.cos(thT) * rPara, 0, ryOf(thT), 0);
      B.add('trim', boxG(0.72, 0.16, 0.72), Math.sin(thT) * rPara, topY - SINK + 1.58, Math.cos(thT) * rPara, 0, ryOf(thT), 0);
    }
    list.push({
      id: s.id, wall: s.wall, bay: s.bay, width: W, steps: s.steps,
      thBottomDeg: +(s.thBottom / DEG).toFixed(2), thTopDeg: +(s.thTop / DEG).toFixed(2),
      rIn: +rIn.toFixed(2), innerEdgeR: +(rIn - W).toFixed(2), rOuterEdge: rIn, rCenter: +rC.toFixed(2),
      baseY: +baseY.toFixed(2), topY: +topY.toFixed(2), runM: +(Math.abs(dth) * rC).toFixed(2),
      slopeDeg: +(Math.atan2(topY - baseY, Math.abs(dth) * rC) * 180 / Math.PI).toFixed(2),
      riseM: +rise.toFixed(3), treadM: +tread.toFixed(3),
      bottom: { x: +(Math.sin(s.thBottom) * rC).toFixed(2), z: +(Math.cos(s.thBottom) * rC).toFixed(2) },
      top: { x: +(Math.sin(s.thTop) * rC).toFixed(2), z: +(Math.cos(s.thTop) * rC).toFixed(2) }
    });
  }
  out.wallStairs = list;
}

/* ═════════════════════════════════════════════════════════════════════════════
   7-b. 2단계 — 츠빙거(Zwinger) 수비 회랑 디테일
   순찰 포석로 링 · 수비대 막사 천막 8동 · 모서리 화로 8기 · 깃발 · 과녁 · 바비칸~내성문 통행 흔적
   ═════════════════════════════════════════════════════════════════════════════ */
function buildZwingerDetail(B, circles, glowSpots, poolSpots, out) {
  const RZ = D.zwinger.centerRadiusM; // 59.1
  const GZ = G + 0.065;                 // 잔디 회랑 상단 높이(0.50) + 여유
  // ① 순찰 포석로 링(r 57.2~61.0) — 남/동 성문 통로만 비우고 4개 호(弧)
  const gapS = 0.072, gapE = 0.056, eps = 0.014;
  const arcs = [
    [gapS + eps, Math.PI / 2 - gapE - eps], [Math.PI / 2 + gapE + eps, Math.PI - gapS - eps],
    [Math.PI + gapS + eps, Math.PI * 1.5 - gapE - eps], [Math.PI * 1.5 + gapE + eps, Math.PI * 2 - gapS - eps]
  ];
  for (const [a0, a1] of arcs) {
    B.push('paving', ringFlatG(RZ - 1.9, RZ + 1.9, GZ, a0, a1, 30));
    // 호 양끝 마무리 연석
    for (const th of [a0, a1]) for (const rr of [RZ - 1.9, RZ + 1.9]) {
      B.add('trim', boxG(0.5, 0.26, 0.34), Math.sin(th) * rr, GZ + 0.05, Math.cos(th) * rr, 0, th, 0);
    }
  }
  // ② 수비대 막사 천막 8동 (안쪽 띠 4 + 바깥쪽 띠 4) + 막사 앞 보급품
  const tents = [
    [55, 54.2, 'clothCream'], [125, 54.2, 'clothStripeRed'], [205, 54.2, 'clothCream'], [295, 54.2, 'clothStripeBlue'],
    [48, 63.9, 'clothStripeBlue'], [122, 63.9, 'clothCream'], [222, 63.9, 'clothStripeRed'], [335, 63.9, 'clothCream']
  ];
  tents.forEach(([deg, rr, cloth], i) => {
    const th = deg * Math.PI / 180, x = Math.sin(th) * rr, z = Math.cos(th) * rr, outer = rr > RZ;
    addTent(B, { x, z, ry: th + (outer ? Math.PI : 0), w: 3.0, d: 3.5, h: 2.15, cloth, seed: 700 + i * 3.7, baseY: GZ - 0.02 });
    circles.push({ x, z, r: 1.85 });
    out.tents += 1;
    const side = (outer ? -1 : 1) * 2.6, tx = x + Math.sin(th) * side, tz = z + Math.cos(th) * side;
    if (i % 2 === 0) { addBarrel(B, tx + 0.55, GZ - 0.02, tz, 1); addBarrel(B, tx + 0.95, GZ - 0.02, tz + 0.45, 0.85); }
    else { addCrate(B, tx, GZ - 0.02, tz, 0.78, 0.62, 0.78, th); addCrate(B, tx + 0.2, GZ + 0.6, tz, 0.56, 0.46, 0.56, th + 0.4); }
  });
  // ③ 모서리 화로 8기 (순찰로 바깥 테두리 r 62.0)
  for (const deg of [20, 70, 110, 160, 200, 250, 290, 340]) {
    const th = deg * Math.PI / 180, rr = 62.0, x = Math.sin(th) * rr, z = Math.cos(th) * rr;
    addBrazier(B, x, GZ - 0.02, z, glowSpots, 1.0);
    circles.push({ x, z, r: 0.6 });
    poolSpots.push([x, GZ + 0.045, z, 3.0]);
    out.braziers += 1;
  }
  // ④ 깃발 기둥 6기 (성문 통로 양쪽 + 서·북 회랑)
  for (const deg of [9, 81, 99, 171, 189, 351]) {
    const th = deg * Math.PI / 180, rr = 63.7, x = Math.sin(th) * rr, z = Math.cos(th) * rr;
    addRoyalBanner(B, { M: trsM(x + Math.sin(th) * 0.68, GZ + 4.3, z + Math.cos(th) * 0.68, 0, th - Math.PI / 2, 0), w: 1.3, h: 2.15, poleX: -0.68, poleBot: -4.32, poleSeg: 6 });
    circles.push({ x, z, r: 0.32 });
  }
  // ⑤ 짚 과녁 2개 (활터)
  for (const deg of [96, 264]) {
    const th = deg * Math.PI / 180, rr = 53.4, x = Math.sin(th) * rr, z = Math.cos(th) * rr;
    const ry = th + Math.PI; // 통행로 쪽을 바라보게
    const M = trsM(x, GZ - 0.02, z, 0, ry, 0);
    const P = (key, geo, lx, ly, lz, rx = 0, ry2 = 0, rz = 0) => B.push(key, geo, mulM(M, trsM(lx, ly, lz, rx, ry2, rz)));
    for (const sx of [-1, 1]) P('wood', boxG(0.09, 1.55, 0.09), sx * 0.42, 0.78, -0.18, 0.16, 0, -sx * 0.1);
    P('wood', boxG(1.0, 0.08, 0.08), 0, 1.38, 0);
    P('thatch', cylG(0.56, 0.56, 0.24, 16), 0, 1.35, 0.02, Math.PI / 2, 0, 0);
    P('clothCream', cylG(0.34, 0.34, 0.03, 14), 0, 1.35, 0.145, Math.PI / 2, 0, 0);
    P('clothRed', cylG(0.18, 0.18, 0.03, 12), 0, 1.35, 0.16, Math.PI / 2, 0, 0);
    P('gold', cylG(0.06, 0.06, 0.03, 8), 0, 1.35, 0.175, Math.PI / 2, 0, 0);
    circles.push({ x, z, r: 0.7 });
  }
  // ⑥ 바비칸~내성문 통행 흔적 — 남·동 통로 수레바퀴 자국 4줄은 3.7.1 부터 addRibbon('dirt') 리본 대신
  //    지형 스플랫(applyGroundSplat · DIRT_RUTS)이 잔디 링 위에 직접 그린다 (직사각 테이프·칼선 0)
  // 통로 입구 말목 차단봉 (통행을 막지 않게 도로 가장자리만)
  for (const [ax, az, bx, bz] of [[-3.55, 63.0, -3.55, 65.6], [3.55, 63.0, 3.55, 65.6], [63.0, -3.0, 65.6, -3.0], [63.0, 3.0, 65.6, 3.0]]) {
    addLogFence(B, [[ax, az], [bx, bz]], { groundY: () => GZ, h: 0.9, r: 0.09, span: 1.3 });
  }
}

/* ═════════════════════════════════════════════════════════════════════════════
   8. 절벽 위 내성 성채 (바위 기단 + 성벽 + 망루 4기 + 천수각 + 석조 계단)
   ═════════════════════════════════════════════════════════════════════════════ */
/* 3.3단계: 성채 옹벽(둔턱) 기울기 — 기슭 바깥으로만 워프(≥1.0) · t=0 기슭, t=1 상단. buildCitadelSkirt 와 stats 가 같이 읽는다 */
const MOUND_BAND = Object.freeze({ rBot: 22.6, rTop: 16.25, yBot: G - 0.35, yTop: CIT_TOP - 0.02, gap: 0.10, seg: 96 });
function citadelSkirtWarp(th, t) {
  return 1 + (0.10 + 0.05 * Math.sin(th * 3 + 0.7) + 0.03 * Math.sin(th * 7 + 2.1) + 0.02 * Math.sin(th * 11 + 4.0)) * (1 - t) * (1 - t);
}

function buildCitadelSkirt(B) {
  // 절벽 기슭 석조 옹벽(경사면) — 내성 흙·바위 언덕(dc 14.4~21.5)을 감싸는 큰 석축 기단. 남쪽(θ=0 ±0.26rad)은 석조 계단 통로.
  // 2단계: 계단 통로(±0.10rad ≈ 계단 폭 3.5m)만 남기고 옹벽을 닫는다. 워프는 바깥으로만(≥1.02) → 기슭은 항상 지면에 묻힘.
  // 3.3단계: 옹벽 메시를 전용 'mound' 재질(잔디·흙 혼합 PBR + 월드좌표 블렌드 셰이더)로 — 지오메트리·워프·좌표는 그대로, 재질만 교체(드로우콜 +1)
  const gap = MOUND_BAND.gap;
  const arcs = [[gap, Math.PI * 2 - gap]];
  const MC = trsM(CIT_X, 0, CIT_Z);
  const warp = citadelSkirtWarp;
  for (const [a0, a1] of arcs) {
    B.push('mound', slopeBandG(MOUND_BAND.rBot, MOUND_BAND.rTop, MOUND_BAND.yBot, MOUND_BAND.yTop, a0, a1, MOUND_BAND.seg, warp), MC);
    B.push('trim', ringWallG(16.0, 16.7, CIT_TOP - 0.55, CIT_TOP - 0.05, a0, a1, 72), MC);
  }
  // 기슭 바위 덩어리 (절차 이코사헤드론) — 옹벽 밖 둘레에 자연 암반
  const rocks = [
    [-19.5, -21.0, 2.3, 1.5], [-20.5, -27.0, 1.8, 1.2], [-17.0, -14.5, 1.6, 1.1], [18.8, -19.5, 2.1, 1.4],
    [20.5, -28.5, 2.5, 1.6], [16.5, -12.5, 1.5, 1.0], [-13.0, -50.5, 2.0, 1.3], [13.5, -51.0, 2.2, 1.4],
    [-24.5, -34.0, 1.9, 1.2], [24.0, -35.5, 2.0, 1.3], [-9.5, -12.5, 1.2, 0.8], [9.8, -12.8, 1.3, 0.9]
  ];
  for (const [rx, rz, rr, rh] of rocks) {
    const g = new THREE.IcosahedronGeometry(rr, 1);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const n = 0.78 + 0.42 * hash2i(Math.round(x * 13), Math.round(z * 13 + y * 7), 991);
      pos.setXYZ(i, x * n, y * n * rh / rr, z * n);
    }
    g.computeVertexNormals();
    const y = terrainHeight(rx, rz);
    B.push('rock', g, trsM(rx, Math.max(y, 0.4) + rh * 0.35, rz));
  }
}

/* 3.3.1단계: 내성 본관(천수각) 왕도 대문 — 백회암 아치 문틀 + 다크 오크 양여닫이 아치 문짝 + 금빛 왕관 문장·징·문고리 + 석재 계단 2단 + 벽부 등롱 2기
   IMG_3646(영웅이 마주한 본관 정면 벽) 중앙 바닥에 설치. 문틀 앞면은 기단 앞면(z=-31.55)에 밀착하고 0.62m 돌출, 문짝은 문틀 안 0.16m 들어간다.
   문틀·계단 모두 바닥(yG) 아래로 0.1~1m 묻어 고정(공중 부양 0) · 본관 기존 벽/창문(±3.3 · y 14.05 이상)/배너와 x 범위가 겹치지 않는다 */
function addKeepRoyalDoor(B, o, glowSpots, poolSpots, out) {
  const { kx, kz, kd } = o;
  const yG = CIT_TOP;                         // 8.5 내성 상단 포석 마당
  const zWall = kz + kd / 2;                  // -32.0 본관 정면 벽
  const zPl = zWall + 0.45;                   // -31.55 기단 앞면
  const PW = 4.9, PH = 6.3, OW = 3.3, SY = 3.7, DP = 0.62;   // 문틀 폭·높이 · 아치 열폭 · 스프링 높이 · 돌출 깊이
  const zFace = zPl + DP;                     // -30.93 문틀 앞면
  // ① 백회암 아치 문틀 (기단 앞면 밀착 · 아래 1m 는 땅에 묻힘)
  B.push('trim', archPanelG(PW, PH, OW, SY, DP), trsM(kx, yG, zPl + DP / 2));
  // ② 아치 볼트 링 · 좌우 문설주 · 주두 · 기초돌
  B.add('trim', new THREE.TorusGeometry(OW / 2 + 0.14, 0.13, 6, 22, Math.PI), kx, yG + SY, zFace - 0.05);
  for (const sx of [-1, 1]) {
    B.add('trim', boxG(0.28, SY, 0.24), kx + sx * (OW / 2 + 0.14), yG + SY / 2, zFace - 0.06);
    B.add('trim', boxG(0.46, 0.42, 0.36), kx + sx * (OW / 2 + 0.14), yG + 0.21, zFace - 0.02);
    B.add('trim', boxG(0.44, 0.26, 0.34), kx + sx * (OW / 2 + 0.14), yG + SY - 0.13, zFace - 0.03);
  }
  // ③ 주두석(아치 꼭대기 쐐기돌) + 금빛 왕관 문장
  const crownY = yG + SY + OW / 2;            // 13.85 아치 크라운
  B.add('trim', boxG(0.58, 0.8, 0.56), kx, crownY + 0.28, zFace - 0.06);
  B.add('gold', new THREE.TorusGeometry(0.19, 0.028, 5, 14), kx, crownY + 0.3, zFace + 0.22);
  B.add('gold', boxG(0.26, 0.06, 0.05), kx, crownY + 0.19, zFace + 0.22);
  for (const [ox, h, rz] of [[-0.09, 0.13, -0.32], [0, 0.17, 0], [0.09, 0.13, 0.32]]) B.add('gold', boxG(0.05, h, 0.05), kx + ox, crownY + 0.3, zFace + 0.22, 0, 0, rz);
  // ④ 다크 오크 양여닫이 아치 문짝 (문틀 안 0.16m 들어가 · 아치 상단까지 꽉 참)
  const thr = yG + 0.68;                      // 9.18 문지방 상단 (계단 2단 위)
  const cy = (yG + SY) - thr;                 // 3.02 아치 중심 (문짝 로컬 y)
  const rr = OW / 2 - 0.01;                   // 1.64
  const gap = 0.025;                          // 가운데 맞물림 틈
  const zLeaf = zFace - 0.16 - 0.07;          // -31.16 문짝 중심 z (앞면 -31.09)
  const zF = zLeaf + 0.07;                    // 문짝 앞면
  const studs = [];
  for (const side of [-1, 1]) {
    const sh = new THREE.Shape(); const xIn = side * gap, xOut = side * rr;
    const hIn = Math.sqrt(rr * rr - gap * gap);
    const aIn = side > 0 ? Math.atan2(hIn, gap) : Math.PI - Math.atan2(hIn, gap);
    const aOut = side > 0 ? 0 : Math.PI;
    sh.moveTo(xOut, 0); sh.lineTo(xIn, 0); sh.lineTo(xIn, cy + hIn);
    sh.absarc(0, cy, rr, aIn, aOut, side > 0);
    sh.lineTo(xOut, 0); sh.closePath();
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.14, bevelEnabled: false, curveSegments: 6 });
    g.translate(0, 0, -0.07);
    B.push('oakDark', g, trsM(kx, thr, zLeaf));
    // 청철 가로 띠(경첩줄) 3줄
    for (const [ly, w, cx] of [[0.72, 1.36, 0.92], [1.95, 1.42, 0.90], [3.0, 1.32, 0.88]]) B.add('iron', boxG(w, 0.16, 0.05), kx + side * cx, thr + ly, zF + 0.025);
    // 금빛 장식 징 — 다이아몬드 4열×5행
    for (const lx of [0.2, 0.52, 0.86, 1.2]) for (const ly of [0.4, 1.0, 1.52, 2.34, 2.7]) {
      B.add('gold', boxG(0.085, 0.085, 0.05), kx + side * lx, thr + ly, zF + 0.025, 0, 0, Math.PI / 4);
      studs.push([side * lx, ly]);
    }
    // 금빛 소형 문고리
    B.add('gold', new THREE.TorusGeometry(0.17, 0.03, 5, 12), kx + side * 0.3, thr + 1.83, zF + 0.03);
    B.add('gold', boxG(0.12, 0.12, 0.07), kx + side * 0.3, thr + 1.98, zF + 0.035);
  }
  // ⑤ 문지방 · 석재 계단 2단 (바닥에 0.02~0.1m 묻어 고정)
  B.add('base', boxG(OW + 0.1, 0.3, 0.36), kx, thr - 0.15, zLeaf);
  B.add('base', boxG(5.9, 0.36, 0.82), kx, yG + 0.16, zFace + 0.39);           // 1단: 상면 8.84
  B.add('base', boxG(5.1, 0.34, 0.5), kx, yG + 0.51, zFace + 0.24);            // 2단: 상면 9.18
  B.add('trim', boxG(5.92, 0.07, 0.1), kx, yG + 0.31, zFace + 0.75);           // 1단 월귀돌
  B.add('trim', boxG(5.12, 0.07, 0.1), kx, yG + 0.66, zFace + 0.45);           // 2단 월귀돌
  // ⑥ 양옆 벽부 등롱 2기 (호박빛 글로우 + 바닥 빛풀)
  const lanterns = [];
  for (const sx of [-1, 1]) {
    const [ex, ez] = addWallLantern(B, kx + sx * 2.95, yG + 3.05, zWall, 0, 1, glowSpots);
    poolSpots.push([ex, yG + 0.09, ez, 2.4]); lanterns.push([+ex.toFixed(2), +ez.toFixed(2)]);
  }
  // ⑦ 통행 충돌 (계단·문틀 앞까지) — 영웅이 계단을 뚫고 못 들어가게
  o.boxColliders.push({ x1: kx - 3.0, x2: kx + 3.0, z1: zPl - 0.05, z2: zFace + 0.82 });
  out.keepDoor = {
    installed: true, archW: OW, portalW: PW, portalH: PH, springY: SY, crownY: +crownY.toFixed(2),
    leafCount: 2, studs: studs.length, knockers: 2, steps: 2, stepTopY: [yG + 0.34, thr].map((v) => +v.toFixed(2)),
    lanterns: 2, lanternPos: lanterns, collider: true, poiId: 'keepDoor', zFace: +zFace.toFixed(2), zWall: +zWall.toFixed(2)
  };
}

function buildCitadel(B, circles, boxColliders, out, glowSpots, poolSpots) {
  buildCitadelSkirt(B);
  B.push('paving', circleG(14.3, 36), trsM(CIT_X, CIT_TOP + 0.03, CIT_Z)); // 내성 상단 포석 마당
  // 2단계: 성채 남문 아치 통로 바닥 석판 (포석 원판 바깥~문루 안쪽 틈새 막음)
  B.add('paving', boxG(4.6, 0.14, 1.7), 0, CIT_TOP - 0.04, -20.05);
  B.add('trim', boxG(0.24, 0.2, 1.7), -2.35, CIT_TOP - 0.02, -20.05);
  B.add('trim', boxG(0.24, 0.2, 1.7), 2.35, CIT_TOP - 0.02, -20.05);
  const baseY = CIT_TOP - 0.15; // 8.35
  const wallR = CIT.wallRadiusM;  // 15
  const halfGate = Math.asin(2.4 / wallR);
  const arcs = [[halfGate, Math.PI * 2 - halfGate]];
  const y1 = baseY + CIT.wallHeightM; // 24.35
  const MC = trsM(CIT_X, 0, CIT_Z);
  for (const [a0, a1] of arcs) {
    B.push('stone', ringWallG(wallR - 1.3, wallR + 1.3, baseY, y1, a0, a1, 56), MC);
    B.push('trim', ringWallG(wallR - 1.36, wallR + 1.38, y1 - 0.42, y1 - 0.12, a0, a1, 56), MC);
    // 3.5단계: 성채 성벽 상단 그을음·음영 AO 밴드
    B.push('soot', ringWallG(wallR - 1.325, wallR + 1.335, y1 - 1.18, y1 - 0.42, a0, a1, 56), MC);
    addCrenels(B, wallR + 1.0, y1, a0, a1, { w: 0.85, h: 0.8, d: 0.5, gap: 1.0, cx: CIT_X, cz: CIT_Z });
  }
  // 망루 4기 (데이터 좌표)
  for (const t of CIT.watchtowers) {
    addRoundTower(B, { x: t.pos[0], z: t.pos[1], baseY, r: t.radiusM, h: t.heightM, roofH: 5.4, flag: t.id.endsWith('nw') || t.id.endsWith('ne'), cols: circles, winAngle: 0.4 });
  }
  // 성채 문루 (남쪽 · 계단 꼭대기)
  addGatehouse(B, { x: 0, z: CIT.gatePos[1], ry: 0, y0: baseY, panelW: 7.4, panelH: 10.5, openW: 4.2, springY: 5.0, depth: 2.9, banner: true,
    towers: [{ lx: -4.6, r: 1.7, h: 13.5, roofH: 3.2 }, { lx: 4.6, r: 1.7, h: 13.5, roofH: 3.2 }] }, circles);
  // 천수각 (Keep) — 성채 중심 북쪽 (0,-37)
  const kx = CIT.keepPos[0], kz = CIT.keepPos[1];
  const kw = CIT.keepFootprintM[0], kd = CIT.keepFootprintM[1];
  const kb = baseY, kh = 25.0, kTop = kb + kh;
  B.push('base', boxG(kw + 0.9, 1.8, kd + 0.9), trsM(kx, kb + 0.9, kz));
  B.push('stone', boxG(kw, kh, kd), trsM(kx, kb + kh / 2, kz));
  B.push('trim', boxG(kw + 0.4, 0.42, kd + 0.4), trsM(kx, kb + 11.4, kz));
  B.push('trim', boxG(kw + 0.5, 0.46, kd + 0.5), trsM(kx, kTop + 0.3, kz));
  // 3.5단계: 천수각 상단 파라펫·중간 돌림띠 밑 그을음·음영 AO 밴드
  B.push('soot', boxG(kw + 0.1, 1.15, kd + 0.1), trsM(kx, kTop - 0.525, kz));
  B.push('soot', boxG(kw + 0.08, 0.85, kd + 0.08), trsM(kx, kb + 10.75, kz));
  // 상단 총안 (4면)
  for (const sz of [-1, 1]) for (let i = 0; i < 6; i++) B.push('stone', boxG(1.0, 0.85, 0.5), trsM(kx - kw / 2 + 0.7 + i * (kw - 1.4) / 5, kTop + 0.95, kz + sz * (kd / 2 - 0.3)));
  for (const sx of [-1, 1]) for (let i = 0; i < 5; i++) B.push('stone', boxG(0.5, 0.85, 1.0), trsM(kx + sx * (kw / 2 - 0.3), kTop + 0.95, kz - kd / 2 + 0.7 + i * (kd - 1.4) / 4));
  // 4모서리 소탑 + 원뿔 지붕
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const tx = kx + sx * (kw / 2 - 0.3), tz = kz + sz * (kd / 2 - 0.3);
    B.add('stone', cylG(1.3, 1.5, kh + 3.0, 10), tx, kb + (kh + 3.0) / 2, tz);
    B.add('trim', cylG(1.62, 1.5, 0.5, 10), tx, kb + kh + 2.9, tz);
    B.add('slate', coneG(1.85, 4.4, 10), tx, kb + kh + 3.2 + 2.2, tz);
    B.add('gold', coneG(0.12, 0.6, 6), tx, kb + kh + 3.2 + 4.4 + 0.2, tz);
  }
  // 창 (앞·옆면 호박빛) + 배너 — 2단계: 십자 멀리온 격자 유리 쿼드
  for (const [fy, n] of [[6.5, 2], [13.5, 3], [19.5, 2]]) {
    for (let i = 0; i < n; i++) {
      const lx = (i - (n - 1) / 2) * (kw * 0.55);
      B.push('dark', boxG(0.86, 1.6, 0.12), trsM(kx + lx, kb + fy, kz + kd / 2 + 0.03));
      B.push('winLit', winQuadG(0.66, 1.4, (Math.round(fy) + i) % 3), trsM(kx + lx, kb + fy, kz + kd / 2 + 0.10));
      B.push('trim', boxG(0.8, 0.12, 0.22), trsM(kx + lx, kb + fy - 0.76, kz + kd / 2 + 0.09));
      B.push('dark', boxG(0.12, 1.6, 0.86), trsM(kx + kw / 2 + 0.03, kb + fy, kz + (i - (n - 1) / 2) * (kd * 0.5)));
      B.push('winLit', winQuadG(0.66, 1.4, (Math.round(fy) + i + 1) % 3), trsM(kx + kw / 2 + 0.10, kb + fy, kz + (i - (n - 1) / 2) * (kd * 0.5), 0, Math.PI / 2, 0));
    }
  }
  // 3.5.1 천수각 대형 왕실 배너 — 8×9 세그먼트 천 · 벽부 다크 오크 깃대 + 황금 크로스바·피니얼
  addRoyalBanner(B, { M: trsM(kx, kb + 15.2, kz + kd / 2 + 0.16), w: 3.0, h: 5.4, poleBot: -3.6, poleTop: 3.10 });
  // 성채 문 위 배너
  boxColliders.push({ x1: kx - kw / 2 - 0.5, x2: kx + kw / 2 + 0.5, z1: kz - kd / 2 - 0.5, z2: kz + kd / 2 + 0.5 });
  // 3.3.1단계: 본관(천수각) 정면 중앙 바닥의 왕도 대문
  addKeepRoyalDoor(B, { kx, kz, kd, boxColliders }, glowSpots, poolSpots, out);
  out.keepTop = kTop + 7.8;

  // 석조 계단 — 문루(8.5) → 시가지(0.45), z −19.6 … −10.4
  const NSTEP = 15, z0 = -19.6, z1 = -10.4, dz = (z1 - z0) / NSTEP, dh = (CIT_TOP - G) / NSTEP;
  addBeam(B, 'base', [0, CIT_TOP - 1.0, z0 - 0.25], [0, G - 0.95, z1 + 0.25], 11.2, 1.5); // 계단 밑 석조 경사로(옹벽 빈틈 덮개)
  for (let i = 0; i < NSTEP; i++) {
    const yTop = CIT_TOP - i * dh, zc = z0 + (i + 0.5) * dz;
    B.add('trim', boxG(3.5, 0.62, Math.abs(dz) + 0.06), 0, yTop - 0.31, zc);
  }
  // 계단 양쪽 낮은 난간 + 경사 측벽(옹벽 빈틈 덮개)
  for (const sx of [-1, 1]) {
    addBeam(B, 'trim', [sx * 2.0, CIT_TOP + 0.45, z0], [sx * 2.0, G + 0.6, z1], 0.5, 1.0);
    B.add('trim', boxG(0.62, 1.25, 0.62), sx * 2.0, CIT_TOP + 0.4, z0);
    B.add('trim', boxG(0.62, 1.25, 0.62), sx * 2.0, G + 0.55, z1);
    addBeam(B, 'base', [sx * 3.5, CIT_TOP - 0.55, z0], [sx * 3.5, G - 0.55, z1], 3.5, 1.3);
  }
}

/* ═════════════════════════════════════════════════════════════════════════════
   9. 도로 리본 · 시장 광장 · 대성당 · 길드홀 · 분수 · 노점 · 우물 · 가로등
   ═════════════════════════════════════════════════════════════════════════════ */
function addRibbon(B, key, ax, az, bx, bz, width, yOff, sub, useTerrain) {
  const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
  if (len < 0.01) return;
  const nx = -dz / len, nz = dx / len, hw = width / 2;
  const P = [], N = [], U = [];
  const V = (cx, cz, side, v) => {
    const x = cx + nx * hw * side, z = cz + nz * hw * side;
    return { x, z, y: (useTerrain ? terrainHeight(x, z) : G) + yOff, u: side > 0 ? 0 : width, v };
  };
  for (let i = 0; i < sub; i++) {
    const t0 = i / sub, t1 = (i + 1) / sub;
    const cxa = ax + dx * t0, cza = az + dz * t0, cxb = ax + dx * t1, czb = az + dz * t1;
    const L0 = V(cxa, cza, 1, t0 * len), R0 = V(cxa, cza, -1, t0 * len);
    const L1 = V(cxb, czb, 1, t1 * len), R1 = V(cxb, czb, -1, t1 * len);
    const cy = (L1.z - L0.z) * (R0.x - L0.x) - (L1.x - L0.x) * (R0.z - L0.z);
    const q = cy > 0 ? [L0, L1, R1, R0] : [L0, R0, R1, L1];
    for (const k of [0, 1, 2, 0, 2, 3]) {
      const t = q[k]; P.push(t.x, t.y, t.z); N.push(0, 1, 0); U.push(t.u, t.v);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  B.push(key, g);
}

function buildRoads(B) {
  const widthByClass = {
    high_street: 5.8, east_street: 4.6, west_lane: 3.4, narrow_alley: 2.4, approach: 6.0, gate: 5.6,
    zwinger_ring: 3.2, bridge: 0, plaza: 0, dock: 0, citadel: 0,
    faubourg_road: 4.6, country_road: 3.6, mill_hill: 2.8, field_track: 2.6
  };
  const nodeById = new Map(D.streetGraph.nodes.map((n) => [n.id, n]));
  for (const e of D.streetGraph.edges) {
    if (e.roadClass === 'zwinger_ring') continue; // 2단계: 직선 현(弦) 대신 실제 호 링 포석로를 buildZwingerDetail 이 그린다
    const w = widthByClass[e.roadClass]; if (!w) continue;
    const a = nodeById.get(e.from).pos, b = nodeById.get(e.to).pos;
    const rMid = Math.hypot((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
    // 해자·성문·도개교 구간은 성벽/다리가 담당 → 건너뜀
    if (rMid > MOAT_IN - 4 && !(Math.hypot(a[0], a[1]) > MOAT_OUT + 1 && Math.hypot(b[0], b[1]) > MOAT_OUT + 1)) continue;
    if (rMid < MOAT_IN - 4) addRibbon(B, 'paving', a[0], a[1], b[0], b[1], w, 0.045, 4, false);
    // 3.7.1: 외성 흙길(파부르)은 리본을 그리지 않는다 — 지형 스플랫(applyGroundSplat · DIRT_ROADS)이 직접 그린다
  }
  // 바비칸 앞 광장 흙길 (forecourt 원형) · 남쪽 가도 — 3.7.1 부터 DIRT_ROADS 스플랫(교차로 smooth-min 필렛)
}

function addLantern(B, x, z, baseY, glowList) {
  // 2단계: 단철 브래킷 암 · 경사 보강대 · 스크롤 말림 · 모서리 쇠기둥 등롱 + 호박빛 글로우
  const hz = 0.72; const y = baseY;
  B.add('stone', boxG(0.46, 0.52, 0.46), x, y + 0.26, z);
  B.add('trim', boxG(0.62, 0.14, 0.62), x, y + 0.57, z);
  B.add('iron', openCylG(0.13, 0.16, 0.2, 8), x, y + 0.72, z);
  B.add('wood', cylG(0.075, 0.115, 3.4, 7), x, y + 2.3, z);
  B.add('iron', openCylG(0.1, 0.115, 0.13, 8), x, y + 3.84, z);
  // 브래킷 암(지게) + 경사 버팀대 + 아래로 말린 스크롤
  B.add('iron', boxG(0.075, 0.075, hz + 0.12), x, y + 3.9, z + (hz + 0.12) / 2);
  addBeam(B, 'iron', [x, y + 3.48, z + 0.07], [x, y + 3.88, z + 0.44], 0.05, 0.05);
  B.add('iron', boxG(0.05, 0.3, 0.05), x, y + 3.74, z + hz + 0.02);
  B.add('iron', boxG(0.05, 0.05, 0.22), x, y + 3.6, z + hz - 0.08);
  B.add('iron', boxG(0.05, 0.17, 0.05), x, y + 3.68, z + hz - 0.18);
  // ☆ 단철 등롱 — 지붕 캡 + 꼭지 + 바닥판 + 모서리 기둥 4 + 속 호박빛 유리
  B.add('iron', coneG(0.3, 0.24, 4), x, y + 3.88, z + hz, 0, Math.PI / 4, 0);
  B.add('iron', sphG(0.055, 0.065, 0.055, 6), x, y + 4.04, z + hz);
  B.add('iron', boxG(0.32, 0.05, 0.32), x, y + 3.31, z + hz);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) B.add('iron', boxG(0.035, 0.36, 0.035), x + sx * 0.13, y + 3.52, z + hz + sz * 0.13);
  B.add('glass', boxG(0.22, 0.34, 0.22), x, y + 3.52, z + hz);
  // 기둥 꼭대기 창끝 장식
  B.add('iron', coneG(0.085, 0.26, 6), x, y + 4.16, z);
  if (glowList) glowList.push([x, y + 3.54, z + hz, 2.9, 1.0, 0.70, 0.34]);
}
/** 벽부착 단철 브래킷 등롱 — (x,y,z) 벽면 살짝 앞, (dx,dz) 방향으로 팔 0.62m */
function addWallLantern(B, x, y, z, dx, dz, glowList) {
  const ex = x + dx * 0.62, ez = z + dz * 0.62;
  addBeam(B, 'iron', [x, y + 0.2, z], [ex, y + 0.2, ez], 0.065, 0.065);
  addBeam(B, 'iron', [x, y - 0.36, z], [x + dx * 0.44, y + 0.18, z + dz * 0.44], 0.045, 0.045);
  B.add('iron', boxG(0.04, 0.16, 0.04), ex, y + 0.06, ez);
  B.add('iron', coneG(0.27, 0.22, 4), ex, y - 0.04, ez, 0, Math.PI / 4, 0);
  B.add('iron', boxG(0.3, 0.05, 0.3), ex, y - 0.42, ez);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) B.add('iron', boxG(0.032, 0.34, 0.032), ex + sx * 0.12, y - 0.22, ez + sz * 0.12);
  B.add('glass', boxG(0.2, 0.32, 0.2), ex, y - 0.22, ez);
  if (glowList) glowList.push([ex, y - 0.20, ez, 2.3, 1.0, 0.70, 0.34]);
  return [ex, ez];
}

function addFountain(B, x, z, fount) {
  // 2단계: 물판은 GLSL 잔물결 분수 셰이더(?buildFountainFX)가 담당 — 대야를 속 빈 환형(openCyl + ringFlat)으로 만들어 물이 실제로 보이게.
  B.add('base', cylG(3.05, 3.25, 0.34, 22), x, G + 0.17, z);
  B.add('trim', openCylG(2.86, 2.94, 0.8, 24), x, G + 0.66, z);                      // 하단 대야 외벽
  B.push('trim', ringFlatG(2.3, 3.0, G + 1.06, 0, Math.PI * 2, 24), trsM(x, 0, z));   // 하단 테두리 림
  B.add('trim', openCylG(2.3, 2.3, 0.2, 24), x, G + 0.96, z);                          // 안쪽 턱
  for (let i = 0; i < 14; i++) {   // 대야 테두리 조각 장식
    const a = (i / 14) * Math.PI * 2;
    B.add('trim', boxG(0.5, 0.2, 0.34), x + Math.sin(a) * 2.93, G + 1.08, z + Math.cos(a) * 2.93, 0, a, 0);
  }
  B.add('trim', cylG(0.42, 0.62, 1.72, 8), x, G + 1.76, z);                           // 기둥
  B.add('trim', openCylG(1.26, 0.5, 0.5, 20), x, G + 2.82, z);                        // 상단 대야(사발)
  B.push('trim', ringFlatG(0.98, 1.32, G + 3.08, 0, Math.PI * 2, 20), trsM(x, 0, z)); // 상단 테두리 림
  B.add('trim', openCylG(0.98, 0.98, 0.2, 20), x, G + 2.99, z);
  for (let i = 0; i < 4; i++) {   // 4방향 물뿜는 석세 조각
    const a = i * Math.PI / 2 + Math.PI / 4;
    B.add('trim', sphG(0.22, 0.18, 0.28, 7), x + Math.sin(a) * 1.26, G + 3.02, z + Math.cos(a) * 1.26, 0, a, 0);
  }
  B.add('trim', cylG(0.1, 0.2, 1.25, 8), x, G + 3.66, z);                             // 물기둥
  B.add('gold', coneG(0.22, 0.55, 8), x, G + 4.55, z);
  if (fount) {
    fount.discs.push({ x, y: G + 0.95, z, r: 2.3 }, { x, y: G + 3.04, z, r: 0.99 });
    fount.jet = { x, y: G + 4.28, z, yUpper: G + 3.05, yLower: G + 0.96, rUpper: 1.0 };
  }
}

/* 3.5단계: GLB 분수 화강암 단차 기단 2단(상수 기단 — 받침돌) — GLB 원본·배치 좌표는 그대로 두고 대야 밑면까지 받친다
   · GLB 분수의 아래 1.0m 는 지름 0.6~0.8m 가는 기둥이라 거리 시점에서 분수 전체가 공중에 뜨 것처럼 보였다
   · 아래 단: 팔각 화강암 1단 (r 3.02→2.94 · G-0.06 → G+0.46 · 포석에 0.06m 묻힘) · 둘레 돌림띠(base)
   · 위 단  : 팔각 화강암 2단 (r 2.56→2.44 · G+0.46 → G+1.12 · 상단이 GLB 대야 밑면 G+1.00~1.12 에 파고들음) + 노린 턱(trim 밴드)
   · FX: GLB 원점(y=G)을 그대로 두므로 fount.discs·jet 앵커(G+0.375Hf / G+0.64Hf / G+0.93Hf) 가 단차 위에서도 정확히 대야 안에 머문다 */
function addFountainPlinth(B, x, z) {
  const P = FOUNTAIN_PLINTH;
  B.add('base', octG(P.t1rt, P.t1r, P.t1y1 - P.t1y0, 8), x, G + (P.t1y0 + P.t1y1) / 2, z);
  B.add('trim', octG(P.t2rt, P.t2r, P.t2y1 - P.t2y0, 8), x, G + (P.t2y0 + P.t2y1) / 2, z);
  // 단차 돌림띠(코플링) — 아래 단 어깨와 위 단 상단에 0.05~0.09m 내민 팔각 띠 2줄
  B.add('trim', octG(P.t1rt + 0.02, P.t1rt + 0.05, 0.12, 8), x, G + P.t1y1 - 0.08, z);
  B.add('base', octG(P.t2rt + 0.04, P.t2rt + 0.07, 0.12, 8), x, G + P.t2y1 - 0.10, z);
  // 8모서리 모서리돌(quoins) — 옥타곤 꼭짓점(각 k·45° · CylinderGeometry 꼭지 각도)에 두는 치켜돌
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const r1 = (P.t1r + P.t1rt) / 2 * 0.955, r2 = (P.t2r + P.t2rt) / 2 * 0.96;
    B.add('base', boxG(0.30, P.t1y1 - P.t1y0 - 0.04, 0.30), x + Math.sin(a) * r1, G + (P.t1y0 + P.t1y1) / 2, z + Math.cos(a) * r1, 0, a, 0);
    B.add('trim', boxG(0.28, (P.t2y1 - P.t2y0) - 0.14, 0.28), x + Math.sin(a) * r2, G + (P.t2y0 + P.t2y1) / 2 - 0.05, z + Math.cos(a) * r2, 0, a, 0);
  }
}

/* 3.4.1단계: 아덴 대성당 정문 — 첨두(고딕) 아치 문틀 + 아치볼트 띠 + 원통 기둥 2본 + 다크 오크 양여닫이 문짝
   + 금빛 장미 메달리온·징·문고리 + 석재 계단 2단 + 벽부 등롱 2기
   광장(동쪽)을 향한 종탑 동면(x = tx + TW/2 = -9.8) 중앙. 문틀 앞면 xFrame = -9.3 (2단계 archPanelG 앞면과 같은 면) ·
   문짝은 문틀 안 0.15m 들어가고 · 계단 1단 앞 끝 x = -8.50 · 문틀·계단 모두 바닥(yG)에 0.02~1m 묻어 고정(공중 부양 0)
   · 2단계의 평면 반원 아치 패널 + 검은 개구부 상자를 대체한다 · 통행 충돌 박스(계단 앞)로 영웅은 x ≈ -8.06 에서 정지 */
function addCathedralPortal(B, o, glowSpots, poolSpots, out) {
  const { tx, TW, zc, boxColliders } = o;
  const yG = G;
  const xWall = tx + TW / 2;            // -9.8 종탑 동면
  const xFrame = xWall + 0.5;           // -9.3 문틀 앞면
  const PW = 5.0, PH = 7.7;             // 문틀 패널 폭(z)·높이(y)
  const OW = 2.4, SY = 3.5;             // 첨두 개구부 폭·스프링 높이
  const RISE = OW * Math.sqrt(3) / 2;   // 2.0788 등변 첨두 상승
  const APEX = SY + RISE;               // 5.58 문틀 정점
  const frameDepth = 0.70;              // 문틀 두께(x) — x -10.0..-9.3
  const thr = yG + 0.68;                // 1.13 문지방 상단(계단 2단 위)
  // ① 첨두 아치 문틀 패널 (trim · 5.0×7.7 · 개구부 2.4 · 스프링 3.5 · 아래 1m 땅에 묻힘)
  B.push('trim', pointedArchPanelG(PW, PH, OW, SY, frameDepth), trsM(xFrame - frameDepth / 2, yG, zc, 0, Math.PI / 2, 0));
  // ② 아치볼트 띠 (base · 문틀 앞면에서 0.06m 돌출 · 아래는 계단에 묻힘)
  B.push('base', pointedArchRingG(OW, SY, 0.36, -0.5, 0.12), trsM(xFrame, yG, zc, 0, Math.PI / 2, 0));
  // ③ 문설주 원통 기둥 2본 (문지방 위 ~ 스프링 · 기초돌·주두)
  const colY0 = thr + 0.18, colY1 = yG + SY - 0.22;
  for (const s of [-1, 1]) {
    const cz = zc + s * (OW / 2 + 0.18);        // ±1.38 — 아치볼트 띠(1.20~1.56) 가운데
    B.add('base', cylG(0.075, 0.088, colY1 - colY0, 10), xFrame + 0.02, (colY0 + colY1) / 2, cz);
    B.add('trim', boxG(0.30, 0.20, 0.30), xFrame + 0.02, thr + 0.09, cz);
    B.add('trim', boxG(0.34, 0.22, 0.34), xFrame + 0.02, yG + SY - 0.11, cz);
  }
  // ④ 상단 코니스 (문틀 꼭대기 — 문틀 앞면에서 0.10m 내밈)
  B.add('trim', boxG(0.80, 0.26, 5.3), xFrame - 0.30, yG + PH + 0.13, zc);
  // ⑤ 장미 창 메달리온 — 문틀 정점 위 · 기존 로즈 텍스처 재사용(새 텍스처 0)
  const roseY = yG + 6.65, roseX = xFrame + 0.012;
  B.push('dark', discFaceG(0.68, 24), trsM(roseX, roseY, zc, 0, Math.PI / 2, 0));
  B.push('rose', discFaceG(0.56, 24), trsM(roseX + 0.012, roseY, zc, 0, Math.PI / 2, 0));
  B.add('gold', new THREE.TorusGeometry(0.62, 0.065, 5, 18), roseX + 0.025, roseY, zc, 0, Math.PI / 2, 0);
  // ⑥ 다크 오크 양여닫이 첨두 문짝 (문틀 안 0.15m 들어가 · 아치 정점까지 꽉 참)
  const rr = OW / 2 - 0.01;                   // 1.19
  const gap = 0.025;                          // 가운데 맞물림 틈
  const syL = SY - 0.68;                      // 2.82 문짝 로컬 스프링
  const apexL = syL + Math.sqrt(OW * OW - rr * rr);   // 4.90 문짝 로컬 정점
  const xLeaf = xFrame - 0.15 - 0.07;         // -9.52 문짝 중심 (앞면 -9.45)
  const xF = xLeaf + 0.07;                    // -9.45 문짝 앞면
  const studs = [];
  for (const side of [-1, 1]) {
    const sh = new THREE.Shape();
    const xIn = side * gap, xOut = side * rr;
    sh.moveTo(xIn, 0); sh.lineTo(xOut, 0); sh.lineTo(xOut, syL);
    if (side > 0) sh.absarc(-rr, syL, OW, 0, Math.PI / 3, false);
    else sh.absarc(rr, syL, OW, Math.PI, Math.PI * 2 / 3, true);
    sh.lineTo(xIn, apexL); sh.closePath();
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.14, bevelEnabled: false, curveSegments: 6 });
    g.translate(0, 0, -0.07);
    B.push('oakDark', g, trsM(xLeaf, thr, zc, 0, Math.PI / 2, 0));
    // 청철 경첩 띠 3줄 (문짝 앞면에 0.025m 돌출)
    for (const [ly, w] of [[0.62, 1.08], [1.62, 1.10], [2.46, 0.86]]) {
      B.add('iron', boxG(0.05, 0.15, w), xF + 0.025, thr + ly, zc + side * (0.06 + w / 2));
    }
    // 금빛 장식 징 — 다이아몬드 4열×5행 (leaf당 20발 · 총 40발)
    for (const lx of [0.22, 0.50, 0.78, 1.04]) for (const ly of [0.34, 0.92, 1.42, 2.08, 2.72]) {
      if (ly > 2.2 && ly + 0.05 > syL + Math.sqrt(Math.max(0, OW * OW - (lx + rr) * (lx + rr)))) continue;
      B.add('gold', boxG(0.085, 0.085, 0.05), xF + 0.025, thr + ly, zc - side * lx, Math.PI / 4, 0, 0);
      studs.push([side * lx, ly]);
    }
    // 금빛 문고리 (문짝 중심 기둥 옆)
    B.add('gold', new THREE.TorusGeometry(0.15, 0.028, 5, 12), xF + 0.035, thr + 1.83, zc - side * 0.28, 0, Math.PI / 2, 0);
    B.add('gold', boxG(0.12, 0.12, 0.07), xF + 0.03, thr + 1.98, zc - side * 0.28);
  }
  // ⑦ 문지방 · 석재 계단 2단 (바닥에 0.02m 묻어 고정 · 2단 상면 = 문지방 1.13)
  B.add('base', boxG(0.36, 0.30, OW + 0.1), xLeaf, thr - 0.15, zc);           // 문지방
  B.add('base', boxG(0.80, 0.36, 3.80), xFrame + 0.40, yG + 0.16, zc);        // 1단: x -9.30..-8.50 · 상면 0.79 · z 4.10..7.90
  B.add('base', boxG(0.46, 0.34, 3.30), xFrame + 0.23, yG + 0.51, zc);        // 2단: x -9.30..-8.84 · 상면 1.13 · z 4.35..7.65
  B.add('trim', boxG(0.10, 0.07, 3.82), xFrame + 0.75, yG + 0.31, zc);        // 1단 월귀돌
  B.add('trim', boxG(0.10, 0.07, 3.32), xFrame + 0.45, yG + 0.66, zc);        // 2단 월귀돌
  // ⑧ 양옆 벽부 등롱 2기 (호박빛 글로우 + 계단 앞 바닥 빛풀)
  const lanterns = [];
  for (const sx of [-1, 1]) {
    const [ex, ez] = addWallLantern(B, xFrame - 0.02, yG + 3.15, zc + sx * 1.8, 1, 0, glowSpots);
    poolSpots.push([ex + 0.78, yG + 0.105, ez, 2.4]); lanterns.push([+ex.toFixed(2), +ez.toFixed(2)]);
  }
  // ⑨ 통행 충돌 (계단·문틀 앞까지) — 영웅이 계단을 뚫고 못 들어가게
  boxColliders.push({ x1: xFrame - 0.05, x2: xFrame + 0.82, z1: zc - 1.95, z2: zc + 1.95 });
  out.cathedralDoor = {
    installed: true, facing: 'east', xWall: +xWall.toFixed(2), xFrame: +xFrame.toFixed(2), zCenter: zc,
    portalW: PW, portalH: PH, archW: OW, springY: SY, springAbsY: +(yG + SY).toFixed(2), apexY: +(yG + APEX).toFixed(2),
    pointedArch: true, archivoltBand: 0.36, columns: 2, leafCount: 2, bands: 6, studs: studs.length, knockers: 2,
    steps: 2, stepTopY: [+(yG + 0.34).toFixed(2), +thr.toFixed(2)], stepFrontX: +(xFrame + 0.80).toFixed(2),
    roseMedallion: { r: 0.56, y: +roseY.toFixed(2) }, lanterns: 2, lanternPos: lanterns, collider: true,
    poiId: 'cathedralDoor', portal: 'act2_cathedral.html'
  };
}

function buildCathedral(B, boxColliders, glowSpots, poolSpots, out) {
  const cx = PLAZA.cathedral.pos[0], cz = PLAZA.cathedral.pos[1];
  const W = PLAZA.cathedral.widthM, Dp = PLAZA.cathedral.depthM;
  const x0 = cx - Dp / 2, x1 = cx + Dp / 2, zc = cz;
  const HN = 13.0, RIDGE = 5.6;
  B.push('base', boxG(Dp + 0.5, 1.6, W + 0.5), trsM(cx, G + 0.8, zc));
  B.push('stone', boxG(Dp, HN, W), trsM(cx, G + HN / 2, zc));
  B.push('trim', boxG(Dp + 0.3, 0.42, W + 0.3), trsM(cx, G + HN - 0.3, zc));
  // 박공 지붕 (용마루 = X축)
  addGable(B, 'slate', null, trsM(cx, 0, zc, 0, Math.PI / 2, 0), W, Dp, G + HN, RIDGE, 0.55);
  // 동서 박공 삼각벽
  const tri = new THREE.Shape(); tri.moveTo(-W / 2, 0); tri.lineTo(W / 2, 0); tri.lineTo(0, RIDGE); tri.closePath();
  for (const [gx, gry] of [[x0, -Math.PI / 2], [x1, Math.PI / 2]]) {
    const gg = new THREE.ExtrudeGeometry(tri, { depth: 0.5, bevelEnabled: false, curveSegments: 1 });
    gg.translate(0, 0, -0.25);
    B.push('stone', gg, trsM(gx, G + HN, zc, 0, gry, 0));
  }
  // 부벽(buttress) — 남북 벽
  for (const sx of [-1, 1]) for (let i = 0; i < 4; i++) {
    const bx = x0 + 1.8 + i * 3.4;
    B.push('stone', boxG(1.1, 10.6, 1.5), trsM(bx, G + 5.3, zc + sx * (W / 2 + 0.72)));
    B.push('trim', boxG(1.1, 1.3, 1.1), trsM(bx, G + 11.1, zc + sx * (W / 2 + 0.72)));
  }
  // 신랑 첨두 창 (남·북) — 2단계: 십자 멀리온 격자 유리 + 내부 온기 그라데이션 쿼드
  for (const sx of [-1, 1]) for (let i = 0; i < 3; i++) {
    const bx = x0 + 3.0 + i * 3.1;
    B.push('dark', boxG(0.95, 3.9, 0.12), trsM(bx, G + 7.8, zc + sx * (W / 2 + 0.03)));
    B.push('winLit', winQuadG(0.68, 3.4, i % 2 === 0 ? 0 : 2), trsM(bx, G + 7.8, zc + sx * (W / 2 + 0.10), 0, sx > 0 ? 0 : Math.PI, 0));
    // 창 살대(석조 창틀 수직 띠 + 창대)
    B.push('trim', boxG(0.12, 3.6, 0.12), trsM(bx - 0.42, G + 7.8, zc + sx * (W / 2 + 0.10)));
    B.push('trim', boxG(0.12, 3.6, 0.12), trsM(bx + 0.42, G + 7.8, zc + sx * (W / 2 + 0.10)));
    B.push('trim', boxG(1.06, 0.16, 0.2), trsM(bx, G + 6.0, zc + sx * (W / 2 + 0.08)));
  }
  // 고딕 종탑 (동샘 — 광장 쪽 정면 · 최고점)
  const tx = x1 - 1.7, TW = 4.8;
  B.push('base', boxG(TW + 0.6, 2.2, TW + 0.6), trsM(tx, G + 1.1, zc));
  B.push('stone', boxG(TW, 24.4, TW), trsM(tx, G + 12.2, zc));
  for (const sy of [8.6, 16.4]) B.push('trim', boxG(TW + 0.36, 0.4, TW + 0.36), trsM(tx, G + sy, zc));
  B.push('trim', boxG(TW + 0.6, 0.5, TW + 0.6), trsM(tx, G + 24.55, zc));
  // 종루 사방 첨두 개구부
  for (const s of [-1, 1]) {
    B.push('dark', boxG(0.12, 4.0, 1.7), trsM(tx + s * (TW / 2 + 0.03), G + 20.4, zc));
    B.push('dark', boxG(1.7, 4.0, 0.12), trsM(tx, G + 20.4, zc + s * (TW / 2 + 0.03)));
  }
  // 첨탑 (4각 추형) + 모서리 피나클 + 꼭대기 십자
  B.add('slate', coneG(3.75, 17.0, 4), tx, G + 24.8 + 8.5, zc, 0, Math.PI / 4, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    B.add('stone', coneG(0.55, 3.4, 4), tx + sx * 2.15, G + 24.8 + 1.7, zc + sz * 2.15, 0, Math.PI / 4, 0);
  }
  B.add('gold', coneG(0.12, 1.6, 4), tx, G + 24.8 + 17.0 + 0.8, zc);
  B.add('gold', boxG(0.9, 0.12, 0.12), tx, G + 24.8 + 17.0 + 1.1, zc);
  // 장미 창 + 정문 포탈 (동쪽 광장 정면) — 3.4.1: 첨두 아치 문틀·아치볼트·기둥·다크 오크 문짝·장미 메달리온·계단 2단·등롱 2기 + 통행 충돌
  B.push('dark', discFaceG(1.32, 24), trsM(tx + TW / 2 + 0.045, G + 15.2, zc, 0, Math.PI / 2, 0));
  B.push('rose', discFaceG(1.02, 24), trsM(tx + TW / 2 + 0.075, G + 15.2, zc, 0, Math.PI / 2, 0));
  B.add('trim', new THREE.TorusGeometry(1.14, 0.13, 5, 22), tx + TW / 2 + 0.07, G + 15.2, zc, 0, Math.PI / 2, 0);
  addCathedralPortal(B, { tx, TW, zc, boxColliders }, glowSpots, poolSpots, out);
  // 종탑 동·서 첨두 창 — 2단계 격자 쿼드 + 석조 창틀
  for (const s of [-1, 1]) for (const sz of [-1, 1]) {
    B.push('dark', boxG(0.1, 3.5, 0.92), trsM(tx + s * (TW / 2 + 0.03), G + 12.2, zc + sz * 1.1));
    B.push('winLit', winQuadG(0.72, 3.2, sz > 0 ? 0 : 1), trsM(tx + s * (TW / 2 + 0.09), G + 12.2, zc + sz * 1.1, 0, s > 0 ? Math.PI / 2 : -Math.PI / 2, 0));
    B.push('trim', boxG(0.14, 3.44, 0.14), trsM(tx + s * (TW / 2 + 0.08), G + 12.2, zc + sz * 1.1 - 0.42));
    B.push('trim', boxG(0.14, 3.44, 0.14), trsM(tx + s * (TW / 2 + 0.08), G + 12.2, zc + sz * 1.1 + 0.42));
  }
  boxColliders.push({ x1: x0 - 0.9, x2: tx + TW / 2 + 0.5, z1: zc - W / 2 - 1.5, z2: zc + W / 2 + 1.5 });
}

function buildGuildhall(B, boxColliders) {
  const cx = PLAZA.guildhall.pos[0], cz = PLAZA.guildhall.pos[1];
  const W = PLAZA.guildhall.widthM, Dp = PLAZA.guildhall.depthM; // 9 × 12 · x 13..22
  const x0 = cx - W / 2, x1 = cx + W / 2, z0 = cz - Dp / 2, z1 = cz + Dp / 2;
  const h1 = 4.0, h2 = 3.0, h3 = 2.8, jet = 0.45;
  B.push('base', boxG(W + 0.36, 1.2, Dp + 0.36), trsM(cx, G + 0.6, cz));
  B.push('stone', boxG(W, h1, Dp), trsM(cx, G + h1 / 2, cz));
  for (const sz of [-1, 1]) for (let i = 0; i < 5; i++) B.push('trim', boxG(0.34, h1, 0.34), trsM(x0 + 0.3 + i * (W - 0.6) / 4, G + h1 / 2, cz + sz * (Dp / 2 - 0.16)));
  // 2층 · 3층 제티 (서쪽 정면으로 돌출)
  const w2 = W + jet, d2 = Dp + 2 * jet, xc2 = cx - jet / 2, y2 = G + h1;
  B.push('wood', boxG(w2 + 0.06, 0.3, d2 + 0.06), trsM(xc2, y2 + 0.15, cz));
  B.push('plaster', boxG(w2, h2, d2), trsM(xc2, y2 + 0.3 + h2 / 2, cz));
  const w3 = w2 + 0.42, d3 = d2 + 0.42, xc3 = xc2 - 0.21, y3 = y2 + 0.3 + h2;
  B.push('wood', boxG(w3 + 0.06, 0.28, d3 + 0.06), trsM(xc3, y3 + 0.14, cz));
  B.push('plaster', boxG(w3, h3, d3), trsM(xc3, y3 + 0.28 + h3 / 2, cz));
  const yEave = y3 + 0.28 + h3;
  // 목조 골조 — 서쪽 정면 (x = xc3 - w3/2) & 남북 옆면
  const fx = xc3 - w3 / 2 - 0.02;
  for (const [yb, hh] of [[y2 + 0.3, h2], [y3 + 0.28, h3]]) {
    B.push('wood', boxG(0.14, 0.2, d3), trsM(fx, yb + 0.12, cz));
    B.push('wood', boxG(0.14, 0.2, d3), trsM(fx, yb + hh - 0.12, cz));
    for (const t of [-0.5, -0.17, 0.17, 0.5]) B.push('wood', boxG(0.14, hh, 0.2), trsM(fx, yb + hh / 2, cz + t * d3));
    for (const sz of [-1, 1]) {
      B.push('wood', boxG(w3, 0.2, 0.14), trsM(xc3, yb + 0.12, cz + sz * (d3 / 2 + 0.02)));
      B.push('wood', boxG(w3, 0.2, 0.14), trsM(xc3, yb + hh - 0.12, cz + sz * (d3 / 2 + 0.02)));
      for (const t of [-0.5, 0, 0.5]) B.push('wood', boxG(0.2, hh, 0.14), trsM(xc3 + t * w3, yb + hh / 2, cz + sz * (d3 / 2 + 0.02)));
    }
  }
  // 지붕 (용마루 = X · 서쪽이 박공 정면)
  addGable(B, 'tile', 'plaster', trsM(xc3, 0, cz, 0, Math.PI / 2, 0), d3, w3, yEave, 4.9, 0.5);
  const slope = Math.atan2(4.9, d3 / 2);
  for (const sz of [-3.4, 0, 3.4]) {
    const dxp = xc3 + 0.6;
    B.push('plaster', boxG(1.5, 1.5, 1.3), trsM(dxp + 0.6, yEave + 1.6, cz + sz));
    B.push('tile', boxG(1.9, 0.14, 0.95), trsM(dxp + 0.6 - 0.38, yEave + 2.62, cz + sz, 0, 0, -slope + 0.25));
    B.push('tile', boxG(1.9, 0.14, 0.95), trsM(dxp + 0.6 + 0.38, yEave + 2.62, cz + sz, 0, 0, slope - 0.25));
    B.push('glass', boxG(0.1, 0.8, 0.7), trsM(dxp - 0.16, yEave + 1.7, cz + sz));
  }
  // 종루(bell-cote) + 금빛 종
  B.push('stone', boxG(0.9, 2.0, 1.0), trsM(xc3 - w3 / 2 + 0.5, yEave + 5.7, cz));
  B.add('tile', coneG(0.95, 1.5, 4), xc3 - w3 / 2 + 0.5, yEave + 7.45, cz, 0, Math.PI / 4, 0);
  B.add('gold', coneG(0.26, 0.5, 6), xc3 - w3 / 2 + 0.5, yEave + 6.3, cz);
  // 정면 계단 · 현관 · 창 · 배너
  for (let i = 0; i < 4; i++) B.push('trim', boxG(0.62, 0.36, 5.2), trsM(x0 - 0.28 - i * 0.55, G + 0.42 - i * 0.12, cz));
  B.push('dark', boxG(0.2, 3.0, 2.5), trsM(x0 - 0.02, G + 1.5, cz));
  B.push('trim', boxG(0.3, 3.5, 3.1), trsM(x0 - 0.04, G + 1.75, cz));
  B.push('dark', boxG(0.24, 3.0, 2.3), trsM(x0 - 0.12, G + 1.5, cz));
  const gwinX = (ly, lz, key, ww = 0.72, wh = 1.05, sd = 1) => {
    B.push('dark', boxG(0.12, wh + 0.2, ww + 0.2), trsM(fx - 0.08, ly, lz));
    const lit = key === 'glass';
    const variant = lit ? Math.floor(rnd(sd * 3.1 + ly * 1.7 + lz * 2.3) * 3) % 3 : 3;
    B.push(lit ? 'winLit' : 'winDim', winQuadG(ww, wh, variant), trsM(fx - 0.175, ly, lz, 0, -Math.PI / 2, 0));
    B.push('wood', boxG(0.2, 0.08, ww + 0.26), trsM(fx - 0.13, ly - wh / 2 - 0.12, lz));
  };
  for (const lz of [cz - 3.8, cz, cz + 3.8]) { gwinX(G + 1.95, lz, 'glass', 0.72, 1.05, 1); gwinX(y2 + 0.3 + h2 * 0.52, lz, 'glass', 0.72, 1.05, 2); gwinX(y3 + 0.28 + h3 * 0.52, lz, 'glass', 0.72, 1.05, 3); }
  for (const sx of [-4.3, 4.3]) addRoyalBanner(B, { M: trsM(fx - 0.16, y2 + 1.6, cz + sx, 0, -Math.PI / 2, 0), w: 1.2, h: 2.4, poleBot: -1.75 });
  boxColliders.push({ x1: x0 - 1.9, x2: x1 + 0.5, z1: z0 - 0.7, z2: z1 + 0.7 });
}

function addStall(B, o) {
  // 2단계: 스트라이프 천막 + 처마 스캘럽 휘장 + 매달린 등롱 + 종류별 진열(곡물 포대·뺨 바구니 / 갑옷 거치대·방패·창)
  const { x, z, rot = 0, cloth = 'clothStripeRed', kind = 'produce', glowList = null, seed = 1 } = o;
  const M = trsM(x, G, z, 0, rot, 0);
  const P = (key, geo, lx, ly, lz, rx = 0, ry = 0, rz = 0) => B.push(key, geo, mulM(M, trsM(lx, ly, lz, rx, ry, rz)));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) P('wood', cylG(0.07, 0.095, 2.5, 6), sx * 1.5, 1.25, sz * 1.0);
  P('wood', boxG(3.3, 0.1, 0.1), 0, 2.44, -1.0); P('wood', boxG(3.3, 0.1, 0.1), 0, 2.44, 1.0);
  const slope = 0.56, rl = Math.hypot(1.0, 0.72);
  for (const sz of [-1, 1]) P(cloth, boxG(3.7, 0.07, rl), 0, 2.58, sz * 0.52, sz * slope, 0, 0);
  P('wood', boxG(3.82, 0.11, 0.12), 0, 3.1, 0);
  for (let i = 0; i < 6; i++) P(cloth, boxG(0.58, 0.26, 0.05), -1.5 + i * 0.6, 2.14, 1.07, 0, 0, i % 2 ? 0.1 : -0.1);
  for (let i = 0; i < 6; i++) P(cloth, boxG(0.58, 0.22, 0.05), -1.5 + i * 0.6, 2.2, -1.07, 0, 0, i % 2 ? -0.1 : 0.1);
  P('wood', boxG(3.0, 0.85, 0.8), 0, 0.42, 0.55);
  P('wood', boxG(3.2, 0.1, 1.0), 0, 0.9, 0.55);
  P(cloth, boxG(3.05, 0.44, 0.04), 0, 0.55, 0.96);
  // 매달린 등롱 (가로대 끝)
  P('iron', boxG(0.035, 0.22, 0.035), 1.42, 2.3, 1.04);
  P('iron', coneG(0.17, 0.14, 4), 1.42, 2.16, 1.04, 0, Math.PI / 4, 0);
  P('glass', boxG(0.17, 0.24, 0.17), 1.42, 1.98, 1.04);
  P('iron', boxG(0.2, 0.04, 0.2), 1.42, 1.85, 1.04);
  if (glowList) { const wp = new THREE.Vector3(1.42, 1.98, 1.04).applyMatrix4(M); glowList.push([wp.x, wp.y, wp.z, 1.7, 1.0, 0.7, 0.34]); }
  if (kind === 'armorer') {
    // ① 갑옷 거치대 — 나무 십자 틀 + 흠갑(胴甲)·견갑·투구
    P('wood', boxG(0.12, 1.55, 0.12), -0.85, 1.72, 0.18);
    P('wood', boxG(0.9, 0.09, 0.09), -0.85, 2.42, 0.18);
    P('wood', boxG(0.5, 0.08, 0.5), -0.85, 0.98, 0.18);
    P('iron', sphG(0.25, 0.34, 0.17, 8), -0.85, 1.95, 0.18);
    P('gold', boxG(0.07, 0.56, 0.04), -0.85, 1.95, 0.36);
    P('iron', sphG(0.14, 0.11, 0.15, 7), -0.85 + 0.36, 2.28, 0.18); P('iron', sphG(0.14, 0.11, 0.15, 7), -0.85 - 0.36, 2.28, 0.18);
    P('iron', cylG(0.3, 0.38, 0.34, 10), -0.85, 1.58, 0.18);
    P('iron', sphG(0.16, 0.18, 0.17, 8), -0.85, 2.62, 0.18); P('gold', coneG(0.05, 0.16, 5), -0.85, 2.82, 0.18);
    P('dark', boxG(0.2, 0.035, 0.04), -0.85, 2.62, 0.34);
    // ② 기대어 놓은 카이트 방패 + 쇠고리
    P('wood', cylG(0.42, 0.42, 0.07, 12), 0.75, 1.18, 0.45, Math.PI / 2 - 0.5, 0, 0);
    P('iron', openCylG(0.44, 0.44, 0.05, 12), 0.75, 1.2, 0.47, Math.PI / 2 - 0.5, 0, 0);
    P('gold', sphG(0.1, 0.1, 0.06, 7), 0.75, 1.2, 0.53);
    // ③ 창 거치대 — 창 3자루 기대 세우기 + 칼·투구
    for (const [sx, rz, hh] of [[1.05, 0.14, 2.2], [1.22, 0.05, 2.0], [1.38, -0.08, 2.1]]) {
      P('wood', boxG(0.05, hh, 0.05), sx, 0.9 + hh / 2 - 0.35, -0.3, 0, 0, rz);
      P('iron', coneG(0.07, 0.3, 4), sx + Math.sin(rz) * hh * 0.5, 0.9 + hh - 0.35 + 0.1, -0.3, 0, 0, rz);
    }
    P('wood', boxG(1.0, 0.14, 0.14), 1.2, 1.02, -0.1); P('wood', boxG(0.1, 0.95, 0.1), 0.75, 1.42, -0.1); P('wood', boxG(0.1, 0.95, 0.1), 1.65, 1.42, -0.1);
    P('iron', boxG(0.06, 0.05, 0.9), -0.2, 0.98, 0.5); P('gold', boxG(0.2, 0.06, 0.07), -0.2, 0.98, 0.95); P('wood', boxG(0.07, 0.06, 0.24), -0.2, 0.98, 0.24);
    P('iron', sphG(0.14, 0.15, 0.15, 8), 0.28, 1.1, 0.52);
  } else {
    // ① 곡물 포대 3부치기 + 벌어진 자루(누런 밀 무더기)
    P('clothCream', sphG(0.34, 0.2, 0.24, 8), -1.0, 1.1, 0.52, 0, 0.15, 0);
    P('clothCream', sphG(0.32, 0.18, 0.23, 8), 1.02, 1.08, 0.45, 0, -0.2, 0);
    P('clothCream', sphG(0.3, 0.18, 0.22, 8), -0.45, 1.1, 0.38, 0, 0.04, 0);
    P('clothCream', cylG(0.24, 0.29, 0.42, 9), 0.35, 1.18, 0.55);
    P('wheat', coneG(0.23, 0.24, 9), 0.35, 1.48, 0.55);
    P('clothCream', cylG(0.23, 0.28, 0.4, 9), -0.72, 1.17, 0.7); P('wheat', coneG(0.22, 0.22, 9), -0.72, 1.46, 0.7);
    // ② 뺨 바구니 + 뺨 덩어리
    P('wheat', cylG(0.27, 0.22, 0.2, 10), -0.05, 1.05, 0.72);
    for (const [bx, bz] of [[-0.15, 0.68], [0.06, 0.74], [-0.02, 0.62]]) P('clothCream', sphG(0.13, 0.075, 0.1, 7), bx + 0.12, 1.2, bz - 0.05);
    // ③ 과일(뺨미·차색 과일) 고리 바구니 + 호박
    P('wheat', cylG(0.24, 0.18, 0.18, 10), 1.28, 1.04, 0.72);
    for (const [fx, fz, key] of [[1.22, 0.66, 'clothRed'], [1.36, 0.7, 'clothRed'], [1.28, 0.62, 'gold']]) P(key, sphG(0.085, 0.08, 0.085, 6), fx, 1.19, fz);
    P('clothRed', sphG(0.16, 0.13, 0.16, 7), -1.36, 1.05, 0.32); P('clothRed', sphG(0.14, 0.12, 0.14, 7), -1.08, 1.04, 0.2);
    P('foliage', sphG(0.16, 0.14, 0.16, 7), -0.3, 1.05, 0.2);
  }
  // 바닥 주변 — 상자·통
  P('wood', cylG(0.28, 0.3, 0.66, 8), 1.58, 0.33, -0.78, 0, 0, 0);
  P('wood', boxG(0.68, 0.56, 0.68), -1.25, 0.28, -1.2, 0, 0.25, 0);
  if (rnd(seed) > 0.5) P('clothCream', sphG(0.3, 0.22, 0.26, 8), 1.5, 0.22, -0.2, 0, 0.4, 0);
}

function addWell(B, x, z) {
  B.add('trim', cylG(1.15, 1.32, 1.0, 14), x, G + 0.5, z);
  B.add('waterBlue', discWaterG(0.95, 14), x, G + 0.86, z);
  for (const sx of [-1, 1]) B.add('wood', boxG(0.16, 2.6, 0.16), x + sx * 0.95, G + 1.75, z);
  B.add('wood', cylG(0.08, 0.08, 2.1, 6), x, G + 2.55, z, 0, 0, Math.PI / 2);
  addGable(B, 'slate', null, trsM(x, 0, z), 2.6, 2.2, G + 3.0, 0.8, 0.2);
  B.add('wood', boxG(0.34, 0.36, 0.34), x + 0.5, G + 1.7, z);
}

/* ═════════════════════════════════════════════════════════════════════════════
   10. 부르가주 필지 가옥 (1층 석조 + 2·3층 목조 제티 돌출 + 박공 지붕 + 호박빛 창)
   ═════════════════════════════════════════════════════════════════════════════ */
/* 3.3.1단계: 집 지붕 처마 바깥 박스(로컬 X -hw..hw · 로컬 Z zi..zo) — addTownhouse 의 제티·3층 돌출·지붕 오버행 폭 그대로.
   둔턱 ↕ 주변 주택 겹침 회귀 검사(computeMoundHouseClearance)와 stats 가 같이 읽는다 */
function eaveExt(w, d, jetty, stories) {
  const j2 = jetty;
  const xs = stories >= 3 ? (w / 2 + j2 + 0.3 + 0.42) : (w / 2 + j2 + 0.42);
  const zmax = stories >= 3 ? (d / 2 + j2 + 0.3 + 0.42) : (d / 2 + j2 + 0.42);
  return { hw: +xs.toFixed(3), zi: +(-d / 2 - 0.42).toFixed(3), zo: +zmax.toFixed(3) };
}

function addTownhouse(B, o) {
  const { x, z, ry = 0, w, d, h1 = 3.0, h2 = 2.45, h3 = 2.2, stories = 2, jetty = 0.4, roofH = 3.2,
    roofKey = 'slate', seed = 1, face = 1, baseY = G } = o;
  const Mh = trsM(x, baseY, z, 0, ry + (face < 0 ? Math.PI : 0), 0);
  const P = (key, geo, lx, ly, lz, rx = 0, ry2 = 0, rz = 0) => B.push(key, geo, mulM(Mh, trsM(lx, ly, lz, rx, ry2, rz)));
  const winZ = (ly, lx, lz, key, ww = 0.6, wh = 0.84, flowers = false) => {
    const lit = key === 'glass';
    const variant = lit ? Math.floor(rnd(seed * 1.37 + lx * 11.3 + lz * 5.7 + ly * 2.9) * 3) % 3 : 3;
    P('dark', boxG(ww + 0.18, wh + 0.18, 0.1), lx, ly, lz);
    P(lit ? 'winLit' : 'winDim', winQuadG(ww, wh, variant), lx, ly, lz + 0.058);
    P('wood', boxG(ww + 0.3, 0.1, 0.2), lx, ly - wh / 2 - 0.12, lz + 0.03);
    // 2단계: 창 꽃상자 (로텐부르크 거리 정취)
    if (flowers) {
      P('wood', boxG(ww + 0.2, 0.16, 0.22), lx, ly - wh / 2 - 0.26, lz + 0.14);
      for (let k = 0; k < 3; k++) P(k % 2 ? 'clothRed' : 'clothCream', sphG(0.09, 0.075, 0.09, 6), lx - ww * 0.3 + k * ww * 0.3, ly - wh / 2 - 0.13, lz + 0.14);
      P('foliage', sphG(ww * 0.5, 0.08, 0.12, 6), lx, ly - wh / 2 - 0.18, lz + 0.13);
    }
  };
  const winX = (ly, lx, lz, key, ww = 0.56, wh = 0.78) => {
    const lit = key === 'glass', sd = lx >= 0 ? 1 : -1;
    const variant = lit ? Math.floor(rnd(seed * 2.11 + lx * 9.7 + lz * 7.3 + ly * 3.1) * 3) % 3 : 3;
    P('dark', boxG(0.1, wh + 0.18, ww + 0.18), lx, ly, lz);
    P(lit ? 'winLit' : 'winDim', winQuadG(ww, wh, variant), lx + sd * 0.058, ly, lz, 0, sd * Math.PI / 2, 0);
    P('wood', boxG(0.2, 0.1, ww + 0.28), lx + sd * 0.03, ly - wh / 2 - 0.12, lz);
  };
  // 기단 + 석조 1층
  P('trim', boxG(w + 0.16, 0.55, d + 0.16), 0, 0.27, 0);
  P('stone', boxG(w, h1, d), 0, h1 / 2, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) P('trim', boxG(0.32, h1, 0.32), sx * (w / 2 - 0.04), h1 / 2, sz * (d / 2 - 0.04));
  // 문 + 1층 창
  const doorX = (rnd(seed + 3) - 0.5) * Math.max(0.3, w - 2.9);
  P('wood', boxG(1.05, 2.05, 0.16), doorX, 1.05, d / 2 + 0.03);
  P('trim', boxG(1.45, 0.22, 0.3), doorX, 2.2, d / 2 + 0.06);
  P('trim', boxG(1.5, 0.18, 0.6), doorX, 0.09, d / 2 + 0.3);
  P('iron', boxG(0.05, 0.05, 0.1), doorX + 0.32, 1.05, d / 2 + 0.12);
  for (const lx of [-w * 0.31, w * 0.31]) if (Math.abs(lx - doorX) > 0.95) winZ(1.62, lx, d / 2 + 0.03, rnd(seed + lx * 3) > 0.25 ? 'glass' : 'glassDim');
  // 뒤·옆 1층 창
  winZ(1.62, (rnd(seed + 5) - 0.5) * w * 0.4, -d / 2 - 0.03, 'glassDim');
  for (const dzs of [-0.22, 0.22]) {
    winX(1.6, -(w / 2 + 0.03), dzs * d + (rnd(seed + 6 + dzs * 9) - 0.5) * 0.6, rnd(seed + 16 + dzs * 5) > 0.5 ? 'glassDim' : 'glass');
    winX(1.6, (w / 2 + 0.03), dzs * d + (rnd(seed + 7 + dzs * 11) - 0.5) * 0.6, 'glass');
  }

  let yCur = h1, wCur = w, dCur = d, zOff = 0;
  if (stories >= 2) {
    const j = jetty, w2 = w + 2 * j, d2 = d + j, z2 = j / 2;
    P('wood', boxG(w2 + 0.06, 0.28, d2 + 0.06), 0, h1 + 0.14, z2);
    P('plaster', boxG(w2, h2, d2), 0, h1 + 0.28 + h2 / 2, z2);
    const fz = z2 + d2 / 2 + 0.02, yb = h1 + 0.28;
    P('wood', boxG(w2, 0.2, 0.14), 0, yb + 0.12, fz);
    P('wood', boxG(w2, 0.2, 0.14), 0, yb + h2 - 0.12, fz);
    for (const t of [-1, -0.36, 0.36, 1]) P('wood', boxG(0.18, h2, 0.14), t * (w2 / 2 - 0.09), yb + h2 / 2, fz);
    for (const sx of [-1, 1]) P('wood', boxG(0.12, h2 * 1.05, 0.12), sx * (w2 / 2 - 0.78), yb + h2 / 2, fz + 0.04, 0, 0, sx * 0.62);
    for (const sx of [-1, 1]) {
      const fx2 = sx * (w2 / 2 + 0.02);
      P('wood', boxG(0.14, 0.2, d2), fx2, yb + 0.12, z2);
      P('wood', boxG(0.14, 0.2, d2), fx2, yb + h2 - 0.12, z2);
      for (const t of [-0.5, 0.5]) P('wood', boxG(0.14, h2, 0.18), fx2, yb + h2 / 2, z2 + t * d2);
    }
    winZ(yb + h2 * 0.53, -w2 * 0.24, fz + 0.02, 'glass', 0.6, 0.84, !!o.flowers);
    winZ(yb + h2 * 0.53, w2 * 0.24, fz + 0.02, rnd(seed + 9) > 0.3 ? 'glass' : 'glassDim', 0.6, 0.84, !!o.flowers);
    for (const dzs of [-0.24, 0.24]) {
      winX(yb + h2 * 0.52, -(w2 / 2 + 0.06), z2 + dzs * d2, rnd(seed + 11 + dzs * 17) > 0.45 ? 'glass' : 'glassDim');
      winX(yb + h2 * 0.52, (w2 / 2 + 0.06), z2 + dzs * d2, rnd(seed + 12 + dzs * 19) > 0.45 ? 'glass' : 'glassDim');
    }
    yCur = yb + h2; wCur = w2; dCur = d2; zOff = z2;
  }
  if (stories >= 3) {
    const j = 0.3, yb = yCur, w3 = wCur + 2 * j, d3 = dCur + j, z3 = zOff + j / 2;
    P('wood', boxG(w3 + 0.06, 0.26, d3 + 0.06), 0, yb + 0.13, z3);
    P('plaster', boxG(w3, h3, d3), 0, yb + 0.26 + h3 / 2, z3);
    const fz = z3 + d3 / 2 + 0.02, yy = yb + 0.26;
    P('wood', boxG(w3, 0.18, 0.14), 0, yy + 0.11, fz);
    P('wood', boxG(w3, 0.18, 0.14), 0, yy + h3 - 0.11, fz);
    for (const t of [-1, -0.34, 0.34, 1]) P('wood', boxG(0.18, h3, 0.14), t * (w3 / 2 - 0.09), yy + h3 / 2, fz);
    winZ(yy + h3 * 0.53, -w3 * 0.24, fz + 0.02, rnd(seed + 21) > 0.35 ? 'glass' : 'glassDim');
    winZ(yy + h3 * 0.53, w3 * 0.24, fz + 0.02, 'glass');
    yCur = yy + h3; wCur = w3; dCur = d3; zOff = z3;
  }
  // 박공 지붕 (용마루 = Z · 정면이 박공)
  const Mroof = mulM(Mh, trsM(0, 0, zOff));
  addGable(B, roofKey, 'plaster', Mroof, wCur, dCur, yCur, roofH, 0.42);
  // 박공 앞면 목조
  const fzg = zOff + dCur / 2 + 0.02, slp = Math.atan2(roofH, wCur / 2), lsl = Math.hypot(wCur / 2, roofH) - 0.25;
  P('wood', boxG(0.16, roofH - 0.2, 0.13), 0, yCur + (roofH - 0.2) / 2, fzg);
  for (const sx of [-1, 1]) P('wood', boxG(0.14, lsl, 0.13), sx * wCur / 4, yCur + roofH / 2 - 0.3, fzg, 0, 0, -sx * slp);
  P('dark', boxG(0.6, 0.72, 0.1), 0, yCur + roofH * 0.36, fzg - 0.02);
  P('winLit', winQuadG(0.44, 0.56, Math.floor(rnd(seed * 3.7) * 3) % 3), 0, yCur + roofH * 0.36, fzg + 0.062);
  // 굴뚝
  const cxL = (rnd(seed + 1) - 0.5) * wCur * 0.5, czL = zOff - dCur * 0.18;
  P('stone', boxG(0.56, roofH + 1.5, 0.56), cxL, yCur + roofH * 0.5 + 0.55, czL);
  P('trim', boxG(0.76, 0.18, 0.76), cxL, yCur + roofH + 1.3, czL);
  const sp = new THREE.Vector3(cxL, yCur + roofH + 1.5, czL).applyMatrix4(Mh);
  return { smoke: [sp.x, sp.y, sp.z] };
}

/* ═════════════════════════════════════════════════════════════════════════════
   11. 성밖 포부르 — 부두 · 크레인 · 창고 · 마구간 · 풍차 · 밀밭 · 민가
   ═════════════════════════════════════════════════════════════════════════════ */
function addBarn(B, o) {
  const { x, z, ry = 0, w, d, h = 5.2, roofH = 3.6, roofKey = 'slate' } = o;
  const Mh = trsM(x, G, z, 0, ry, 0);
  const P = (key, geo, lx, ly, lz, rx = 0, ry2 = 0, rz = 0) => B.push(key, geo, mulM(Mh, trsM(lx, ly, lz, rx, ry2, rz)));
  P('base', boxG(w + 0.2, 1.0, d + 0.2), 0, 0.5, 0);
  P('wood', boxG(w, h, d), 0, 1.0 + (h - 1.0) / 2, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) P('trim', boxG(0.34, h, 0.34), sx * (w / 2 - 0.05), 1.0 + (h - 1.0) / 2, sz * (d / 2 - 0.05));
  addGable(B, roofKey, 'wood', Mh, w, d, 1.0 + (h - 1.0), roofH, 0.5);
  // 큰 문 (앞 +Z)
  P('dark', boxG(2.6, 3.0, 0.14), 0, 2.2, d / 2 + 0.02);
  P('wood', boxG(0.14, 3.0, 0.18), 0, 2.2, d / 2 + 0.05);
  P('trim', boxG(3.1, 0.24, 0.3), 0, 3.78, d / 2 + 0.05);
  return null;
}

function addWindmillTower(B, o) {
  const { x, z, ry = 0 } = o;
  const baseY = terrainHeight(x, z);
  B.add('base', cylG(2.9, 3.3, 1.0, 14), x, baseY + 0.5, z);
  B.add('stone', cylG(2.0, 2.75, 8.0, 14), x, baseY + 4.6, z);
  B.add('plaster', cylG(1.75, 2.05, 2.2, 14), x, baseY + 9.7, z);
  // 목조 회랑(gallery)
  B.add('wood', cylG(3.3, 3.3, 0.22, 14), x, baseY + 5.4, z);
  B.add('wood', openCylG(3.25, 3.25, 0.6, 14), x, baseY + 5.8, z);
  // 원뿔 슬레이트 지붕
  B.add('slate', coneG(2.5, 2.8, 14), x, baseY + 10.8 + 1.4, z);
  B.add('gold', coneG(0.12, 0.6, 6), x, baseY + 10.8 + 2.8 + 0.25, z);
  // 문 + 창
  B.add('wood', boxG(0.9, 1.9, 0.2), x + Math.sin(ry) * 2.7, baseY + 0.95, z + Math.cos(ry) * 2.7, 0, ry, 0);
  const wa = ry + 1.5;
  B.add('dark', boxG(0.62, 0.88, 0.14), x + Math.sin(wa) * 2.68, baseY + 3.6, z + Math.cos(wa) * 2.68, 0, wa, 0);
  B.push('winLit', winQuadG(0.44, 0.7, 0), trsM(x + Math.sin(wa) * 2.755, baseY + 3.6, z + Math.cos(wa) * 2.755, 0, wa, 0));
  const hub = new THREE.Vector3(x + Math.sin(ry) * 2.2, baseY + 10.0, z + Math.cos(ry) * 2.2);
  return { hub, baseY };
}

/* 짚단(보릿짚 뭉치) — 원추형 이삭 다발 + 띠 */
function addHayStook(B, x, y, z, s = 1) {
  B.add('thatch', cylG(0.32 * s, 0.46 * s, 0.8 * s, 8), x, y + 0.4 * s, z);
  B.add('wheat', coneG(0.5 * s, 0.9 * s, 8), x, y + 1.2 * s, z);
  B.add('clothCream', openCylG(0.43 * s, 0.43 * s, 0.08 * s, 8), x, y + 0.62 * s, z);
}
/* 건초 더미 */
function addHayStack(B, x, y, z, s = 1, ry = 0) {
  B.add('thatch', sphG(1.5 * s, 0.95 * s, 1.3 * s, 10), x, y + 0.62 * s, z, 0, ry, 0);
  B.add('thatch', sphG(0.95 * s, 0.62 * s, 0.9 * s, 9), x + 0.15 * s, y + 1.38 * s, z - 0.1 * s, 0, ry, 0);
  B.add('wood', cylG(0.05, 0.06, 2.0 * s, 5), x + 1.35 * s, y + 0.95 * s, z + 0.7 * s, 0.25, 0, -0.35);
}

function buildFaubourg(B, boxColliders, circles, smokeList, out, glowSpots, poolSpots) {
  const F = D.faubourg;
  // ① 강변 부두 (102, 0) · 하역 크레인 (106, 7.5)
  {
    const px = F.dock.pos[0], pz = F.dock.pos[1];
    B.add('wood', boxG(13, 0.3, 7.4), px + 4.2, 0.82, pz);
    for (let i = 0; i < 4; i++) for (const sz of [-1, 1]) {
      B.add('wood', cylG(0.24, 0.28, 4.6, 7), px - 1.6 + i * 3.9, -1.1, pz + sz * 3.3);
    }
    for (let i = 0; i < 5; i++) B.add('wood', boxG(0.3, 0.34, 7.6), px - 1.9 + i * 3.0, 0.64, pz);
    // 화물 더미
    for (const [cx, cz, s] of [[px + 1.5, pz - 2.2, 0.9], [px + 2.7, pz - 2.1, 0.7], [px + 1.9, pz + 2.4, 0.8]]) B.add('wood', boxG(s, s, s), cx, 0.97 + s / 2, cz);
    for (const [cx, cz] of [[px + 5.6, pz + 2.2], [px + 6.4, pz - 1.6]]) B.add('wood', cylG(0.4, 0.44, 0.8, 9), cx, 1.37, cz);
    boxColliders.push({ x1: px - 2.6, x2: px + 10.2, z1: pz - 3.7, z2: pz + 3.7 });
    // 크레인 부두
    const jx = F.jettyCrane.pos[0], jz = F.jettyCrane.pos[1];
    B.add('wood', boxG(8.4, 0.28, 6.6), jx - 0.6, 0.8, jz);
    for (let i = 0; i < 3; i++) for (const sz of [-1, 1]) B.add('wood', cylG(0.22, 0.26, 4.4, 7), jx - 3.8 + i * 3.5, -1.1, jz + sz * 2.9);
    for (let i = 0; i < 4; i++) B.add('wood', boxG(0.28, 0.32, 6.9), jx - 4.0 + i * 2.8, 0.62, jz);
    // 하역 크레인 — 수직 기둥 + 경사 붐 + 역추 + 밧줄 + 화물
    // 3단계: 크레인은 @MUSE Batch 27 SF3D .glb 로 교체 — 이 절차 크레인은 미로드 시 폴백 배치
    const cy = 0.94;
    const FBC = new Batch(B.mats, 'ArdenCraneFallback');
    FBC.add('wood', boxG(0.5, 6.4, 0.5), jx - 0.4, cy + 3.2, jz);
    FBC.add('wood', boxG(0.34, 0.34, 6.6), jx + 1.9, cy + 5.6, jz, 0, 0, 0);
    addBeam(FBC, 'wood', [jx - 0.4, cy + 6.3, jz], [jx + 4.6, cy + 8.2, jz], 0.3, 0.3);
    addBeam(FBC, 'wood', [jx - 0.4, cy + 5.0, jz], [jx + 4.0, cy + 7.9, jz], 0.18, 0.18);
    FBC.add('stone', boxG(1.1, 1.0, 1.1), jx - 1.5, cy + 6.6, jz);
    FBC.add('iron', cylG(0.06, 0.06, 8.0, 5), jx + 4.55, cy + 4.2, jz);
    FBC.add('wood', boxG(0.9, 0.8, 0.9), jx + 4.55, cy + 0.9, jz);
    (out.fallback || (out.fallback = {})).crane = FBC.finalize();
    boxColliders.push({ x1: jx - 4.8, x2: jx + 3.6, z1: jz - 3.3, z2: jz + 3.3 });
    // 2단계: 말뚥(계선주) + 계선줄 고리 + 부두 등롱 + 적재 화물·상자·자루·밧줄 — 강변 부두 고도화
    for (const [mx, mz] of [[px + 10.55, pz - 3.3], [px + 10.55, pz - 1.1], [px + 10.55, pz + 1.1], [px + 10.55, pz + 3.3], [jx + 2.9, jz + 3.15], [jx + 2.9, jz - 3.15]]) {
      B.add('wood', cylG(0.17, 0.21, 2.1, 7), mx, 1.0, mz);
      B.add('wood', cylG(0.22, 0.22, 0.14, 7), mx, 1.86, mz);
      B.add('iron', openCylG(0.2, 0.2, 0.08, 7), mx, 1.55, mz);
    }
    // 부두 등롱 4기 (호박빛 글로우 + 바닥 반사)  ← addLantern 재활용
    for (const [lx, lz, ly] of [[px - 0.7, pz - 3.1, 0.95], [px + 9.9, pz + 3.1, 0.95], [jx + 2.6, jz - 2.8, 0.95], [jx + 2.6, jz + 2.8, 0.95]]) {
      addLantern(B, lx, lz, ly, glowSpots); circles.push({ x: lx, z: lz, r: 0.3 });
      poolSpots.push([lx, ly + 0.075, lz + 0.72, 2.4]); out.lanterns = (out.lanterns || 0) + 1;
    }
    // 배 위·부두 화물 더미 — 오크통 4·상자 3·자루 4·밧줄 코일 2
    for (const [cx, cz, y0, s] of [[px + 3.3, pz - 2.5, 0.97, 1.0], [px + 4.05, pz - 2.45, 0.97, 0.92], [px + 3.65, pz - 1.75, 0.97, 0.86], [px + 5.2, pz + 2.55, 0.97, 1.0]]) addBarrel(B, cx, y0, cz, s);
    for (const [cx, cz, w, h, ry] of [[px + 0.1, pz + 2.45, 0.8, 0.7, 0.2], [px + 0.3, pz + 2.35, 0.6, 0.5, 0.55]]) addCrate(B, cx, 0.97 + (h > 0.6 ? 0 : 0.7), cz, w, h, w, ry);
    for (const [cx, cz, s, ry, ly] of [[px + 2.2, pz + 2.5, 0.95, 0.3, 0.97], [px + 1.35, pz + 2.75, 0.85, 1.1, 0.97], [px + 8.4, pz - 2.35, 0.95, 0.5, 0.97], [px + 7.6, pz - 2.6, 0.8, 0.2, 0.97]]) addSack(B, cx, ly, cz, s, ry, 'clothCream');
    for (const [cx, cz] of [[px + 4.7, pz + 1.6], [px + 8.9, pz + 2.3]]) {
      B.add('clothCream', new THREE.TorusGeometry(0.3, 0.075, 5, 10), cx, 1.05, cz, Math.PI / 2, 0, 0);
      B.add('clothCream', new THREE.TorusGeometry(0.22, 0.06, 5, 10), cx + 0.06, 1.17, cz - 0.04, Math.PI / 2, 0, 0.2);
    }
    // 상륙 계단 (부두 동쪽 끝 → 물가) + 목제 난간
    for (let i = 0; i < 4; i++) B.add('wood', boxG(2.6, 0.22, 0.7), px + 8.6, 0.86 - i * 0.36, pz + 4.1 + i * 0.68);
    for (const sx of [-1, 1]) addBeam(B, 'wood', [px + 8.6 + sx * 1.25, 1.75, pz + 3.75], [px + 8.6 + sx * 1.25, 0.05, pz + 6.05], 0.1, 0.1);
    out.cranePos = [jx, jz];
    // 3.5단계: 2단계 절차 정박 범션 2척(px+7.0/pz+6.6 · jx+6.6/jz-4.0) 삭제 — 3단계에서 부두·잰교 데크가 넓어지면서
    //   선체가 데크 아래로 묻히고 연한 clothCream 돛 박스(0.08×2.8×2.0m)만 데크 위로 튀어나와 흰 네모 판 2장처럼 보였다.
    //   현장 물가에는 3단계 GLB 나룻배(114.3,-4.6)·곱물 포대(110.7,-0.5)가 이미 배치되어 대체된다.
  }
  // ② 창고 (98, -14) · 마구간 (96, 18)
  {
    const w = F.warehouse;
    addBarn(B, { x: w.pos[0], z: w.pos[1], ry: Math.PI / 2, w: w.depthM, d: w.widthM, h: 5.0, roofH: 3.4, roofKey: 'slate' });
    boxColliders.push({ x1: w.pos[0] - w.widthM / 2 - 0.4, x2: w.pos[0] + w.widthM / 2 + 0.4, z1: w.pos[1] - w.depthM / 2 - 0.4, z2: w.pos[1] + w.depthM / 2 + 0.4 });
    const s = F.stable;
    const sx = s.pos[0], sz = s.pos[1], shy = terrainHeight(sx, sz);
    // 열린 헛간 (기둥 6 + 지붕 + 안쪽 칸막이 + 여물)
    for (const szz of [-1, 1]) for (const sxx of [-1, 0, 1]) B.add('wood', boxG(0.24, 3.1, 0.24), sx + sxx * 4.6, shy + 1.55, sz + szz * 2.7);
    B.add('wood', boxG(10.4, 0.24, 0.3), sx, shy + 2.6, sz - 2.7);
    addGable(B, 'thatch', 'wood', trsM(sx, shy, sz), 6.2, 10.2, shy + 3.1, 2.2, 0.45);
    B.add('wood', boxG(0.18, 2.2, 5.2), sx - 1.6, shy + 1.1, sz);
    B.add('wood', boxG(0.18, 2.2, 5.2), sx + 1.6, shy + 1.1, sz);
    B.add('wheat', boxG(2.4, 0.7, 3.0), sx + 3.2, shy + 0.35, sz + 0.8);
    boxColliders.push({ x1: sx - 5.4, x2: sx + 5.4, z1: sz - 3.3, z2: sz + 3.3 });
  }
  // ③ 회전 풍차 2기
  out.windmills = [];
  for (const wm of F.windmills) {
    const ry = -2.2; // 남서풍 맞이
    const info = addWindmillTower(B, { x: wm.pos[0], z: wm.pos[1], ry });
    out.windmills.push({ x: wm.pos[0], z: wm.pos[1], ry, hub: info.hub });
    circles.push({ x: wm.pos[0], z: wm.pos[1], r: 3.6 });
  }
  // ④ 밀밭 3곳 — 2단계 입체화: 고랑(furrow) 절차 PBR 지면 + 황금 이삭 다발 InstancedMesh + 통나무 울타리 + 모서리 짚단/건초더미
  for (const f of F.wheatFields) {
    const gx = 12, gz = 10, gw = f.widthM, gd = f.depthM, cx = f.pos[0], cz = f.pos[1];
    const geo = new THREE.PlaneGeometry(gw, gd, gx, gz); geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position, uv = geo.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      const wx = cx + pos.getX(i), wz = cz + pos.getZ(i);
      pos.setY(i, terrainHeight(wx, wz) + 0.14);
      uv.setXY(i, wx, wz);
    }
    geo.computeVertexNormals();
    B.push('furrow', geo, trsM(cx, 0, cz));
    // 이삭 다발 인스턴스 — 이랑 꼭대기(0.5m 간격)를 따라 0.62m 간격
    const rows = Math.floor(gd / 0.5), cols = Math.floor(gw / 0.62);
    for (let r = 0; r < rows; r++) {
      const lz = -gd / 2 + 0.25 + r * 0.5;
      for (let c = 0; c < cols; c++) {
        const jx = (rnd(r * 7.13 + c * 3.71 + cx) - 0.5) * 0.34, jz = (rnd(r * 2.37 + c * 9.19 + cz) - 0.5) * 0.16;
        const wx = cx - gw / 2 + 0.31 + c * 0.62 + jx, wz = cz + lz + jz;
        const sc = 0.82 + 0.34 * rnd(r * 1.91 + c * 5.53 + cx * 0.7);
        out.wheatTufts.push([wx, terrainHeight(wx, wz) + 0.14, wz, rnd(c * 3.3 + r * 8.7 + cx) * 6.28, sc]);
      }
    }
    // 통나무 울타리 둘레 — 동쪽 가도 입구(3.2m)만 남김
    const gy = (x, z) => terrainHeight(x, z) + 0.04;
    const hw2 = gw / 2 + 0.4, hd2 = gd / 2 + 0.4;
    addLogFence(B, [[cx - hw2, cz + hd2], [cx + hw2, cz + hd2]], { groundY: gy, h: 0.95 });
    addLogFence(B, [[cx - hw2, cz - hd2], [cx + hw2, cz - hd2]], { groundY: gy, h: 0.95 });
    addLogFence(B, [[cx - hw2, cz - hd2], [cx - hw2, cz + hd2]], { groundY: gy, h: 0.95 });
    addLogFence(B, [[cx + hw2, cz - hd2], [cx + hw2, cz - 1.6]], { groundY: gy, h: 0.95 });
    addLogFence(B, [[cx + hw2, cz + 1.6], [cx + hw2, cz + hd2]], { groundY: gy, h: 0.95 });
    // 울타리 충돌 (동쪽 입구는 비움)
    boxColliders.push(
      { x1: cx - hw2 - 0.15, x2: cx + hw2 + 0.15, z1: cz + hd2 - 0.15, z2: cz + hd2 + 0.15 },
      { x1: cx - hw2 - 0.15, x2: cx + hw2 + 0.15, z1: cz - hd2 - 0.15, z2: cz - hd2 + 0.15 },
      { x1: cx - hw2 - 0.15, x2: cx - hw2 + 0.15, z1: cz - hd2, z2: cz + hd2 },
      { x1: cx + hw2 - 0.15, x2: cx + hw2 + 0.15, z1: cz - hd2, z2: cz - 1.6 },
      { x1: cx + hw2 - 0.15, x2: cx + hw2 + 0.15, z1: cz + 1.6, z2: cz + hd2 }
    );
    // 모서리 짚단 4 + 건초더미 1 (밭 안 가장자리)
    for (const [ox, oz] of [[-hw2 + 1.2, hd2 - 1.1], [hw2 - 1.2, hd2 - 1.2], [-hw2 + 1.3, -hd2 + 1.1], [hw2 - 1.3, -hd2 + 1.1]]) addHayStook(B, cx + ox, terrainHeight(cx + ox, cz + oz) + 0.1, cz + oz, 0.9 + 0.14 * rnd(ox * 3.3 + oz));
    addHayStack(B, cx - hw2 + 2.9, terrainHeight(cx - hw2 + 2.9, cz - hd2 + 2.0) + 0.08, cz - hd2 + 2.0, 0.72, 0.4);
  }
  // ⑤ 포부르 민가 (데이터 5 + 확장 14) — 도로를 향해 약간씩 다른 방향
  const cottageDefs = [
    ...F.cottages.map((c) => ({ x: c.pos[0], z: c.pos[1], w: c.widthM, d: c.depthM, ry: 0.15 })),
    // 남쪽 바비칸 가도 양쪽
    { x: -12.5, z: 104.5, w: 5.2, d: 4.4, ry: -0.25 }, { x: 12.0, z: 105.5, w: 5.0, d: 4.2, ry: 0.3 },
    { x: -19.0, z: 116.0, w: 4.8, d: 4.0, ry: 0.1 }, { x: 19.0, z: 117.5, w: 5.0, d: 4.2, ry: -0.15 },
    { x: 52.0, z: 102.0, w: 5.0, d: 4.2, ry: 0.6 }, { x: -48.0, z: 98.0, w: 5.0, d: 4.2, ry: -0.4 },
    // 동쪽 부두·창고 주변
    { x: 91.5, z: -34.0, w: 5.2, d: 4.4, ry: 0.35 }, { x: 96.0, z: -43.0, w: 4.8, d: 4.0, ry: -0.2 },
    { x: 88.5, z: 30.0, w: 5.0, d: 4.2, ry: 1.2 }, { x: 93.0, z: 40.0, w: 4.8, d: 4.0, ry: 0.9 },
    { x: 88.0, z: 50.0, w: 5.0, d: 4.2, ry: 0.5 },
    // 서쪽 풍차 가도
    { x: -72.0, z: 92.0, w: 5.0, d: 4.2, ry: -0.5 }, { x: -80.5, z: 100.0, w: 4.8, d: 4.0, ry: 0.25 },
    { x: -64.0, z: 80.0, w: 5.0, d: 4.2, ry: 0.4 }
  ];
  const cottageSmoke = [];
  cottageDefs.forEach((c, i) => {
    const baseY = terrainHeight(c.x, c.z) - 0.12;
    const seed = 4200 + i * 13.7;
    const roofKey = i % 3 === 0 ? 'thatch' : (i % 3 === 1 ? 'tile' : 'slate');
    const r = addTownhouse(B, { x: c.x, z: c.z, ry: c.ry, w: c.w, d: c.d, stories: 2, h1: 2.6, h2: 2.0, jetty: 0.18, roofH: 2.5, roofKey, seed, baseY });
    if (r && r.smoke) cottageSmoke.push(r.smoke);
    boxColliders.push({ x1: c.x - c.d / 2 - 0.5, x2: c.x + c.d / 2 + 0.5, z1: c.z - c.w / 2 - 0.5, z2: c.z + c.w / 2 + 0.5 });
    out.houses.push({ x: c.x, z: c.z, w: c.w, d: c.d, ry: c.ry, kind: 'cottage' });
  });
  for (const s of cottageSmoke) smokeList.push(s);
  out.houses.push({ x: F.warehouse.pos[0], z: F.warehouse.pos[1], w: 10, d: 7, ry: Math.PI / 2, kind: 'barn' });
  out.houses.push({ x: F.stable.pos[0], z: F.stable.pos[1], w: 10, d: 6.5, ry: 0, kind: 'stable' });
  // ⑥ 2단계: 포부르 도로·부두 주변 통나무 울타리 · 창고·마구간 앞 화물과 건초
  {
    const gyF = (x, z) => terrainHeight(x, z) + 0.03;
    addLogFence(B, [[87.5, 4.5], [93.4, 5.0], [95.4, 11.6]], { groundY: gyF, h: 0.95 });
    addLogFence(B, [[87.5, -4.5], [93.4, -5.0], [95.4, -10.4]], { groundY: gyF, h: 0.95 });
    addLogFence(B, [[88.2, 8.8], [88.2, 15.8], [90.4, 15.8]], { groundY: gyF, h: 0.95 });
    // 창고 앞 적재장 — 통·상자·자루 + 등롱 1
    const wx = F.warehouse.pos[0], wz = F.warehouse.pos[1];
    for (const [dx, dz, s] of [[-6.0, 1.8, 1.0], [-6.3, 0.9, 0.9], [-5.6, 2.4, 0.86]]) addBarrel(B, wx + dx, terrainHeight(wx + dx, wz + dz), wz + dz, s);
    addCrate(B, wx - 5.4, terrainHeight(wx - 5.4, wz - 1.4), wz - 1.4, 0.85, 0.72, 0.85, 0.2);
    addCrate(B, wx - 5.2, terrainHeight(wx - 5.2, wz - 1.3) + 0.74, wz - 1.3, 0.62, 0.5, 0.62, 0.5);
    addSack(B, wx - 4.6, terrainHeight(wx - 4.6, wz - 2.2), wz - 2.2, 0.95, 0.3, 'clothCream');
    addSack(B, wx - 5.2, terrainHeight(wx - 5.2, wz - 2.5), wz - 2.5, 0.85, 1.2, 'clothCream', true);
    addLantern(B, wx - 6.1, wz + 3.4, terrainHeight(wx - 6.1, wz + 3.4), glowSpots);
    circles.push({ x: wx - 6.1, z: wz + 3.4, r: 0.3, }); poolSpots.push([wx - 6.1, terrainHeight(wx - 6.1, wz + 3.4) + 0.08, wz + 3.4 + 0.72, 2.5]); out.lanterns = (out.lanterns || 0) + 1;
    circles.push({ x: wx - 6.0, z: wz + 1.8, r: 0.9 });
    // 마구간 옆 건초 더미 2 + 여물통 + 말뚝울타리
    const sx0 = F.stable.pos[0], sz0 = F.stable.pos[1];
    addHayStack(B, sx0 - 6.8, terrainHeight(sx0 - 6.8, sz0 - 2.2), sz0 - 2.2, 0.78, 1.1);
    addHayStack(B, sx0 - 7.1, terrainHeight(sx0 - 7.1, sz0 + 1.6), sz0 + 1.6, 0.62, 2.0);
    addLogFence(B, [[sx0 - 8.6, sz0 - 4.2], [sx0 - 8.6, sz0 + 4.2]], { groundY: gyF, h: 0.9 });
    circles.push({ x: sx0 - 6.8, z: sz0 - 2.2, r: 1.15 }, { x: sx0 - 7.1, z: sz0 + 1.6, r: 0.95 });
    out.dockProps = 14;
  }
}
function mb(Mh, x, y, z) { return mulM(Mh, trsM(x, y, z)); }

/* ═════════════════════════════════════════════════════════════════════════════
   12. 부르가주 필지 28채 배치 · 중정 · 나무(InstancedMesh) · 풍차 날개 · 연기 · 글로우
   ═════════════════════════════════════════════════════════════════════════════ */
function buildCityHouses(B, circles, obbs, boxColliders, smokeList, out) {
  const lots = D.burgageLots;
  const byWard = new Map();
  lots.forEach((lot, i) => {
    const a = lot.angleDeg * Math.PI / 180;
    const ry = Math.PI / 2 - a;
    const w = lot.widthM - 0.08, d = lot.depthM - 0.12;
    const over = lot.overhangUpperFloor;
    const seed = 1300 + i * 17.31;
    const roofKey = (i % 5 === 1 || i % 5 === 3) ? 'tile' : 'slate';
    const r = addTownhouse(B, {
      x: lot.pos[0], z: lot.pos[1], ry, w, d, stories: lot.stories,
      jetty: over ? 0.42 : 0.04, h1: 3.05, h2: 2.45, h3: 2.2,
      roofH: 3.0 + rnd(seed) * 0.9, roofKey, seed, flowers: i % 3 === 0 || i % 7 === 4
    });
    if (r && r.smoke && (i % 3 === 0)) smokeList.push(r.smoke);
    obbs.push({ x: lot.pos[0], z: lot.pos[1], ca: Math.cos(a), sa: Math.sin(a), hw: w / 2 + 0.14, hd: d / 2 + 0.32, front: 0.62 });
    out.houses.push({ x: lot.pos[0], z: lot.pos[1], w, d, ry, kind: 'burgage', ward: lot.ward, eave: eaveExt(w, d, over ? 0.42 : 0.04, lot.stories) });
    if (!byWard.has(lot.ward)) byWard.set(lot.ward, []);
    byWard.get(lot.ward).push({ a: lot.angleDeg, id: lot.id });
  });
  // ── 2단계: 로텐부르크식 연속 가로벽 — 성문 가도 모서리 빈 필지 6채 채워 넣기 ──
  //    남(81.97°/98.03°) · 서(173°/187°) · 동(7.24°/352.76°), 반경 36.5m — 이웃 필지와 맞닿아 가로벽을 이어 준다.
  const infill = [
    { a: 81.97, ward: 'ward_se', w: 3.8, d: 9.4, stories: 3, roof: 'tile' },
    { a: 98.03, ward: 'ward_sw', w: 3.8, d: 9.4, stories: 2, roof: 'slate' },
    { a: 173.0, ward: 'ward_sw', w: 3.9, d: 9.2, stories: 2, roof: 'slate' },
    { a: 187.0, ward: 'ward_nw', w: 3.9, d: 9.2, stories: 3, roof: 'tile' },
    { a: 7.24, ward: 'ward_se', w: 3.8, d: 9.4, stories: 2, roof: 'tile' },
    { a: 352.76, ward: 'ward_ne', w: 3.8, d: 9.4, stories: 3, roof: 'slate' }
  ];
  infill.forEach((L2, k) => {
    const a = L2.a * Math.PI / 180, x = Math.cos(a) * 36.5, z = Math.sin(a) * 36.5;
    const ry = Math.PI / 2 - a, w = L2.w - 0.08, d = L2.d - 0.12, seed = 1900 + k * 23.7;
    const r = addTownhouse(B, {
      x, z, ry, w, d, stories: L2.stories, jetty: 0.42, h1: 3.05, h2: 2.45, h3: 2.2,
      roofH: 3.1 + rnd(seed) * 0.8, roofKey: L2.roof, seed, flowers: k % 2 === 0
    });
    if (r && r.smoke) smokeList.push(r.smoke);
    obbs.push({ x, z, ca: Math.cos(a), sa: Math.sin(a), hw: w / 2 + 0.14, hd: d / 2 + 0.32, front: 0.62 });
    out.houses.push({ x, z, w, d, ry, kind: 'burgage', ward: L2.ward, eave: eaveExt(w, d, 0.42, L2.stories) });
    out.infillHouses = (out.infillHouses || 0) + 1;
    if (!byWard.has(L2.ward)) byWard.set(L2.ward, []);
    byWard.get(L2.ward).push({ a: L2.a, id: 'infill_' + (k + 1) });
  });
  // 꽃상자 — 2층 창 아래 꽃상자 달린 기존 부르가주 필지 일부(시드 결정론)
  // (addTownhouse flowers 옵션은 인필·특정 필지에만 적용; 여기선 시드 기반 자동 선택)
  // 연속 가로벽 — 같은 구역 이웃 필지 사이 돌담 + 나무 대문
  for (const [, arr] of byWard) {
    arr.sort((p, q) => p.a - q.a);
    for (let i = 0; i < arr.length - 1; i++) {
      const am = ((arr[i].a + arr[i + 1].a) / 2) * Math.PI / 180;
      const rr = 40.3, x = Math.cos(am) * rr, z = Math.sin(am) * rr;
      const arc = ((arr[i + 1].a - arr[i].a) * Math.PI / 180) * rr;
      const gapLen = arc - (D.burgageLots[0].widthM - 0.08) - 0.16;
      if (gapLen < 0.5) continue;
      const ry = Math.PI / 2 - am;
      B.add('stone', boxG(gapLen, 2.3, 0.42), x, G + 1.15, z, 0, ry, 0);
      B.add('trim', boxG(gapLen + 0.14, 0.2, 0.58), x, G + 2.38, z, 0, ry, 0);
      B.add('wood', boxG(Math.min(1.25, gapLen - 0.35), 1.78, 0.3), x, G + 0.89, z, 0, ry, 0);
    }
  }
  // 내부 중정 4곳 — 잔디 원 + 울타리 + 우물
  for (const c of D.innerCourtyards) {
    B.add('grassPatch', circleG(c.radiusM, 20), c.pos[0], G + 0.06, c.pos[1]);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + 0.3;
      B.add('wood', boxG(0.18, 0.9, 0.18), c.pos[0] + Math.sin(a) * (c.radiusM - 0.4), G + 0.45, c.pos[1] + Math.cos(a) * (c.radiusM - 0.4));
    }
  }
  addWell(B, D.innerCourtyards[0].pos[0] + 0.7, D.innerCourtyards[0].pos[1] - 0.5);
  out.courtyardTrees = D.innerCourtyards.map((c) => [c.pos[0] - 0.8, c.pos[1] + 0.9]);
}

/* ═════════════════════════════════════════════════════════════════════════════
   12-a. 2단계 — 부르가주 거리 디테일 (빨랫줄 · 천막 차양 · 나무 화분 · 통·상자 · 손수레)
   ═════════════════════════════════════════════════════════════════════════════ */
function dressBurgageStreets(B, circles, glowSpots, out, poolSpots) {
  const P = (key, geo, x, y, z, rx = 0, ry = 0, rz = 0) => B.add(key, geo, x, y, z, rx, ry, rz);
  const polarXZ = (rr, deg) => { const a = deg * Math.PI / 180; return [Math.cos(a) * rr, Math.sin(a) * rr, a]; };
  // ① 빨랫줄 — 이웃 집 2층 벽 사이 (알레 틈 ~1.9m) 에 밧줄 + 널린 빨래
  // 3.3.1단계: 북쪽 NW·NE 구역(반경 38m) 필지 각도를 새 배치(194·202.5·211·219.5 / 320.5·329·337.5·346)에 동기화 · [a1, a2, 밪줄 반경]
  //   SE·SW·인필(반경 36.5)은 41.35, 북쪽 NW·NE(반경 38)는 42.85(전에는 41.35 라 집 벽 안에 들어가 있었다)
  const laundry = [[22.86, 31.71, 41.35], [139.43, 148.29, 41.35], [202.5, 211, 42.85], [329, 337.5, 42.85], [58.29, 67.14, 41.35], [112.86, 121.71, 41.35], [337.5, 346, 42.85]];
  laundry.forEach(([a1, a2, rr], k) => {
    const am = (a1 + a2) / 2 * Math.PI / 180;
    const mx = Math.cos(am) * rr, mz = Math.sin(am) * rr;
    const span = ((a2 - a1) * Math.PI / 180) * rr + 0.5;
    const ty = (Math.PI / 2) - am;   // 빨랫줄이 알레를 가로지르는 접선 방향
    P('clothCream', boxG(0.035, 0.035, span), mx, G + 4.35, mz, 0, ty, 0);
    const n = Math.max(2, Math.floor(span / 0.55));
    for (let i = 0; i < n; i++) {
      if (i % 3 === 1) continue;
      const t = (i - (n - 1) / 2) * 0.52;
      const ox = Math.sin(ty) * t, oz = Math.cos(ty) * t;
      const key = ['clothCream', 'clothRed', 'clothBlue', 'clothCream'][(i + k) % 4];
      const hh = 0.42 + 0.18 * rnd(k * 7.3 + i * 3.1), ww = 0.34 + 0.14 * rnd(k * 2.9 + i * 5.7);
      P(key, boxG(0.035, hh, ww), mx + ox, G + 4.35 - hh / 2 - 0.03, mz + oz, 0, ty, 0);
    }
  });
  // ② 1층 문·창 위 천막 차양 — 성문 가도·환상 도로 쪽 정면에 스트리프 천막 + 버침 기동
  // 3.3.1단계: [각도, 부착 반경] — SE·SW·인필(반경 36.5)은 41.25, 북쪽 NW·NE(반경 38)는 정면 벽 앞 42.75(전에는 41.25 라 집 벽 안에 들어가 있었다)
  const awnings = [[14, 41.25], [40.57, 41.25], [58.29, 41.25], [104, 41.25], [130.57, 41.25], [148.29, 41.25], [202.5, 42.75], [219.5, 42.75], [320.5, 42.75], [337.5, 42.75], [173.0, 41.25], [7.24, 41.25]];
  awnings.forEach(([deg, rr], k) => {
    const [x, z, a] = polarXZ(rr, deg);
    const ry = Math.PI / 2 - a, cloth = k % 2 === 0 ? 'clothStripeRed' : 'clothStripeBlue';
    const M = trsM(x, G + 3.05, z, 0, ry, 0);
    const PP = (key, geo, lx, ly, lz, rx = 0, ry2 = 0, rz = 0) => B.push(key, geo, mulM(M, trsM(lx, ly, lz, rx, ry2, rz)));
    PP(cloth, boxG(2.5, 0.06, 1.25), 0, 0.06, 0.6, 0.32, 0, 0);
    // 차양 앞 휘장 물결
    for (let i = 0; i < 4; i++) PP(cloth, boxG(0.6, 0.2, 0.04), -0.94 + i * 0.62, -0.2, 1.17, 0, 0, i % 2 ? 0.1 : -0.1);
    for (const sx of [-1, 1]) PP('wood', cylG(0.045, 0.055, 2.9, 6), sx * 1.18, -1.42, 1.12);
  });
  // ③ 통·상자·자루 무리 — 거리 모서리 8곳
  const stacks = [[80, 44.6, 1], [100, 45.2, 2], [170, 44.8, 1], [190, 45.0, 3], [10, 44.8, 2], [350, 44.4, 1], [124, 45.2, 2], [232, 45.0, 1]];
  stacks.forEach(([deg, rr, kind], k) => {
    const [x, z, a] = polarXZ(rr, deg); const ry = Math.PI / 2 - a;
    if (kind === 1) { addBarrel(B, x, G + 0.04, z, 1); addBarrel(B, x + Math.cos(a) * 0.62, G + 0.04, z + Math.sin(a) * 0.62, 0.9); addCrate(B, x + Math.sin(a) * 0.7, G + 0.04, z - Math.cos(a) * 0.7, 0.7, 0.55, 0.7, ry); }
    else if (kind === 2) { addCrate(B, x, G + 0.04, z, 0.8, 0.68, 0.8, ry); addCrate(B, x + 0.24, G + 0.72, z + 0.1, 0.6, 0.5, 0.6, ry + 0.3); addSack(B, x - 0.75, G + 0.04, z + 0.2, 0.95, ry, 'clothCream'); }
    else { addBarrel(B, x, G + 0.04, z, 1.05); addBarrel(B, x + 0.66, G + 0.04, z - 0.18, 0.95); addBarrel(B, x + 0.26, G + 0.04, z + 0.66, 0.9); addSack(B, x - 0.62, G + 0.04, z + 0.34, 1.0, ry, 'clothCream', true); }
    circles.push({ x, z, r: 0.72 });
  });
  // ④ 손수레 1대 (남문 대가로 모서리) — 통 2 + 자루
  // 3단계: @MUSE Batch 27 SF3D .glb 손수레로 교체 — 이 절차 손수레는 미로드 시 폴백 배치
  {
    const [x, z, a] = polarXZ(45.2, 96.5); const ry = Math.PI / 2 - a;
    const FBH = new Batch(B.mats, 'ArdenHandcartFallback');
    const M = trsM(x, G + 0.05, z, 0, ry, 0);
    const PP = (key, geo, lx, ly, lz, rx = 0, ry2 = 0, rz = 0) => FBH.push(key, geo, mulM(M, trsM(lx, ly, lz, rx, ry2, rz)));
    PP('wood', boxG(1.5, 0.14, 0.95), 0, 0.72, 0);
    for (const sx of [-1, 1]) PP('wood', boxG(0.08, 0.42, 0.95), sx * 0.72, 0.94, 0);
    for (const sz of [-1, 1]) PP('wood', boxG(1.5, 0.42, 0.07), 0, 0.94, sz * 0.46);
    for (const sx of [-1, 1]) PP('wood', cylG(0.42, 0.42, 0.1, 12), sx * 0.28, 0.44, 0.56, Math.PI / 2, 0, 0);
    PP('wood', boxG(0.09, 0.09, 1.6), 0.72, 0.62, -0.8); PP('wood', boxG(0.09, 0.09, 1.6), -0.72, 0.62, -0.8);
    PP('wood', cylG(0.3, 0.32, 0.5, 8), -0.3, 1.1, 0); PP('clothCream', sphG(0.34, 0.24, 0.28, 8), 0.32, 1.1, 0.05);
    (out.fallback || (out.fallback = {})).handcart = FBH.finalize();
    circles.push({ x, z, r: 1.0 });
  }
  // ⑥ 인필 필지(성문 가도 모서리 6채)의 가도 측 긴 벽면 — 벽부착 등롱·나무 간판·통·벤치로 가로벽을 살린다
  const INFL = [{ a: 81.97, w: 3.8, d: 9.4 }, { a: 98.03, w: 3.8, d: 9.4 }, { a: 173.0, w: 3.9, d: 9.2 }, { a: 187.0, w: 3.9, d: 9.2 }, { a: 7.24, w: 3.8, d: 9.4 }, { a: 352.76, w: 3.8, d: 9.4 }];
  INFL.forEach((L, i) => {
    const a = L.a * Math.PI / 180, cx = Math.cos(a) * 36.5, cz = Math.sin(a) * 36.5, ry = Math.PI / 2 - a;
    const lx = [Math.sin(a), -Math.cos(a)];                        // 로컬 +X 방향
    const tx = Math.abs(Math.cos(a)) > Math.abs(Math.sin(a)) ? cx : 0, tz = Math.abs(Math.cos(a)) > Math.abs(Math.sin(a)) ? 0 : cz;
    const sd = ((tx - cx) * lx[0] + (tz - cz) * lx[1]) >= 0 ? 1 : -1;
    const M = trsM(cx, G, cz, 0, ry, 0);
    const PP = (key, geo, px2, py2, pz2, rx = 0, ry2 = 0, rz = 0) => B.push(key, geo, mulM(M, trsM(px2, py2, pz2, rx, ry2, rz)));
    // 가도 갈 발코니형 벽등롱 2기
    for (const z0 of [-2.6, 2.4]) {
      const wx = new THREE.Vector3(sd * (L.w / 2 + 0.08), 3.25, z0).applyMatrix4(M);
      const wd = new THREE.Vector3(sd * lx[0], 0, sd * lx[1]);
      const [ex, ez] = addWallLantern(B, wx.x, wx.y, wx.z, wd.x, wd.z, glowSpots);
      poolSpots.push([ex, G + 0.105, ez, 2.2]);
    }
    // 사각 나무 간판 (짝수 인필) — 깃대 + 걸린 판
    if (i % 2 === 0) {
      PP('iron', boxG(0.05, 0.05, 0.85), sd * (L.w / 2 + 0.36), 4.2, 0.2);
      PP('wood', boxG(0.07, 0.62, 0.9), sd * (L.w / 2 + 0.5), 3.72, 0.2);
      PP('gold', boxG(0.09, 0.26, 0.26), sd * (L.w / 2 + 0.5), 3.72, 0.2);
      PP('iron', boxG(0.04, 0.24, 0.04), sd * (L.w / 2 + 0.4), 4.02, -0.14);
      PP('iron', boxG(0.04, 0.24, 0.04), sd * (L.w / 2 + 0.4), 4.02, 0.54);
    }
    // 벽 한쪽 발치 통 2 + 상자
    PP('wood', cylG(0.28, 0.31, 0.7, 8), sd * (L.w / 2 + 0.36), 0.35, -3.6);
    PP('wood', cylG(0.26, 0.29, 0.64, 8), sd * (L.w / 2 + 0.38), 0.32, -3.0);
    PP('wood', boxG(0.55, 0.5, 0.55), sd * (L.w / 2 + 0.32), 0.25, 3.5, 0, 0.2, 0);
    const cw = new THREE.Vector3(sd * (L.w / 2 + 0.5), 0, -3.3).applyMatrix4(M);
    circles.push({ x: cw.x, z: cw.z, r: 0.62 });
  });
  // ⑦ 나무 화분 6개 — 정면 입구 옆 (부르가주 거리) · [각도, 좌우, 반경]
  for (const [deg, side, rr] of [[31.71, 1, 42.15], [49.43, -1, 42.15], [121.71, 1, 42.15], [157.14, -1, 42.15], [211, 1, 43.65], [329, -1, 43.65]]) {
    const a = deg * Math.PI / 180;
    // 화분은 집 정면(바깥쪽) 살짝 앞·앞으로
    const px = Math.cos(a) * rr - Math.sin(a) * 1.15 * side, pz = Math.sin(a) * rr + Math.cos(a) * 1.15 * side;
    addCrate(B, px, G + 0.04, pz, 0.62, 0.42, 0.62, Math.PI / 2 - a);
    out.bushes.push([px, G + 0.4, pz, 0.42]);
  }
}

function buildTrees(group, out, boxColliders, circles) {
  /* 3.5.0 (@MUSE Batch 30) — 절차 저폴리 나무(icosahedron·cone·원기둥)·덤불(ico) 인스턴스 전면 철거(0기).
     SF3D .glb 10종을 종류당 InstancedMesh 1콜로 실배치한다 (실체 메시는 비동기 GLB 로드 뒤 buildBatch30).
     배치표 [x, z, sc, rotDeg, yOff] — y = terrainHeight(x,z) + yOff (도시 G · 숲 landHeight), bottom-center 정규화 → 바닥 밀착 0.000m */
  const forestSpots = {
    oak: [
      [42.3, -46.1, 0.80], [-30.8, -54.5, 0.85],            // 츠빙거 회랑(북동·북서)
      [19.7, 21.4, 0.62], [-21.3, 21.4, 0.60],              // 중정 SE·SW
      [-20.6, 105.8, 1.05], [24.1, 110.2, 1.00],            // 외곽 숲 · 바비칸 남측 진입로 좌우
      [-95.2, -67.2, 1.05], [55.4, 114.4, 0.95]            // 외곽 숲 북서 · 남동
    ],
    pine: [
      [-56.9, -26.0, 0.72],                                 // 츠빙거 회랑(서)
      [-124.5, 79.2, 1.12], [-104.5, 78.8, 0.95],           // 풍차 언덕 서측 숲
      [11.8, 120.1, 1.00], [24.3, 89.9, 0.92], [-24.7, 105.6, 0.96],   // 바비칸 진입로·남동 숲
      [85.2, 77.0, 1.15],                                   // 동남 숲
      [26.5, -116.0, 1.05], [-62.4, -102.7, 0.95], [-134.5, -52.6, 1.05], [51.1, -110.2, 1.00]   // 외곽 숲 북·북서
    ],
    cypress: [
      [30.8, 54.5, 0.80], [56.9, 26.0, 0.78], [-42.3, 46.1, 0.80],     // 츠빙거 회랑 남·동·서 (회랑 가로수)
      [-12.6, -1.4, 0.55], [12.6, -1.4, 0.55],              // 광장 북 모서리 (성채 가도 입구 쌍)
      [-25.8, -13.1, 0.50], [24.2, -13.1, 0.50]             // 중정 NW·NE
    ],
    shrub: [
      [37.2, 29.1, 0.62], [21.7, -41.7, 0.58], [-18.0, -43.4, 0.54], [-37.0, -28.9, 0.56], [-36.6, 29.6, 0.60],   // 성안 환상 녹지 (3.4.1 덤불 자리)
      [22.4, 18.9, 0.50], [-18.6, 18.9, 0.46]               // 중정 SE·SW
    ]
  };
  // 부르가주 가로 화분 6개(3.4.1 나무 화분) 중 2곳 — 상자 윗면(G+0.46)에 소형 관목
  const potShrubs = [];
  for (const bi of [0, 2]) { const b = (out.bushes || [])[bi]; if (b) potShrubs.push([b[0], b[2], 0.34, null, 0.46]); }
  forestSpots.shrub = forestSpots.shrub.concat(potShrubs);

  // 정원·조경 소품 — 중앙 광장 · 대성당 앞 · 성채 둔턱 앞 빈 공간에 절제 배치 (충돌·NPC·문 겹침 0) · 목책 문은 밀밭 동쪽 입구 2곳
  const decorSpots = {
    planter: [
      [5.2, -9.9, 1.00, 180],                               // 성채 둔턱 앞 우측
      [-5.8, 16.9, 0.95, 0], [5.8, 16.9, 0.95, 0],          // 중앙 광장 남변 (대가로 진입로 좌우)
      [8.8, 16.4, 0.90, 46.5]                               // 광장 남동 모서리
    ],
    bench: [
      [4.9, 8.1, 0.95, 88.8],                               // 분수 동측 — 분수 바라봄
      [-4.9, 8.1, 0.95, 271.2],                             // 분수 서측 — 대성당 앞 · 분수 바라봄
      [9.9, 13.7, 1.00, 60.1]                               // 광장 동남 (길드홀 남측 모서리)
    ],
    hedge: [
      [-6.4, -1.2, 1.00, 180], [6.4, -1.2, 1.00, 180]       // 광장 북변 — 성채 가도 입구 좌우
    ],
    trellis: [
      [-5.2, -9.9, 1.00, 180]                               // 성채 둔턱 앞 좌측 — 장미 아치
    ],
    statue: [
      [-4.7, 9.7, 1.00, 290]                                // 대성당 앞 광장 — 천사 석상
    ],
    fence: [
      [-90.6, 22.0, 1.00, 90], [-100.6, 0.0, 1.00, 90]      // 밀밭 1·2 동쪽 입구 목책 문
    ]
  };
  out.b30Spots = Object.assign({}, forestSpots, decorSpots);
  out.b30Decor = decorSpots;
  const nO = forestSpots.oak.length, nP = forestSpots.pine.length, nC = forestSpots.cypress.length, nS = forestSpots.shrub.length;
  out.trees = { broad: nO, conif: nP, cypress: nC, total: nO + nP + nC, bushes: nS, angularLegacy: 0 };
}

function buildWindmills(group, out, mats) {
  const blades = [];
  for (let k = 0; k < 4; k++) {
    const g1 = boxG(0.22, 5.6, 0.18); g1.translate(0, 2.8, 0);
    const g2 = boxG(1.0, 3.4, 0.09); g2.translate(0.56, 3.7, 0.06);
    const g3 = boxG(1.24, 0.11, 0.14); g3.translate(0.56, 1.95, 0.08);
    const merged = mergeGeometries([g1.toNonIndexed(), g2.toNonIndexed(), g3.toNonIndexed()], false);
    g1.dispose(); g2.dispose(); g3.dispose();
    merged.rotateZ(k * Math.PI / 2);
    blades.push(merged);
  }
  const bladeGeo = mergeGeometries(blades, false);
  for (const b of blades) b.dispose();
  const spinners = [];
  for (const wm of out.windmills) {
    const sp = new THREE.Mesh(bladeGeo, mats.wood);
    sp.name = 'WindmillSails'; sp.position.copy(wm.hub);
    sp.rotation.order = 'YXZ'; sp.rotation.y = wm.ry;
    sp.castShadow = true; sp.receiveShadow = false; sp.frustumCulled = false;
    group.add(sp); spinners.push(sp);
  }
  return spinners;
}

function buildSmoke(group, smokeList) {
  const tex = makeSmokeTexture();
  const sprites = [];
  const n = Math.min(smokeList.length, 10);
  for (let i = 0; i < n; i++) {
    const mat = new THREE.SpriteMaterial({ map: tex, color: 0xe9e3d7, transparent: true, opacity: 0.30, depthWrite: false });
    const sp = new THREE.Sprite(mat);
    sp.position.set(smokeList[i][0], smokeList[i][1], smokeList[i][2]);
    sp.userData = { base: smokeList[i], phase: i * 1.37, speed: 0.42 + (i % 3) * 0.08 };
    group.add(sp); sprites.push(sp);
  }
  return sprites;
}

function buildGlows(group, glowSpots) {
  // 2단계: 스프라이트 수십 개(드로우콜 N) → 단일 가산 Points 셰이더 1콜 (점등 흔들림도 버텍스에서)
  const n = glowSpots.length;
  const pos = new Float32Array(n * 3), size = new Float32Array(n), phase = new Float32Array(n), col = new Float32Array(n * 3);
  glowSpots.forEach((g, i) => {
    pos[i * 3] = g[0]; pos[i * 3 + 1] = g[1]; pos[i * 3 + 2] = g[2];
    size[i] = g[3]; phase[i] = (g[0] * 1.7 + g[2] * 0.9) % 6.28;
    col[i * 3] = g[4] ?? 1.0; col[i * 3 + 1] = g[5] ?? 0.70; col[i * 3 + 2] = g[6] ?? 0.35;
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
  geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  const mat = new THREE.ShaderMaterial({
    name: 'ArdenGlowPoints',
    uniforms: { uTime: { value: 0 }, uScale: { value: 1000 } },
    vertexShader: `attribute float aSize; attribute float aPhase; attribute vec3 aColor;
      uniform float uTime; uniform float uScale; varying vec3 vCol; varying float vFl;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float fl = 1.0 + 0.07 * sin(uTime * 9.2 + aPhase) + 0.04 * sin(uTime * 21.3 + aPhase * 1.7);
        vFl = fl; vCol = aColor;
        gl_PointSize = clamp(aSize * uScale * fl / max(0.6, -mv.z), 1.5, 420.0);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `varying vec3 vCol; varying float vFl;
      void main() {
        vec2 p = gl_PointCoord - 0.5; float r = length(p) * 2.0;
        if (r > 1.0) discard;
        float core = exp(-r * r * 9.0);
        float halo = pow(max(0.0, 1.0 - r), 2.4) * 0.5;
        vec3 c = vCol * (core * 1.15 + halo) * vFl;
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, fog: false
  });
  const mesh = new THREE.Points(geo, mat); mesh.name = 'ArdenGlowPoints'; mesh.frustumCulled = false; mesh.renderOrder = 6;
  group.add(mesh);
  return { mesh, mat };
}

function buildLightPools(group, spots) {
  // 가로등·화로 발밑의 호박빛 바닥 반사 풀 — 한 장의 가산 메시로 병합 (드로우콜 1)
  const tex = makeGlowTexture();
  const P = [], N = [], U = [];
  for (const g of spots) {
    const [x, y, z] = g; const R = g[3] ?? 2.2, seg = 14;
    for (let i = 0; i < seg; i++) {
      const a0 = i / seg * Math.PI * 2, a1 = (i + 1) / seg * Math.PI * 2;
      const v1 = [x + Math.cos(a0) * R, z + Math.sin(a0) * R], v2 = [x + Math.cos(a1) * R, z + Math.sin(a1) * R];
      for (const v of [[x, z], v2, v1]) { P.push(v[0], y, v[1]); N.push(0, 1, 0); U.push(0.5 + (v[0] - x) / (2 * R), 0.5 + (v[1] - z) / (2 * R)); }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  const mat = new THREE.MeshBasicMaterial({ name: 'ArdenLightPools', map: tex, color: 0xffb05a, transparent: true, opacity: 0.34, blending: THREE.AdditiveBlending, depthWrite: false, fog: true });
  const mesh = new THREE.Mesh(geo, mat); mesh.name = 'ArdenLightPools'; mesh.renderOrder = 3;
  group.add(mesh);
  return { mesh, mat, tex };
}

/* ═════════════════════════════════════════════════════════════════════════════
   12-b. 2단계 — 분수 잔물결 GLSL + 물줄기 파티클 · 밀 이삭 InstancedMesh
   ═════════════════════════════════════════════════════════════════════════════ */
const FOUNT_VERT = /* glsl */`
varying vec2 vLocal; varying vec3 vWorld;
void main() {
  vLocal = position.xz;
  vec4 wp = modelMatrix * vec4(position, 1.0); vWorld = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const FOUNT_FRAG = /* glsl */`
uniform float uTime; uniform float uR;
uniform vec3 uDeep; uniform vec3 uShallow; uniform vec3 uFoam; uniform vec3 uSun;
varying vec2 vLocal; varying vec3 vWorld;
void main() {
  float r = length(vLocal); float a = atan(vLocal.y, vLocal.x);
  float rip = sin(r * 21.0 - uTime * 5.0) * 0.5 + 0.5;
  float rip2 = sin(r * 37.0 - uTime * 7.3 + a * 3.0) * 0.5 + 0.5;
  float wob = sin(a * 5.0 + uTime * 1.3 + r * 6.0) * 0.5 + 0.5;
  vec3 base = mix(uDeep, uShallow, 0.32 + 0.34 * rip * wob + 0.16 * rip2);
  float foamC = (1.0 - smoothstep(0.06, 0.55, r)) * (0.55 + 0.45 * sin(uTime * 16.0 + r * 40.0));
  float foamE = smoothstep(uR - 0.34, uR - 0.05, r) * (0.55 + 0.45 * sin(a * 26.0 + uTime * 3.2));
  float foam = clamp(foamC + foamE, 0.0, 1.0);
  vec2 dir = vLocal / max(r, 0.001);
  float wv = sin(r * 21.0 - uTime * 5.0 + a * 2.0);
  vec3 N = normalize(vec3(dir.x * 0.16 + wv * 0.2, 1.0, dir.y * 0.16 + wv * 0.16));
  vec3 V = normalize(cameraPosition - vWorld);
  vec3 H = normalize(normalize(vec3(-0.45, 0.72, 0.52)) + V);
  float spec = pow(max(dot(N, H), 0.0), 110.0) * 0.95 + pow(max(dot(N, H), 0.0), 20.0) * 0.10;
  vec3 col = base + uSun * spec;
  col = mix(col, uFoam, foam * 0.58);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const FOUNT_P_VERT = /* glsl */`
uniform float uTime; uniform float uScale;
attribute vec3 aVel; attribute float aPhase; attribute float aLife; attribute float aSize;
varying float vA;
void main() {
  float t = fract(uTime / aLife + aPhase) * aLife;
  vec3 p = position + aVel * t + vec3(0.0, -4.9, 0.0) * t * t;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vA = smoothstep(0.0, 0.07, t) * (1.0 - smoothstep(aLife * 0.86, aLife, t));
  gl_PointSize = clamp(aSize * uScale / max(0.8, -mv.z), 1.0, 30.0);
  gl_Position = projectionMatrix * mv;
}`;
const FOUNT_P_FRAG = /* glsl */`
uniform sampler2D uDrop; uniform vec3 uColor;
varying float vA;
void main() {
  vec4 t = texture2D(uDrop, gl_PointCoord);
  gl_FragColor = vec4(uColor * mix(vec3(1.0), t.rgb, 0.7), t.a * vA);
}`;
function buildFountainFX(group, fount) {
  const out = { mats: [], meshes: [], pmat: null, dropTex: null, points: null };
  for (const d of fount.discs) {
    const mat = new THREE.ShaderMaterial({
      name: 'ArdenFountainWater',
      uniforms: {
        uTime: { value: 0 }, uR: { value: d.r },
        uDeep: { value: new THREE.Color(0x1c6478) }, uShallow: { value: new THREE.Color(0x59c2c6) },
        uFoam: { value: new THREE.Color(0xdbf3f1) }, uSun: { value: new THREE.Color(0xffd8a2) }
      },
      vertexShader: FOUNT_VERT, fragmentShader: FOUNT_FRAG
    });
    const m = new THREE.Mesh(discWaterG(d.r, 28), mat);
    m.name = 'ArdenFountainWater'; m.position.set(d.x, d.y, d.z); m.renderOrder = 4;
    group.add(m); out.mats.push(mat); out.meshes.push(m);
  }
  const origins = [], vels = [], phases = [], lifes = [], sizes = [];
  const J = fount.jet;
  if (J) {
    // ① 중심 물기둥 — 꼭대기에서 솟았다가 상단 대야로 낙하
    const N1 = 30, gUp = 2.7;
    const life1 = (gUp + Math.sqrt(gUp * gUp + 2 * 9.8 * (J.y - J.yUpper))) / 9.8;
    for (let i = 0; i < N1; i++) {
      const a = (i / N1) * Math.PI * 2 + (i % 3) * 0.4, sp = 0.26 + 0.26 * rnd(i * 3.1 + 7);
      origins.push(J.x + Math.cos(a) * 0.05, J.y, J.z + Math.sin(a) * 0.05);
      vels.push(Math.cos(a) * sp, gUp, Math.sin(a) * sp);
      phases.push(rnd(i * 5.3)); lifes.push(life1); sizes.push(0.105 + 0.06 * rnd(i * 1.7));
    }
    // ② 상단 대야 테두리를 넘쳐 흐르는 낙수 96줄기
    const N2 = 96, gUp2 = 0.22;
    const life2 = (gUp2 + Math.sqrt(gUp2 * gUp2 + 2 * 9.8 * (J.yUpper - J.yLower))) / 9.8;
    for (let i = 0; i < N2; i++) {
      const a = (i / N2) * Math.PI * 2 + rnd(i * 2.3) * 0.08, rr = J.rUpper + 0.34;
      origins.push(J.x + Math.cos(a) * rr, J.yUpper + 0.03, J.z + Math.sin(a) * rr);
      vels.push(Math.cos(a) * 0.10, gUp2, Math.sin(a) * 0.10);
      phases.push(rnd(i * 7.9 + 3)); lifes.push(life2); sizes.push(0.08 + 0.05 * rnd(i * 4.1));
    }
  }
  if (origins.length) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(origins, 3));
    geo.setAttribute('aVel', new THREE.Float32BufferAttribute(vels, 3));
    geo.setAttribute('aPhase', new THREE.Float32BufferAttribute(phases, 1));
    geo.setAttribute('aLife', new THREE.Float32BufferAttribute(lifes, 1));
    geo.setAttribute('aSize', new THREE.Float32BufferAttribute(sizes, 1));
    out.dropTex = makeDropletTexture();
    out.pmat = new THREE.ShaderMaterial({
      name: 'ArdenFountainSpray',
      uniforms: { uTime: { value: 0 }, uScale: { value: 1000 }, uDrop: { value: out.dropTex }, uColor: { value: new THREE.Color(0xf4fcff) } },
      vertexShader: FOUNT_P_VERT, fragmentShader: FOUNT_P_FRAG,
      transparent: true, depthWrite: false, blending: THREE.NormalBlending
    });
    out.points = new THREE.Points(geo, out.pmat); out.points.name = 'ArdenFountainSpray'; out.points.frustumCulled = false; out.points.renderOrder = 5;
    group.add(out.points);
  }
  return out;
}

/* 밀 이삭 다발 지오메트리 — 가는 줄기 4 + 이삭 3 + 잎 2 = 9쿼드(18 tri) · 정점 색 */
function makeWheatTuftGeo() {
  const P = [], N = [], U = [], C = [];
  const quad = (bx, bz, y0, w, h, lx, lz, yaw, cBot, cTop) => {
    const dx = Math.cos(yaw) * w / 2, dz = Math.sin(yaw) * w / 2;
    const tx = bx + lx, tz = bz + lz;
    const v = [[bx - dx, y0, bz - dz, cBot], [bx + dx, y0, bz + dz, cBot], [tx + dx * 0.7, y0 + h, tz + dz * 0.7, cTop], [tx - dx * 0.7, y0 + h, tz - dz * 0.7, cTop]];
    for (const k of [0, 1, 2, 0, 2, 3]) { const t = v[k]; P.push(t[0], t[1], t[2]); N.push(0, 1, 0); U.push(k % 3 === 0 ? 0 : 1, 0); C.push(t[3][0], t[3][1], t[3][2]); }
  };
  const stemB = [0.30, 0.21, 0.09], stemT = [0.78, 0.58, 0.22], earB = [0.90, 0.70, 0.26], earT = [1.0, 0.86, 0.42], leafB = [0.36, 0.34, 0.13], leafT = [0.72, 0.62, 0.24];
  quad(-0.05, 0.03, 0, 0.065, 0.66, -0.03, 0.01, 0.3, stemB, stemT);
  quad(0.06, -0.02, 0, 0.065, 0.70, 0.04, -0.03, 1.2, stemB, stemT);
  quad(0.01, 0.07, 0, 0.06, 0.60, 0.01, 0.05, 2.1, stemB, stemT);
  quad(-0.03, -0.06, 0, 0.06, 0.64, -0.02, -0.06, 2.9, stemB, stemT);
  quad(-0.05, 0.03, 0.62, 0.125, 0.30, -0.01, 0.0, 0.3, earB, earT);
  quad(0.06, -0.02, 0.66, 0.125, 0.30, 0.02, -0.01, 1.2, earB, earT);
  quad(-0.01, 0.0, 0.52, 0.115, 0.28, 0.0, 0.0, 1.75, earB, earT);
  quad(0.03, 0.0, 0.0, 0.085, 0.52, 0.22, 0.06, 0.85, leafB, leafT);
  quad(-0.03, 0.0, 0.0, 0.085, 0.48, -0.2, -0.08, 2.4, leafB, leafT);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  return g;
}
function buildWheatTufts(group, tufts) {
  const geo = makeWheatTuftGeo();
  const mat = new THREE.MeshStandardMaterial({ name: 'arden_wheat_tuft', vertexColors: true, roughness: 0.9, metalness: 0, side: THREE.DoubleSide });
  mat.userData = { touchupSkip: true };   // 정점 색이 실제 알베도 — 터치업(과노출 클램프)이 흰 승수 색을 깎지 않게 보존
  const mesh = new THREE.InstancedMesh(geo, mat, tufts.length);
  mesh.name = 'ArdenWheatTufts';
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Pv = new THREE.Vector3(), Sv = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), C = new THREE.Color();
  tufts.forEach((t, i) => {
    Q.setFromAxisAngle(up, t[3]);
    Sv.set(t[4], t[4] * (0.88 + 0.26 * ((i * 37) % 7) / 7), t[4]);
    M.compose(Pv.set(t[0], t[1], t[2]), Q, Sv);
    mesh.setMatrixAt(i, M);
    C.setRGB(0.92 + 0.14 * ((i * 13) % 5) / 5, 0.9 + 0.12 * ((i * 7) % 5) / 5, 0.86 + 0.10 * ((i * 3) % 4) / 4);
    mesh.setColorAt(i, C);
  });
  mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = false; mesh.receiveShadow = false; mesh.frustumCulled = false;
  group.add(mesh);
  return mesh;
}

/* ═════════════════════════════════════════════════════════════════════════════
   12-c. 3.3단계 — 내성 성채 둔턱 풀 포기 (작은 잔디 다발 InstancedMesh 1콜)
   · 둔턱 표면(slopeBand 와 같은 해석식) 위에만 드문드문 올리고 4cm 뭍어 뿌리 고정 → 뜨거나 둔턱 밖으로 튀어나오는 조각 0
   · 흙 패치·기슭·상단 림·계단 절토면(shader 와 같은 식)에는 심지 않는다 — 잔디 있는 곳에만
   ═════════════════════════════════════════════════════════════════════════════ */
function moundSurfacePoint(theta, t) {
  const rb = MOUND_BAND.rBot * citadelSkirtWarp(theta, 0), rt = MOUND_BAND.rTop;
  const r = rb * (1 - t) + rt * t;
  return { x: CIT_X + r * Math.sin(theta), y: MOUND_BAND.yBot + (MOUND_BAND.yTop - MOUND_BAND.yBot) * t, z: CIT_Z + r * Math.cos(theta) };
}
/** shader(aDirt) 와 같은 흙/이끼 마스크를 JS 로 재현 — 풀 포기 배치 필터용 (0=순수 잔디 … 1=흙) */
function moundDirtAt(x, y, z) {
  const dx = x, dz = z + 34.0;
  const foot = 1 - smoothT(0.55, 1.75, y), rim = smoothT(7.05, 8.10, y);
  const stair = (1 - smoothT(2.35, 4.55, Math.abs(dx))) * smoothT(-21.0, -18.6, dz);
  const pn = Math.sin(dx * 0.52 + 1.3) * Math.sin(dz * 0.47 - 0.6)
    + 0.62 * Math.sin(dx * 1.31 + dz * 0.87 + 2.1)
    + 0.30 * Math.sin(y * 2.35 + dx * 0.9 - dz * 0.42);
  const patch = smoothT(0.58, 1.22, pn);
  const dirt = Math.max(Math.max(foot * 0.88, rim * 0.72), Math.max(stair * 0.94, patch * 0.62 * (1 - stair)));
  return clamp01(dirt);
}
/** 잔디 포기 지오메트리 — 가는 잎 6장(쿼드 6 · 12 tri) · 정점 색(뿌리 짙은 풀빛 → 끝 연한 볕빛) */
function makeMoundGrassTuftGeo() {
  const P = [], N = [], U = [], C = [];
  const quad = (bx, bz, w, h, lx, lz, yaw, cBot, cTop) => {
    const dx = Math.cos(yaw) * w / 2, dz = Math.sin(yaw) * w / 2;
    const tx = bx + lx, tz = bz + lz;
    const v = [[bx - dx, 0, bz - dz, cBot], [bx + dx, 0, bz + dz, cBot], [tx + dx * 0.55, h, tz + dz * 0.55, cTop], [tx - dx * 0.55, h, tz - dz * 0.55, cTop]];
    for (const k of [0, 1, 2, 0, 2, 3]) { const t = v[k]; P.push(t[0], t[1], t[2]); N.push(0, 1, 0); U.push(k % 2, 0); C.push(t[3][0], t[3][1], t[3][2]); }
  };
  // 선형 공간 잔디 색 — paintMoundGrass 알베도(선형 ≈ 0.09/0.18/0.03) 보다 약간 밝게: 풀잎 끝에 볕이 물든 톤
  const cb = [0.092, 0.190, 0.046], ct = [0.225, 0.360, 0.110];
  quad(-0.05, 0.04, 0.070, 0.30, -0.11, 0.05, 0.4, cb, ct);
  quad(0.07, -0.03, 0.070, 0.36, 0.15, -0.06, 1.3, cb, ct);
  quad(0.01, 0.08, 0.065, 0.27, 0.02, 0.15, 2.1, cb, ct);
  quad(-0.04, -0.07, 0.065, 0.40, -0.10, -0.16, 2.9, cb, ct);
  quad(0.02, 0.01, 0.068, 0.45, 0.05, 0.03, 0.9, cb, ct);
  quad(-0.01, -0.02, 0.062, 0.24, -0.16, -0.02, 1.8, cb, ct);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  return g;
}
function buildMoundGrassTufts(group) {
  const rng = createSeededRng(3313);
  const spots = [];
  const thMin = MOUND_BAND.gap + 0.17, thMax = Math.PI * 2 - MOUND_BAND.gap - 0.17;
  for (let i = 0; i < 1800 && spots.length < 168; i++) {
    const th = thMin + rng() * (thMax - thMin);
    const t = 0.20 + rng() * 0.60;
    const p = moundSurfacePoint(th, t);
    if (moundDirtAt(p.x, p.y, p.z) > 0.16) continue;                 // 흙·이끼·계단 옆·림 — 심지 않음
    // 너무 가까운 포기끼리 붙지 않게
    let ok = true;
    for (const s of spots) if ((s[0] - p.x) ** 2 + (s[2] - p.z) ** 2 < 0.50) { ok = false; break; }
    if (!ok) continue;
    spots.push([p.x, p.y - 0.04, p.z, rng() * Math.PI * 2, 0.80 + rng() * 0.55]);
  }
  const geo = makeMoundGrassTuftGeo();
  const mat = new THREE.MeshStandardMaterial({ name: 'arden_mound_grass_tuft', vertexColors: true, roughness: 0.95, metalness: 0, side: THREE.DoubleSide });
  mat.userData = { touchupSkip: true };   // 둔턱 잔디 포기 — 손튜닝 정점 색 보존(DarkEngine 터치업 v1.1)
  const mesh = new THREE.InstancedMesh(geo, mat, spots.length);
  mesh.name = 'ArdenMoundGrassTufts';
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Pv = new THREE.Vector3(), Sv = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), C = new THREE.Color();
  spots.forEach((s, i) => {
    Q.setFromAxisAngle(up, s[3]);
    Sv.set(s[4], s[4] * (0.90 + 0.22 * ((i * 29) % 7) / 7), s[4]);
    M.compose(Pv.set(s[0], s[1], s[2]), Q, Sv);
    mesh.setMatrixAt(i, M);
    const k = 0.86 + 0.26 * ((i * 17) % 5) / 5;
    C.setRGB(k * (0.96 + 0.08 * ((i * 7) % 3) / 3), k, k * (0.88 + 0.10 * ((i * 5) % 4) / 4));
    mesh.setColorAt(i, C);
  });
  mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = false; mesh.receiveShadow = false; mesh.frustumCulled = false;
  group.add(mesh);
  mesh.userData.tufts = spots.length;
  return mesh;
}

/* ═════════════════════════════════════════════════════════════════════════════
   13. 재질 세트
   ═════════════════════════════════════════════════════════════════════════════ */
/* 3.5단계: 성벽·성탑 '시멘트 느낌' 제거 — 월드 높이(y) 기반 하단 습기 그라데이션 + 은은한 이끼를 프래그먼트에서 가산
   · 지오메트리·충돌·드로우콜·예산 증가 0 (기존 stone/base/trim/soot 메티리얼 셰이더만 주입)
   · 1.1m 아래(해자·지면)는 짙은 습기로 어둡고 녹색빛, 4.4m 위로 갈수록 원래 석재 색으로 빠진다 */
function applyStoneWeathering(m, strength = 0.62) {
  const k = strength.toFixed(2);
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vArdenWPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vArdenWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vArdenWPos;')
      .replace('#include <color_fragment>', `#include <color_fragment>
  {
    float aH = vArdenWPos.y;
    float aDamp = (1.0 - smoothstep(1.1, 4.4, aH)) * ${k};
    float aMossN = sin(vArdenWPos.x * 1.9 + vArdenWPos.z * 1.3 + aH * 2.3) * sin(vArdenWPos.x * 0.7 - vArdenWPos.z * 0.9 + 1.3);
    float aMoss = smoothstep(0.15, 0.85, 0.5 + 0.5 * aMossN) * smoothstep(0.10, 0.70, aDamp);
    diffuseColor.rgb *= mix(vec3(1.0), vec3(0.77, 0.81, 0.72), aDamp);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.78, 0.89, 0.64) * 1.12, aMoss * 0.44);
  }`);
  };
  m.customProgramCacheKey = () => 'arden-stone-weather-v2-' + k;
  m.needsUpdate = true;
  return m;
}

/* 3.3단계: 내성 성채 둔턱 잔디 블렌드 — 잔디 텍스처(paintMoundGrass) 위에 월드 좌표로 흙/이끼를 섞는다
   · 기슭(바닥 맞닿는 아래 띠) · 성벽 trim 바로 밑 상단 림 · 남쪽 계단 절토면 · 저주파 노출 흙 패치 → 흙/이끼 톤
   · 완만한 사면 가운데는 잔디 그대로 · 지오메트리·충돌 0줄 · 드로우콜 +1(옹벽 전용 메시) */
function applyMoundGrassShader(m) {
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vArdenWPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vArdenWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vArdenWPos;')
      .replace('#include <color_fragment>', `#include <color_fragment>
  {
    float aDx = vArdenWPos.x;
    float aDz = vArdenWPos.z + 34.0;                 // 성채 중심 (CIT_X 0, CIT_Z -34) 기준
    float aH = vArdenWPos.y;
    // ① 기슭 — 바닥 포석과 맞닿는 아래 띠는 흙빛으로 가라앉힘
    float aFoot = 1.0 - smoothstep(0.55, 1.75, aH);
    // ② 상단 림 — 성벽 trim 바로 밑은 이끼·습기 톤
    float aRim = smoothstep(7.05, 8.10, aH);
    // ③ 남쪽 석조 계단 절토면 (±0.10rad 갭 · 계단 양옆) — 다져진 흙
    float aStair = (1.0 - smoothstep(2.35, 4.55, abs(aDx))) * smoothstep(-21.0, -18.6, aDz);
    // ④ 노출 흙 패치 — 저주파 사인 합(결정론)으로 사면 군데군데
    float aPn = sin(aDx * 0.52 + 1.3) * sin(aDz * 0.47 - 0.6)
              + 0.62 * sin(aDx * 1.31 + aDz * 0.87 + 2.1)
              + 0.30 * sin(aH * 2.35 + aDx * 0.9 - aDz * 0.42);
    float aPatch = smoothstep(0.58, 1.22, aPn);
    float aDirt = clamp(max(max(aFoot * 0.88, aRim * 0.72), aStair * 0.94) + aPatch * 0.62 * (1.0 - aStair), 0.0, 0.96);
    // 잔디 텍스처(선형 공간)를 따뜻한 흙갈색으로 — 지형 기슭 apron(2.35/0.86/1.62)과 같은 계열의 배율
    diffuseColor.rgb *= mix(vec3(1.0), vec3(2.05, 0.90, 1.42), aDirt);
    diffuseColor.rgb *= mix(vec3(1.0), vec3(0.82, 0.90, 0.80), aRim * 0.42);
  }`);
  };
  m.customProgramCacheKey = () => 'arden-mound-grass-v1';
  m.needsUpdate = true;
  return m;
}

/* 3.5.1 왕실 깃발 바람 물결 — 공유 banner 머티리얼 버텍스 셰이더 변위 (상단 uv.y=1 고정 → 하단으로 갈수록 사인파 파도 + 주름 명암) */
function applyBannerCloth(m, waveU) {
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uBannerTime = waveU || { value: 0 };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uBannerTime;\nvarying float vBannerShade;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          float hang = clamp(1.0 - uv.y, 0.0, 1.0);          // 0 = 크로스바에 매단 상단 · 1 = 자유 끝단
          float wgt = pow(hang, 1.32);
          float phase = position.x * 0.42 + position.z * 0.37 + uv.x * 2.4;
          float ph1 = uBannerTime * 2.35 + phase * 2.0 + hang * 4.4;
          float w1 = sin(ph1);
          float w2 = sin(uBannerTime * 3.9 + uv.x * 7.2 + position.x * 0.9 + position.z * 0.8);
          float w3 = sin(uBannerTime * 1.05 + phase * 0.8);
          float belly = sin(uv.x * 3.14159) * (0.050 + 0.030 * w3);   // 가운데가 살짝 부푸는 천
          transformed += normal * (wgt * (0.085 * w1 + 0.030 * w2) + 0.055 * hang * belly);
          vBannerShade = wgt * (0.55 * cos(ph1) + 0.25 * w2);
        }`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vBannerShade;')
      .replace('#include <map_fragment>', '#include <map_fragment>\n  diffuseColor.rgb *= (1.0 + 0.20 * vBannerShade);');
  };
  m.customProgramCacheKey = () => 'arden-banner-cloth-v1';
  m.needsUpdate = true;
  return m;
}

function buildMaterials(tex, extras = {}) {
  const mk = (name, o) => { const m = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, ...o }); m.name = name; return m; };
  const bannerTex = makeBannerTexture();
  const winAtlas = extras.windowAtlas;
  const A = tex.ashlar;   // 3.5단계: 풍화 석회암 애쉴러 — map · bumpMap · roughnessMap
  const mats = {
    // 3.3단계(완전 백색성): stone/base/trim/soot 색 승수만 쿨 화이트로 — 아이보리/베이지 기운 제거 (bump·roughnessMap·풍화 유지)
    stone: applyStoneWeathering(mk('arden_stone', { map: A.map, bumpMap: A.bumpMap, bumpScale: 2.6, roughnessMap: A.roughnessMap, roughness: 1.0, color: 0xffffff }), 0.58),
    base: applyStoneWeathering(mk('arden_base', { map: A.map, bumpMap: A.bumpMap, bumpScale: 2.4, roughnessMap: A.roughnessMap, roughness: 1.0, color: 0xe8edf5 }), 0.58),
    trim: applyStoneWeathering(mk('arden_trim', { map: A.map, bumpMap: A.bumpMap, bumpScale: 1.7, roughnessMap: A.roughnessMap, roughness: 1.0, color: 0xffffff }), 0.46),
    // 3.3단계: 파라펫·처마 밑 그을음·음영 AO 밴드 — 백석 위에서 차가운 연회색으로 가라앉히는 쿨그레이
    soot: mk('arden_stone_soot', { map: A.map, bumpMap: A.bumpMap, bumpScale: 2.4, roughnessMap: A.roughnessMap, roughness: 1.0, color: 0xb6bfd0 }),
    cobble: mk('arden_cobble', { map: tex.flag.map, bumpMap: tex.flag.bumpMap, bumpScale: 1.8, roughness: 0.95, color: 0xece2d0 }),
    paving: mk('arden_paving', { map: tex.flag.map, bumpMap: tex.flag.bumpMap, bumpScale: 1.5, roughness: 0.92, color: 0xfff0d8 }),
    dirt: mk('arden_dirt', { map: tex.dirt.map, bumpMap: tex.dirt.bumpMap, bumpScale: 1.4, roughness: 1.0, color: 0xd8c4a4 }),
    slate: mk('arden_slate', { map: tex.slate.map, bumpMap: tex.slate.bumpMap, bumpScale: 2.1, roughness: 0.68, color: 0xe6ebfc }),
    tile: mk('arden_tile', { map: tex.tile.map, bumpMap: tex.tile.bumpMap, bumpScale: 1.6, roughness: 0.84, color: 0xf2dccb }),
    thatch: mk('arden_thatch', { map: tex.thatch.map, bumpMap: tex.thatch.bumpMap, bumpScale: 1.6, roughness: 0.98, color: 0xf0e0b8 }),
    plaster: mk('arden_plaster', { map: tex.plaster.map, bumpMap: tex.plaster.bumpMap, bumpScale: 1.1, roughness: 0.92, color: 0xfbf2de }),
    wood: applyWetWoodShader(mk('arden_wood', { map: tex.wood.map, bumpMap: tex.wood.bumpMap, bumpScale: 1.3, roughness: 0.88, color: 0xe6d1b4 })),   // 3.7.1: 부두 말뚝·데크 하단 젖은 목재
    // 3.3.1단계: 내성 본관 왕도 대문 전용 다크 오크 — 같은 목재 텍스처에 색 승수만 짙게(새 텍스처 0 · 새 머티리얼 1콜)
    oakDark: mk('arden_oak_dark', { map: tex.wood.map, bumpMap: tex.wood.bumpMap, bumpScale: 1.6, roughness: 0.66, color: 0xecc89c }),
    dark: mk('arden_dark', { color: 0x2c1f14, roughness: 0.9 }),
    glass: mk('arden_glass_lit', { color: 0xf3b269, emissive: 0xff9438, emissiveIntensity: 1.15, roughness: 0.5 }),
    glassDim: mk('arden_glass_dim', { color: 0x36485c, roughness: 0.35, metalness: 0.2 }),
    // 2단계: 십자 멀리온·격자 납유리·온기 그라데이션 창문 아틀라스 (winLit · winDim · 장미 창)
    winLit: mk('arden_window_lit', { map: winAtlas, emissiveMap: winAtlas, emissive: 0xffffff, emissiveIntensity: 0.82, color: 0xbdb4a6, roughness: 0.42, metalness: 0.0 }),
    winDim: mk('arden_window_dim', { map: winAtlas, color: 0x9aa8ba, roughness: 0.26, metalness: 0.28 }),
    rose: mk('arden_rose_window', { map: extras.roseTex, emissiveMap: extras.roseTex, emissive: 0xffffff, emissiveIntensity: 0.95, color: 0xb8b0a4, roughness: 0.4 }),
    furrow: mk('arden_furrow', { map: tex.furrow.map, bumpMap: tex.furrow.bumpMap, bumpScale: 2.2, roughness: 0.97, color: 0xffffff }),
    clothStripeRed: mk('arden_cloth_stripe_red', { map: extras.stripeRed, roughness: 0.95, side: THREE.DoubleSide }),
    clothStripeBlue: mk('arden_cloth_stripe_blue', { map: extras.stripeBlue, roughness: 0.95, side: THREE.DoubleSide }),
    foliage: mk('arden_foliage', { color: 0x557d3a, roughness: 0.95, flatShading: true }),
    iron: mk('arden_iron', { color: 0x2e3138, roughness: 0.5, metalness: 0.65 }),
    gold: mk('arden_gold', { color: 0xd9a94e, roughness: 0.38, metalness: 0.7 }),
    rock: mk('arden_rock', { map: tex.rock.map, bumpMap: tex.rock.bumpMap, bumpScale: 2.1, roughness: 0.98, color: 0xdcd3c4 }),
    // 3.3단계: 내성 성채 둔턱 전용 잔디·흙 혼합 재질 (기존 옹벽 slopeBand 메시가 이것만 입는다)
    mound: applyMoundGrassShader(mk('arden_citadel_mound_grass', { map: tex.mound.map, bumpMap: tex.mound.bumpMap, bumpScale: 1.05, roughness: 1.0, color: 0xffffff })),
    grassPatch: applyGroundSplat(mk('arden_grass_patch', { map: tex.grass.map, bumpMap: tex.grass.bumpMap, bumpScale: 0.9, roughness: 1.0, color: 0xa8b890 }), tex.dirt.map),   // 3.7.1: 츠빙거 수레바퀴 자국 스플랫
    wheat: mk('arden_wheat', { map: tex.wheat.map, bumpMap: tex.wheat.bumpMap, bumpScale: 1.2, roughness: 0.92, color: 0xfff0c0 }),
    clothRed: mk('arden_cloth_red', { color: 0x8e2f2a, roughness: 0.95 }),
    clothBlue: mk('arden_cloth_blue', { color: 0x2a4272, roughness: 0.95 }),
    clothCream: mk('arden_cloth_cream', { color: 0xd8c7a2, roughness: 0.95 }),
    // 3.5.1 왕실 고급 문장 배너 — 512×768 알파 컷아웃(alphaTest) + 버텍스 셰이더 바람 물결(공유 머티리얼 1장 · 드로우콜 +0)
    banner: applyBannerCloth(mk('arden_banner', { map: bannerTex, roughness: 0.86, metalness: 0.0, side: THREE.DoubleSide, alphaTest: 0.45, transparent: false, emissive: 0x0a1530, emissiveIntensity: 0.42 }), extras.bannerWave),
    waterBlue: mk('arden_fountain_water', { color: 0x4aa3b0, roughness: 0.16, metalness: 0.05, emissive: 0x1d5a68, emissiveIntensity: 0.35 })
  };
  /* DarkEngine 터치업 엔진 v1.1 연동 — 석재 4종은 이름에 'trim' 이 들어가 금장(gold)으로 오분류될 수 있어 pbrKind 를 명시한다
     (stone_ashlar: metalness 0 · roughnessMap 이 있으므로 스칼라 roughness 유지 — 완전 백색성·풍화 셰이더 불변) */
  for (const k of ['stone', 'base', 'trim', 'soot']) { mats[k].userData = mats[k].userData || {}; mats[k].userData.pbrKind = 'stone_ashlar'; }
  return { mats, bannerTex };
}

/* ═════════════════════════════════════════════════════════════════════════════
   14. createArdenOuterCity — 2막 아덴성 외곽 대도시 1단계 월드
   ═════════════════════════════════════════════════════════════════════════════ */
export function createArdenOuterCity(opts = {}) {
  const group = new THREE.Group(); group.name = 'ArdenOuterCity';
  buildAtmosphere(opts.scene || group);

  /* ① 절차 PBR 텍스처 (512/256 · 결정론) */
  const tex = {
    ashlar: makeTex(512, paintAshlar, 3, 'arden_ashlar'),
    flag: makeTex(512, paintFlagstone, 4, 'arden_flag'),
    slate: makeTex(256, paintSlate, 2.0, 'arden_slate'),
    tile: makeTex(256, paintTerracotta, 2.4, 'arden_tile'),
    plaster: makeTex(256, paintPlaster, 3, 'arden_plaster'),
    wood: makeTex(256, paintWood, 2, 'arden_wood'),
    grass: makeTex(512, paintGrass, 8, 'arden_grass'),
    mound: makeTex(512, paintMoundGrass, 5, 'arden_mound_grass'),
    wheat: makeTex(256, paintWheat, 4, 'arden_wheat'),
    rock: makeTex(512, paintRock, 6, 'arden_rock'),
    thatch: makeTex(256, paintThatch, 3, 'arden_thatch'),
    dirt: makeTex(256, paintDirt, 5, 'arden_dirt'),
    furrow: makeTex(256, paintFurrow, 4, 'arden_furrow')   // DarkEngine 터치업 v1.1: 512→256 — PMREM 환경맵(0.88MB) 수용 위해 2.0MB 절감(VRAM ≤ 60MB)
  };
  const windowAtlas = makeWindowAtlas();
  const roseTex = makeRoseTexture();
  const stripeRed = makeStripeTexture('#93312a', '#d9c7a0', 'arden_stripe_red');
  const stripeBlue = makeStripeTexture('#2e4c82', '#d9c7a0', 'arden_stripe_blue');
  const bannerWave = { value: 0 };   // 3.5.1 깃발 물결 uBannerTime (update() 가 매 프레임 갱신)
  const { mats, bannerTex } = buildMaterials(tex, { windowAtlas, roseTex, stripeRed, stripeBlue, bannerWave });

  /* ② 지형 · 물 · 절벽 기단 */
  const terrain = buildTerrain(tex); group.add(terrain.mesh);
  const waterNoise = makeWaterNoiseTexture(256);
  const water = buildWater(waterNoise, terrain.htex); group.add(water.mesh);

  /* ③ 도시 · 포부르 병합 배치 */
  const B = new Batch(mats, 'ArdenOuterCityMesh');
  const circles = [], obbs = [], boxColliders = [], smokeList = [], glowSpots = [], poolSpots = [];
  const out = { houses: [], windmills: [], wheatFields: [], cranePos: null, keepTop: 0, courtyardTrees: [], wheatTufts: [], bushes: [], infillHouses: 0, tents: 0, braziers: 0, lanterns: 0 };
  const fount = { discs: [], jet: null };
  for (const f of D.faubourg.wheatFields) out.wheatFields.push({ x: f.pos[0], z: f.pos[1], w: f.widthM, d: f.depthM });

  // 도시 바닥 판석 디스크 (r 72.7) + 광장 포석 + 연석
  B.push('cobble', circleG(72.7, 72), trsM(0, G + 0.03, 0));
  B.push('paving', boxG(PLAZA.widthM, 0.09, PLAZA.depthM), trsM(PLAZA.center[0], G + 0.05, PLAZA.center[1]));
  for (const [px, pz, pw, pd] of [
    [PLAZA.center[0], PLAZA.center[1] - PLAZA.depthM / 2, PLAZA.widthM + 0.5, 0.42],
    [PLAZA.center[0], PLAZA.center[1] + PLAZA.depthM / 2, PLAZA.widthM + 0.5, 0.42],
    [PLAZA.center[0] - PLAZA.widthM / 2, PLAZA.center[1], 0.42, PLAZA.depthM + 0.5],
    [PLAZA.center[0] + PLAZA.widthM / 2, PLAZA.center[1], 0.42, PLAZA.depthM + 0.5]
  ]) B.add('base', boxG(pw, 0.16, pd), px, G + 0.08, pz);

  // 광장 — 분수 · 노점 4 · 우물 — 3단계: @MUSE Batch 27 SF3D .glb 로 교체(⑤). 아래 절차 PBR 은 미로드 시 폴백 배치
  //   3.5단계: GLB 분수 아래 팔각 화강암 단차 기단 2단(절차 PBR) — 분수 GLB 와 무관하게 항상 표시
  addFountainPlinth(B, PLAZA.fountain.pos[0], PLAZA.fountain.pos[1]);
  const FB_FOUNT = new Batch(mats, 'ArdenFountainFallback');
  addFountain(FB_FOUNT, PLAZA.fountain.pos[0], PLAZA.fountain.pos[1], null);
  circles.push({ x: PLAZA.fountain.pos[0], z: PLAZA.fountain.pos[1], r: 2.95 });
  const FB_STALL = { cloth: new Batch(mats, 'ArdenStallClothFallback'), armorer: new Batch(mats, 'ArdenStallArmorerFallback') };
  for (const s of PLAZA.stallSlots) {
    const armorer = /armorer/.test(s.propRef);
    // 3단계: 노점 등롱 글로우 스프라이트 제거 — GLB 노점 앞에 뜨는 밝은 스프라이트가 어색해 글로우는 신규 주철 가로등 4기로 이동
    addStall(FB_STALL[armorer ? 'armorer' : 'cloth'], { x: s.pos[0], z: s.pos[1], rot: s.rotationRad, cloth: armorer ? 'clothStripeBlue' : 'clothStripeRed', kind: armorer ? 'armorer' : 'produce', glowList: null, seed: s.pos[0] * 3.1 + s.pos[1] });
    boxColliders.push({ x1: s.pos[0] - 1.95, x2: s.pos[0] + 1.95, z1: s.pos[1] - 1.35, z2: s.pos[1] + 1.35 });
  }
  const FB_WELL = new Batch(mats, 'ArdenWellFallback');
  addWell(FB_WELL, PLAZA.wellPos[0], PLAZA.wellPos[1]);
  circles.push({ x: PLAZA.wellPos[0], z: PLAZA.wellPos[1], r: 1.55 });
  // 3단계 신규 주철 가로등 4기 (광장 4모서리) — 글로우·빛풀 추가
  for (const [gx, gz] of [[-10.3, 4.6], [10.3, 4.6], [-10.3, 11.5], [10.3, 11.5]]) {
    glowSpots.push([gx, G + 2.4, gz, 2.0, 1.0, 0.70, 0.34]);
    poolSpots.push([gx, G + 0.105, gz, 2.2]);
  }

  // 가로등 — 대가로 · 광장 · 츠빙거 · 바비칸 앞
  const lanterns = [
    [-3.9, 22, G], [3.9, 22, G], [-4.6, 46.2, G], [4.6, 46.2, G], [-3.9, 44, G], [3.9, 44, G],
    [-11.0, 0.4, G], [11.0, 0.4, G], [-11.0, 16.0, G], [11.0, 16.0, G],
    [-4.4, 59.1, G], [4.4, 59.1, G], [-4.6, 94.2, G], [4.6, 94.2, G]
  ];
  for (const [lx, lz, ly] of lanterns) {
    addLantern(B, lx, lz, ly, glowSpots); circles.push({ x: lx, z: lz, r: 0.3 });
    poolSpots.push([lx, ly + 0.105, lz + 0.72, 2.5]);
  }
  out.lanterns = lanterns.length;

  buildFortifications(B, circles, boxColliders, glowSpots, out);
  buildWallWalkStairs(B, out);   // 3.4.0: 성벽 순찰로 석재 계단 4곳 (외성 2 · 내성 2)
  buildCitadel(B, circles, boxColliders, out, glowSpots, poolSpots);
  buildCathedral(B, boxColliders, glowSpots, poolSpots, out);
  buildGuildhall(B, boxColliders);
  buildCityHouses(B, circles, obbs, boxColliders, smokeList, out);
  dressBurgageStreets(B, circles, glowSpots, out, poolSpots);
  buildFaubourg(B, boxColliders, circles, smokeList, out, glowSpots, poolSpots);
  buildZwingerDetail(B, circles, glowSpots, poolSpots, out);
  buildRoads(B);

  // 성문 통행구 주변 충돌 (문루 좌우 벽체 + 바비칸) — 성벽 고리는 blocked() 가 담당
  const cityGroup = B.finalize(); group.add(cityGroup);

  /* 3단계 절차 폴백 그룹 — GLB 로드 성공 시 scene 에서 제거, 실패/미로드 시 그대로 표시 */
  const fallbackGroups = Object.assign({
    fountain: FB_FOUNT.finalize(), stallCloth: FB_STALL.cloth.finalize(), stallArmorer: FB_STALL.armorer.finalize(), well: FB_WELL.finalize()
  }, out.fallback || {});
  for (const k of Object.keys(fallbackGroups)) group.add(fallbackGroups[k]);

  /* ④ 나무(InstancedMesh) · 풍차 날개 · 연기 · 글로우 · 빛풀 · 분수 FX · 밀 이삭 */
  buildTrees(group, out, boxColliders, circles);
  const windmillSpinners = buildWindmills(group, out, mats);
  const smoke = buildSmoke(group, smokeList);
  const glows = buildGlows(group, glowSpots);
  const pools = buildLightPools(group, poolSpots);
  // 분수 FX — 절차 분수 폴백 전용 좌표(2단계 값). GLB 분수 로드 시에는 아래 async 블록에서 GLB 대야 비율로 재앵커 후 생성
  let fountFX = { mats: [], meshes: [], pmat: null, dropTex: null, points: null };
  const wheatTufts = buildWheatTufts(group, out.wheatTufts);
  const moundTufts = buildMoundGrassTufts(group);   // 3.3단계: 내성 둔턱 잔디 포기 (InstancedMesh 1콜)

  /* ⑤ GLB — Batch 24 NPC 4종(512 다운스케일) + 3단계 @MUSE Batch 27·28 SF3D 소품 11종 */
  const B24 = './assets/models/batch24/';
  const B27 = './assets/models/arden/';
  const B28 = B27;   // Batch 28 .glb 도 같은 models/arden/ 폴더
  const glbDefs = {
    captain: { url: B24 + 'b24-arden-captain-sf3d.glb', tris: 20728, texCap: 512 },
    guard: { url: B24 + 'b24-arden-crossbow-guard-sf3d.glb', tris: 15100, texCap: 512 },
    scholar: { url: B24 + 'b24-arden-scholar-sf3d.glb', tris: 15744, texCap: 512 },
    // ── 3단계 소품 (kind:'prop') — @MUSE 원화 → SF3D remesh(Triangle) → 감마 톤 복원 → 평면 평탄화 → bottom-center 정규화
    //    norm: ['x'|'y'|'z'(모델 축), 목표 실척 m] · shadow:false 는 그림자 패스 절약(소형)
    fountain: { url: B27 + 'b27-arden-town-fountain.glb', tris: 7478, texCap: 512, kind: 'prop', norm: ['y', 4.9], shadow: true, lift: 1.4, fill: 0.20 },
    stallCloth: { url: B27 + 'b27-arden-market-stall-cloth.glb', tris: 6464, texCap: 512, kind: 'prop', norm: ['y', 2.75], shadow: true, lift: 1.9, fill: 0.42 },
    stallArmorer: { url: B27 + 'b27-arden-market-stall-armorer.glb', tris: 7124, texCap: 512, kind: 'prop', norm: ['y', 2.75], shadow: true, lift: 2.3, fill: 0.42 },
    well: { url: B27 + 'b27-arden-stone-well-roof.glb', tris: 5380, texCap: 512, kind: 'prop', norm: ['y', 3.55], shadow: true, lift: 1.9, fill: 0.32 },
    lamp: { url: B27 + 'b27-arden-iron-streetlamp.glb', tris: 1470, texCap: 256, kind: 'prop', norm: ['y', 3.2], shadow: false, lift: 1.4, fill: 0.22 },
    sign: { url: B27 + 'b27-arden-hanging-guild-sign.glb', tris: 2716, texCap: 256, kind: 'prop', norm: ['y', 1.9], shadow: false, lift: 1.5, fill: 0.26 },
    barrel: { url: B27 + 'b27-arden-barrel-crate-cluster.glb', tris: 4482, texCap: 256, kind: 'prop', norm: ['x', 1.5], shadow: true, lift: 1.3, fill: 0.10 },
    handcart: { url: B27 + 'b27-arden-wooden-handcart.glb', tris: 3938, texCap: 512, kind: 'prop', norm: ['x', 2.0], shadow: true, lift: 1.8, fill: 0.34 },
    crane: { url: B27 + 'b27-arden-wooden-jetty-crane.glb', tris: 3980, texCap: 512, kind: 'prop', norm: ['y', 7.0], shadow: true, lift: 1.8, fill: 0.34 },
    rowboat: { url: B28 + 'b28-arden-dock-rowboat.glb', tris: 5044, texCap: 512, kind: 'prop', norm: ['x', 3.2], shadow: true, lift: 1.7, fill: 0.28 },
    grain: { url: B28 + 'b28-arden-grain-sack-pile.glb', tris: 3954, texCap: 256, kind: 'prop', norm: ['x', 1.55], shadow: true, lift: 1.1, fill: 0.10 }
  };
  const instances = [
    { key: 'captain', x: 3.3, z: 86.6, face: 0.1, name: 'BarbicanCaptain', collide: 0.45 },
    { key: 'guard', x: -3.1, z: 86.2, face: -0.1, name: 'BarbicanGuardL', collide: 0.42 },
    { key: 'guard', x: 3.3, z: 51.6, face: 0.15, name: 'InnerGateGuard', collide: 0.42 },
    // 3.5단계: scholar(-7.4, 13.0)는 SW 노점 글병(GLbStall_stall_slot_sw · -6.5, 13.5 · 3.4×2.2m) 안에 묻혀 있었다
    //   → 노점 앞 광장 통로(-8.0, 9.2)로 이동: SW 노점 앞·대성당 동측 포탈 앞 광장 포석, 노점 충돌박스 2.95m · 대성당 충돌박스(x≤-9.3) 1.3m ·
    //     가로등 2.8m · 우물 4.5m · 분수(0,8)와 5.1m 여유(충돌 겹침 0) · face π/2 = 분수·광장 중앙(동쪽)을 바라봄
    { key: 'scholar', x: -8.0, z: 9.2, face: Math.PI / 2, name: 'ArdenScholar', collide: 0.42 }
  ];
  // 3단계 소품 인스턴스 — face = 정면(−Z 모델)이 향할 방위각 atan2(dx, dz) (0=+Z 남, π/2=+X 동)
  //   y 미지정 → 도시 대지 높이 G. 폴백 교체 대상: fountain·stallCloth·stallArmorer·well·crane·handcart
  const JX = D.faubourg.jettyCrane.pos[0], JZ = D.faubourg.jettyCrane.pos[1];
  const propInstances = [
    { key: 'fountain', x: PLAZA.fountain.pos[0], z: PLAZA.fountain.pos[1], face: 0, name: 'GlbFountain' },
    ...PLAZA.stallSlots.map((s) => ({ key: /armorer/.test(s.propRef) ? 'stallArmorer' : 'stallCloth', x: s.pos[0], z: s.pos[1], face: s.rotationRad, name: 'GlbStall_' + s.id })),
    { key: 'well', x: PLAZA.wellPos[0], z: PLAZA.wellPos[1], face: 2.214, name: 'GlbWell' },
    { key: 'lamp', x: -10.3, z: 4.6, face: 0, name: 'GlbLampSW', collide: 0.42 },
    { key: 'lamp', x: 10.3, z: 4.6, face: 0, name: 'GlbLampSE', collide: 0.42 },
    { key: 'lamp', x: -10.3, z: 11.5, face: 0, name: 'GlbLampNW', collide: 0.42 },
    { key: 'lamp', x: 10.3, z: 11.5, face: 0, name: 'GlbLampNE', collide: 0.42 },
    { key: 'sign', x: 12.16, y: G + 2.0, z: 3.4, face: Math.PI, name: 'GlbGuildSign' },
    { key: 'barrel', x: 9.9, z: 8.6, face: -Math.PI / 2 + 0.25, name: 'GlbBarrelE', collide: 0.75 },
    { key: 'handcart', x: -5.12, z: 44.91, face: 0.55, name: 'GlbHandcart' },
    { key: 'crane', x: JX - 0.2, y: 0.94, z: JZ, face: 0, name: 'GlbCrane' },
    { key: 'rowboat', x: 114.3, y: WATER_Y - 0.30, z: -4.6, face: Math.PI - 0.12, name: 'GlbRowboat' },
    { key: 'grain', x: 110.7, y: 0.97, z: -0.5, face: 1.05, name: 'GlbGrainPile' }
  ];
  const GLB_TEX_SLOTS = ['map', 'normalMap', 'bumpMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap'];
  const loaded = {}; let glbTris = 0; const glbTexStat = { source: 0, downscaled: 0, srcMB: 0, capMB: 0 };
  function downscaleTex(t, cap) {
    const img = t.image; const w = img.width || 0, h = img.height || 0;
    const s = Math.min(1, cap / Math.max(w, h));
    const cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(w * s)); cv.height = Math.max(1, Math.round(h * s));
    const ctx = cv.getContext('2d'); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, cv.width, cv.height);
    const nt = new THREE.CanvasTexture(cv); nt.flipY = t.flipY; nt.wrapS = t.wrapS; nt.wrapT = t.wrapT;
    nt.colorSpace = t.colorSpace; nt.anisotropy = 2; nt.generateMipmaps = true; nt.needsUpdate = true;
    return nt;
  }
  function loadGLB(key) {
    return new Promise((resolve) => {
      const def = glbDefs[key];
      new GLTFLoader(opts.manager).load(def.url, (gltf) => {
        const src = gltf.scene; src.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(src);
        const size = box.getSize(new THREE.Vector3());
        const cap = def.texCap || 512; const seen = new Set();
        src.traverse((o) => {
          if (!o.isMesh) return;
          o.castShadow = true; o.receiveShadow = true;
          const ms = Array.isArray(o.material) ? o.material : [o.material];
          for (const m of ms) {
            if (!m) continue; m.side = THREE.FrontSide;
            m.userData = m.userData || {}; m.userData.touchupSkip = true;   // DarkEngine 터치업 v1.1 — GLB(NPC 4종 포함)은 손튜닝 소재라 건드리지 않는다(알현실·대성당과 동일 규칙)
            if (def.lift) {
              // 3단계 소품: SF3D 메탈릭/러프니스 추정치(돌·천에 금속 0.2~0.3)를 완화 — 환경맵 없는 씬에서 금속도가 높으면 어둡게 죽는다
              m.color.setRGB(def.lift * 1.03, def.lift, def.lift * 0.95);
              m.metalness = 0.04; m.roughness = Math.max(0.66, m.roughness || 0.8);
              // 그늘진 광장(대성당 그림자)에서도 형태가 읽히게 알베도 기반 은은한 자기발광(가짜 바운스광)
              if (def.fill && m.map) { m.emissive = new THREE.Color(0xffffff); m.emissiveMap = m.map; m.emissiveIntensity = def.fill; }
            }
            for (const slot of GLB_TEX_SLOTS) {
              const t = m[slot]; if (!t || seen.has(t.uuid)) continue; seen.add(t.uuid);
              const img = t.image, w = (img && img.width) || 0, h = (img && img.height) || 0;
              if (w && h) {
                glbTexStat.source += 1; glbTexStat.srcMB += w * h * 4 * 1.334 / 1048576;
                if (Math.max(w, h) > cap) { m[slot] = downscaleTex(t, cap); t.dispose(); glbTexStat.downscaled += 1; glbTexStat.capMB += cap * cap * 4 * 1.334 / 1048576; }
                else { t.anisotropy = 2; glbTexStat.capMB += w * h * 4 * 1.334 / 1048576; }
              }
            }
            m.needsUpdate = true;
          }
        });
        loaded[key] = { scene: src, size, min: box.min.clone(), max: box.max.clone() };
        resolve(key);
      }, undefined, () => { loaded[key] = null; resolve(key); });
    });
  }
  const propLoaded = {}; let glbPropCount = 0; let glbPropTris = 0;
  function instantiate(def, idx) {
    const src = loaded[def.key]; if (!src) return null;
    const gd = glbDefs[def.key];
    const wrap = new THREE.Group(); wrap.name = def.name || ('GLB_' + def.key + '_' + idx);
    const inst = src.scene.clone(true);
    // NPC = 실척 1.86m(세로) · 3단계 소품 = glbDefs.norm 축/실척 m 로 스케일 정규화
    let s;
    if (gd.kind === 'prop') s = gd.norm[1] / Math.max(1e-6, src.size.getComponent({ x: 0, y: 1, z: 2 }[gd.norm[0]]));
    else s = 1.86 / src.size.y;
    inst.scale.setScalar(s);
    inst.position.set(-(src.min.x + src.max.x) / 2 * s, -src.min.y * s, -(src.min.z + src.max.z) / 2 * s);
    if (gd.shadow === false) inst.traverse((o) => { if (o.isMesh) o.castShadow = false; });
    wrap.add(inst);
    wrap.position.set(def.x, def.y !== undefined ? def.y : G, def.z);
    wrap.rotation.y = (def.face ?? 0) + Math.PI;
    group.add(wrap); glbTris += gd.tris;
    if (gd.kind === 'prop') { glbPropCount += 1; glbPropTris += gd.tris; propLoaded[def.key] = (propLoaded[def.key] || 0) + 1; }
    if (def.collide) circles.push({ x: def.x, z: def.z, r: def.collide });
    return wrap;
  }

  /* ⑤-b. 3.5.0 @MUSE Batch 30 — 수목·정원·조경 SF3D .glb 10종 (종류당 InstancedMesh 1콜)
     원화 10종 → SF3D full → quadric 감량 → xatlas 재전개 → 원본 텍스처 재베이크 → 감마 톤 복원 → bottom-center 정규화 */
  const B30 = './assets/models/batch30/';
  /* 3.6.0: solid proxy · trunk(줄기 충돌 반경) vs canopy(수관 반폭) 분리 — GLB 실측(m, 배치 scale 1 기준)
     · oak 수관 반폭 4.20m(모델 0.95×8.84/2) · pine 2.75m · cypress 1.06m · shrub 1.14m — 줄기 충돌은 trunk 만 쓴다(잎·가지는 통행 차단 아님)
     · texCap 재분배(oak 512→384 · pine/planter 384→256) — Batch 31 10종(160px) 수용, VRAM 60.0 → 59.9MB */
  const b30Defs = {
    oak:     { url: B30 + 'b30-arden-royal-oak-tree.glb',     tris: 850,  texCap: 384, height: 7.6,  radius: 0.45, trunk: 1.15, canopy: 4.20, lift: 1.22, fill: 0.16, shadow: true },
    pine:    { url: B30 + 'b30-arden-pine-tree.glb',          tris: 600,  texCap: 256, height: 10.0, radius: 0.45, trunk: 0.34, canopy: 2.75, lift: 1.22, fill: 0.16, shadow: true },
    cypress: { url: B30 + 'b30-arden-cypress-tree.glb',       tris: 400,  texCap: 256, height: 11.0, radius: 0.35, trunk: 0.22, canopy: 1.06, lift: 1.18, fill: 0.14, shadow: true },
    shrub:   { url: B30 + 'b30-arden-courtyard-shrub.glb',    tris: 340,  texCap: 256, height: 1.60, radius: 1.10, trunk: 1.14, canopy: 1.14, lift: 1.18, fill: 0.14, shadow: false },
    planter: { url: B30 + 'b30-arden-flower-planter.glb',     tris: 450,  texCap: 256, height: 0.95, radius: 0.57, solid: 0.57, lift: 1.14, fill: 0.16, shadow: true },
    bench:   { url: B30 + 'b30-arden-garden-bench.glb',       tris: 1100, texCap: 256, height: 1.05, radius: 0.62, solid: 0.62, lift: 1.14, fill: 0.16, shadow: true },
    hedge:   { url: B30 + 'b30-arden-trimmed-hedge.glb',      tris: 780,  texCap: 256, height: 0.85, radius: 0.69, solid: 0.69, lift: 0.95, fill: 0.08, shadow: true },
    // 아치 트레일리스 — 개구부(로컬 x -0.42..0.00m · 중심 -0.21m)를 비우고 양 기둥만 막는다: legs [로컬 x(정규화 단위), 반경(m)]
    trellis: { url: B30 + 'b30-arden-stone-arch-trellis.glb', tris: 1100, texCap: 256, height: 3.20, radius: 1.08, solid: 1.08, legs: [[-0.2588, 0.26], [0.2444, 0.49]], lift: 1.14, fill: 0.16, shadow: true },
    statue:  { url: B30 + 'b30-arden-angel-statue.glb',       tris: 1250, texCap: 256, height: 3.20, radius: 0.65, solid: 0.65, lift: 1.14, fill: 0.16, shadow: true },
    // 목책 문 — 닫힌 문 모델: 회전 90° 기준 실제 폭 박스(로컬 x ±0.958·z ±0.415m)를 고체로 등록
    fence:   { url: B30 + 'b30-arden-wooden-fence-gate.glb',  tris: 400,  texCap: 256, height: 1.25, radius: 0.95, solid: 0.96, box: [0.958, 0.415], lift: 1.18, fill: 0.14, shadow: true }
  };
  const b30Loaded = {};
  const b30 = { loaded: [], failed: [], types: {}, tris: 0, instances: 0, bottomGapMaxM: 0, norm: {}, decorMinGapM: 99, decorWorst: null, treeMinGapM: 99, treeWorst: null, canopyMinGapM: 99, canopyWorst: null, canopyOverlap: 0, legacyAngular: 0,
    colliders: { circles: 0, boxes: 0, trellisLegs: 0, fenceBoxes: 0 }, solidChecked: 0, solidBlocked: 0, solidMiss: [], status: 'loading', degraded: false, spots: {} };
  function loadB30(key) {
    return new Promise((resolve) => {
      const def = b30Defs[key];
      new GLTFLoader(opts.manager).load(def.url, (gltf) => {
        const src = gltf.scene; src.updateMatrixWorld(true);
        let mesh = null; src.traverse((o) => { if (o.isMesh && !mesh) mesh = o; });
        if (!mesh) { b30Loaded[key] = null; b30.failed.push(key); resolve(key); return; }
        const geo = mesh.geometry.clone(); geo.applyMatrix4(mesh.matrixWorld);
        const m = mesh.material.clone(); m.side = THREE.FrontSide;
        m.userData = m.userData || {}; m.userData.touchupSkip = true;   // DarkEngine 터치업 v1.1 — Batch 30 수목·정원 손튜닝 색감 보존
        m.color.setRGB(def.lift * 1.03, def.lift, def.lift * 0.95);
        m.metalness = 0.04; m.roughness = Math.max(0.72, m.roughness || 0.85);
        const cap = def.texCap || 256;
        for (const slot of ['map', 'normalMap', 'bumpMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap']) {
          const t = m[slot]; if (!t) continue;
          const img = t.image, w = (img && img.width) || 0, h = (img && img.height) || 0;
          if (w && h) {
            glbTexStat.source += 1; glbTexStat.srcMB += w * h * 4 * 1.334 / 1048576;
            if (Math.max(w, h) > cap) { m[slot] = downscaleTex(t, cap); t.dispose(); glbTexStat.downscaled += 1; glbTexStat.capMB += cap * cap * 4 * 1.334 / 1048576; }
            else { t.anisotropy = 2; glbTexStat.capMB += w * h * 4 * 1.334 / 1048576; }
          }
        }
        // emissiveMap 은 다운스케일이 끝난 map 을 재사용(같은 텍스처 uuid — VRAM 중복 0)
        if (def.fill && m.map) { m.emissive = new THREE.Color(0xffffff); m.emissiveMap = m.map; m.emissiveIntensity = def.fill; }
        m.needsUpdate = true;
        b30Loaded[key] = { geo, mat: m };
        resolve(key);
      }, undefined, () => { b30Loaded[key] = null; b30.failed.push(key); resolve(key); });
    });
  }
  /* bottom-center 정규화 — 실척 높이(height m)로 스케일 + 바닥(minY)을 y=0 으로 내림 → 오프셋 반환 (인스턴스 y = 지표면 → 바닥 밀착 0.000m) */
  function normalizeProp(geo, height) {
    geo.computeBoundingBox();
    const bb = geo.boundingBox, sz = bb.getSize(new THREE.Vector3());
    const s = height / Math.max(1e-6, sz.y);
    geo.translate(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2);
    geo.scale(s, s, s);
    geo.computeBoundingBox(); geo.computeBoundingSphere();
    return { scale: s, offset: [0, 0, 0], bottomY: +geo.boundingBox.min.y.toFixed(4), height: +height.toFixed(2), baseSize: [+(sz.x * s).toFixed(2), +height.toFixed(2), +(sz.z * s).toFixed(2)] };
  }
  function b30Gap(x, z, r = 0) {
    let best = 1e9;
    for (const c of circles) { const g = Math.hypot(x - c.x, z - c.z) - c.r - r; if (g < best) best = g; }
    for (const b of boxColliders) {
      const ex = Math.max(b.x1 - x, 0, x - b.x2), ez = Math.max(b.z1 - z, 0, z - b.z2);
      const g = Math.hypot(ex, ez) - r; if (g < best) best = g;
    }
    for (const o of obbs) {
      const dx = x - o.x, dz = z - o.z, tz = dx * o.ca + dz * o.sa, tx = dx * o.sa - dz * o.ca;
      const ex = Math.max(Math.abs(tx) - o.hw, 0), ez = Math.max(-o.hd - tz, 0, tz - (o.hd + o.front));
      const g = Math.hypot(ex, ez) - r; if (g < best) best = g;
    }
    for (const h of out.houses) {
      if (!h.eave) continue;
      const cr = Math.cos(h.ry), sr = Math.sin(h.ry), dx = x - h.x, dz = z - h.z;
      const lx = dx * cr - dz * sr, lz = dx * sr + dz * cr, { hw, zi, zo } = h.eave;
      const ex = Math.max(Math.abs(lx) - hw, 0), ez = Math.max(zi - lz, 0, lz - zo);
      const g = Math.hypot(ex, ez) - r; if (g < best) best = g;
    }
    return best;
  }
  function buildBatch30() {
    const spots = out.b30Spots || {};
    const decorKeys = ['planter', 'bench', 'hedge', 'trellis', 'statue', 'fence'];
    const pending = [];   // 3.6.0: solid proxy 는 여유 실측이 끝난 뒤 일괄 등록(자기 자신과의 간섭 0)
    for (const key of Object.keys(b30Defs)) {
      const ld = b30Loaded[key], def = b30Defs[key], list = spots[key] || [];
      if (!ld || !list.length) continue;
      const norm = normalizeProp(ld.geo, def.height);
      b30.norm[key] = norm;
      if (Math.abs(norm.bottomY) > b30.bottomGapMaxM) b30.bottomGapMaxM = Math.abs(norm.bottomY);
      const inst = new THREE.InstancedMesh(ld.geo, ld.mat, list.length);
      inst.name = 'B30_' + key; inst.castShadow = !!def.shadow; inst.receiveShadow = true; inst.frustumCulled = false;
      const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Pv = new THREE.Vector3(), Sv = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
      b30.spots[key] = list.map((sp) => [sp[0], sp[1], sp[2], (sp[3] === undefined ? null : sp[3]), sp[4] || 0]);
      list.forEach((sp, i) => {
        const x = sp[0], z = sp[1], sc = sp[2], rotDeg = sp[3], yOff = sp[4] || 0;
        const y = terrainHeight(x, z) + yOff;
        const ry = (rotDeg === null || rotDeg === undefined) ? ((x * 0.7 + z * 1.3 + i * 1.7) % 6.28) : (rotDeg * DEG);
        Q.setFromAxisAngle(up, ry);
        M.compose(Pv.set(x, y, z), Q, Sv.set(sc, sc, sc));
        inst.setMatrixAt(i, M);
        const isDecor = decorKeys.indexOf(key) >= 0;
        const isPotShrub = (key === 'shrub' && yOff > 0);
        // 3.6.0: 여유 실측은 solid 반경(나무 = 줄기 trunk · 소품 = solid · 화단 위 관목 = 0.22)으로 — 예전엔 def.radius(0.45)로 수관(반폭 4.20m)을 숨겼다
        const solidR = isPotShrub ? 0.22 * sc : ((def.trunk !== undefined ? def.trunk : def.solid) * sc);
        const gap = b30Gap(x, z, solidR);
        if (isDecor) { if (gap < b30.decorMinGapM) { b30.decorMinGapM = gap; b30.decorWorst = { key, i, x, z, gap: +gap.toFixed(2) }; } }
        else if (!isPotShrub && gap < b30.treeMinGapM) { b30.treeMinGapM = gap; b30.treeWorst = { key, i, x, z, gap: +gap.toFixed(2) }; }
        // 수관(잎·가지) 반폭 기준 별도 여유 — 통행 충돌은 줄기만, 수관이 건물·탑에 닿는지는 정직하게 기록
        if (def.canopy !== undefined && !isPotShrub) {
          const cg = b30Gap(x, z, def.canopy * sc);
          if (cg < 0) b30.canopyOverlap += 1;
          if (cg < b30.canopyMinGapM) { b30.canopyMinGapM = cg; b30.canopyWorst = { key, i, x, z, gap: +cg.toFixed(2) }; }
        }
        // solid proxy 수집 (등록은 루프 종료 후)
        if (isPotShrub) { /* 화단 상자 충돌원(r 0.62)이 이미 담당 — 별도 등록 없음 */ }
        else if (def.legs) {
          // 아치 트레일리스: 개구부(로컬 x -0.42..0.00m)를 비우고 양 기둥에만 원형 충돌 — legs [로컬 x(정규화 단위), 반경 m]
          for (const [lxN, lr] of def.legs) {
            const ox = lxN * norm.scale * sc * Math.cos(ry), oz = -lxN * norm.scale * sc * Math.sin(ry);
            pending.push({ kind: 'circle', x: +(x + ox).toFixed(4), z: +(z + oz).toFixed(4), r: lr, src: 'trellis' });
          }
        } else if (def.box) {
          // 목책 문(닫힌 문 모델): 로컬 x(폭) 반 0.958m · z(두께) 반 0.415m — 회전(90°) 반영 AABB
          const hx = def.box[0] * sc, hz = def.box[1] * sc, c = Math.abs(Math.cos(ry)), sn = Math.abs(Math.sin(ry));
          const ax = hx * c + hz * sn, az = hx * sn + hz * c;
          pending.push({ kind: 'box', box: { x1: +(x - ax).toFixed(4), x2: +(x + ax).toFixed(4), z1: +(z - az).toFixed(4), z2: +(z + az).toFixed(4) }, src: 'fence' });
        } else {
          pending.push({ kind: 'circle', x, z, r: +solidR.toFixed(4), src: key });
        }
      });
      inst.instanceMatrix.needsUpdate = true;
      group.add(inst);
      b30.types[key] = list.length; b30.instances += list.length; b30.tris += def.tris * list.length;
      b30.loaded.push(key);
    }
    // 3.6.0: solid proxy 일괄 등록 — 정원 소품 13 · 수목 줄기(화단 관목 2 제외) · 트레일리스 기둥 2 · 목책 문 2
    for (const c of pending) {
      if (c.kind === 'box') { boxColliders.push(c.box); b30.colliders.boxes += 1; if (c.src === 'fence') b30.colliders.fenceBoxes += 1; }
      else { circles.push({ x: c.x, z: c.z, r: c.r }); b30.colliders.circles += 1; if (c.src === 'trellis') b30.colliders.trellisLegs += 1; }
    }
    // 전수 자기 검증 — WORLD_R 안 40기(수목 25 + 정원 소품 13 + 트레일리스 1 + 목책문 2 − 화단 관목 2… 실측) 중심이 blocked() 로 막혔는지
    for (const key of Object.keys(b30.spots)) {
      if (b30.loaded.indexOf(key) < 0) continue;
      b30.spots[key].forEach((sp, i) => {
        const x = sp[0], z = sp[1], yOff = sp[4] || 0;
        if (Math.hypot(x, z) > WORLD_R) return;       // 이동 반경 밖 원경 수목 — 플레이어 도달 불가
        if (key === 'shrub' && yOff > 0) return;      // 화단 위 관목은 상자 충돌원이 담당(기존)
        b30.solidChecked += 1;
        if (!blocked(x, z)) { if (b30.solidMiss.length < 8) b30.solidMiss.push({ key, i, x, z }); } else b30.solidBlocked += 1;
      });
    }
  }

  /* ⑤-c. 3.6.0 @MUSE Batch 31 — 아덴성 거리·광장·포부르 생활 소품 SF3D .glb 10종 (종류당 1기 · 개별 메시 10콜)
     · 원화 10종 → SF3D → 재베이크 → 감마 톤 복원 → bottom-center 정규화(바닥 밀착 0.000m) · assets/models/batch31/
     · texCap 160 — VRAM 60MB 예산 재분배(B30 oak 384 · pine/planter 256)로 10종 +1.3MB 수용
     · 걸이 꽃바구니 1종은 길드홀 서벽 걸이(모델 바닥 = 지면 위 2.45m · 벽부 브래킷) — 지면 충돌 없음
     · solid proxy 9종(원형 8 + 왕실 마차 OBB 1) · 배치 전 여유 실측(기존 소품·NPC·문·B30 충돌체 포함) · 등록은 실측 후 일괄 */
  const B31 = './assets/models/batch31/';
  const b31Defs = {
    breadRack:   { url: B31 + 'b31-arden-bakery-bread-rack.glb',     tris: 1400, texCap: 160, height: 1.55, lift: 1.16, fill: 0.12, solid: 0.52, kor: '빵집 빵 진열대' },
    board:       { url: B31 + 'b31-arden-bulletin-board.glb',        tris: 800,  texCap: 160, height: 1.95, lift: 1.16, fill: 0.12, solid: 1.00, kor: '아덴성 게시판' },
    dovecote:    { url: B31 + 'b31-arden-dovecote-birdhouse.glb',    tris: 1100, texCap: 160, height: 2.80, lift: 1.16, fill: 0.12, solid: 0.64, kor: '백회암 비둘기장' },
    basket:      { url: B31 + 'b31-arden-hanging-flower-basket.glb', tris: 1400, texCap: 160, height: 1.35, lift: 1.16, fill: 0.12, solid: 0, wall: true, kor: '걸이 꽃바구니' },
    hayBale:     { url: B31 + 'b31-arden-hay-bale-stack.glb',        tris: 1000, texCap: 160, height: 1.15, lift: 1.16, fill: 0.12, solid: 0.68, kor: '짚단 더미' },
    potionShelf: { url: B31 + 'b31-arden-potion-display-shelf.glb',  tris: 1400, texCap: 160, height: 2.10, lift: 1.16, fill: 0.12, solid: 0.66, kor: '물약 진열대' },
    carriage:    { url: B31 + 'b31-arden-royal-carriage.glb',        tris: 2200, texCap: 160, height: 2.40, lift: 1.16, fill: 0.12, obbHalf: [1.12, 1.66], axisAzDeg: 115.5, kor: '왕실 의전 마차' },
    trough:      { url: B31 + 'b31-arden-stone-drinking-trough.glb', tris: 800,  texCap: 160, height: 0.95, lift: 1.16, fill: 0.12, solid: 0.85, kor: '석제 말 물통' },
    weaponRack:  { url: B31 + 'b31-arden-weapon-rack-royal.glb',     tris: 1200, texCap: 160, height: 2.10, lift: 1.16, fill: 0.12, solid: 0.88, kor: '왕실 무기 거치대' },
    wheelbarrow: { url: B31 + 'b31-arden-wooden-wheelbarrow.glb',    tris: 1000, texCap: 160, height: 0.85, lift: 1.16, fill: 0.12, solid: 0.78, kor: '외바퀴 수레' }
  };
  /* 배치표 — ry = three.js rotation.y (라디안). 모델 정면은 -Z(방위각 180°), 원화 부감 보정으로 품목마다 실제 정면 방위가 ±25° 안에서 다르다.
     · 광장: 게시판(남변)·빵 진열대(남서 노점 옆)·물약 진열대(길드홀 서벽)·무기 거치대(북동 갑옷 노점 옆)·걸이 꽃바구니(길드홀 서벽 2.45m)
     · 내성: 왕실 의전 마차(천수각 앞뜰 동측 · 지면 y 8.5)
     · 포부르: 석제 말 물통(마구간 북서)·외바퀴 수레(부두·창고 앞)·짚단 더미(밀밭 1 동쪽 입구 밖)·비둘기장(남쪽 민가 마당) */
  const b31Spots = [
    { key: 'board',       x: 4.70,  z: 19.90, ry: 2.855,  name: 'B31_bulletinBoard' },   // 정면(공고문 면)이 남쪽 대가로 입구를 향한다 (모델 정면 az 205° + 164° = 9°)
    { key: 'breadRack',   x: -3.15, z: 13.65, ry: -0.33,  name: 'B31_breadRack' },
    { key: 'potionShelf', x: 10.42, z: 2.00,  ry: 1.35,   name: 'B31_potionShelf' },
    { key: 'weaponRack',  x: 9.00,  z: -0.60, ry: 2.70,   name: 'B31_weaponRack' },
    { key: 'basket',      x: 10.83, z: 9.60,  ry: Math.PI, y: G + 2.45, name: 'B31_hangingBasket' },
    { key: 'carriage',    x: 5.60,  z: -26.80, ry: -2.0158, name: 'B31_royalCarriage' },
    { key: 'trough',      x: 89.80, z: 23.20, ry: 0.30,   name: 'B31_drinkingTrough' },
    { key: 'wheelbarrow', x: 92.00, z: -8.00, ry: 0.40,   name: 'B31_wheelbarrow' },
    { key: 'hayBale',     x: -87.50, z: 25.60, ry: 0.20,  name: 'B31_hayBaleStack' },
    { key: 'dovecote',    x: 30.80, z: 90.60, ry: 0.50,   name: 'B31_dovecote' }
  ];
  const b31Loaded = {};
  const b31 = { loaded: [], failed: [], types: {}, tris: 0, instances: 0, bottomGapMaxM: 0, norm: {}, minGapM: 99, worst: null, wallMounts: 0,
    colliders: { circles: 0, obbs: 0 }, props: [], status: 'loading', degraded: false };
  function loadB31(key) {
    return new Promise((resolve) => {
      const def = b31Defs[key];
      new GLTFLoader(opts.manager).load(def.url, (gltf) => {
        const src = gltf.scene; src.updateMatrixWorld(true);
        let mesh = null; src.traverse((o) => { if (o.isMesh && !mesh) mesh = o; });
        if (!mesh) { b31Loaded[key] = null; b31.failed.push(key); resolve(key); return; }
        const geo = mesh.geometry.clone(); geo.applyMatrix4(mesh.matrixWorld);
        const m = mesh.material.clone(); m.side = THREE.FrontSide;
        m.userData = m.userData || {}; m.userData.touchupSkip = true;   // DarkEngine 터치업 v1.1 — Batch 31 생활 소품 손튜닝 색감 보존
        m.color.setRGB(def.lift * 1.03, def.lift, def.lift * 0.95);
        m.metalness = 0.04; m.roughness = Math.max(0.70, m.roughness || 0.85);
        const cap = def.texCap || 160;
        for (const slot of ['map', 'normalMap', 'bumpMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap']) {
          const t = m[slot]; if (!t) continue;
          const img = t.image, w = (img && img.width) || 0, h = (img && img.height) || 0;
          if (w && h) {
            glbTexStat.source += 1; glbTexStat.srcMB += w * h * 4 * 1.334 / 1048576;
            if (Math.max(w, h) > cap) { m[slot] = downscaleTex(t, cap); t.dispose(); glbTexStat.downscaled += 1; glbTexStat.capMB += cap * cap * 4 * 1.334 / 1048576; }
            else { t.anisotropy = 2; glbTexStat.capMB += w * h * 4 * 1.334 / 1048576; }
          }
        }
        if (def.fill && m.map) { m.emissive = new THREE.Color(0xffffff); m.emissiveMap = m.map; m.emissiveIntensity = def.fill; }
        m.needsUpdate = true;
        b31Loaded[key] = { geo, mat: m };
        resolve(key);
      }, undefined, () => { b31Loaded[key] = null; b31.failed.push(key); resolve(key); });
    });
  }
  function buildBatch31() {
    const placed = [];
    for (const key of Object.keys(b31Defs)) {
      const ld = b31Loaded[key], def = b31Defs[key];
      const spot = b31Spots.find((sp) => sp.key === key);
      if (!ld || !spot) continue;
      const norm = normalizeProp(ld.geo, def.height);
      b31.norm[key] = norm;
      if (Math.abs(norm.bottomY) > b31.bottomGapMaxM) b31.bottomGapMaxM = Math.abs(norm.bottomY);
      const y = (spot.y !== undefined) ? spot.y : terrainHeight(spot.x, spot.z);
      const gapR = def.obbHalf ? Math.max(def.obbHalf[0], def.obbHalf[1]) : (def.solid || 0);
      let gap = null;
      if (!def.wall) {
        gap = b30Gap(spot.x, spot.z, gapR);
        if (gap < b31.minGapM) { b31.minGapM = gap; b31.worst = { key, x: spot.x, z: spot.z, gap: +gap.toFixed(2) }; }
      }
      const mesh = new THREE.Mesh(ld.geo, ld.mat);
      mesh.name = spot.name || ('B31_' + key);
      mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
      mesh.position.set(spot.x, y, spot.z);
      mesh.rotation.y = spot.ry || 0;
      group.add(mesh);
      b31.types[key] = 1; b31.instances += 1; b31.tris += def.tris;
      b31.loaded.push(key);
      if (def.wall) b31.wallMounts += 1;
      const prop = { key, kor: def.kor, name: mesh.name, x: spot.x, z: spot.z, y: +y.toFixed(3), rotY: +mesh.rotation.y.toFixed(4), height: def.height, scale: +norm.scale.toFixed(4),
        baseSize: norm.baseSize, bottomGapM: +Math.abs(norm.bottomY).toFixed(4), wall: !!def.wall, gapM: gap === null ? null : +gap.toFixed(2), collider: null };
      b31.props.push(prop);
      placed.push({ key, spot, def, prop });
    }
    // 등록은 여유 실측 후 일괄 — 배치끼리 간섭 없음
    for (const { key, spot, def, prop } of placed) {
      if (def.wall) { prop.collider = { type: 'none', note: 'wall-mounted above head (2.45m)' }; continue; }
      if (def.obbHalf) {
        const ry = spot.ry || 0;
        const A = ((def.axisAzDeg !== undefined ? def.axisAzDeg : 180) * DEG) + ry;   // 길이축 월드 방위각 az=atan2(x,z)
        const a = Math.PI / 2 - A;
        obbs.push({ x: spot.x, z: spot.z, ca: Math.cos(a), sa: Math.sin(a), hw: def.obbHalf[0], hd: def.obbHalf[1], front: 0 });
        b31.colliders.obbs += 1;
        prop.collider = { type: 'obb', hw: def.obbHalf[0], hd: def.obbHalf[1], axisAzDeg: +(((A / DEG) % 360 + 360) % 360).toFixed(1) };
      } else if (def.solid > 0) {
        circles.push({ x: spot.x, z: spot.z, r: def.solid });
        b31.colliders.circles += 1;
        prop.collider = { type: 'circle', r: def.solid };
      }
    }
    // 등록 후 자기 검증 — 9기 중심 blocked() + 걸이 꽃바구니는 지면 위 높이 확인
    for (const prop of b31.props) {
      if (prop.wall) { prop.centerBlocked = false; continue; }
      prop.centerBlocked = blocked(prop.x, prop.z);
    }
    b31.status = b31.loaded.length === 0 ? 'degraded' : (b31.failed.length ? 'partial' : 'ok');
    b31.degraded = b31.loaded.length === 0;
  }

  /* ⑤-d. 3.7.0 @MUSE Batch 36 — 아덴성 외성 성문·광장·공방·강변 소품 SF3D .glb 7종 (정상 판정 7종만 · 주의 3종 제외)
     · 원화 10종(PR #1007 `assets/models/batch36/`) 중 정상 7종만 실배치 — 물레방아 · 목제 형틀 · 석제 이정표 · 약제사 작업대 · 목수 작업대 · 성 종탑 거치대 · 길드 두루마리 설교대
       (주의 3종 saddle-rack-stand · barrel-hoop-stack · candle-dipping-rack 은 결함으로 이번 배치 제외 · 로드하지 않는다)
     · texCap 160 (Batch 31 과 동일 규칙) — 512→160 리샘플 7장 × 0.13MB = +0.91MB → 메시 텍스처 57.9 → 58.8MB (+ PMREM 0.88 = 59.7MB ≤ 60.0MB)
     · bottom-center 정규화(바닥 밀착 0.000m) · solid proxy 7종(원형) · 배치 전 여유 실측(기존 충돌체·POI 인터랙션 원·B30·B31 포함) · 등록은 실측 후 일괄
     · userData.touchupSkip = true (DarkEngine 터치업 v1.1 색감 보존 · B27/B28·B30·B31 과 동일 규칙) · 개별 메시 7콜(드로우콜 +7) */
  const B36 = './assets/models/batch36/';
  const b36Defs = {
    waterWheel:  { url: B36 + 'b36-arden-water-wheel.glb',            tris: 1800, texCap: 160, height: 2.30, lift: 1.16, fill: 0.12, solid: 1.05, kor: '강변 물레방아' },
    pillory:     { url: B36 + 'b36-arden-pillory-stocks.glb',         tris: 1200, texCap: 160, height: 1.05, lift: 1.16, fill: 0.12, solid: 0.80, kor: '시장 광장 형틀' },
    milepost:    { url: B36 + 'b36-arden-stone-milepost.glb',         tris: 1200, texCap: 160, height: 1.35, lift: 1.16, fill: 0.12, solid: 0.48, kor: '남문 이정표' },
    mortarTable: { url: B36 + 'b36-arden-apothecary-mortar-table.glb', tris: 1800, texCap: 160, height: 1.15, lift: 1.16, fill: 0.12, solid: 0.80, kor: '약제사 작업대' },
    workbench:   { url: B36 + 'b36-arden-carpenter-workbench.glb',     tris: 1600, texCap: 160, height: 1.15, lift: 1.16, fill: 0.12, solid: 0.85, kor: '목수 작업대' },
    bellStand:   { url: B36 + 'b36-arden-castle-bell-stand.glb',       tris: 1400, texCap: 160, height: 2.35, lift: 1.16, fill: 0.12, solid: 0.86, kor: '성 종탑 거치대' },
    lectern:     { url: B36 + 'b36-arden-guild-scroll-lectern.glb',    tris: 1400, texCap: 160, height: 1.38, lift: 1.16, fill: 0.12, solid: 0.62, kor: '길드 두루마리 설교대' }
  };
  /* 배치표 — ry = three.js rotation.y (모델 정면 −Z · 정면 방위 az = ry + 180°)
     · waterWheel (102.0, −6.8): 부두와 창고 사이 강변 제방 — 바퀴 면을 동쪽 강물로 향함(ry −π/2)
     · pillory (10.3, 18.8): 시장 광장 남동 모서리(게시판·화단·가로등과 여유) — 광장 중앙을 향함
     · milepost (4.9, 99.9): 남문 바비칸 정문 밖 갈림길 잔디 삼각지 — 남서 대가로를 향함
     · mortarTable (5.6, 5.5): 북동 노점 앞 광장 — 분수·광장 중앙을 향함
     · workbench (7.0, 29.0): 대가로 북측 부르가주 가옥 처마 앞 — 거리를 향함
     · bellStand (4.4, 55.2): 내성문 경비병 초소 옆 츠빙거 — 대가로(서쪽)를 향함
     · lectern (−6.6, 10.9): 대성당·학자 옆(남서 노점 북동 모서리) — 광장(동쪽)을 향함 */
  const b36Spots = [
    { key: 'waterWheel',  x: 102.0, z: -6.8,  ry: -Math.PI / 2, name: 'B36_waterWheel' },
    { key: 'pillory',     x: 10.3,  z: 18.8,  ry: 0.77,        name: 'B36_pilloryStocks' },
    { key: 'milepost',    x: 4.9,   z: 99.9,  ry: 0.785,       name: 'B36_stoneMilepost' },
    { key: 'mortarTable', x: 5.6,   z: 5.5,   ry: 1.99,        name: 'B36_apothecaryMortarTable' },
    { key: 'workbench',   x: 7.0,   z: 29.0,  ry: 0.785,       name: 'B36_carpenterWorkbench' },
    { key: 'bellStand',   x: 4.4,   z: 55.2,  ry: 1.571,       name: 'B36_castleBellStand' },
    { key: 'lectern',     x: -6.6,  z: 10.9,  ry: -1.05,       name: 'B36_guildScrollLectern' }
  ];
  const b36Loaded = {};
  const b36 = { loaded: [], failed: [], types: {}, tris: 0, instances: 0, bottomGapMaxM: 0, norm: {}, minGapM: 99, worst: null,
    poiMinGapM: 99, poiWorst: null, colliders: { circles: 0 }, solid: { checked: 0, blocked: 0, miss: [] }, props: [], status: 'loading', degraded: false };
  function loadB36(key) {
    return new Promise((resolve) => {
      const def = b36Defs[key];
      new GLTFLoader(opts.manager).load(def.url, (gltf) => {
        const src = gltf.scene; src.updateMatrixWorld(true);
        let mesh = null; src.traverse((o) => { if (o.isMesh && !mesh) mesh = o; });
        if (!mesh) { b36Loaded[key] = null; b36.failed.push(key); resolve(key); return; }
        const geo = mesh.geometry.clone(); geo.applyMatrix4(mesh.matrixWorld);
        const m = mesh.material.clone(); m.side = THREE.FrontSide;
        m.userData = m.userData || {}; m.userData.touchupSkip = true;   // DarkEngine 터치업 v1.1 — Batch 36 소품 손튜닝 색감 보존
        m.color.setRGB(def.lift * 1.03, def.lift, def.lift * 0.95);
        m.metalness = 0.04; m.roughness = Math.max(0.70, m.roughness || 0.85);
        const cap = def.texCap || 160;
        for (const slot of ['map', 'normalMap', 'bumpMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap']) {
          const t = m[slot]; if (!t) continue;
          const img = t.image, w = (img && img.width) || 0, h = (img && img.height) || 0;
          if (w && h) {
            glbTexStat.source += 1; glbTexStat.srcMB += w * h * 4 * 1.334 / 1048576;
            if (Math.max(w, h) > cap) { m[slot] = downscaleTex(t, cap); t.dispose(); glbTexStat.downscaled += 1; glbTexStat.capMB += cap * cap * 4 * 1.334 / 1048576; }
            else { t.anisotropy = 2; glbTexStat.capMB += w * h * 4 * 1.334 / 1048576; }
          }
        }
        if (def.fill && m.map) { m.emissive = new THREE.Color(0xffffff); m.emissiveMap = m.map; m.emissiveIntensity = def.fill; }
        m.needsUpdate = true;
        b36Loaded[key] = { geo, mat: m };
        resolve(key);
      }, undefined, () => { b36Loaded[key] = null; b36.failed.push(key); resolve(key); });
    });
  }
  function buildBatch36() {
    const placed = [];
    for (const key of Object.keys(b36Defs)) {
      const ld = b36Loaded[key], def = b36Defs[key];
      const spot = b36Spots.find((sp) => sp.key === key);
      if (!ld || !spot) continue;
      const norm = normalizeProp(ld.geo, def.height);
      b36.norm[key] = norm;
      if (Math.abs(norm.bottomY) > b36.bottomGapMaxM) b36.bottomGapMaxM = Math.abs(norm.bottomY);
      const y = terrainHeight(spot.x, spot.z);
      // 배치 전 여유 실측 — 기존 충돌체(원·박스·OBB·가옥 처마·B30·B31) + POI 인터랙션 원
      const gap = b30Gap(spot.x, spot.z, def.solid);
      if (gap < b36.minGapM) { b36.minGapM = gap; b36.worst = { key, x: spot.x, z: spot.z, gap: +gap.toFixed(2) }; }
      let pg = 1e9, pwho = null;
      for (const p of pois) { const g = Math.hypot(spot.x - p.x, spot.z - p.z) - p.r - def.solid; if (g < pg) { pg = g; pwho = p.id; } }
      if (pg < b36.poiMinGapM) { b36.poiMinGapM = pg; b36.poiWorst = { key, x: spot.x, z: spot.z, poi: pwho, gap: +pg.toFixed(2) }; }
      const mesh = new THREE.Mesh(ld.geo, ld.mat);
      mesh.name = spot.name || ('B36_' + key);
      mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
      mesh.position.set(spot.x, y, spot.z);
      mesh.rotation.y = spot.ry || 0;
      group.add(mesh);
      b36.types[key] = 1; b36.instances += 1; b36.tris += def.tris;
      b36.loaded.push(key);
      const prop = { key, kor: def.kor, name: mesh.name, x: spot.x, z: spot.z, y: +y.toFixed(3), rotY: +mesh.rotation.y.toFixed(4), height: def.height, scale: +norm.scale.toFixed(4),
        baseSize: norm.baseSize, bottomGapM: +Math.abs(norm.bottomY).toFixed(4), solidR: def.solid, gapM: +gap.toFixed(2), poiGapM: +pg.toFixed(2), poi: pwho, collider: null, centerBlocked: false };
      b36.props.push(prop);
      placed.push({ key, spot, def, prop });
    }
    // solid proxy 등록 — 실측 후 일괄 (배치끼리 간섭 없음)
    for (const { spot, def, prop } of placed) {
      circles.push({ x: spot.x, z: spot.z, r: def.solid });
      b36.colliders.circles += 1;
      prop.collider = { type: 'circle', r: def.solid };
    }
    // 등록 후 자기 검증 — 7기 중심 blocked() 실측
    for (const prop of b36.props) {
      prop.centerBlocked = blocked(prop.x, prop.z);
      b36.solid.checked += 1;
      if (prop.centerBlocked) b36.solid.blocked += 1; else b36.solid.miss.push({ key: prop.key, x: prop.x, z: prop.z });
    }
    b36.status = b36.loaded.length === 0 ? 'degraded' : (b36.failed.length ? 'partial' : 'ok');
    b36.degraded = b36.loaded.length === 0;
  }

  /* ⑥ 충돌 판정 · 지면 */  /* ⑥ 충돌 판정 · 지면 */
  const CIT_RING = CIT.wallRadiusM, CIT_TH = CIT.wallThicknessM;
  const STAIR_STEP_MAX = 1.05;   // 3.4.0: 한 프레임에 넘을 수 있는 높이장 단차 상한(m) — 계단 램프(프레임당 ≤0.2m)는 통과, 벽면·계단 측면·낙하·둔턱 절벽은 차단
  function blocked(x, z, y) {
    const PR = 0.42;
    const r = Math.hypot(x, z);
    if (r > WORLD_R) return true;
    if (r > MOAT_IN - 0.8 && r < MOAT_OUT + 0.8) {
      const south = Math.abs(x) <= 2.7 && z > 0, east = Math.abs(z) <= 2.35 && x > 0;
      if (!south && !east) return true;
    }
    /* 3.6.0: 수역 경계 — 해자·외성 강은 물속으로 걸어 들어갈 수 없다 (DOT 04:30 · 외성 강 (114,0) 지면 -3.5m 통과 차단)
       · 도개교 2곳(남 |x|≤3.2 · z 72.4~85.6 / 동 |z|≤2.8 · x 72.4~85.6 · 다리 지면 0.68)만 예외
       · 수면 아래로 0.2m 넘게 잠기는 지면(강바닥 BED_Y=-3.5 · 해자 바닥)이면 고체 — 물 위로 걸을 수 없다 */
    if (waterDepth(x, z) > 0.02) {
      const onBridge = (Math.abs(x) <= 3.2 && z > 72.4 && z < 85.6) || (Math.abs(z) <= 2.8 && x > 72.4 && x < 85.6);
      if (!onBridge && terrainHeight(x, z) < WATER_Y - 0.2) return true;
    }
    /* 3.4.0: 성벽 고리 — y(발높이)에 따라 다르게 동작한다
       · 지상(y 생략 또는 성벽 상단보다 낮음): 벽체 그대로 고체(기존 동작과 같다)
       · 성벽 상단 높이(y ≥ topY − 1.2): 순찰로 보행 띠[rIn+innerPad … crenelIn−edgePad] 안·성문 문루 밖만 허용 — 안쪽 낙하·바깥 총안 추락 차단
       · 계단 꼭대기 접합부(onWallStair)는 상단 높이에서도 이어진다. 지상에서 계단 발판 위로 오르는 동안에는 계단 폭 만큼 벽체 띠 안쪽을 허용 */
    const feetY = (typeof y === 'number' && isFinite(y)) ? y : null;
    for (const key of ['outer', 'inner']) {
      const w = WALL_WALK[key];
      if (Math.abs(r - w.R) < w.T / 2 + 0.55) {
        const south = Math.abs(x) <= 2.5 && z > 0, east = Math.abs(z) <= 2.1 && x > 0;
        if (!south && !east) {
          const th = Math.atan2(x, z);
          const onTop = feetY !== null && feetY >= w.topY - 1.2;
          const walkBand = onTop && r >= w.rIn + w.innerPad && r <= w.crenelIn - w.edgePad && !inGateZone(w, th);
          const stairEdge = onWallStair(w, x, z, r);
          if (!walkBand && !stairEdge) return true;
        }
      }
    }
    /* 3.4.0: 높이장 단차 — 계단·성벽·둔턱처럼 지면 높이가 갑자기 바뀌는 곳(벽면·계단 측면·순찰로 밖 낙하)은 못 넘는다 */
    if (feetY !== null) {
      const gy = groundHeight(x, z);
      if (Math.abs(gy - feetY) > STAIR_STEP_MAX) return true;
    }
    // 바비칸 문루 벽 + 옆 방벽
    const bz = D.moat.barbican.pos[1];
    if (z > bz - 1.9 && z < bz + 1.9 && Math.abs(x) > 2.35 && Math.abs(x) < 7.4) return true;
    if (z > 88.4 && z < 95.2 && Math.abs(x) > 7.2 && Math.abs(x) < 12.8) return true;
    // 내성 성벽 고리 (남문 통로 제외)
    const dc = Math.hypot(x - CIT_X, z - CIT_Z);
    if (Math.abs(dc - CIT_RING) < CIT_TH / 2 + 0.6) {
      const gate = Math.abs(x) <= 1.75 && z > CIT_Z;
      if (!gate) return true;
    }
    // 계단 난간 통로 제한
    if (z > -20.2 && z < -10.0 && Math.abs(x) > 1.62 && dc < 26) return true;
    for (let i = 0; i < circles.length; i++) {
      const c = circles[i], dx = x - c.x, dz = z - c.z, rr = c.r + PR;
      if (dx * dx + dz * dz < rr * rr) return true;
    }
    for (let i = 0; i < boxColliders.length; i++) {
      const b = boxColliders[i];
      if (x > b.x1 - PR && x < b.x2 + PR && z > b.z1 - PR && z < b.z2 + PR) return true;
    }
    for (let i = 0; i < obbs.length; i++) {
      const o = obbs[i], dx = x - o.x, dz = z - o.z;
      const tz = dx * o.ca + dz * o.sa, tx = dx * o.sa - dz * o.ca;
      if (Math.abs(tx) < o.hw + PR && tz > -o.hd - PR && tz < o.hd + o.front + PR) return true;
    }
    return false;
  }
  function zoneAt(x, z) {
    const dc = Math.hypot(x - CIT_X, z - CIT_Z);
    if (dc < 23.5 && z < -10.2) return 'citadel';
    if (Math.hypot(x, z) < R_OUT + 1.5) return 'city';
    return 'faubourg';
  }

  /* ⑦ 상호작용 POI — 중세도시학 랜드마크 9곳 */
  const pois = [
    { id: 'gate', name: '바비칸 성문 경비병', x: 2.2, z: 86.2, r: 3.6,
      text: '「성문은 통제 중이다. 공주의 명령서 없이는 누구도 들일 수 없소.」\n— 바비칸 쌍탑과 도개교. 2막 본편에서 《공주의 명령서》를 손에 넣어야 열린다.' },
    { id: 'drawbridge', name: '남쪽 도개교', x: 3.6, z: 75.2, r: 2.8,
      text: '쇠사슬로 들어 올리는 목조 도개교. 아래로 해자 물길이 성벽을 감싸 돈다.' },
    { id: 'fountain', name: '중앙 시장 광장 분수', x: 3.2, z: 8.0, r: 3.0,
      text: '2단 석조 분수. 시장 광장 한가운데서 물줄기가 황혼 빛을 받는다.\n— 광장을 둘러 대성당·길드홀·노점이 모여 있다.' },
    { id: 'cathedral', name: '아덴 대성당', x: -7.0, z: 6.0, r: 2.6,
      text: '첨탑이 도시에서 가장 높은 고딕 대성당. 종소리가 골목 깊이까지 퍼진다.' },
    // 3.4.1: 대성당 정문 포탈 — [E] 확인 대사 뒤 한 번 더 [E]로 act2_cathedral.html 이동
    //   · 기존 랜드마크 POI 'cathedral'은 정문 앞 광장 안내(-7.0, 6.0 · r 2.6)로 두고, 문 앞 1.5m 는 'cathedralDoor'가 맡는다(가장 가까운 POI 우선)
    { id: 'cathedralDoor', name: '아덴 대성당 문', x: -8.0, z: 6.0, r: 1.5,
      text: '「대성당 입구」\n첨두 아치 위로 장미 창이 빛나고, 겹호두나무 문짝에 금빛 장미 문장이 새겨져 있다. 무거운 문이 열리며 백회암 신랑과 촛불이 어른거린다.\n— 한 번 더 [E]를 누르면 대성당 안으로 이동한다.',
      portal: 'act2_cathedral.html', portalLabel: '대성당으로 들어가기',
      portalEnter: '대성당의 문이 무거운 소리를 내며 열린다. 잠시 후 대성당 안으로 들어간다…',
      portalEnterReady: '대성당의 문이 무거운 소리를 내며 열린다. 「아덴 대성당」 안으로 들어간다…',
      portalBlockedText: '대성당의 문은 아직 열리지 않았다. 안내자가 문을 여는 준비가 끝나면 이 문으로 들어갈 수 있다.' },
    { id: 'guildhall', name: '아덴 길드홀', x: 10.6, z: 6.0, r: 3.0,
      text: '길드홀. 아덴 상인 길드가 시장 세와 성벽 보수를 관장한다.' },
    { id: 'stall', name: '시장 노점', x: -4.4, z: 3.4, r: 2.6,
      text: '천막 아래 과일과 빵이 가지런하다.\n「아덴 시장에 온 걸 환영하오, 순례자.」' },
    { id: 'scholar', name: '아덴 학자', x: -8.0, z: 9.2, r: 2.4,
      text: '「왕이 사라진 뒤로 내성 문은 굳게 닫혔소. 공주님조차 명령서 없이는 성에 들지 못하지…」' },
    { id: 'citadel', name: '내성 성채 문', x: 0.0, z: -16.6, r: 3.2,
      text: '절벽 위 내성 성채의 문. 석조 계단을 오르면 왕실 천수각이 눈앞에 선다.' },
    { id: 'keepDoor', name: '왕성 알현실 문', x: 0.0, z: -29.4, r: 3.0,
      text: '「왕성 알현실 · 준비 중」\n금빛 왕관 문장이 새겨진 겹호두나무 대문이 무거운 소리를 내며 열린다. 공주님을 알현하는 의식은 아직 준비 중이지만, 먼저 알현실 안으로 들어가 볼 수 있다.\n— 한 번 더 [E]를 누르면 알현실로 이동한다.',
      portal: 'act2_throne_room.html', portalLabel: '왕성 알현실로 들어가기',
      portalEnter: '대문이 활짝 열린다. 잠시 후 왕성 알현실로 들어간다…',
      portalEnterReady: '대문이 활짝 열린다. 「왕성 알현실」로 들어간다…',
      portalBlockedText: '왕성 알현실의 문은 아직 열리지 않았다. 알현실 공사가 끝나면 이 문으로 들어갈 수 있다.' },   // 3.4.0: 왕도 대문 포탈 — 확인 대사 뒤 재입력으로 이동
    { id: 'windmill', name: '풍차 언덕', x: -88.4, z: 59.2, r: 4.2,
      text: '바람을 받은 풍차 두 기가 밀가루를 빻는다. 밀밭 너머로 성벽이 병풍처럼 둘러 있다.' },
    { id: 'dock', name: '강변 부두', x: 98.4, z: -1.2, r: 3.8,
      text: '강변 부두. 크레인이 화물을 내리고 창고와 마구간으로 실어 나른다.' }
  ];

  /* ⑧ 비동기 GLB 로드 */
  /* 3.6.0: 자산 상태 — 로드 전 'loading' → 완료 후 'ready' / 필수 조경 전멸 시 'degraded' (stats.degraded · world.status) */
  const status = { state: 'loading', degraded: false, reasons: [], assets: { glb: null, b30: null, b31: null, b36: null } };
  let readyResolve; const ready = new Promise((res) => { readyResolve = res; });
  (async () => {
    const keys = Object.keys(glbDefs); let done = 0;
    await Promise.all(keys.map((k) => loadGLB(k).then(() => { done += 1; if (opts.onProgress) opts.onProgress(done / keys.length); })));
    instances.forEach((def, i) => instantiate(def, i));
    // 3단계 GLB 소품 실배치 + 로드 성공 키의 절차 폴백 그룹 제거(미로드 키는 그대로 폴백 유지)
    propInstances.forEach((def, i) => instantiate(def, i));
    // 3.5.0 Batch 30 — 수목·정원·조경 GLB 10종 로드 → InstancedMesh 실배치 (3.4.1 절차 각진 나무·덤불은 이미 0기)
    await Promise.all(Object.keys(b30Defs).map((k) => loadB30(k)));
    buildBatch30();
    // 3.6.0 Batch 31 — 거리·광장·포부르 생활 소품 GLB 10종 로드 → 개별 메시 실배치 + solid proxy
    await Promise.all(Object.keys(b31Defs).map((k) => loadB31(k)));
    buildBatch31();
    // 3.7.0 Batch 36 — 강변·광장·공방·성문 소품 GLB 7종(정상 판정) 로드 → 개별 메시 실배치 + solid proxy
    await Promise.all(Object.keys(b36Defs).map((k) => loadB36(k)));
    buildBatch36();
    for (const key of Object.keys(fallbackGroups)) {
      if (loaded[key]) { const g = fallbackGroups[key]; if (g && g.parent) g.parent.remove(g); fallbackGroups[key] = null; }
    }
    // 3.6.0: 자산 상태 — Batch 30 로더 전부 실패(0/10)면 조용히 0기로 ready 하지 않고 degraded 로 표시
    {
      const glbFailedKeys = keys.filter((k) => !loaded[k]);
      b30.status = b30.loaded.length === 0 ? 'degraded' : (b30.failed.length ? 'partial' : 'ok');
      b30.degraded = b30.loaded.length === 0;
      status.assets.glb = { loaded: keys.length - glbFailedKeys.length, failed: glbFailedKeys.length, failedKeys: glbFailedKeys };
      status.assets.b30 = { loaded: b30.loaded.length, failed: b30.failed.length, failedKeys: b30.failed.slice(), instances: b30.instances, trieCount: b30.tris, state: b30.status, degraded: b30.degraded };
      status.assets.b31 = { loaded: b31.loaded.length, failed: b31.failed.length, failedKeys: b31.failed.slice(), instances: b31.instances, state: b31.status, degraded: b31.degraded };
      status.assets.b36 = { loaded: b36.loaded.length, failed: b36.failed.length, failedKeys: b36.failed.slice(), instances: b36.instances, state: b36.status, degraded: b36.degraded };
      status.degraded = b30.degraded || b31.degraded || b36.degraded;
      status.reasons = [];
      if (b30.degraded) status.reasons.push('batch30:all-failed');
      if (b31.degraded) status.reasons.push('batch31:all-failed');
      if (b36.degraded) status.reasons.push('batch36:all-failed');
      status.state = status.degraded ? 'degraded' : 'ready';
    }
    // 분수 FX 재앵커 — GLB 분수는 실측 대야 비율(모델 H 0.871 대역), 절차 폴백 분수는 2단계 좌표
    {
      const fx = PLAZA.fountain.pos[0], fz = PLAZA.fountain.pos[1];
      if (loaded.fountain) {
        const Hf = glbDefs.fountain.norm[1], sc = Hf / loaded.fountain.size.y;
        const rL = 0.37 * sc, rU = 0.20 * sc;
        fount.discs = [{ x: fx, y: G + 0.375 * Hf, z: fz, r: rL }, { x: fx, y: G + 0.64 * Hf, z: fz, r: rU }];
        fount.jet = { x: fx, y: G + 0.93 * Hf, z: fz, yUpper: G + 0.64 * Hf, yLower: G + 0.375 * Hf, rUpper: rU + 0.12 };
      } else {
        /* 3.6.0: 분수 GLB 실패(절차 폴백) — 항상 표시되는 팔각 화강암 기단(상단 G+1.12 = 1.57m) 위로 절차 분수를 통째로 올린다.
           기존 폴백 물판 y=G+0.95(1.40m)가 기단 상단 1.57m 아래에 매몰돼 보이던 결함(DOT 04:30) 수정 — FX 앵커·물줄기도 같은 lift. */
        const lift = FOUNTAIN_PLINTH.t2y1;
        if (fallbackGroups.fountain) fallbackGroups.fountain.position.y = lift;
        fount.discs = [{ x: fx, y: G + lift + 0.95, z: fz, r: 2.3 }, { x: fx, y: G + lift + 3.04, z: fz, r: 0.99 }];
        fount.jet = { x: fx, y: G + lift + 4.28, z: fz, yUpper: G + lift + 3.05, yLower: G + lift + 0.96, rUpper: 1.0 };
      }
    }
    fountFX = buildFountainFX(group, fount);
    readyResolve(world);
  })();

  /* ⑨ 업데이트 — 물 시간 · 풍차 회전 · 연기 · 글로우 일렁임 */
  const state = { time: 0 };
  function update(dt = 0.016) {
    const d = Math.min(0.1, Math.max(0, dt));
    state.time += d; const t = state.time;
    water.mat.uniforms.uTime.value = t;
    bannerWave.value = t;   // 3.5.1 왕실 깃발 바람 물결
    const uScale = (typeof window !== 'undefined' ? (window.innerHeight || 900) : 900) * 1.2;
    glows.mat.uniforms.uTime.value = t; glows.mat.uniforms.uScale.value = uScale;
    for (const m of fountFX.mats) m.uniforms.uTime.value = t;
    if (fountFX.pmat) { fountFX.pmat.uniforms.uTime.value = t; fountFX.pmat.uniforms.uScale.value = uScale; }
    for (let i = 0; i < windmillSpinners.length; i++) windmillSpinners[i].rotation.z = t * (0.55 + i * 0.08);
    for (const sp of smoke) {
      const u = sp.userData, k = ((t * u.speed + u.phase) % 1 + 1) % 1;
      sp.position.set(u.base[0] + Math.sin(t * 0.7 + u.phase) * 0.5 * k, u.base[1] + k * 4.2, u.base[2] + Math.cos(t * 0.5 + u.phase) * 0.3 * k);
      const sc = 0.7 + k * 2.6;
      sp.scale.set(sc, sc, 1);
      sp.material.opacity = 0.30 * (1 - k) * Math.min(1, k * 6 + 0.2);
    }
  }

  function countTris(obj) {
    let t = 0; obj.traverse((o) => { if (o.isMesh && o.geometry) { const g = o.geometry; t += (g.index ? g.index.count : g.attributes.position.count) / 3; } });
    return Math.round(t);
  }
  function textureVramMB() {
    const seen = new Set(); let bytes = 0, count = 0;
    group.traverse((o) => {
      if (!o.isMesh) return;
      const ms = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of ms) {
        if (!m) continue;
        for (const slot of GLB_TEX_SLOTS) {
          const t = m[slot]; if (!t || seen.has(t.uuid)) continue; seen.add(t.uuid);
          const img = t.image, w = img ? (img.width || 0) : 0, h = img ? (img.height || 0) : 0;
          if (w && h) { bytes += w * h * 4 * 1.334; count += 1; }
        }
        // 3.7.1: 셰이더 uniform 전용 텍스처(흙 텍스처 · 물 높이장)도 실제 VRAM 으로 정직하게 합산
        const ex = (m.userData && m.userData.ardenExtraTextures) || [];
        for (const t of ex) {
          if (!t || seen.has(t.uuid)) continue; seen.add(t.uuid);
          const img = t.image || t.source && t.source.data, w = img ? (img.width || 0) : 0, h = img ? (img.height || 0) : 0;
          if (w && h) { bytes += w * h * 4 * 1.334; count += 1; }
        }
      }
    });
    return { textures: count, mb: +(bytes / 1048576).toFixed(1) };
  }
  /* 3.5단계: NPC 4명 자리와 GLB 소품·충돌체 간 여유(clearance m) — 겹침 0 자동 점검 */
  function colliderClearance(x, z, self) {
    let best = 1e9;
    for (const c of circles) {
      if (self && c.x === self.x && c.z === self.z && c.r === self.collide) continue;   // 자기 몸 충돌원 제외
      const g = Math.hypot(x - c.x, z - c.z) - c.r; if (g < best) best = g;
    }
    for (const b of boxColliders) {
      const ex = Math.max(b.x1 - x, 0, x - b.x2), ez = Math.max(b.z1 - z, 0, z - b.z2);
      let g = Math.hypot(ex, ez);
      if (g === 0) g = -Math.min(x - b.x1, b.x2 - x, z - b.z1, b.z2 - z);   // 박스 안 — 음수
      if (g < best) best = g;
    }
    for (const o of obbs) {
      const dx = x - o.x, dz = z - o.z, tz = dx * o.ca + dz * o.sa, tx = dx * o.sa - dz * o.ca;
      const ex = Math.max(Math.abs(tx) - o.hw, 0), ez = Math.max(-o.hd - tz, 0, tz - (o.hd + o.front));
      let g = Math.hypot(ex, ez);
      if (g === 0) g = -Math.min(o.hw - Math.abs(tx), tz + o.hd, o.hd + o.front - tz);
      if (g < best) best = g;
    }
    return +best.toFixed(2);
  }
  function npcClearances() {
    const r = {};
    for (const def of instances) r[def.name] = colliderClearance(def.x, def.z, def.collide ? def : null);
    return r;
  }
  /* 3.3.1단계: 둔턱 ↔ 주변 주택 겹침 전수 검사 — 집 처마 바깥 박스(테두리 샘플)가 둔턱 기슭(rBot(θ)) 밖으로 얼마나 나와 있는지
     여유 = (성채 중심(0,-34)에서 점까지 거리) - rBot(θ) · 0 미만 = 둔턱 경사에 파묻힘 */
  function moundBaseR(th) { return MOUND_BAND.rBot * citadelSkirtWarp(th, 0); }
  function computeMoundHouseClearance() {
    let minC = Infinity, overlap = 0, checked = 0, worst = null;
    for (const h of out.houses) {
      if (!h.eave) continue;
      checked += 1;
      const cr = Math.cos(h.ry), sr = Math.sin(h.ry), { hw, zi, zo } = h.eave;
      let hc = Infinity;
      for (let i = 0; i <= 8; i++) {
        const t = i / 8;
        const pts = [[-hw + 2 * hw * t, zi], [-hw + 2 * hw * t, zo], [-hw, zi + (zo - zi) * t], [hw, zi + (zo - zi) * t]];
        for (const [lx, lz] of pts) {
          const wx = h.x + lx * cr + lz * sr, wz = h.z - lx * sr + lz * cr;
          const c = Math.hypot(wx - CIT_X, wz - CIT_Z) - moundBaseR(Math.atan2(wx - CIT_X, wz - CIT_Z));
          if (c < hc) hc = c;
        }
      }
      if (hc < 0) overlap += 1;
      if (hc < minC) { minC = hc; worst = { x: +h.x.toFixed(2), z: +h.z.toFixed(2), ward: h.ward || h.kind }; }
    }
    return { checked, overlapCount: overlap, minClearance: +minC.toFixed(2), worst };
  }
  /* 3.4.0: 성벽 계단 발판 돌레 전수 실측 — 충돌원·박스·OBB·집 처마까지의 최소 여유(m) + 순찰로 걸을 수 있는 호 구간 */
  function stairClearance(st) {
    const thB = st.thBottomDeg * DEG, dth = wrapAngle(st.thTopDeg * DEG - thB);
    let best = 1e9, who = null, n = 0;
    for (let i = 0; i <= 120; i++) {
      const th = thB + dth * i / 120;
      for (const rr of [st.innerEdgeR, (st.innerEdgeR + st.rIn) / 2, st.rIn]) {
        const x = Math.sin(th) * rr, z = Math.cos(th) * rr; n += 1;
        for (const c of circles) { const g = Math.hypot(x - c.x, z - c.z) - c.r; if (g < best) { best = g; who = { kind: 'collider', x: +c.x.toFixed(2), z: +c.z.toFixed(2), r: +c.r.toFixed(2) }; } }
        for (const b of boxColliders) { const ex = Math.max(b.x1 - x, 0, x - b.x2), ez = Math.max(b.z1 - z, 0, z - b.z2); let g = Math.hypot(ex, ez); if (g === 0) g = -Math.min(x - b.x1, b.x2 - x, z - b.z1, b.z2 - z); if (g < best) { best = g; who = { kind: 'box' }; } }
        for (const o of obbs) { const dx = x - o.x, dz = z - o.z, tz = dx * o.ca + dz * o.sa, tx = dx * o.sa - dz * o.ca; const ex = Math.max(Math.abs(tx) - o.hw, 0), ez = Math.max(-o.hd - tz, 0, tz - (o.hd + o.front)); let g = Math.hypot(ex, ez); if (g === 0) g = -Math.min(o.hw - Math.abs(tx), tz + o.hd, o.hd + o.front - tz); if (g < best) { best = g; who = { kind: 'obb', x: +o.x.toFixed(2), z: +o.z.toFixed(2) }; } }
        for (const h of out.houses) {
          if (!h.eave) continue;
          const cr = Math.cos(h.ry), sr = Math.sin(h.ry), dx = x - h.x, dz = z - h.z;
          const lx = dx * cr - dz * sr, lz = dx * sr + dz * cr, { hw, zi, zo } = h.eave;
          const ex = Math.max(Math.abs(lx) - hw, 0), ez = Math.max(zi - lz, 0, lz - zo); let g = Math.hypot(ex, ez);
          if (g === 0) g = -Math.min(hw - Math.abs(lx), lz - zi, zo - lz);
          if (g < best) { best = g; who = { kind: 'houseEave', x: +h.x.toFixed(2), z: +h.z.toFixed(2) }; }
        }
      }
    }
    return { minClearance: +best.toFixed(2), worst: who, samples: n };
  }
  function stairWalkwayBay(st) {
    const w = WALL_WALK[st.wall];
    const rMid = (w.rIn + w.innerPad + w.crenelIn - w.edgePad) / 2;
    const step = 0.25 * DEG, thTop = st.thTopDeg * DEG;
    const okAt = (th) => !blocked(Math.sin(th) * rMid, Math.cos(th) * rMid, w.topY);
    let a = thTop, b = thTop, guard = 0;
    while (guard++ < 400 && okAt(a - step)) a -= step;
    guard = 0;
    while (guard++ < 400 && okAt(b + step)) b += step;
    return { fromDeg: +(((a / DEG) % 360 + 360) % 360).toFixed(2), toDeg: +(((b / DEG) % 360 + 360) % 360).toFixed(2), lengthM: +((b - a) * rMid).toFixed(2), walkR: +rMid.toFixed(2) };
  }
  function getStats() {
    const npcClr = npcClearances();
    const P = FOUNTAIN_PLINTH;
    const fxDiscs = fount.discs.map((d) => ({ y: +d.y.toFixed(3), r: +d.r.toFixed(3) }));
    const fxJet = fount.jet ? { y: +fount.jet.y.toFixed(3), yUpper: +fount.jet.yUpper.toFixed(3), yLower: +fount.jet.yLower.toFixed(3) } : null;
    return {
      moduleId: MODULE_ID, version: MODULE_VERSION,
      urbanismModule: URBANISM_MODULE_ID, urbanismVersion: URBANISM_MODULE_VERSION,
      tris: countTris(group), cityTris: cityGroup.userData.tris, cityParts: cityGroup.userData.parts,
      houses: out.houses.length, burgageLots: D.burgageLots.length, glbs: instances.length, glbTris,
      glbProps: glbPropCount, glbPropTris, glbPropKeys: Object.keys(propLoaded).length,
      stage3: {
        glbProps: glbPropCount, glbPropKeys: Object.keys(propLoaded).length, loadedKeys: Object.keys(propLoaded),
        glbPropTris, fallbackRemaining: Object.keys(fallbackGroups).filter((k) => fallbackGroups[k]),
        fountainFxAnchor: loaded.fountain ? 'glb' : 'procedural'
      },
      stage35: {
        dockProceduralShips: 0,                 // 2단계 절차 범선 2척(흰 돛 판) 삭제
        scholar: { x: -8.0, z: 9.2 },
        npcClearance: npcClr, npcClearanceMin: Math.min(...Object.values(npcClr)),
        fountainPlinth: {
          tiers: 2, bottomY: +(G + P.t1y0).toFixed(3), topY: +(G + P.t2y1).toFixed(3), baseRadius: P.t1r, topRadius: P.t2rt,
          fxAnchor: loaded.fountain ? 'glb' : 'procedural', discs: fxDiscs, jet: fxJet,
          fxLowerAbovePlinth: fxDiscs.length > 0 && fxDiscs[0].y > G + P.t2y1,
          // 3.6.0: 폴백(절차) 분수는 기단 위로 lift(1.12m) — 물판이 기단 상단(1.57m) 아래에 매몰되지 않는다
          fallbackLiftM: +(loaded.fountain ? 0 : P.t2y1).toFixed(2),
          plinthTopY: +(G + P.t2y1).toFixed(3),
          fallbackWaterDiscAbovePlinth: fxDiscs.length > 0 && fxDiscs[0].y > G + P.t2y1
        },
        weathering: {
          ashlarRoughnessMap: !!tex.ashlar.roughnessMap, ashlarRows: ASHLAR_ROWS.length, ashlarIrregular: true,
          sootBands: cityGroup.userData.keyCounts.soot || 0, dampShader: ['stone', 'base', 'trim'],
          slate: 'royal-blue'
        }
      },
      stage33: {
        moundGrass: {
          materialKey: 'mound', materialName: mats.mound.name, shader: 'arden-mound-grass-v1',
          mapTex: !!mats.mound.map, bumpMap: !!mats.mound.bumpMap, tileM: 5, texSize: 512,
          texMeanRGB: tex.mound.meanRGB,
          skirtParts: cityGroup.userData.keyCounts.mound || 0, rockBoulders: cityGroup.userData.keyCounts.rock || 0,
          band: { rBot: MOUND_BAND.rBot, rTop: MOUND_BAND.rTop, seg: MOUND_BAND.seg, tris: MOUND_BAND.seg * 2 },
          tufts: moundTufts.userData.tufts || 0, shrubs: 0,
          blend: { footY: [0.55, 1.75], rimY: [7.05, 8.10], stairHalfWidthM: [2.35, 4.55], stairZ: [-21.0, -18.6], patch: [0.58, 1.22] }
        },
        pureWhite: {
          ashlarMeanRGB: tex.ashlar.meanRGB, ashlarLuma: +(0.2126 * tex.ashlar.meanRGB[0] + 0.7152 * tex.ashlar.meanRGB[1] + 0.0722 * tex.ashlar.meanRGB[2]).toFixed(4),
          jointColorRGB: [0.615, 0.635, 0.675], jointHalfWidthM: 0.042, jointEdgeM: [0.009, 0.042],
          stoneColor: [1.0, 1.0, 1.0], baseColor: [0xe8 / 255, 0xed / 255, 0xf5 / 255], trimColor: [1.0, 1.0, 1.0], sootColor: [0xb6 / 255, 0xbf / 255, 0xd0 / 255],
          bumpScaleStone: 2.6, roughnessMap: !!tex.ashlar.roughnessMap, weatheringStrength: 0.58
        }
      },
      towers: D.outerWall.towers.length + D.innerWall.towers.length + CIT.watchtowers.length,
      moundHouse: computeMoundHouseClearance(),
      stage4: {
        batch30: {
          versionTag: '3.5.0', glbLoaded: b30.loaded.length, glbKeys: b30.loaded, glbFailed: b30.failed,
          instances: b30.instances, byType: b30.types, tris: b30.tris,
          triPerType: Object.fromEntries(Object.keys(b30Defs).map((k) => [k, b30Defs[k].tris])),
          heights: Object.fromEntries(Object.keys(b30.norm).map((k) => [k, b30.norm[k].baseSize])),
          bottomGapM: +b30.bottomGapMaxM.toFixed(3), legacyAngularTrees: b30.legacyAngular,
          decor: { count: ['planter', 'bench', 'hedge', 'trellis', 'statue', 'fence'].reduce((a, k) => a + (b30.types[k] || 0), 0), minGapM: +b30.decorMinGapM.toFixed(2), worst: b30.decorWorst },
          tree: { count: ['oak', 'pine', 'cypress', 'shrub'].reduce((a, k) => a + (b30.types[k] || 0), 0), minGapM: +b30.treeMinGapM.toFixed(2), worst: b30.treeWorst },
          treeSpots: out.trees, decorSpots: out.b30Decor ? Object.fromEntries(Object.keys(out.b30Decor).map((k) => [k, out.b30Decor[k].length])) : {},
          // 3.6.0 (DOT 04:30 P1) — solid proxy 등록 결과 · 트렁크/수관 분리 · 아치 통로 유지 · degraded 상태
          state: b30.status, degraded: b30.degraded,
          colliders: Object.assign({}, b30.colliders, { total: b30.colliders.circles + b30.colliders.boxes }),
          solid: { checked: b30.solidChecked, blocked: b30.solidBlocked, miss: b30.solidMiss },
          trunkR: Object.fromEntries(['oak', 'pine', 'cypress', 'shrub'].map((k) => [k, b30Defs[k].trunk])),
          canopyR: Object.fromEntries(['oak', 'pine', 'cypress', 'shrub'].map((k) => [k, b30Defs[k].canopy])),
          canopy: { minGapM: +b30.canopyMinGapM.toFixed(2), worst: b30.canopyWorst, overlapCount: b30.canopyOverlap },
          trellisPassage: (() => {
            const sp = (b30.spots.trellis || [])[0];
            if (!sp) return null;
            // 개구부 중심(로컬 x -0.2105m) → rot 180° → 월드 x = sp[0] - (로컬 x) = -5.2 + 0.2105
            const sc = sp[2] || 1, ry = (sp[3] === null || sp[3] === undefined) ? 0 : sp[3] * DEG;
            const lxOpen = -0.2105 * sc;
            const wx = sp[0] + lxOpen * Math.cos(ry), wz = sp[1] - lxOpen * Math.sin(ry);
            return { centerX: +wx.toFixed(3), centerZ: +wz.toFixed(3), centerBlocked: blocked(wx, wz), legs: b30.colliders.trellisLegs, openWidthM: 0.42 * sc };
          })(),
          spots: b30.spots
        }
      },
      /* 3.6.0: 자산 상태 · 수역 경계 · Batch 31 배치 요약 */
      degraded: status.degraded,
      status: { state: status.state, degraded: status.degraded, reasons: status.reasons.slice(), assets: status.assets },
      stage36: {
        waterBoundary: (() => {
          const samples = [[114, 0], [114, 10], [114, -10], [108, 0], [104, 5], [114, -40], [60, 78], [70, 100]];
          const blockedSamples = samples.map(([x, z]) => ({ x, z, blocked: blocked(x, z), ground: +groundHeight(x, z).toFixed(2) }));
          const bridges = [[0, 78.5], [0, 80.0], [0, 76.0], [78.5, 0], [80.0, 0]].map(([x, z]) => ({ x, z, blocked: blocked(x, z), ground: +groundHeight(x, z).toFixed(2) }));
          return {
            rule: 'waterDepth>0.02 && terrainHeight < WATER_Y-0.2 → blocked (도개교 2곳 제외)',
            riverCenter114_0: { blocked: blocked(114, 0), ground: +groundHeight(114, 0).toFixed(2) },
            samples: blockedSamples, allSamplesBlocked: blockedSamples.every((q) => q.blocked),
            bridges, allBridgesWalkable: bridges.every((q) => !q.blocked)
          };
        })(),
        fountainFallback: {
          mode: loaded.fountain ? 'glb' : 'procedural-fallback',
          plinthTopY: +(G + FOUNTAIN_PLINTH.t2y1).toFixed(3),
          fallbackLiftM: +(loaded.fountain ? 0 : FOUNTAIN_PLINTH.t2y1).toFixed(2),
          lowerDiscY: fount.discs.length ? +fount.discs[0].y.toFixed(3) : null,
          lowerDiscAbovePlinth: fount.discs.length ? fount.discs[0].y > G + FOUNTAIN_PLINTH.t2y1 : false,
          jetY: fount.jet ? +fount.jet.y.toFixed(3) : null
        }
      },
      stage5: {
        batch31: {
          versionTag: '3.6.0', glbLoaded: b31.loaded.length, glbKeys: b31.loaded.slice(), glbFailed: b31.failed.slice(),
          instances: b31.instances, byType: b31.types, tris: b31.tris,
          triPerType: Object.fromEntries(Object.keys(b31Defs).map((k) => [k, b31Defs[k].tris])),
          heights: Object.fromEntries(Object.keys(b31.norm).map((k) => [k, b31.norm[k].baseSize])),
          bottomGapM: +b31.bottomGapMaxM.toFixed(3),
          wallMounts: b31.wallMounts,
          minGapM: +b31.minGapM.toFixed(2), worstGap: b31.worst,
          colliders: { circles: b31.colliders.circles, obbs: b31.colliders.obbs, total: b31.colliders.circles + b31.colliders.obbs },
          state: b31.status, degraded: b31.degraded,
          props: b31.props.map((pr) => Object.assign({}, pr))
        }
      },
      /* 3.7.0: Batch 36 정상 7종 실배치 요약(주의 3종 제외) */
      stage6: {
        batch36: {
          versionTag: '3.7.0', glbLoaded: b36.loaded.length, glbKeys: b36.loaded.slice(), glbFailed: b36.failed.slice(),
          excludedNotorious: ['saddle-rack-stand', 'barrel-hoop-stack', 'candle-dipping-rack'],
          instances: b36.instances, byType: b36.types, tris: b36.tris,
          triPerType: Object.fromEntries(Object.keys(b36Defs).map((k) => [k, b36Defs[k].tris])),
          texCap: 160,
          heights: Object.fromEntries(Object.keys(b36.norm).map((k) => [k, b36.norm[k].baseSize])),
          bottomGapM: +b36.bottomGapMaxM.toFixed(3),
          minGapM: +b36.minGapM.toFixed(2), worstGap: b36.worst,
          poiMinGapM: +b36.poiMinGapM.toFixed(2), poiWorst: b36.poiWorst,
          colliders: { circles: b36.colliders.circles, total: b36.colliders.circles },
          solid: { checked: b36.solid.checked, blocked: b36.solid.blocked, miss: b36.solid.miss },
          state: b36.status, degraded: b36.degraded,
          props: b36.props.map((pr) => Object.assign({}, pr))
        }
      },
      stage451: (() => {
        const bs = B.bannerStat || {};
        const u = bannerTex.userData || {};
        const bmat = mats.banner;
        return {
          bannerHeraldry: {
            version: '3.5.1',
            texture: {
              name: bannerTex.name, w: bannerTex.image ? bannerTex.image.width : 0, h: bannerTex.image ? bannerTex.image.height : 0, alphaCutout: !!bmat.alphaTest, alphaTest: bmat.alphaTest, anisotropy: bannerTex.anisotropy,
              tail: u.tail, fringe: u.fringe, border: u.border, crown: u.crown, crownGems: u.crownGems, finial: u.finial, shield: u.shield, charges: u.charges || [],
              wreath: u.wreath, mantling: u.mantling, ribbon: u.ribbon, folds: u.folds, vramMB: +(512 * 768 * 4 * 1.334 / 1048576).toFixed(2)
            },
            instances: bs.count || 0, segments: [BANNER_GEO.segX, BANNER_GEO.segY], trisPerBanner: BANNER_GEO.segX * BANNER_GEO.segY * 2,
            panelTris: bs.panelTris || 0, crossbars: bs.crossbars || 0, crossbarTris: bs.crossbarTris || 0,
            finials: bs.finials || 0, finialTris: bs.finialTris || 0, poles: bs.poles || 0, poleTris: bs.poleTris || 0,
            poleMaterial: 'oakDark', crossbarMaterial: 'gold', finialMaterial: 'gold',
            wave: { shader: bmat.customProgramCacheKey ? bmat.customProgramCacheKey() : '', uniform: 'uBannerTime', value: +bannerWave.value.toFixed(3), anchor: 'top-crossbar', amplitudeM: 0.115, applied: typeof bmat.onBeforeCompile === 'function' },
            legacyStickCrest: 0
          }
        };
      })(),
      stage34: (() => {
        const stairs = out.wallStairs.map((st) => Object.assign({}, st, (() => { const c = stairClearance(st), b = stairWalkwayBay(st); return { minClearanceM: c.minClearance, worst: c.worst, samples: c.samples, walkway: b }; })()));
        return {
          wallStairs: { count: stairs.length, stairs, minClearanceM: Math.min(...stairs.map((s) => s.minClearanceM)), overlapCount: stairs.filter((s) => s.minClearanceM < 0).length },
          wallWalk: {
            outer: { rIn: WALL_WALK.outer.rIn, rOut: WALL_WALK.outer.rOut, crenelIn: +WALL_WALK.outer.crenelIn.toFixed(3), topY: WALL_WALK.outer.topY, walkWidthM: +(WALL_WALK.outer.crenelIn - WALL_WALK.outer.rIn).toFixed(3) },
            inner: { rIn: WALL_WALK.inner.rIn, rOut: WALL_WALK.inner.rOut, crenelIn: +WALL_WALK.inner.crenelIn.toFixed(3), topY: WALL_WALK.inner.topY, walkWidthM: +(WALL_WALK.inner.crenelIn - WALL_WALK.inner.rIn).toFixed(3) }
          },
          keepPortal: { poi: 'keepDoor', target: 'act2_throne_room.html', armedOnFirstInteract: true }
        };
      })(),
      keepDoor: out.keepDoor ? Object.assign({}, out.keepDoor, { poi: (() => { const p = pois.find((q) => q.id === 'keepDoor'); return p ? { id: p.id, name: p.name, x: p.x, z: p.z, r: p.r, portal: p.portal || null, portalLabel: p.portalLabel || null } : null; })() }) : null,
      cathedralDoor: out.cathedralDoor ? Object.assign({}, out.cathedralDoor, { poi: (() => { const p = pois.find((q) => q.id === 'cathedralDoor'); return p ? { id: p.id, name: p.name, x: p.x, z: p.z, r: p.r, portal: p.portal || null, portalLabel: p.portalLabel || null } : null; })() }) : null,
      pois: pois.length, colliders: circles.length + boxColliders.length + obbs.length,
      windmills: out.windmills.length, wheatFields: out.wheatFields.length, trees: out.trees,
      detail: {
        detailStage: 2, wheatTufts: out.wheatTufts.length, windowQuads: (cityGroup.userData.keyCounts.winLit || 0) + (cityGroup.userData.keyCounts.winDim || 0),
        infillHouses: out.infillHouses || 0, zwingerTents: out.tents || 0, zwingerBraziers: out.braziers || 0, lanterns: out.lanterns || 0, dockProps: out.dockProps || 0,
        glowPoints: glowSpots.length, lightPools: poolSpots.length, fountainSpray: fountFX.points ? fountFX.points.geometry.attributes.position.count : 0,
        fountainWaterMats: fountFX.mats.length, cityParts: cityGroup.userData.parts, cityTris: cityGroup.userData.tris
      },
      terrain: { tris: terrain.tris, segments: [TERRAIN_SEG, TERRAIN_SEG] },
      water: { shader: 'ArdenOuterWaterGLSL', riverSegments: RIVER.length, moat: [MOAT_IN, MOAT_OUT] },
      /* 3.7.1: 물·흙길·부두 경계선 스무스화 — 적용 기법 · 상수 · 제거된 칼선 리본 수 */
      stage37: {
        boundarySmooth: {
          version: '3.7.1',
          groundSplat: {
            shader: 'arden-ground-splat-v1', programKey: (mats.grassPatch.customProgramCacheKey ? mats.grassPatch.customProgramCacheKey() : ''),
            materials: ['ArdenOuterTerrain', 'arden_grass_patch'], webgl: 'onBeforeCompile GLSL fragment splat',
            roads: DIRT_ROADS.length, ruts: DIRT_RUTS.length, aprons: DIRT_APRONS.length, segments: DIRT_ROADS.length + DIRT_RUTS.length + DIRT_APRONS.length,
            ribbonsRemoved: DIRT_ROADS.length + DIRT_RUTS.length, dirtRibbonsLeft: cityGroup.userData.keyCounts.dirt || 0,
            filletM: 1.15, edgeNoiseM: [0.95, 0.42, 0.26], dirtFeatherM: 0.70, beltM: 1.3,
            rutStripePeriodM: +(Math.PI * 2 / 3.3).toFixed(2), apronCapsules: DIRT_APRONS.length,
            texture: { dirt: 'arden_dirt_map 256×256 (재사용)', heightField: terrain.heightField, extraMB: +(terrain.heightField.bytes * 1.334 / 1048576).toFixed(3) }
          },
          water: {
            depthSource: 'ArdenTerrainHeightField 125×125 R32F (지형 메시와 같은 삼각 보간)', heightField: terrain.heightField,
            softFadeDepthM: [0.16, 0.46], fadeBaseM: 0.16, fadeNoiseAmpM: 0.30, fadeThresholdWarpM: 0.14, shallowColorRampM: [0.02, 0.50], deepColorRampM: [0.70, 2.05],
            shoreFoamDepthM: [0.02, 0.44], contactFoamM: [0.0, 0.42], contactAO_M: [0.0, 1.25],
            shallow: '#4fb0a6', mid: '#2b8694', deep: '#19546c', foam: '#d2e6e2', transparent: water.mat.transparent, depthWrite: water.mat.depthWrite,
            dockRects: [{ c: [106.2, 0.0], h: [6.5, 3.7] }, { c: [105.4, 7.5], h: [4.2, 3.3] }]
          },
          wetBank: { shader: 'arden-ground-splat-v1', bandM: [0.0, 0.68], albedoMul: 0.56, mudMix: 0.52, roughnessWet: 0.36, bedMix: 0.88, waterY: WATER_Y },
          wetWood: { shader: 'arden-wet-wood-v1', material: mats.wood.name, bandM: [-0.10, 0.62], albedoMul: 0.40, algaeTint: [0.70, 0.86, 0.60] },
          collidersUntouched: true
        }
      },
      perf: {
        glbTexSource: glbTexStat.source, glbTexDownscaled: glbTexStat.downscaled,
        glbTexSrcMB: +glbTexStat.srcMB.toFixed(1), glbTexCapMB: +glbTexStat.capMB.toFixed(1),
        textureVram: textureVramMB()
      }
    };
  }
  /* 3.6.0 dispose — Set 기반 1회 해제(DOT 04:30 P1: B30 geo 10종이 group traverse + b30Loaded 루프에서 2회 dispose 되던 문제).
     · 지오메트리·재질·텍스처를 각각 Set 으로 모아 정확히 1회씩만 dispose — 공유 재질·텍스처·Points·InstancedMesh 중복 0
     · 두 번째 호출은 즉시 반환(이중 해제 0) */
  let disposed = false;
  function dispose() {
    if (disposed) return { alreadyDisposed: true };
    disposed = true;
    const geos = new Set(), matsSet = new Set(), texSet = new Set();
    const addMat = (m) => {
      if (!m || !m.isMaterial || matsSet.has(m)) return;
      matsSet.add(m);
      for (const slot of GLB_TEX_SLOTS) { const t = m[slot]; if (t && t.isTexture) texSet.add(t); }
    };
    group.traverse((o) => {
      if (o.geometry) geos.add(o.geometry);
      if (o.material) { const ms = Array.isArray(o.material) ? o.material : [o.material]; for (const m of ms) addMat(m); }
    });
    for (const k of Object.keys(b30Loaded)) { const ld = b30Loaded[k]; if (ld) { geos.add(ld.geo); addMat(ld.mat); } }
    for (const k of Object.keys(b31Loaded)) { const ld = b31Loaded[k]; if (ld) { geos.add(ld.geo); addMat(ld.mat); } }
    for (const k of Object.keys(b36Loaded)) { const ld = b36Loaded[k]; if (ld) { geos.add(ld.geo); addMat(ld.mat); } }
    if (wheatTufts) { geos.add(wheatTufts.geometry); addMat(wheatTufts.material); }
    if (moundTufts) { geos.add(moundTufts.geometry); addMat(moundTufts.material); }
    addMat(water.mat); addMat(pools.mat); addMat(glows.mat);
    for (const m of fountFX.mats) addMat(m); if (fountFX.pmat) addMat(fountFX.pmat);
    for (const k of Object.keys(tex)) for (const slot of ['map', 'bumpMap', 'roughnessMap']) { const t = tex[k] && tex[k][slot]; if (t && t.isTexture) texSet.add(t); }
    for (const t of [bannerTex, waterNoise, terrain.htex, windowAtlas, roseTex, stripeRed, stripeBlue, pools.tex, fountFX.dropTex]) if (t && t.isTexture) texSet.add(t);
    for (const g of geos) g.dispose();
    for (const m of matsSet) m.dispose();
    for (const t of texSet) t.dispose();
    return { geometries: geos.size, materials: matsSet.size, textures: texSet.size };
  }

  const world = {
    moduleId: MODULE_ID, version: MODULE_VERSION,
    group, terrain: terrain.mesh, water: water.mesh, waterMat: water.mat, waterUniforms: water.mat.uniforms, bannerUniforms: bannerWave,
    mats, textures: tex, houses: out.houses, pois, ready, update, getStats, dispose, blocked, zoneAt, groundHeight,
    wallWalk: WALL_WALK, wallStairs: WALL_STAIRS,
    windmills: out.windmills, windmillSpinners, smoke, glows, pools, fountain: fountFX, wheatTufts, state,
    colliders: { circles, obbs, boxes: boxColliders }, circles, obbs, boxColliders,
    anchors: { spawn: { x: 0, z: 97.5, yaw: Math.PI }, barbican: [0, 89.5], moat: [MOAT_IN, MOAT_OUT], plaza: PLAZA.center, citadel: [CIT_X, CIT_Z] },
    status, b30, b31, b36, b30Spots: b30.spots, b31Props: b31.props, b36Props: b36.props, waterDepth, terrainHeight
  };
  world.layout = { G, WATER_Y, R_OUT, R_IN, MOAT_IN, MOAT_OUT, CIT: [CIT_X, CIT_Z], CIT_TOP, PLAZA, WORLD_R, river: RIVER, FOUNTAIN_PLINTH };
  update(0);
  return world;
}

export default Object.freeze({ MODULE_ID, MODULE_VERSION, ARDEN_URBANISM_DATA, createArdenOuterCity });

