# 기존 PR #11을 사용하는 Dot 공개 테스트

- 질문은 등록된 지훈님 운영자와 Supabase Auth의 서버 관리 속성 `app_metadata.dot_guest = true`로 승인된 게스트만 보낼 수 있습니다. 게스트에게 관리자 권한을 부여하지 않습니다. 익명 계정과 사용자 편집 가능 메타데이터는 권한으로 인정하지 않습니다.
- 일반 대화와 임직원끼리의 일상 대화는 기존 Gemini가 맡습니다. AI 임직원 발언은 운영자·게스트의 직접 입력과 다르며 Dot 연결을 일으키지 않습니다. Gemini 답변은 Dot의 답변으로 표시하지 않습니다.
- 기존 입력창에서 “닷님 안녕하세요”를 입력하면 공개 전송 확인과 (첫 요청인 경우) Supabase Auth 로그인을 거칩니다. 로그인 비밀번호는 Supabase로만 전달합니다. 현재 게임은 닉네임과 별도로 Auth 사용자 등록이 필요하며, 게스트라고 입력한 이름은 권한이 아닙니다.
- 운영자와 게스트는 자신의 답변만 확인합니다. 서버는 본인의 인증 사용자, 요청 UUID, 원본 댓글 번호를 묶어 서명합니다. 작성자와 표식이 맞는 Dot 답만 게임에 원문 표시합니다. 답을 받기 전에는 Gemini로 대체하지 않습니다.
- Edge 서버 설정: `DOT_BRIDGE_SUBMITTER_UID`, `DOT_BRIDGE_GITHUB_TOKEN` (이 저장소 PR 댓글에 필요한 최소 권한), `DOT_BRIDGE_REQUEST_LOGIN`, `DOT_BRIDGE_REPLY_LOGIN`, `DOT_BRIDGE_TICKET_KEY` (서버에서 생성한 무작위 값 32자 이상), `DOT_BRIDGE_ENABLE_PUBLIC_TEST=true`. `GEMINI_API_KEY`는 공개해도 되는 문구인지 분류하는 데만 사용합니다. 키·비밀번호·인증번호를 채팅이나 코드에 넣지 않습니다.
- PR #11은 공개이며 별도 저장소 또는 PR은 추가하지 않습니다. 요청을 명시적으로 승인한 경우만 전송하고 전체 게임 채팅은 남기지 않습니다. 초코 협업 PR #1은 그대로 둡니다. 비공개 질문은 PR에 쓰지 마세요.
- 운영 전 승인 게스트·일반 계정·직원 발언·다른 사람의 표식이 모두 올바르게 제한되는지 확인하고 실제 인사 왕복을 테스트합니다. 이 문서의 SQL이나 서버 설정은 아직 운영 서버에 적용되지 않았습니다.

## 서버용 질문 빈도 제한

승인 계정은 최소 5분 간격으로 질문할 수 있고, 테스트 일일 한도는 운영자 12건·게스트 3건입니다. 이 함수는 Supabase 서버의 서비스 역할로만 호출합니다. 미설치 또는 오류 시 서비스는 PR에 게시하지 않습니다.

```sql
create schema if not exists dot_bridge_private;
revoke all on schema dot_bridge_private from public, anon, authenticated;
grant usage on schema dot_bridge_private to service_role;
create table if not exists dot_bridge_private.rate (
  uid uuid primary key, last_seen timestamptz not null, utc_day date not null, attempts integer not null
);
alter table dot_bridge_private.rate enable row level security;
revoke all on dot_bridge_private.rate from public, anon, authenticated;
grant select, insert, update on dot_bridge_private.rate to service_role;

create or replace function public.dot_bridge_take_slot(recipient_uid uuid, request_kind text)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  stamp timestamptz := clock_timestamp();
  day_key date := timezone('UTC', stamp)::date;
  max_attempts integer; accepted boolean;
begin
  if recipient_uid is null or request_kind is null or request_kind not in ('owner','guest') then return false; end if;
  max_attempts := case request_kind when 'owner' then 12 else 3 end;
  insert into dot_bridge_private.rate as previous (uid, last_seen, utc_day, attempts)
    values (recipient_uid, stamp, day_key, 1)
  on conflict (uid) do update set
    last_seen = excluded.last_seen,
    utc_day = excluded.utc_day,
    attempts = case when previous.utc_day = excluded.utc_day then previous.attempts + 1 else 1 end
  where previous.last_seen <= stamp - interval '5 minutes'
    and (previous.utc_day <> day_key or previous.attempts < max_attempts)
  returning true into accepted;
  return coalesce(accepted, false);
end;
$$;
revoke all on function public.dot_bridge_take_slot(uuid,text) from public, anon, authenticated;
grant execute on function public.dot_bridge_take_slot(uuid,text) to service_role;
```
