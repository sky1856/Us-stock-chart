begin;
-- Research market snapshots are content-addressed, private and never upserted.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('ckq-strategy-source-private','ckq-strategy-source-private',false,18000000,array['application/octet-stream'])
on conflict (id) do nothing;
do $$begin
  if not exists(select 1 from storage.buckets where id='ckq-strategy-source-private'
    and not public and file_size_limit=18000000) then raise exception 'unsafe_research_bucket';end if;
end$$;
-- Restrictive policies prevent other broad storage policies from exposing the bucket.
create policy ckq_strategy_source_is_private on storage.objects as restrictive
  for all to anon, authenticated
  using (bucket_id <> 'ckq-strategy-source-private')
  with check (bucket_id <> 'ckq-strategy-source-private');
-- One request cannot turn into two visible runs if its metadata is changed on retry.
create unique index ckq_research_one_request
on ckq_research_private.runs ((artifact#>>'{manifest,spec,simulationId}'))
where artifact#>>'{manifest,provenance,track}'='companion_rule_replay_v1';
commit;
