/* 《아르카 성단》 신의 버튼 ② 속삭임 — 징조 전파 · AI 주민 반응 로그
 * ──────────────────────────────────────────────────────────────────────────
 * 특정 항성계에 작은 사건/소문 1줄을 조용히 띄우고, 그 항성계 주민(AI 슬롯)의
 * 짧은 반응 한 줄을 함께 남긴다. 전부 "징조(임시 · 비정본)" 표기이며 정본 연표 ·
 * 세계관 데이터(world-data.js)에는 기록하지 않는다. 기록 버튼으로 봉인할 때만
 * 스냅샷에 포함된다. 세계 밖 제작자(초코·뮤즈·아스트라·닷)의 이름은 쓰지 않는다.
 */
(function (global) {
  'use strict';

  var WHISPER_META = Object.freeze({
    label: '징조', seal: '징조 · 비정본 (연표 미기록)',
    note: 'AI 주민 반응은 성격 슬롯의 기질을 따른 임시 징조 반응입니다.'
  });

  var RUMORS = Object.freeze({
    aurelion: Object.freeze([
      '황혼 운해 위로 낯선 범선의 돛 그림자가 스쳤다는 소문.',
      '흑요석 성채의 종탑 불빛이 평소보다 한 박자 늦게 꺼졌다는 이야기.',
      '궤도 링 성소의 기도 순서에 이름 없는 기사 한 자리가 조용히 더해졌다.',
      '황혼 시장의 도자기 상인이 금실 한 타래를 값을 묻지 않고 건넸다는 전언.',
      '40년 전 봉인된 성소 측문의 자물쇠에 새 녹이 앉았다는 관측.'
    ]),
    selene: Object.freeze([
      '설산 궤도 항구의 계류선 하나가 예정보다 일찍 이륙했다는 기록.',
      '고고도 관측 링의 계측 값이 0.4초 어긋났다가 스스로 맞춰졌다.',
      '궤도 엘리베이터의 야간 화물칸에 표기 없는 봉인이 하나 늘었다.',
      '새벽 의회 회람에 "불시 검증" 안건이 이름 없이 올랐다는 소문.',
      '관측 링 바깥의 자잘한 빛점들이 같은 간격으로 깜빡였다는 관측.'
    ]),
    carcados: Object.freeze([
      '부유 공방 교각에서 밤새 망치 소리가 같은 장단으로 이어졌다.',
      '분쇄 고리 지대의 암석 하나가 궤도를 조금 벗어났다는 관측.',
      '항로 관측 돔의 잔상 기록계에 이름 없는 궤적이 한 줄 남았다.',
      '공방 시험대의 관절 하중계가 평소보다 두 칸 높게 찍혔다.',
      '게이트 방향 항로의 광자 맥박이 반 박자 빨라졌다는 계측.'
    ]),
    idra: Object.freeze([
      '아르카 게이트의 외곽 황동 링이 새벽에 한 번 더 돌았다는 기록.',
      '심연 서고의 서가 하나에서 제목이 지워진 두루마리가 나왔다.',
      '안개 장막 성운 가장자리에 같은 문장이 세 번 겹쳐 비쳤다.',
      '기록소의 검증 도장이 아직 찍히지 않은 문장이 하나 늘었다.',
      '게이트 중심의 위상 맥박이 이례적으로 길게 남았다는 관측.'
    ])
  });

  var REACTIONS = Object.freeze({
    kairos: Object.freeze([
      '…또 왕실이 무언가를 숨기고 있군.',
      '그 소문은 내가 직접 확인하지 않으면 믿지 않겠다.',
      '조용한 밤일수록 발소리는 더 멀리 간다.'
    ]),
    serena: Object.freeze([
      '…방금, 아주 작은 잔향이 한 번 울렸어요.',
      '그 이야기, 소리 없는 쪽에서 먼저 들려요.',
      '누군가 아직 돌아오지 못한 이름을 부르고 있어요.'
    ]),
    lucian: Object.freeze([
      '계측 오차인지 개입인지 — 수치부터 다시 보겠다.',
      '절차를 건너뛴 항목은 목록에 올려 두겠다.',
      '그 눈금이 멈추지 않았다면, 누가 맞추고 있다는 뜻이다.'
    ]),
    lumia: Object.freeze([
      '필요한 말만 남기세요. 소문은 그다음에 정리하죠.',
      '밤에 늘어난 화물은 대개 낮보다 정직합니다.',
      '그 빛점, 같은 간격이면 바람이 아닙니다.'
    ]),
    forge_master: Object.freeze([
      '관절 하중이 늘면 원인은 구조 어딘가에 있게 마련이지.',
      '소문보다 계측값이 먼저다. 망치는 그다음이오.',
      '한 줄의 궤적이면 충분히 검산해 볼 수 있겠군.'
    ]),
    route_keeper: Object.freeze([
      '수치와 시각을 함께 남겨 두었습니다. 지어내지는 않았습니다.',
      '이름 없는 궤적은 관측표의 빈칸으로 둡니다.',
      '맥박이 빨라졌다면 우물 깊이부터 다시 재야 합니다.'
    ]),
    gate_archivist: Object.freeze([
      '근거 없는 소문은 기록에 넣지 않는다. 다만 지우지도 않는다.',
      '같은 문장이 세 번이라면, 한 번은 반례임에 틀림없다.',
      '위상이 길었다면 그 사이에 누가 끼어들었다는 뜻이다.'
    ])
  });

  /* 세계 밖 제작자 금지 가드 — 이 목록의 이름은 징조 문구에 등장하지 않는다 */
  var FORBIDDEN = Object.freeze(['초코', '뮤즈', '아스트라', '닷', 'choco', 'muse', 'astra', 'dot']);

  var seq = 0;

  function create(opts) {
    opts = opts || {};
    var W = opts.world;
    var systemId = opts.systemId;
    var systems = W.systems;
    var sys = null;
    for (var i = 0; i < systems.length; i++) if (systems[i].id === systemId) sys = systems[i];
    if (!sys) sys = systems[0];
    var sysIdx = systems.indexOf(sys);
    var k = opts.index != null ? opts.index : seq;
    var pool = RUMORS[sys.id] || RUMORS.aurelion;
    var rumor = pool[((k + sysIdx) % pool.length + pool.length) % pool.length];
    var residents = sys.residents || [];
    var residentId = residents[((k + sysIdx) % Math.max(1, residents.length)) % Math.max(1, residents.length)] || null;
    var ch = null;
    for (var j = 0; j < W.characters.length; j++) if (W.characters[j].id === residentId) ch = W.characters[j];
    var reactions = REACTIONS[residentId] || ['…조용히 지켜보겠습니다.'];
    var reaction = reactions[Math.floor((k + sysIdx) / 2) % reactions.length];
    seq++;
    return {
      id: 'wh-' + Date.now().toString(36) + '-' + (seq % 1000),
      seq: seq,
      kind: 'whisper',
      seal: WHISPER_META.seal,
      systemId: sys.id,
      systemName: sys.nameKo,
      systemGlyph: sys.glyph,
      accent: sys.palette.primary,
      residentId: residentId,
      residentName: ch ? ch.nameKo : '주민',
      residentTitle: ch ? ch.title : '',
      rumor: rumor,
      reaction: reaction,
      day: opts.day != null ? opts.day : 0,
      clock: opts.clock || ''
    };
  }

  function guard(text) {
    var low = String(text || '').toLowerCase();
    for (var i = 0; i < FORBIDDEN.length; i++) if (low.indexOf(FORBIDDEN[i].toLowerCase()) >= 0) return false;
    return true;
  }

  var API = { META: WHISPER_META, RUMORS: RUMORS, REACTIONS: REACTIONS, create: create, guard: guard };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  global.ARKA_WHISPERS = API;
})(typeof window !== 'undefined' ? window : globalThis);
