/* 《아르카 성단》 ARKA CLUSTER — 정본 세계 데이터
 * 정본 출처: arka-cluster/README.md · laws/ · systems/ · characters/ · machines/ · chronicles/ · stories/
 * 2027-01-01 창건 · 성좌주 박지훈 님
 *
 * [격리 원칙] 이 파일은 《다크 솔트》(medieval-guild/) · ai-quant/ · hq/ 와 아무것도 공유하지 않는다.
 * [어댑터 슬롯] 아래 personalitySlot 은 MUSE 의 캐릭터 이식형 경량 AI
 *   (PR #926 dark_salt_light_ai_v1 · PR #932 dark_salt_living_village_v1) 를
 *   나중에 그대로 꽂기 위한 독립 데이터 슬롯이다. 지금은 값만 준비되어 있고 장착(mounted)은 꺼져 있다.
 */
(function (global) {
  'use strict';

  /* ── MUSE 경량 AI 어댑터 계약 (문서 참조용 메타 · 코드 import 없음) ── */
  var MUSE_SLOT_META = Object.freeze({
    provider: 'MUSE',
    module: '캐릭터 이식형 경량 AI 어댑터',
    label: '성격 AI 슬롯: 연동 준비됨 (MUSE 모듈)',
    referenceModules: Object.freeze([
      'PR #926 dark_salt_light_ai_v1',
      'PR #932 dark_salt_living_village_v1'
    ]),
    hostContract: Object.freeze([
      'init(ctx)',
      'attach(id, profile)',
      'update(dt, state) → intents',
      'swapProfile(profile)',
      'detach()',
      'dispose()'
    ]),
    /* PR #926 의 성격 6축 (0..3) — 슬롯이 그대로 profile 로 변환될 수 있게 자리를 비워 둔다 */
    personalityAxes: Object.freeze(['courage', 'greed', 'loyalty', 'cruelty', 'caution', 'honor'])
  });

  function museSlot(id, temperament, loyalty, curiosity, resonanceBias) {
    return Object.freeze({
      id: id,
      temperament: temperament,
      loyalty: loyalty,
      curiosity: curiosity,
      resonanceBias: resonanceBias,
      status: 'slot_ready',
      mounted: false,
      meta: MUSE_SLOT_META
    });
  }

  /* ── 4대 항성계 — 세계의 무대 ── */
  var SYSTEMS = [
    {
      id: 'aurelion', glyph: '①', nameKo: '아우렐리온', nameEn: 'Aurelion',
      realm: '황혼 왕국 아르카디아', realmEn: 'Arcadia · Twilight Kingdom',
      founded: '신력 182년 건국',
      light: '샴페인 골드 · 앰버 · 황혼',
      palette: { primary: '#e8c47a', secondary: '#f4e6c2', accent: '#ffb25c', deep: '#231a10', glow: '#ffd48a' },
      tone: '혈통 · 전승 · 신성 유물',
      lore: '흑요석 운해 위에 세워진 황혼의 왕국. 40년 침묵한 〈황금의 그림자〉와 마지막 정략 서약식이 이곳에서 열린다.',
      bodies: ['황금 운해 수도(아르카디아)', '궤도 링 성소', '고리 위성군'],
      faction: { name: '아르카디아 왕실', side: '혈통과 전승(신성 유물)', stance: '새벽 공화국과 냉전 · 이념 대립' },
      residents: ['kairos', 'serena'],
      machines: ['golden-shadow', 'imperial-guard'],
      keyArt: 'art/worlds/arcadia-capital.webp',
      keyArtCaption: '황금 운해 수도 아르카디아 — 흑요석 성채와 운해',
      gallery: [
        { src: 'art/worlds/arcadia-capital.webp', cap: '아르카디아 · 황금 운해 수도' },
        { src: 'art/canon/machines/unit-1/front.webp', cap: '1호기 〈황금의 그림자〉 정본 3뷰 · 01 정면 (#1039 PASS)' },
        { src: 'art/canon/machines/unit-1/sheet.webp', cap: '1호기 〈황금의 그림자〉 정본 파츠 분리 시트 — 정면·측면·후면·대검·광배·베일 (#1039 PASS)' },
        { src: 'art/canon/characters/kairos/front.webp', cap: '카이로스 정본 3뷰 · 01 정면 (#1039 PASS)' },
        { src: 'art/canon/machines/unit-3/front.webp', cap: '3호기 〈진홍 수호기〉 정본 3뷰 · 01 정면 (#1039 PASS)' }
      ],
      scene: {
        pos: [-17.9, 5.5, 5.6],
        star: '#ffd489', corona: '#ffbf6a', atmo: '#ffc57e', dust: '#c9964a',
        planets: [
          { name: '아르카디아', r: 3.1, size: 0.62, incl: 0.16, phase: 0.4, speed: 0.11, colA: '#6b4a24', colB: '#e8c47a', ring: { inner: 1.55, outer: 2.75, col: '#e7c780' } },
          { name: '궤도 링 성소', r: 4.5, size: 0.30, incl: -0.42, phase: 2.3, speed: -0.085, colA: '#8a6a3a', colB: '#f6dfae' },
          { name: '고리 위성군', r: 5.8, size: 0.22, incl: 0.62, phase: 4.1, speed: 0.06, colA: '#5a4426', colB: '#d9b777' }
        ],
        view: { theta: 1.36, pitch: 0.22, dist: 21.0 }
      }
    },
    {
      id: 'selene', glyph: '②', nameKo: '셀레네', nameEn: 'Selene',
      realm: '새벽 공화국', realmEn: 'Dawn Republic',
      founded: '신력 295년 독립',
      light: '펄 화이트 · 브러시드 실버 · 아이스 시안',
      palette: { primary: '#b8e4f5', secondary: '#f2f8fc', accent: '#8fd2ee', deep: '#0e1a24', glow: '#cdefff' },
      tone: '실용 · 기술 · 공유 병기',
      lore: '설산 궤도 엘리베이터와 고고도 관측 링이 떠 있는 새벽의 공화국. 루시안과 루미아의 〈백은의 새벽〉이 〈황금의 그림자〉와 거울상 대칭을 이룬다.',
      bodies: ['설산 궤도 항구 수도', '수직 궤도 엘리베이터', '고고도 관측 링'],
      faction: { name: '새벽 공화국', side: '실용과 기술(공유 병기)', stance: '아르카디아 왕실과 냉전 · 이념 대립' },
      residents: ['lucian', 'lumia'],
      machines: ['silver-dawn'],
      keyArt: 'art/worlds/dawn-republic.webp',
      keyArtCaption: '새벽 공화국 — 설산 궤도 항구와 궤도 엘리베이터',
      gallery: [
        { src: 'art/worlds/dawn-republic.webp', cap: '새벽 공화국 · 설산 궤도 항구' },
        { src: 'art/canon/characters/lucian/front.webp', cap: '루시안 정본 3뷰 · 01 정면 (#1039 PASS)' },
        { src: 'art/canon/machines/unit-2/front.webp', cap: '2호기 〈백은의 새벽〉 정본 3뷰 · 01 정면 (#1039 PASS)' },
        { src: 'art/canon/machines/unit-2/sheet.webp', cap: '2호기 〈백은의 새벽〉 정본 파츠 분리 시트 — 정면·측면·후면·장창·광배 (#1039 PASS)' }
      ],
      scene: {
        pos: [11.8, 6.8, -12.3],
        star: '#d6f1ff', corona: '#a8dcf5', atmo: '#bfe8fb', dust: '#6ea9c4',
        planets: [
          { name: '새벽 수도', r: 3.2, size: 0.56, incl: -0.2, phase: 1.1, speed: 0.10, colA: '#5f7d92', colB: '#eef8ff', spire: true },
          { name: '관측 링', r: 4.7, size: 0.30, incl: 0.5, phase: 3.4, speed: -0.07, colA: '#7d94a4', colB: '#dff3ff', ring: { inner: 1.5, outer: 2.3, col: '#cfe8f5' } },
          { name: '궤도 항구', r: 6.1, size: 0.24, incl: -0.72, phase: 5.2, speed: 0.055, colA: '#6b8496', colB: '#ffffff' }
        ],
        view: { theta: -0.10, pitch: 0.22, dist: 21.0 }
      }
    },
    {
      id: 'carcados', glyph: '③', nameKo: '카르카도스', nameEn: 'Carcados',
      realm: '변경 자유 봉건령', realmEn: 'Frontier Marches',
      founded: '변경 관측소 · 기체 공방',
      light: '슬레이트 티얼 · 강철 블루 · 성운 안개',
      palette: { primary: '#5ea8b4', secondary: '#a9ccd4', accent: '#7cc4cf', deep: '#0c181c', glow: '#8fd4de' },
      tone: '관절 · 구조 · 궤도 법칙',
      lore: '성단 항로와 궤도 물리, 거대 기체의 관절을 설계하는 변경의 공방. "하늘을 떠받치는 건 신화가 아니라 맞물린 관절과 궤도 법칙이다."',
      bodies: ['변경 관측소 기체 공방', '항로 관측 돔', '분쇄 고리 지대'],
      faction: { name: '변경 자유 봉건령', side: '자유 공방 연합', stance: '중립 · 항로와 기체 설계의 실증주의' },
      residents: ['forge_master', 'route_keeper'],
      machines: ['carcados-artisan'],
      keyArt: 'art/atlas/cluster-keyvisual.webp',
      keyArtCaption: '성단 원화 — 기체와 왕도가 겹쳐진 아르카 성단의 인상',
      gallery: [
        { src: 'art/canon/machines/unit-4/front.webp', cap: '4호기 〈카르카도스 공방기〉 정본 3뷰 · 01 정면 (#1039 PASS)' },
        { src: 'art/atlas/star-map.webp', cap: '성단 성도 — 두 개의 대형 항성계와 궤도' }
      ],
      scene: {
        pos: [-6.1, -4.5, 8.7],
        star: '#9fd6de', corona: '#69aab6', atmo: '#7fc2cc', dust: '#3f7f8c',
        planets: [
          { name: '공방 행성', r: 3.0, size: 0.60, incl: 0.34, phase: 0.8, speed: -0.095, colA: '#27434a', colB: '#8fc0c8', belt: true },
          { name: '관측소', r: 4.6, size: 0.28, incl: -0.55, phase: 2.9, speed: 0.075, colA: '#33525a', colB: '#a8cfd6' },
          { name: '변경 위성', r: 5.7, size: 0.20, incl: 0.8, phase: 4.6, speed: -0.06, colA: '#2b474e', colB: '#7fb3bd' }
        ],
        view: { theta: 3.665, pitch: 0.30, dist: 21.0 }
      }
    },
    {
      id: 'idra', glyph: '④', nameKo: '이드라', nameEn: 'Idra',
      realm: '심연 기록소', realmEn: 'Abyssal Archive',
      founded: '아르카 게이트 관할 · 진위 검증 영역',
      light: '옵시디언 · 자수정 · 심우주 암청',
      palette: { primary: '#9b7cc4', secondary: '#c9b7e2', accent: '#7d63ad', deep: '#100d1a', glow: '#b79adf' },
      tone: '기록 · 반례 · 진위 검증',
      lore: '아르카 게이트를 지키는 심연의 기록소. 거짓된 기록과 모순을 걸러 내고 실제 역사와 전해지는 이야기의 경계를 수호한다.',
      bodies: ['아르카 게이트 기록소', '심연 서고', '안개 장막 성운'],
      faction: { name: '심연 기록소', side: '진위 심판관', stance: '중립 · 실제 역사와 이야기를 분리' },
      residents: ['gate_archivist'],
      machines: ['idra-archivist'],
      keyArt: 'art/atlas/star-map.webp',
      keyArtCaption: '성단 성도 — 궤도와 봉쇄 항로의 기록',
      gallery: [
        { src: 'art/canon/machines/unit-5/front.webp', cap: '5호기 〈이드라 기록자〉 정본 3뷰 · 01 정면 (#1039 PASS)' },
        { src: 'art/atlas/star-map.webp', cap: '성단 성도 — 두 개의 대형 항성계' }
      ],
      scene: {
        pos: [10.4, -6.3, -6.1],
        star: '#c9b2ee', corona: '#977ac7', atmo: '#b497dc', dust: '#5f4b86',
        planets: [
          { name: '기록소 행성', r: 3.0, size: 0.56, incl: 0.28, phase: 1.7, speed: 0.085, colA: '#2c2440', colB: '#b79adf', veil: true },
          { name: '심연 서고', r: 4.4, size: 0.27, incl: -0.5, phase: 3.9, speed: -0.065, colA: '#352b4d', colB: '#cbb8ea' },
          { name: '봉쇄 위성', r: 5.6, size: 0.20, incl: 0.66, phase: 5.6, speed: 0.05, colA: '#231c36', colB: '#9f86c9' }
        ],
        view: { theta: 3.77, pitch: 0.30, dist: 21.0 }
      }
    }
  ];

  /* ── 세계 안의 오리지널 인물 (세계 밖 제작자 초코·뮤즈·아스트라·닷은 여기 들어오지 않는다) ── */
  var CHARACTERS = [
    {
      id: 'kairos', systemId: 'aurelion', nameKo: '카이로스', nameEn: 'Kairos', title: '별의 기사',
      canonStatus: 'canon', provisional: false, effectiveEra: '신력 452년 (현재 본편)',
      sourceRef: 'characters/kairos.md · 정본',
      affiliation: '황혼 왕국 아르카디아 · 변방 몰락 기사 가문 생존자',
      age: '29세',
      traits: ['과묵', '절제', '검 끝의 책임으로 증명'],
      detail: '말보다 검 끝의 책임으로 증명한다. 40년 전 〈황금의 그림자〉를 몰다 산화한 선대의 마지막 기록을 몰래 지니고 있다.',
      temperament: '과묵하고 절제된 성정. 감정을 말로 꺼내지 않지만, 한 번 세운 약속은 목숨보다 무겁게 여긴다. 이름 없는 변방 경비선에 서 있던 시간이 그의 예의를 만들었다.',
      creed: '“전 왕자의 검이 아닙니다. 아가씨를 지킬 자격도, 이 거인을 깨울 혈통도 없습니다.” — 혈통이 아니라 책임으로 검을 든다.',
      past: '몰락한 변방 기사 가문의 생존자. 정략 서약식장의 문간에서 경비를 서던 이름 없는 기사였고, 40년 전 〈황금의 그림자〉를 몰다 산화한 선대의 마지막 기록을 몰래 지니고 있었다.',
      machineBond: '〈황금의 그림자〉의 선대 기록을 품고 있던 자. 정략 서약식에서 세레나가 그의 손을 선택한 순간, 40년 침묵하던 19m 거인의 심장부에서 첫 앰버 맥박이 터지며 공명 탑승자가 되었다.',
      machineId: 'golden-shadow', partnerId: 'serena',
      relations: [
        { withId: 'serena', label: '자발적 서약 · 운명 파트너', note: '정략 서약식에서 세레나가 먼저 그의 손을 잡았다.' },
        { withId: 'golden-shadow', label: '공명 탑승 · 유물 계승', note: '선대의 마지막 기록을 지닌 계승자.' },
        { withId: 'aurelion', label: '아르카디아 왕실 · 잠재적 반역', note: '변방 몰락 가문 출신 · 정략 파탄으로 추격 대상 전환.' }
      ],
      slotNote: 'loyalty 0.94 — 한 번 서약한 대상에게 무너지지 않는 충실도. curiosity 0.68 — 기체의 잔향과 진실을 조심스레 파고드는 수준. resonanceBias amber_duty — 책임과 의무의 앰버 공명으로 기체 출력을 깨우는 편향.',
      art: 'art/characters/kairos-serena-v2.webp',
      canonArt: {
        "ref": "#1039 정본 3뷰 PASS",
        "parts": [
          {
            "key": "front",
            "no": "01",
            "label": "정면",
            "src": "art/canon/characters/kairos/front.webp",
            "caption": "카이로스 정본 3뷰 · 01 정면 (#1039 PASS)"
          },
          {
            "key": "side",
            "no": "02",
            "label": "측면",
            "src": "art/canon/characters/kairos/side.webp",
            "caption": "카이로스 정본 3뷰 · 02 측면 (#1039 PASS)"
          },
          {
            "key": "back",
            "no": "03",
            "label": "후면",
            "src": "art/canon/characters/kairos/back.webp",
            "caption": "카이로스 정본 3뷰 · 03 후면 (#1039 PASS)"
          }
        ],
        "sheet": {
          "no": "S",
          "label": "3뷰 시트",
          "src": "art/canon/characters/kairos/sheet.webp",
          "caption": "카이로스 정본 3뷰 시트 — 정면·측면·후면 (#1039 PASS)"
        }
      },
      slot: museSlot('kairos', 'quiet_guardian', 0.94, 0.68, 'amber_duty')
    },
    {
      id: 'serena', systemId: 'aurelion', nameKo: '세레나', nameEn: 'Serena', title: '별의 신부',
      canonStatus: 'canon', provisional: false, effectiveEra: '신력 452년 (현재 본편)',
      sourceRef: 'characters/serena.md · 정본',
      affiliation: '아르카디아 성소 최후의 계승자',
      age: '20대 초반',
      traits: ['도자기 같은 고요함', '잔향을 깊이 듣는다', '자발적 선택'],
      detail: '다른 별의 신부보다 기체 안의 잔향(옛 주인의 슬픔·기억)을 훨씬 깊이 듣는다. 정략 서약식에서 왕자들 대신 변방 경비 기사 카이로스의 손을 직접 선택했다.',
      temperament: '도자기처럼 고요하고, 소리 없는 것을 오래 듣는다. 왕자들과 정예 기사들이 줄지어 선 자리에서도 흔들리지 않고, 자신이 들은 것만을 믿는다.',
      creed: '“혈통은 필요 없어요. 내일 아침이 오기 전에, 저랑 같이 저 구름 밖으로 도망쳐 줄 사람이 필요해요.”',
      past: '아르카디아 성소 최후의 계승자이자 마지막 정략 서약식의 별의 신부. 기체 안의 잔향(옛 주인의 슬픔·기억)을 누구보다 깊이 듣는다.',
      machineBond: '40년 동안 울고 있던 〈황금의 그림자〉의 잔향을 유일하게 들었고, 카이로스의 손을 선택해 첫 앰버 공명을 각성시켰다. 감정 온도에 따라 흉부 앰버 맥박과 실크 베일의 빛 결이 변한다.',
      machineId: 'golden-shadow', partnerId: 'kairos',
      relations: [
        { withId: 'kairos', label: '자발적 서약 · 운명 파트너', note: '정략 서약식에서 직접 선택한 기사.' },
        { withId: 'golden-shadow', label: '잔향 감지 · 공명', note: '기체 안의 옛 주인의 슬픔을 듣는다.' },
        { withId: 'aurelion', label: '아르카디아 성소 · 최후의 계승자', note: '정략 파탄으로 왕실과의 균열이 시작되었다.' }
      ],
      slotNote: 'loyalty 0.92 — 자기 선택을 끝까지 지키는 충실도. curiosity 0.86 — 기체의 잔향과 타인의 마음을 깊이 듣는 호기심. resonanceBias amber_echo — 잔향에 공명하는 앰버 편향.',
      art: 'art/characters/kairos-serena-v2.webp',
      canonArt: {
        "ref": "#1039 정본 3뷰 PASS",
        "parts": [
          {
            "key": "front",
            "no": "01",
            "label": "정면",
            "src": "art/canon/characters/serena/front.webp",
            "caption": "세레나 정본 3뷰 · 01 정면 (#1039 PASS)"
          },
          {
            "key": "side",
            "no": "02",
            "label": "측면",
            "src": "art/canon/characters/serena/side.webp",
            "caption": "세레나 정본 3뷰 · 02 측면 (#1039 PASS)"
          },
          {
            "key": "back",
            "no": "03",
            "label": "후면",
            "src": "art/canon/characters/serena/back.webp",
            "caption": "세레나 정본 3뷰 · 03 후면 (#1039 PASS)"
          }
        ],
        "sheet": {
          "no": "S",
          "label": "3뷰 시트",
          "src": "art/canon/characters/serena/sheet.webp",
          "caption": "세레나 정본 3뷰 시트 — 정면·측면·후면 (#1039 PASS)"
        }
      },
      slot: museSlot('serena', 'serene_listener', 0.92, 0.86, 'amber_echo')
    },
    {
      id: 'lucian', systemId: 'selene', nameKo: '루시안', nameEn: 'Lucian', title: '별의 기사',
      canonStatus: 'canon', provisional: false, effectiveEra: '신력 452년 (현재 본편)',
      sourceRef: 'characters/lucian.md · MUSE #8281677467 정본',
      affiliation: '새벽 공화국 · 백은기사단 수석', age: '미확정',
      traits: ['브러시드 실버', '실용 · 정밀 공학', '거울상 대칭'],
      detail: '〈황금의 그림자〉와 숙명의 대칭을 이루는 〈백은의 새벽〉의 별의 기사. 카이로스와 거울처럼 마주 선다.',
      temperament: '브러시드 실버처럼 차갑고 정갈한 실무형 기사. 감정보다 검증된 절차와 정밀한 공학을 믿으며, 늘 한 걸음 물러서서 전체를 잰다.',
      creed: '“정밀과 절차는 감정보다 오래 견딘다.” — 검증된 공명 규칙만을 신뢰한다.',
      past: '새벽 공화국 백은기사단 수석. 〈황금의 그림자〉와 숙명의 대칭을 이루는 〈백은의 새벽〉의 별의 기사. (상세 과거사 미확정)',
      machineBond: '〈백은의 새벽〉의 별의 기사. 루미아와 자발적 서약을 맺어 신뢰 공명을 이룬다. (MUSE #8281677467 정본)',
      machineId: 'silver-dawn', partnerId: 'lumia',
      relations: [
        { withId: 'lumia', label: '자발적 서약 · 운명 파트너', note: '〈백은의 새벽〉 공명 조합 (MUSE #8281677467 확정).' },
        { withId: 'silver-dawn', label: '공명 탑승', note: '아이스 시안 공명의 별의 기사.' },
        { withId: 'selene', label: '새벽 공화국 · 백은기사단', note: '실용·기술 진영의 수석 기사.' }
      ],
      slotNote: 'loyalty 0.88 — 절차와 동료를 향한 단단한 충실도. curiosity 0.74 — 검증 가능한 영역을 향한 실무적 호기심. resonanceBias cyan_edge — 날카로운 절제의 시안 공명.',
      art: 'art/characters/dawn-rival-duo-v2.webp',
      canonArt: {
        "ref": "#1039 정본 3뷰 PASS",
        "parts": [
          {
            "key": "front",
            "no": "01",
            "label": "정면",
            "src": "art/canon/characters/lucian/front.webp",
            "caption": "루시안 정본 3뷰 · 01 정면 (#1039 PASS)"
          },
          {
            "key": "side",
            "no": "02",
            "label": "측면",
            "src": "art/canon/characters/lucian/side.webp",
            "caption": "루시안 정본 3뷰 · 02 측면 (#1039 PASS)"
          },
          {
            "key": "back",
            "no": "03",
            "label": "후면",
            "src": "art/canon/characters/lucian/back.webp",
            "caption": "루시안 정본 3뷰 · 03 후면 (#1039 PASS)"
          }
        ],
        "sheet": {
          "no": "S",
          "label": "3뷰 시트",
          "src": "art/canon/characters/lucian/sheet.webp",
          "caption": "루시안 정본 3뷰 시트 — 정면·측면·후면 (#1039 PASS)"
        }
      },
      slot: museSlot('lucian', 'sharp_vanguard', 0.88, 0.74, 'cyan_edge')
    },
    {
      id: 'lumia', systemId: 'selene', nameKo: '루미아', nameEn: 'Lumia', title: '별의 신부',
      canonStatus: 'canon', provisional: false, effectiveEra: '신력 452년 (현재 본편)',
      sourceRef: 'characters/lumia.md · MUSE #8281677467 정본',
      affiliation: '새벽 공화국 · 설산 궤도 항구', age: '미확정',
      traits: ['펄 화이트', '품격 있는 실무', '아이스 시안'],
      detail: '새벽 공화국의 별의 신부. 루시안과 짝을 이루어 〈백은의 새벽〉에 공명하며, 세레나와 거울처럼 대칭을 이룬다.',
      temperament: '펄 화이트처럼 맑고 단정한 실무가. 감정의 파도에 휩쓸리지 않고, 필요한 말을 필요한 순간에 꺼낸다.',
      creed: '“빛은 먼저 온 사람의 것이 아니라, 끝까지 남아 지킨 사람의 것이다.”',
      past: '새벽 공화국 설산 궤도 항구의 별의 신부. 세레나와 거울처럼 대칭을 이루며, 아르카디아의 감정 공명과 다른 실용·기술의 공명을 상징한다. (상세 과거사 미확정)',
      machineBond: '루시안과 자발적 서약을 맺고 〈백은의 새벽〉에 아이스 시안으로 공명한다. (MUSE #8281677467 정본)',
      machineId: 'silver-dawn', partnerId: 'lucian',
      relations: [
        { withId: 'lucian', label: '자발적 서약 · 운명 파트너', note: '〈백은의 새벽〉 공명 조합.' },
        { withId: 'silver-dawn', label: '공명 탑승 · 잔향 해석', note: '아이스 시안 공명의 별의 신부.' },
        { withId: 'selene', label: '새벽 공화국 · 설산 궤도 항구', note: '고고도 관측 링과 궤도 엘리베이터의 도시.' }
      ],
      slotNote: 'loyalty 0.90 — 조용히 자리를 지키는 충실도. curiosity 0.80 — 관측과 기록을 향한 호기심. resonanceBias silver_dawn — 새벽의 실버 공명 편향.',
      art: 'art/characters/dawn-rival-duo-v2.webp',
      canonArt: {
        "ref": "#1039 정본 3뷰 PASS",
        "parts": [
          {
            "key": "front",
            "no": "01",
            "label": "정면",
            "src": "art/canon/characters/lumia/front.webp",
            "caption": "루미아 정본 3뷰 · 01 정면 (#1039 PASS)"
          },
          {
            "key": "side",
            "no": "02",
            "label": "측면",
            "src": "art/canon/characters/lumia/side.webp",
            "caption": "루미아 정본 3뷰 · 02 측면 (#1039 PASS)"
          },
          {
            "key": "back",
            "no": "03",
            "label": "후면",
            "src": "art/canon/characters/lumia/back.webp",
            "caption": "루미아 정본 3뷰 · 03 후면 (#1039 PASS)"
          }
        ],
        "sheet": {
          "no": "S",
          "label": "3뷰 시트",
          "src": "art/canon/characters/lumia/sheet.webp",
          "caption": "루미아 정본 3뷰 시트 — 정면·측면·후면 (#1039 PASS)"
        }
      },
      slot: museSlot('lumia', 'pragmatic_grace', 0.90, 0.80, 'silver_dawn')
    },
    {
      id: 'forge_master', systemId: 'carcados', nameKo: '변경 공방 장인', nameEn: 'Forge Master', title: '카르카도스 기체 공방장',
      canonStatus: 'draft', provisional: true, effectiveEra: '신력 452년 (미확정 초안)',
      sourceRef: 'characters/relationships.md · 가칭 초안 (이름 미확정)',
      affiliation: '변경 자유 봉건령 · 관측소 기체 공방', age: '미확정',
      traits: ['정밀함', '구조주의', '과묵한 장인'],
      detail: '"하늘을 떠받치는 건 신화가 아니라 맞물린 관절과 궤도 법칙이다." 어떤 복잡한 세계도 무너지지 않는 구조로 구현한다. (이름 미확정)',
      temperament: '과묵한 구조주의자. 감탄이나 비난보다 먼저 관절의 하중과 궤도의 법칙을 계산한다. 이름과 과거사는 **미확정 초안**이다.',
      creed: '“하늘을 떠받치는 건 신화가 아니라 맞물린 관절과 궤도 법칙이다.”',
      past: '변경 자유 봉건령의 관측소 기체 공방을 이끄는 장인. 변경 수호기의 설계를 맡았다. (이름·과거사 미확정 · 정본 확정 시 새 사건으로 갱신)',
      machineBond: '〈카르카도스 공방기〉의 설계자로 추정되는 공방장. 전담 조종사는 미확정.',
      machineId: 'carcados-artisan', partnerId: null,
      relations: [
        { withId: 'carcados-artisan', label: '기체 설계 · 공방장', note: '변경 수호기의 관절·궤도 설계 담당.' },
        { withId: 'route_keeper', label: '관측소 협업', note: '항로 관측 데이터를 설계에 반영한다.' },
        { withId: 'carcados', label: '변경 자유 봉건령 · 기체 공방', note: '중립 · 실증주의 진영.' }
      ],
      slotNote: 'loyalty 0.90 — 구조와 약속에 대한 충실도. curiosity 0.85 — 관절·궤도 법칙을 파고드는 호기심. resonanceBias teal_steel — 강철 같은 틸 공명 편향.',
      art: 'art/atlas/cluster-keyvisual.webp',
      slot: museSlot('forge_master', 'precise_architect', 0.90, 0.85, 'teal_steel')
    },
    {
      id: 'route_keeper', systemId: 'carcados', nameKo: '항로 관측지기', nameEn: 'Route Keeper', title: '카르카도스 관측소 항로지기',
      canonStatus: 'draft', provisional: true, effectiveEra: '신력 452년 (미확정 초안)',
      sourceRef: 'characters/relationships.md · 가칭 초안 (이름 미확정)',
      affiliation: '변경 자유 봉건령 · 항로 관측 돔', age: '미확정',
      traits: ['관측', '실증', '궤도 물리'],
      detail: '성단 항로와 봉쇄 항로를 관측하고 기록한다. 수치와 근거로만 보고한다. (이름 미확정)',
      temperament: '차분한 관측자. 소문이나 짐작을 보고하지 않고, 오직 수치와 근거만을 남긴다. 이름과 과거사는 **미확정 초안**이다.',
      creed: '“관측되지 않은 항로는 존재하지 않는다. 수치와 근거로만 보고한다.”',
      past: '카르카도스 항로 관측 돔에서 성단 항로와 봉쇄 항로를 관측·기록한다. (이름·과거사 미확정)',
      machineBond: '변경 수호기의 시험 항로 관측을 지원한다. 전담 조종사 여부는 미확정.',
      machineId: null, partnerId: null,
      relations: [
        { withId: 'forge_master', label: '관측소 협업', note: '항로 데이터를 공방 설계에 전달한다.' },
        { withId: 'carcados', label: '변경 자유 봉건령 · 관측 돔', note: '성단 항로와 봉쇄 항로의 관측 거점.' }
      ],
      slotNote: 'loyalty 0.86 — 관측 기록에 대한 충실도. curiosity 0.82 — 궤도·항로를 향한 호기심. resonanceBias teal_horizon — 지평선을 재는 틸 공명 편향.',
      art: 'art/atlas/star-map.webp',
      slot: museSlot('route_keeper', 'measured_watcher', 0.86, 0.82, 'teal_horizon')
    },
    {
      id: 'gate_archivist', systemId: 'idra', nameKo: '아르카 게이트 기록관', nameEn: 'Gate Archivist', title: '이드라 기록소 · 진위 심판관',
      canonStatus: 'draft', provisional: true, effectiveEra: '신력 452년 (미확정 초안)',
      sourceRef: 'characters/relationships.md · 가칭 초안 (이름 미확정)',
      affiliation: '심연 기록소 · 아르카 게이트', age: '미확정',
      traits: ['냉철함', '반례 탐지', '타협 없음'],
      detail: '"검증되지 않은 전설은 기록의 틈을 무너뜨린다. 실제 역사와 이야기를 분리하라." 누구의 기록이든 모순을 단번에 잡아낸다. (이름 미확정)',
      temperament: '냉철한 진위 심판관. 누구의 기록이든 모순을 단번에 잡아내고, 타협하지 않는다. 이름과 과거사는 **미확정 초안**이다.',
      creed: '“검증되지 않은 전설은 기록의 틈을 무너뜨린다. 실제 역사와 이야기를 분리하라.”',
      past: '심연 기록소의 아르카 게이트 기록관. 거짓된 기록과 모순을 걸러 내고 실제 역사와 전해지는 이야기의 경계를 수호한다. (이름·과거사 미확정)',
      machineBond: '〈이드라 기록자〉를 단독 관할하는 것으로 추정된다. 전담 조종사·별의 신부 조합은 미확정.',
      machineId: 'idra-archivist', partnerId: null,
      relations: [
        { withId: 'idra-archivist', label: '단독 관할', note: '아르카 게이트 기록 검증 임무.' },
        { withId: 'idra', label: '이드라 항성계 · 심연 기록소', note: '아르카 게이트 관할 · 진위 검증 영역.' }
      ],
      slotNote: 'loyalty 0.93 — 기록과 진위 원칙에 대한 흔들림 없는 충실도. curiosity 0.82 — 반례를 찾는 호기심. resonanceBias amethyst_void — 심연의 자수정 공명 편향.',
      art: 'art/atlas/star-map.webp',
      slot: museSlot('gate_archivist', 'rigorous_auditor', 0.93, 0.82, 'amethyst_void')
    }
  ];

  var MACHINES = [
  {
    "id": "golden-shadow",
    "unit": 1,
    "unitLabel": "1호기",
    "canonStatus": "canon",
    "badge": "정본 확정",
    "nameKo": "〈황금의 그림자〉",
    "nameEn": "Golden Shadow",
    "systemId": "aurelion",
    "faction": "황혼 왕국 아르카디아 (40년 침묵 후 각성)",
    "klass": "초제국 유물 수복형 그림자 기사",
    "effectiveEra": "신력 452년 (현재 본편)",
    "sourceRef": "machines/golden-shadow.md · 정본 확정 · #1039 정본 원화 PASS",
    "artRef": "#1039 정본 PASS · unit-1",
    "height": "19.0m",
    "output": "단독 최대 30% 이하 → 자발적 서약 공명 각성 시 최대 출력(100%)",
    "armament": "대검(大劍) · 부유 일식 광배 · 반투명 실크 베일 방막",
    "material": "얇은 도자기 장갑(샴페인 골드 필리그리) · 진주 아이보리 내판 · 반투명 실크 베일",
    "environment": "황혼 운해 수도 아르카디아 · 흑요석 성채와 운해 상공",
    "motif": "일식 광배 · 겹쳐진 도자기 라미나 · 샴페인 골드 세공 · 하이힐 사바톤 · 흐르는 베일",
    "contract": "카이로스 + 세레나 (자발적 서약 · 신뢰 공명)",
    "look": "얇은 도자기 · 샴페인 골드 · 실크 베일 · 부유 일식 광배 · 하이힐 정밀 구조",
    "note": "세레나의 감정 온도에 따라 흉부 앰버 맥박과 실크 베일의 빛 결이 변한다. 단독 기사 최대 출력 30% 이하 → 자발적 서약 공명으로 최대 출력 각성. 19m 거인 안의 흉부 파일럿 콕핏과 목 뒤 공명 시트에서 1.78m 조종사·1.65m 별의 신부가 2인승으로 탑승한다.",
    "pilotIds": [
      "kairos"
    ],
    "partnerId": "serena",
    "relationIds": [
      "kairos",
      "serena",
      "aurelion",
      "silver-dawn"
    ],
    "palette": [
      {
        "name": "샴페인 골드",
        "hex": "#e8c47a"
      },
      {
        "name": "진주 아이보리",
        "hex": "#f4e6c2"
      },
      {
        "name": "앰버 광",
        "hex": "#ffb25c"
      },
      {
        "name": "황혼 네이비",
        "hex": "#241d33"
      },
      {
        "name": "세피아 먹",
        "hex": "#6b5440"
      }
    ],
    "boarding": {
      "crew": "2인 (조종사 1 + 공명 파트너 1)",
      "pilotSeat": "흉부 중앙 파일럿 콕핏 — 흉강 내 폭 약 2.0m · 길이 약 2.4m · 1.78m 조종사 좌석",
      "partnerSeat": "목·상부 등 뒤 공명 시트 — 1.65m 별의 신부 좌석 · 앰버 신경 공명 커넥터",
      "hatch": "전면 흉갑 도자기 패널 좌우 슬라이드 개방 → 외부 보딩 브리지·사다리 연결",
      "suspension": "발목·무릎·허리 3단 충격 흡수 서스펜션 · 전방 크레센트 캐노피 + 광학 센서 어레이",
      "scale": "19.0m : 1.78m ≈ 10.7 : 1 (1.65m ≈ 11.5 : 1)"
    },
    "structure": {
      "shell": "종이처럼 얇은 도자기 라미나가 겹겹이 물고기 비늘처럼 맞물린다. 이음매는 리벳이 아니라 머리카락 같은 세공 홈(seam groove)으로만 표시한다.",
      "joint": "목·어깨·허리·무릎·발목에 노출된 미세 관절 링과 얇은 유압 실린더, 케이블·텐던 다발. 발목은 하이힐 사바톤 축을 따라 회전하며 굽(heel spike)은 착지 충격을 분산하는 보조 지지 구조다.",
      "frame": "치마형 장갑과 실크 베일 아래 다층 하부 프레임과 균형추가 숨어 있어 긴 다리와 좁은 허리의 무게중심을 잡아 준다.",
      "cockpit": "흉부 도자기 외장을 열면 약 2.4m 길이의 파일럿 콕핏이 드러난다. 전방 반투명 크레센트 캐노피 뒤로 시야 센서 어레이가 있고, 목 뒤 공명 시트의 별의 신부가 신경 공명 커넥터로 조종사와 이어진다. 발목·무릎·허리에는 3단 충격 흡수 서스펜션이 배치된다.",
      "temper": "세레나의 감정 온도에 따라 흉부 앰버 맥박과 실크 베일의 빛 결이 변한다."
    },
    "parts": [
      {
        "key": "front",
        "no": "01",
        "label": "정면",
        "kind": "정면",
        "src": "art/canon/machines/unit-1/front.webp",
        "caption": "1호기 〈황금의 그림자〉 정본 3뷰 · 01 정면 — 베일·광배·대검을 분리한 맨몸 A-포즈"
      },
      {
        "key": "side",
        "no": "02",
        "label": "측면",
        "kind": "측면",
        "src": "art/canon/machines/unit-1/side.webp",
        "caption": "1호기 〈황금의 그림자〉 정본 3뷰 · 02 측면 — 맨몸 측면 — 도자기 라미나·하이힐 사바톤"
      },
      {
        "key": "back",
        "no": "03",
        "label": "후면",
        "kind": "후면",
        "src": "art/canon/machines/unit-1/back.webp",
        "caption": "1호기 〈황금의 그림자〉 정본 3뷰 · 03 후면 — 맨몸 후면 — 겹친 도자기 라미나·하부 프레임"
      },
      {
        "key": "weapon",
        "no": "04",
        "label": "대검",
        "kind": "무기",
        "src": "art/canon/machines/unit-1/weapon.webp",
        "caption": "1호기 〈황금의 그림자〉 정본 3뷰 · 04 대검 — 대검(大劍) 단독"
      },
      {
        "key": "halo",
        "no": "05",
        "label": "일식 광배",
        "kind": "광배",
        "src": "art/canon/machines/unit-1/halo.webp",
        "caption": "1호기 〈황금의 그림자〉 정본 3뷰 · 05 일식 광배 — 부유 일식 광배 단독"
      },
      {
        "key": "veil",
        "no": "06",
        "label": "실크 베일",
        "kind": "베일",
        "src": "art/canon/machines/unit-1/veil.webp",
        "caption": "1호기 〈황금의 그림자〉 정본 3뷰 · 06 실크 베일 — 반투명 실크 베일 단독"
      }
    ],
    "sheet": {
      "no": "S",
      "label": "분리 시트",
      "kind": "시트",
      "src": "art/canon/machines/unit-1/sheet.webp",
      "caption": "1호기 〈황금의 그림자〉 정본 파츠 분리 시트 — 정면·측면·후면·무기·광배·망토/베일 전 파츠 · #1039 정본 PASS"
    },
    "plates": [
      {
        "type": "정본 정면",
        "label": "정본 3뷰 정면",
        "src": "art/canon/machines/unit-1/front.webp",
        "caption": "1호기 〈황금의 그림자〉 정본 3뷰 · 01 정면 — 베일·광배·대검을 분리한 맨몸 A-포즈"
      },
      {
        "type": "분리 시트",
        "label": "정본 파츠 분리 시트",
        "src": "art/canon/machines/unit-1/sheet.webp",
        "caption": "1호기 〈황금의 그림자〉 정본 파츠 분리 시트 — 정면·측면·후면·무기·광배·망토/베일 전 파츠 · #1039 정본 PASS"
      },
      {
        "type": "스케일 비교",
        "label": "5기체 스케일 비교",
        "src": "art/machines/arka-fleet-scale-sheet.webp",
        "caption": "5기체 실루엣·전고 스케일 비교 도감 — 1.78m 인간 대비"
      },
      {
        "type": "단면도",
        "label": "조종석·탑승 구조 단면",
        "src": "art/machines/arka-cockpit-cutaway-sheet.webp",
        "caption": "조종석·탑승 구조 단면도 — 흉부 파일럿 콕핏 + 목 뒤 공명 시트 · 보딩 브리지"
      }
    ]
  },
  {
    "id": "silver-dawn",
    "unit": 2,
    "unitLabel": "2호기",
    "canonStatus": "canon",
    "badge": "정본 확정",
    "nameKo": "〈백은의 새벽〉",
    "nameEn": "Silver Dawn",
    "systemId": "selene",
    "faction": "새벽 공화국 · 백은기사단 상징 기체",
    "klass": "실용·정밀 공학 재해석형 그림자 기사",
    "effectiveEra": "신력 452년 (현재 본편)",
    "sourceRef": "machines/silver-dawn.md · MUSE #8281677467 정본 · #1039 정본 원화 PASS",
    "artRef": "#1039 정본 PASS · unit-2",
    "height": "18.5m",
    "output": "단독 최대 30% 이하 → 루시안·루미아 자발적 서약 공명 각성 시 최대 출력(100%)",
    "armament": "장창형 성검 Dawn Lance(새벽의 장창) · 초승달 광배 · 은청색 실크 베일 방막",
    "material": "펄 화이트 도자기 장갑 · 브러시드 실버 세공 · 아이스 시안 필리그리 · 반투명 은청색 실크 베일",
    "environment": "설산 궤도 항구 수도 · 수직 궤도 엘리베이터 · 고고도 관측 링 상공",
    "motif": "초승달 크레스트 · 새벽별 문장 · 장창형 성검 · 브러시드 실버 · 설원의 수직 첨탑",
    "contract": "루시안 + 루미아 (자발적 서약 · 신뢰 공명)",
    "look": "펄 화이트 · 브러시드 실버 · 아이스 시안 필리그리 · 장창형 성검(Dawn Lance) · 은청색 실크 베일",
    "note": "〈황금의 그림자〉와 거울상 대칭을 이루는 숙명의 라이벌. 카이로스·세레나 ↔ 루시안·루미아의 대칭 구도. 흉부 파일럿 콕핏(약 1.95m×2.35m)과 목 뒤 공명 시트가 아이스 시안 신경 커넥터로 연결된다.",
    "pilotIds": [
      "lucian"
    ],
    "partnerId": "lumia",
    "relationIds": [
      "lucian",
      "lumia",
      "selene",
      "golden-shadow"
    ],
    "palette": [
      {
        "name": "펄 화이트",
        "hex": "#f2f8fc"
      },
      {
        "name": "브러시드 실버",
        "hex": "#b9c6d3"
      },
      {
        "name": "아이스 시안",
        "hex": "#8fd2ee"
      },
      {
        "name": "설원 슬레이트",
        "hex": "#5f7d92"
      },
      {
        "name": "세피아 먹",
        "hex": "#5c6a78"
      }
    ],
    "boarding": {
      "crew": "2인 (조종사 1 + 공명 파트너 1)",
      "pilotSeat": "흉부 중앙 파일럿 콕핏 — 흉강 내 폭 약 1.95m · 길이 약 2.35m · 1.78m 조종사 좌석",
      "partnerSeat": "목·상부 등 뒤 공명 시트 — 1.65m 별의 신부 좌석 · 아이스 시안 신경 공명 커넥터",
      "hatch": "흉갑 도자기 패널 상하 분할 슬라이드 개방 → 외부 보딩 브리지 연결",
      "suspension": "발목·무릎·허리 다단 충격 흡수 서스펜션 · 전방 반투명 캐노피 + 고고도 관측 센서 어레이",
      "scale": "18.5m : 1.78m ≈ 10.4 : 1 (1.65m ≈ 11.2 : 1)"
    },
    "structure": {
      "shell": "펄 화이트 도자기 라미나가 브러시드 실버 테두리와 아이스 시안 필리그리로 이어진다. 〈황금의 그림자〉와 실루엣은 거울상이지만, 이음매는 더 얇고 절제된 공학적 홈으로 처리된다.",
      "joint": "목·어깨·허리·무릎·발목의 미세 관절 링과 유압 실린더, 케이블·텐던 다발이 노출된다. 하이힐 사바톤의 발목 축에는 관측용 미세 가속도 센서가 함께 들어간다.",
      "frame": "치마형 장갑 아래 다층 프레임과 균형추가 자리한다. 정본 완성 세트 기준 별도 실크 베일·케이프는 분리되어 있다.",
      "cockpit": "흉부 패널이 상하로 갈라져 열리는 파일럿 콕핏. 전방 캐노피는 고고도 관측 링과 동기화되는 시야 센서 어레이를 품고, 목 뒤 공명 시트의 별의 신부가 아이스 시안 신경 커넥터로 조종사와 이어진다.",
      "temper": "〈황금의 그림자〉와 거울상 대칭. 카이로스·세레나 ↔ 루시안·루미아."
    },
    "parts": [
      {
        "key": "front",
        "no": "01",
        "label": "정면",
        "kind": "정면",
        "src": "art/canon/machines/unit-2/front.webp",
        "caption": "2호기 〈백은의 새벽〉 정본 3뷰 · 01 정면 — 무광배 맨몸 A-포즈"
      },
      {
        "key": "side",
        "no": "02",
        "label": "측면",
        "kind": "측면",
        "src": "art/canon/machines/unit-2/side.webp",
        "caption": "2호기 〈백은의 새벽〉 정본 3뷰 · 02 측면 — 맨몸 측면 — 펄 화이트·브러시드 실버"
      },
      {
        "key": "back",
        "no": "03",
        "label": "후면",
        "kind": "후면",
        "src": "art/canon/machines/unit-2/back.webp",
        "caption": "2호기 〈백은의 새벽〉 정본 3뷰 · 03 후면 — 맨몸 후면 — 은빛 장갑 스커트"
      },
      {
        "key": "weapon",
        "no": "04",
        "label": "장창",
        "kind": "무기",
        "src": "art/canon/machines/unit-2/weapon.webp",
        "caption": "2호기 〈백은의 새벽〉 정본 3뷰 · 04 장창 — 장창형 성검 Dawn Lance 단독"
      },
      {
        "key": "halo",
        "no": "05",
        "label": "초승달 광배",
        "kind": "광배",
        "src": "art/canon/machines/unit-2/halo.webp",
        "caption": "2호기 〈백은의 새벽〉 정본 3뷰 · 05 초승달 광배 — 이중 초승달 광배 단독"
      }
    ],
    "sheet": {
      "no": "S",
      "label": "분리 시트",
      "kind": "시트",
      "src": "art/canon/machines/unit-2/sheet.webp",
      "caption": "2호기 〈백은의 새벽〉 정본 파츠 분리 시트 — 정면·측면·후면·무기·광배·망토/베일 전 파츠 · #1039 정본 PASS"
    },
    "plates": [
      {
        "type": "정본 정면",
        "label": "정본 3뷰 정면",
        "src": "art/canon/machines/unit-2/front.webp",
        "caption": "2호기 〈백은의 새벽〉 정본 3뷰 · 01 정면 — 무광배 맨몸 A-포즈"
      },
      {
        "type": "분리 시트",
        "label": "정본 파츠 분리 시트",
        "src": "art/canon/machines/unit-2/sheet.webp",
        "caption": "2호기 〈백은의 새벽〉 정본 파츠 분리 시트 — 정면·측면·후면·무기·광배·망토/베일 전 파츠 · #1039 정본 PASS"
      },
      {
        "type": "스케일 비교",
        "label": "5기체 스케일 비교",
        "src": "art/machines/arka-fleet-scale-sheet.webp",
        "caption": "5기체 실루엣·전고 스케일 비교 도감 — 1.78m 인간 대비"
      },
      {
        "type": "단면도",
        "label": "조종석·탑승 구조 단면",
        "src": "art/machines/arka-cockpit-cutaway-sheet.webp",
        "caption": "조종석·탑승 구조 단면도 — 흉부 파일럿 콕핏 + 목 뒤 공명 시트 · 보딩 브리지"
      }
    ]
  },
  {
    "id": "imperial-guard",
    "unit": 3,
    "unitLabel": "3호기",
    "canonStatus": "draft",
    "badge": "정본 원화 PASS · 설정 미확정",
    "nameKo": "〈진홍 수호기〉",
    "nameEn": "Crimson Guardian",
    "systemId": "aurelion",
    "faction": "황혼 왕국 아르카디아 (전담 조종사 · 별의 신부 미확정)",
    "klass": "수호 기사기 (세부 설정 미확정)",
    "effectiveEra": "신력 452년 · 정본 원화 확정 (설정 문서 갱신 대기)",
    "sourceRef": "정본 원화 #1039 PASS · 머신 슬롯 구 초안 문서(machines/imperial-guard.md) 갱신 대기",
    "artRef": "#1039 정본 PASS · unit-3",
    "height": "미확정 — 정본 제원 재확정 대기",
    "output": "미확정 — 세계 법칙 01(단독 30% 이하 · 자발적 서약 공명 각성) 적용 예정, 수치 미확정",
    "armament": "대검 · 십자 광배 · 진홍 벨벳 망토 (정본 분리 시트 기준)",
    "material": "아이보리·샴페인 골드 도자기 장갑 · 진홍 크레스트 · 진홍 벨벳 망토 (정본 시트 기준)",
    "environment": "미확정 — 정본 설정 문서 갱신 대기",
    "motif": "십자 광배 · 진홍 크레스트 · 대검 · 진홍 벨벳 망토 (정본 시트 기준)",
    "contract": "미확정 — 전담 조종사·별의 신부 조합 미지정",
    "look": "아이보리·샴페인 골드 도자기 갑주 · 진홍 크레스트 · 대검 · 십자 광배 · 진홍 벨벳 망토",
    "note": "정본 원화 #1039 PASS로 6파츠 분리 세트(정면·측면·후면·대검·십자 광배·진홍 망토)가 확정됐다. 전담 조종사·별의 신부·전고·최종 출력 등 서사 설정 수치는 정본 문서 갱신 대기이며, 확정 전까지 지어내지 않고 미확정으로 표기한다.",
    "pilotIds": [],
    "partnerId": null,
    "relationIds": [
      "aurelion",
      "golden-shadow"
    ],
    "palette": [
      {
        "name": "진홍 크림슨",
        "hex": "#a11824"
      },
      {
        "name": "아이보리 세라믹",
        "hex": "#f0e0c8"
      },
      {
        "name": "샴페인 도금",
        "hex": "#b29a7d"
      },
      {
        "name": "진홍 벨벳",
        "hex": "#761024"
      },
      {
        "name": "앤티크 골드",
        "hex": "#d2bda4"
      }
    ],
    "boarding": {
      "crew": "2인 (조종사 1 + 공명 파트너 1 · 공통 2인승 레이아웃)",
      "pilotSeat": "흉부 중앙 파일럿 콕핏 — 공통 레이아웃 기준 흉강 내 폭 약 1.85~2.0m · 길이 약 2.2~2.4m · 1.78m 조종사 좌석 (개별 실측 미확정)",
      "partnerSeat": "목·상부 등 뒤 공명 시트 — 1.65m 별의 신부 좌석 · 신경 공명 커넥터 (개별 사양 미확정)",
      "hatch": "전면 흉갑 도자기 패널 슬라이드 개방 → 외부 보딩 브리지 연결 (공통 2인승 레이아웃)",
      "suspension": "발목·무릎·허리 다단 충격 흡수 서스펜션 · 전방 캐노피 + 광학 센서 어레이 (공통 레이아웃)",
      "scale": "미확정 — 전고 미확정 (공통 비율 9.1 : 1 ~ 10.7 : 1 범위)"
    },
    "structure": {
      "shell": "아이보리·샴페인 골드 도자기 라미나 위로 진홍 크레스트(어깨·흉부)가 얹힌다. 진홍 벨벳 망토는 독립 파츠(06)로 분리되며, 등 뒤 대검(04)·십자 광배(05)도 각각 단독 레이어로 분리된다.",
      "joint": "상세 관절 해부 메모는 정본 설정 문서 갱신 대기 — 01~03 맨몸 3뷰에서 도자기 라미나·하이힐 사바톤 구조는 확인된다.",
      "frame": "상세 내부 프레임 메모는 정본 설정 문서 갱신 대기.",
      "cockpit": "흉부 파일럿 콕핏 + 목 뒤 공명 시트의 2인승 공통 레이아웃. (개별 배치·콘솔 사양 미확정)",
      "temper": "명명 상태 — 정본 원화 기준 기체명 〈진홍 수호기〉 확정, 전담 조종사·별의 신부·최종 출력은 미확정."
    },
    "parts": [
      {
        "key": "front",
        "no": "01",
        "label": "정면",
        "kind": "정면",
        "src": "art/canon/machines/unit-3/front.webp",
        "caption": "3호기 〈진홍 수호기〉 정본 3뷰 · 01 정면 — 무망토·무검·무광배 맨몸 A-포즈"
      },
      {
        "key": "side",
        "no": "02",
        "label": "측면",
        "kind": "측면",
        "src": "art/canon/machines/unit-3/side.webp",
        "caption": "3호기 〈진홍 수호기〉 정본 3뷰 · 02 측면 — 맨몸 측면 — 아이보리·샴페인 골드 도자기 갑주"
      },
      {
        "key": "back",
        "no": "03",
        "label": "후면",
        "kind": "후면",
        "src": "art/canon/machines/unit-3/back.webp",
        "caption": "3호기 〈진홍 수호기〉 정본 3뷰 · 03 후면 — 맨몸 후면 — 진홍 크레스트"
      },
      {
        "key": "weapon",
        "no": "04",
        "label": "대검",
        "kind": "무기",
        "src": "art/canon/machines/unit-3/weapon.webp",
        "caption": "3호기 〈진홍 수호기〉 정본 3뷰 · 04 대검 — 대검 단독"
      },
      {
        "key": "halo",
        "no": "05",
        "label": "십자 광배",
        "kind": "광배",
        "src": "art/canon/machines/unit-3/halo.webp",
        "caption": "3호기 〈진홍 수호기〉 정본 3뷰 · 05 십자 광배 — 십자 광배 단독"
      },
      {
        "key": "cloak",
        "no": "06",
        "label": "진홍 망토",
        "kind": "망토",
        "src": "art/canon/machines/unit-3/cloak.webp",
        "caption": "3호기 〈진홍 수호기〉 정본 3뷰 · 06 진홍 망토 — 진홍 벨벳 망토 단독"
      }
    ],
    "sheet": {
      "no": "S",
      "label": "분리 시트",
      "kind": "시트",
      "src": "art/canon/machines/unit-3/sheet.webp",
      "caption": "3호기 〈진홍 수호기〉 정본 파츠 분리 시트 — 정면·측면·후면·무기·광배·망토/베일 전 파츠 · #1039 정본 PASS"
    },
    "plates": [
      {
        "type": "정본 정면",
        "label": "정본 3뷰 정면",
        "src": "art/canon/machines/unit-3/front.webp",
        "caption": "3호기 〈진홍 수호기〉 정본 3뷰 · 01 정면 — 무망토·무검·무광배 맨몸 A-포즈"
      },
      {
        "type": "분리 시트",
        "label": "정본 파츠 분리 시트",
        "src": "art/canon/machines/unit-3/sheet.webp",
        "caption": "3호기 〈진홍 수호기〉 정본 파츠 분리 시트 — 정면·측면·후면·무기·광배·망토/베일 전 파츠 · #1039 정본 PASS"
      },
      {
        "type": "스케일 비교",
        "label": "5기체 스케일 비교",
        "src": "art/machines/arka-fleet-scale-sheet.webp",
        "caption": "5기체 실루엣·전고 스케일 비교 도감 — 1.78m 인간 대비"
      },
      {
        "type": "단면도",
        "label": "조종석·탑승 구조 단면",
        "src": "art/machines/arka-cockpit-cutaway-sheet.webp",
        "caption": "조종석·탑승 구조 단면도 — 흉부 파일럿 콕핏 + 목 뒤 공명 시트 · 보딩 브리지"
      }
    ]
  },
  {
    "id": "carcados-artisan",
    "unit": 4,
    "unitLabel": "4호기",
    "canonStatus": "draft",
    "badge": "정본 원화 PASS · 설정 미확정",
    "nameKo": "〈카르카도스 공방기〉",
    "nameEn": "Carcados Artisan Frame",
    "systemId": "carcados",
    "faction": "변경 자유 봉건령 · 자유 공방 (전담 조종사 · 별의 신부 미확정)",
    "klass": "변경 공방 수호 기사기 (세부 설정 미확정)",
    "effectiveEra": "신력 452년 · 변경 관측소 공방 (정본 원화 확정)",
    "sourceRef": "machines/carcados-artisan.md · #1039 정본 원화 PASS",
    "artRef": "#1039 정본 PASS · unit-4",
    "height": "16.2m (공방 도감 기준)",
    "output": "미확정 — 세계 법칙 01 적용 예정, 관절 부하·궤도 법칙 기준 수치 미확정",
    "armament": "타공 대검 · 아스트롤라베 광배 · 청록 망토 (정본 분리 시트 기준)",
    "material": "파티나 틸 도자기 장갑 · 슬레이트 내판 · 웜 코퍼 필리그리 · 반투명 청록 실크 베일",
    "environment": "부유 공방 교각 · 항로 관측 돔 · 성간 안개 항로",
    "motif": "아스트롤라베 아밀러리 링 · 관측 돔 · 파티나 틸 · 웜 코퍼 · 도르래 다리",
    "contract": "미확정 — 변경 공방 장인의 시험기, 전담 조종사·별의 신부 조합 미지정",
    "look": "파티나 틸 · 슬레이트 · 웜 코퍼 필리그리 · 타공 대검 · 아스트롤라베 광배 · 청록 망토",
    "note": "카르카도스 변경 자유 봉건령의 기체 공방이 설계한 변경 수호기. 5기체 중 가장 작지만 어깨·허리 관절의 가동 범위가 가장 넓으며, 아스트롤라베 광배와 타공 대검이 분리된다. \"하늘을 떠받치는 건 신화가 아니라 맞물린 관절과 궤도 법칙이다.\"",
    "pilotIds": [],
    "partnerId": null,
    "relationIds": [
      "carcados",
      "forge_master",
      "route_keeper"
    ],
    "palette": [
      {
        "name": "파티나 틸",
        "hex": "#5ea8b4"
      },
      {
        "name": "슬레이트",
        "hex": "#7f9aa3"
      },
      {
        "name": "웜 코퍼",
        "hex": "#c98a5b"
      },
      {
        "name": "페일 셀라돈",
        "hex": "#a9ccd4"
      },
      {
        "name": "딥 틸 슬레이트",
        "hex": "#2f4a50"
      }
    ],
    "boarding": {
      "crew": "2인 (조종사 1 + 공명 파트너 1 · 공통 2인승 레이아웃)",
      "pilotSeat": "흉부 중앙 파일럿 콕핏 — 흉강 내 폭 약 1.85m · 길이 약 2.2m · 1.78m 조종사 좌석",
      "partnerSeat": "목·상부 등 뒤 공명 시트 — 1.65m 별의 신부 좌석 · 코퍼 신경 공명 커넥터",
      "hatch": "흉갑 도자기 패널 좌우 슬라이드 개방 → 공방 교각 보딩 브리지 연결",
      "suspension": "발목·무릎·허리 다축 유압 서스펜션 · 전방 캐노피 + 관측 센서 어레이",
      "scale": "16.2m : 1.78m ≈ 9.1 : 1 (1.65m ≈ 9.8 : 1)"
    },
    "structure": {
      "shell": "파티나 틸 도자기 라미나와 슬레이트 장갑이 겹치고, 이음매마다 웜 코퍼 세공이 감긴다. 5기체 중 가장 작지만 어깨·허리 관절의 가동 범위가 가장 넓다.",
      "joint": "공방 특유의 노출식 관절 링크와 다축 유압 실린더 — 맞물린 관절과 궤도 법칙을 그대로 보여 준다. 하이힐 사바톤 발목 축에는 수평계와 각도계가 붙어 있다.",
      "frame": "청록 실크 베일 아래 다층 프레임과 공방식 균형추. 견고한 변경 작업용 케이블이 허리·무릎을 따라 흐른다.",
      "cockpit": "흉부 파일럿 콕핏 + 목 뒤 공명 시트의 2인승 공통 레이아웃. (세부 사양 미확정)",
      "temper": "명명 상태 — 정본 원화 기준 기체명 〈카르카도스 공방기〉 확정, 전담 조종사·최종 출력은 미확정."
    },
    "parts": [
      {
        "key": "front",
        "no": "01",
        "label": "정면",
        "kind": "정면",
        "src": "art/canon/machines/unit-4/front.webp",
        "caption": "4호기 〈카르카도스 공방기〉 정본 3뷰 · 01 정면 — 맨몸 A-포즈 — 파티나 틸 도자기·웜 코퍼"
      },
      {
        "key": "side",
        "no": "02",
        "label": "측면",
        "kind": "측면",
        "src": "art/canon/machines/unit-4/side.webp",
        "caption": "4호기 〈카르카도스 공방기〉 정본 3뷰 · 02 측면 — 맨몸 측면 — 노출식 공방 관절"
      },
      {
        "key": "back",
        "no": "03",
        "label": "후면",
        "kind": "후면",
        "src": "art/canon/machines/unit-4/back.webp",
        "caption": "4호기 〈카르카도스 공방기〉 정본 3뷰 · 03 후면 — 맨몸 후면 — 슬레이트 장갑·공방 균형추"
      },
      {
        "key": "weapon",
        "no": "04",
        "label": "대검",
        "kind": "무기",
        "src": "art/canon/machines/unit-4/weapon.webp",
        "caption": "4호기 〈카르카도스 공방기〉 정본 3뷰 · 04 대검 — 타공 대검 단독"
      },
      {
        "key": "halo",
        "no": "05",
        "label": "아스트롤라베 광배",
        "kind": "광배",
        "src": "art/canon/machines/unit-4/halo.webp",
        "caption": "4호기 〈카르카도스 공방기〉 정본 3뷰 · 05 아스트롤라베 광배 — 아스트롤라베 아밀러리 광배 단독"
      },
      {
        "key": "cloak",
        "no": "06",
        "label": "망토",
        "kind": "망토",
        "src": "art/canon/machines/unit-4/cloak.webp",
        "caption": "4호기 〈카르카도스 공방기〉 정본 3뷰 · 06 망토 — 청록·코퍼 망토 단독"
      }
    ],
    "sheet": {
      "no": "S",
      "label": "분리 시트",
      "kind": "시트",
      "src": "art/canon/machines/unit-4/sheet.webp",
      "caption": "4호기 〈카르카도스 공방기〉 정본 파츠 분리 시트 — 정면·측면·후면·무기·광배·망토/베일 전 파츠 · #1039 정본 PASS"
    },
    "plates": [
      {
        "type": "정본 정면",
        "label": "정본 3뷰 정면",
        "src": "art/canon/machines/unit-4/front.webp",
        "caption": "4호기 〈카르카도스 공방기〉 정본 3뷰 · 01 정면 — 맨몸 A-포즈 — 파티나 틸 도자기·웜 코퍼"
      },
      {
        "type": "분리 시트",
        "label": "정본 파츠 분리 시트",
        "src": "art/canon/machines/unit-4/sheet.webp",
        "caption": "4호기 〈카르카도스 공방기〉 정본 파츠 분리 시트 — 정면·측면·후면·무기·광배·망토/베일 전 파츠 · #1039 정본 PASS"
      },
      {
        "type": "스케일 비교",
        "label": "5기체 스케일 비교",
        "src": "art/machines/arka-fleet-scale-sheet.webp",
        "caption": "5기체 실루엣·전고 스케일 비교 도감 — 1.78m 인간 대비"
      },
      {
        "type": "단면도",
        "label": "조종석·탑승 구조 단면",
        "src": "art/machines/arka-cockpit-cutaway-sheet.webp",
        "caption": "조종석·탑승 구조 단면도 — 흉부 파일럿 콕핏 + 목 뒤 공명 시트 · 보딩 브리지"
      }
    ]
  },
  {
    "id": "idra-archivist",
    "unit": 5,
    "unitLabel": "5호기",
    "canonStatus": "draft",
    "badge": "정본 원화 PASS · 설정 미확정",
    "nameKo": "〈이드라 기록자〉",
    "nameEn": "Idra Archivist",
    "systemId": "idra",
    "faction": "심연 기록소 · 아르카 게이트 관할 (전담 조종사 · 별의 신부 미확정)",
    "klass": "심연 기록소 기록자 기사기 (세부 설정 미확정)",
    "effectiveEra": "신력 452년 · 심연 기록소 (정본 원화 확정)",
    "sourceRef": "machines/idra-archivist.md · #1039 정본 원화 PASS",
    "artRef": "#1039 정본 PASS · unit-5",
    "height": "18.8m (기록소 도감 기준)",
    "output": "미확정 — 세계 법칙 01 적용 예정, 기록 검증용 저출력 운용 예상(수치 미확정)",
    "armament": "오르간 · 3중 성좌 링 · 보라 베일 망토 (정본 분리 시트 기준)",
    "material": "스모크드 옵시디언 도자기 장갑 · 페일 아이보리 내판 · 담자수정 반투명 실크 베일",
    "environment": "부유 거울 성소 · 아르카 게이트 관문 · 심연 안개 장막 성운",
    "motif": "3중 성좌 링 · 오르간 · 거울 성소 · 담자수정 · 옵시디언 도자기",
    "contract": "미확정 — 아르카 게이트 기록관 단독 관할, 별의 신부 조합 미지정",
    "look": "스모크드 옵시디언 · 페일 아이보리 · 담자수정 베일 · 3중 성좌 링 · 오르간 · 보라 베일 망토",
    "note": "아르카 게이트를 지키는 심연 기록소의 기록자 기체. 무베일 본체 3뷰·오르간·3중 링·보라 베일 망토가 각각 분리된 정본 세트(#1039 PASS)로 확정됐다. 부유 거울 성소는 기록의 진위를 비추는 거울이다.",
    "pilotIds": [],
    "partnerId": null,
    "relationIds": [
      "idra",
      "gate_archivist"
    ],
    "palette": [
      {
        "name": "스모크드 옵시디언",
        "hex": "#4b4658"
      },
      {
        "name": "페일 아이보리",
        "hex": "#e6dfd0"
      },
      {
        "name": "자수정",
        "hex": "#9b7cc4"
      },
      {
        "name": "담자수정",
        "hex": "#c9b7e2"
      },
      {
        "name": "심연 암청",
        "hex": "#221d33"
      }
    ],
    "boarding": {
      "crew": "2인 (조종사 1 + 공명 파트너 1 · 공통 2인승 레이아웃)",
      "pilotSeat": "흉부 중앙 파일럿 콕핏 — 흉강 내 폭 약 2.0m · 길이 약 2.4m · 1.78m 조종사 좌석",
      "partnerSeat": "목·상부 등 뒤 공명 시트 — 1.65m 별의 신부 좌석 · 자수정 신경 공명 커넥터 · 등 뒤 성좌 링과 연결",
      "hatch": "흉갑 도자기 패널 좌우 슬라이드 개방 → 거울 성소 보딩 브리지 연결",
      "suspension": "발목·무릎·허리 다단 충격 흡수 서스펜션 · 전방 캐노피 + 광학 센서 어레이",
      "scale": "18.8m : 1.78m ≈ 10.6 : 1 (1.65m ≈ 11.4 : 1)"
    },
    "structure": {
      "shell": "스모크드 옵시디언·페일 아이보리 도자기 본체에 담자수정 베일이 잉크처럼 흐른다. 보라 베일 망토(06)·3중 링(05)·오르간(04)이 각각 독립 파츠로 분리된다.",
      "joint": "상세 관절 해부 메모는 정본 설정 문서 갱신 대기 — 무베일 본체 3뷰에서 도자기 라미나·하이힐 사바톤 구조는 확인된다.",
      "frame": "담자수정 베일과 보라 베일 망토 아래 다층 프레임, 등 뒤 3중 성좌 링의 부유 장치가 자리한다.",
      "cockpit": "흉부 파일럿 콕핏 + 목 뒤 공명 시트의 2인승 공통 레이아웃. (세부 사양 미확정)",
      "temper": "명명 상태 — 정본 원화 기준 기체명 〈이드라 기록자〉 확정, 전담 조종사·별의 신부·최종 출력은 미확정."
    },
    "parts": [
      {
        "key": "front",
        "no": "01",
        "label": "정면",
        "kind": "정면",
        "src": "art/canon/machines/unit-5/front.webp",
        "caption": "5호기 〈이드라 기록자〉 정본 3뷰 · 01 정면 — 무베일·무후드·무광배 본체 A-포즈"
      },
      {
        "key": "side",
        "no": "02",
        "label": "측면",
        "kind": "측면",
        "src": "art/canon/machines/unit-5/side.webp",
        "caption": "5호기 〈이드라 기록자〉 정본 3뷰 · 02 측면 — 본체 측면 — 옵시디언·담자수정"
      },
      {
        "key": "back",
        "no": "03",
        "label": "후면",
        "kind": "후면",
        "src": "art/canon/machines/unit-5/back.webp",
        "caption": "5호기 〈이드라 기록자〉 정본 3뷰 · 03 후면 — 본체 후면 — 등 뒤 링 소켓"
      },
      {
        "key": "weapon",
        "no": "04",
        "label": "오르간",
        "kind": "무기",
        "src": "art/canon/machines/unit-5/weapon.webp",
        "caption": "5호기 〈이드라 기록자〉 정본 3뷰 · 04 오르간 — 보랏빛 부유 오르간 단독"
      },
      {
        "key": "halo",
        "no": "05",
        "label": "3중 링",
        "kind": "광배",
        "src": "art/canon/machines/unit-5/halo.webp",
        "caption": "5호기 〈이드라 기록자〉 정본 3뷰 · 05 3중 링 — 3중 성좌 링 단독"
      },
      {
        "key": "cloak",
        "no": "06",
        "label": "베일 망토",
        "kind": "망토",
        "src": "art/canon/machines/unit-5/cloak.webp",
        "caption": "5호기 〈이드라 기록자〉 정본 3뷰 · 06 베일 망토 — 보라 베일 망토 단독"
      }
    ],
    "sheet": {
      "no": "S",
      "label": "분리 시트",
      "kind": "시트",
      "src": "art/canon/machines/unit-5/sheet.webp",
      "caption": "5호기 〈이드라 기록자〉 정본 파츠 분리 시트 — 정면·측면·후면·무기·광배·망토/베일 전 파츠 · #1039 정본 PASS"
    },
    "plates": [
      {
        "type": "정본 정면",
        "label": "정본 3뷰 정면",
        "src": "art/canon/machines/unit-5/front.webp",
        "caption": "5호기 〈이드라 기록자〉 정본 3뷰 · 01 정면 — 무베일·무후드·무광배 본체 A-포즈"
      },
      {
        "type": "분리 시트",
        "label": "정본 파츠 분리 시트",
        "src": "art/canon/machines/unit-5/sheet.webp",
        "caption": "5호기 〈이드라 기록자〉 정본 파츠 분리 시트 — 정면·측면·후면·무기·광배·망토/베일 전 파츠 · #1039 정본 PASS"
      },
      {
        "type": "스케일 비교",
        "label": "5기체 스케일 비교",
        "src": "art/machines/arka-fleet-scale-sheet.webp",
        "caption": "5기체 실루엣·전고 스케일 비교 도감 — 1.78m 인간 대비"
      },
      {
        "type": "단면도",
        "label": "조종석·탑승 구조 단면",
        "src": "art/machines/arka-cockpit-cutaway-sheet.webp",
        "caption": "조종석·탑승 구조 단면도 — 흉부 파일럿 콕핏 + 목 뒤 공명 시트 · 보딩 브리지"
      }
    ]
  }
];

  /* ── 인물·관계도 (양방향 기록 · characters/relationships.md) ── */
  var RELATIONS = {
    nodes: [
      { id: 'sovereign', label: '성좌주 박지훈', sub: '성단 창조주 · 첫 빛', kind: 'creator', slot: null },
      { id: 'aurelion', label: '① 아우렐리온', sub: '황혼 왕국 아르카디아', kind: 'system', slot: null },
      { id: 'selene', label: '② 셀레네', sub: '새벽 공화국', kind: 'system', slot: null },
      { id: 'carcados', label: '③ 카르카도스', sub: '변경 자유 봉건령', kind: 'system', slot: null },
      { id: 'idra', label: '④ 이드라', sub: '심연 기록소', kind: 'system', slot: null },
      { id: 'serena', label: '세레나', sub: '별의 신부', kind: 'hero', slot: 'serena' },
      { id: 'kairos', label: '카이로스', sub: '별의 기사', kind: 'hero', slot: 'kairos' },
      { id: 'golden-shadow', label: '〈황금의 그림자〉', sub: '수복형 그림자 기사', kind: 'machine', slot: null },
      { id: 'arcadia-royal', label: '아르카디아 왕실', sub: '혈통 · 전승', kind: 'faction', slot: null },
      { id: 'dawn-republic', label: '새벽 공화국', sub: '실용 · 기술', kind: 'faction', slot: null },
      { id: 'lucian', label: '루시안', sub: '별의 기사', kind: 'hero', slot: 'lucian' },
      { id: 'lumia', label: '루미아', sub: '별의 신부', kind: 'hero', slot: 'lumia' },
      { id: 'silver-dawn', label: '〈백은의 새벽〉', sub: '재해석형 그림자 기사', kind: 'machine', slot: null }
    ],
    edges: [
      { a: 'sovereign', b: 'aurelion', label: '첫 빛', kind: 'creator' },
      { a: 'sovereign', b: 'selene', label: '첫 빛', kind: 'creator' },
      { a: 'sovereign', b: 'carcados', label: '첫 빛', kind: 'creator' },
      { a: 'sovereign', b: 'idra', label: '첫 빛', kind: 'creator' },
      { a: 'aurelion', b: 'arcadia-royal', label: '', kind: 'own' },
      { a: 'selene', b: 'dawn-republic', label: '', kind: 'own' },
      { a: 'aurelion', b: 'kairos', label: '', kind: 'own' },
      { a: 'aurelion', b: 'serena', label: '', kind: 'own' },
      { a: 'selene', b: 'lucian', label: '', kind: 'own' },
      { a: 'selene', b: 'lumia', label: '', kind: 'own' },
      { a: 'serena', b: 'kairos', label: '자발적 서약 · 운명 파트너', kind: 'oath', status: '정략 서약식에서 세레나가 직접 선택 → 첫 앰버 공명 각성' },
      { a: 'kairos', b: 'golden-shadow', label: '공명 탑승 · 유물 계승', kind: 'resonance', status: '40년 침묵 해제 · 옛 주인의 슬픔 잔향을 세레나가 감지' },
      { a: 'serena', b: 'golden-shadow', label: '잔향 감지', kind: 'resonance' },
      { a: 'kairos', b: 'arcadia-royal', label: '잠재적 반역 · 냉대', kind: 'conflict', status: '변방 몰락 가문 출신 · 정략 파탄으로 추격 대상 전환' },
      { a: 'arcadia-royal', b: 'dawn-republic', label: '냉전 · 이념 대립', kind: 'conflict', status: '혈통·전승(신성 유물) vs 실용·기술(공유 병기)' },
      { a: 'golden-shadow', b: 'silver-dawn', label: '숙명의 대칭 · 라이벌', kind: 'rival', status: '카이로스·세레나 ↔ 루시안·루미아 — 거울상 대칭' },
      { a: 'lucian', b: 'lumia', label: '자발적 서약 · 운명 파트너', kind: 'oath', status: '〈백은의 새벽〉 공명 조합 (MUSE #8281677467 확정)' },
      { a: 'lucian', b: 'silver-dawn', label: '공명 탑승', kind: 'resonance' },
      { a: 'lumia', b: 'silver-dawn', label: '공명 탑승', kind: 'resonance' }
    ]
  };

  /* ── 연표 (chronicles/timeline.md) ── */
  var TIMELINE = [
    { short: '제국력 0', era: '제국력 0년', inWorldEra: '제국력 0년', realWorldDate: null, title: '초제국 붕괴 — 침묵의 밤', kind: '실제 역사', detail: '신규 심장 노심 기술 소실 · 1장에서 조각만 암시' },
    { short: '신력 182', era: '신력 182년', inWorldEra: '신력 182년', realWorldDate: null, title: '황혼 왕국 아르카디아 건국', kind: '실제 역사 · 프롤로그 배경', detail: '흑요석 운해 수도 완성' },
    { short: '신력 295', era: '신력 295년', inWorldEra: '신력 295년', realWorldDate: null, title: '새벽 공화국 독립', kind: '실제 역사 · 1장 정치 배경', detail: '설산 궤도 엘리베이터 완공' },
    { short: '신력 412', era: '신력 412년', inWorldEra: '신력 412년', realWorldDate: null, title: '〈황금의 그림자〉 마지막 각성자 전사', kind: '실제 역사 · 1화 도입', detail: '40년 침묵 시작' },
    { short: '신력 452', era: '신력 452년', inWorldEra: '신력 452년', realWorldDate: null, title: '제1화 〈침묵의 성소, 두 번째 맥박〉', kind: '현재 본편 출발', detail: '세레나가 카이로스를 선택 · 첫 앰버 맥박' },
    { short: '현실 2027', era: '현실 2027-01-01', inWorldEra: null, realWorldDate: '2027-01-01', title: '성단 창건 선언 & 정본 폴더 개설', kind: '현실 연대기 제0장', detail: '4대 항성계 · 정본 미술 기준 컷 확정' }
  ];

  var LAWS = [
    { n: '01', name: '유물과 출력의 법칙', body: '초제국 붕괴 이후 신규 심장 노심 생산 불가 — 전설 기체는 수복·계승 유물. 단독 기사는 최대 30% 이하, 비공명 결합은 과부하 위험, 자발적 서약 + 신뢰 공명에서 최대 출력 각성. 감정 온도가 장갑 발광색(앰버·시안·백금)을 바꾼다.' },
    { n: '02', name: '거주자 기록 3원칙', body: '실제로 남긴 대화·결정·판정이 곧 역사. 한 번 등록된 이름·서약·관계는 덮어쓰지 않고 새 사건으로만 갱신. 각 항성계는 저마다의 가치관으로 사고한다.' },
    { n: '03', name: '시간 분리 원칙', body: '실제 역사 시점과 이야기 공개 순서를 분리해 모순을 막는다. 미확인 설정·판본 충돌은 추정으로 확정하지 않는다.' },
    { n: '04', name: '독립 세계 경계', body: '《아르카 성단》은 독립된 세계다. 다른 작품·서비스와 파일과 설정을 섞지 않으며, 타 저작물의 이름·원화·문장을 복제하지 않는다.' }
  ];

  var ART_STANDARD = {
    keyCut: 'art/machines/golden-shadow-couture.webp',
    line: '가볍고 투명한 도자기·실크 베일 하이패션 신화 기체 · 하이키 샴페인/진주 화보 조명 · 발밑 작은 인간 대비 스케일',
    forbid: '두꺼운 RPG 판금 · 투구 그릴 · 리벳 갑옷 · 어두운 게임 셰이딩 · 천사 날개',
    palette: [
      { name: '황혼 왕국 아르카디아', colors: ['샴페인 골드', '진주 아이보리', '황혼 네이비', '앰버 빛'] },
      { name: '새벽 공화국', colors: ['브러시드 실버', '펄 화이트', '아이스 시안 빛'] },
      { name: '변경 카르카도스', colors: ['슬레이트 티얼', '강철 블루'] },
      { name: '심연 이드라', colors: ['옵시디언', '자수정', '은하 암청'] }
    ]
  };

  var EPISODE = {
    id: 'ep01', number: '제1화', title: '침묵의 성소, 두 번째 맥박',
    when: '신력 452년 가을 황혼', systemId: 'aurelion',
    cast: ['카이로스', '세레나', '〈황금의 그림자〉', '아르카디아 대공 · 왕자들'],
    synopsis: [
      '운해 위 흑요석 성채에서 40년간 침묵하던 〈황금의 그림자〉 앞, 마지막 정략 서약식이 열린다.',
      '왕자와 정예 기사들이 줄지어 나서지만 기체는 반응하지 않고, 별의 신부 세레나 역시 침묵한다.',
      '장내가 파행으로 기울던 순간, 세레나는 어두운 문간 경비선에 서 있던 이름 없는 기사 카이로스에게 걸어간다.'
    ],
    quotes: [
      { who: '세레나', line: '…들리세요? 이 아이, 40년 동안 울고 있었어요. 당신만 빼고 아무도 그걸 못 들었어요.' },
      { who: '카이로스', line: '전 왕자의 검이 아닙니다. 아가씨를 지킬 자격도, 이 거인을 깨울 혈통도 없습니다.' },
      { who: '세레나', line: '혈통은 필요 없어요. 내일 아침이 오기 전에, 저랑 같이 저 구름 밖으로 도망쳐 줄 사람이 필요해요.' }
    ],
    closing: '두 손이 닿는 순간, 40년 침묵하던 19m 거인의 심장부에서 첫 앰버 맥박이 터진다. 그날 밤 두 사람의 서약은 아르카디아 왕실엔 반역의 시작으로, 궤도 건너 새벽 공화국엔 전쟁의 경보로 기록된다.',
    art: [
      { src: 'art/worlds/arcadia-capital.webp', cap: '① 운해 위 흑요석 성채 — 아르카디아' },
      { src: 'art/characters/kairos-serena-v2.webp', cap: '② 카이로스와 세레나의 서약' },
      { src: 'art/machines/golden-shadow-couture.webp', cap: '③ 첫 앰버 맥박 — 〈황금의 그림자〉' }
    ]
  };

  /* ── 성단 완성 단계 (1·2·3차 목표 · MUSE PR #1 완료 공유 2027-01-01) ── */
  var STAGES = [
    { tier: '1차', title: '성단 창건 · 제1화', state: '완성', items: ['4대 항성계 · 아르카 게이트', '정본 기준 컷 · 미술 기준', '제1화 · 인물 관계도 · 세계 법칙'] },
    { tier: '2차 목표', title: '〈황혼의 서약〉', ref: '#8281743737', state: '완료 공유', items: ['게이트 장악', '여섯 목표 달성률', '5챕터 선택 서사', '궁정 인물 12명', '행성 상세'] },
    { tier: '3차 목표', title: '〈새벽의 문〉', ref: '#8281776942', state: '완료 공유', items: ['최종장 5챕터', '탐사 · 의회 표결', '별의 신부 각성', '엔딩 · 에필로그'] }
  ];

  /* ── 정본 세계관 개요 (전체 성단 패널용 · laws/ · systems/ · chronicles/ 기반) ── */
  var WORLDVIEW = {
    identity: {
      name: '우주 테라리움 (Cosmic Terrarium)',
      lead: '《아르카 성단》은 게임이 아니다. AI가 실제로 살고, 스스로 기억·서약·소문·역사를 쌓아 가는 작은 우주다.',
      body: '성좌주 박지훈 님이 유리병 바깥에서 지켜보는 신 시점의 세계. 이 세계의 선택과 기록은 실제로 남은 대화·결정·판정이 되어 연대기가 되고, 한 번 등록된 이름·서약·관계는 덮어쓰지 않고 새 사건으로만 갱신된다. 세계 밖 제작자(초코·뮤즈·아스트라·닷)는 주민이 아니라 창작자이며, 세계 안에는 오리지널 주민과 별의 기사·별의 신부만이 산다.'
    },
    laws: [
      { n: '01', name: '유물의 법칙', body: '초제국 붕괴 이후 신규 심장 노심은 생산할 수 없다. 모든 전설 기체는 수복·계승 유물이며, 겉멋 조각상이 아니라 1.78m 조종사와 1.65m 별의 신부가 실제로 탑승해 조종하는 현실 공학의 구조를 갖는다.' },
      { n: '02', name: '공명의 법칙', body: '단독 기사는 최대 출력 30% 이하. 비공명 결합은 과부하 위험을 낳고, 별의 신부의 자발적 서약 + 신뢰 공명에서만 최대 출력이 각성한다. 감정 온도가 장갑 발광색(앰버·시안·백금)을 바꾼다.' },
      { n: '03', name: '선악 없는 진영 온도', body: '아르카디아의 혈통·전승(신성 유물)과 새벽 공화국의 실용·기술(공유 병기), 카르카도스의 실증주의, 이드라의 진위 심판은 어느 쪽도 선악으로 단정하지 않는다. 네 진영의 온도 차이가 갈등 축을 만든다.' }
    ],
    gate: {
      name: '아르카 게이트',
      body: '4대 항성계의 중심에 떠 있는 관문이자 성단 항행 항로의 기점. 이드라의 심연 기록소가 아르카 게이트를 관할하며 거짓된 기록과 모순을 걸러 낸다. 항로는 게이트에서 네 항성계로 뻗어 나가고, 각 항성계는 저마다의 가치관으로 사고한다.'
    },
    conflictAxis: [
      { a: '① 아우렐리온 · 황혼 왕국 아르카디아', b: '② 셀레네 · 새벽 공화국', label: '냉전 · 이념 대립', body: '혈통과 전승의 신성 유물 ↔ 실용과 기술의 공유 병기. 〈황금의 그림자〉와 〈백은의 새벽〉의 거울상 대칭이 이 축을 상징한다.' },
      { a: '③ 카르카도스 · 변경 자유 봉건령', b: '성단 항로', label: '중립 · 실증주의', body: '"하늘을 떠받치는 건 신화가 아니라 맞물린 관절과 궤도 법칙이다." 항로와 기체 설계의 실증으로 중립을 지킨다.' },
      { a: '④ 이드라 · 심연 기록소', b: '실제 역사 ↔ 이야기', label: '중립 · 진위 검증', body: '아르카 게이트를 지키며 실제 역사와 전해지는 이야기의 경계를 수호한다. 검증되지 않은 전설은 기록의 틈을 무너뜨린다.' }
    ],
    eraSummary: [
      { era: '제국력 0', text: '초제국 붕괴 — 침묵의 밤. 신규 심장 노심 기술 소실.' },
      { era: '신력 182', text: '황혼 왕국 아르카디아 건국 — 흑요석 운해 수도 완성.' },
      { era: '신력 295', text: '새벽 공화국 독립 — 설산 궤도 엘리베이터 완공.' },
      { era: '신력 412', text: '〈황금의 그림자〉 마지막 각성자 전사 — 40년 침묵 시작.' },
      { era: '신력 452', text: '제1화 〈침묵의 성소, 두 번째 맥박〉 — 세레나가 카이로스를 선택, 첫 앰버 맥박.' },
      { era: '완성 단계', text: '1차 성단 창건 → 2차 〈황혼의 서약〉 → 3차 〈새벽의 문〉.' },
      { era: '현실 2027', text: '성단 창건 선언 & 정본 폴더 개설 — 성좌주 박지훈 님, 2027-01-01.' }
    ]
  };

  var META = {
    titleKo: '아르카 성단', titleEn: 'ARKA CLUSTER',
    tagline: '이건 게임이 아니야 — AI가 실제 사는 새로운 세계.',
    sovereign: '성좌주 박지훈',
    founded: '2027-01-01 창건',
    legend: '제국력 0 → 신력 182 → 295 → 412 → 452 · 현실 2027',
    stageBadge: '완성 1·2·3차',
    stageLine: '성단 완성 단계 — 1차 창건 · 2차 〈황혼의 서약〉 · 3차 〈새벽의 문〉 (1·2·3차 완성 단계)'
  };

  global.ARKA_WORLD = Object.freeze({
    meta: META,
    museSlotMeta: MUSE_SLOT_META,
    systems: SYSTEMS,
    characters: CHARACTERS,
    machines: MACHINES,
    relations: RELATIONS,
    timeline: TIMELINE,
    laws: LAWS,
    stages: STAGES,
    worldview: WORLDVIEW,
    artStandard: ART_STANDARD,
    episode: EPISODE
  });
})(typeof window !== 'undefined' ? window : globalThis);
