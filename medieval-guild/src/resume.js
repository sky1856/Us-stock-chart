// resume.js — '이어하기'(CONTINUE) 저장 전환 규칙(순수 함수).
// 종료된 저장(ENDING)은 엔딩 화면을 그대로 열고, 진행 중 저장은 거점 마을로 안전하게 이어한다.
// 전환 후에도 자산(은화)·화물(cargo)·계약(contract) 등 구세이브 필드는 손대지 않고 보존한다.
import * as DgRules from './dungeon/rules.js';

export function applyContinue(saved, fallbackRpg) {
  if (!saved || typeof saved !== 'object') return saved;
  // TITLE: 시작 전 저장. ENDING: 종료된 이야기 — 엔딩 화면을 그대로 연다(마을로 끌고 가지 않는다).
  if (saved.phase === 'TITLE' || saved.phase === 'ENDING') return saved;
  if (!saved.rpg) saved.rpg = typeof fallbackRpg === 'function' ? fallbackRpg() : {};
  if (!saved.rpg.dungeon) saved.rpg.dungeon = DgRules.createDungeonState();
  // 던전 도중 새로고침된 세이브 → 안전하게 거점 마을로 복귀(장비·은화·서사는 보존).
  saved.rpg.dungeon.activeRun = DgRules.createRun({ id: 'resume-' + saved.seed + '-' + saved.turn, origin: 'village', returnPhase: 'HUB', startedTurn: saved.turn });
  saved.rpg.dungeon.activeRun.floor = 0;
  saved.rpg.dungeon.activeRun.title = '아르덴 성 거점';
  saved.phase = 'DUNGEON';
  return saved;
}
