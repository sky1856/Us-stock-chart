// skill_icons.js — 《다크 솔트》 스킬별 고유 SVG 아이콘 (v4.4·디아블로 이모탈/미르2 레퍼런스)
// 이전에는 PNG 9종(assets/skills/*.png)을 여러 스킬이 돌려 써서 같은 모양이 중복됐다.
// 여기서는 기본 공격·4직업×4스킬(16종)·체력/마나 물약·회피 — 총 20종을 각각 다른 심볼로 정의한다.
// 순수 모듈(DOM 없음, Math.random 없음) — 문자열 마크업만 돌려준다. 가정(內) 검증은 qa/dungeon_tests.js.
'use strict';

/* 공통 외곽선: 어두운 베벨 버튼 위에서도 실루엣이 또렷하도록 모든 도형에 어두운 스트로크를 깔아 준다. */
const SVG_OPEN = '<svg class="dg-skill-svg" viewBox="0 0 64 64" aria-hidden="true" focusable="false" stroke="#090a0e" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round" paint-order="stroke">';

/* 팔레트(외곽선·그라데이션 id 없이 겹색으로 입체감) */
const C = {
  steel: '#dfe8f2', steelMid: '#a9b8c9', steelDark: '#5c6a7c',
  gold: '#f4c95e', goldDeep: '#a8761f', wood: '#6e4a24',
  ember: '#ff8a2a', emberBright: '#ffe0a0', emberDeep: '#a8320c',
  blood: '#e83a2a', bloodDeep: '#7a120c', bloodBright: '#ff9a86',
  arcane: '#8f8cff', arcaneBright: '#e2e0ff', arcaneDeep: '#3a2a98',
  shadow: '#b07aff', shadowBright: '#e6d2ff', shadowDeep: '#3c1a78',
  nature: '#8fe06a', natureBright: '#dcffb8', natureDeep: '#2c6a2c',
  frost: '#8fe8e0', frostBright: '#e0fffc', frostDeep: '#1c6a78',
  blue: '#5a8cff', blueBright: '#cfe0ff', blueDeep: '#1a3a9a',
  bone: '#efe6cf', dark: '#16110c',
};

const wrap = (inner) => SVG_OPEN + inner + '</svg>';

const ICONS = {
  /* ── 기본 공격: 대각 대검 + 베기 궤적 ── */
  attack: wrap(
    `<path d="M9 55C15 33 30 17 55 8C50 23 40 38 24 51Z" fill="${C.ember}"/>` +
    `<path d="M17 47C22 33 31 23 46 15C40 26 33 36 22 45Z" fill="${C.emberBright}" stroke="none"/>` +
    `<path d="M24 45L51 14L58 10L57 17L29 49Z" fill="${C.steel}"/>` +
    `<path d="M29 43L53 16" fill="none" stroke="#ffffff" stroke-width="1.8"/>` +
    `<path d="M20 36L24 32L35 43L31 47Z" fill="${C.gold}"/>` +
    `<path d="M14 47L21 41L26 47L19 53Z" fill="${C.wood}"/>` +
    `<circle cx="16.5" cy="50.5" r="3.2" fill="${C.gold}"/>` +
    `<path d="M57 6l2 4 4 2-4 2-2 4-2-4-4-2 4-2z" fill="#fff6d8" stroke="none"/>`
  ),

  /* ── 전사 1: 화염 회전 베기 ── */
  whirlwind: wrap(
    `<circle cx="32" cy="32" r="23" fill="none" stroke="${C.emberDeep}" stroke-width="9"/>` +
    `<circle cx="32" cy="32" r="23" fill="none" stroke="${C.ember}" stroke-width="6.5" stroke-dasharray="26 9"/>` +
    `<circle cx="32" cy="32" r="14" fill="none" stroke="${C.emberBright}" stroke-width="4.5" stroke-dasharray="15 9"/>` +
    `<path d="M32 20L40 32L32 44L24 32Z" fill="${C.steel}"/>` +
    `<path d="M32 23V41" fill="none" stroke="#ffffff" stroke-width="1.6" stroke-dasharray="0"/>` +
    `<path d="M52 12l3 6-6-1zM12 52l-3-6 6 1z" fill="${C.emberBright}"/>`
  ),

  /* ── 전사 2: 지옥불 강타(내리찍기) ── */
  smash: wrap(
    `<path d="M32 5L43 19L41 41L23 41L21 19Z" fill="${C.steel}"/>` +
    `<path d="M32 10V38" fill="none" stroke="#ffffff" stroke-width="2"/>` +
    `<path d="M19 19H45V25H19Z" fill="${C.gold}"/>` +
    `<path d="M32 41L24 52H40Z" fill="${C.emberBright}"/>` +
    `<path d="M32 44L22 58L30 55L32 60L34 55L42 58Z" fill="${C.ember}"/>` +
    `<path d="M10 55l9-3-4 7zM54 55l-9-3 4 7zM16 44l7 3-7 3zM48 44l-7 3 7 3z" fill="${C.emberDeep}"/>` +
    `<path d="M7 34l7 2M57 34l-7 2" fill="none" stroke="${C.gold}" stroke-width="3"/>`
  ),

  /* ── 전사 3: 돌진 방패 ── */
  charge: wrap(
    `<path d="M25 7L41 11V30C41 42 33 51 25 55C17 51 9 42 9 30V11Z" fill="${C.blue}"/>` +
    `<path d="M25 12L37 15V30C37 39 31 46 25 49C19 46 13 39 13 30V15Z" fill="${C.blueDeep}"/>` +
    `<path d="M25 16V46M14 27H36" fill="none" stroke="${C.blueBright}" stroke-width="3"/>` +
    `<path d="M43 21L52 32L43 43" fill="none" stroke="${C.gold}" stroke-width="6"/>` +
    `<path d="M53 24L60 32L53 40" fill="none" stroke="${C.emberBright}" stroke-width="4.5"/>`
  ),

  /* ── 전사 4: 피의 함성(심연 방벽) ── */
  roar: wrap(
    `<path d="M22 19C14 15 10 9 10 4C18 6 25 11 29 17Z" fill="${C.gold}"/>` +
    `<path d="M42 19C50 15 54 9 54 4C46 6 39 11 35 17Z" fill="${C.gold}"/>` +
    `<path d="M20 20C20 13 26 8 32 8C38 8 44 13 44 20V36H20Z" fill="${C.steelDark}"/>` +
    `<path d="M23 24H41V30H23Z" fill="${C.blood}"/>` +
    `<path d="M26 32H38L35 40H29Z" fill="${C.dark}"/>` +
    `<path d="M27 35h10M29 38h6" fill="none" stroke="${C.bloodBright}" stroke-width="2"/>` +
    `<path d="M48 24C55 28 55 36 48 40" fill="none" stroke="${C.bloodBright}" stroke-width="3.6"/>` +
    `<path d="M53 18C62 26 62 38 53 46" fill="none" stroke="${C.ember}" stroke-width="3"/>`
  ),

  /* ── 마법사 1: 운석 낙하 ── */
  meteor: wrap(
    `<path d="M60 4C51 6 43 13 36 22L43 27C48 20 54 13 62 9Z" fill="${C.ember}"/>` +
    `<path d="M54 9C47 13 42 19 38 27" fill="none" stroke="${C.emberBright}" stroke-width="3.2"/>` +
    `<path d="M15 33L26 24L39 28L43 39L35 50L21 51L13 42Z" fill="#6c4a38"/>` +
    `<path d="M26 24L31 35L24 51M31 35L43 39" fill="none" stroke="#3a2418" stroke-width="2.2"/>` +
    `<path d="M13 42L21 51L35 50L43 39" fill="none" stroke="${C.ember}" stroke-width="3.2"/>` +
    `<path d="M6 56l7-2-2 6zM2 45l6 3-5 3z" fill="${C.emberBright}"/>`
  ),

  /* ── 마법사 2: 잿불 노바 ── */
  chain: wrap(
    `<g transform="translate(32 32)" fill="${C.arcane}">` +
    `<path d="M0-28L5-9L0-4L-5-9Z"/><path d="M0-28L5-9L0-4L-5-9Z" transform="rotate(45)"/>` +
    `<path d="M0-28L5-9L0-4L-5-9Z" transform="rotate(90)"/><path d="M0-28L5-9L0-4L-5-9Z" transform="rotate(135)"/>` +
    `<path d="M0-28L5-9L0-4L-5-9Z" transform="rotate(180)"/><path d="M0-28L5-9L0-4L-5-9Z" transform="rotate(225)"/>` +
    `<path d="M0-28L5-9L0-4L-5-9Z" transform="rotate(270)"/><path d="M0-28L5-9L0-4L-5-9Z" transform="rotate(315)"/>` +
    `<circle r="16" fill="none" stroke="${C.arcaneBright}" stroke-width="2.4" stroke-dasharray="5 5"/>` +
    `<circle r="9.5" fill="${C.arcaneBright}"/><circle r="4.5" fill="#ffffff"/>` +
    `</g>`
  ),

  /* ── 마법사 3: 화염 화살(전방 부채꼴) ── */
  flamewave: wrap(
    `<path d="M7 46C12 29 27 15 57 12C51 25 44 39 31 47C23 52 14 52 7 46Z" fill="${C.ember}"/>` +
    `<path d="M15 43C21 32 32 23 48 19C43 28 37 37 28 42C24 44 19 45 15 43Z" fill="${C.emberBright}" stroke="none"/>` +
    `<path d="M24 38C28 33 34 29 40 27" fill="none" stroke="#ffffff" stroke-width="2.4"/>` +
    `<path d="M6 24l8 5-9 2zM10 57l7-5 1 6z" fill="${C.emberDeep}"/>`
  ),

  /* ── 마법사 4: 화염 장벽(보호막) ── */
  manashield: wrap(
    `<path d="M32 5L53 14V34C53 47 42 55 32 59C22 55 11 47 11 34V14Z" fill="${C.blueDeep}"/>` +
    `<path d="M32 11L47 18V34C47 43 40 50 32 53C24 50 17 43 17 34V18Z" fill="${C.blue}"/>` +
    `<path d="M32 17C36 24 42 28 38 39C36 46 28 46 26 39C24 33 29 27 32 17Z" fill="${C.frost}"/>` +
    `<path d="M32 26C34 30 36 32 34 37C33 40 30 40 29 37C28 33 31 30 32 26Z" fill="${C.frostBright}" stroke="none"/>`
  ),

  /* ── 도적 1: 그림자 찌르기(연타) ── */
  shadowflurry: wrap(
    `<path d="M6 12L52 49L48 54L5 17Z" fill="${C.shadowDeep}"/>` +
    `<path d="M16 7L60 44L56 49L13 12Z" fill="${C.shadow}"/>` +
    `<path d="M4 24L42 57L38 61L2 28Z" fill="${C.shadowDeep}"/>` +
    `<path d="M19 42L46 19L49 22L22 45Z" fill="${C.steel}"/>` +
    `<path d="M45 20L56 14L50 26Z" fill="${C.steel}"/>` +
    `<path d="M17 40l9 4-4 5z" fill="${C.gold}"/>` +
    `<path d="M14 28l13 11M26 10l13 11" fill="none" stroke="${C.shadowBright}" stroke-width="2.4"/>`
  ),

  /* ── 도적 2: 단검 부채 ── */
  bladefan: wrap(
    `<path d="M23 53C18 36 15 21 17 6C24 17 28 34 30 51Z" fill="${C.steel}"/>` +
    `<path d="M16 8C21 20 24 34 26 48" fill="none" stroke="#ffffff" stroke-width="1.6"/>` +
    `<g transform="translate(32 53)">` +
    `<g transform="rotate(36)"><path d="M0 0L-4-10L-3-36L0-46L3-36L4-10Z" fill="${C.steel}"/><path d="M-8-8H8V-4H-8Z" fill="${C.gold}"/></g>` +
    `<g transform="rotate(-36)"><path d="M0 0L-4-10L-3-36L0-46L3-36L4-10Z" fill="${C.steel}"/><path d="M-8-8H8V-4H-8Z" fill="${C.gold}"/></g>` +
    `<g transform="rotate(0)"><path d="M0 0L-4-10L-3-38L0-48L3-38L4-10Z" fill="${C.shadowBright}"/><path d="M-8-8H8V-4H-8Z" fill="${C.gold}"/>` +
    `<path d="M0-10V4" fill="none" stroke="#ffffff" stroke-width="1.6"/></g>` +
    `<circle cx="0" cy="4" r="4" fill="${C.shadow}"/>` +
    `</g>`
  ),

  /* ── 도적 3: 그림자 걸음 ── */
  shadowdash: wrap(
    `<path d="M8 22h20M4 32h16M10 44h18" fill="none" stroke="${C.shadowBright}" stroke-width="3.4"/>` +
    `<path d="M46 22C38 27 34 37 30 52L40 47L47 53L54 48C52 37 51 29 46 22Z" fill="${C.shadowDeep}"/>` +
    `<circle cx="45" cy="15" r="6" fill="${C.shadowDeep}"/>` +
    `<path d="M46 22C42 27 39 33 36 41" fill="none" stroke="${C.shadow}" stroke-width="3.6"/>` +
    `<circle cx="45" cy="15" r="6" fill="none" stroke="${C.shadow}" stroke-width="2.4"/>`
  ),

  /* ── 도적 4: 심연 처형 표식 ── */
  mark: wrap(
    `<circle cx="32" cy="32" r="24" fill="none" stroke="${C.blood}" stroke-width="3"/>` +
    `<path d="M32 2v11M32 51v11M2 32h11M51 32h11" fill="none" stroke="${C.bloodBright}" stroke-width="4"/>` +
    `<path d="M21 22C21 14 26 9 32 9C38 9 43 14 43 22V30L39 36V44H25V36L21 30Z" fill="${C.bone}"/>` +
    `<circle cx="27" cy="25" r="3.6" fill="#2a0808" stroke="none"/><circle cx="37" cy="25" r="3.6" fill="#2a0808" stroke="none"/>` +
    `<path d="M32 28l3 5h-6z" fill="#2a0808" stroke="none"/>` +
    `<path d="M28 39v5M32 39v5M36 39v5" fill="none" stroke="#2a0808" stroke-width="1.8"/>`
  ),

  /* ── 궁수 1: 화살 부채 ── */
  multishot: wrap(
    `<g transform="translate(32 55)">` +
    [ -36, -18, 0, 18, 36 ].map((a) =>
      `<g transform="rotate(${a})"><path d="M0-42L-5-31H5Z" fill="${C.natureBright}"/><path d="M0-32V2" fill="none" stroke="${C.nature}" stroke-width="3.6"/>` +
      `<path d="M-4-2L0 4L4-2Z" fill="${C.nature}"/></g>`
    ).join('') +
    `</g>`
  ),

  /* ── 궁수 2: 관통 화살 ── */
  pierce_shot: wrap(
    `<circle cx="21" cy="32" r="10" fill="none" stroke="${C.nature}" stroke-width="3.4"/>` +
    `<path d="M6 32H50" fill="none" stroke="${C.steel}" stroke-width="4.4"/>` +
    `<path d="M60 32L46 23V41Z" fill="${C.natureBright}"/>` +
    `<path d="M7 32L0 23M7 32L0 41" fill="none" stroke="${C.nature}" stroke-width="3.4"/>` +
    `<path d="M14 20h22M18 44h26" fill="none" stroke="${C.natureBright}" stroke-width="2.6"/>`
  ),

  /* ── 궁수 3: 바람 걸음 ── */
  evade: wrap(
    `<path d="M10 44C16 25 32 12 56 8C50 19 43 28 33 34C40 34 46 32 52 28C46 41 33 51 16 53Z" fill="${C.frost}"/>` +
    `<path d="M18 41C23 29 33 19 47 14" fill="none" stroke="${C.frostBright}" stroke-width="2.6"/>` +
    `<path d="M4 58C13 62 25 61 31 54" fill="none" stroke="${C.frostBright}" stroke-width="3.4"/>` +
    `<path d="M34 42C41 41 47 37 51 32" fill="none" stroke="${C.frostDeep}" stroke-width="2.4"/>`
  ),

  /* ── 궁수 4: 매의 눈 ── */
  hawk_eye: wrap(
    `<path d="M5 32C16 17 48 17 59 32C48 47 16 47 5 32Z" fill="#1c2a16"/>` +
    `<circle cx="32" cy="32" r="9.5" fill="${C.nature}"/>` +
    `<circle cx="32" cy="32" r="4.2" fill="#08120a" stroke="none"/>` +
    `<circle cx="34.5" cy="29.5" r="1.4" fill="#ffffff" stroke="none"/>` +
    `<path d="M7 20L32 10L57 20" fill="none" stroke="${C.gold}" stroke-width="4"/>` +
    `<path d="M32 10V4" fill="none" stroke="${C.gold}" stroke-width="3"/>`
  ),

  /* ── 체력 물약 ── */
  potion_hp: wrap(
    `<path d="M26 4H38V9H26Z" fill="${C.gold}"/>` +
    `<path d="M27 9H37V18H27Z" fill="${C.steelMid}"/>` +
    `<circle cx="32" cy="39" r="18" fill="${C.blood}"/>` +
    `<path d="M20 35C22 26 31 22 39 26" fill="none" stroke="${C.bloodBright}" stroke-width="3.4"/>` +
    `<path d="M29 31H35V36H40V42H35V47H29V42H24V36H29Z" fill="#ffe6dc" stroke="none"/>`
  ),

  /* ── 마나 물약 ── */
  potion_mp: wrap(
    `<path d="M26 4H38V9H26Z" fill="${C.gold}"/>` +
    `<path d="M27 9H37V18H27Z" fill="${C.steelMid}"/>` +
    `<circle cx="32" cy="39" r="18" fill="${C.blue}"/>` +
    `<path d="M20 35C22 26 31 22 39 26" fill="none" stroke="${C.blueBright}" stroke-width="3.4"/>` +
    `<path d="M32 27C38 35 41 39 37 45C34 49 27 48 26 42C25 38 30 33 32 27Z" fill="${C.blueBright}" stroke="none"/>` +
    `<path d="M32 16l2.5 5 5.5 1-4 4 1 5.5-5-2.8-5 2.8 1-5.5-4-4 5.5-1z" fill="#ffffff" stroke="none"/>`
  ),

  /* ── 회피(구르기) — 바람 소용돌이 + 전진 화살표 ── */
  dodge: wrap(
    `<path d="M52 12C38 6 20 10 11 24" fill="none" stroke="${C.frost}" stroke-width="5"/>` +
    `<path d="M11 24L13 12L24 21Z" fill="${C.frost}"/>` +
    `<path d="M12 50C26 57 44 53 53 40" fill="none" stroke="${C.steelMid}" stroke-width="5"/>` +
    `<path d="M53 40L51 52L40 43Z" fill="${C.steelMid}"/>` +
    `<path d="M25 25L33 32L25 39M34 25L42 32L34 39" fill="none" stroke="#ffffff" stroke-width="4"/>`
  ),
};

/** 아이콘을 가진 스킬 id 전체(결정론적 정렬). */
export const SKILL_ICON_IDS = Object.freeze(Object.keys(ICONS).sort());
export const SKILL_ICON_COUNT = SKILL_ICON_IDS.length;

/** 고유 아이콘 보유 여부. */
export function hasSkillIcon(id) { return Object.prototype.hasOwnProperty.call(ICONS, String(id)); }

/** 스킬 id → 고유 SVG 마크업. 미등록 id는 기본 룬 아이콘(중복 최소화용 폴백). */
export function skillIconSvg(id) {
  const key = String(id);
  if (Object.prototype.hasOwnProperty.call(ICONS, key)) return ICONS[key];
  return wrap(
    `<path d="M32 6L54 32L32 58L10 32Z" fill="${C.steelDark}"/>` +
    `<path d="M32 14L46 32L32 50L18 32Z" fill="${C.gold}"/>` +
    `<circle cx="32" cy="32" r="5" fill="#fff3cf" stroke="none"/>`
  );
}

export default skillIconSvg;
