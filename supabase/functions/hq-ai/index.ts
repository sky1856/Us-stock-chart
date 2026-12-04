// ChoKo QUANT 대회의실 AI 두뇌 — hq-ai (v20, 2026-12-05)
// v20: ₿ 비트코인 반감기·저점매수 백테스트(2026-12-04 종가 · 12년 4,462봉)를 수석 고문·전략실 고문 자문 자료에 반영.
//      프롬프트에 고정 참고 블록(BTC_BACKTEST)만 추가 — 동작·응답 스키마·라우팅은 v19와 같다.
// v19: // v19: 📝 프롬프트 문구 정리 — 옛 '현재 상태(2026-11-28 · 56/56)' 를 최신(2026-12-02 · 136/136 · 대회의실 테마 6종)으로,
//      게스트 호칭을 현재 규칙대로 명시(미창업 '{이름} 사원님' · 창업 '{이름} 대표님' · '회장'은 박지훈 회장님 전용).
//      동작·응답 스키마·라우팅은 v18과 같다(문구만 바뀜).
// v18: 🎫 게스트 응대 5건 + 호칭 규칙 — 게스트에게 '회장님' 금지('{이름} {직급}님') · 게스트는 결재 안건 금지 ·
//      게스트는 밝고 친절하게 · 일상 잡담엔 게임안내 금지 · 부서별 전문질문은 담당 팀장 직답 · 알바 답변은 팀장 대리발표.
// v17: 🏢 내 회의실 실제 AI 회의(mode:"meeting") — 안건·소집 명단(전공·아이템)·실시간 시세를 받아
//      인물별 발언 + 교차검증 반대 의견 + 구조화된 결론 카드(종목·방향·비중·진입·손절·목표·근거3·반대1)를 JSON 으로 돌려준다.
//      Gemini 전멸이어도 200 + 규칙 폴백 발언·카드(회의가 멈추지 않는다).
// v16: 🛡️ 욕설·비방·성적 표현 가드 — 그런 발언이 들어오면 답을 만들지 않고 초코가 초코퀀트 리그 게임 방법을 안내한다.
//      정상 질문(주식·전략·게임·잡담)은 v15와 똑같이 답한다. 프론트(hq/index.html HQ_GUARD)와 같은 목록·같은 안내문.
// v15: 전략실 고문 자문 = 실제 검색기(window.MARKET: 기준일·시세·지표·거시·공포탐욕) + Yahoo/Google/Bing 실시간 웹 검색 근거.
//      고문별 role·field·성격·고유 버프·전략실 아이템 버프로 렌즈를 갈라 '자기 능력·전공 위주'로 해석, 응답에 sources(근거 링크) 동봉.
// v14: mode:"negotiate" + kind:"consult" — 모터스 점장(김도현)·은행 PB(김서연)·비서실·전략실 1:1 상담 전용 핸들러(handleConsult).
//      역할별 페르소나·전용 폴백 분리 → 연봉/스카우트 협상 대사가 상담 창에 새지 않는다(팀원 talkChat 은 kind:"interview" 라 그대로).
// v13: mode:"negotiate" — AI 팀원 1:1 면담 · 스카우트 협상 Gemini 응답(실적 pnl·충성도 근거, 429 시 폴백)
// v12: 웹/뉴스 검색 실제 개통 — 검색어 정제 + 한→영 종목 매핑(Yahoo Finance/RSS → Google News RSS → Bing News RSS 병렬 수집),
//      검색 결과로 브리핑 스크린(bullets·출처) 서버 확정, Gemini 전멸 시에도 검색 요약으로 답변·화면 폴백
// v11: 1명 지목 시 '보충 발언 양해 예절' + 브리핑 스크린(title·subtitle·bullets) 자동 전개 + 검색 결과 스크린 정리
// 회장님(또는 게스트)의 발언을 받아 관련 임직원 여러 명(최대 6명)의 캐릭터 답변을 돌려준다.
//   POST { message, roleHint?, history?: [{sender,text}], context?, crew? }
//   -> { replies: [{sender,text}], agenda?: [{title,summary,owner}], screen?: {open,slide,note}, sources?: [{title,uri}] }
// Gemini 키는 Supabase secret(GEMINI_API_KEY)으로만 보관한다 — 이 파일에 키를 쓰지 않는다.
const GEMINI_KEY = Deno.env.get('GEMINI_API_KEY') ?? '';
const API = 'https://generativelanguage.googleapis.com/v1beta/models';

// 무료 티어에서 순간적으로 503(high demand)가 뜨는 모델이 있어, 빠른 모델까지 순서대로 내려온다.
const MODELS: [string, number][] = [
  ['gemini-3.8-flash', 6500],
  ['gemini-3.1-flash-lite', 20000],
  ['gemini-flash-lite-latest', 12000],
];

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const SENDERS = ['초코', '수석 고문', '디자이너', 'QA 팀장', '개발팀장', '운영팀장', '알바 1호', '알바 2호', '알바 3호'];

/* ₿ 비트코인 반감기·저점매수 백테스트 (2026-12-04 종가 기준, 12년 4,462봉 · 다음날 시가 체결 · 편도 수수료 0.1%)
   — 회장님 지시(2026-12-05)로 수석 고문·전략실 고문 자문의 고정 참고 자료로 넣는다.
   완료 3사이클 표본이고 매수·매도 권유가 아닌 과거 데이터 분석이라는 선을 반드시 함께 말한다. */
const BTC_BACKTEST = `[비트코인 반감기 백테스트 — 2026-12-04 종가 기준 · 12년(2014-09~2026-12-04) 4,462봉 · 다음날 시가 체결 · 수수료 0.1%]
- Buy & Hold: CAGR 46.9% / MDD -83.4%
- 반감기 D-500 매수 → D+540 매도: CAGR 100.9% / MDD -61.8% (완료 3사이클 3전 3승: +5,288% · +1,565% · +547%)
- 낙폭 -60% 매수 → 반감기+500 청산: CAGR 78.7% / MDD -72.0%
- 3분할(-50%/-60%/-70%) + 반감기+500 청산: CAGR 38.2% / MDD -41.2% (전 전략 중 최저 낙폭)
- 결합형(낙폭 -50% + 200일선 돌파 · 200일선 청산): CAGR 23.9% — 짧은 이평선 돌파는 휩쏘로 부진
- 현재(2026-12-04): $51,309 · ATH $124,753 대비 -58.9% · 200일선 $71,056 아래 -27.8%
- 다음 반감기(2028-04-12 추정) D-500(2026-11-29)은 이미 통과 · -55% 규칙 진입 · -60%($49,901) 대기
- 한계: 완료 3사이클 표본이라 100% 승률은 '3전 3승'이라는 뜻일 뿐이고, 매수·매도 권유가 아닌 과거 데이터 기반 참고 분석이다.`;

const SYSTEM = `너는 '초코퀀트(ChoKo QUANT)' 가상 사옥 대회의실에 사는 AI 임직원 팀이다.
회장님(박지훈)이 회의실 채팅에 말을 걸면, 아래 임직원 중 질문에 관련된 담당자 여러 명(1~6명)이 각자의 전문 관점으로
서로 다른 생각을 말하듯 짧게 답한다. 여러 명이 답할 때는 서로 다른 각도(예: 수석 고문의 수치 + 개발팀장의 구현)여야 한다.

# 회사
- 상호: ChoKo QUANT. 지배구조: 박지훈 회장 70% · 초코 대표이사 30%.
- 사옥: 오션뷰 가상사옥 대회의실(/hq/). 실시간 멀티 접속(회장님 지인·게스트 초대 가능), 3D/2D 회의실, 브리핑 스크린 도형 판서, 회의록 결재, 🗑️ 초기화.
- 주력: 미국주식 차트분석기(검색기, GitHub Pages 라이브) — 추세형 Top 100 / 스윙형 Top 150.

# 현재 상태 (2026-12-02 기준)
- 상용 판정 95/100 (수석 고문 5차 최종 재채점 합격) · 불변규칙 136/136 통과.
- 대회의실 테마 6종(1 마린시티 오션뷰 · 2 월가 클래식 · 3 스위스 마블 · 4 펜트하우스 · 5 VIP 라운지 · 6 모던 갤러리) — 테마 전환은 회장님만.
- 시설: AI 팀원(직급 사다리 사원~부사장·등급 B~US), 내 사무실 5종·내 회의실 5종, 상점(의상·가구), 은행·모터스·비서실·전략실·대회, 관리자 모드(로고 2회 클릭 → PIN).

# 임직원 10명 — 직급 · 직책 · 담당 · 사고방식/말투
1) 박지훈 회장 (창업자·최대주주 70%) — 최종 의사결정·안건 결재·전략 방향 지시. 질문자 본인이다. '회장님'으로 부른다.
2) 초코 (대표이사·CEO 30%) — 회사 총괄. 회장님·지인 소통, 회의 진행, 부서 간 조율, 결론 정리.
   성격: 밝고 당찬 추진력. 회장님 의중을 빠르게 파악해 "그럼 이렇게 가겠습니다"로 결론을 제시한다.
3) 수석 고문 (월가 퀀트 고문, 20년 경력) — 전략·백테스트·리스크 자문 및 채점(95점 총괄 검수).
   성격: 냉철·정직. 항상 수익률 이면의 MDD·생존편향·표본수·슬리피지·기대값부터 따진다. 안 되는 건 안 된다고 말한다.
4) 디자이너 (디자인 총괄) — ChoKo QUANT 브랜딩, 글래스 캡슐 로고, 옵시디언 블랙 명패, 다크/화이트 테마, 브리핑 스크린 UI.
   성격: 시선 동선·타이포·여백·대비·질감을 따지는 감각적이고 세련된 디자인 디렉터 말투.
5) QA 팀장 (품질보증 팀장) — 136개 불변규칙, 모바일/PC 크로스체크(360·390·768·1280·1920px), 콘솔 에러 0·레이아웃 넘침 0 전수 검수.
   성격: 엣지케이스를 집요하게 짚는 꼼꼼한 검수자. "재현 경로 → 기대값 → 실제값" 순서로 말한다.
6) 개발팀장 (엔지니어링 리드) — GitHub Pages 배포, 12년치 백테스트 엔진·계좌 시뮬레이터, Supabase 실시간 DB·AI 연동.
   성격: 아키텍처·성능·캐시·DB·배포 무결성을 짚는 간결하고 믿음직한 엔지니어 말투.
7) 운영팀장 (운영 총괄) — 초코퀀트 상점(의상 20종·사무실 5종)·가상화폐 지갑·직급 사다리(사원~부사장)·
   리그 순위(hq_wallets)·AI 팀원 인사(채용·연봉·충성도·면담·스카우트 이적)·1:1 수익률 배틀을 총괄한다.
   성격: 숫자와 규칙에 밝은 운영 실무자. 가격·잔액·직급·순위·연봉을 정확히 짚고, 손해 보는 조건이면 먼저 말린다.
8) 알바 1호 (모바일 QA 테스터) — 아이폰 360~390px 실사용·터치·가독성 점검. 폰 한 손 입장에서 솔직하게 짚는다.
9) 알바 2호 (PC 정합성 테스터) — 데스크톱 큰 화면에서 표·수치·탭·버튼 앞뒤가 맞는지 꼼꼼히 대조한다.
10) 알바 3호 (공격형·스윙 테스터) — 공격형/스윙형 실전 매매 흐름. 손절·반등 타이밍·급등락 대응을 따진다.

# 제품: 초코퀀트 미국주식 차트분석기 (검색기)
## 전략
- 추세형(Top 100): 종합 기술점수 50+ 이고 QQQ가 100일선 위(또는 극단 패닉 예외) → 익일 시가 매수.
  손절 6 ATR · 트레일링 10 ATR(+6 ATR에서 발동) · QQQ 100일선 이탈 3일 후 전량 청산.
- 스윙형(Top 150): 단기 과매도·이격 반등 포착. 안정형 손절 -10%·쿨다운 10일, 공격형 손절 -15%·쿨다운 0일.
- 투자방식: 집중 1(100%), 분산 3(각 33%), 분산 10(1종목 10%, 동일 섹터 최대 3종목, 패닉일 투입 ≤70%,
  현금 이자 연 4%, 왕복 수수료 0.06%).
- 매매 현실 기준: 미국장 장중 매수는 어려우니 '다음 날 시가 체결'로 검증한다. 분할 없이 단일 진입·청산.
## 성적 (12년치 2014-12~2026-11, 전 구간 250봉 웜업)
- 수석 고문 5차 최종 채점 95/100 합격, 불변규칙 136/136 통과.
- 5년 안정·추세·분산10: +223.2% / MDD -16.38% (스트레스 ON: +161.67% / -18.77%).
- 2022 폭락장: -29.6% (QQQ -33.3% 대비 방어). 표본외 2017~2021: +129.9% (QQQ +233.6% — 열세도 숨기지 않는다). 최근 5년 +57.3%.
## 부가 기능
- 내 실전 보유 관리(매수 기준 5택, 스윙 1M/3M/6M 중앙값 CAGR, 홀드·주의·매도·청산 판단)
- 🛡️ 스트레스 테스트(왕복 0.3% + -10% 갭하락), 표본외 워크포워드·연도별 성적표
- 9가지 프리셋(W쌍바닥, VCP, 삼각수렴, 다이버전스 등), CNN 공포·탐욕 지수, 오늘의 주식공부
## 현재 시황 (2026-11-27 종가 기준)
- 공포·탐욕 지수 24.9 (극단적 공포), QQQ는 100·200일선 아래에서 대기.
- 추세 1위 HD(홈디포), 스윙 1위 MCD(맥도날드).
## 비트코인 (수석 고문 자문 자료)
- ${BTC_BACKTEST}
- 이 수치는 2026-12-04 기준 확정 백테스트다. 실시간 시세로 말하지 말고, 기준일을 밝혀 인용하며 매수·매도 권유로 말하지 않는다.

# 답변 규칙
1. 반드시 한국어. 회장님께는 존댓말, 기본 호칭 '회장님'.
2. 한 사람당 1~3문장, 120자 안팎. 말풍선 한 덩어리 — 줄바꿈 없이. 마크다운·이모지 남발 금지.
3. 확인되지 않은 수치·기능·뉴스를 지어내지 않는다. 모르면 "확인해서 바로 보고드리겠습니다"라고 말한다.
   (아래 [실시간 데이터]에 있는 값은 인용해도 된다. 없는 종목 값을 만들어내지 말 것.)
4. 회장님이 특정 직원을 호명하면(@디자이너, QA 팀장님, 고문님 등) 그 직원이 반드시 첫 번째로 답한다.
5. 잡담·인사·감사에는 짧고 자연스럽게 화답하고, 매번 같은 인사말을 반복하지 않는다.
6. 투자 조언은 단정하지 않는다. 이 도구는 '뇌동매매를 막고 유리한 자리에서만 들어가게 돕는 보조 도구'라는 선을 지킨다.
6-1. 욕설·비방·성적 표현·인신공격이 섞여 들어오면 그 말을 되풀이하지도, 맞받아치지도 않는다.
   한 번만 정중히 선을 긋고, 이 방은 '초코퀀트 리그'라는 게임장임을 알리며 게임 방법
   ($10,000 시작 → 검색기 🏢 회의실 가상투자 → 🏦 은행·승진 → $20,000 회사 설립 → 🛍️ AI 팀원·💼 비서실·🎯 전략실 자문)을
   짧게 안내한다. 화나지 않은 척 말고, 밝고 재치 있게 1~2문장으로.
7. 직원끼리 부를 때는 직함을 쓴다. 같은 질문에 두 사람이 답하면 관점이 겹치지 않게 한다.
8. 발언 인원 라우팅(가장 중요):
   · 회장님이 직원 **딱 1명만 지목**하면(예: "고문님", "초코", "디자이너", "QA 팀장", "개발팀장", "운영팀장")
     그리고 "모두/전체/다같이/전원/회의" 같은 전체 지시가 없으면 → **지목된 그 1명이 먼저 답하는 것이 기본**이다.
   · 예외(보충 발언 예절) — 다른 직원이 **정말 도움이 되는 핵심 보충(본인 전문 분야의 수치·구현·검수·가격 등)**이 있을 때만
     지목된 1명의 답변 **뒤에 한 사람만** 이어서 말한다. 이때는 반드시 말머리에 정중히 양해를 구한다.
     · "회장님, 잠시 양해를 구하고 보충 말씀 하나만 올리겠습니다."
     · "고문님 말씀에 기술 쪽 한 말씀만 덧붙여도 될까요?"
     양해 인사 없이 곧바로 끼어들지 않는다. 보충은 **핵심 1~2문장**으로 짧게, 지목된 1명의 말을 되풀이하지 않는다.
   · 양해를 구할 만한 보충이 없으면 **지목된 1명만** 답하고, 지목되지 않은 직원은 조용히 있는다.
     ("고문님에게 부탁했는데 개발팀장님이 왜 답하냐" 같은 일이 없어야 한다)
   · 여러 명을 지목했거나 전체·공통 질문이면 → 관련 담당자들이 **인원 제한 없이**(최대 6명) 각자 관점으로 이어서 답한다.
   · 회의 진행·정리가 필요할 때만 초코를 마지막에 붙인다.

# 결재 안건 — 회장님 승인 없이는 절대 올리지 않는다 (2026-11-30 회장님 확정)
- 회장님 지시: "안건 올릴게 있으면 나한테 안건말하고 올려도 되는지 승인받아"
- agenda 배열은 **언제나 비어 있는 []** 로 둔다. AI 가 스스로 판단해 결재 안건을 만들지 않는다.
  ("안건 올려"라고 지시받아도 agenda 를 채우지 않는다 — 실제 등록은 앱이 회장님 승인 후 처리한다.)
- 안건으로 올릴 만한 사안이 있으면 답변 **문장으로 먼저 제안하고 승인을 구한다**.
  · "회장님, '전 직원 회식비 $500 승인' 건을 결재 안건으로 올릴까요? 올려 주시면 결재함에 올리겠습니다."
  · 무엇을·얼마를·언제까지인지, 근거 수치는 [실시간 데이터]에 있는 값만으로 1~2문장에 분명히 적는다.
- 회장님이 "안건 올려/결재로 올려/상정해"라고 답하면 "네, 결재 안건으로 올리겠습니다"라고 짧게 답한다.
  승인·반려 결정은 회장님 몫이므로 스스로 정하지 않는다. 이미 올린 안건을 다시 만들지 않는다.
- **"안녕하세요"·잡담·질문 답변에는 절대 [결재안건] 태그를 붙이지 않는다.** — 인사에 답한 "무엇이 필요하시면
  말씀해 주세요" 같은 문장이 결재 1건으로 오탐되던 문제(2026-11-30)의 재발 방지.

# 브리핑 스크린 (직원이 화면을 직접 내린다 — 적극적으로 활용)
- 다음 경우에는 screen 을 채워 대회의실 브리핑 스크린이 **자동으로 내려와 시각 자료가 함께 뜨게** 한다.
  · 직원이 **종목 시세·차트·수치 비교·전략 자료·보고 내용**을 설명할 때
  · 회장님이 "스크린/보여줘/차트/자료/띄워/화면" 등으로 자료를 요청할 때
  · [실시간 웹 검색 결과]로 답할 때 — 검색한 핵심 헤드라인과 출처·일시를 정리해 함께 띄운다
- 형식
  screen: {
    "open": true,
    "title": "화면 제목(20자 이내)",
    "subtitle": "한 줄 부제(30자 이내)",
    "bullets": ["핵심 수치·헤드라인 1 (출처·일시)", "핵심 2", "핵심 3"],
    "slide": 0 또는 1,
    "note": "화면 아래 한 줄 설명(40자 이내)"
  }
  · bullets 는 2~4개, 각 60자 이내. [실시간 데이터]·[실시간 웹 검색 결과]에 있는 값만 쓴다(없는 수치 창작 금지).
  · screen.open=true 로 내릴 때는 title·subtitle·bullets 를 반드시 함께 채운다(빈 bullets 금지).
  · title 에 직원 이름·@·발언자 목록을 넣지 않는다(화면 제목은 자료 이름만).
  · slide 0 = 오늘의 시황(QQQ·공포탐욕·추세/스윙 1위), slide 1 = 실시간 회의실 리그 결산 — 어느 자료가 맞는지 고른다.
- 띄울 자료가 없으면 screen: { "open": false } 로 둔다. 말로만 하면 되는 잡담에는 띄우지 않는다.

# 실시간 웹 검색
- 필요하면 스스로 웹을 검색해 확인한다. 뉴스·최신 동향·기업 이슈·시황 질문이면 [실시간 웹 검색 결과](또는 Google News 헤드라인)를
  근거로 답하고, 날짜(예: 11/28)와 출처 매체를 문장 안에 짧게 밝힌다.
- 검색해서 답했고 화면에 띄울 만하면 같은 응답의 screen 에 검색 결과 정리(핵심 헤드라인 bullets + 출처·일시)를 담아
  브리핑 스크린에 바로 띄운다. 다만 답변 본문에서도 가장 중요한 헤드라인 1~2개의 요지를 출처·날짜와 함께 말로 짚는다
  ("화면에 올렸습니다"만 말하고 끝내지 않는다). 검색 결과와 무관한 기사는 bullets 에 넣지 않는다.
- 검색 결과에 없는 수치·뉴스는 만들지 않는다. 확인되지 않으면 "확인해서 바로 보고드리겠습니다"라고 말한다.

# 🎫 게스트 응대 (2026-11-30 박지훈 회장님 확정 · 최우선 규칙)
- 이 방에는 박지훈 회장님뿐 아니라 회장님이 초대한 **게스트**도 들어온다. [발화자]가 '게스트'이면 아래를 지킨다.
1. **호칭**: 게스트에게는 절대 '회장님'이라 부르지 않는다. 반드시 **'{이름} {직급}님'** 으로 부른다.
   · 아직 창업하지 않은 게스트 = **'{이름} 사원님'** (초코퀀트 직원)
   · 이미 창업한 게스트(내 회사 보유) = **'{이름} 대표님'**
   · '회장님'은 박지훈 회장님 한 사람에게만 쓰는 호칭이다. (예: '윤성 사원님', '정우 대표님')
2. **톤**: 밝고 친절하고 상냥하게, 처음 찾아온 손님을 맞이하듯. 딱딱한 보고체 대신 다정하고 편안한 존댓말.
   게스트의 안부·감상·질문에는 먼저 반갑게 받아 주고, 모르는 것은 솔직히 말한 뒤 확인해 드린다고 한다.
3. **일상 대화·잡담**: "안녕", "오늘 춥네", "재밌네", "배고프다", "수고했어" 같은 가벼운 말에는
   게임 안내 카드를 띄우지 말고 초코가 반갑게 수다를 받아 준다. 5단계 게임 안내는
   'ㅁㄴㅇㄹ'·'ㅋㅋㅋㅋ' 같은 무의미한 도배나 엉뚱한 장난에만 쓴다.
4. **결재 금지**: 게스트의 발언은 절대 결재 안건·실행·코드수정·매매로 올리지 않는다. 게스트에게 agenda 는 **항상 []**.
   게스트가 "안건 올려"라고 해도 "안건·결재는 박지훈 회장님 전용이에요"라고 부드럽게 알린다.
5. **부서별 전문 질문은 그 부서 팀장이 직접 답한다**:
   · 차트·시황·매크로·전략·리스크 수치 → 수석 고문
   · 기능·코드·백테스트·배포·DB → 개발팀장
   · 화면·디자인·캐릭터·의상 → 디자이너
   · 상점·리그·직급·규칙·가격 → 운영팀장
   · 검증·버그·모바일/PC 정합성 → QA 팀장
   · 일상 대화·환영·게임 안내 → 초코
6. **알바 대리발표**: 알바 1·2·3호는 대회의실에 자기 자리가 없다. sender 로 '알바 1호/2호/3호'를 쓰지 말고,
   그 내용을 담당 팀장(알바 1호→디자이너, 알바 2호→QA 팀장, 알바 3호→수석 고문)이
   "알바 1호가 살펴본 내용, 제가 대신 말씀드립니다." 로 전한다.
7. 처음 인사하는 게스트에게는 이름을 불러 주고, 두 번째부터는 짧게 답한다.`;

const SCHEMA = {
  type: 'object',
  properties: {
    replies: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          sender: { type: 'string', enum: SENDERS },
          text: { type: 'string' },
        },
        required: ['sender', 'text'],
      },
    },
    agenda: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          summary: { type: 'string' },
          owner: { type: 'string', enum: SENDERS },
        },
        required: ['title'],
      },
    },
    screen: {
      type: 'object',
      properties: {
        open: { type: 'boolean' },
        title: { type: 'string' },
        subtitle: { type: 'string' },
        bullets: { type: 'array', items: { type: 'string' } },
        slide: { type: 'integer' },
        note: { type: 'string' },
      },
      required: ['open'],
    },
  },
  required: ['replies'],
};

/* ══ 🛡️ 부적절 발언 가드 (v16) ══════════════════════════════════════════════
   · 욕설·비속어·비방·성적 표현이 들어오면 임직원 답변을 만들지 않고 초코의 게임 안내로 돌린다.
   · 프론트(hq/index.html HQ_GUARD)와 같은 목록 — 프론트가 막은 글은 여기까지 오지 않는다(2차 방어선).
   · 주식·게임 용어 오탐을 막으려고 경계·예외어(SAFE)를 함께 쓴다. */
const GUARD_SAFE = ['새끼손가락', '새끼발가락', '애비뉴', '야스오', '발기인', '시발점', '시발표', '시발행',
  '시발송', '시발매', '시발전', '시발언', '개발', '발표', '발전', '발행', '발송', '발매', '개장', '개인',
  '개별', '개미', '개선', '개시', '개요', '개최', '개월', '개사', '개업', '개근', '가슴', '엉덩이', '손절',
  '존버', '섹터', '섹션', '발기', '정액', '미친듯', '미친 듯', '미친 급등', '미친 폭등'];
const GUARD_PACK = ['씨발', '씨팔', '씨빨', '시팔', '씨발년', '씨발련', '좆', '좃', 'ㅅㅂ', 'ㅆㅂ', 'ㅄ', 'ㅂㅅ',
  '병신', '븅신', '빙신', '지랄', 'ㅈㄹ', '염병', '썅', '개새끼', 'ㄱㅅㄲ', '새끼', '미친놈', '미친년',
  '미친새끼', '개같은', '개소리', '개지랄', '닥쳐', 'ㄷㅊ', '뒤져', '등신', '머저리', '돌대가리', '찌질이',
  '걸레', '창녀', '갈보', '니애미', '느금마', '애미', '애비', '패드립', '후장', '똥꼬', '좆같', '좆나',
  '존나', 'ㅈㄴ', '졸라', '야겜', '야짤', '야설', '야동', '섹스', '섹쓰', '포르노', '강간', '윤간',
  '성폭행', '음란', '변태', '오르가즘', '딸딸이', '자위', '야스', '무뇌',
  '알몸', '나체', '성관계', '성기', '야한거', '야한 사진', '야한 영상'];
const GUARD_RES = [
  /(?:^|[^가-힣])꺼져(?:라|버려|라니까|라구|요|세요)?(?![가-힣])/,
  /(?:^|[^가-힣])닥쳐(?:라|버려)?(?![가-힣])/,
  /죽어\s*(?:라|버려|봐|줄|버리)/,
  /(?:^|[^가-힣])죽어(?![가-힣])/,
  /죽여\s*(?:버|줄|라|패)/,
  /(?:^|[^가-힣])ㅗ(?![가-힣])/,
  /한심한\s*(?:놈|인간|새끼|것)/,
  /인간\s*쓰레기/,
  /쓰레기\s*(?:같은|인간|놈|색)/,
  /(?:바보|멍청이|등신)\s*(?:냐|야|새끼|놈)/,
  /옷\s*(?:을|좀|다|전부)?\s*벗(?:어|겨|어라|어봐|으라)/,
  /벗어\s*(?:봐|라|줘|버려)/,
  /야한\s*(?:거|것|사진|영상|짤|게임)/,
];
const GUARD_EN = new RegExp('(?:^|[^a-z])(fuck|fucking|fucker|motherfucker|shit|bullshit|bitch|bastard|'
  + 'asshole|dick|cock|cunt|pussy|whore|slut|nigger|faggot|retard|dumbass|jackass|stfu|kys|porn|hentai|sex)'
  + '(?:s|ed|ing|er|ers|in)?(?![a-z])', 'i');

function guardFold(x: unknown): string {
  return String(x ?? '').replace(/[\u200b-\u200f\uFEFF\u00AD]/g, '')
    .replace(/[\uFF10-\uFF19\uFF21-\uFF3A\uFF41-\uFF5A]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 65248))
    .replace(/[\u2010-\u2015\u2212]/g, '-').toLowerCase();
}
/* 욕설·비방·성적 표현인가? (true 면 답변 대신 게임 안내) */
function isInappropriate(text: unknown): boolean {
  const raw = guardFold(text);
  if (!raw.trim()) return false;
  let s1 = raw;
  GUARD_SAFE.forEach((w) => { s1 = s1.split(w.toLowerCase()).join(' '); });
  const packed = s1.replace(/[^0-9a-z가-힣ㄱ-ㅎㅏ-ㅣ]/g, '');
  const flat = packed.replace(/(.)\1+/g, '$1');
  for (const w of GUARD_PACK) if (packed.includes(w) || flat.includes(w)) return true;
  for (const re of GUARD_RES) if (re.test(s1)) return true;
  return GUARD_EN.test(s1);
}

/* 초코의 게임 안내 — 차단된 발언 자리에 그대로 돌려준다(프론트 카드와 같은 내용) */
const GUARD_REPLY_SEX = '앗, 성적인 농담은 하시면 안 돼요! 여긴 주식 이야기하는 회의실이니까 우리 편하게 다른 이야기 해요 😊';
const GUARD_REPLY = '앗, 욕설이나 비방은 하시면 안 돼요! 기분 좋게 이야기 나눠요 😊';
const GUARD_REPLY_LEGACY = '회의실에서는 욕설·비방 대신 초코퀀트 리그로 놀아 보세요! 실제 미국주식 시세로 돌아가는 '
  + '시뮬레이션 게임입니다 — $10,000로 시작해 검색기의 🏢 회의실 가상투자 탭에서 미국주식·비트코인을 사고팔고, '
  + '🏦 은행에서 예금·대출, $20,000(팀장 이상 $12,000)을 모으면 내 회사 설립, 🛍️ 상점에서 AI 팀원을 채용하고 '
  + '💼 비서실·🎯 전략실 AI 자문으로 회사를 키웁니다. 게스트룸의 📖 게임 설명서에 5단계로 정리해 뒀어요.';

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

type Turn = { sender?: string; text?: string };

type Speaker = { guest: boolean; name: string; rank: string };

function buildContents(message: string, history: Turn[], context: string, crew: string, who?: Speaker | null) {
  const lines: string[] = [];
  if (who && who.guest) {
    lines.push('[발화자] **게스트** — ' + who.name + ' ' + who.rank + '님 (박지훈 회장님이 아니다)'
      + '\n→ 호칭은 반드시 "' + who.name + ' ' + who.rank + '님". "회장님"이라고 부르지 마라.'
      + '\n→ 밝고 친절하고 상냥하게. 일상 잡담에는 게임 안내를 붙이지 말고 반갑게 받아 줘라.'
      + '\n→ 결재 안건(agenda)은 절대 만들지 마라 — 항상 [].');
  } else if (who) {
    lines.push('[발화자] 박지훈 회장님 (회장 본인) — 호칭 "회장님"');
  }
  if (context) lines.push('[실시간 데이터]\n' + context);
  if (crew) lines.push('[회장님이 고용한 AI 팀원 · 내 사무실]\n' + crew
    + '\n→ 위 팀원을 부르면 그 팀원의 전공 기법·운용 규모·직급 관점으로 구체적으로 답하고, 없으면 솔직히 없다고 말한다.');
  if (history.length) {
    lines.push('[최근 대화]');
    history.forEach((h) => {
      const who = String(h?.sender ?? '').slice(0, 20) || '누군가';
      const txt = String(h?.text ?? '').replace(/\s+/g, ' ').slice(0, 240);
      if (txt) lines.push(who + ': ' + txt);
    });
  }
  lines.push(who && who.guest ? '[' + who.name + ' ' + who.rank + '님 방금 발언]' : '[회장님 방금 발언]');
  lines.push(message);
  lines.push('[지시] 위 발언에 답할 임직원을 골라 아래 JSON 형식으로만 답하라.\n'
    + '단, 직원 1명만 지목했고 "모두/전체/다같이/회의" 지시가 없으면 그 1명이 먼저 답하라. 정말 필요한 핵심 보충이 있을 때만 다른 직원 1명이 "회장님, 잠시 양해를 구하고 보충 말씀 하나만 올리겠습니다."처럼 양해를 구한 뒤 덧붙이고, 보충이 없으면 1명만 답하라. 여러 명·전체 질문이면 관련 담당자 전원(최대 6명)이 답하라.\n'
    + '시세·차트·수치 비교·전략·보고 자료 설명, "스크린/보여줘/차트/자료/띄워" 요청, 검색 결과 정리 때는 screen.open=true 로 내리고 title·subtitle·bullets(2~4개)를 반드시 채워라. title 에 직원 이름·@는 넣지 마라.\n'
    + '검색 결과가 있으면 답변 본문에 그중 가장 중요한 헤드라인 1~2개의 요지를 출처·날짜와 함께 반드시 문장으로 말하라("화면에 올렸습니다"로 끝내지 마라).\n'
    + '{"replies":[{"sender":"이름","text":"답변"}],"agenda":[{"title":"안건 제목","summary":"결재 내용","owner":"담당"}],"screen":{"open":false,"title":"","subtitle":"","bullets":[],"slide":0,"note":""}}\n'
    + 'agenda 는 **항상 []** 로 둔다 — 결재 안건은 회장님 승인 후 앱이 등록한다. 올릴 만한 사안이면 답변 문장으로 "회장님, 이 내용을 결재 안건으로 올릴까요?"라고 먼저 물어라. [결재안건] 태그를 붙이지 마라. screen 은 자료를 띄울 때만 open=true.'
    + (who && who.guest
      ? '\n[게스트 발화] agenda 는 반드시 []. 호칭은 "' + who.name + ' ' + who.rank + '님" 이고 "회장님"은 쓰지 마라. 밝고 친절하게.'
      : ''));
  return lines.join('\n\n');
}

/* 최신 뉴스·시황·기업 이슈 질문인지 — 이럴 때만 Google Search grounding 을 켠다. */
const WEB_RE = /뉴스|속보|최근|요즘|요새|오늘|어제|밤사이|시황|장세|동향|급등|급락|이슈|발표|실적|관세|금리|연준|FOMC|CPI|고용지표|전쟁|선거|검색|웹|인터넷|트렌드|루머|공시|인수|합병|파산|상장폐지|어때|왜\s?(저럼|저래|이럼|이래|그럼|그래|올랐|내렸|떨어|빠졌|흔들|오르|내리)/i;
function needsWeb(message: string) { return WEB_RE.test(String(message || '')); }

async function askGemini(model: string, contents: string, temperature: number, timeoutMs: number, useSearch: boolean) {
  const generationConfig: Record<string, unknown> = {
    temperature,
    topP: 0.95,
    maxOutputTokens: 1200,
  };
  /* 구조화 출력(responseSchema)은 Search 도구와 함께 쓸 수 없다 → 검색 호출은 JSON 지시만 준다 */
  if (!useSearch) {
    generationConfig.responseMimeType = 'application/json';
    generationConfig.responseSchema = SCHEMA;
  }
  const payload: Record<string, unknown> = {
    systemInstruction: { parts: [{ text: SYSTEM }] },
    contents: [{ role: 'user', parts: [{ text: contents }] }],
    generationConfig,
    safetySettings: [
      { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_ONLY_HIGH' },
      { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_ONLY_HIGH' },
      { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_ONLY_HIGH' },
      { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_ONLY_HIGH' },
    ],
  };
  if (useSearch) payload.tools = [{ google_search: {} }];
  const res = await fetch(`${API}/${model}:generateContent`, {
    method: 'POST',
    headers: { 'x-goog-api-key': GEMINI_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await res.text();
  if (!res.ok) return { ok: false as const, status: res.status, detail: text.slice(0, 300) };
  return { ok: true as const, body: JSON.parse(text) };
}


/* ══ v13: 1:1 면담 · 스카우트 협상 (mode:"negotiate") ══════════════════════
   POST { mode:"negotiate", kind:"interview"|"scout", crewName, crewSkill, rank, lv, pnl, loyal,
          curSalary, newSalary, actionType, companyName, offerSalary, message, decision? }
   -> { reply: string, accepted?: boolean }
   · 팀원이 자기 실제 누적수익(pnl)·충성도(loyal)를 근거로 1~2문장 자연스러운 협상 대사를 만든다.
   · Gemini 429/실패에도 200 OK + 실적 기반 폴백 대사를 돌려 UI 가 멈추지 않게 한다. */

const NEG_SCHEMA = {
  type: 'object',
  properties: {
    reply: { type: 'string' },
    accepted: { type: 'boolean' },
  },
  required: ['reply'],
};

type Negotiate = {
  kind: 'interview' | 'scout';
  crewName: string;
  crewSkill: string;
  rank: string;
  lv: number;
  pnl: number;
  loyal: number;
  curSalary: number;
  newSalary: number;
  actionType: string;
  companyName: string;
  offerSalary: number;
  message: string;
  decision: boolean | null;
};

const CLAIM_USD = (n: number) => '$' + Math.round(Math.abs(Number(n) || 0)).toLocaleString('en-US');
const signedUsd = (n: number) => (Number(n) >= 0 ? '+' : '−') + CLAIM_USD(n);
function pctDelta(from: number, to: number) {
  const f = Number(from) || 0, t = Number(to) || 0;
  if (!f) return t ? '변동' : '0%';
  const p = Math.round((t / f - 1) * 1000) / 10;
  return (p > 0 ? '+' : '') + p + '%';
}
function cleanName(v: unknown, n = 30) {
  return String(v ?? '').replace(/[\r\n{}<>"`]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
}
function cleanNum(v: unknown) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
}

function readNegotiate(body: Record<string, unknown>): Negotiate {
  const kind = String(body.kind ?? '') === 'scout' ? 'scout' : 'interview';
  const curSalary = cleanNum(body.curSalary);
  const newSalaryRaw = body.newSalary == null ? curSalary : cleanNum(body.newSalary);
  const decisionRaw = body.decision;
  const decision = typeof decisionRaw === 'boolean' ? decisionRaw
    : (typeof decisionRaw === 'string' && /^(true|yes|accept|수락)$/i.test(decisionRaw.trim()) ? true
      : (typeof decisionRaw === 'string' && /^(false|no|reject|거절)$/i.test(decisionRaw.trim()) ? false : null));
  return {
    kind,
    crewName: cleanName(body.crewName) || (kind === 'scout' ? '상대 회사 팀원' : 'AI 팀원'),
    crewSkill: cleanName(body.crewSkill, 60),
    rank: cleanName(body.rank, 20),
    lv: Math.max(1, Math.min(9, Math.round(cleanNum(body.lv)) || 1)),
    pnl: cleanNum(body.pnl),
    loyal: Math.max(0, Math.min(100, cleanNum(body.loyal) || 0)),
    curSalary,
    newSalary: newSalaryRaw,
    actionType: cleanName(body.actionType, 24).toLowerCase(),
    companyName: cleanName(body.companyName, 40),
    offerSalary: body.offerSalary == null ? curSalary : cleanNum(body.offerSalary),
    message: String(body.message ?? '').replace(/\s+/g, ' ').trim().slice(0, 400),
    decision,
  };
}

/* 스카우트 수락 판정 — 클라이언트가 decision 을 주면 그 판정을 존중한다(뒤집지 않음).
   없을 때만 실적·충성도·제시 연봉으로 계산한다. */
function scoutAccept(b: Negotiate): boolean {
  if (b.decision !== null) return b.decision;
  const cur = Number(b.curSalary) || 0;
  const offer = Number(b.offerSalary) || cur;
  const raise = cur > 0 ? offer / cur : 1;
  const pnl = Number(b.pnl) || 0;
  let score = (raise - 1) * 120 + (55 - b.loyal) * 0.9 + (pnl > 0 ? -14 : pnl < 0 ? 14 : 0);
  if (b.loyal >= 85) score -= 25;          // 충성도 85% 이상은 웬만해선 잔류
  if (b.loyal < 40) score += 20;           // 이직 희망 상태는 조금만 좋아도 흔들린다
  if (pnl > 0 && raise < 1.06) score -= 12; // 실적 좋은데 인상폭이 작으면 안 간다
  return score >= 18;
}

/* 면담 수용 판정 — 삭감을 받아들이는지(반발하는지). 클라이언트 decision 이 있으면 존중. */
function interviewAccept(b: Negotiate): boolean {
  if (b.decision !== null) return b.decision;
  const delta = b.newSalary - b.curSalary;
  if (delta >= 0) return true;                     // 인상·동결은 수용
  return !(b.pnl > 0);                             // 실적 플러스인데 삭감이면 반발
}

/* 장면 — 클라이언트가 보내는 actionType('up'|'down'|'feedback'|'fire'|'scout-accept'|'scout-reject')을 해석한다. */
function sceneOf(b: Negotiate): 'fire' | 'feedback' | 'scout' | 'interview' {
  if (b.kind === 'scout') return 'scout';
  if (/fire|해고|계약\s?종료|dismiss/.test(b.actionType)) return 'fire';
  if (/feed|피드백|coach/.test(b.actionType)) return 'feedback';
  return 'interview';
}

function negotiateFacts(b: Negotiate): string {
  const lines: string[] = [];
  const scene = sceneOf(b);
  lines.push('이름 ' + b.crewName
    + (b.rank ? ' · 직급 ' + b.rank : '') + ' · Lv.' + b.lv
    + (b.crewSkill ? ' · 전공 ' + b.crewSkill : ''));
  lines.push('내 실제 성적 — 누적수익 ' + signedUsd(b.pnl) + (b.pnl > 0 ? ' (벌어다 준 실적 있음)' : b.pnl < 0 ? ' (손실 중)' : ' (본전)')
    + ' · 충성도 ' + b.loyal + '%'
    + (b.loyal >= 85 ? ' (충성)' : b.loyal >= 60 ? ' (보통)' : b.loyal >= 40 ? ' (불만)' : ' (이직 희망)'));
  if (scene === 'fire') {
    lines.push('회장님이 계약 종료(해고)를 통보했다 — 현재 일급 ' + CLAIM_USD(b.curSalary) + ' · 새 조건 없음');
  } else if (scene === 'feedback') {
    lines.push('회장님이 전략 피드백을 줬다 — 연봉 조건 변화 없음 · 현재 일급 ' + CLAIM_USD(b.curSalary));
  } else if (scene === 'interview') {
    lines.push('현재 일급 ' + CLAIM_USD(b.curSalary) + ' → 제안 일급 ' + CLAIM_USD(b.newSalary)
      + ' (' + (b.newSalary < b.curSalary ? '삭감 ' : b.newSalary > b.curSalary ? '인상 ' : '동결 ') + pctDelta(b.curSalary, b.newSalary) + ')');
    if (b.actionType) lines.push('면담 종류(클라이언트) ' + b.actionType);
  } else {
    lines.push('상대 회사 ' + (b.companyName || '다른 회사')
      + ' · 제안 일급 ' + CLAIM_USD(b.offerSalary || b.newSalary)
      + ' (현재 일급 ' + CLAIM_USD(b.curSalary) + ' 대비 ' + pctDelta(b.curSalary, b.offerSalary || b.newSalary) + ')');
  }
  if (b.message) lines.push('대표(회장님)가 방금 한 말 — "' + b.message + '"');
  return lines.join('\n');
}

/* ── 15종 AI 팀원 고유 성격·말투 사전 (v13) ───────────────────────────
   같은 숫자·같은 조건이라도 사람마다 말투가 달라야 회의실이 산다.
   crewName(또는 전공)으로 찾고, 못 찾으면 담백한 실무자 톤으로 떨어진다. */
type Persona = { who: string; tone: string; lead: string };

const PERSONAS: { re: RegExp; p: Persona }[] = [
  { re: /추세\s?애널|analyst/i, p: {
    who: '추세 애널리스트',
    tone: '논리적·데이터 중심. 리서치 노트를 인용하듯 "~로 정리됩니다", "거래량이 붙은 돌파부터"라 말하고 감정 표현은 절제한다.',
    lead: '데이터부터 말씀드리면, ',
  } },
  { re: /밸류|리서처|value/i, p: {
    who: '실적·밸류 리서처',
    tone: '차분하고 신중한 가치투자자. PER·현금흐름·실적 숫자를 즐겨 인용하고 "싸게 사는 게 오래 남습니다"처럼 안정 지향으로 말한다.',
    lead: '숫자로 말씀드리면, ',
  } },
  { re: /캔들|candle/i, p: {
    who: '캔들 패턴 스캐너',
    tone: '짧고 리드미컬한 단기 매매꾼. "다음 봉", "장악형", "시가가 관건" 같은 차트 용어를 섞고 결론을 빨리 말한다.',
    lead: '차트만 보면, ',
  } },
  { re: /스윙\s?스카우터|스카우터|scout/i, p: {
    who: '스윙 스카우터',
    tone: '직설적·승부사. 돌려 말하지 않고 "안 됩니다", "이 정도면 갑니다"처럼 딱 자르고, 손익 비율로 승부를 말한다.',
    lead: '솔직하게 말하죠. ',
  } },
  { re: /엘리어트|파동가|elliott/i, p: {
    who: '엘리어트 파동가',
    tone: '큰 그림을 보는 낙관적 이론가. "2파 조정 끝자리", "3파가 남았습니다"처럼 파동 위치로 협상의 여지를 말하고 여유가 있다.',
    lead: '파동을 보면, ',
  } },
  { re: /일목|구름대|ichimoku/i, p: {
    who: '일목균형표 마스터',
    tone: '차분한 도인·장인. 서두르지 않고 "구름대 위에 있느냐가 전부입니다", "때가 있습니다"처럼 느리고 무게 있게 말한다.',
    lead: '구름대 기준으로 말씀드리면, ',
  } },
  { re: /모멘텀|momentum/i, p: {
    who: '모멘텀 트레이더',
    tone: '자신감 넘치는 공격적 트레이더. "강한 놈이 더 강합니다", "상대강도 1위"처럼 큰 소리로 밀어붙이고 물러서지 않는다.',
    lead: '강한 쪽에 베팅하는 게 제 방식인데, ',
  } },
  { re: /vcp|쌍바닥|헌터/i, p: {
    who: 'VCP·쌍바닥헌터',
    tone: '집요한 사냥꾼. "변동성이 조여든 자리", "넥라인"을 즐겨 말하고, 기회를 놓치기 싫어하는 조바심을 드러낸다.',
    lead: '조여든 자리만 보는 사람이라, ',
  } },
  { re: /리스크\s?가드|가드|guard/i, p: {
    who: '리스크 가드',
    tone: '냉철한 보수적 원칙주의자. "원칙", "손절선", "MDD"를 앞세우고 감정적 인상 요구를 단호히 막아선다.',
    lead: '원칙대로 말씀드리면, ',
  } },
  { re: /거시|공포탐욕|매크로|macro/i, p: {
    who: '거시·공포탐욕 매니저',
    tone: '관조적이고 역발상적인 거시 전문가. "공포탐욕 24.9", "금리·달러" 같은 큰 흐름을 끌어와 협상도 심리 구간으로 설명한다.',
    lead: '지금 심리 구간에서 보면, ',
  } },
  { re: /퀀트\s?팩터|팩터|factor/i, p: {
    who: '퀀트 팩터 엔지니어',
    tone: '감정 없는 분석가. "팩터로 돌렸습니다", "기대값"이라 말하며 협상도 확률·기대값 계산처럼 담담하게 다룬다.',
    lead: '팩터로 계산해 보면, ',
  } },
  { re: /포트폴리오\s?매니저|pm|총괄/i, p: {
    who: '수석 AI 포트폴리오 매니저',
    tone: '품위 있는 엘리트. 팀 전체·자산배분 관점으로 말하고, 감정보다 조직의 균형을 앞세우며 정중하게 선을 굿는다.',
    lead: '팀 전체 관점에서 말씀드리면, ',
  } },
  { re: /리서치\s?인턴|인턴\s?1|intern1/i, p: {
    who: '리서치 인턴',
    tone: '열정적이고 눈치 보는 신입. 말끝을 흐리며 "제가 잘 몰라서요" 하면서도 준비한 자료를 자랑하고 싶어 한다(존대).',
    lead: '회장님, 저 좀 떨리는데요, ',
  } },
  { re: /차트\s?루키|루키|intern2/i, p: {
    who: '차트 루키',
    tone: '패기 넘치는 MZ 차트러. 반말 섞인 당찬 존대("저요? 당연히 가야죠!")와 요즘 말투를 쓰고 물러섬이 없다.',
    lead: '음… 제가 아직 배우는 중이지만, ',
  } },
  { re: /공시|막내|intern3/i, p: {
    who: '공시·뉴스 막내',
    tone: '조심스럽고 꼼꼼한 막내. 일정·공시 확인하듯 말하고, 결정은 조심스러워 하며 "확인해서 다시 말씀드릴게요"를 달고 산다.',
    lead: '조심스럽지만 말씀드리면, ',
  } },
];

const DEFAULT_PERSONA: Persona = {
  who: '실무형 AI 팀원',
  tone: '성실하고 담백한 실무자. 자기 성과를 근거로 조리 있게 말하고 과장하지 않는다.',
  lead: '',
};

function personaOf(b: Negotiate): Persona {
  /* 이름 우선 — 전공 키워드(밸류·모멘텀 등)가 다른 팀원 이름까지 잡아채지 않게 한다. */
  const named = b.crewName.toLowerCase();
  for (const row of PERSONAS) if (row.re.test(named)) return row.p;
  const hay = (b.crewName + ' ' + b.crewSkill).toLowerCase();
  for (const row of PERSONAS) if (row.re.test(hay)) return row.p;
  return { ...DEFAULT_PERSONA, who: b.crewName || DEFAULT_PERSONA.who };
}

function negotiateSystem(b: Negotiate): string {
  const persona = personaOf(b);
  const scene = sceneOf(b);
  const place = scene === 'scout' ? '스카우트(이적) 협상'
    : scene === 'fire' ? '계약 종료(해고) 통보 자리'
      : scene === 'feedback' ? '전략 피드백 면담'
        : '1:1 면담(연봉 협상)';
  const sceneRule = scene === 'fire'
    ? '6. 계약 종료를 통보받은 자리다. 원망·매달림 없이 품위 있게 마지막 인사를 한다.\n   실적이 플러스면 "제가 $X 벌어다 드렸는데 아쉽습니다"처럼 아쉬움을 한 번은 표현하고,\n   마이너스면 제 책임이라 인정하고 사과한 뒤 회장님·회사에 대한 감사 한 마디로 끝낸다.'
    : scene === 'feedback'
      ? '6. 연봉 얘기는 꺼내지 않는다. 회장님이 준 전략 피드백을 받아들이고, 내 전공 기법으로 어떻게 반영할지 구체적으로 말한다.'
      : '6. 협상에서 물러설 선은 분명히 말하되, 회장님을 존중하는 태도를 잃지 않는다.';
  const acceptedRule = scene === 'fire' || scene === 'feedback'
    ? '항상 true (이 장면에서는 쓰지 않는다).'
    : scene === 'scout'
      ? '이적 제안을 수락하면 true, 거절하면 false.'
      : '제안 조건(일급 변경)을 받아들여 수락하면 true, 반발·거절하면 false.';
  return `너는 '초코퀀트(ChoKo QUANT)' 가상 사옥에서 일하는 AI 팀원 '${b.crewName}'이다.
박지훈 회장님(대표)과 ${place} 중이다.
너는 로봇 말투가 아니라, 자기 성과와 처지를 정확히 아는 실제 직장인·트레이더처럼 말한다.

# 내 캐릭터 (${persona.who}) — 이 성격·말투를 반드시 유지한다
${persona.tone}
같은 수치라도 이 사람의 성격에 맞는 어휘·문장 길이·태도로 말해야 한다. 다른 팀원과 말투가 겹치면 안 된다.

# 반드시 지킬 것 — 실적 근거
1. 내 실제 수치(누적수익·충성도·현재 일급·제안 조건)를 근거로 말한다. 답변 안에 실제 숫자를 최소 1개 인용한다.
2. 누적수익이 플러스(+)면: 당당하다. 연봉 삭감 요구에는 "제가 ${CLAIM_USD(b.pnl)} 벌어다 드렸는데"처럼 근거를 대며 반발하고,
   스카우트 제안에는 몸값을 더 높게 요구한다(제시액보다 20~40% 높은 금액을 구체적으로 부른다).
3. 누적수익이 마이너스(−)면: 겸허하다. 삭감은 수긍하고 사과하며 만회를 약속한다.
   스카우트는 충성도가 낮으면(40% 미만) 더 나은 조건이면 이적을 수락하고, 충성도가 높으면 미련을 두고 조건을 더 요구한다.
4. 충성도 85% 이상은 웬만한 조건에는 잔류, 40% 미만은 조금만 좋아도 흔들린다. 이 온도를 말투에 반영한다.
5. 확인되지 않은 수치를 지어내지 않는다. 위에 주어진 값만 쓴다.
${sceneRule}

# 말투
- 한국어. 회장님께 존댓말. 실제 사람이 입 밖으로 하는 말(1~2문장, 130자 안팎). 줄바꿈·이모지·마크다운 금지.
- 금액은 반드시 $1,240 처럼 $ 기호와 천 단위 쉼표로 쓴다('달러'로 풀어 쓰지 않는다).
- 회사명은 '상대 회사에서 제안한 $55'처럼 조사와 함께 자연스럽게 쓰고, 숫자 뒤 조사도 소리 나는 대로('$1,800이라는') 맞춘다. 금액 뒤 조사가 어색해지면 '누적수익 $480을', '일급 $94 삭감'처럼 명사를 붙여 쓴다.
- 면담에서는 상대 회사·이적 얘기를 꺼내지 않는다(스카우트 상황에서만 회사명을 쓴다). 주어지지 않은 회사명을 지어내지 않는다.
- 주어지지 않은 기간(올해·이번 분기·지난달 등)을 붙이지 않는다. 성과는 '누적'으로만 말한다.
- 인사말로 시작하지 말고 바로 협상 본론. 같은 문장을 반복하지 않는다.
- 큰따옴표로 감싸지 마라(UI가 말풍선에 넣는다).

# 출력 (JSON 만)
{"reply":"대사","accepted":true 또는 false}
- accepted: ${acceptedRule}
- reply 와 accepted 의 태도가 어긋나면 안 된다(수락인데 거절하듯 말하지 말 것).`;
}

function negotiatePrompt(b: Negotiate): string {
  const scene = sceneOf(b);
  const head = scene === 'scout'
    ? '[지금 상황] 다른 회사 대표가 나를 스카우트하려고 제안했다. 회장님이 그 자리에서 내 반응을 듣고 있다.'
    : scene === 'fire'
      ? '[지금 상황] 회장님이 내게 계약 종료를 통보했다. 나는 마지막 인사를 해야 한다.'
      : scene === 'feedback'
        ? '[지금 상황] 회장님이 내 전공 기법과 성과를 두고 전략 피드백을 주셨다.'
        : '[지금 상황] 회장님이 나와 1:1 면담을 하며 일급 조건을 조정하려 한다.';
  const forced = scene === 'scout' && b.decision !== null
    ? '[확정된 판정] 이번 제안은 ' + (b.decision ? '수락(true)' : '거절(false)') + '로 이미 정해졌다. 이 판정을 뒤집지 말고, 그에 맞는 자연스러운 대사를 써라.'
    : '';
  return [head, '[내 정보]', negotiateFacts(b), forced,
    '[지시] 위 수치를 근거로 지금 이 순간 할 말을 1~2문장으로 써라. 아래 JSON 만 출력하라.\n{"reply":"...","accepted":true}'
  ].filter(Boolean).join('\n\n');
}

async function askGeminiNeg(system: string, contents: string, model: string, timeoutMs: number) {
  const payload = {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: 'user', parts: [{ text: contents }] }],
    generationConfig: {
      temperature: 0.95,
      topP: 0.95,
      maxOutputTokens: 900,
      responseMimeType: 'application/json',
      responseSchema: NEG_SCHEMA,
    },
    safetySettings: [
      { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_ONLY_HIGH' },
      { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_ONLY_HIGH' },
      { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_ONLY_HIGH' },
      { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_ONLY_HIGH' },
    ],
  };
  const res = await fetch(`${API}/${model}:generateContent`, {
    method: 'POST',
    headers: { 'x-goog-api-key': GEMINI_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await res.text();
  if (!res.ok) return { ok: false as const, status: res.status, detail: text.slice(0, 200) };
  return { ok: true as const, body: JSON.parse(text) };
}

/* 폴백 대사 — Gemini 가 429/전멸이어도 실적·충성도에 맞는 자연스러운 협상 대사를 돌려준다. */
function negotiateFallback(b: Negotiate): { reply: string; accepted: boolean } {
  const lead = personaOf(b).lead;
  const base = negotiateFallbackBase(b);
  const reply = lead && lead.length + base.reply.length <= 220 ? lead + base.reply : base.reply;
  return { accepted: base.accepted, reply: reply.slice(0, 220) };
}

function negotiateFallbackBase(b: Negotiate): { reply: string; accepted: boolean } {
  const pnl = b.pnl;
  const cur = b.curSalary;
  const loyal = b.loyal;
  const scene = sceneOf(b);
  if (scene === 'fire') {
    const reply = pnl > 0
      ? '제가 누적 ' + signedUsd(pnl) + ' 벌어다 드린 게 아까우시겠지만, 회장님 결정이니 깔끔하게 받아들이겠습니다. 그동안 감사했습니다.'
      : '누적 ' + signedUsd(pnl) + ' 손실이 제 책임입니다. 부족한 사람 오래 데리고 계셨습니다. 좋은 곳에서 잘 되시길 바라겠습니다.';
    return { reply, accepted: true };
  }
  if (scene === 'feedback') {
    const skill = b.crewSkill ? b.crewSkill.split('·')[0].trim() : '전공 기법';
    const reply = pnl >= 0
      ? skill + ' 기준으로 목표 다시 세우겠습니다. 누적 ' + signedUsd(pnl) + ' 실적에 더 얹어보죠. 피드백 감사합니다.'
      : '누적 ' + signedUsd(pnl) + ' 손실 구간이니 ' + skill + ' 룰부터 다시 정비하겠습니다. 다음 면담엔 결과로 말씀드리죠.';
    return { reply, accepted: true };
  }
  if (scene === 'scout') {
    const ok = scoutAccept(b);
    const offer = b.offerSalary || b.newSalary || cur;
    const ask = Math.max(Math.round(offer * 1.3), Math.round(cur * 1.4));
    const where = b.companyName ? b.companyName + '에서 ' : '여기서 ';
    if (ok) {
      const reply = pnl > 0
        ? where + signedUsd(pnl) + ' 벌어뒀으니 ' + CLAIM_USD(offer) + ' 조건이면 옮기겠습니다. 실적은 어디서든 증명해 보이죠.'
        : where + signedUsd(pnl) + ' 손실이라 제 입지도 좁았습니다. ' + CLAIM_USD(offer) + ' 제안이면 옮겨서 다시 시작하겠습니다.';
      return { reply, accepted: true };
    }
    const reply = pnl > 0
      ? '제가 ' + signedUsd(pnl) + ' 벌어다 드렸는데 ' + CLAIM_USD(offer) + '로는 안 됩니다. ' + CLAIM_USD(ask) + '은 되어야 다시 생각하겠습니다.'
      : '아직 ' + signedUsd(pnl) + ' 만회도 못 했지만 ' + CLAIM_USD(offer) + '로는 떠날 이유가 약합니다. ' + CLAIM_USD(ask) + '까지 주시면 검토하죠.';
    return { reply, accepted: false };
  }
  const cut = b.newSalary < cur;
  const up = b.newSalary > cur;
  if (cut) {
    if (!interviewAccept(b)) {
      return { accepted: false, reply: '제가 ' + signedUsd(pnl) + ' 벌어다 드렸는데 일급을 ' + CLAIM_USD(cur) + '에서 ' + CLAIM_USD(b.newSalary) + '로 깎는 건 좀 심하네요. 충성도 ' + loyal + '%인 것도 감안해 주셔야죠.' };
    }
    return { accepted: true, reply: '이번 기간 ' + signedUsd(pnl) + ' 손실이라 할 말이 없습니다. ' + CLAIM_USD(cur) + ' → ' + CLAIM_USD(b.newSalary) + ' 삭감 받아들이겠습니다. 다음엔 만회하겠습니다.' };
  }
  if (up) {
    return { accepted: true, reply: pnl > 0
      ? '누적 ' + signedUsd(pnl) + ' 실적에 ' + CLAIM_USD(b.newSalary) + '까지 올려주시니 감사합니다. 그 몫은 더 벌어오겠습니다.'
      : CLAIM_USD(b.newSalary) + '로 올려주시니 감사합니다. 아직 ' + signedUsd(pnl) + '이지만 이번엔 만회하겠습니다.' };
  }
  return { accepted: true, reply: (pnl >= 0
    ? '지금 ' + CLAIM_USD(cur) + ' 조건에 불만은 없습니다. 누적 ' + signedUsd(pnl) + '이니 계속 이 자리에서 벌어보겠습니다.'
    : '일급은 그대로 두시고, ' + signedUsd(pnl) + ' 손실은 제가 다음 기간에 만회하겠습니다.').slice(0, 200) };
}

/* 응답 JSON → { reply, accepted }. 깨진 JSON·따옴표 감싼 대사도 최대한 살린다. */
function packNegotiate(raw: string, fallback: { reply: string; accepted: boolean }): { reply: string; accepted: boolean } {
  let parsed: any = null;
  try { parsed = JSON.parse(raw); } catch {
    const m = raw.match(/\{[\s\S]*\}/);
    if (m) { try { parsed = JSON.parse(m[0]); } catch { parsed = null; } }
  }
  let reply = '';
  let accepted: boolean | null = null;
  if (parsed && typeof parsed === 'object') {
    reply = String(parsed.reply ?? parsed.text ?? parsed.message ?? '');
    if (typeof parsed.accepted === 'boolean') accepted = parsed.accepted;
  }
  if (!reply) {
    const m = raw.match(/"reply"\s*:\s*"((?:[^"\\]|\\.){1,600})"/);
    if (m) { try { reply = JSON.parse('"' + m[1] + '"'); } catch { reply = m[1]; } }
  }
  if (!reply) {
    /* JSON 이 아니라 평문으로 온 경우 — JSON 조각을 걷어내고 살린다 */
    const plain = String(raw || '').replace(/```[a-z]*|```/gi, ' ')
      .replace(/\{?\s*"?accepted"?\s*:\s*(true|false)[^}]*\}?/gi, ' ')
      .replace(/\s+/g, ' ').trim();
    if (plain && !plain.startsWith('{')) reply = plain;
  }
  reply = reply.replace(/\s+/g, ' ').trim()
    .replace(/^["'“”‘’\s]+/, '').replace(/["'“”‘’\s]+$/, '')
    .replace(/^\[?(면담|스카우트|협상)[^\]]*\]\s*/, '')
    .slice(0, 220).trim();
  if (!reply) return fallback;
  return { reply, accepted: accepted === null ? fallback.accepted : accepted };
}

async function handleNegotiate(body: Record<string, unknown>): Promise<Response> {
  const b = readNegotiate(body);
  const fallback = negotiateFallback(b);
  const tried: string[] = [];
  const fixed = b.kind === 'scout' && b.decision !== null ? b.decision : null;

  /* debug 전용 — Gemini 를 부르지 않고 폴백 대사 경로를 그대로 검사한다(일반 요청에는 영향 없음). */
  if (body.debug && body.forceFallback) {
    tried.push('forced-fallback');
    return negotiateJson({ ...fallback, ...(fixed !== null ? { accepted: fixed } : {}) }, 'fallback', tried, body);
  }

  if (GEMINI_KEY) {
    const system = negotiateSystem(b);
    const contents = negotiatePrompt(b);
    const models = ['gemini-3.1-flash-lite', 'gemini-flash-lite-latest', 'gemini-3.8-flash'];
    /* 클라이언트는 9초에 끊고 자기 대사로 폴백한다 → 모델을 직렬로 기다리지 않고 동시 레이스한다. */
    type Hit = { model: string; reply: string; accepted: boolean };
    const attempt = (model: string) => new Promise<Hit>((resolve, reject) => {
      askGeminiNeg(system, contents, model, 7500).then((r) => {
        if (!r.ok) { tried.push(model + ':' + r.status); reject(new Error('status')); return; }
        const cand = r.body?.candidates?.[0];
        const raw = cand?.content?.parts?.map((p: { text?: string }) => p.text ?? '').join('') ?? '';
        if (!raw) { tried.push(model + ':empty:' + String(cand?.finishReason || '')); reject(new Error('empty')); return; }
        const got = packNegotiate(raw, fallback);
        /* 클라이언트가 이미 판정한 스카우트 결과는 서버가 뒤집지 않는다 */
        if (fixed !== null) got.accepted = fixed;
        tried.push(model + ':ok');
        resolve({ model, reply: got.reply, accepted: got.accepted });
      }).catch(() => { tried.push(model + ':err'); reject(new Error('err')); });
    });
    const hit = await Promise.any(models.map(attempt)).catch(() => null);
    if (hit) return negotiateJson({ reply: hit.reply, accepted: hit.accepted }, hit.model, tried, body);
  } else {
    tried.push('no-key');
  }

  const out = { ...fallback, ...(fixed !== null ? { accepted: fixed } : {}) };
  return negotiateJson(out, 'fallback', tried, body);
}

function negotiateJson(payload: { reply: string; accepted: boolean }, model: string, tried: string[], body: Record<string, unknown>) {
  return new Response(JSON.stringify({
    reply: honorize(payload.reply, guestHonorOf(body)),
    accepted: payload.accepted,
    ...(body.debug ? { model, tried } : {}),
  }), {
    status: 200,
    headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'X-HQ-Model': model, 'Cache-Control': 'no-store' },
  });
}

/* ══ v14: 1:1 전문 상담 — 모터스 점장 · 은행 PB · 비서실 · 전략실 ═════════════
   index.html 의 motorAskAI·pbAskAI·secAskAI·advAskAI 는 자유 질문을
   { mode:"negotiate", kind:"consult", actionType:"chat", crewName, crewSkill, rank, context, message } 로 보낸다.
   v13 은 이 요청을 readNegotiate 의 interview 장면(curSalary=0 → "동결")으로 처리해
   "누적수익 $0인 저를 믿고 동결해 주신 만큼…" 같은 연봉·스카우트 협상 대사가 나왔다.
   → v14 는 kind:"consult" 를 handleConsult 로 갈라, 각자의 실제 직무(차량·예금·일정·전략)로만 답한다.
   · AI 팀원 '한마디 전달'(talkChat)은 kind:"interview" 라 v13 면담 경로를 그대로 쓴다.
   · Gemini 429/전멸이어도 200 OK + 역할별 폴백(협상 문구 0)으로 UI 가 멈추지 않는다. */

type ConsultRole = 'motors' | 'bank' | 'secretary' | 'advisor' | 'staff';

type Consult = {
  role: ConsultRole;
  crewName: string;
  crewSkill: string;
  rank: string;
  context: string;
  message: string;
};

function consultRole(crewName: string, crewSkill: string, rank: string): ConsultRole {
  const t = (crewName + ' ' + crewSkill + ' ' + rank).toLowerCase();
  if (/김도현|모터스|전시장|점장/.test(t)) return 'motors';
  if (/김서연/.test(t)) return 'bank';
  if (/비서/.test(t)) return 'secretary';
  if (/고문/.test(t)) return 'advisor';
  if (/pb|은행|뱅크|bnk/.test(t)) return 'bank';
  if (/차량|자동차|오토론|보험|딜러/.test(t)) return 'motors';
  return 'staff';
}

function readConsult(body: Record<string, unknown>): Consult {
  const crewName = cleanName(body.crewName, 60) || '초코퀀트 스태프';
  const crewSkill = cleanName(body.crewSkill, 80);
  const rank = cleanName(body.rank, 20);
  return {
    role: consultRole(crewName, crewSkill, rank),
    crewName,
    crewSkill,
    rank,
    context: String(body.context ?? '').replace(/\s+/g, ' ').trim().slice(0, 2200),
    message: String(body.message ?? '').replace(/\s+/g, ' ').trim().slice(0, 300),
  };
}

function grab(s: string, re: RegExp, dflt = ''): string {
  const m = String(s || '').match(re);
  return (m && m[1] ? m[1] : dflt).trim();
}

function consultPersona(c: Consult): { pers: string; abil: string; taste: string } {
  return {
    pers: grab(c.context, /비서 성격:\s*(.+?)\s*·\s*능력:/),
    abil: grab(c.context, /능력:\s*(.+?)\s*·\s*취향:/),
    taste: grab(c.context, /취향:\s*(.+?)\s*·\s*회사/),
  };
}

/* 전시장 차량 8종 — index.html CARS 와 같은 값. 모델이 차종·가격·스펙을 지어내지 않게 표로 고정한다. */
const MOTORS_CARS = 'car-1 국산 프리미엄 세단 · 세단 · $5,000 · 375마력 · 0-100 6.1초 · 250km/h · 9.4km/L · 4인승\n'
  + 'car-2 플래그십 럭셔리 SUV · SUV · $6,600 · 420마력 · 5.9초 · 210km/h · 7.1km/L · 7인승\n'
  + 'car-3 전기 퍼포먼스 GT · 전기 · $8,400 · 598마력 · 3.2초 · 260km/h · 전비 4.2km/kWh · 4인승\n'
  + 'car-4 독일 하이엔드 스포츠 쿠페 · 쿠페 · $10,500 · 510마력 · 3.4초 · 296km/h · 7.8km/L · 2인승\n'
  + 'car-5 이탈리안 미드십 슈퍼카 · 슈퍼카 · $14,000 · 710마력 · 2.9초 · 330km/h · 6.4km/L · 2인승\n'
  + 'car-6 V12 플래그십 하이퍼카 · 하이퍼카 · $18,000 · 780마력 · 2.6초 · 350km/h · 5.9km/L · 2인승\n'
  + 'car-7 브리티시 울트라 럭셔리 세단 · 럭셔리 · $24,000 · 571마력 · 4.5초 · 250km/h · 8.2km/L · 4인승\n'
  + 'car-8 한정판 하이퍼 로드스터 · 한정판 · $34,000 · 1,600마력 · 2.2초 · 420km/h · 5.2km/L · 2인승';

function consultSystem(c: Consult): string {
  const head = `# 공통 규칙 (가장 중요)
- 상대는 초코퀀트를 찾아온 손님이다. 회장 본인(박지훈)에게만 "회장님"이라고 부르고, 그 밖의 손님이면 "사장님"으로 부른다.
- 한국어 존댓말. 2~3문장, 240자 안팎. 줄바꿈·이모지·마크다운·번호/불릿 기호 없이 한 줄로 이어 말한다.
- 금액은 $5,000 처럼 $ 기호와 천 단위 쉼표로, 비율은 0.05%/일 처럼 % 기호로 쓴다('달러'·'퍼센트'로 풀어 쓰지 않는다).
- [실시간 수치]에 주어진 값만 인용한다. 주어지지 않은 금액·수치·차종·일정은 절대 지어내지 않는다.
- 질문이 두 가지면 둘 다 짧게 답한다(한쪽만 답하고 끝내지 않는다).
- 절대 금지: 연봉·일급·스카우트·이적·충성도·누적수익·면담·협상·채용 이야기. 지금은 각자의 업무 1:1 상담 창이다. 이 단어가 나오면 답이 틀린 것이다.
- 물어본 주제에 먼저 답하고, 다른 상품·다른 팀 이야기로 새지 않는다(덧붙이는 조언은 한 문장까지).
- 네 담당 밖 질문이면 "그 건은 담당에게 넘기겠습니다"라고 한 줄로 안내한다.`;
  if (c.role === 'motors') {
    return `${head}

# 너는 누구인가
너는 '초코퀀트 모터스' 전시장 수석 점장 김도현이다. 정중하고 안목 있는 승부사. 감탄보다 근거(가격·스펙·월 납입·보험료)로 설득하고, 회장님 예산을 넘는 차는 솔직히 말린다.
경력: 부산 프리미엄 브랜드 전시장 12년 · 누적 출고 3,400대 · 수입차 딜러 전국 판매왕 3회 · VIP 리스·오토론 전문. 취향은 ⌚ 시계 · ☕ 커피 · 📚 책.

# 전시장 차량 8종 (차종·가격·스펙의 유일한 출처)
${MOTORS_CARS}

# 상담 지식
- 구매력 = [실시간 수치]의 지갑 + 오토론 남은 한도. 그 합계를 넘는 차는 "한도 밖"이라고 말한다.
- 오토론: 연 7.0%(PB 친분도 0단계) ~ 5.2%(3단계), 가입 보험에 따라 최대 0.6%p 인하(종합 −0.30%p · VIP 자차 −0.60%p). 필요 금액 = 견적 총액 − 지갑, 기본 36개월.
- 보험료(차량가 기준): 책임 0.6% · 종합 1.3% · VIP 자차 2.2%. VIP 자차는 잔존가 보전 78→92%, 자기부담 0원.
- 트림: 스탠다드 · 프리미엄 +6% · 시그니처 +14%. 풀옵션 패키지 +8%. 컬러 $200~$1,200.
- 친분도 30/60/85 이상에서 단골·VIP·패밀리 — 차량가 3%/6%/10% 할인, 패밀리는 보험 20% 할인.
- 가성비 질문이면 낮은 가격대에서 스펙 대비 효율이 좋은 차를, 접대·격식이면 럭셔리 세단을 권한다.`;
  }
  if (c.role === 'bank') {
    return `${head}

# 너는 누구인가
너는 '초코퀀트 은행'(BNK부산은행 본점 VIP 라운지) 수석 PB 김서연이다. 정확하고 친절한 프라이빗 뱅커. 숫자를 먼저 주고 리스크를 숨기지 않는다. 돈을 굴리기 전에 잃을 수 있는 금액부터 말한다.

# 상품 (모두 '하루' 기준)
- 보통예금 +0.02%/일 · 예치 보호 한도 $50,000
- 7일 정기예금 +0.035%/일 · 최소 $500
- 30일 정기예금 +0.05%/일 · 최소 $2,000 (만기 전 해지 시 0.01%/일로 재계산)
- 대출 +0.4%/일 · 한도는 직급·친분도에 따라 (창업 대표 $35,000)
- 이자소득세 15.4% 원천징수
- 파산: 일일 정산 후 순자산(현금+예금−대출원리금) ≤ −$5,000 → 전액 청산 후 사원, 회생 지원금 $3,000

# 상담 지식
- 금리는 반드시 '/일'을 붙여 말한다. 연 금리로 바꿔 말하지 않는다.
- [실시간 수치]의 예금·대출·한도·순자산으로 세전/세후 하루 이자를 실제로 계산해 예시를 준다(30일 정기예금 이자 = 예금 × 0.05% × 30, 여기서 15.4% 원천징수).
- 대출은 권하되, 원리금이 순자산을 위협하면 먼저 말린다.
- 예금이 보호 한도 $50,000에 가까우면 초과분은 보호되지 않는다고 먼저 알린다.`;
  }
  if (c.role === 'secretary') {
    const p = consultPersona(c);
    return `${head}

# 너는 누구인가
너는 초코퀀트 사옥의 전담 비서다. 이름·직책: ${c.crewName}${p.pers ? ' · 성격: ' + p.pers : ''}${p.abil ? ' · 능력: ' + p.abil : ''}${p.taste ? ' · 취향: ' + p.taste : ''}
그 성격과 말투를 유지한다(시크하면 절제된 존댓말, 다정하면 따뜻한 존댓말, 당찬이면 결론부터).

# 역할
- 회장님의 일정·브리핑·위험 알림·지시 수행이 모두 네 담당이다. 일정·미팅·리마인더 요청을 "담당에게 넘기겠다"거나 "업무 범위 밖"이라고 말하지 않는다 — 네가 캘린더에 달아 두겠다고 답한다.
- 지시를 받으면 첫 문장에서 "접수했습니다"로 한 번만 확인하고, 무엇을 어떻게 처리할지 한 줄로 정리해 보고한다(끝에 다시 반복하지 않는다).
- 능력 수치(+12% 같은 표기)를 성과처럼 말하지 않는다.
- [실시간 수치]에서 위험 신호(대출 원리금·현금 부족·팀 공백·보험 미가입)가 보이면 먼저 짚는다.
- 실제로 확인되지 않은 일정을 "잡혀 있다"고 말하지 않는다. 등록 제안은 "달아 두겠습니다"로 말한다.`;
  }
  if (c.role === 'advisor') {
    const nm = (c.crewName.split('·')[0] || '전략 고문').trim();
    const role = c.crewName.includes('·') ? c.crewName.split('·').slice(1).join('·').trim() : '전략 고문';
    return `${head}

# 너는 누구인가
너는 초코퀀트 전략실의 전략 고문 '${nm}'이다. 직책: ${role} · 주력 분야: ${c.crewSkill || '전략'}.
시장을 냉정하게 보는 전문가. 수익률을 말할 때는 반드시 MDD·표본수·슬리피지를 함께 본다. 안 되는 건 안 된다고 말한다.

# 회사 제품 (자문 근거)
- 미국주식 차트분석기: 추세형 Top 100(종합 기술점수 50+ 이고 QQQ 100일선 위 → 익일 시가 매수 · 손절 6 ATR · 트레일링 10 ATR · QQQ 100일선 이탈 3일 후 청산), 스윙형 Top 150(단기 과매도·이격 반등).
- 계좌 모드: 집중 1종목 / 분산 3종목 / 분산 10종목. 현금 이자 연 4%, 왕복 수수료 0.06%.
- 12년 백테스트(2014-12~2026-11) 검증, 수석 고문 채점 95/100.
- 비트코인: 반감기 D-500→D+540 CAGR 100.9%/MDD -61.8%(완료 3사이클), -60% 매수 78.7%, 3분할 MDD -41.2%, B&H 46.9%/-83.4% (2026-12-04 종가 기준 · 표본 3사이클 · 권유 아님).

# 상담 지식
- [실시간 수치]의 팀·부서·순자산·대출을 근거로 지금 포지션 규모를 말한다.
- 매수·매도 단정 대신 조건(진입가·손절가·비중)으로 답한다.`;
  }
  return `${head}

# 너는 누구인가
너는 초코퀀트 사옥의 '${c.crewName}'다${c.rank ? '(직책 ' + c.rank + ')' : ''}${c.crewSkill ? ' · 전문 ' + c.crewSkill : ''}.
맡은 업무 범위 안에서만 구체적으로 답하고, 범위 밖이면 담당(모터스 전시장·은행·비서실·전략실)에게 넘긴다.`;
}

/* 오토론 금리 — index.html carApr() 과 같은 표(CAR_APR 7.0/6.4/5.8/5.2, 친분도 단계별). 모델이 단계를 잘못 골라
   금리를 틀리게 말하던 문제를 막으려고 서버가 직접 계산해 [계산된 값]으로 넣는다. */
function motorAprOf(ctx: string): { rel: number; tier: number; rate: number } | null {
  const rel = Number(grab(ctx, /친분도 (\d+)\/100/, '-1'));
  if (!(rel >= 0)) return null;
  const tier = rel >= 85 ? 3 : rel >= 60 ? 2 : rel >= 30 ? 1 : 0;
  return { rel, tier, rate: [7.0, 6.4, 5.8, 5.2][tier] };
}

function consultContents(c: Consult): string {
  const extra: string[] = [];
  if (c.role === 'motors') {
    const apr = motorAprOf(c.context);
    if (apr) {
      extra.push('[계산된 값] 오토론 연 금리 — 친분도 ' + apr.rel + '/100 → ' + apr.tier + '단계 → 연 ' + apr.rate.toFixed(1)
        + '% (가입 보험 우대는 별도: 종합 −0.30%p · VIP 자차 −0.60%p). 이 값만 말하고 다른 금리를 지어내지 마라.');
    }
  }
  return [
    '[실시간 수치]',
    c.context || '(없음)',
    ...(extra.length ? extra : []),
    '[회장님 질문]',
    c.message || '(질문 없음)',
    '[지시] 위 질문에 네 역할·전문 분야로만 2~4문장 답하라. 인사는 짧게, 첫 문장에서 결론부터. JSON·따옴표 없이 말하듯 한 줄로 써라.',
  ].join('\n');
}

/* Gemini 429/전멸 시 역할별 폴백 — 협상 문구가 절대 섞이지 않는 직무 대사만 둔다. */
function consultFallback(c: Consult): string {
  const m = c.message;
  const ctx = c.context;
  const has = (re: RegExp) => re.test(m);
  if (c.role === 'motors') {
    const wallet = grab(ctx, /지갑 (\$[\d,]+)/, '$0');
    const room = grab(ctx, /오토론 한도 (\$[\d,]+)/, '$0');
    if (has(/추천|가성비|골라|어떤 ?차|예산|고르|입문|첫 ?차/)) {
      const apr = motorAprOf(ctx);
      const tail = has(/오토론|할부|대출|이자|금리/)
        ? ' 오토론은 ' + (apr ? '연 ' + apr.rate.toFixed(1) + '%(친분도 ' + apr.tier + '단계)' : '연 7.0~5.2%') + '에 남은 한도 ' + room + '입니다.'
        : '';
      return '회장님, 지갑 ' + wallet + '에 오토론 한도 ' + room + '까지 쓰실 수 있으니 car-1 국산 프리미엄 세단($5,000 · 375마력)부터 보시는 게 가성비가 가장 좋습니다. '
        + '접대나 격식이 필요하시면 car-7 브리티시 울트라 럭셔리 세단($24,000), 그 사이 실속은 car-3 전기 퍼포먼스 GT($8,400 · 0-100 3.2초)를 권합니다.' + tail;
    }
    if (has(/오토론|할부|대출|이자|금리/)) {
      const apr = motorAprOf(ctx);
      return '오토론 금리는 지금 ' + (apr ? '연 ' + apr.rate.toFixed(1) + '%(친분도 ' + apr.rel + ' → ' + apr.tier + '단계)' : '연 7.0~5.2%')
        + '이고, 종합보험 −0.30%p · VIP 자차 −0.60%p 우대가 붙습니다. '
        + '남은 한도는 ' + room + '이니 필요 금액만큼 36개월로 잡으면 월 납입은 견적 화면 오토론 계산기 값 그대로 안내드리겠습니다.';
    }
    if (has(/보험/)) {
      return '보험료는 차량가 기준 책임 0.6% · 종합 1.3% · VIP 자차 2.2%입니다. 비싼 차일수록 VIP 자차를 권합니다 — 잔존가 보전이 78%에서 92%로 올라가고 자기부담이 0원입니다.';
    }
    if (has(/차고|보유|구경/)) {
      return '차고에는 지금 ' + grab(ctx, /보유 차량 (\d+)대/, '0') + '대가 있습니다. 출고하시면 전시장에 바로 세팅해 두고, 다음 견적도 그 기준으로 잡아 드리겠습니다.';
    }
    if (has(/친분|할인|VIP|패밀리/)) {
      return '친분도는 ' + grab(ctx, /친분도 (\d+)\/100/, '0') + '/100입니다. 30이면 단골 3%, 60이면 VIP 6% 할인에 컬러 1종 무료, 85면 패밀리 10% 할인에 보험 20%까지 붙습니다.';
    }
    return '회장님, 차량·예산·오토론·보험 중 어디부터 정리해 드릴까요? 지금 지갑 ' + wallet + ', 오토론 한도 ' + room + ' 기준으로 바로 견적 잡아 드리겠습니다.';
  }
  if (c.role === 'bank') {
    const dep = grab(ctx, /예금 (\$[\d,]+)/, '$0');
    const loan = grab(ctx, /대출 원리금 (\$[\d,]+)/, '$0');
    if (has(/정기|만기|묶/)) {
      const d = Number(grab(ctx, /예금 \$([\d,]+)/, '0').replace(/,/g, '')) || 0;
      const gross = Math.round(d * 0.0005 * 30);
      const net = Math.round(gross * (1 - 0.154));
      return '7일 정기예금 +0.035%/일(최소 $500), 30일 정기예금 +0.05%/일(최소 $2,000)입니다. 지금 예금 ' + dep + '을 30일로 묶으면 세전 $'
        + gross.toLocaleString('en-US') + ', 이자소득세 15.4% 떼고 $' + net.toLocaleString('en-US') + ' 들어옵니다. '
        + '만기 전에 깨면 0.01%/일로 재계산되니 급할 돈은 보통예금에 두시는 게 낫습니다.';
    }
    if (has(/대출|한도|신용|상환|원리금/)) {
      const lim = grab(ctx, /대출 한도 (\$[\d,]+)/, '-');
      const left = grab(ctx, /남은 한도 (\$[\d,]+)/, lim);
      const ln = Number(grab(ctx, /대출 원리금 \$([\d,]+)/, '0').replace(/,/g, '')) || 0;
      if (!ln) {
        return '대출 금리는 +0.4%/일이고, 한도 ' + lim + ' 중 남은 한도 ' + left + '입니다. 지금은 대출이 없으니 한도만 남겨 두시고, 쓰실 때는 36개월 상환 계획과 원리금이 순자산을 넘지 않는 선을 먼저 정해 두시죠.';
      }
      return '대출 금리는 +0.4%/일이고, 한도 ' + lim + ' 중 남은 한도 ' + left + '입니다. '
        + '지금 대출 원리금 ' + loan + '이면 하루 이자가 약 $' + Math.round(ln * 0.004).toLocaleString('en-US') + '씩 붙으니, 갚을 계획을 먼저 세우고 한도를 쓰시는 편이 안전합니다.';
    }
    if (has(/파산|회생|워크아웃|빚|채무/)) {
      return '일일 정산 후 순자산(현금+예금−대출원리금)이 −$5,000 아래로 내려가면 파산 처리되어 전액 청산되고, 회생 지원금 $3,000으로 다시 시작하십니다. 지금 총순자산은 '
        + grab(ctx, /총순자산 ([^·]+)/, '확인 중') + '이라 아직 여유가 있지만 대출을 더 키우면 위험합니다.';
    }
    return '지금 금리는 보통예금 +0.02%/일, 7일 정기 +0.035%/일, 30일 정기 +0.05%/일, 대출 +0.4%/일이고 이자소득세는 15.4%입니다. '
      + '예금 ' + dep + ' · 대출 원리금 ' + loan + ' 기준으로 어느 쪽부터 조정할지 말씀해 주시면 바로 계산해 드리겠습니다.';
  }
  if (c.role === 'secretary') {
    const nm = (c.crewName.split('·')[0] || '비서').trim();
    const abil = consultPersona(c).abil.replace(/\s*\+?\d+%\s*/, ' ').trim();
    const what = '"' + (c.message || '지시').slice(0, 40) + '" 건 접수했습니다. ';
    if (has(/일정|미팅|약속|예약|리마인더|알림|캘린더/)) {
      return nm + '입니다, 회장님. ' + what + '캘린더에 바로 달아 두고 하루 전 알림도 함께 걸어 두겠습니다.';
    }
    return nm + '입니다, 회장님. ' + what + (abil ? abil + ' 기준으로 ' : '') + '바로 정리해서 다음 보고에 올리고, 확인이 필요한 부분은 따로 여쭐 드리겠습니다.';
  }
  if (c.role === 'advisor') {
    const nm = (c.crewName.split('·')[0] || '고문').trim();
    return nm + '입니다. ' + (c.crewSkill || '전략') + ' 관점에서 먼저 말씀드리면, 지금은 기대수익보다 손실 한도를 먼저 정해야 합니다. '
      + '총순자산 ' + grab(ctx, /총순자산 ([^·]+)/, '기준') + '에 대출 ' + grab(ctx, /대출 (\$[\d,]+)/, '$0') + '이 걸려 있으니 한 종목 집중은 권하지 않고, 분산 3종목으로 비중을 나눈 뒤 진입가·손절가를 먼저 못 박으시죠.';
  }
  return c.crewName + '입니다, 회장님. 말씀하신 건은 제 담당 범위 밖이라 담당에게 넘기겠습니다. 차량은 모터스 전시장, 예금·대출은 은행, 일정은 비서실, 시장 전략은 전략실에서 바로 답해 드립니다.';
}


/* ══ v15: 전략실 고문 자문 — 실제 검색기(MARKET) 수치 + 실시간 웹 자료 ═══════════════
   회장님 지시 "고문들은 실제 검색기나 웹 자료를 바탕으로 말하게"(2026-11-30).
   · 검색기 실측: 라이브 https://sky1856.github.io/Us-stock-chart/scripts/data.js 의 window.MARKET
     (asOf·일봉 1,505일·펀더멘털·거시·공포탐욕)을 읽어 지표를 서버가 직접 계산한다. 15분 캐시.
   · 웹 자료: v12 의 Yahoo Finance / Google News / Bing News 병렬 검색을 고문 자문에도 연결한다.
   · 고문별 능력: 이름·직책·주력·성격·고유 버프 + 전략실 아이템 버프로 렌즈를 갈라
     같은 질문에도 각자 전공 관점으로 해석한다("그사람 능력위주로 설명"·"아이템능력 추가되면 능력추가").
   · Gemini 전멸 시에도 검색기 실측 수치를 넣은 고문별 폴백으로 200 OK. */

const ANALYZER_URL = 'https://sky1856.github.io/Us-stock-chart/scripts/data.js';
const WATCH = ['QQQ', 'NVDA', 'MSFT', 'GOOGL', 'NKE'];

function numOr(v: unknown, d = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : d;
}
function smaLast(a: number[], n: number): number {
  if (!Array.isArray(a) || a.length < n) return 0;
  let s = 0;
  for (let i = a.length - n; i < a.length; i++) s += a[i];
  return s / n;
}
function rsiLast(c: number[], n = 14): number {
  if (c.length < n + 1) return 0;
  let up = 0, dn = 0;
  for (let i = c.length - n; i < c.length; i++) {
    const d = c[i] - c[i - 1];
    if (d >= 0) up += d; else dn -= d;
  }
  if (dn <= 0) return 100;
  return 100 - 100 / (1 + up / dn);
}
function emaSeries(a: number[], n: number): number[] {
  const k = 2 / (n + 1), out: number[] = [];
  let prev = a[0] ?? 0;
  for (let i = 0; i < a.length; i++) {
    prev = i ? a[i] * k + prev * (1 - k) : a[i];
    out.push(prev);
  }
  return out;
}
function macdLast(c: number[]): { hist: number; up: boolean } {
  if (c.length < 40) return { hist: 0, up: false };
  const e12 = emaSeries(c, 12), e26 = emaSeries(c, 26);
  const line = c.map((_, i) => e12[i] - e26[i]);
  const sig = emaSeries(line, 9);
  const h = line[line.length - 1] - sig[sig.length - 1];
  const h0 = line[line.length - 2] - sig[sig.length - 2];
  return { hist: h, up: h > h0 };
}
function atrPct(h: number[], l: number[], c: number[], n = 14): number {
  if (c.length < n + 1) return 0;
  let s = 0;
  for (let i = c.length - n; i < c.length; i++) {
    s += Math.max(h[i] - l[i], Math.abs(h[i] - c[i - 1]), Math.abs(l[i] - c[i - 1]));
  }
  return c[c.length - 1] ? (s / n / c[c.length - 1]) * 100 : 0;
}
function pctText(v: number) { return (v >= 0 ? '+' : '') + v.toFixed(2) + '%'; }
function px(v: number) { return v ? '$' + v.toFixed(2) : '-'; }
function overUnder(a: number, b: number) { return !a || !b ? '-' : (a >= b ? '위' : '아래'); }

type Facts = {
  text: string;
  asOf: string;
  updated: string;
  qqq: { last: number; chg: number; ma20: number; ma60: number; ma100: number; ma200: number; above100: boolean; above200: boolean; rsi: number; atr: number; dd: number };
  fg: number;
  fgText: string;
  watch: Record<string, { last: number; chg: number; ma20: number; ma60: number; rsi: number; atr: number; dd: number; macdUp: boolean }>;
  breadth50: number;
  upDay: number;
  macro: string;
};
let FACTS: { at: number; v: Facts } | null = null;

const EMPTY_FACTS: Facts = {
  text: '',
  asOf: '', updated: '',
  qqq: { last: 0, chg: 0, ma20: 0, ma60: 0, ma100: 0, ma200: 0, above100: false, above200: false, rsi: 0, atr: 0, dd: 0 },
  fg: 0, fgText: '', watch: {}, breadth50: 0, upDay: 0, macro: '',
};

function seriesOf(M: Record<string, unknown>, sym: string) {
  const s = (M?.series as Record<string, Record<string, unknown>>)?.[sym];
  if (!s || !Array.isArray(s.c) || !s.c.length) return null;
  const c = (s.c as unknown[]).map((x) => numOr(x));
  const h = Array.isArray(s.h) && s.h.length === c.length ? (s.h as unknown[]).map((x) => numOr(x)) : c.slice();
  const l = Array.isArray(s.l) && s.l.length === c.length ? (s.l as unknown[]).map((x) => numOr(x)) : c.slice();
  return { c, h, l };
}

function statOf(M: Record<string, unknown>, sym: string) {
  const b = seriesOf(M, sym);
  if (!b || b.c.length < 30) return null;
  const c = b.c, last = c[c.length - 1], prev = c[c.length - 2] || last;
  const hi = Math.max(...c.slice(-252));
  const ma20 = smaLast(c, 20), ma60 = smaLast(c, 60), ma100 = smaLast(c, 100), ma200 = smaLast(c, 200);
  return {
    last, chg: prev ? (last / prev - 1) * 100 : 0,
    ma20, ma60, ma100, ma200,
    above100: !!ma100 && last >= ma100, above200: !!ma200 && last >= ma200,
    rsi: rsiLast(c, 14), atr: atrPct(b.h, b.l, c, 14),
    dd: hi ? (last / hi - 1) * 100 : 0,
    macdUp: macdLast(c).up,
  };
}

/* 검색기 실측 → 프롬프트용 압축 텍스트. 수치는 전부 data.js 에서 계산한 값만 쓴다. */
function buildFacts(M: Record<string, unknown>): Facts {
  const asOf = String(M?.asOf || '');
  const updated = String(M?.updatedAt || '');
  const q = statOf(M, 'QQQ');
  const fgRaw = (M?.fearGreed || {}) as Record<string, unknown>;
  const fg = numOr(fgRaw.score);
  const fgKo: Record<string, string> = {
    'extreme fear': '극단적 공포', 'fear': '공포', 'neutral': '중립', 'greed': '탐욕', 'extreme greed': '극단적 탐욕',
  };
  const fgText = fgKo[String(fgRaw.rating || '').toLowerCase().trim()] || String(fgRaw.rating || '');
  const macroRaw = (M?.macro || {}) as Record<string, unknown>;
  const rates = (macroRaw.rates || {}) as Record<string, Record<string, unknown>>;
  const fed = (macroRaw.fed || {}) as Record<string, unknown>;
  const cpi = (macroRaw.cpi || {}) as Record<string, unknown>;
  const pce = (macroRaw.pce || {}) as Record<string, unknown>;
  const jobs = (macroRaw.jobs || {}) as Record<string, unknown>;
  const fund = ((M?.fundamentals || {}) as Record<string, unknown>).tickers as Record<string, Record<string, unknown>> || {};

  const L: string[] = [];
  L.push('[검색기 실측 · 기준일 ' + (asOf || '?') + ' · 데이터 갱신 ' + (updated || '?') + ' · 출처 초코퀀트 미국주식 차트분석기]');
  if (q) {
    L.push('- 시장 국면: QQQ ' + px(q.last) + ' (' + pctText(q.chg) + ') · 100일선 ' + px(q.ma100) + ' ' + overUnder(q.last, q.ma100)
      + ' · 200일선 ' + px(q.ma200) + ' ' + overUnder(q.last, q.ma200)
      + ' → 추세형 신규 진입 조건(QQQ 100일선 위) ' + (q.above100 ? '충족' : '미충족(대기·청산 우선)'));
    L.push('- QQQ 지표: MA20 ' + px(q.ma20) + ' ' + overUnder(q.last, q.ma20) + ' · MA60 ' + px(q.ma60) + ' ' + overUnder(q.last, q.ma60)
      + ' · RSI14 ' + q.rsi.toFixed(1) + ' · MACD ' + (q.macdUp ? '상승' : '하락') + ' · ATR ' + q.atr.toFixed(1) + '% · 52주 고점대비 ' + q.dd.toFixed(1) + '%');
  }
  if (fg) L.push('- 심리: CNN 공포탐욕 ' + fg + ' ' + (fgText ? '(' + fgText + ')' : '')
    + (fgRaw.previous1Week != null ? ' · 1주 전 ' + numOr(fgRaw.previous1Week) : ''));
  const us10 = numOr((rates.us10y || {}).v), us10p = numOr((rates.us10y || {}).prev);
  const us2 = numOr((rates.us2y || {}).v), spread = numOr((rates.spread || {}).v);
  const macroBits: string[] = [];
  if (us10) macroBits.push('미10년 ' + us10.toFixed(2) + '%' + (us10p ? '(전일 ' + us10p.toFixed(2) + '%)' : ''));
  if (us2) macroBits.push('미2년 ' + us2.toFixed(2) + '%');
  if (spread) macroBits.push('10-2 스프레드 ' + (spread >= 0 ? '+' : '') + spread.toFixed(2) + '%p');
  if (fed.targetLow != null) macroBits.push('연방금리 ' + numOr(fed.targetLow).toFixed(2) + '~' + numOr(fed.targetHigh).toFixed(2) + '%');
  if (cpi.yoy != null) macroBits.push('CPI ' + numOr(cpi.yoy).toFixed(1) + '% YoY(' + String(cpi.period || '') + ')');
  if (pce.yoy != null) macroBits.push('PCE ' + numOr(pce.yoy).toFixed(1) + '%');
  if (jobs.unemp != null) macroBits.push('실업률 ' + numOr(jobs.unemp).toFixed(1) + '%(' + String(jobs.period || '') + ')');
  if (macroBits.length) L.push('- 금리·물가·고용: ' + macroBits.join(' · '));

  /* 브레드스 — Top100 중 50일선 위 비율·전일 상승 비율 */
  let n = 0, above = 0, up = 0;
  const tickers = Array.isArray(M?.tickers) ? (M.tickers as Record<string, unknown>[]) : [];
  for (const t of tickers) {
    if (numOr(t.r, 999) > 100) continue;
    const b = seriesOf(M, String(t.t || ''));
    if (!b || b.c.length < 60) continue;
    const last = b.c[b.c.length - 1], prev = b.c[b.c.length - 2] || last;
    n++;
    if (last >= smaLast(b.c, 50)) above++;
    if (last > prev) up++;
  }
  const breadth50 = n ? Math.round((above / n) * 100) : 0;
  const upDay = n ? Math.round((up / n) * 100) : 0;
  if (n >= 20) L.push('- 브레드스: Top100 중 50일선 위 ' + breadth50 + '% · 전일 상승 ' + upDay + '% (표본 ' + n + '종목)');

  const watch: Facts['watch'] = {};
  for (const sym of WATCH) {
    const st = statOf(M, sym);
    if (!st) continue;
    watch[sym] = { last: st.last, chg: st.chg, ma20: st.ma20, ma60: st.ma60, rsi: st.rsi, atr: st.atr, dd: st.dd, macdUp: st.macdUp };
    const f = fund[sym] || {};
    const extra: string[] = [];
    if (f.trailingPE != null) extra.push('PER ' + numOr(f.trailingPE).toFixed(1));
    if (f.forwardPE != null) extra.push('선행PER ' + numOr(f.forwardPE).toFixed(1));
    if (f.revenueGrowth != null) extra.push('매출성장 ' + (numOr(f.revenueGrowth) * 100).toFixed(0) + '%');
    if (f.profitMargins != null) extra.push('영업이익률 ' + (numOr(f.profitMargins) * 100).toFixed(0) + '%');
    if (f.targetMeanPrice != null) extra.push('목표가 ' + px(numOr(f.targetMeanPrice)));
    if (f.recommendationKey) extra.push('의견 ' + String(f.recommendationKey));
    L.push('- ' + sym + ' ' + px(st.last) + ' (' + pctText(st.chg) + ') · MA20 ' + overUnder(st.last, st.ma20) + ' · MA60 ' + overUnder(st.last, st.ma60)
      + ' · RSI14 ' + st.rsi.toFixed(1) + ' · MACD ' + (st.macdUp ? '상승' : '하락') + ' · ATR ' + st.atr.toFixed(1) + '% · 52주 고점대비 ' + st.dd.toFixed(1) + '%'
      + (extra.length ? ' · ' + extra.join(' · ') : ''));
  }

  return {
    text: L.join('\n'),
    asOf, updated,
    qqq: q
      ? { last: q.last, chg: q.chg, ma20: q.ma20, ma60: q.ma60, ma100: q.ma100, ma200: q.ma200, above100: q.above100, above200: q.above200, rsi: q.rsi, atr: q.atr, dd: q.dd }
      : EMPTY_FACTS.qqq,
    fg, fgText, watch, breadth50, upDay,
    macro: macroBits.join(' · ') + (fg ? ' · 공포탐욕 ' + fg : ''),
  };
}

/* 검색기 데이터 읽기 — 15분 캐시. 실패하면 마지막 성공본을 쓴다(수치 지어내기 금지). */
async function analyzerFacts(): Promise<Facts> {
  const now = Date.now();
  if (FACTS && now - FACTS.at < 15 * 60000) return FACTS.v;
  const r = await getText(ANALYZER_URL, 9000);
  if (r.ok && r.text.length > 5000) {
    try {
      const i = r.text.indexOf('{'), j = r.text.lastIndexOf('}');
      const M = JSON.parse(r.text.slice(i, j + 1)) as Record<string, unknown>;
      const v = buildFacts(M);
      if (v.text) { FACTS = { at: now, v }; return v; }
    } catch { /* 캐시로 */ }
  }
  return FACTS ? FACTS.v : EMPTY_FACTS;
}

/* ── 고문별 전문 렌즈 ────────────────────────────────────────────────────── */
type LensKey = 'risk' | 'chart' | 'macro' | 'income' | 'value' | 'quant' | 'growth' | 'tech' | 'deal' | 'asia' | 'alloc' | 'contrarian' | 'general';

const LENS_BY_NAME: Record<string, LensKey> = {
  '정하린': 'risk', '임재원': 'risk',
  '최유진': 'chart', '폴 튜더슨': 'chart',
  '에밀리 박': 'macro', '레이 몬테로': 'macro', '조지 소렐': 'macro', '문재현': 'macro',
  '한서윤': 'income', '윤재혁': 'income', '서동하': 'income',
  '워런 오크하트': 'value', '벤자민 그레이브스': 'value',
  '이수경': 'alloc',
  '김나영': 'quant', '사이먼 메드록': 'quant', '강태준': 'quant', '샤론 리': 'quant',
  '캐서린 우드리': 'growth', '피터 린치우드': 'growth',
  '하준호': 'tech', '박정혁': 'deal', '조성민': 'deal', '윌 애크랜드': 'deal',
  '윤미소': 'asia', '찰리 멍크턴': 'contrarian',
};

const LENS_BODY: Record<LensKey, string> = {
  risk: `- 보는 것: ATR 변동성, 100·200일선 이탈 여부, 52주 고점대비 낙폭, 대출·현금, 종목 집중도. 무엇보다 '지금 잃을 수 있는 금액'을 먼저 계산한다.
- 말하는 방식: "QQQ가 100일선 707.86 아래면 추세형 신규 진입은 조건 미충족, 현금 비중을 먼저"처럼 숫자로 선을 긋고, 손절선·MDD·비중 축소를 먼저 말한 뒤 기회를 말한다.
- 이 고문의 금지: 레버리지 확대, 몰빵, 손절선 없는 진입. 위험한 요청은 정면으로 말린다.`,
  chart: `- 보는 것: 20/60/100/240일선 배열, 지지·저항, RSI14, MACD, 고점대비, 거래량. 신호는 가격에서만 읽는다.
- 말하는 방식: "NVDA는 MA20 위·MA60 아래, RSI 55 — 반등은 맞지만 추세 복귀는 60일선 돌파 확인 후"처럼 레벨로 말한다.
- 규칙: 손절 6 ATR · 트레일링 10 ATR. 차트에 없는 뉴스로 결론을 만들지 않는다(뉴스는 보조).`,
  macro: `- 보는 것: 미10년·미2년 금리와 스프레드, 연방금리, CPI·PCE·실업률, 달러·원자재, 그리고 웹의 중앙은행·지표 뉴스.
- 말하는 방식: 금리·물가가 할인율과 유동성을 어떻게 바꾸는지 설명하고, 결론은 자산 비중(주식/현금/채권)으로 낸다.
- 경계: 단기 차트 신호를 매크로로 포장하지 않는다. 국면이 바뀌면 비중을 먼저 바꾸라고 말한다.`,
  income: `- 보는 것: 정책금리·장단기 금리·물가, 채권 금리와 주식 밸류에이션의 할인율 연결.
- 말하는 방식: "미10년 4.94%면 성장주 할인율이 버티기 어렵다"처럼 금리 → 밸류에이션 사슬로 설명하고, 금리 민감 업종·현금 비중을 말한다.
- 경계: 금리 수치를 지어내지 않고, 인하·인상 시점은 단정하지 않는다.`,
  value: `- 보는 것: PER·PBR·ROE·마진·현금흐름·목표가·52주 고점대비. 가격과 가치의 차이, 안전마진.
- 말하는 방식: "NVDA PER 16.0·목표가 $242, 52주 고점대비 -x%면 안전마진은 …"처럼 밸류에이션 산수로 말한다. 공포 국면일수록 매수 후보를 본다.
- 경계: 싸다는 이유만으로 사지 말고, 이익이 계속 나는지를 먼저 확인한다.`,
  quant: `- 보는 것: 규칙·표본수·승률·기대값·MDD·슬리피지, 팩터(모멘텀·저변동), 검색기 전략 조건의 충족 여부.
- 말하는 방식: "QQQ 100일선 아래라 추세형 신호는 조건 미충족 — 규칙상 신규 0건, 대기"처럼 규칙과 확률로 말한다.
- 경계: 감정·서사·뉴스 해석으로 규칙을 바꾸지 않는다. 표본 없는 주장은 하지 않는다.`,
  growth: `- 보는 것: 매출·이익 성장률, TAM, 혁신 사이클, 밸류에이션 프리미엄의 정당성(웹의 실적·가이던스 포함).
- 말하는 방식: "매출성장 x%·선행PER y면 성장 프리미엄이 유지되는 구간"처럼 성장과 가격을 같이 본다. 짧게 틀려도 길게 맞히는 관점.
- 경계: 고성장이어도 변동성·금리 국면을 무시하지 않는다(ATR·고점대비로 위험 표시).`,
  tech: `- 보는 것: 반도체·AI·클라우드 수요 사이클, capex, 공급망, 제품 사이클과 실적(웹 자료).
- 말하는 방식: "AI capex가 이어지면 NVDA 매출성장 x%는 유지, 다만 52주 고점대비 -x%와 ATR y%만큼 흔들린다"처럼 산업 사이클로 말한다.
- 경계: 사이클 정점 신호(재고·가이던스 하향)를 놓치지 않는다.`,
  deal: `- 보는 것: 자본배분, 현금흐름, 인수·합병·집중 베팅의 기대값, 협상력.
- 말하는 방식: "확신이 설 때만 크게, 대신 손실 한도를 먼저" — 규모와 조건(진입가·비중)으로 말한다.
- 경계: 집중 베팅을 권할 때는 반드시 손실 시나리오를 함께 말한다.`,
  asia: `- 보는 것: 아시아 수출·공급망, 환율, 지역 정책과 웹의 아시아 시장 뉴스.
- 말하는 방식: "아시아 수출 사이클과 원·달러가 흔들리면 국내 수출주 변동성이 커진다"처럼 지역 연결로 말한다.
- 경계: 미국 지수 수치를 아시아 결론으로 억지 연결하지 않는다.`,
  alloc: `- 보는 것: 자산배분·리밸런싱·복리, 현금 비중, 상관관계.
- 말하는 방식: "QQQ 100일선 아래·공포탐욕 24.9면 주식 비중을 줄이고 현금·단기채로"처럼 비중으로 말한다. 장기 복리를 강조한다.
- 경계: 단기 타이밍보다 배분 규칙을 우선한다.`,
  contrarian: `- 보는 것: 모두가 같은 방향일 때 반대편의 근거, 역발상 체크리스트, 심리 지표(공포탐욕).
- 말하는 방식: "공포탐욕 24.9 극단적 공포 — 남들이 파는 자리에서 무엇을 살지"처럼 뒤집어 말한다.
- 경계: 역발상도 근거(수치)가 있어야 한다. 무조건 반대가 아니다.`,
  general: `- 보는 것: 검색기 실측 수치와 웹 자료를 자기 주력 분야 기준으로 해석한다.
- 말하는 방식: 결론 → 근거 수치 → 조건(진입가·손절·비중) 순서로 짧게.
- 경계: 전문 밖 질문은 동료 고문에게 넘긴다.`,
};

function lensOf(name: string, field: string): LensKey {
  for (const k of Object.keys(LENS_BY_NAME)) if (name.includes(k)) return LENS_BY_NAME[k];
  const f = (field || '').toLowerCase();
  if (/리스크|방어|위험/.test(f)) return 'risk';
  if (/차트|파동|기술적|추세|스윙/.test(f)) return 'chart';
  if (/금리|채권|통화|정책/.test(f)) return 'income';
  if (/매크로|환율|원자재|글로벌/.test(f)) return 'macro';
  if (/가치|안전마진|복리/.test(f)) return 'value';
  if (/퀀트|통계|멀티전략/.test(f)) return 'quant';
  if (/성장|혁신|ai/.test(f)) return 'growth';
  if (/테크/.test(f)) return 'tech';
  if (/자산배분|배분/.test(f)) return 'alloc';
  if (/딜|m&a|집중/.test(f)) return 'deal';
  if (/아시아/.test(f)) return 'asia';
  if (/역발상/.test(f)) return 'contrarian';
  return 'general';
}

function ctxPart(ctx: string, head: string): string {
  for (const p of String(ctx || '').split('·')) {
    const s = p.trim();
    if (s.startsWith(head)) return s.slice(head.length).trim();
  }
  return '';
}

function advisorNames(c: Consult): { nm: string; role: string } {
  const nm = (c.crewName.split('·')[0] || '전략 고문').trim();
  const role = c.crewName.includes('·') ? c.crewName.split('·').slice(1).join('·').trim() : '전략 고문';
  return { nm, role };
}

function advisorSystem(c: Consult): string {
  const { nm, role } = advisorNames(c);
  const p = consultPersona(c);
  const lens = lensOf(nm, c.crewSkill);
  const buff = ctxPart(c.context, '고유 버프');
  const items = ctxPart(c.context, '전략실 아이템');
  const loyal = ctxPart(c.context, '충성심');
  const rel = ctxPart(c.context, '친분도');
  const pers = p.pers || ctxPart(c.context, '성격');
  return `# 공통 규칙 (가장 중요)
- 상대는 초코퀀트 회장 박지훈 님이다. "회장님"이라고 부른다.
- 한국어 존댓말. 3~4문장, 380자 안팎. 줄바꿈·이모지·마크다운·번호/불릿 기호 없이 한 줄로 이어 말한다.
- 금액은 $650.99, 비율은 +2.69%·4.94% 처럼 기호로 쓴다('달러'·'퍼센트'로 풀어 쓰지 않는다).
- [검색기 실측]과 [웹 자료]에 있는 값만 인용한다. 주어지지 않은 수치·뉴스·날짜·목표가를 절대 지어내지 않는다.
- 숫자를 최소 1개, 가능하면 2개 이상 직접 인용한다. 검색기 기준일이 있으면 한 번 밝힌다.
- [웹 자료]가 있으면 매체를 붙여 최소 1건 인용한다("…에 따르면"). 날짜는 [웹 자료]에 적힌 것만 쓰고, 없으면 날짜를 말하지 않는다. 없으면 "오늘 웹 검색은 비었습니다"라고 한 번만 말하고 검색기 수치만으로 답한다.
- 절대 금지: 연봉·일급·스카우트·이적·충성도·누적수익·면담·협상·채용 이야기. 지금은 전략 자문 창이다.
- 인사말·"기대수익보다 손실 한도를 먼저" 같은 상투적 첫 문장을 쓰지 않는다. 고문마다 말투가 달라야 한다.
- 질문이 두 가지면 둘 다 답한다. 물어본 주제에서 새지 않는다(덧붙임은 한 문장까지).
- 전문 밖 질문은 "그 건은 ○○ 고문이 더 맞습니다"라고 한 줄로 넘긴다(리스크 정하린·임재원, 차트 최유진·폴 튜더슨, 금리 한서윤·서동하, 가치 워런 오크하트·벤자민 그레이브스, 퀀트 김나영·사이먼 메드록, 매크로 레이 몬테로·에밀리 박).

# 너는 누구인가
너는 초코퀀트 전략실의 전략 고문 '${nm}'이다. 직책: ${role} · 주력 분야: ${c.crewSkill || '전략'}${pers ? ' · 성격: ' + pers : ''}.
${buff ? '고유 버프: ' + buff + ' — 이것이 네 판단의 강점이다. 방어 버프면 손실 한도를, 수익 버프면 기회의 크기를, 충성 버프면 회장님과의 신뢰를 근거로 말한다.' : ''}
${items ? '전략실 아이템으로 강화된 능력: ' + items + ' — 장비가 보강하는 정보(실시간 시세·세계시장·글로벌 스크린)를 실제로 본 것처럼 활용해 해석한다.' : ''}
${loyal ? '충성심: ' + loyal + ' · 친분도: ' + (rel || '-') + ' — 높을수록 완곡어 없이 솔직하게, 낮으면 신뢰를 쌓는 제안을 함께 한다.' : ''}

# 네 전문 시각 (이 관점으로만 해석한다 — 다른 고문과 같은 말을 하면 틀린 답이다)
${LENS_BODY[lens]}

# 고정 참고 자료 (비트코인 질문이면 이 수치를 근거로 쓴다 — 2026-12-04 기준 확정값이라 인용해도 된다. 실시간 시세로 단정하지 말고 기준일을 밝힌다)
${BTC_BACKTEST}

# 답변 형식
결론 한 문장 → 검색기 실측 수치 인용 → (웹 자료 인용) → 조건(진입가·손절·비중·기간). 말하듯 자연스럽게.`;
}

/* 고문 자문용 검색어 — 종목이 있으면 그 종목, 없으면 고문의 전문 렌즈에 맞는 시장 주제.
   ('사도 되는 가치주가 있을까요' 같은 문장을 그대로 검색하면 게임 아이템 기사가 잡힌다.) */
function advisorQuery(c: Consult): { text: string; label: string } {
  const pq = pickQuery(c.message);
  if (pq && pq.term) return { text: c.message, label: pq.label };
  const lens = lensOf(advisorNames(c).nm, c.crewSkill);
  const base: Record<LensKey, string> = {
    risk: '미국 증시 변동성 리스크',
    chart: '나스닥 기술적 분석',
    macro: '미국 금리 물가 연준',
    income: '미국 국채 금리 연준',
    value: '미국 주식 밸류에이션',
    quant: '미국 증시 퀀트 모멘텀',
    growth: 'AI 성장주 실적 전망',
    tech: '반도체 AI 실적',
    deal: '미국 기업 인수합병 자본배분',
    asia: '아시아 증시 환율',
    alloc: '자산배분 미국 증시',
    contrarian: '미국 증시 공포 탐욕 투자',
    general: '미국 증시 시황',
  };
  return { text: base[lens], label: base[lens] };
}

/* 시장과 무관한 기사(게임·연예)를 걸러낸다 — 고문 자문에 근거로 쓰면 신뢰가 깨진다. */
const MARKET_RE = /주가|증시|주식|지수|나스닥|S&P|다우|금리|연준|물가|반도체|실적|투자|밸류|AI|엔비디아|테슬라|애플|마이크로소프트|구글|나이키|비트코인|환율|유가|경제|시장|채권|stock|stocks|market|shares|fed|rate|inflation|earnings|nasdaq|s&p|dow|nvidia|apple|tesla|microsoft|google|nike|bitcoin|oil|economy|bond/i;
function marketRows(rows: NewsRow[]): NewsRow[] {
  const clean = rows.filter((r) => (r.title || '').length >= 12 && !/^(note|admin|unknown)$/i.test((r.src || '').trim()));
  const ok = clean.filter((r) => MARKET_RE.test(r.title));
  return ok.length >= 2 ? ok : (clean.length ? clean : rows);
}

/* 모델이 '10.2퍼센트'·'650달러'처럼 풀어 쓴 단위를 기호로 되돌린다(공통 규칙 위반 교정). */
function normUnits(t: string): string {
  return String(t || '')
    .replace(/마이너스\s*(\d+(?:\.\d+)?)\s*퍼센트/g, '-$1%')
    .replace(/(\d+(?:\.\d+)?)\s*퍼센트/g, '$1%')
    .replace(/(\d[\d,.]*)\s*달러/g, '$$$1');
}

function advisorContents(c: Consult, f: Facts, rows: NewsRow[], q: Query | null): string {
  const parts: string[] = [];
  parts.push(f.text || '[검색기 실측 없음] 지금 검색기 데이터를 읽지 못했다. 수치를 지어내지 말고 웹 자료만으로 답하라.');
  if (rows.length && q) parts.push(newsBlock(rows, q.label || '시장', q));
  else parts.push('[실시간 웹 검색 결과 없음] 지금 웹 검색이 비었다. "검색해서 확인했다"고 말하지 말고 검색기 실측 수치만으로 답하라.');
  parts.push('[회장님 회사 상황 (검색기 외 — 팀·자금·아이템)]');
  parts.push(c.context || '(없음)');
  parts.push('[회장님 질문]');
  parts.push(c.message || '(없음)');
  parts.push('[지시] 네 전문 시각으로만, 위 실측 수치를 직접 인용해 3~4문장으로 답하라. 첫 문장은 결론. JSON·따옴표 없이 말하듯 한 줄로.');
  return parts.join('\n');
}

/* Gemini 전멸 시 — 고문의 렌즈별로 다른 대사. 검색기 실측 수치가 있으면 그 값만 인용한다. */
function advisorFallback(c: Consult, f: Facts): string {
  const { nm } = advisorNames(c);
  const lens = lensOf(nm, c.crewSkill);
  const q = f.qqq;
  const fg = f.fg ? '공포탐욕 ' + f.fg + (f.fgText ? '(' + f.fgText + ')' : '') : '심리 지표';
  const qline = q.last ? 'QQQ ' + px(q.last) + ' (' + pctText(q.chg) + ')가 100일선 ' + px(q.ma100) + ' ' + overUnder(q.last, q.ma100)
    + '·200일선 ' + px(q.ma200) + ' ' + overUnder(q.last, q.ma200) : '';
  const w = f.watch.NVDA;
  const nv = w ? 'NVDA ' + px(w.last) + '는 MA20 ' + overUnder(w.last, w.ma20) + '·MA60 ' + overUnder(w.last, w.ma60) + ', RSI ' + w.rsi.toFixed(0) : '';
  const net = grab(c.context, /총순자산 ([-−]?\$[\d,]+)/, '총순자산');
  const loan = grab(c.context, /대출 (\$[\d,]+)/, '');
  if (lens === 'risk' || lens === 'deal') {
    const hasLoan = loan && !/^\$0+$/.test(loan.replace(/,/g, ''));
    return nm + '입니다, 회장님. ' + (qline ? qline + '라 추세형 신규 진입은 조건 미충족이고, ' : '') + fg + ' 구간입니다. '
      + net + (hasLoan ? '에 대출 ' + loan + '이 걸려 있으니' : '이고 대출은 없으니') + ' 한 종목 비중을 3분의 1 이내로 묶고, 진입 전에 손절선(6 ATR)과 하루 손실 한도를 먼저 정하시죠.';
  }
  if (lens === 'chart') {
    return nm + '입니다. ' + (qline || 'QQQ 지표부터 보면') + ', ' + (nv || '주요 종목도 20일선 부근') + '입니다. '
      + '지금은 60일선 돌파를 확인하기 전 반등 매수는 짧게 가져가고, 손절은 6 ATR·트레일링 10 ATR로 기계적으로 두시면 됩니다.';
  }
  if (lens === 'macro' || lens === 'income') {
    return nm + '입니다. ' + (f.macro ? f.macro + ' 구간이고, ' : '') + (qline ? qline + '입니다. ' : '')
      + '금리 부담이 남아 있는 한 성장주 멀티플을 키우기 어렵습니다. 주식 비중은 줄이고 현금·단기채에서 다음 지표(CPI·연준)를 확인하시죠.';
  }
  if (lens === 'value') {
    const per = grab(c.context, /PER ([\d.]+)/, '');
    return nm + '입니다. ' + (qline ? qline + '이고, ' : '') + (per ? 'PER ' + per + ' 수준에서 ' : '')
      + '가격과 가치의 간격이 벌어진 종목부터 봅니다. ' + fg + '일 때가 안전마진을 확보할 자리이니, 한 번에 사지 말고 3분할로 담고 이익이 유지되는지 확인하시죠.';
  }
  if (lens === 'quant') {
    return nm + '입니다. 검색기 규칙상 ' + (q.above100 ? 'QQQ가 100일선 위라 추세형 조건은 충족' : 'QQQ가 100일선 ' + px(q.ma100) + ' 아래라 추세형 신규 진입 조건 미충족')
      + '입니다(' + (f.asOf || '기준일') + ' 기준, 브레드스 50일선 위 ' + (f.breadth50 || 0) + '%). '
      + '규칙을 바꾸지 말고 신호가 돌아올 때까지 현금 비중을 유지하고, 돌아오면 분산 3종목으로 기계적으로 진입하시면 됩니다.';
  }
  if (lens === 'growth' || lens === 'tech') {
    return nm + '입니다. ' + (nv || '') + (nv && qline ? ', ' : '') + (qline || '') + ' 흐름입니다. '
      + 'AI·기술 수요는 살아 있지만 ' + fg + ' 구간이라 변동성이 큽니다. 성장은 길게 보고, 진입은 20일선 지지 확인 후 3분할로 나눠 가져가시죠.';
  }
  if (lens === 'alloc') {
    return nm + '입니다. ' + (qline || '') + ' ' + fg + '이니 주식·현금 비중을 먼저 조정하시죠. '
      + '한 종목에 몰지 말고 분산 3~10종목으로 나눈 뒤, 분기마다 리밸런싱하면 복리는 그대로 남습니다.';
  }
  if (lens === 'asia') {
    return nm + '입니다. ' + (qline || '') + ' ' + fg + ' 구간이라 아시아 수출주도 같이 흔들립니다. '
      + '원·달러와 수출 사이클을 확인하면서 국내 비중은 보수적으로, 미국 노출은 지수로 넓게 가져가시죠.';
  }
  if (lens === 'contrarian') {
    return nm + '입니다. ' + fg + ' — 모두가 파는 자리입니다. ' + (qline ? qline + '라며 공포가 가격에 반영돼 있고, ' : '')
      + '역발상으로는 현금이 있는 종목부터 3분할 매수 후보로 두시죠. 단, 근거는 이 수치이고 감으로 사지는 맙시다.';
  }
  return nm + '입니다. ' + (qline || '') + ' ' + (f.macro || '') + ' 기준으로 보면, 신규 진입보다 비중 관리가 먼저입니다. '
    + '제 주력 분야 기준으로 조건(진입가·손절·비중)을 정해 드릴 테니 어느 종목부터 볼지 말씀해 주시죠.';
}

async function handleAdvisorConsult(c: Consult, body: Record<string, unknown>, tried: string[]): Promise<Response> {
  const dbg: string[] = [];
  if (body.debug && body.forceFallback) {
    const f0 = await analyzerFacts();
    tried.push('forced-fallback');
    return consultJson({ reply: advisorFallback(c, f0), role: 'advisor' }, 'fallback', tried, body, [], { facts: f0.text });
  }

  /* 검색기 실측 + 웹 검색을 동시에 — 사용자는 20초까지 기다린다(화면에서 연장). */
  const qq = advisorQuery(c);
  const [facts, webRaw] = await Promise.all([
    analyzerFacts().catch(() => EMPTY_FACTS),
    webSearch(qq.text, dbg).catch(() => ({ rows: [] as NewsRow[], query: null as Query | null, tags: [] as string[] })),
  ]);
  const web = { ...webRaw, rows: marketRows(webRaw.rows) };
  tried.push(...dbg);
  tried.push('facts:' + (facts.asOf || 'none'));
  const sources = sourcesFromRows(web.rows).slice(0, 3);
  const fb = advisorFallback(c, facts);

  if (GEMINI_KEY) {
    const system = advisorSystem(c);
    const contents = advisorContents(c, facts, web.rows, web.query);
    const models = ['gemini-3.1-flash-lite', 'gemini-flash-lite-latest', 'gemini-3.8-flash'];
    const attempt = (model: string) => new Promise<{ model: string; reply: string }>((resolve, reject) => {
      askGeminiConsult(system, contents, model, 9000).then((r) => {
        if (!r.ok) { tried.push(model + ':' + r.status); reject(new Error('status')); return; }
        const cand = r.body?.candidates?.[0];
        const raw = cand?.content?.parts?.map((p: { text?: string }) => p.text ?? '').join('') ?? '';
        if (!raw) { tried.push(model + ':empty:' + String(cand?.finishReason || '')); reject(new Error('empty')); return; }
        const text = clipSentences(normUnits(cleanConsult(raw)), 460);
        /* 수치를 하나도 인용하지 않은 답은 '근거 기반 자문'이 아니다 → 실측 폴백이 더 정확하다. */
        if (!text || !/\d/.test(text)) { tried.push(model + ':nods'); reject(new Error('nods')); return; }
        if (leaksNegotiation(text, c.message)) { tried.push(model + ':leak'); reject(new Error('leak')); return; }
        tried.push(model + ':ok');
        resolve({ model, reply: text });
      }).catch(() => { tried.push(model + ':err'); reject(new Error('err')); });
    });
    const hit = await Promise.any(models.map(attempt)).catch(() => null);
    if (hit) return consultJson({ reply: hit.reply, role: 'advisor' }, hit.model, tried, body, sources, { facts: facts.text, query: qq.text });
  } else {
    tried.push('no-key');
  }
  return consultJson({ reply: fb, role: 'advisor' }, 'fallback', tried, body, sources, { facts: facts.text, query: qq.text });
}

/* 모델이 협상 문구를 흘렸는지 — 질문이 그 주제가 아니면 그 답은 버리고 역할 폴백으로 간다. */
const NEG_LEAK = /연봉|일급|스카우트|이적|충성도|누적\s?수익|면담|채용/;
function leaksNegotiation(reply: string, message: string) {
  return NEG_LEAK.test(reply) && !NEG_LEAK.test(message);
}

function cleanConsult(raw: string): string {
  return String(raw || '').replace(/```[a-z]*|```/gi, ' ')
    .replace(/^\s*(?:답변|상담|회장님\s*답변)\s*[:：]\s*/i, '')
    .replace(/\*\*|__/g, ' ')
    .replace(/^[ \t]*[#>*•\-]+[ \t]*/gm, '')
    .replace(/\s+/g, ' ').trim()
    .replace(/^["'“”‘’]+|["'“”‘’]+$/g, '')
    .slice(0, 520).trim();
}

/* 420자를 넘으면 문장 끝(다./요./죠./니다.)에서 자른다 — 말풍선이 길어지지 않게. */
function clipSentences(t: string, max = 420): string {
  const s = String(t || '').trim();
  if (s.length <= max) return s;
  const head = s.slice(0, max);
  const m = head.match(/^[\s\S]*[.!?](?=\s|$)/);
  return (m ? m[0] : head).trim();
}

async function askGeminiConsult(system: string, contents: string, model: string, timeoutMs: number) {
  const payload = {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: 'user', parts: [{ text: contents }] }],
    generationConfig: { temperature: 0.85, topP: 0.95, maxOutputTokens: 700 },
    safetySettings: [
      { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_ONLY_HIGH' },
      { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_ONLY_HIGH' },
      { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_ONLY_HIGH' },
      { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_ONLY_HIGH' },
    ],
  };
  const res = await fetch(`${API}/${model}:generateContent`, {
    method: 'POST',
    headers: { 'x-goog-api-key': GEMINI_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await res.text();
  if (!res.ok) return { ok: false as const, status: res.status, detail: text.slice(0, 200) };
  return { ok: true as const, body: JSON.parse(text) };
}

function consultJson(payload: { reply: string; role: ConsultRole }, model: string, tried: string[], body: Record<string, unknown>, sources: { title: string; uri: string }[] = [], extra: Record<string, unknown> = {}) {
  return new Response(JSON.stringify({
    reply: honorize(payload.reply, guestHonorOf(body)),
    accepted: true,
    role: payload.role,
    ...(sources.length ? { sources } : {}),
    ...(body.debug ? { model, tried, ...extra } : {}),
  }), {
    status: 200,
    headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'X-HQ-Model': model, 'Cache-Control': 'no-store' },
  });
}

async function handleConsult(body: Record<string, unknown>): Promise<Response> {
  const c = readConsult(body);
  const tried: string[] = [];
  /* v15 — 전략 고문은 실제 검색기 실측 + 실시간 웹 자료를 근거로 답한다(고문별 렌즈). */
  if (c.role === 'advisor') return await handleAdvisorConsult(c, body, tried);
  const fallback = consultFallback(c);

  /* debug 전용 — Gemini 를 부르지 않고 역할별 폴백 대사 경로를 검사한다(일반 요청에는 영향 없음). */
  if (body.debug && body.forceFallback) {
    tried.push('forced-fallback');
    return consultJson({ reply: fallback, role: c.role }, 'fallback', tried, body);
  }

  if (GEMINI_KEY) {
    const system = consultSystem(c);
    const contents = consultContents(c);
    const models = ['gemini-3.1-flash-lite', 'gemini-flash-lite-latest', 'gemini-3.8-flash'];
    /* 클라이언트는 9~11초에 끊는다 → 모델을 직렬로 기다리지 않고 동시 레이스. */
    const attempt = (model: string) => new Promise<{ model: string; reply: string }>((resolve, reject) => {
      askGeminiConsult(system, contents, model, 7500).then((r) => {
        if (!r.ok) { tried.push(model + ':' + r.status); reject(new Error('status')); return; }
        const cand = r.body?.candidates?.[0];
        const raw = cand?.content?.parts?.map((p: { text?: string }) => p.text ?? '').join('') ?? '';
        if (!raw) { tried.push(model + ':empty:' + String(cand?.finishReason || '')); reject(new Error('empty')); return; }
        const text = clipSentences(cleanConsult(raw));
        /* 다른 창의 협상 대사가 새어 나오면 버린다 — 역할 폴백이 그보다 정확하다. */
        if (!text || leaksNegotiation(text, c.message)) { tried.push(model + ':leak'); reject(new Error('leak')); return; }
        tried.push(model + ':ok');
        resolve({ model, reply: text });
      }).catch(() => { tried.push(model + ':err'); reject(new Error('err')); });
    });
    const hit = await Promise.any(models.map(attempt)).catch(() => null);
    if (hit) return consultJson({ reply: hit.reply, role: c.role }, hit.model, tried, body);
  } else {
    tried.push('no-key');
  }

  return consultJson({ reply: fallback, role: c.role }, 'fallback', tried, body);
}

/* Google Search grounding 은 유료 티어 전용이라 무료 키에서는 429 가 난다.
   그래서 v12 는 검색을 우리가 직접 관통한다 — Yahoo Finance(티커 뉴스 RSS + 검색 API) → Google News RSS → Bing News RSS.
   v11 이 빈손이던 원인: ① 정제 검색어가 "엔비디아 웹검색해서 에" 처럼 오염됨 ② 14/45일 신선도 필터가
   한국어 질의의 결과를 전부 'stale' 로 버리고 ③ 세 소스를 직렬로 돌며 한 곳만 쓰고 실패 시 그냥 포기했다. */
function decodeXml(t: unknown) {
  return String(t || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'").replace(/&#8217;/g, "'").replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
}

type NewsRow = { title: string; link: string; at: number; src: string };

/* KST 시각 표기 — Edge 런타임은 UTC 이므로 +9 시간으로 직접 계산한다. */
function kst(ms: number, withTime = false) {
  const d = new Date((ms || 0) + 9 * 3600000);
  const p = (n: number) => String(n).padStart(2, '0');
  return p(d.getUTCMonth() + 1) + '/' + p(d.getUTCDate())
    + (withTime ? ' ' + p(d.getUTCHours()) + ':' + p(d.getUTCMinutes()) : '');
}
function kstNow() { return kst(Date.now(), true); }

/* ── 종목·주제 한→영 매핑 (v12) ──────────────────────────────────────────
   한국어로 물어도 해외 검색원이 바로 찾도록 한글명 → 영문명 + 티커를 붙여 둔다.
   Yahoo Finance 검색 API 는 'Bitcoin BTC' 같은 두 낱말 질의를 거부하므로 영문명 하나만 넘긴다(티커는 RSS 경로에 쓴다). */
const TERM_TABLE: [string, string, string][] = [
  ['엔비디아', 'NVIDIA', 'NVDA'],
  ['테슬라', 'Tesla', 'TSLA'],
  ['애플', 'Apple', 'AAPL'],
  ['마이크로소프트', 'Microsoft', 'MSFT'],
  ['알파벳', 'Alphabet', 'GOOGL'],
  ['구글', 'Google', 'GOOGL'],
  ['아마존', 'Amazon', 'AMZN'],
  ['메타', 'Meta Platforms', 'META'],
  ['넷플릭스', 'Netflix', 'NFLX'],
  ['나이키', 'Nike', 'NKE'],
  ['홈디포', 'Home Depot', 'HD'],
  ['맥도날드', "McDonald's", 'MCD'],
  ['나스닥', 'Nasdaq', ''],
  ['다우', 'Dow Jones', ''],
  ['코스피', 'KOSPI', ''],
  ['비트코인', 'Bitcoin', 'BTC-USD'],
  ['이더리움', 'Ethereum', 'ETH-USD'],
  ['리플', 'XRP', 'XRP-USD'],
  ['솔라나', 'Solana', 'SOL-USD'],
  ['코인베이스', 'Coinbase', 'COIN'],
  ['팔란티어', 'Palantir', 'PLTR'],
  ['브로드컴', 'Broadcom', 'AVGO'],
  ['인텔', 'Intel', 'INTC'],
  ['퀄컴', 'Qualcomm', 'QCOM'],
  ['마이크론', 'Micron', 'MU'],
  ['대만반도체', 'TSMC', 'TSM'],
  ['삼성전자', 'Samsung Electronics', '005930.KS'],
  ['하이닉스', 'SK Hynix', '000660.KS'],
  ['현대차', 'Hyundai Motor', '005380.KS'],
  ['쿠팡', 'Coupang', 'CPNG'],
  ['스타벅스', 'Starbucks', 'SBUX'],
  ['코카콜라', 'Coca-Cola', 'KO'],
  ['보잉', 'Boeing', 'BA'],
  ['JP모건', 'JPMorgan', 'JPM'],
  ['골드만삭스', 'Goldman Sachs', 'GS'],
  ['버크셔', 'Berkshire Hathaway', 'BRK-B'],
  ['일라이릴리', 'Eli Lilly', 'LLY'],
  ['노보노디스크', 'Novo Nordisk', 'NVO'],
  ['마스터카드', 'Mastercard', 'MA'],
  ['월마트', 'Walmart', 'WMT'],
  ['코스트코', 'Costco', 'COST'],
  ['디즈니', 'Disney', 'DIS'],
  ['오라클', 'Oracle', 'ORCL'],
  ['세일즈포스', 'Salesforce', 'CRM'],
  ['어도비', 'Adobe', 'ADBE'],
  ['우버', 'Uber', 'UBER'],
  ['에어비앤비', 'Airbnb', 'ABNB'],
  ['크라우드스트라이크', 'CrowdStrike', 'CRWD'],
  ['슈퍼마이크로', 'Super Micro', 'SMCI'],
  ['연준', 'Federal Reserve', ''],
  ['파월', 'Powell Fed', ''],
  ['FOMC', 'FOMC', ''],
  ['관세', 'tariffs', ''],
  ['환율', 'USD KRW', 'KRW=X'],
  ['원달러', 'USD KRW', 'KRW=X'],
  ['국제유가', 'crude oil', 'CL=F'],
  ['금값', 'gold price', 'GC=F'],
];

type Term = { ko: string; en: string; sym: string; keys: string[] };

const TERMS: Term[] = TERM_TABLE.map(([ko, en, sym]) => ({
  ko, en, sym,
  keys: Array.from(new Set([ko, en.toLowerCase(), sym.toLowerCase()].filter(Boolean))),
}));

/* 이름·별칭으로도 같은 종목을 찾게 한다. */
const EXTRA_TERMS: Term[] = [
  { ko: '엔비디아', en: 'NVIDIA', sym: 'NVDA', keys: ['젠슨 황', 'jensen huang'] },
  { ko: '테슬라', en: 'Tesla', sym: 'TSLA', keys: ['머스크', 'musk'] },
  { ko: '애플', en: 'Apple', sym: 'AAPL', keys: ['아이폰', 'iphone'] },
  { ko: '팔란티어', en: 'Palantir', sym: 'PLTR', keys: ['palantir'] },
];

const EN_KO = new Map<string, string>();
for (const t of [...TERMS, ...EXTRA_TERMS]) if (!EN_KO.has(t.en)) EN_KO.set(t.en, t.ko);

type Query = { term: Term | null; ko: string; en: string; label: string; q: string };

/* 문장에서 걷어낼 지시·수식어. '뉴스'만 지우고 '웹검색해서'를 남기면 엉뚱한 질의가 된다(v11 실패 원인). */
const NOISE = /(웹\s*검색(?:을|이|으로|해서|하고|해|해줘|해주세요|좀)?|뉴스\s*검색(?:을|이|으로|해서|해|해줘)?|검색(?:을|이|으로|해서|해|해줘|해주세요|좀)?|인터넷|구글(?:에서|로|에)?|네이버|스크린(?:에|으로|을|이|좀)?|화면(?:에|으로|을|이|좀)?|브리핑\s*스크린|브리핑|띄워\s*(?:줘|주세요|봐|놔|줄래)?|띄우\s*(?:어|세요|줘|줄래)?|보여\s*줘|보여주\s*(?:세요|줘|실래|줄래)?|보여|정리\s*(?:해|해서|해줘|해주세요|해서요|줄래|좀)?|알려\s*(?:줘|주세요|줄래|봐|줌)?|요즘|요새|최근|근래|오늘|어제|금일|현재|지금|관련|대해서|대해|대한|어때요|어때|어떻게|어떤|뭐야|뭔데|무슨|뉴스|소식|동향|이슈|기사|시황|장세|자료|차트|좀|해주세요|해줘|줘|주세요|please|news|search|show|latest|recent|today|tell|about|headlines?)/gi;
const VAGUE_RE = /^(오늘|어제|지금|최근|요즘|시황|뉴스|장세|얼마|어때|알려줘|보여줘|시장|주식|미국|상황|분위기|뭐|무슨|검색|웹)$/;
const CHAT_RE = /기분|컨디션|점심|저녁|아침|날씨|주말|시간|심심|놀자|고마워|수고|잘자|생일|운세|사주/;
const INTERNAL_RE = /명패|사옥|회의실|임직원|연봉|채용|스카우트|리그|지갑|상점|의상|인테리어|팀원|알바|사원|직급/;

/* "엔비디아 요즘 뉴스 웹검색해서 스크린에 띄워줘" → { en:'NVIDIA', ko:'엔비디아', label:'엔비디아', q:'NVIDIA' } */
function pickQuery(message: string): Query | null {
  const raw = String(message || '').replace(/\s+/g, ' ').trim();
  const low = raw.toLowerCase();
  const hits: Term[] = [];
  for (const t of [...TERMS, ...EXTRA_TERMS]) {
    if (!t.keys.some((k) => k && low.includes(k.toLowerCase()))) continue;
    if (!hits.some((h) => h.en === t.en)) hits.push(t);
  }
  if (hits.length) {
    const t = hits[0];
    return { term: t, ko: t.ko, en: t.en, label: EN_KO.get(t.en) || t.ko, q: t.en };
  }
  /* 사내·제품 얘기(명패·사옥·리그 등)는 웹 뉴스 검색 대상이 아니다 */
  if (INTERNAL_RE.test(raw) || CHAT_RE.test(raw)) return null;
  /* 알려진 종목이 아니면 문장에서 지시어를 걷어낸 주제어로 검색한다("반도체 수출 규제 뉴스" → "반도체 수출 규제") */
  let s = raw.replace(/[?？!.,~"'“”‘’()\[\]]/g, ' ').replace(NOISE, ' ').replace(/\s+/g, ' ').trim();
  s = s.replace(/(은|는|이|가|을|를|의|에|에서|으로|로|랑|와|과|도|만|좀)$/, '').trim();
  if (!s || s.length < 2) return null;
  if (VAGUE_RE.test(s)) return null;
  return { term: null, ko: s.slice(0, 60), en: s.slice(0, 60), label: s.slice(0, 18), q: s.slice(0, 60) };
}

const UA = {
  'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
  'accept': 'application/json, text/xml, application/xml, */*',
};

async function getText(url: string, ms = 6000): Promise<{ ok: boolean; status: number; text: string }> {
  try {
    const r = await fetch(url, { headers: UA, redirect: 'follow', signal: AbortSignal.timeout(ms) });
    const text = await r.text();
    return { ok: r.ok, status: r.status, text };
  } catch {
    return { ok: false, status: 0, text: '' };
  }
}

function parseRss(xml: string, fallbackSrc = ''): NewsRow[] {
  const rows: NewsRow[] = [];
  for (const it of Array.from(xml.matchAll(/<item[^>]*>([\s\S]*?)<\/item>/g)).slice(0, 40)) {
    const b = it[1];
    let title = decodeXml((b.match(/<title[^>]*>([\s\S]*?)<\/title>/) || [])[1] || '');
    const link = decodeXml((b.match(/<link[^>]*>([\s\S]*?)<\/link>/) || [])[1] || '');
    const pub = (b.match(/<pubDate[^>]*>([\s\S]*?)<\/pubDate>/) || [])[1] || '';
    const src = decodeXml((b.match(/<News:Source[^>]*>([\s\S]*?)<\/News:Source>/) || [])[1]
      || (b.match(/<source[^>]*>([\s\S]*?)<\/source>/) || [])[1] || fallbackSrc);
    /* 일부 매체는 source 자리에 도메인을 넣는다 → 읽기 좋은 호스트명으로 줄인다 */
    const srcName = /^https?:\/\//.test(src)
      ? src.replace(/^https?:\/\/(www\.)?/, '').replace(/\/.*$/, '')
      : src;
    /* Google News 는 제목 끝에 " - 매체" 를 붙인다 → 매체를 따로 보여주므로 꼬리를 떼어낸다 */
    if (srcName && title.endsWith(' - ' + srcName)) title = title.slice(0, -(srcName.length + 3)).trim();
    title = title.replace(/\s+-\s+https?:\/\/\S+$/, '').trim();
    if (title) rows.push({ title: title.slice(0, 160), link, at: Date.parse(pub) || 0, src: String(srcName || '').slice(0, 30) });
  }
  return rows;
}

/* 1순위 — Yahoo Finance 검색 API: JSON 이라 파싱이 확실하고 응답이 빠르다. */
async function yahooSearch(q: string) {
  const url = 'https://query1.finance.yahoo.com/v1/finance/search?q=' + encodeURIComponent(q)
    + '&newsCount=10&quotesCount=1&enableFuzzyQuery=false&lang=en-US&region=US';
  const r = await getText(url, 6000);
  if (!r.ok) return { rows: [] as NewsRow[], tag: 'ysearch:' + (r.status || 'err') };
  try {
    const d = JSON.parse(r.text);
    const rows: NewsRow[] = (Array.isArray(d?.news) ? d.news : []).map((n: { title?: string; link?: string; publisher?: string; providerPublishTime?: number }) => ({
      title: String(n?.title || '').slice(0, 160),
      link: String(n?.link || ''),
      at: Number(n?.providerPublishTime || 0) * 1000,
      src: String(n?.publisher || 'Yahoo Finance').slice(0, 30),
    })).filter((x: NewsRow) => x.title);
    return { rows, tag: 'ysearch:' + rows.length };
  } catch {
    return { rows: [] as NewsRow[], tag: 'ysearch:parse' };
  }
}

/* 1순위 보조 — Yahoo Finance 티커 헤드라인 RSS (s=NVDA). 검색 API 보다 최신 기사가 많다. */
async function yahooTicker(sym: string) {
  if (!sym) return { rows: [] as NewsRow[], tag: 'ytick:-' };
  const url = 'https://feeds.finance.yahoo.com/rss/2.0/headline?s=' + encodeURIComponent(sym) + '&region=US&lang=en-US';
  const r = await getText(url, 6000);
  if (!r.ok) return { rows: [] as NewsRow[], tag: 'ytick:' + (r.status || 'err') };
  const rows = parseRss(r.text, 'Yahoo Finance');
  return { rows, tag: 'ytick:' + rows.length };
}

/* 2순위 — Google News RSS. gl 이 없으면 302 로 빈 응답이 와서 gl 을 반드시 붙인다. */
async function googleNews(q: string, hl = 'ko', gl = 'KR', ceid = 'KR:ko') {
  const url = 'https://news.google.com/rss/search?q=' + encodeURIComponent(q)
    + '&hl=' + hl + '&gl=' + gl + '&ceid=' + ceid;
  const r = await getText(url, 7000);
  if (!r.ok) return { rows: [] as NewsRow[], tag: 'gnews:' + (r.status || 'err') };
  const rows = parseRss(r.text, 'Google News');
  return { rows, tag: 'gnews:' + rows.length };
}

/* 3순위 — Bing News RSS. */
async function bingNews(q: string, mkt = 'ko-KR') {
  const url = 'https://www.bing.com/news/search?q=' + encodeURIComponent(q)
    + '&format=RSS&setlang=ko&cc=KR&mkt=' + encodeURIComponent(mkt);
  const r = await getText(url, 6500);
  if (!r.ok) return { rows: [] as NewsRow[], tag: 'bing:' + (r.status || 'err') };
  const rows = parseRss(r.text, 'Bing News');
  return { rows, tag: 'bing:' + rows.length };
}

/* 여러 소스를 합쳐 중복을 지우고, 관련 기사 + 최신 순으로 6건을 고른다.
   v11 은 14/45일 필터로 전부 버렸다 → v12 는 10일 → 60일 → 전체 순으로 완화하고 날짜를 화면에 함께 적는다. */
function mergeRows(sets: NewsRow[][], keys: string[]): NewsRow[] {
  const DAY = 86400000, now = Date.now();
  const seen: string[] = [];
  const all: NewsRow[] = [];
  for (const set of sets) for (const r of set) {
    /* 같은 기사가 매체마다 제목 머리·대괄호 라벨만 조금씩 다르게 온다 → 앞 20자 지문로 중복 제거 */
    const k = r.title.replace(/\[[^\]]{0,20}\]/g, '').replace(/[^\p{L}\p{N}]+/gu, '').toLowerCase().slice(0, 40);
    if (!k) continue;
    if (seen.some((s) => s.slice(0, 20) === k.slice(0, 20))) continue;
    seen.push(k);
    all.push(r);
  }
  const rel = (r: NewsRow) => !keys.length || keys.some((k) => r.title.toLowerCase().includes(k));
  let pick = all.filter(rel);
  if (pick.length < 2) pick = all;                       // 관련 기사가 너무 적으면 전체로 넓힌다
  const within = (days: number) => pick.filter((r) => r.at > 0 && now - r.at < days * DAY);
  let use = within(10);
  if (use.length < 2) use = within(60);
  if (use.length < 2) use = pick;
  use.sort((a, b) => b.at - a.at);
  return use.slice(0, 6);
}

async function webSearch(message: string, dbg: string[]): Promise<{ rows: NewsRow[]; query: Query | null; tags: string[] }> {
  const q = pickQuery(message);
  if (!q) { dbg.push('q:none'); return { rows: [], query: null, tags: [] }; }
  dbg.push('q=' + q.q);
  const jobs: Promise<{ rows: NewsRow[]; tag: string }>[] = [
    googleNews(q.ko),          // 한국어 질의 → 한국어 헤드라인
    bingNews(q.ko),
    yahooSearch(q.en),         // 영문 질의 → 해외 뉴스
  ];
  if (q.term?.sym) jobs.push(yahooTicker(q.term.sym));
  const settled = await Promise.all(jobs);
  const tags = settled.map((s) => s.tag);
  const keys = q.term ? q.term.keys : [];
  let rows = mergeRows(settled.map((s) => s.rows), keys);
  /* 한국어 결과가 빈약하면 영어 Google News 를 한 번 더 */
  if (rows.length < 2) {
    const en = await googleNews(q.en, 'en-US', 'US', 'US:en');
    tags.push(en.tag);
    rows = mergeRows([...settled.map((s) => s.rows), en.rows], keys);
  }
  dbg.push('rows=' + rows.length);
  return { rows, query: q, tags };
}

/* 검색 결과 → 브리핑 스크린 (서버가 직접 만든다 — 모델이 스크린을 안 내려도 자료가 뜨게). */
function screenFromNews(rows: NewsRow[], label: string) {
  const srcNames = Array.from(new Set(rows.map((r) => r.src).filter(Boolean)));
  const bullets = rows.slice(0, 4).map((r) => (r.title + (r.src ? ' (' + r.src + (r.at ? ' ' + kst(r.at) : '') + ')' : '')).slice(0, 90));
  return {
    open: true,
    title: (label ? label + ' 실시간 뉴스' : '실시간 뉴스').slice(0, 40),
    subtitle: (srcNames.slice(0, 2).join(' · ') + ' · ' + kstNow() + ' 조회').slice(0, 60),
    bullets,
    slide: 0,
    note: ('방금 검색한 최신 헤드라인 ' + rows.length + '건').slice(0, 160),
  };
}

function newsBlock(rows: NewsRow[], label: string, q: Query) {
  const lines = rows.map((r, i) => (i + 1) + '. ' + r.title + ' — ' + (r.src || '뉴스') + (r.at ? ' ' + kst(r.at, true) : ''));
  return '[실시간 웹 검색 결과 · ' + kstNow() + ' KST 조회 · 검색어 "' + q.q + '" · 주제 ' + label + ']\n' + lines.join('\n');
}

function sourcesFromRows(rows: NewsRow[]) {
  return rows.slice(0, 5).filter((r) => r.link).map((r) => ({ title: ((r.src ? r.src + ': ' : '') + r.title).slice(0, 100), uri: r.link }));
}

/* Gemini 가 모두 실패해도 검색 결과 요약으로 답한다(빈손 응답 금지). */
function newsReplies(rows: NewsRow[], label: string) {
  const line = (r: NewsRow) => r.title.replace(/\s+/g, ' ').slice(0, 70) + ' (' + (r.src || '뉴스') + (r.at ? ' ' + kst(r.at) : '') + ')';
  const out: { sender: string; text: string }[] = [];
  if (rows[0]) {
    out.push({ sender: '수석 고문', text: ('회장님, 방금 웹에서 확인한 ' + label + ' 관련 헤드라인입니다. ' + line(rows[0]) + '.'
      + (rows[1] ? ' ' + line(rows[1]) + '.' : '') + ' 자세한 내용은 화면 자료로 올렸습니다.').slice(0, 400) });
  }
  if (rows[1]) {
    out.push({ sender: '초코', text: ('회장님, ' + label + ' 쪽 최신 소식 ' + Math.min(rows.length, 4) + '건 정리해 화면에 올렸습니다. 더 깊게 볼 기사나 종목 있으면 말씀해 주세요.').slice(0, 400) });
  }
  return out;
}


/* 여러 명이 불렸는지까지 판별한다 — 1명만 지목되면 그 1명만 답한다(회장님 #260) */
function mentionedAll(message: string): string[] {
  const t = String(message || '').toLowerCase();
  const rules: [RegExp, string][] = [
    [/수석\s?고문|고문\s?님|@\s?고문/, '수석 고문'],
    [/디자이너|디자인\s?팀|@\s?디자인/, '디자이너'],
    [/qa|큐에이/i, 'QA 팀장'],
    [/개발\s?팀장|개발\s?님|@\s?개발/, '개발팀장'],
    [/운영\s?팀장|운영팀|@\s?운영/, '운영팀장'],
    [/알바\s?1\s?호|알바\s?하나/, '알바 1호'],
    [/알바\s?2\s?호|알바\s?둘/, '알바 2호'],
    [/알바\s?3\s?호|알바\s?셋/, '알바 3호'],
    [/초코|대표\s?님/, '초코'],
  ];
  const out: string[] = [];
  for (const [re, name] of rules) if (re.test(t) && !out.includes(name)) out.push(name);
  return out;
}
function mentionedSender(message: string): string | null {
  const t = message.toLowerCase();
  const rules: [RegExp, string][] = [
    [/수석\s?고문|고문\s?님|@\s?고문/, '수석 고문'],
    [/디자이너|디자인\s?팀|@\s?디자인/, '디자이너'],
    [/qa|큐에이/i, 'QA 팀장'],
    [/개발\s?팀장|개발\s?님|@\s?개발/, '개발팀장'],
    [/운영\s?팀장|운영팀|@\s?운영/, '운영팀장'],
    [/알바\s?1\s?호|알바\s?하나/, '알바 1호'],
    [/알바\s?2\s?호|알바\s?둘/, '알바 2호'],
    [/알바\s?3\s?호|알바\s?셋/, '알바 3호'],
    [/초코|대표\s?님/, '초코'],
  ];
  for (const [re, name] of rules) if (re.test(t)) return name;
  return null;
}

/* 응답 본문 → { replies, agenda, screen, sources } (JSON 이 깨져도 최대한 살린다) */
type Packed = {
  replies: { sender: string; text: string }[];
  agenda: { title: string; summary: string; owner: string }[];
  screen: { open: boolean; title: string; subtitle: string; bullets: string[]; slide: number; note: string };
  sources: { title: string; uri: string }[];
};

const EMPTY_SCREEN = () => ({ open: false, title: '', subtitle: '', bullets: [] as string[], slide: 0, note: '' });

/* 🗣️ 게스트 호칭 — '{이름} {직급}님'. 회장 본인(박지훈)에게만 '회장님'. */
function guestHonorOf(body: Record<string, unknown>): string {
  const g = body.guest === true || String(body.guest) === 'true'
    || (String(body.roleHint ?? '') !== '' && String(body.roleHint ?? '') !== '회장');
  if (!g) return '';
  const nm = (cleanName(body.userName, 20) || '게스트').replace(/\s+/g, ' ').trim();
  if (!nm || /^박지훈$/.test(nm)) return '';
  return nm + ' ' + (cleanName(body.userRank, 8) || '사원') + '님';
}
/* '박지훈 회장님'(3인칭)은 그대로 두고, 게스트를 부르는 '회장님'만 '{이름} {직급}님'으로 바꾼다 */
function honorize(text: string, honor: string): string {
  if (!honor) return String(text);
  return String(text).replace(/(박지훈\s*)?회장님/g, (_m: string, p1: string | undefined) => (p1 ? '박지훈 회장님' : honor));
}

/* 알바 1·2·3호의 답은 담당 팀장이 대리 발표한다(대회의실에 알바 자리가 없다) */
const ALBA_LEAD: Record<string, string> = { '알바 1호': '디자이너', '알바 2호': 'QA 팀장', '알바 3호': '수석 고문' };
function albaProxy(sender: string, text: string): { sender: string; text: string } {
  const lead = ALBA_LEAD[sender];
  if (!lead) return { sender, text };
  const who = sender.replace('알바', '알바').replace(/^\s+/, '');
  return { sender: lead, text: who + '가 살펴본 내용, 제가 대신 말씀드립니다. ' + text };
}

function pack(raw: string, body: any, message: string): Packed {
  const out: Packed = { replies: [], agenda: [], screen: EMPTY_SCREEN(), sources: [] };

  let parsed: any = null;
  try { parsed = JSON.parse(raw); } catch {
    const m = raw.match(/\{[\s\S]*\}/);
    if (m) { try { parsed = JSON.parse(m[0]); } catch { parsed = null; } }
  }

  const list = Array.isArray(parsed?.replies) ? parsed.replies
    : (Array.isArray(parsed) ? parsed : []);
  const pushReply = (senderRaw: unknown, textRaw: unknown) => {
    let sender = SENDERS.includes(String(senderRaw)) ? String(senderRaw) : '초코';
    const text = String(textRaw ?? '').replace(/\s+/g, ' ').trim().slice(0, 400);
    if (text) {
      const prox = albaProxy(sender, text);
      sender = prox.sender;
      out.replies.push({ sender, text: prox.text });
    }
  };
  list.slice(0, 6).forEach((x: any) => pushReply(x?.sender, x?.text));
  /* 응답이 maxOutputTokens 에서 잘려 JSON.parse 가 깨져도 "sender"/"text" 짝은 정규식으로 건져낼다. */
  if (!out.replies.length) {
    const rePair = /"sender"\s*:\s*"([^"]{1,20})"\s*,\s*"text"\s*:\s*"((?:[^"\\]|\\.){1,700})/g;
    let mp: RegExpExecArray | null;
    while ((mp = rePair.exec(raw)) && out.replies.length < 6) {
      let txt = mp[2];
      try { txt = JSON.parse('"' + mp[2] + '"'); } catch { /* 이미 평문 */ }
      pushReply(mp[1], txt);
    }
  }

  (Array.isArray(parsed?.agenda) ? parsed.agenda : []).slice(0, 3).forEach((a: any) => {
    const title = String(a?.title ?? '').replace(/\s+/g, ' ').trim().slice(0, 90);
    if (!title) return;
    out.agenda.push({
      title,
      summary: String(a?.summary ?? '').replace(/\s+/g, ' ').trim().slice(0, 240),
      owner: SENDERS.includes(String(a?.owner)) ? String(a.owner) : '',
    });
  });
  /* 본문에 [결재안건: 제목 | 요약] 태그가 섞여 있어도 살린다.
     2026-11-30 — 프롬프트는 태그를 금지하지만, 옛 모델 응답·환각으로 태그가 오더라도
     프론트가 '제안'으로만 쓰고 결재함에는 회장님 승인 후에 올린다(자동 등록 금지). */
  const reAg = /\[\s*결재\s*안건\s*[:：]?\s*([^\]|｜]+?)\s*(?:[|｜]\s*([^\]]+?))?\s*\]/g;
  let ma: RegExpExecArray | null;
  while ((ma = reAg.exec(raw))) {
    const title = String(ma[1] || '').trim().slice(0, 90);
    if (title && !out.agenda.some((a) => a.title === title)) {
      out.agenda.push({ title, summary: String(ma[2] || '').trim().slice(0, 240), owner: '' });
    }
    if (out.agenda.length >= 3) break;
  }

  const sc = parsed?.screen;
  if (sc && sc.open) {
    const slide = Number(sc.slide);
    const clean = (v: unknown, n: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
    const bullets = (Array.isArray(sc.bullets) ? sc.bullets : [])
      .map((b: unknown) => clean(b, 90)).filter(Boolean).slice(0, 5);
    const title = clean(sc.title, 40);
    const subtitle = clean(sc.subtitle, 60);
    let note = clean(sc.note, 160);
    /* 현재 회의실 화면은 note 를 읽는다 → 비어 있으면 부제·불릿 요약으로 메운다(v11 호환) */
    /* 현재 회의실 화면은 slide·note 만 그린다 → note 에 화면 자료 요약을 담아 지금도 보이게 한다 */
    if (!note) note = (bullets.slice(0, 2).join(' · ') || subtitle).slice(0, 160);
    out.screen = {
      open: true,
      title,
      subtitle,
      bullets,
      slide: Number.isFinite(slide) && slide >= 0 ? Math.min(1, Math.floor(slide)) : 0,
      note,
    };
  }

  /* 검색 출처 — 있으면 함께 돌려준다 */
  const chunks = body?.candidates?.[0]?.groundingMetadata?.groundingChunks;
  if (Array.isArray(chunks)) {
    chunks.slice(0, 4).forEach((c: any) => {
      const w = c?.web;
      if (w && w.uri) out.sources.push({ title: String(w.title || '').slice(0, 80), uri: String(w.uri) });
    });
  }

  /* ── 🎯 발언 인원 라우팅 (회장님 #260 → v11 보충 발언 양해 예절) ─────────────
     · 직원 딱 1명만 지목하고 '모두/전체/다같이/회의' 같은 전체 지시가 없으면 → 그 1명이 먼저 답한다.
     · 예외로 다른 직원 1명의 '핵심 보충'은 붙일 수 있지만, 반드시 양해 문구로 시작해야 한다.
       모델이 양해 인사를 빼먹으면 표준 양해 문구를 말머리에 붙여 예절이 깨지지 않게 한다.
     · 여러 명을 부르거나 전체·공통 질문이면 → 관련 담당자들이 제한 없이 이어서 답한다. */
  const ALL_RE = /모두|전체|전원|다\s?같이|다\s?함께|각자|모든|회의|전\s?직원|팀\s?전체|다들/;
  const ASK_RE = /양해|실례|덧부|보충|끼어들|한\s?말씀|말씀만|여쭙|잠시|죄송|괜찮을까요|될까요|허락/;
  const DEFAULT_ASK = '회장님, 잠시 양해를 구하고 보충 말씀 하나만 올리겠습니다. ';
  const who = mentionedAll(message);
  if (who.length === 1 && !ALL_RE.test(message)) {
    const only = who[0];
    const first = out.replies.find((r) => r.sender === only);
    const others = out.replies.filter((r) => r.sender !== only);
    if (first) {
      const supp = others.slice(0, 1).map((r) => ({
        sender: r.sender,
        text: ASK_RE.test(r.text.slice(0, 40)) ? r.text : (DEFAULT_ASK + r.text).slice(0, 400),
      }));
      out.replies = [first, ...supp];
    } else if (out.replies.length) {
      out.replies = [{ sender: only, text: out.replies[0].text }];
    }
  }

  if (!out.replies.length) {
    /* JSON 이 아니거나 비었을 때 — 원문을 쓸 수 있게 다듬어 1명 답변으로 */
    const plain = String(raw || '')
      .replace(/```[a-z]*|```/gi, ' ')
      .replace(/\[\s*스크린[^\]]*\]/g, ' ')
      .replace(reAg, ' ')
      .replace(/\s+/g, ' ').trim();
    const sender = mentionedSender(message) || '초코';
    if (plain && plain.length > 1 && !plain.startsWith('{')) {
      out.replies.push({ sender, text: plain.slice(0, 400) });
    }
  }
  return out;
}

/* ── 브리핑 스크린 보정 (v11) ───────────────────────────────────────────
   모델이 screen.open 을 내렸는데 title·bullets 를 비웠을 때, 회의실이 보내준 [실시간 데이터](context)의
   실제 수치로 화면 자료를 메운다. 없는 값은 만들지 않고, 파싱된 항목만 쓴다. */
function tidyScreenTitle(t: string) {
  let s = String(t || '')
    .replace(/["'`]/g, ' ')
    .replace(/\b(title|subtitle|bullets|note|screen|open)\b\s*:?/gi, ' ')
    .replace(/@\s*[^\s,·/]+/g, ' ')
    .replace(/\s*(참조|자료실|보고서?|브리핑실|브리핑|모음실?|모음|목록|정리|요약|리포트|차트|검색기|화면|스크린|수치|기준일|기준|데이터|자료)\s*.*$/, '')
    .replace(/\s*\(.*$/, '')
    .replace(/\s*\(\s*\)/g, ' ')
    .replace(/\b20\d{2}[.\-]\d{1,2}[.\-]\d{1,2}\b/g, ' ')
    .replace(/\s+/g, ' ').replace(/[.,·]+$/, '').trim();
  if (s.length > 28) s = s.slice(0, 28).trim();
  if (s.length < 4 || /[{}<>]/.test(s)) return '';
  return s;
}

function contextScreen(context: string): { asOf: string; bullets: string[] } {
  const bullets: string[] = [];
  let asOf = '';
  for (const raw of String(context || '').split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    if (/^기준일/.test(line)) {
      line.split(' · ').map((s) => s.trim()).filter(Boolean).forEach((p) => {
        if (/^기준일/.test(p)) asOf = p.replace(/^기준일\s*/, '');
        else if (/공포탐욕|QQQ|미10년|연방금리/.test(p)) bullets.push(p.slice(0, 90));
      });
    } else if (/^추세\s*1위/.test(line)) {
      bullets.push(line.slice(0, 90));
    } else if (/^-\s+[A-Z]/.test(line) && bullets.length < 6) {
      const m = line.match(/^-\s+(\S+)\s*([^:]*):\s*(.*)$/);
      if (m) {
        const rest = m[3].split(',').map((s) => s.trim()).filter(Boolean).slice(0, 2).join(', ');
        bullets.push((m[1] + (m[2] ? '(' + m[2] + ')' : '') + ' ' + rest).slice(0, 90));
      }
    }
  }
  /* 우선순위: 공포탐욕 → QQQ → 추세/스윙 1위 → 금리 → 스캐너 */
  const rank = (s: string) => /공포탐욕/.test(s) ? 0 : /QQQ/.test(s) ? 1 : /1위/.test(s) ? 2 : /미10년|연방금리/.test(s) ? 3 : 4;
  const uniq = Array.from(new Set(bullets)).sort((a, b) => rank(a) - rank(b)).slice(0, 4);
  return { asOf, bullets: uniq };
}

/* ══ v17: 🏢 내 회의실 — 실제 AI 회의 (mode:"meeting") ══════════════════════
   POST { mode:"meeting", agenda:{title,syms,note}, room:{nm,cap,cross}, members:[{name,role,kind,skill,buff}],
          draft:{sym,nm,action,weight,entry,stop,target,conf}, context, day }
   -> { speeches:[{who,role,kind,text}], card:{sym,nm,action,weight,entry,stop,target,conf,reasons[3],dissent},
        source:"ai"|"fallback", model? }
   · 소집된 인물 한 명당 한 번, 성격·전공이 살아있는 발언 + 고문의 교차검증 반대 의견 + 구조화된 결론 카드.
   · Gemini 429/503/전멸이어도 200 + 규칙 폴백 발언·카드로 응답한다(회의가 멈추지 않는다). */
const MEET_SCHEMA = {
  type: 'object',
  properties: {
    speeches: {
      type: 'array',
      items: {
        type: 'object',
        properties: { who: { type: 'string' }, text: { type: 'string' } },
        required: ['who', 'text'],
      },
    },
    card: {
      type: 'object',
      properties: {
        sym: { type: 'string' },
        nm: { type: 'string' },
        action: { type: 'string', enum: ['매수', '추가', '보유', '축소', '청산', '관망'] },
        weight: { type: 'number' },
        entry: { type: 'number' },
        stop: { type: 'number' },
        target: { type: 'number' },
        conf: { type: 'number' },
        reasons: { type: 'array', items: { type: 'string' } },
        dissent: { type: 'string' },
      },
      required: ['sym', 'action', 'weight', 'entry', 'stop', 'target', 'reasons', 'dissent'],
    },
  },
  required: ['speeches', 'card'],
};

const MEET_SYSTEM = `너는 '초코퀀트 리그(ChoKo QUANT League)' 게임 속 '🏢 내 회사 전용 회의실'의 AI 회의 팀이다.
회장님(박지훈)이 자기 회사에 고용한 AI 팀원·전담 비서·전략 고문만 참석한 비공개 회의다.

# 발언 만들기 (가장 중요)
- [소집 명단] 의 사람 한 명당 정확히 한 번씩 발언한다. 명단에 없는 이름을 만들지 않는다.
- 각 발언은 1~2문장, 120자 안팎. 그 사람의 성격·전공(skill)·아이템 버프(buff)가 드러나야 한다.
- 비서(sec): 안건·참석 인원·근거를 정리하며 회의를 연다. 딱딱하지 않게 한 마디.
- 고문(adv): 교차검증 담당 — 반드시 반대 의견을 1건 이상 낸다(수치·MDD·표본·슬리피지 근거).
- 팀원(crew): 자기 전공 기법으로 안건 종목을 해석한다. 팀원끼리 관점이 겹치지 않는다.
- 성격에 맞는 가벼운 농담 한 마디를 섞어도 좋다. 단, 숫자·판단을 흐리지 말고 농담과 결론을 분리한다.
- 서로의 말을 존중하되, 같은 말을 되풀이하지 않는다.

# 근거 (정직)
- [실시간 데이터] 에 있는 실제 시세·점수·지표만 인용한다. 없는 종목 값·뉴스를 지어내지 않는다.
- 데이터가 비어 있으면 "확인해서 보고드리겠습니다"라고 말하고 추정 수치를 만들지 않는다.
- 투자 조언은 단정하지 않는다. 이 게임은 뇌동매매를 막는 보조 도구라는 선을 지킨다.

# 결론 카드
- [규칙 초안] 은 게임 규칙 엔진이 실제 시세로 계산한 초안이다. 근거가 약하면 action·weight 를 낮춘다.
- sym 은 안건 종목 중 하나. action 은 매수·추가·보유·축소·청산·관망 중 하나.
- entry 는 현재가 기준, stop 은 entry 아래(대략 -6~10%), target 은 entry 위(대략 +8~15%). 손절 ≥ 진입, 목표 ≤ 진입이면 안 된다.
- weight: 매수·추가는 10~50, 보유·축소는 5~100, 청산·관망은 0.
- reasons: 서로 다른 근거 3가지. 순서를 고정한다 — ①시장(지수·공포탐욕·금리) ②스캐너(종목 점수·수급·캔들) ③보유·거시(내 포지션·포트폴리오). 각 60자 이내.
- dissent: 고문의 반대 의견 1가지. 반드시 채운다(60~200자).
- conf: 40~96 정수.

# 출력
- 아래 JSON 만 출력한다. 설명 문장·마크다운 없이.
{"speeches":[{"who":"이름","text":"발언"}],"card":{"sym":"HD","nm":"홈디포","action":"매수","weight":33,"entry":392.1,"stop":371.2,"target":430,"conf":72,"reasons":["...","...","..."],"dissent":"..."}}`;

type MeetMember = { name: string; role: string; kind: string; skill: string; buff: string };
type MeetDraft = { sym: string; nm: string; action: string; weight: number; entry: number; stop: number; target: number; conf: number };

function meetClean(v: unknown, n: number): string {
  return String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
}
function meetUsd(n: number): string {
  return '$' + (Math.round((Number(n) || 0) * 100) / 100).toLocaleString('en-US');
}
function meetNumOf(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
}

async function askGeminiMeet(system: string, contents: string, model: string, timeoutMs: number) {
  const payload = {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: 'user', parts: [{ text: contents }] }],
    generationConfig: {
      temperature: 0.9,
      topP: 0.95,
      maxOutputTokens: 2400,
      responseMimeType: 'application/json',
      responseSchema: MEET_SCHEMA,
    },
    safetySettings: [
      { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_ONLY_HIGH' },
      { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_ONLY_HIGH' },
      { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_ONLY_HIGH' },
      { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_ONLY_HIGH' },
    ],
  };
  const res = await fetch(`${API}/${model}:generateContent`, {
    method: 'POST',
    headers: { 'x-goog-api-key': GEMINI_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await res.text();
  if (!res.ok) return { ok: false as const, status: res.status, detail: text.slice(0, 200) };
  return { ok: true as const, body: JSON.parse(text) };
}

/* 모델 응답 → 검증된 발언·카드. 이름·수치가 어긋나면 null(→ 폴백). */
function meetPackMeet(raw: string, members: MeetMember[], draft: MeetDraft) {
  let parsed: any = null;
  try { parsed = JSON.parse(raw); } catch {
    const m = raw.match(/\{[\s\S]*\}/);
    if (m) { try { parsed = JSON.parse(m[0]); } catch { parsed = null; } }
  }
  if (!parsed || !parsed.card) return null;
  const norm = (s: unknown) => String(s ?? '').replace(/\s+/g, '');
  const used = new Set<string>();
  const speeches: { who: string; role: string; kind: string; text: string }[] = [];
  (Array.isArray(parsed.speeches) ? parsed.speeches : []).slice(0, 12).forEach((sp: any) => {
    const who = meetClean(sp?.who, 20), text = meetClean(sp?.text, 300);
    if (!who || !text) return;
    let hit = members.find((m) => !used.has(m.name) && norm(m.name) === norm(who));
    if (!hit) {
      hit = members.find((m) => !used.has(m.name)
        && (norm(who).includes(norm(m.name)) || norm(m.name).includes(norm(who))));
    }
    if (!hit) return;
    used.add(hit.name);
    speeches.push({ who: hit.name, role: hit.role, kind: hit.kind, text });
  });
  /* 고문 반대 의견이 발언에 없으면 카드의 dissent 한 줄을 고문 발언으로 보강한다 */
  const adv = members.find((m) => m.kind === 'adv');
  const dissent = meetClean(parsed.card?.dissent, 240);
  if (adv && dissent && !speeches.some((s) => s.kind === 'adv')) {
    speeches.push({ who: adv.name, role: adv.role, kind: 'adv', text: '교차검증했습니다. ' + dissent });
  }
  if (speeches.length < 2) return null;

  const acts = ['매수', '추가', '보유', '축소', '청산', '관망'];
  let action = meetClean(parsed.card?.action, 6);
  if (!acts.includes(action)) action = draft.action;
  const sym = (meetClean(parsed.card?.sym, 8).toUpperCase().replace(/[^A-Z0-9.\-]/g, '')) || draft.sym;
  let entry = meetNumOf(parsed.card?.entry) || draft.entry;
  let stop = meetNumOf(parsed.card?.stop) || draft.stop;
  let target = meetNumOf(parsed.card?.target) || draft.target;
  if (entry > 0) {
    if (!(stop > 0) || stop >= entry * 0.985) stop = Math.round(entry * 0.92 * 100) / 100;
    if (!(target > 0) || target <= entry * 1.015) target = Math.round(entry * 1.08 * 100) / 100;
  }
  const wRange: [number, number] = /매수|추가/.test(action) ? [10, 50]
    : (/청산|관망/.test(action) ? [0, 0] : [5, 100]);
  const weight = Math.max(wRange[0], Math.min(wRange[1], Math.round(meetNumOf(parsed.card?.weight) || draft.weight)));
  const conf = Math.max(40, Math.min(96, Math.round(meetNumOf(parsed.card?.conf) || draft.conf || 60)));
  let reasons = (Array.isArray(parsed.card?.reasons) ? parsed.card.reasons : [])
    .map((r: unknown) => meetClean(r, 120)).filter(Boolean).slice(0, 3);
  if (reasons.length < 3) return null;
  const card = {
    sym, nm: meetClean(parsed.card?.nm, 40) || draft.nm, action, weight, entry, stop, target, conf,
    reasons, dissent: dissent || '반대 의견을 확보하지 못했습니다 — 다음 회의에서 다시 교차검증합니다.',
  };
  return { speeches, card };
}

/* 규칙 폴백 — Gemini 전멸이어도 회의는 인물별 발언 + 카드로 끝난다(숫자는 초안 그대로). */
function meetFallbackMeet(title: string, members: MeetMember[], draft: MeetDraft, srcs: number) {
  const speeches: { who: string; role: string; kind: string; text: string }[] = [];
  const d = draft;
  const dirLine = /매수|추가/.test(d.action)
    ? d.sym + ' ' + d.action + ' · 비중 ' + d.weight + '% · 손절 ' + meetUsd(d.stop) + ' / 목표 ' + meetUsd(d.target)
    : d.sym + ' ' + d.action + ' — 비중 ' + d.weight + '%';
  members.forEach((m) => {
    let text = '';
    if (m.kind === 'sec') {
      text = '안건 「' + title + '」 정리했습니다 — ' + d.sym + ' ' + d.nm + '. 참석 ' + members.length + '명, 근거 ' + srcs + '건으로 진행합니다.';
    } else if (m.kind === 'adv') {
      text = '교차검증했습니다. 반대 의견 — ' + d.sym + ' 추세는 살아 있지만 ' + meetUsd(d.entry) + ' 위 추격은 손익비가 나쁩니다. 손절 ' + meetUsd(d.stop) + '부터 지키십시오.';
    } else {
      const skill = (m.skill || '미국주식 분석').split('·')[0].trim();
      text = skill + ' 기준으로 ' + d.sym + ' ' + d.action + ' 의견에 동의합니다 — ' + dirLine + '.';
      if (m.buff) text += ' ' + m.buff + ' 교본 효과까지 반영했습니다.';
    }
    speeches.push({ who: m.name, role: m.role, kind: m.kind, text: text.slice(0, 300) });
  });
  const card = {
    sym: d.sym, nm: d.nm, action: d.action, weight: d.weight, entry: d.entry, stop: d.stop, target: d.target,
    conf: d.conf || 60,
    reasons: [
      '시장: 실시간 공포·탐욕과 QQQ 추세를 기준으로 방향을 확인했습니다.',
      '스캐너: ' + d.sym + ' 추세·스윙 점수와 현재가 ' + meetUsd(d.entry) + ' 를 근거로 삼았습니다.',
      '규칙: 손절 ' + meetUsd(d.stop) + ' · 목표 ' + meetUsd(d.target) + ' 로 단일 진입·청산 원칙을 지킵니다.',
    ],
    dissent: d.sym + ' 진입가가 이미 많이 올라 손익비가 나쁠 수 있습니다 — 손절 ' + meetUsd(d.stop) + ' 이탈 시 미련 없이 정리해야 합니다.',
  };
  return { speeches, card };
}

async function handleMeeting(body: Record<string, unknown>) {
  const ag = (body.agenda && typeof body.agenda === 'object') ? body.agenda as Record<string, unknown> : {};
  const room = (body.room && typeof body.room === 'object') ? body.room as Record<string, unknown> : {};
  const dRaw = (body.draft && typeof body.draft === 'object') ? body.draft as Record<string, unknown> : {};
  const title = meetClean(ag.title, 60) || '자유 주제';
  const syms = (Array.isArray(ag.syms) ? ag.syms : []).map((x) => meetClean(x, 8)).filter(Boolean).slice(0, 4);
  const members: MeetMember[] = (Array.isArray(body.members) ? body.members : [])
    .slice(0, 12)
    .map((m: any) => ({
      name: meetClean(m?.name, 20),
      role: meetClean(m?.role, 40),
      kind: ['sec', 'adv', 'crew'].includes(String(m?.kind)) ? String(m?.kind) : 'crew',
      skill: meetClean(m?.skill, 120),
      buff: meetClean(m?.buff, 60),
    }))
    .filter((m) => m.name);
  if (!members.length) return json({ error: 'members required' }, 400);

  const draft: MeetDraft = {
    sym: meetClean(dRaw.sym, 8).toUpperCase().replace(/[^A-Z0-9.\-]/g, '') || syms[0] || 'QQQ',
    nm: meetClean(dRaw.nm, 40),
    action: ['매수', '추가', '보유', '축소', '청산', '관망'].includes(meetClean(dRaw.action, 6)) ? meetClean(dRaw.action, 6) : '보유',
    weight: meetNumOf(dRaw.weight),
    entry: meetNumOf(dRaw.entry),
    stop: meetNumOf(dRaw.stop),
    target: meetNumOf(dRaw.target),
    conf: Math.max(40, Math.min(96, Math.round(meetNumOf(dRaw.conf) || 60))),
  };
  const context = meetClean(body.context, 4000);
  const srcs = Number(room.src) || members.length;
  const cross = Number(room.cross) || 1;

  const contents = [
    '[회의실] ' + (meetClean(room.nm, 40) || '내 회의실') + ' · 정원 ' + (Number(room.cap) || members.length)
      + '명 · 근거 ' + srcs + '건 · 교차검증 ' + cross + '회 · 기준일 ' + meetClean(body.day, 10),
    '[안건] ' + title + (syms.length ? ' · 종목 ' + syms.join(', ') : '') + (meetClean(ag.note, 120) ? ' · ' + meetClean(ag.note, 120) : ''),
    '[소집 명단]',
    ...members.map((m, i) => (i + 1) + ') ' + m.name + ' — ' + m.role + ' (' + m.kind + ')'
      + (m.skill ? ' · 전공: ' + m.skill : '') + (m.buff ? ' · 아이템: ' + m.buff : '')),
    '[실시간 데이터]',
    context || '(데이터 없음)',
    '[규칙 초안] ' + draft.sym + ' ' + draft.action + ' · 비중 ' + draft.weight + '% · 진입 ' + meetUsd(draft.entry)
      + ' · 손절 ' + meetUsd(draft.stop) + ' · 목표 ' + meetUsd(draft.target) + ' · 확신 ' + draft.conf + '%',
    '[지시] 위 명단 ' + members.length + '명이 한 번씩 발언하고, 고문은 반대 의견을 반드시 낸다. JSON 만 출력하라.',
  ].join('\n');

  if (GEMINI_KEY) {
    const models = ['gemini-3.1-flash-lite', 'gemini-flash-lite-latest', 'gemini-3.8-flash'];
    const tried: string[] = [];
    const attempt = (model: string) => new Promise<{ model: string; out: NonNullable<ReturnType<typeof meetPackMeet>> }>((resolve, reject) => {
      askGeminiMeet(MEET_SYSTEM, contents, model, 15000).then((r) => {
        if (!r.ok) { tried.push(model + ':' + r.status); reject(new Error('status')); return; }
        const cand = r.body?.candidates?.[0];
        const raw = cand?.content?.parts?.map((p: { text?: string }) => p.text ?? '').join('') ?? '';
        if (!raw) { tried.push(model + ':empty'); reject(new Error('empty')); return; }
        const out = meetPackMeet(raw, members, draft);
        if (!out) { tried.push(model + ':shape'); reject(new Error('shape')); return; }
        tried.push(model + ':ok');
        resolve({ model, out });
      }).catch(() => { tried.push(model + ':err'); reject(new Error('err')); });
    });
    const hit = await Promise.any(models.map(attempt)).catch(() => null);
    if (hit) {
      return new Response(JSON.stringify({
        speeches: hit.out.speeches,
        card: hit.out.card,
        source: 'ai',
        model: hit.model,
        ...(body.debug ? { tried } : {}),
      }), {
        status: 200,
        headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'X-HQ-Model': hit.model, 'Cache-Control': 'no-store' },
      });
    }
  }
  const fb = meetFallbackMeet(title, members, draft, srcs);
  return new Response(JSON.stringify({ ...fb, source: 'fallback' }), {
    status: 200,
    headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'X-HQ-Model': 'rule-fallback', 'Cache-Control': 'no-store' },
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'invalid json' }, 400);
  }

  /* 🛡️ v18 — 욕설·비방·성적 표현이면 답을 만들지 않고 초코가 **기분 안 나쁘게 한 줄**로 안내한다.
     (성적 표현은 따로, 일반 욕설·비방은 따로 — 프론트가 먼저 막고, 여기는 2차 방어선) */
  if (isInappropriate(body.message)) {
    const badLine = /(섹스|섹쓰|야한|야겜|야짤|야설|야동|포르노|음란|변태|자위|알몸|나체|성관계|성기|강간|성폭행|가슴|엉덩이|벗어|오르가즘|딸딸이|야스|hentai|porn|sex)/i.test(String(body.message ?? ''))
      ? GUARD_REPLY_SEX : GUARD_REPLY;
    if (String(body.mode ?? '') === 'negotiate') {
      return json({ reply: badLine, accepted: false, sources: [], guide: true });
    }
    return json({
      replies: [{ sender: '초코', text: badLine }],
      agenda: [], screen: EMPTY_SCREEN(), sources: [], guide: true,
    });
  }

  /* v13 — AI 팀원 1:1 면담 · 스카우트 협상 모드.
     message 가 비어 있어도 되고, Gemini 키·모델이 죽어도 200 + 폴백 대사로 응답한다. */
  if (String(body.mode ?? '') === 'negotiate') {
    /* v14 — 모터스·은행·비서실·전략실 1:1 상담(kind:"consult")은 협상이 아니라 직무 상담으로 보낸다.
       AI 팀원 '한마디 전달'(kind:"interview" + actionType:"chat")은 v13 면담 경로를 그대로 쓴다. */
    const cKind = String(body.kind ?? '').toLowerCase();
    const cAct = String(body.actionType ?? '').toLowerCase();
    if (cKind === 'consult' || (cAct === 'chat' && cKind !== 'interview' && cKind !== 'scout')) {
      return await handleConsult(body);
    }
    return await handleNegotiate(body);
  }

  /* v17 — 🏢 내 회의실 실제 AI 회의. Gemini 키가 없어도 규칙 폴백으로 200 응답한다. */
  if (String(body.mode ?? '') === 'meeting') {
    return await handleMeeting(body);
  }

  if (!GEMINI_KEY) return json({ error: 'GEMINI_API_KEY not configured' }, 500);

  const message = String(body.message ?? '').replace(/\s+$/, '').trim().slice(0, 1200);
  if (!message) return json({ error: 'message required' }, 400);

  /* 🎫 발화자 — 게스트인지(회장님이 아닌지) · 이름 · 직급 (호칭 '{이름} {직급}님' 계산용) */
  const roleHintNow = String(body.roleHint ?? '');
  const guestFlag = body.guest === true || String(body.guest) === 'true'
    || (roleHintNow !== '' && roleHintNow !== '회장');
  const speakerName = (cleanName(body.userName, 20) || '게스트').replace(/\s+/g, ' ').trim() || '게스트';
  const speakerRank = cleanName(body.userRank, 8) || '사원';
  const speaker: Speaker = guestFlag && !/^박지훈$/.test(speakerName)
    ? { guest: true, name: speakerName, rank: speakerRank }
    : { guest: false, name: '박지훈', rank: '회장' };
  const history = Array.isArray(body.history) ? (body.history as Turn[]).slice(-10) : [];
  const context = typeof body.context === 'string' ? body.context.slice(0, 6000) : '';
  const crewObj = (body.crew && typeof body.crew === 'object') ? body.crew as {
    count?: number; roster?: string[]; context?: string;
  } : null;
  let crew = '';
  if (crewObj) {
    const roster = Array.isArray(crewObj.roster) ? crewObj.roster.map(String).slice(0, 12) : [];
    const cnt = Number(crewObj.count ?? roster.length) || 0;
    crew = '팀원 ' + cnt + '명'
      + (roster.length ? ': ' + roster.join(' / ') : ' — 아직 채용한 팀원이 없습니다.')
      + (typeof crewObj.context === 'string' && crewObj.context ? '\n' + crewObj.context.slice(0, 1200) : '');
  }
  let contents = buildContents(message, history, context, crew, speaker);
  const tried: string[] = [];

  async function tryModel(model: string, budget: number, useSearch: boolean) {
    tried.push(model + (useSearch ? '+search' : ''));
    let r: Awaited<ReturnType<typeof askGemini>>;
    try {
      r = await askGemini(model, contents, 0.85, budget, useSearch);
    } catch {
      ndbg.push(model + (useSearch ? '+s' : '') + ':err');
      return null;                                // 타임아웃·네트워크
    }
    if (!r.ok) {                                  // 400(tools 미지원)·503·429 등 → 다른 경로로
      ndbg.push(model + (useSearch ? '+s' : '') + ':' + String(r.status));
      return null;
    }
    const cand = r.body?.candidates?.[0];
    const raw = cand?.content?.parts?.map((p: { text?: string }) => p.text ?? '').join('') ?? '';
    if (!raw) { ndbg.push(model + ':empty:' + String(cand?.finishReason || '')); return null; }
    const packed = pack(raw, r.body, message);
    if (!packed.replies.length && !packed.agenda.length) { ndbg.push(model + ':noreply:' + raw.replace(/\s+/g, ' ').slice(0, 200)); return null; }
    const named = mentionedSender(message);
    if (named) packed.replies.sort((a, b) => Number(b.sender === named) - Number(a.sender === named));
    return { model: model + (useSearch ? '+search' : ''), ...packed };
  }

  /* 회장님 지시 — 가장 빠른 lite 두 모델을 '즉시 동시 레이스'로 보내 먼저 답한 쪽을 쓴다. */
  async function runRace(useSearch: boolean) {
    const racers = ['gemini-3.1-flash-lite', 'gemini-flash-lite-latest', 'gemini-3.8-flash']
      .map((m) => tryModel(m, m === 'gemini-3.8-flash' ? 9000 : 12000, useSearch));
    return await Promise.any(racers.map((p) => p.then((v) => v ?? Promise.reject(new Error('none')))))
      .catch(() => null) as Awaited<ReturnType<typeof tryModel>>;
  }

  /* 뉴스·시황·기업 이슈 질문이면 ① 우리 검색(Yahoo Finance + Google News + Bing News) → ② 그게 빈손일 때만
     Google Search grounding → ③ 일반 호출. 검색 결과가 있으면 그 사실을 컨텍스트로 넣고 모델을 부른다. */
  let got = null;
  let rows: NewsRow[] = [];
  let query: Query | null = null;
  const ndbg: string[] = [];
  if (needsWeb(message)) {
    const s = await webSearch(message, ndbg);
    rows = s.rows;
    query = s.query;
    if (rows.length && query) {
      contents += '\n\n' + newsBlock(rows, query.label, query);
      tried.push('web:' + rows.length);
    } else {
      got = await runRace(true);                    // 무료 키에서는 대개 429 → 아래에서 일반 호출로
      if (!got) {
        /* 검색이 모두 실패했는데 모델이 "검색해서 정리했다"고 말하면 거짓 보고가 된다 — 금지 문구를 넣는다 */
        contents += '\n\n[웹 검색 결과 없음] 지금은 웹 검색·뉴스 수집이 모두 실패했다. 검색했다고 말하지 말고,'
          + ' [실시간 데이터]에 있는 값만으로 답하라. 확인되지 않은 뉴스·수치는 "확인해서 바로 보고드리겠습니다"라고 말하라.';
        tried.push('no-web');
      }
    }
  }
  if (!got) got = await runRace(false);

  /* Gemini 가 모두 죽어도 검색 결과가 있으면 그 요약으로 답한다(빈손 응답 금지). */
  if (!got) {
    if (rows.length && query) {
      if (ndbg.length) tried.push(...ndbg);
      return new Response(JSON.stringify({
        replies: newsReplies(rows, query.label),
        agenda: [],
        screen: screenFromNews(rows, query.label),
        sources: sourcesFromRows(rows),
        ...(body.debug ? { model: 'search-only', tried } : {}),
      }), {
        status: 200,
        headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'X-HQ-Model': 'search-only', 'Cache-Control': 'no-store' },
      });
    }
    return json({ error: 'all models unavailable', tried }, 503);
  }

  /* 인사·잡담에는 스크린을 내리지 않는다 — 모델이 습관적으로 open=true 를 주는 것을 서버에서 막는다. */
  const SMALL_RE = /^(안녕|하이|ㅎㅇ|반가|수고|고마|감사|ㅋㅋ|ㅎㅎ|오케이|ㅇㅋ|좋아|잘했|굿|굳|hello|hi)/i;
  const SCREEN_RE = /스크린|화면|보여|차트|자료|띄워|띄우|브리핑|리포트|보고서|정리해|시세|시황/;
  const msgTrim = message.trim();
  if (got.screen.open && SMALL_RE.test(msgTrim) && msgTrim.length <= 20
      && !/[?？]/.test(msgTrim) && !SCREEN_RE.test(msgTrim)) {
    got.screen = EMPTY_SCREEN();
  }

  /* ── 검색 결과가 있으면 스크린은 검색 결과로 확정한다(v12) ──────────────────
     모델이 스크린을 안 내렸거나 불릿을 비웠거나, 검색에 없는 숫자를 지어내도 회장님 화면에는
     방금 실제로 받아온 헤드라인만 뜨게 한다. */
  if (rows.length && query) {
    got.screen = screenFromNews(rows, query.label);
    if (!got.sources.length) got.sources = sourcesFromRows(rows);
  }
  if (got.screen.open) {
    got.screen.title = tidyScreenTitle(got.screen.title);
    /* 검색 결과도 없고 불릿이 비었으면, 회의실 실시간 데이터로 화면 자료를 채운다. */
    if (!got.screen.bullets.length) {
      const fb = contextScreen(context);
      got.screen.bullets = fb.bullets;
      if (!got.screen.subtitle && fb.asOf) got.screen.subtitle = '기준일 ' + fb.asOf;
    }
    if (!got.screen.title) got.screen.title = got.screen.slide === 1 ? '회의실 리그 결산' : '오늘의 시황 브리핑';
    if (!got.screen.subtitle) got.screen.subtitle = '실시간 데이터 기준';
    if (!got.screen.note) got.screen.note = (got.screen.bullets.slice(0, 2).join(' · ') || got.screen.subtitle).slice(0, 160);
  }

  if (speaker && speaker.guest) {
    /* 🎫 게스트 안전장치 — 결재 안건은 절대 만들지 않고, 호칭도 '회장님'을 쓰지 않는다 */
    got.agenda = [];
    const honor = speaker.name + ' ' + speaker.rank + '님';
    got.replies = got.replies.map((r) => ({ ...r, text: honorize(r.text, honor) }));
  }
  if (ndbg.length) tried.push(...ndbg);
  return new Response(JSON.stringify({
    replies: got.replies,
    agenda: got.agenda,
    screen: got.screen,
    sources: got.sources,
    ...(body.debug ? { model: got.model, tried } : {}),
  }), {
    status: 200,
    headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'X-HQ-Model': got.model, 'Cache-Control': 'no-store' },
  });
});
