/* Internal cohort experimental round: displayed characters are simulation roles, not records of anyone’s own decisions. No users, secrets, ranking or wallet writes. */
export const release={
 scannerCommit:'d393e8a4dba192a7d967d7125b861cd1cf4e0fb0',
 scannerSha256:'193ad906a186d510b282fbe4f4192497ed3b98d9856d61151864a06edeaa69e8',
 engineSha256:'f2c6bb0287add07f2933f3efe6ef65e88385218997b9d39ce645f21156c9dfae',
 round:{competitionId:'ckq-recorded-internal-cohort-20261204',from:'2026-09-04',to:'2026-12-04',
  symbols:['AAPL','MSFT','NVDA','QQQ'],participants:[
   {id:'dot-replay',alias:'닷',role:'dot_sim',strategy:'trend-v1'},
   {id:'emp-operations',alias:'운영팀장',role:'employee',strategy:'trend-v1'},
   {id:'emp-development',alias:'개발팀장',role:'employee',strategy:'pullback-v1'},
   {id:'emp-design',alias:'디자이너',role:'employee',strategy:'benchmark-v1'},
   {id:'ai-trend',alias:'시뮬레이션 AI 팀원 A',role:'ai_crew',strategy:'trend-v1'},
   {id:'ai-pullback',alias:'시뮬레이션 AI 팀원 B',role:'ai_crew',strategy:'pullback-v1'}
  ],
  initialUsd:10000,feeBps:3,slippageBps:5,publicBoardApproved:true}
};

/* New named round of chart strategies, independently saved by an existing authorized operator. */
export const crewEngineSha256='6cc0d936066e695e78617667400a850fc54e4ed517496d93f3c7b80706209f63';
export const crewRound={
 competitionId:'ckq-chart-crew-recorded-20261204',from:'2025-12-05',to:'2026-12-04',
 symbols:['AAPL','MSFT','NVDA','QQQ'],participants:[
  {id:'sh_rebound',alias:'급락 반등 전담',role:'ai_crew',strategy:'crew-short-rebound-v1'},
  {id:'sh_breakout',alias:'단기 박스 돌파 전담',role:'ai_crew',strategy:'crew-short-breakout-v1'},
  {id:'sh_engulfing',alias:'캔들 반전 전담',role:'ai_crew',strategy:'crew-short-engulfing-v1'},
  {id:'sh_pullback',alias:'상승 추세 눌림목 전담',role:'ai_crew',strategy:'crew-short-pullback-v1'},
  {id:'lg_turtle',alias:'터틀 추세추종가',role:'ai_crew',strategy:'turtle-style-long-55-20-v1'},
  {id:'lg_vcp',alias:'VCP 압축 돌파가',role:'ai_crew',strategy:'vcp-inspired-long-3-stage-v1'},
 ],initialUsd:10000,feeBps:3,slippageBps:5,publicBoardApproved:true
};

// All durations share the same immutable market snapshot and closing session.
export const crewLongEngineSha256='7a09c6b497f55bf80d9ec2e6662eac0e2711606f16ccaa395dc9e4befc03fd94';
export const crewLongRounds={
 chart_crew_2y:{...crewRound,competitionId:'ckq-chart-crew-2y-20261204',from:'2024-12-05'},
 chart_crew_3y:{...crewRound,competitionId:'ckq-chart-crew-3y-20261204',from:'2023-12-05'},
 chart_crew_5y:{...crewRound,competitionId:'ckq-chart-crew-5y-20261204',from:'2021-12-06'},
};
