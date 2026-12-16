-- Migration 68: metric snapshots are visible to SEO staff only.
\set ON_ERROR_STOP on
begin;
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000ce01', 'seo4@ssc.test', '{}'),
  ('00000000-0000-0000-0000-00000000ce02', 'plain4@ssc.test', '{}');
update public.profiles set role = 'staff' where email in ('seo4@ssc.test', 'plain4@ssc.test');
insert into public.staff_permissions (user_id, perm) values ('00000000-0000-0000-0000-00000000ce01', 'seo');
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000ce01', true);
insert into public.seo_metric_snapshots (source, data) values ('gsc', '{"clicks": 10}');
do $$ begin
  begin insert into public.seo_metric_snapshots (source, data) values ('fake', '{}'); raise exception 'bad source';
  exception when check_violation then null; end;
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000ce02', true);
do $$ begin
  assert (select count(*) from public.seo_metric_snapshots) = 0, 'plain staff sees nothing';
  begin insert into public.seo_metric_snapshots (source, data) values ('gsc', '{}'); raise exception 'plain inserted';
  exception when insufficient_privilege then null; end;
end $$;
set local role anon;
do $$ begin
  assert (select count(*) from public.seo_metric_snapshots) = 0, 'anon sees nothing';
end $$;
reset role;
rollback;
\echo ALL SEO CONNECTIONS TESTS PASSED
