// rank_ceremony.js — 《다크 솔트: 꺼져가는 등불의 순례》 직위 승급 「2.5초 앤틱골드 명조 서임 배너 + 북/나팔 팡파르」 독립 모듈
// ─────────────────────────────────────────────────────────────────────────────
// · 박지훈 님 확정 규칙(2026-12-25): 「승급 시 2.5초 앤틱골드 명조 서임 배너 + 북/나팔 사운드」
//    · 풀스크린 앤틱골드 명조(Noto Serif KR) 배너 — 2,500ms 타임라인(등장 → 유지 → 소멸)
//    · 0원 Web Audio 합성 팡파르: 북(저음 사인 + 노이즈) 롤 → 나팔(톱니파 아르페지오) → 2.5초 안에 종지
//    · iOS 첫 터치 언락 안전 — 첫 사용자 제스처에서 AudioContext resume + 무음 버퍼 재생으로 잠금 해제
//    · 노치 안전영역(env(safe-area-inset-*)) 준수 · reduced-motion 대응 · 100% 한글
// ─────────────────────────────────────────────────────────────────────────────
// · 공개 API (본편 act1.html 에 다음 PR에서 한 줄로 붙인다):
//     import { showRankCeremony, hideRankCeremony, createCeremonyAudio } from './src/act1/rank_ceremony.js';
//     showRankCeremony('남작', '목책 주둔지의 성주', { glyph: '🏰' });
//     showRankCeremony('수습 순례 기사', '정찰대장을 꺾고 첫 군마에 올랐다', { glyph: '🛡️', fanfare: 'trumpet_two' });
//     // 직위·칭호 시스템(act1_rank_titles.js)과 함께 쓸 때:
//     //   const d = buildCeremonyDescriptor('baron');  →  showRankCeremony(d.nameKo, d.lineKo, { kickerKo: d.kickerKo, glyph: d.glyph, fanfare: d.fanfare })
//   opts: { durationMs=2500, hold=false, kickerKo, glyph, tierKo, fanfare='drum_trumpet', sound=true, muted,
//           document, AudioContext, audio, hostId, injectFont, onShow, onEnd }
//   헤드리스(Node)에서도 import·호출 모두 안전 — DOM 이 없으면 shown:false no-op, AudioContext 가 있으면 사운드 스케줄만 검증 가능.
// ─────────────────────────────────────────────────────────────────────────────
// · 금지/부작용 없음: 의존성 0(정적 import 0) · THREE 0 · 무작위 난수 0(노이즈 버퍼는 LCG 고정 시드) · Math.random 0.
//   모든 DOM·WebAudio 호출은 try/catch — 배너·사운드 실패가 게임 진행을 막지 않는다.
// ─────────────────────────────────────────────────────────────────────────────
export const MODULE_ID = 'act1_rank_ceremony';
export const MODULE_VERSION = '1.0.0';

export const CEREMONY_DURATION_MS = 2500;
export const CEREMONY_FONT_FAMILY = "'Noto Serif KR', 'Nanum Myeongjo', 'Apple SD Gothic Neo', serif";
export const CEREMONY_FONT_HREF = 'https://fonts.googleapis.com/css2?family=Noto+Serif+KR:wght@600;700;800;900&display=swap';
export const CEREMONY_STYLE_ID = 'rk-ceremony-styles';
export const CEREMONY_FONT_LINK_ID = 'rk-ceremony-font';
export const CEREMONY_HOST_ID = 'rkCeremonyHost';
export const CEREMONY_BANNER_ID = 'rkCeremonyBanner';

export const CEREMONY_COLORS = Object.freeze({
  gold: '#e8c06a', goldHi: '#fff0c4', goldLo: '#9a6c2a', ink: '#f7ead0', inkDim: 'rgba(247,234,208,.72)'
});

export const DEFAULT_KICKER_KO = '왕명 · 서임';
export const DEFAULT_SUBTITLE_KO = '명예로운 서임을 축하합니다';
export const DEFAULT_GLYPH = '👑';
export const DEFAULT_FANFARE = 'drum_trumpet';
export const UNLOCK_EVENTS = Object.freeze(['pointerdown', 'touchstart', 'click', 'keydown']);

/** 직위 이름 → 기본 문장(glyph). 이름이 목록에 없으면 opts.glyph 또는 DEFAULT_GLYPH(👑) 사용. */
export const RANK_GLYPHS_KO = Object.freeze({
  '고향의 청년': '🏕️',
  '수습 순례 기사': '🛡️',
  '남작': '🏰',
  '백작': '👑',
  '백작 · 대성주': '👑',
  '대성주': '👑',
  '왕국의 영웅': '🌟',
  '영웅': '🌟',
  '공작': '👑',
  '공작(부마)': '👑',
  '공작 · 부마': '👑'
});

/* ═══════════════════════════════════════════════════════════════════════════
   안전 헬퍼
   ═══════════════════════════════════════════════════════════════════════════ */
function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function errText(err) {
  if (!err) return '';
  if (typeof err === 'string') return err;
  if (typeof err.message === 'string' && err.message) return err.message;
  if (typeof err.name === 'string' && err.name) return err.name;
  return 'error';
}

function hasOwn(obj, key) { return obj != null && Object.prototype.hasOwnProperty.call(obj, key); }

function positiveNumber(value, fallback) {
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

function cleanText(value) {
  if (value == null) return '';
  return String(value).replace(/\s+/g, ' ').trim();
}

/* ═══════════════════════════════════════════════════════════════════════════
   입력 정규화 — showRankCeremony(rankName, subtitle, opts) → descriptor
   ═══════════════════════════════════════════════════════════════════════════ */
export function normalizeRankCeremony(rankName, subtitle, options = {}) {
  const opt = options && typeof options === 'object' ? options : {};
  const src = rankName && typeof rankName === 'object' ? rankName : null;

  let title = cleanText(src
    ? (hasOwn(src, 'nameKo') ? src.nameKo : hasOwn(src, 'titleKo') ? src.titleKo : hasOwn(src, 'rankName') ? src.rankName : hasOwn(src, 'name') ? src.name : '')
    : rankName);
  if (!title) title = '서임';

  let sub = cleanText(src
    ? (hasOwn(src, 'subtitleKo') ? src.subtitleKo : hasOwn(src, 'subtitle') ? src.subtitle : hasOwn(src, 'lineKo') ? src.lineKo : '')
    : subtitle);
  if (!sub && typeof opt.subtitleKo === 'string') sub = cleanText(opt.subtitleKo);
  if (!sub) sub = DEFAULT_SUBTITLE_KO;

  const kicker = cleanText(
    (src && (hasOwn(src, 'kickerKo') ? src.kickerKo : hasOwn(src, 'kicker') ? src.kicker : ''))
    || opt.kickerKo || opt.kicker || DEFAULT_KICKER_KO
  ) || DEFAULT_KICKER_KO;

  const tier = cleanText((src && (hasOwn(src, 'tierKo') ? src.tierKo : hasOwn(src, 'tier') ? src.tier : '')) || opt.tierKo || opt.tier || '');

  const glyph = cleanText((src && hasOwn(src, 'glyph') ? src.glyph : '') || opt.glyph || RANK_GLYPHS_KO[title] || DEFAULT_GLYPH) || DEFAULT_GLYPH;

  const fanfareRaw = (src && hasOwn(src, 'fanfare') ? src.fanfare : '') || opt.fanfare || DEFAULT_FANFARE;
  const fanfare = hasOwn(FANFARE_PATTERNS, fanfareRaw) ? fanfareRaw : DEFAULT_FANFARE;

  const durationMs = positiveNumber(opt.durationMs, positiveNumber(src && src.durationMs, CEREMONY_DURATION_MS));
  const hold = !!(opt.hold === true || (src && src.hold === true));
  const colors = Object.assign({}, CEREMONY_COLORS, opt.colors && typeof opt.colors === 'object' ? opt.colors : {});

  const ariaLabel = '서임 배너: ' + title + ' — ' + sub;

  return {
    kind: 'rank_ceremony', module: MODULE_ID, version: MODULE_VERSION,
    titleKo: title, subtitleKo: sub, kickerKo: kicker, tierKo: tier, glyph,
    durationMs, hold, fanfare,
    fontFamily: CEREMONY_FONT_FAMILY,
    colors,
    ariaLabel
  };
}

/* ═══════════════════════════════════════════════════════════════════════════
   DOM 마크업 — 2.5초 앤틱골드 명조 서임 배너
   ═══════════════════════════════════════════════════════════════════════════ */
export function buildCeremonyMarkup(descOrRankName, subtitle = '', options = {}) {
  // buildCeremonyMarkup(desc, { hold: true }) 처럼 2번째 인자를 옵션으로 넘기는 호출도 허용
  let sub = subtitle;
  let opts = options;
  if (sub && typeof sub === 'object' && (opts === undefined || opts === null || (typeof opts === 'object' && Object.keys(opts).length === 0))) {
    opts = sub;
    sub = '';
  }
  const desc = descOrRankName && typeof descOrRankName === 'object' && descOrRankName.kind === 'rank_ceremony'
    ? descOrRankName
    : normalizeRankCeremony(descOrRankName, sub, opts);
  const opt = opts && typeof opts === 'object' ? opts : {};
  const hold = !!(desc.hold || opt.hold);
  const cls = 'rk-ceremony is-active' + (hold ? ' is-hold' : '') + (desc.tierKo ? ' rk-ceremony--tier' : '');
  const titleCls = 'rk-ceremony__title' + (desc.titleKo.length > 10 ? ' rk-ceremony__title--long' : '');
  const tierLine = desc.tierKo
    ? '<div class="rk-ceremony__tier">' + escapeHtml(desc.tierKo) + '</div>'
    : '';
  return (
    '<div class="' + cls + '" id="' + CEREMONY_BANNER_ID + '" data-fanfare="' + escapeHtml(desc.fanfare) + '"' +
    ' role="status" aria-live="assertive" aria-label="' + escapeHtml(desc.ariaLabel) + '"' +
    ' style="--rk-gold:' + escapeHtml(desc.colors.gold) + ';--rk-gold-lo:' + escapeHtml(desc.colors.goldLo) + ';--rk-gold-hi:' + escapeHtml(desc.colors.goldHi) + ';--rk-duration:' + desc.durationMs + 'ms">' +
      '<div class="rk-ceremony__veil" aria-hidden="true"></div>' +
      '<div class="rk-ceremony__rays" aria-hidden="true"></div>' +
      '<div class="rk-ceremony__panel">' +
        '<span class="rk-ceremony__corner rk-ceremony__corner--tl" aria-hidden="true"></span>' +
        '<span class="rk-ceremony__corner rk-ceremony__corner--tr" aria-hidden="true"></span>' +
        '<span class="rk-ceremony__corner rk-ceremony__corner--bl" aria-hidden="true"></span>' +
        '<span class="rk-ceremony__corner rk-ceremony__corner--br" aria-hidden="true"></span>' +
        '<div class="rk-ceremony__crest" aria-hidden="true"><span class="rk-ceremony__crest-ring"></span><span class="rk-ceremony__crest-glyph">' + escapeHtml(desc.glyph) + '</span></div>' +
        '<div class="rk-ceremony__rule" aria-hidden="true"><i></i><b>서 임</b><i></i></div>' +
        '<div class="rk-ceremony__kicker">' + escapeHtml(desc.kickerKo) + '</div>' +
        '<h1 class="' + titleCls + '">' + escapeHtml(desc.titleKo) + '</h1>' +
        tierLine +
        '<div class="rk-ceremony__ribbon"><span>' + escapeHtml(desc.subtitleKo) + '</span></div>' +
        '<div class="rk-ceremony__meter" aria-hidden="true"><i></i></div>' +
      '</div>' +
      '<div class="rk-ceremony__foot">' + escapeHtml(Math.round(desc.durationMs / 100) / 10 + '초 · 앤틱골드 명조 서임 배너') + '</div>' +
    '</div>'
  );
}

/** 서임 배너 CSS — 앤틱골드 + Noto Serif KR 명조 · 2.5초 타임라인 · safe-area · reduced-motion. */
export const CEREMONY_CSS = `
.rk-ceremony{position:fixed;inset:0;z-index:10020;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:calc(12px + env(safe-area-inset-top,0px)) calc(14px + env(safe-area-inset-right,0px)) calc(12px + env(safe-area-inset-bottom,0px)) calc(14px + env(safe-area-inset-left,0px));box-sizing:border-box;font-family:"Noto Serif KR","Nanum Myeongjo","Apple SD Gothic Neo",serif;color:#f7ead0;--rk-gold:#e8c06a;--rk-gold-lo:#9a6c2a;--rk-gold-hi:#fff0c4;--rk-duration:2500ms;text-align:center;opacity:0;visibility:hidden;pointer-events:none;overflow:hidden}
.rk-ceremony *{box-sizing:border-box}
.rk-ceremony.is-active{visibility:visible;pointer-events:auto;animation:rk-shell var(--rk-duration) cubic-bezier(.25,.6,.25,1) both}
.rk-ceremony.is-hold{visibility:visible;opacity:1;pointer-events:auto;animation:none}
.rk-ceremony.is-hold,.rk-ceremony.is-hold *{animation:none !important}
.rk-ceremony__veil{position:absolute;inset:0;background:radial-gradient(ellipse 72% 58% at 50% 48%,rgba(126,84,32,.34) 0%,rgba(40,25,11,.86) 40%,rgba(12,8,4,.96) 76%,rgba(4,3,2,.99) 100%)}
.rk-ceremony.is-active:not(.is-hold) .rk-ceremony__veil{animation:rk-veil var(--rk-duration) ease-out both}
.rk-ceremony__rays{position:absolute;left:50%;top:50%;width:140vmax;height:140vmax;margin:-70vmax 0 0 -70vmax;pointer-events:none;opacity:.5;background:repeating-conic-gradient(from 0deg at 50% 50%,rgba(255,224,150,.10) 0deg 3deg,rgba(255,224,150,0) 3deg 12deg);-webkit-mask-image:radial-gradient(circle at 50% 50%,rgba(0,0,0,.9) 0%,rgba(0,0,0,.5) 26%,rgba(0,0,0,0) 58%);mask-image:radial-gradient(circle at 50% 50%,rgba(0,0,0,.9) 0%,rgba(0,0,0,.5) 26%,rgba(0,0,0,0) 58%)}
.rk-ceremony.is-active:not(.is-hold) .rk-ceremony__rays{animation:rk-rays var(--rk-duration) linear both}
.rk-ceremony__panel{position:relative;width:min(860px,92vw);max-height:calc(100% - 44px);padding:clamp(18px,3.2vh,40px) clamp(20px,5vw,62px) clamp(16px,2.8vh,32px);border:1px solid rgba(232,192,106,.55);background:linear-gradient(180deg,rgba(33,21,10,.95),rgba(11,7,4,.96));backdrop-filter:blur(3px);-webkit-backdrop-filter:blur(3px);box-shadow:0 0 0 1px rgba(0,0,0,.7),inset 0 0 0 1px rgba(255,236,190,.08),inset 0 0 60px rgba(232,192,106,.08),0 24px 80px rgba(0,0,0,.65)}
.rk-ceremony__panel::before{content:"";position:absolute;inset:7px;border:1px solid rgba(232,192,106,.24);pointer-events:none}
.rk-ceremony__corner{position:absolute;width:26px;height:26px;border:2px solid var(--rk-gold);filter:drop-shadow(0 0 6px rgba(232,192,106,.55));pointer-events:none}
.rk-ceremony__corner--tl{left:-2px;top:-2px;border-right:0;border-bottom:0}
.rk-ceremony__corner--tr{right:-2px;top:-2px;border-left:0;border-bottom:0}
.rk-ceremony__corner--bl{left:-2px;bottom:-2px;border-right:0;border-top:0}
.rk-ceremony__corner--br{right:-2px;bottom:-2px;border-left:0;border-top:0}
.rk-ceremony__crest{position:relative;width:clamp(52px,7.4vh,74px);height:clamp(52px,7.4vh,74px);margin:0 auto clamp(6px,1.2vh,13px);display:flex;align-items:center;justify-content:center;border-radius:50%;background:radial-gradient(circle at 35% 28%,rgba(255,236,190,.28),rgba(28,18,8,.92) 70%);border:1px solid var(--rk-gold);box-shadow:inset 0 0 0 2px rgba(0,0,0,.55),0 0 26px rgba(232,192,106,.35)}
.rk-ceremony__crest-ring{position:absolute;inset:-7px;border-radius:50%;border:1px solid rgba(232,192,106,.38)}
.rk-ceremony__crest-ring::before{content:"";position:absolute;inset:-5px;border-radius:50%;border:1px dashed rgba(232,192,106,.26)}
.rk-ceremony__crest-glyph{font-size:clamp(26px,3.8vh,36px);line-height:1;filter:drop-shadow(0 2px 8px rgba(232,192,106,.6))}
.rk-ceremony.is-active:not(.is-hold) .rk-ceremony__crest{animation:rk-crest var(--rk-duration) cubic-bezier(.2,.8,.25,1) both}
.rk-ceremony.is-active:not(.is-hold) .rk-ceremony__crest-ring{animation:rk-ring var(--rk-duration) ease-out both}
.rk-ceremony__rule{display:flex;align-items:center;justify-content:center;gap:12px;margin:0 auto clamp(5px,.9vh,9px);width:min(420px,80%);color:var(--rk-gold);font-size:12px;font-weight:700;letter-spacing:.5em;text-indent:.5em}
.rk-ceremony__rule i{flex:1;height:1px;background:linear-gradient(90deg,rgba(232,192,106,0),rgba(232,192,106,.85),rgba(232,192,106,0))}
.rk-ceremony__rule b{font-weight:700;white-space:nowrap;text-shadow:0 0 10px rgba(232,192,106,.6)}
.rk-ceremony.is-active:not(.is-hold) .rk-ceremony__rule{animation:rk-rule var(--rk-duration) cubic-bezier(.2,.7,.2,1) both}
.rk-ceremony__kicker{font-size:clamp(11px,1.6vh,13px);font-weight:600;letter-spacing:.42em;text-indent:.42em;color:rgba(247,234,208,.78);margin-bottom:clamp(4px,.9vh,9px)}
.rk-ceremony.is-active:not(.is-hold) .rk-ceremony__kicker{animation:rk-kicker var(--rk-duration) ease-out both}
.rk-ceremony__title{margin:0 0 clamp(8px,1.5vh,14px);font-size:clamp(32px,6.2vh,58px);font-weight:900;line-height:1.12;letter-spacing:.06em;word-break:keep-all;background:linear-gradient(100deg,#f4dda6 0%,#fff6dc 16%,var(--rk-gold) 38%,#fff0c4 52%,#d9a84e 70%,#fff0c4 84%,var(--rk-gold) 100%);background-size:220% 100%;-webkit-background-clip:text;background-clip:text;color:transparent;filter:drop-shadow(0 2px 2px rgba(0,0,0,.75)) drop-shadow(0 0 22px rgba(232,192,106,.35))}
.rk-ceremony__title--long{font-size:clamp(22px,4.4vh,42px);letter-spacing:.04em;line-height:1.2}
.rk-ceremony.is-active:not(.is-hold) .rk-ceremony__title{animation:rk-title var(--rk-duration) cubic-bezier(.2,.75,.25,1) both,rk-shimmer var(--rk-duration) linear both}
.rk-ceremony__tier{display:block;width:max-content;max-width:90%;margin:0 auto clamp(6px,1vh,10px);padding:2px 14px;border:1px solid rgba(232,192,106,.5);border-radius:999px;font-size:clamp(11px,1.6vh,13px);font-weight:700;letter-spacing:.2em;color:var(--rk-gold-hi);background:rgba(40,25,11,.7);word-break:keep-all}
.rk-ceremony__ribbon{display:inline-block;margin:0 auto clamp(8px,1.4vh,12px);padding:7px 30px;position:relative;background:linear-gradient(180deg,#f6dc9a 0%,#dcae55 55%,#a87830 100%);color:#2a1a08;font-size:clamp(13px,1.95vh,16px);font-weight:800;letter-spacing:.06em;box-shadow:0 4px 14px rgba(0,0,0,.5),inset 0 1px 0 rgba(255,255,255,.45),inset 0 -1px 0 rgba(0,0,0,.35);clip-path:polygon(14px 0,calc(100% - 14px) 0,100% 50%,calc(100% - 14px) 100%,14px 100%,0 50%)}
.rk-ceremony.is-active:not(.is-hold) .rk-ceremony__ribbon{animation:rk-ribbon var(--rk-duration) cubic-bezier(.2,.8,.25,1) both}
.rk-ceremony__meter{width:min(300px,60%);height:2px;margin:clamp(8px,1.5vh,14px) auto 0;background:rgba(232,192,106,.16);overflow:hidden}
.rk-ceremony__meter i{display:block;height:100%;width:100%;transform-origin:left center;background:linear-gradient(90deg,var(--rk-gold-lo),var(--rk-gold),var(--rk-gold-hi));box-shadow:0 0 8px rgba(232,192,106,.7)}
.rk-ceremony.is-active:not(.is-hold) .rk-ceremony__meter i{animation:rk-meter var(--rk-duration) linear both}
.rk-ceremony__foot{position:relative;margin-top:clamp(8px,1.5vh,14px);font-size:10.5px;letter-spacing:.22em;color:rgba(247,234,208,.5);font-weight:600}
@keyframes rk-shell{0%{opacity:0}9%{opacity:1}87%{opacity:1}100%{opacity:0}}
@keyframes rk-veil{0%{opacity:0}10%{opacity:1}100%{opacity:1}}
@keyframes rk-rays{0%{transform:rotate(-8deg) scale(.94);opacity:0}14%{opacity:.5}100%{transform:rotate(10deg) scale(1.05);opacity:.55}}
@keyframes rk-crest{0%{opacity:0;transform:translateY(16px) scale(.45)}24%{opacity:1;transform:translateY(0) scale(1.1)}32%{transform:translateY(0) scale(1)}100%{opacity:1;transform:translateY(0) scale(1)}}
@keyframes rk-ring{0%{opacity:0;transform:scale(.5) rotate(0deg)}26%{opacity:1;transform:scale(1) rotate(30deg)}100%{opacity:.9;transform:scale(1) rotate(70deg)}}
@keyframes rk-rule{0%{opacity:0;transform:scaleX(.15)}26%{opacity:1;transform:scaleX(1)}100%{opacity:1;transform:scaleX(1)}}
@keyframes rk-kicker{0%,10%{opacity:0;transform:translateY(10px)}28%{opacity:1;transform:translateY(0)}100%{opacity:1;transform:translateY(0)}}
@keyframes rk-title{0%,16%{opacity:0;transform:translateY(20px) scale(.92);letter-spacing:.22em}40%{opacity:1;transform:translateY(0) scale(1);letter-spacing:.06em}100%{opacity:1;transform:translateY(0) scale(1);letter-spacing:.06em}}
@keyframes rk-shimmer{0%{background-position:140% 50%}100%{background-position:-40% 50%}}
@keyframes rk-ribbon{0%,30%{opacity:0;transform:scaleX(.55)}46%{opacity:1;transform:scaleX(1)}100%{opacity:1;transform:scaleX(1)}}
@keyframes rk-meter{0%{transform:scaleX(0)}100%{transform:scaleX(1)}}
@media (prefers-reduced-motion: reduce){
  .rk-ceremony.is-active:not(.is-hold){animation:rk-shell-reduced var(--rk-duration) linear both}
  .rk-ceremony.is-active:not(.is-hold) *{animation:none !important}
  .rk-ceremony.is-active:not(.is-hold) .rk-ceremony__meter i{animation:rk-meter var(--rk-duration) linear both !important}
}
@keyframes rk-shell-reduced{0%{opacity:0}8%{opacity:1}90%{opacity:1}100%{opacity:0}}
`;

/* ═══════════════════════════════════════════════════════════════════════════
   0원 Web Audio 북/나팔 팡파르 패턴 — 2.5초 안에 끝난다(결정적 · 난수 0)
   ═══════════════════════════════════════════════════════════════════════════ */
export const FANFARE_PATTERNS = Object.freeze({
  // 기본: 북 5타 롤 → 나팔 아르페지오(D4–F#4–A4–D5–F#5) — 남작·백작 등 기본 서임
  drum_trumpet: Object.freeze({
    drums: Object.freeze([
      Object.freeze({ at: 0.00, gain: 0.50, pitch: 112 }),
      Object.freeze({ at: 0.09, gain: 0.44, pitch: 108 }),
      Object.freeze({ at: 0.18, gain: 0.40, pitch: 104 }),
      Object.freeze({ at: 0.27, gain: 0.36, pitch: 100 }),
      Object.freeze({ at: 0.38, gain: 0.50, pitch: 92 })
    ]),
    notes: Object.freeze([
      Object.freeze({ at: 0.08, freq: 293.66, dur: 0.30, type: 'sawtooth', gain: 0.09 }),
      Object.freeze({ at: 0.40, freq: 369.99, dur: 0.30, type: 'sawtooth', gain: 0.09 }),
      Object.freeze({ at: 0.72, freq: 440.00, dur: 0.32, type: 'sawtooth', gain: 0.10 }),
      Object.freeze({ at: 1.04, freq: 587.33, dur: 0.42, type: 'sawtooth', gain: 0.11 }),
      Object.freeze({ at: 1.48, freq: 739.99, dur: 0.85, type: 'sawtooth', gain: 0.12 })
    ]),
    bell: false
  }),
  // 수습 순례 기사 — 짧은 나팔 2음
  trumpet_two: Object.freeze({
    drums: Object.freeze([Object.freeze({ at: 0.00, gain: 0.42, pitch: 108 })]),
    notes: Object.freeze([
      Object.freeze({ at: 0.06, freq: 329.63, dur: 0.28, type: 'sawtooth', gain: 0.09 }),
      Object.freeze({ at: 0.36, freq: 440.00, dur: 0.28, type: 'sawtooth', gain: 0.09 }),
      Object.freeze({ at: 0.66, freq: 554.37, dur: 0.72, type: 'sawtooth', gain: 0.11 })
    ]),
    bell: false
  }),
  // 고향의 청년 — 담백한 뿔나팔 한 번
  horn_single: Object.freeze({
    drums: Object.freeze([]),
    notes: Object.freeze([
      Object.freeze({ at: 0.06, freq: 293.66, dur: 0.75, type: 'triangle', gain: 0.12 }),
      Object.freeze({ at: 0.50, freq: 440.00, dur: 0.90, type: 'triangle', gain: 0.10 })
    ]),
    bell: false
  }),
  // 왕국의 영웅 → 공작 — 북 5타 + 긴 팡파르 + 종소리
  royal: Object.freeze({
    drums: Object.freeze([
      Object.freeze({ at: 0.00, gain: 0.50, pitch: 112 }),
      Object.freeze({ at: 0.08, gain: 0.46, pitch: 108 }),
      Object.freeze({ at: 0.16, gain: 0.42, pitch: 104 }),
      Object.freeze({ at: 0.24, gain: 0.38, pitch: 100 }),
      Object.freeze({ at: 0.40, gain: 0.52, pitch: 90 })
    ]),
    notes: Object.freeze([
      Object.freeze({ at: 0.05, freq: 293.66, dur: 0.40, type: 'triangle', gain: 0.13 }),
      Object.freeze({ at: 0.48, freq: 440.00, dur: 0.40, type: 'triangle', gain: 0.13 }),
      Object.freeze({ at: 0.90, freq: 587.33, dur: 0.40, type: 'triangle', gain: 0.14 }),
      Object.freeze({ at: 1.32, freq: 739.99, dur: 0.42, type: 'triangle', gain: 0.14 }),
      Object.freeze({ at: 1.76, freq: 880.00, dur: 0.70, type: 'sawtooth', gain: 0.12 })
    ]),
    bell: true
  })
});

export const FANFARE_KINDS = Object.freeze(Object.keys(FANFARE_PATTERNS));

/* ═══════════════════════════════════════════════════════════════════════════
   Web Audio 합성 — createCeremonyAudio(opts)
   · iOS 첫 터치 언락: 첫 pointerdown/touchstart/click/keydown 에서
     ctx.resume() + 무음 버퍼 1샘플 재생 → 잠금 해제(unlocked=true)
   ═══════════════════════════════════════════════════════════════════════════ */
export function createCeremonyAudio(options = {}) {
  const opt = options && typeof options === 'object' ? options : {};
  let enabled = opt.enabled !== false;
  const volume = Number.isFinite(opt.volume) && opt.volume >= 0 && opt.volume <= 1 ? opt.volume : 0.5;
  const Ctor = opt.AudioContext
    || (typeof globalThis !== 'undefined' ? (globalThis.AudioContext || globalThis.webkitAudioContext) : null)
    || null;
  const doc = opt.document || null;
  const setT = typeof opt.setTimeout === 'function' ? opt.setTimeout : (typeof setTimeout === 'function' ? setTimeout : null);

  let ctx = null;
  let master = null;
  let noiseBuf = null;
  let unlocked = false;
  let unlockedBy = null;
  let lastPlay = null;
  let playCount = 0;
  let bound = false;
  let boundDoc = null;
  let listenersOn = false;

  function emit(kind, payload) {
    try {
      if (kind === 'unlock' && typeof opt.onUnlock === 'function') opt.onUnlock(payload);
      else if (kind === 'play' && typeof opt.onPlay === 'function') opt.onPlay(payload);
    } catch (e) { /* noop */ }
  }

  function ensureCtx() {
    if (!Ctor || typeof Ctor !== 'function') return null;
    try {
      if (!ctx) {
        ctx = new Ctor();
        if (typeof ctx.createGain === 'function') {
          master = ctx.createGain();
          if (master && master.gain) master.gain.value = volume;
          if (typeof master.connect === 'function') master.connect(ctx.destination);
        }
      }
      return ctx;
    } catch (e) {
      ctx = null; master = null;
      return null;
    }
  }

  function noiseBuffer(c) {
    if (noiseBuf) return noiseBuf;
    if (typeof c.createBuffer !== 'function') return null;
    const rate = Number.isFinite(c.sampleRate) && c.sampleRate > 0 ? c.sampleRate : 22050;
    const len = Math.max(1, Math.floor(rate * 0.3));
    const buf = c.createBuffer(1, len, rate);
    if (!buf || typeof buf.getChannelData !== 'function') return null;
    const data = buf.getChannelData(0);
    if (!data) return null;
    let s = 0x1234567;
    for (let i = 0; i < len; i++) {
      s = (s * 1664525 + 1013904223) >>> 0;
      data[i] = (s / 4294967296) * 2 - 1;
    }
    noiseBuf = buf;
    return buf;
  }

  function safeTone(c, out, when, freq, dur, type, peak) {
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type || 'triangle';
    if (osc.frequency && typeof osc.frequency.setValueAtTime === 'function') osc.frequency.setValueAtTime(freq, when);
    if (g.gain) {
      if (typeof g.gain.setValueAtTime === 'function') g.gain.setValueAtTime(0.0001, when);
      if (typeof g.gain.exponentialRampToValueAtTime === 'function') {
        g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak || 0.12), when + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
      } else if (typeof g.gain.setValueAtTime === 'function') {
        g.gain.setValueAtTime(Math.max(0.0002, peak || 0.12), when);
      }
    }
    osc.connect(g);
    g.connect(out);
    osc.start(when);
    osc.stop(when + dur + 0.03);
  }

  function safeDrum(c, out, when, gain, pitch) {
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = 'sine';
    if (osc.frequency) {
      if (typeof osc.frequency.setValueAtTime === 'function') osc.frequency.setValueAtTime(pitch, when);
      if (typeof osc.frequency.exponentialRampToValueAtTime === 'function') osc.frequency.exponentialRampToValueAtTime(pitch * 0.42, when + 0.16);
    }
    if (g.gain) {
      if (typeof g.gain.setValueAtTime === 'function') g.gain.setValueAtTime(gain, when);
      if (typeof g.gain.exponentialRampToValueAtTime === 'function') g.gain.exponentialRampToValueAtTime(0.0001, when + 0.22);
    }
    osc.connect(g);
    g.connect(out);
    osc.start(when);
    osc.stop(when + 0.25);
    // 스네어감 노이즈 레이어(실패해도 북 소리만 남기고 계속)
    try {
      if (typeof c.createBufferSource === 'function') {
        const buf = noiseBuffer(c);
        if (buf) {
          const src = c.createBufferSource();
          src.buffer = buf;
          const ng = c.createGain();
          if (ng.gain && typeof ng.gain.setValueAtTime === 'function') {
            ng.gain.setValueAtTime(gain * 0.35, when);
            if (typeof ng.gain.exponentialRampToValueAtTime === 'function') ng.gain.exponentialRampToValueAtTime(0.0001, when + 0.09);
          }
          src.connect(ng);
          ng.connect(out);
          src.start(when);
          src.stop(when + 0.1);
        }
      }
    } catch (e) { /* 노이즈 레이어는 선택 */ }
  }

  /** iOS 첫 터치 언락 — 사용자 제스처 안에서 호출하면 AudioContext 잠금이 풀린다. */
  function unlock(trigger = 'manual') {
    const c = ensureCtx();
    if (!c) return { ok: false, reason: 'no-audio-context', unlocked: false };
    let resumed = false;
    try {
      if (c.state === 'suspended' && typeof c.resume === 'function') {
        resumed = true;
        const r = c.resume();
        if (r && typeof r.catch === 'function') r.catch(() => {});
      }
    } catch (e) { /* resume 실패해도 아래 무음 버퍼로 재시도 */ }
    // iOS Safari: 무음 1샘플 버퍼를 실제로 재생해야 다음 재생이 허용된다
    try {
      if (typeof c.createBuffer === 'function' && typeof c.createBufferSource === 'function') {
        const rate = Number.isFinite(c.sampleRate) && c.sampleRate > 0 ? c.sampleRate : 22050;
        const b = c.createBuffer(1, 1, rate);
        const s = c.createBufferSource();
        s.buffer = b;
        if (typeof s.connect === 'function') s.connect(c.destination);
        s.start(0);
      }
    } catch (e) { /* 무음 버퍼 실패는 치명적이지 않다 */ }
    unlocked = true;
    unlockedBy = trigger;
    const payload = { ok: true, unlocked: true, trigger, resumed, state: typeof c.state === 'string' ? c.state : 'unknown' };
    emit('unlock', payload);
    detachUnlockListeners();
    return payload;
  }

  function onGesture(ev) {
    const type = (ev && ev.type) || 'gesture';
    unlock(type);
  }

  function attachUnlockListeners(targetDoc) {
    if (listenersOn || !targetDoc || typeof targetDoc.addEventListener !== 'function') return false;
    for (let i = 0; i < UNLOCK_EVENTS.length; i++) {
      try { targetDoc.addEventListener(UNLOCK_EVENTS[i], onGesture, { capture: true, passive: true, once: true }); } catch (e) {
        try { targetDoc.addEventListener(UNLOCK_EVENTS[i], onGesture, true); } catch (e2) { /* noop */ }
      }
    }
    listenersOn = true;
    boundDoc = targetDoc;
    return true;
  }

  function detachUnlockListeners() {
    if (!listenersOn || !boundDoc || typeof boundDoc.removeEventListener !== 'function') { listenersOn = false; return; }
    for (let i = 0; i < UNLOCK_EVENTS.length; i++) {
      try { boundDoc.removeEventListener(UNLOCK_EVENTS[i], onGesture, { capture: true }); } catch (e) {
        try { boundDoc.removeEventListener(UNLOCK_EVENTS[i], onGesture, true); } catch (e2) { /* noop */ }
      }
    }
    listenersOn = false;
  }

  /** 첫 터치 언락 리스너 설치(iOS 안전). autoUnlock 기본 true 로 createCeremonyAudio 가 자동 설치한다. */
  function bindUnlock(targetDoc) {
    if (bound) return true;
    const d = targetDoc || doc;
    if (!d) return false;
    bound = attachUnlockListeners(d) || false;
    return bound;
  }

  /** 팡파르 재생 — 북 롤 → 나팔 → (옵션) 종소리. 언제나 결과 객체 반환(throw 없음). */
  function play(kind = DEFAULT_FANFARE) {
    if (!enabled) return { played: false, reason: 'disabled', kind };
    const key = hasOwn(FANFARE_PATTERNS, kind) ? kind : null;
    if (!key) return { played: false, reason: 'unknown-kind', kind };
    const pattern = FANFARE_PATTERNS[key];
    const c = ensureCtx();
    if (!c) return { played: false, reason: 'no-audio-context', kind: key };
    try {
      if (c.state === 'suspended' && typeof c.resume === 'function') {
        const r = c.resume();
        if (r && typeof r.catch === 'function') r.catch(() => {});
      }
      const out = master || c.destination;
      const t0 = (Number.isFinite(c.currentTime) ? c.currentTime : 0) + 0.02;
      for (let i = 0; i < pattern.drums.length; i++) {
        const d = pattern.drums[i];
        safeDrum(c, out, t0 + d.at, d.gain, d.pitch);
      }
      for (let i = 0; i < pattern.notes.length; i++) {
        const n = pattern.notes[i];
        safeTone(c, out, t0 + n.at, n.freq, n.dur, n.type, n.gain);
      }
      if (pattern.bell) {
        safeTone(c, out, t0 + 0.02, 1174.66, 1.6, 'sine', 0.08);
        safeTone(c, out, t0 + 0.02, 1760.00, 1.4, 'sine', 0.05);
      }
      playCount += 1;
      lastPlay = {
        played: true, kind: key, at: t0, count: playCount,
        drums: pattern.drums.length, notes: pattern.notes.length, bell: !!pattern.bell,
        unlocked, unlockedBy
      };
      emit('play', lastPlay);
      return Object.assign({}, lastPlay);
    } catch (err) {
      return { played: false, reason: 'threw', error: errText(err), kind: key };
    }
  }

  function stop() {
    try { if (ctx && typeof ctx.close === 'function') ctx.close(); } catch (e) { /* noop */ }
    ctx = null; master = null; noiseBuf = null;
  }

  function destroy() {
    detachUnlockListeners();
    stop();
    bound = false;
  }

  const api = {
    available: !!(Ctor && typeof Ctor === 'function'),
    unlock,
    play,
    stop,
    destroy,
    dispose: destroy,
    bindUnlock,
    detachUnlock: detachUnlockListeners,
    setEnabled(value) { enabled = !!value; return enabled; },
    isEnabled() { return enabled; },
    isUnlocked() { return unlocked; },
    getUnlockedBy() { return unlockedBy; },
    getState() {
      return {
        available: api.available, enabled, volume, unlocked, unlockedBy,
        hasContext: !!ctx, state: ctx && typeof ctx.state === 'string' ? ctx.state : null,
        listening: listenersOn, playCount, lastPlay
      };
    }
  };

  if (opt.autoUnlock !== false && doc) bindUnlock(doc);
  return api;
}

/* ═══════════════════════════════════════════════════════════════════════════
   모듈 기본 오디오(공유) + 배너 상태
   ═══════════════════════════════════════════════════════════════════════════ */
let defaultAudio = null;
let defaultAudioDoc = null;

function getDefaultAudio(doc) {
  if (defaultAudio && defaultAudioDoc === doc) return defaultAudio;
  if (defaultAudio && typeof defaultAudio.destroy === 'function') {
    try { defaultAudio.destroy(); } catch (e) { /* noop */ }
  }
  defaultAudio = createCeremonyAudio({ document: doc });
  defaultAudioDoc = doc;
  return defaultAudio;
}

/** 편의: 모듈 기본 오디오로 팡파르 1회 재생. */
export function playCeremonyFanfare(kind = DEFAULT_FANFARE, options = {}) {
  const opt = options && typeof options === 'object' ? options : {};
  const doc = opt.document || (typeof document !== 'undefined' ? document : null);
  const audio = opt.audio || getDefaultAudio(doc);
  return audio.play(kind);
}

/** 편의: 첫 터치 언락 리스너를 미리 설치(iOS Safari 대비). 본편 로드 직후 1회 호출 권장. */
export function installCeremonyAudioUnlock(options = {}) {
  const opt = options && typeof options === 'object' ? options : {};
  const doc = opt.document || (typeof document !== 'undefined' ? document : null);
  const audio = opt.audio || getDefaultAudio(doc);
  return audio.bindUnlock(doc);
}

const bannerState = {
  doc: null,
  host: null,
  el: null,
  timer: null,
  clearFn: null,
  active: false,
  current: null,
  opts: null,
  lastAudio: null
};

function ensureStyle(doc, opt) {
  if (opt.injectStyle === false) return;
  try {
    if (typeof doc.getElementById === 'function' && doc.getElementById(CEREMONY_STYLE_ID)) return;
    const st = doc.createElement('style');
    st.id = CEREMONY_STYLE_ID;
    st.textContent = CEREMONY_CSS;
    const root = doc.head || doc.documentElement || doc.body;
    if (root && typeof root.appendChild === 'function') root.appendChild(st);
  } catch (e) { /* 스타일 주입 실패는 배너 기능 자체를 막지 않는다 */ }
}

function ensureFont(doc, opt) {
  if (opt.injectFont === false) return;
  try {
    if (typeof doc.getElementById === 'function' && doc.getElementById(CEREMONY_FONT_LINK_ID)) return;
    const link = doc.createElement('link');
    link.id = CEREMONY_FONT_LINK_ID;
    link.setAttribute('rel', 'stylesheet');
    link.setAttribute('href', CEREMONY_FONT_HREF);
    const root = doc.head || doc.documentElement || doc.body;
    if (root && typeof root.appendChild === 'function') root.appendChild(link);
  } catch (e) { /* 폰트 링크 실패 시 시스템 명조 폴백 */ }
}

function ensureHost(doc, hostId) {
  try {
    if (bannerState.host && bannerState.doc === doc && bannerState.host.parentNode) return bannerState.host;
    const id = typeof hostId === 'string' && hostId ? hostId : CEREMONY_HOST_ID;
    let h = typeof doc.getElementById === 'function' ? doc.getElementById(id) : null;
    if (!h) {
      h = doc.createElement('div');
      h.id = id;
      h.setAttribute('data-rk-host', '1');
      const body = doc.body || doc.documentElement;
      if (body && typeof body.appendChild === 'function') body.appendChild(h);
    }
    bannerState.doc = doc;
    bannerState.host = h;
    return h;
  } catch (e) { return null; }
}

function clearBannerTimer() {
  if (bannerState.timer && bannerState.clearFn) {
    try { bannerState.clearFn(bannerState.timer); } catch (e) { /* noop */ }
  }
  bannerState.timer = null;
}

function hideInternal() {
  clearBannerTimer();
  bannerState.active = false;
  if (bannerState.el) {
    try { bannerState.el.classList.remove('is-active'); bannerState.el.classList.remove('is-hold'); } catch (e) { /* noop */ }
  }
  if (bannerState.host) {
    try { bannerState.host.innerHTML = ''; } catch (e) { /* noop */ }
  }
  bannerState.el = null;
}

/**
 * 서임 배너 표시 — 2.5초(기본) 앤틱골드 명조 배너 + 북/나팔 팡파르.
 * @param {string|object} rankName  직위 이름(예: '남작') 또는 { nameKo, subtitleKo, ... } 객체
 * @param {string} [subtitle]        부제(예: '목책 주둔지의 성주')
 * @param {object} [options]        { durationMs, hold, kickerKo, glyph, tierKo, fanfare, sound, muted, document, AudioContext, audio, onShow, onEnd }
 * @returns {{descriptor:object, shown:boolean, hold:boolean, durationMs:number, element:any, audioPlayed:boolean, audio:any, hide:Function, isActive:Function}}
 */
export function showRankCeremony(rankName, subtitle, options = {}) {
  const opt = options && typeof options === 'object' ? options : {};
  const desc = normalizeRankCeremony(rankName, subtitle, opt);
  const doc = opt.document || (typeof document !== 'undefined' ? document : null);
  const sound = opt.sound !== false && opt.muted !== true;
  const setT = typeof opt.setTimeout === 'function' ? opt.setTimeout : (typeof setTimeout === 'function' ? setTimeout : null);
  const clearT = typeof opt.clearTimeout === 'function' ? opt.clearTimeout : (typeof clearTimeout === 'function' ? clearTimeout : null);

  let audioResult = null;
  if (sound) {
    const audio = opt.audio || getDefaultAudio(doc);
    if (audio && typeof audio.play === 'function') {
      try { audioResult = audio.play(desc.fanfare); } catch (e) { audioResult = { played: false, reason: 'threw', error: errText(e) }; }
    }
  }
  const audioPlayed = !!(audioResult && audioResult.played);
  bannerState.lastAudio = audioResult;

  if (!doc || typeof doc.createElement !== 'function') {
    // 헤드리스 — DOM 없이 descriptor·사운드 결과만 반환
    const res = {
      descriptor: desc, shown: false, hold: desc.hold, durationMs: desc.durationMs,
      element: null, audioPlayed, audio: audioResult,
      hide() {}, isActive() { return false; }
    };
    if (typeof opt.onShow === 'function') { try { opt.onShow(desc); } catch (e) { /* noop */ } }
    return res;
  }

  ensureStyle(doc, opt);
  ensureFont(doc, opt);
  const host = ensureHost(doc, opt.hostId);

  // 연속 호출 시 이전 배너/타이머 정리 후 새로 표시
  clearBannerTimer();
  if (host) {
    try { host.innerHTML = buildCeremonyMarkup(desc, { hold: desc.hold }); } catch (e) { /* noop */ }
  }
  const el = (host && host.firstElementChild) || null;
  bannerState.el = el;
  bannerState.active = true;
  bannerState.current = desc;
  bannerState.opts = opt;
  bannerState.clearFn = clearT;

  if (el && !desc.hold) {
    try { el.classList.add('is-active'); } catch (e) { /* noop */ }
  }
  if (typeof opt.onShow === 'function') { try { opt.onShow(desc); } catch (e) { /* noop */ } }

  if (!desc.hold && setT) {
    bannerState.timer = setT(() => {
      bannerState.timer = null;
      const finished = bannerState.current;
      hideInternal();
      if (typeof opt.onEnd === 'function') { try { opt.onEnd(finished); } catch (e) { /* noop */ } }
    }, desc.durationMs);
  }

  return {
    descriptor: desc,
    shown: !!el,
    hold: desc.hold,
    durationMs: desc.durationMs,
    element: el,
    audioPlayed,
    audio: audioResult,
    hide() { hideInternal(); },
    isActive() { return bannerState.active && bannerState.current === desc; }
  };
}

/** 현재 표시 중인 서임 배너를 즉시 숨긴다(타이머·DOM 정리). */
export function hideRankCeremony() {
  hideInternal();
  bannerState.current = null;
}

export function isCeremonyActive() { return bannerState.active; }
export function getActiveCeremony() { return bannerState.current; }
export function getLastCeremonyAudio() { return bannerState.lastAudio; }

/** 모듈 기본 오디오 상태(디버그·QA용). */
export function getCeremonyAudioState() {
  return defaultAudio ? defaultAudio.getState() : { available: false, enabled: true, unlocked: false, hasContext: false };
}

export default showRankCeremony;
