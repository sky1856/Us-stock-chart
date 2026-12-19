// resume.js — '이어하기'(CONTINUE) 저장 전환 규칙(순수 함수).
// 종료된 저장(ENDING)은 엔딩 화면을 그대로 열고, 진행 중 저장은 거점 마을로 안전하게 이어한다.
// 전환 후에도 자산(은화)·화물(cargo)·계약(contract) 등 구세이브 필드는 손대지 않고 보존한다.
import * as DgRules from './dungeon/rules.js';
import { recoverUnclaimedBossLoot } from './fsm.js';

export function applyContinue(saved, fallbackRpg, ctx) {
  if (!saved || typeof saved !== 'object') return saved;
  // TITLE: 시작 전 저장. ENDING: 종료된 이야기 — 엔딩 화면을 그대로 연다(마을로 끌고 가지 않는다).
  if (saved.phase === 'TITLE' || saved.phase === 'ENDING') return saved;
  if (!saved.rpg) saved.rpg = typeof fallbackRpg === 'function' ? fallbackRpg() : {};
  if (!saved.rpg.dungeon) saved.rpg.dungeon = DgRules.createDungeonState();
  // 핫픽스(#169 후속 · Dot #185 리뷰 1·2 · 재검수 1·2) — 아래에서 activeRun 을 거점 마을 원정으로 교체하기 전에
  //   (1) 보스 격파 후 바닥에 남은 미수령 전리품을 원정(runId)별 재시도 가능한 영수증(pendingLootReceipts)으로 옮겨
  //       정확히 1회 복구하고(runId::dropId 키로 원정 간 d1 충돌 없음 · 실패분은 재시도),
  //   (2) 아직 승리 확정 전이면 DUNGEON_VICTORY 와 같은 규칙의 승리 정산(트랜잭션)을 1회 완료한다.
  //       예외로 롤백되면 pendingVictoryReceipts 가 보존되어 다음 재접속/재이어하기에서 재시도한다.
  //   이미 받은 보상(같은 runId::dropId·전설 uid)과 이미 정산한 승리(run.victory·settledVictoryRunIds)는 다시 지급하지 않는다.
  //   시간 기록은 기존 activeRun 에 실제로 기록된 값만 사용하고 추정하지 않는다.
  try { recoverUnclaimedBossLoot(saved, { ctx }); } catch (e) { /* 복구 실패가 이어하기 자체를 막지 않는다(원본/영수증은 유지) */ }
  // 던전 도중 새로고침된 세이브 → 안전하게 거점 마을로 복귀(장비·은화·서사는 보존).
  saved.rpg.dungeon.activeRun = DgRules.createRun({ id: 'resume-' + saved.seed + '-' + saved.turn, origin: 'village', returnPhase: 'HUB', startedTurn: saved.turn });
  saved.rpg.dungeon.activeRun.floor = 0;
  saved.rpg.dungeon.activeRun.title = '아르덴 성 거점';
  saved.phase = 'DUNGEON';
  return saved;
}
