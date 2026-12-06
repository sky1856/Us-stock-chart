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
