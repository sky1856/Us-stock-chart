// FFF4 QA — node medieval-guild/qa/test_act1_status_vfx_table_v48.js
import {
  STATUS_EFFECTS, validateEffect, validateCatalog, getEffect, listEffects,
  planApply, planTick, planCleanse, planDispelBuff, planDisplay, aggregateModifiers,
} from '../src/rpg/act1_status_vfx_table_v48.js';

let pass = 0; let failCount = 0;
const eq = (name, cond) => { if (cond) pass++; else { failCount++; console.error('FAIL', name); } };

// 카탈로그
eq('catalog ok', validateCatalog().ok && validateCatalog().count === 5);
eq('ids', STATUS_EFFECTS.map((e) => e.id).join(',') === 'bleed,burn,freeze,stun,goddess_blessing');
eq('korean names', STATUS_EFFECTS.every((e) => /[가-힣]/.test(e.nameKo) && /[가-힣]/.test(e.descriptionKo)));
eq('debuff list', listEffects('debuff').length === 4 && listEffects('buff').length === 1 && listEffects('x').length === 0);
eq('get unknown', getEffect('constructor') === null && getEffect(42) === null);
eq('tampered effect', !validateEffect({ ...STATUS_EFFECTS[0], tickPctCap: 99 }).ok);
eq('duplicate catalog', !validateCatalog([...STATUS_EFFECTS.slice(0, 4), STATUS_EFFECTS[0]]).ok);
eq('sparse catalog', !validateCatalog([STATUS_EFFECTS[0], , STATUS_EFFECTS[2], STATUS_EFFECTS[3], STATUS_EFFECTS[4]]).ok);

// 적용/중첩/갱신
const a1 = planApply({ effectId: 'bleed', stacks: 3 });
eq('apply bleed', a1.ok && a1.active[0].stacks === 3 && a1.active[0].remainingSec === 6);
const a2 = planApply({ effectId: 'bleed', stacks: 4, durationSec: 4, active: a1.active });
eq('stack cap + no shrink', a2.active[0].stacks === 5 && a2.active[0].remainingSec === 6);
const a3 = planApply({ effectId: 'stun', isBoss: true });
eq('boss stun halved', a3.appliedDurationSec === 1);
const a4 = planApply({ effectId: 'freeze', resistancePct: 50 });
eq('resistance halves', a4.appliedDurationSec === 1.5);
const a5 = planApply({ effectId: 'goddess_blessing', isBoss: true, resistancePct: 90 });
eq('buff unaffected', a5.appliedDurationSec === 20);
eq('bad stacks', !planApply({ effectId: 'bleed', stacks: 6 }).ok && !planApply({ effectId: 'bleed', stacks: 1.5 }).ok);
eq('bad duration', !planApply({ effectId: 'bleed', durationSec: 999 }).ok && !planApply({ effectId: 'bleed', durationSec: 0 }).ok);
eq('unknown effect', !planApply({ effectId: '__proto__' }).ok);
eq('huge resistance', !planApply({ effectId: 'bleed', resistancePct: 1e250 }).ok);

// 틱 피해/회복/만료
const t1 = planTick({ active: a1.active, dtSec: 3, maxHp: 1000, hp: 1000 });
eq('bleed ticks', t1.damage === 72 && t1.nextHp === 928 && t1.active[0].remainingSec === 3);
const burn = planApply({ effectId: 'burn', stacks: 3 }).active;
const t2 = planTick({ active: burn, dtSec: 1, maxHp: 1000 });
eq('burn half-sec ticks', t2.damage === 36 && t2.events[0].ticks === 2);
const bless = planApply({ effectId: 'goddess_blessing' }).active;
const t3 = planTick({ active: bless, dtSec: 5, maxHp: 1000, hp: 900 });
eq('blessing heal cap hp', t3.healing === 50 && t3.nextHp === 950);
const t4 = planTick({ active: a3.active, dtSec: 5, maxHp: 1000 });
eq('expiry', t4.active.length === 0 && t4.events.some((e) => e.kind === 'expired'));
const t5 = planTick({ active: a1.active, dtSec: 0.4, maxHp: 1000 });
eq('partial tick acc', t5.damage === 0 && t5.active[0].tickAccSec === 0.4);
const t6 = planTick({ active: t5.active, dtSec: 0.6, maxHp: 1000 });
eq('acc completes tick', t6.damage === 24);
const t7 = planTick({ active: a2.active, dtSec: 6, maxHp: 100, hp: 10 });
eq('lethal', t7.lethal === true && t7.nextHp === 0);
eq('dt cap', !planTick({ active: [], dtSec: 61, maxHp: 100 }).ok);
eq('maxhp cap', !planTick({ active: [], dtSec: 1, maxHp: Number.MAX_VALUE }).ok);
eq('hp over max', !planTick({ active: [], dtSec: 1, maxHp: 100, hp: 101 }).ok);

// 수정치
const both = planApply({ effectId: 'freeze', active: bless }).active;
const mods = aggregateModifiers(both).modifiers;
eq('modifiers sum', mods.moveSpeedPct === -40 && mods.damageTakenPct === 0 && !mods.incapacitated);
const stunned = planApply({ effectId: 'stun', active: both }).active;
eq('incapacitated', aggregateModifiers(stunned).modifiers.incapacitated === true);

// 정화/해제
const c1 = planCleanse({ active: stunned, count: 2 });
eq('cleanse priority', c1.removed.join(',') === 'stun,freeze' && c1.active.length === 1 && c1.active[0].effectId === 'goddess_blessing');
const d1 = planDispelBuff({ active: stunned });
eq('dispel buff only', d1.removed.join(',') === 'goddess_blessing' && d1.active.length === 2);
eq('cleanse count range', !planCleanse({ active: [], count: 0 }).ok);

// 표기
const disp = planDisplay(stunned);
eq('display rows', disp.ok && disp.rows[0].effectId === 'stun' && disp.rows[0].label === '기절 · 2초');
eq('display compact', disp.compactText.includes('여신 축복 · 20초'));
const disp2 = planDisplay(a1.active);
eq('display stacks', disp2.rows[0].label === '출혈 x3 · 6초');

// 오염 입력 fail-closed: 던지는 getter 미실행
let getterCalls = 0;
const evil = { effectId: 'bleed' };
Object.defineProperty(evil, 'stacks', { enumerable: true, get() { getterCalls++; throw new Error('boom'); } });
eq('getter not run', !planApply(evil).ok && getterCalls === 0);
const evilActive = [{ effectId: 'bleed', stacks: 1, remainingSec: 6, tickAccSec: 0 }];
Object.defineProperty(evilActive[0], 'stacks', { enumerable: false, get() { getterCalls++; throw new Error('boom'); } });
eq('non-enum getter not run', !planTick({ active: evilActive, dtSec: 1, maxHp: 100 }).ok && getterCalls === 0);
eq('sparse active', !planTick({ active: [,], dtSec: 1, maxHp: 100 }).ok);
eq('duplicate active', !planDisplay([...a1.active, ...a1.active]).ok);
eq('forged remaining', !planDisplay([{ effectId: 'stun', stacks: 1, remainingSec: 999, tickAccSec: 0 }]).ok);
eq('extra keys', !planApply({ effectId: 'bleed', receiptId: 'x' }).ok);
eq('proto key', !planApply(JSON.parse('{"effectId":"bleed","__proto__":{}}')).ok);

console.log(`FFF4 QA: ${pass} pass, ${failCount} fail`);
if (failCount) process.exit(1);
