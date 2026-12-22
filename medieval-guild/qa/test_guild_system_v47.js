// AAA5 guild_system_v47 독립 QA. 실행: node medieval-guild/qa/test_guild_system_v47.js
import {
  GUILD_BUFFS, GUILD_LEVELS, GUILD_MAX_XP, validateGuildName, planCreateGuild,
  guildLevelForXp, planGuildXp, validateBuff, validateBuffCatalog, getBuff,
  listBuffs, planActivateBuffs, planJoinGuild, planDonate,
} from '../src/rpg/guild_system_v47.js';

let pass = 0;
let failCount = 0;
function check(label, cond) {
  if (cond) { pass += 1; } else { failCount += 1; console.error(`FAIL: ${label}`); }
}
function throwingGetter(obj, key) {
  let calls = 0;
  Object.defineProperty(obj, key, { enumerable: true, get() { calls += 1; throw new Error('getter'); } });
  return () => calls;
}

// 카탈로그/레벨표 기본
check('buffs 10종', GUILD_BUFFS.length === 10);
check('catalog valid', validateBuffCatalog().ok === true);
check('levels 10단계', GUILD_LEVELS.length === 10);
check('xp 단조', GUILD_LEVELS.every((r, i) => i === 0 || r.requiredXp > GUILD_LEVELS[i - 1].requiredXp));
check('정원 단조', GUILD_LEVELS.every((r, i) => i === 0 || r.memberCap > GUILD_LEVELS[i - 1].memberCap));
check('버프 슬롯 단조(비감소)', GUILD_LEVELS.every((r, i) => i === 0 || r.buffSlots >= GUILD_LEVELS[i - 1].buffSlots));
check('getBuff', getBuff('guild_attack').stat === 'attack');
check('getBuff 미등록 null', getBuff('constructor') === null && getBuff(123) === null);
check('listBuffs 전체', listBuffs().length === 10);
check('listBuffs 카테고리', listBuffs({ category: 'utility' }).length === 3);
check('listBuffs 해금 필터', listBuffs({ maxUnlockGuildLevel: 1 }).length === 2);
check('listBuffs 미등록 카테고리 null', listBuffs({ category: 'constructor' }) === null);

// 이름 검증
check('이름 정상', validateGuildName('소금 상단').ok === true);
check('이름 1자 거부', validateGuildName('솔').ok === false);
check('이름 13자 거부', validateGuildName('가나다라마바사아자차카타파').ok === false);
check('이름 숫자만 거부', validateGuildName('12345').ok === false);
check('이름 예약어 거부', validateGuildName('관리자').ok === false);
check('이름 특수문자 거부', validateGuildName('소금!상단').ok === false);
check('이름 앞뒤 공백 거부', validateGuildName(' 소금상단').ok === false);
check('이름 이중 공백 거부', validateGuildName('소금  상단').ok === false);
check('이름 비문자열 거부', validateGuildName(123).ok === false);

// 창설
const createBase = {
  founderId: 'hero_001', founderLevel: 12, silver: 8000, name: '소금 상단',
  existingGuildId: null, receiptId: 'create_001', claimedReceiptIds: [],
};
const created = planCreateGuild(createBase);
check('창설 성공', created.ok === true && created.silverAfter === 3000 && created.guild.level === 1);
check('창설 리더=창설자', created.guild.leaderId === 'hero_001' && created.guild.memberIds.length === 1);
check('창설 은화 부족', planCreateGuild({ ...createBase, silver: 4999 }).ok === false);
check('창설 레벨 부족', planCreateGuild({ ...createBase, founderLevel: 9 }).ok === false);
check('창설 이미 길드 소속', planCreateGuild({ ...createBase, existingGuildId: 'guild_9' }).ok === false);
check('창설 영수증 중복', planCreateGuild({ ...createBase, claimedReceiptIds: ['create_001'] }).ok === false);
check('창설 소수 은화 거부', planCreateGuild({ ...createBase, silver: 8000.5 }).ok === false);
check('창설 거대 은화 거부', planCreateGuild({ ...createBase, silver: Number.MAX_VALUE }).ok === false);
check('창설 미등록 키 거부', planCreateGuild({ ...createBase, bonus: 1 }).ok === false);
{
  const input = { ...createBase };
  const calls = throwingGetter(input, 'receiptId');
  check('창설 getter 미실행 거부', planCreateGuild(input).ok === false && calls() === 0);
}
check('창설 sparse 영수증 거부', planCreateGuild({ ...createBase, claimedReceiptIds: [,] }).ok === false);

// 레벨 산출
check('xp0 = 1레벨', guildLevelForXp(0).level === 1);
check('xp999 = 1레벨', guildLevelForXp(999).level === 1 && guildLevelForXp(999).xpToNextLevel === 1);
check('xp1000 = 2레벨', guildLevelForXp(1000).level === 2);
check('최대 xp = 10레벨', guildLevelForXp(GUILD_MAX_XP).level === 10 && guildLevelForXp(GUILD_MAX_XP).isMaxLevel === true);
check('xp 초과 거부', guildLevelForXp(GUILD_MAX_XP + 1).ok === false);
check('xp 음수/소수 거부', guildLevelForXp(-1).ok === false && guildLevelForXp(1.5).ok === false);
check('xp 거대값 거부', guildLevelForXp(1e250).ok === false);

// 경험치 획득
const xpBase = { currentXp: 900, gainXp: 200, source: 'daily_quest', receiptId: 'xp_001', claimedReceiptIds: [] };
const xpPlan = planGuildXp(xpBase);
check('xp 획득+레벨업', xpPlan.ok === true && xpPlan.xpAfter === 1100 && xpPlan.leveledUp === true && xpPlan.levelAfter === 2);
check('xp 출처 상한 초과', planGuildXp({ ...xpBase, gainXp: 301 }).ok === false);
check('xp 미등록 출처', planGuildXp({ ...xpBase, source: 'constructor' }).ok === false);
check('xp 영수증 중복', planGuildXp({ ...xpBase, claimedReceiptIds: ['xp_001'] }).ok === false);
check('xp 0 획득 거부', planGuildXp({ ...xpBase, gainXp: 0 }).ok === false);
{
  const capped = planGuildXp({ currentXp: GUILD_MAX_XP - 10, gainXp: 300, source: 'daily_quest', receiptId: 'xp_cap', claimedReceiptIds: [] });
  check('xp 최대 클램프+버림 보고', capped.ok === true && capped.xpAfter === GUILD_MAX_XP && capped.xpDiscardedAtCap === 290);
}
{
  const input = { ...xpBase };
  const calls = throwingGetter(input, 'gainXp');
  check('xp getter 미실행 거부', planGuildXp(input).ok === false && calls() === 0);
}

// 버프 검증 반례
const buffBase = { ...GUILD_BUFFS[0] };
check('버프 정상', validateBuff(buffBase).ok === true);
check('버프 미등록 스탯', validateBuff({ ...buffBase, stat: 'constructor' }).ok === false);
check('버프 미등록 카테고리', validateBuff({ ...buffBase, category: 'magic' }).ok === false);
check('버프 거대 수치', validateBuff({ ...buffBase, valuePerRankPct: Number.MAX_VALUE }).ok === false);
check('버프 상한 초과 총합', validateBuff({ ...buffBase, valuePerRankPct: 2 }).ok === false);
check('버프 해금 레벨 범위', validateBuff({ ...buffBase, unlockGuildLevel: 11 }).ok === false);
check('버프 숫자 이름 거부', validateBuff({ ...buffBase, nameKo: 123 }).ok === false);
check('카탈로그 중복 id', validateBuffCatalog([buffBase, buffBase]).ok === false);
check('카탈로그 sparse 거부', validateBuffCatalog([,]).ok === false);

// 버프 활성화
const act = planActivateBuffs({ guildLevel: 2, buffRanks: [{ buffId: 'guild_attack', rank: 5 }, { buffId: 'guild_exp', rank: 3 }] });
check('활성화 성공+효과 합산', act.ok === true && act.effects.attack === 5 && act.effects.exp_gain === 6);
check('슬롯 초과 거부', planActivateBuffs({ guildLevel: 1, buffRanks: [{ buffId: 'guild_attack', rank: 1 }, { buffId: 'guild_defense', rank: 1 }] }).ok === false);
check('잠긴 버프 거부', planActivateBuffs({ guildLevel: 1, buffRanks: [{ buffId: 'guild_crafting', rank: 1 }] }).ok === false);
check('랭크 초과 거부', planActivateBuffs({ guildLevel: 6, buffRanks: [{ buffId: 'guild_attack', rank: 6 }] }).ok === false);
check('중복 버프 거부', planActivateBuffs({ guildLevel: 6, buffRanks: [{ buffId: 'guild_attack', rank: 1 }, { buffId: 'guild_attack', rank: 2 }] }).ok === false);
check('미등록 버프 거부', planActivateBuffs({ guildLevel: 6, buffRanks: [{ buffId: 'guild_unknown', rank: 1 }] }).ok === false);
check('길드 레벨 범위 거부', planActivateBuffs({ guildLevel: 11, buffRanks: [] }).ok === false);
{
  const entry = { buffId: 'guild_attack' };
  const calls = throwingGetter(entry, 'rank');
  check('활성화 getter 미실행 거부', planActivateBuffs({ guildLevel: 6, buffRanks: [entry] }).ok === false && calls() === 0);
}

// 가입
const joinBase = { guildLevel: 1, memberIds: ['hero_001'], applicantId: 'hero_002', applicantLevel: 7, existingGuildId: null };
check('가입 성공', planJoinGuild(joinBase).ok === true && planJoinGuild(joinBase).memberIdsAfter.length === 2);
check('가입 레벨 부족', planJoinGuild({ ...joinBase, applicantLevel: 4 }).ok === false);
check('가입 이미 멤버', planJoinGuild({ ...joinBase, applicantId: 'hero_001' }).ok === false);
check('가입 이미 타 길드', planJoinGuild({ ...joinBase, existingGuildId: 'guild_9' }).ok === false);
{
  const full = Array.from({ length: 10 }, (_, i) => `hero_${String(i).padStart(3, '0')}`);
  check('가입 정원 초과 거부', planJoinGuild({ ...joinBase, memberIds: full }).ok === false);
}
check('가입 sparse 멤버 거부', planJoinGuild({ ...joinBase, memberIds: [,] }).ok === false);

// 기부
const donateBase = { silver: 10000, amountSilver: 2500, guildXp: 0, receiptId: 'donate_001', claimedReceiptIds: [] };
const donated = planDonate(donateBase);
check('기부 성공 변환', donated.ok === true && donated.silverAfter === 7500 && donated.guildXpAfter === 25);
check('기부 최소액 미만 거부', planDonate({ ...donateBase, amountSilver: 99 }).ok === false);
check('기부 은화 부족', planDonate({ ...donateBase, amountSilver: 10001 }).ok === false);
check('기부 영수증 중복', planDonate({ ...donateBase, claimedReceiptIds: ['donate_001'] }).ok === false);
{
  const big = planDonate({ silver: 1000000, amountSilver: 100000, guildXp: 0, receiptId: 'donate_big', claimedReceiptIds: [] });
  check('기부 xp 출처 상한', big.ok === true && big.xpGainApplied === 500);
}
{
  const input = { ...donateBase };
  const calls = throwingGetter(input, 'amountSilver');
  check('기부 getter 미실행 거부', planDonate(input).ok === false && calls() === 0);
}

console.log(`guild_system_v47 QA: ${pass} pass, ${failCount} fail`);
if (failCount > 0) process.exit(1);
