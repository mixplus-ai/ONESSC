-- Migration 67: IndexNow queue + flush, scan runs, AI log.
\set ON_ERROR_STOP on
begin;
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000cd01', 'seo3@ssc.test', '{}'),
  ('00000000-0000-0000-0000-00000000cd02', 'plain3@ssc.test', '{}');
update public.profiles set role = 'staff' where email in ('seo3@ssc.test', 'plain3@ssc.test');
insert into public.staff_permissions (user_id, perm) values ('00000000-0000-0000-0000-00000000cd01', 'seo');

-- off by default: nothing queued
insert into public.products (name, slug, is_published) values ('P0', 'p-zero', true);
do $$ begin assert (select count(*) from public.seo_indexnow_queue) = 0, 'off = no queue'; end $$;

update public.site_settings set value = value || '{"indexnow_enabled": true, "site_url": "https://www.example.com/", "indexnow_key": "abcdef0123456789abcdef0123456789"}' where key = 'seo_config';

-- publish, rename slug, unpublish, unpublished draft
insert into public.products (name, slug, is_published) values ('P1', 'p-one', true);
update public.products set slug = 'p-one-new' where slug = 'p-one';
update public.products set summary = 'x' where slug = 'p-one-new';   -- same pending row, no duplicate
insert into public.products (name, slug, is_published) values ('Draft', 'p-draft', false);
update public.products set is_published = false where slug = 'p-zero';
do $$ begin
  assert (select array_agg(path order by path) from public.seo_indexnow_queue) = '{/products/p-one,/products/p-one-new,/products/p-zero}', 'queue: ' || (select array_agg(path order by path) from public.seo_indexnow_queue)::text;
end $$;

-- published Q&A queues its pages
insert into public.seo_qa (question, short_answer, page_paths, status) values ('ติดตั้งกี่วัน', 'หนึ่งถึงสองวัน', '{/about}', 'draft');
do $$ begin assert not exists (select 1 from public.seo_indexnow_queue where path = '/about'), 'draft qa not queued'; end $$;

-- no pg_net here: flush marks the rows instead of failing
select public.seo_indexnow_flush();
do $$ begin assert (select count(*) from public.seo_indexnow_queue where error is not null) = 3, 'no pg_net noted'; end $$;

-- with a stand-in pg_net the batch goes out once, with the full URLs
create schema if not exists net;
create table net.sent (id bigint generated always as identity primary key, url text, body jsonb);
create function net.http_post(url text, body jsonb, headers jsonb, params jsonb default '{}', timeout_milliseconds integer default 5000)
  returns bigint language sql as $f$ insert into net.sent (url, body) values (url, body) returning id $f$;
do $$ begin assert public.seo_indexnow_flush() = 3, 'sent 3'; end $$;
do $$ begin
  assert (select body ->> 'host' from net.sent) = 'www.example.com', 'host';
  assert (select body ->> 'keyLocation' from net.sent) = 'https://www.example.com/abcdef0123456789abcdef0123456789.txt', 'key location';
  assert (select body -> 'urlList' from net.sent) ? 'https://www.example.com/products/p-one-new', 'url list';
  assert public.seo_indexnow_flush() = 0, 'nothing left';
end $$;

-- permissions
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000cd02', true);
do $$ begin
  assert (select count(*) from public.seo_indexnow_queue) = 0, 'plain staff sees no queue';
  begin perform public.seo_indexnow_flush(); raise exception 'plain flushed';
  exception when raise_exception then if sqlerrm = 'plain flushed' then raise; end if; end;
  begin insert into public.seo_scan_runs (pages) values (1); raise exception 'plain scan';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000cd01', true);
do $$ begin
  assert public.seo_indexnow_queue_paths('{/,/products,bad path}') = 2, 'manual queue';
  assert (select count(*) from public.seo_indexnow_queue) >= 5, 'seo sees queue';
end $$;
insert into public.seo_scan_runs (pages, summary) values (10, '{"broken": 1}');
insert into public.seo_ai_log (task, target, model) values ('meta', '/about', 'claude-opus-5-5');
do $$ begin
  assert (select count(*) from public.seo_scan_runs) = 1, 'scan saved';
  assert (select count(*) from public.seo_ai_log) = 1, 'ai log saved';
end $$;
reset role;

rollback;
\echo ALL SEO ROUND 3 TESTS PASSED
