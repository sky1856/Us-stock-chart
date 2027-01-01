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
      machines: ['golden-shadow'],
      keyArt: 'art/worlds/arcadia-capital.webp',
      keyArtCaption: '황금 운해 수도 아르카디아 — 흑요석 성채와 운해',
      gallery: [
        { src: 'art/worlds/arcadia-capital.webp', cap: '아르카디아 · 황금 운해 수도' },
        { src: 'art/machines/golden-shadow-couture.webp', cap: '정본 기준 컷 — 〈황금의 그림자〉 도자기·실크 베일' },
        { src: 'art/machines/golden-shadow-settei.webp', cap: '〈황금의 그림자〉 설정화 — 구조와 색 팔레트' },
        { src: 'art/characters/kairos-serena-v2.webp', cap: '카이로스 · 세레나 (신력 452)' },
        { src: 'art/machines/imperial-guard-mech.webp', cap: '아르카디아 황실 근위 기체' }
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
        { src: 'art/characters/dawn-rival-duo-v2.webp', cap: '루시안 · 루미아 — 〈백은의 새벽〉 공명 조합' },
        { src: 'art/machines/silver-dawn.webp', cap: '〈백은의 새벽〉 — 펄 화이트 · 브러시드 실버 · 전술 랜스' }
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
      machines: [],
      keyArt: 'art/atlas/cluster-keyvisual.webp',
      keyArtCaption: '성단 원화 — 기체와 왕도가 겹쳐진 아르카 성단의 인상',
      gallery: [
        { src: 'art/atlas/cluster-keyvisual.webp', cap: '아르카 성단 키비주얼' },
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
      machines: [],
      keyArt: 'art/atlas/star-map.webp',
      keyArtCaption: '성단 성도 — 궤도와 봉쇄 항로의 기록',
      gallery: [
        { src: 'art/atlas/star-map.webp', cap: '성단 성도 — 두 개의 대형 항성계' },
        { src: 'art/atlas/cluster-keyvisual.webp', cap: '아르카 성단 키비주얼' }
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
      affiliation: '황혼 왕국 아르카디아 · 변방 몰락 기사 가문 생존자',
      age: '29세', provisional: false,
      traits: ['과묵', '절제', '검 끝의 책임으로 증명'],
      detail: '말보다 검 끝의 책임으로 증명한다. 40년 전 〈황금의 그림자〉를 몰다 산화한 선대의 마지막 기록을 몰래 지니고 있다.',
      partner: '세레나 (자발적 서약)', machine: '〈황금의 그림자〉',
      art: 'art/characters/kairos-serena-v2.webp',
      slot: museSlot('kairos', 'quiet_guardian', 0.94, 0.68, 'amber_duty')
    },
    {
      id: 'serena', systemId: 'aurelion', nameKo: '세레나', nameEn: 'Serena', title: '별의 신부',
      affiliation: '아르카디아 성소 최후의 계승자',
      age: '20대 초반', provisional: false,
      traits: ['도자기 같은 고요함', '잔향을 깊이 듣는다', '자발적 선택'],
      detail: '다른 별의 신부보다 기체 안의 잔향(옛 주인의 슬픔·기억)을 훨씬 깊이 듣는다. 정략 서약식에서 왕자들 대신 변방 경비 기사 카이로스의 손을 직접 선택했다.',
      partner: '카이로스 (자발적 서약)', machine: '〈황금의 그림자〉',
      art: 'art/characters/kairos-serena-v2.webp',
      slot: museSlot('serena', 'serene_listener', 0.92, 0.86, 'amber_echo')
    },
    {
      id: 'lucian', systemId: 'selene', nameKo: '루시안', nameEn: 'Lucian', title: '별의 기사',
      affiliation: '새벽 공화국 · 〈백은의 새벽〉', age: '미확정', provisional: false,
      traits: ['브러시드 실버', '실용 · 정밀 공학', '거울상 대칭'],
      detail: '〈황금의 그림자〉와 숙명의 대칭을 이루는 〈백은의 새벽〉의 별의 기사. 카이로스와 거울처럼 마주 선다.',
      partner: '루미아 (자발적 서약)', machine: '〈백은의 새벽〉',
      art: 'art/characters/dawn-rival-duo-v2.webp',
      slot: museSlot('lucian', 'sharp_vanguard', 0.88, 0.74, 'cyan_edge')
    },
    {
      id: 'lumia', systemId: 'selene', nameKo: '루미아', nameEn: 'Lumia', title: '별의 신부',
      affiliation: '새벽 공화국 · 설산 궤도 항구', age: '미확정', provisional: false,
      traits: ['펄 화이트', '품격 있는 실무', '아이스 시안'],
      detail: '새벽 공화국의 별의 신부. 루시안과 짝을 이루어 〈백은의 새벽〉에 공명하며, 세레나와 거울처럼 대칭을 이룬다.',
      partner: '루시안 (자발적 서약)', machine: '〈백은의 새벽〉',
      art: 'art/characters/dawn-rival-duo-v2.webp',
      slot: museSlot('lumia', 'pragmatic_grace', 0.90, 0.80, 'silver_dawn')
    },
    {
      id: 'forge_master', systemId: 'carcados', nameKo: '변경 공방 장인', nameEn: 'Forge Master', title: '카르카도스 기체 공방장',
      affiliation: '변경 자유 봉건령 · 관측소 기체 공방', age: '미확정', provisional: true,
      traits: ['정밀함', '구조주의', '과묵한 장인'],
      detail: '"하늘을 떠받치는 건 신화가 아니라 맞물린 관절과 궤도 법칙이다." 어떤 복잡한 세계도 무너지지 않는 구조로 구현한다. (이름 미확정)',
      partner: '—', machine: '—',
      art: 'art/atlas/cluster-keyvisual.webp',
      slot: museSlot('forge_master', 'precise_architect', 0.90, 0.85, 'teal_steel')
    },
    {
      id: 'route_keeper', systemId: 'carcados', nameKo: '항로 관측지기', nameEn: 'Route Keeper', title: '카르카도스 관측소 항로지기',
      affiliation: '변경 자유 봉건령 · 항로 관측 돔', age: '미확정', provisional: true,
      traits: ['관측', '실증', '궤도 물리'],
      detail: '성단 항로와 봉쇄 항로를 관측하고 기록한다. 수치와 근거로만 보고한다. (이름 미확정)',
      partner: '—', machine: '—',
      art: 'art/atlas/star-map.webp',
      slot: museSlot('route_keeper', 'measured_watcher', 0.86, 0.82, 'teal_horizon')
    },
    {
      id: 'gate_archivist', systemId: 'idra', nameKo: '아르카 게이트 기록관', nameEn: 'Gate Archivist', title: '이드라 기록소 · 진위 심판관',
      affiliation: '심연 기록소 · 아르카 게이트', age: '미확정', provisional: true,
      traits: ['냉철함', '반례 탐지', '타협 없음'],
      detail: '"검증되지 않은 전설은 기록의 틈을 무너뜨린다. 실제 역사와 이야기를 분리하라." 누구의 기록이든 모순을 단번에 잡아낸다. (이름 미확정)',
      partner: '—', machine: '—',
      art: 'art/atlas/star-map.webp',
      slot: museSlot('gate_archivist', 'rigorous_auditor', 0.93, 0.82, 'amethyst_void')
    }
  ];

  var MACHINES = [
    {
      id: 'golden-shadow', nameKo: '〈황금의 그림자〉', nameEn: 'Golden Shadow',
      systemId: 'aurelion', faction: '황혼 왕국 아르카디아 (40년 침묵 후 각성)',
      klass: '초제국 유물 수복형 그림자 기사',
      contract: '카이로스 + 세레나 (자발적 서약 · 신뢰 공명)',
      height: '19m',
      look: '얇은 도자기 · 샴페인 골드 · 실크 베일 · 부유 일식 광배 · 하이힐 정밀 구조',
      note: '세레나의 감정 온도에 따라 흉부 앰버 맥박과 실크 베일의 빛 결이 변한다. 단독 기사 최대 출력 30% 이하 → 자발적 서약 공명으로 최대 출력 각성.',
      art: 'art/machines/golden-shadow-couture.webp',
      gallery: [
        { src: 'art/machines/golden-shadow-couture.webp', cap: '정본 기준 컷 — 〈황금의 그림자〉' },
        { src: 'art/machines/golden-shadow-settei.webp', cap: '설정화 — 구조·장비·색 팔레트' }
      ]
    },
    {
      id: 'silver-dawn', nameKo: '〈백은의 새벽〉', nameEn: 'Silver Dawn',
      systemId: 'selene', faction: '새벽 공화국 · 백은기사단 상징 기체',
      klass: '실용·정밀 공학 재해석형 그림자 기사',
      contract: '루시안 + 루미아 (자발적 서약 · 신뢰 공명)',
      height: '—',
      look: '펄 화이트 · 브러시드 실버 · 아이스 시안 이음매 · 전술 랜스',
      note: '〈황금의 그림자〉와 거울상 대칭을 이루는 숙명의 라이벌. 카이로스·세레나 ↔ 루시안·루미아의 대칭 구도.',
      art: 'art/machines/silver-dawn.webp',
      gallery: [
        { src: 'art/machines/silver-dawn.webp', cap: '〈백은의 새벽〉 — 전술 랜스와 브러시드 실버' }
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
    { short: '제국력 0', era: '제국력 0년', title: '초제국 붕괴 — 침묵의 밤', kind: '실제 역사', detail: '신규 심장 노심 기술 소실 · 1장에서 조각만 암시' },
    { short: '신력 182', era: '신력 182년', title: '황혼 왕국 아르카디아 건국', kind: '실제 역사 · 프롤로그 배경', detail: '흑요석 운해 수도 완성' },
    { short: '신력 295', era: '신력 295년', title: '새벽 공화국 독립', kind: '실제 역사 · 1장 정치 배경', detail: '설산 궤도 엘리베이터 완공' },
    { short: '신력 412', era: '신력 412년', title: '〈황금의 그림자〉 마지막 각성자 전사', kind: '실제 역사 · 1화 도입', detail: '40년 침묵 시작' },
    { short: '신력 452', era: '신력 452년', title: '제1화 〈침묵의 성소, 두 번째 맥박〉', kind: '현재 본편 출발', detail: '세레나가 카이로스를 선택 · 첫 앰버 맥박' },
    { short: '현실 2027', era: '현실 2027-01-01', title: '성단 창건 선언 & 정본 폴더 개설', kind: '현실 연대기 제0장', detail: '4대 항성계 · 정본 미술 기준 컷 확정' }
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
    artStandard: ART_STANDARD,
    episode: EPISODE
  });
})(typeof window !== 'undefined' ? window : globalThis);
