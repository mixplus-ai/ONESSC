-- SEO & AI Visibility Center, round 3
--   1) IndexNow: every publish / edit / unpublish of a public page queues its URL; a server job sends the queue
--      to api.indexnow.org (Bing, Yandex, Seznam, Naver …) every 10 minutes. Only when IndexNow is switched on
--      in SEO settings. Nothing is sent from the browser and no key leaves the server except the public key file.
--   2) seo_scan_runs: saved results of the technical SEO monitor, so the team shares one history and alerts.
--   3) seo_ai_log: who asked the AI writing assistant for what (audit; the prompt text itself is not stored).
-- Safe to run again.

-- ---------------------------------------------------------------------------- 1) IndexNow queue
create table if not exists public.seo_indexnow_queue (
  id          bigint generated always as identity primary key,
  path        text not null check (path ~ '^/[^\s#]*$'),
  reason      text not null default 'edit',
  queued_at   timestamptz not null default now(),
  sent_at     timestamptz,
  request_id  bigint,               -- pg_net request id
  status      int,                  -- HTTP status from IndexNow (200/202 ok)
  error       text
);
create unique index if not exists seo_indexnow_queue_pending on public.seo_indexnow_queue (path) where sent_at is null;
create index if not exists seo_indexnow_queue_sent on public.seo_indexnow_queue (sent_at desc);

-- queue one path (no-op while IndexNow is off; one pending row per path)
create or replace function public.seo_indexnow_enqueue(p_path text, p_reason text default 'edit')
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_path is null or p_path !~ '^/[^\s#]*$' then return; end if;
  if coalesce((select (value ->> 'indexnow_enabled')::boolean from public.site_settings where key = 'seo_config'), false) is not true then
    return;
  end if;
  insert into public.seo_indexnow_queue (path, reason) values (p_path, left(coalesce(p_reason, 'edit'), 40))
  on conflict (path) where sent_at is null do nothing;
end $$;
revoke execute on function public.seo_indexnow_enqueue(text, text) from public, anon, authenticated;

-- triggers on the tables behind public URLs. A row counts when it is public before OR after the change
-- (so unpublishing also tells search engines to re-crawl and drop it).
create or replace function public.seo_indexnow_row()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  n jsonb := case when tg_op = 'DELETE' then null else to_jsonb(new) end;
  o jsonb := case when tg_op = 'INSERT' then null else to_jsonb(old) end;
  flag text := tg_argv[0];      -- column that makes the row public
  prefix text := tg_argv[1];    -- URL prefix
  keycol text := tg_argv[2];    -- column used in the URL
  r jsonb;
begin
  foreach r in array array[o, n] loop
    if r is not null and (flag = '-' or coalesce((r ->> flag)::boolean, false)) and coalesce(r ->> keycol, '') <> '' then
      perform public.seo_indexnow_enqueue(prefix || (r ->> keycol), lower(tg_op));
    end if;
  end loop;
  return null;
end $$;

drop trigger if exists seo_indexnow on public.products;
create trigger seo_indexnow after insert or update or delete on public.products
  for each row execute function public.seo_indexnow_row('is_published', '/products/', 'slug');
drop trigger if exists seo_indexnow on public.packages;
create trigger seo_indexnow after insert or update or delete on public.packages
  for each row execute function public.seo_indexnow_row('is_published', '/packages/', 'slug');
drop trigger if exists seo_indexnow on public.courses;
create trigger seo_indexnow after insert or update or delete on public.courses
  for each row execute function public.seo_indexnow_row('is_active', '/training/course/', 'code');
drop trigger if exists seo_indexnow on public.portfolio_projects;
create trigger seo_indexnow after insert or update or delete on public.portfolio_projects
  for each row execute function public.seo_indexnow_row('is_published', '/portfolio/', 'id');
drop trigger if exists seo_indexnow on public.site_published_pages;
create trigger seo_indexnow after insert or update or delete on public.site_published_pages
  for each row execute function public.seo_indexnow_row('-', '/', 'slug');

-- published Q&A shows on its pages; SEO overrides change a page's head
create or replace function public.seo_indexnow_qa()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare p text;
begin
  if (tg_op <> 'INSERT' and old.status = 'published') or (tg_op <> 'DELETE' and new.status = 'published') then
    for p in select distinct x from unnest(
      coalesce(case when tg_op <> 'DELETE' then new.page_paths end, '{}') || coalesce(case when tg_op <> 'INSERT' then old.page_paths end, '{}')) x
    loop perform public.seo_indexnow_enqueue(p, 'qa'); end loop;
  end if;
  return null;
end $$;
drop trigger if exists seo_indexnow on public.seo_qa;
create trigger seo_indexnow after insert or update or delete on public.seo_qa
  for each row execute function public.seo_indexnow_qa();

create or replace function public.seo_indexnow_override()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform public.seo_indexnow_enqueue(coalesce(new.path, old.path), 'seo');
  return null;
end $$;
drop trigger if exists seo_indexnow on public.seo_pages;
create trigger seo_indexnow after insert or update or delete on public.seo_pages
  for each row execute function public.seo_indexnow_override();

-- send the queue (cron every 10 min, or "ส่งตอนนี้" in the SEO Center). Returns how many URLs were sent.
create or replace function public.seo_indexnow_flush()
returns int
language plpgsql security definer set search_path = ''
as $$
declare
  cfg jsonb := (select value from public.site_settings where key = 'seo_config');
  site text := rtrim(coalesce(cfg ->> 'site_url', ''), '/');
  host text := substring(site from '^https?://([^/:]+)');
  k text := cfg ->> 'indexnow_key';
  urls text[];
  ids bigint[];
  rid bigint;
begin
  -- browser callers need the seo permission; the cron job runs without a user
  if auth.uid() is not null and not public.has_perm('seo') then
    raise exception 'ต้องมีสิทธิ์ SEO';
  end if;

  -- record answers to earlier sends (pg_net keeps responses for a few hours)
  if to_regclass('net._http_response') is not null then
    execute 'update public.seo_indexnow_queue q set status = r.status_code, error = nullif(left(coalesce(r.error_msg, ''''), 300), '''')
               from net._http_response r where q.request_id = r.id and q.status is null and q.sent_at is not null';
  end if;

  if coalesce((cfg ->> 'indexnow_enabled')::boolean, false) is not true or host is null or coalesce(k, '') !~ '^[a-f0-9]{8,128}$' then
    return 0;
  end if;

  select array_agg(id order by id), array_agg(site || path order by id) into ids, urls
    from (select id, path from public.seo_indexnow_queue where sent_at is null order by id limit 10000) s;
  if ids is null then return 0; end if;

  if to_regprocedure('net.http_post(text,jsonb,jsonb,jsonb,integer)') is null then
    update public.seo_indexnow_queue set error = 'pg_net ไม่ได้เปิดใช้' where id = any(ids);
    return 0;
  end if;

  execute 'select net.http_post(url := $1, body := $2, headers := $3, timeout_milliseconds := 20000)'
    into rid
    using 'https://api.indexnow.org/indexnow',
          jsonb_build_object('host', host, 'key', k, 'keyLocation', site || '/' || k || '.txt', 'urlList', to_jsonb(urls)),
          '{"Content-Type": "application/json; charset=utf-8"}'::jsonb;

  update public.seo_indexnow_queue set sent_at = now(), request_id = rid, error = null where id = any(ids);
  delete from public.seo_indexnow_queue where sent_at < now() - interval '90 days';
  return array_length(ids, 1);
end $$;
revoke execute on function public.seo_indexnow_flush() from public, anon;
grant execute on function public.seo_indexnow_flush() to authenticated;

-- queue every public URL once (button "ส่งทุกหน้า"); the browser passes the list from the sitemap
create or replace function public.seo_indexnow_queue_paths(p_paths text[])
returns int
language plpgsql security definer set search_path = ''
as $$
declare p text; n int := 0;
begin
  if not public.has_perm('seo') then raise exception 'ต้องมีสิทธิ์ SEO'; end if;
  foreach p in array coalesce(p_paths, '{}') loop
    if p ~ '^/[^\s#]*$' then perform public.seo_indexnow_enqueue(p, 'manual'); n := n + 1; end if;
  end loop;
  return n;
end $$;
revoke execute on function public.seo_indexnow_queue_paths(text[]) from public, anon;
grant execute on function public.seo_indexnow_queue_paths(text[]) to authenticated;

alter table public.seo_indexnow_queue enable row level security;
drop policy if exists seo_indexnow_select on public.seo_indexnow_queue;
create policy seo_indexnow_select on public.seo_indexnow_queue for select to authenticated
  using ((select public.has_perm('seo')));
grant select on public.seo_indexnow_queue to authenticated;

-- schedule (only where pg_cron exists, i.e. on Supabase)
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'seo-indexnow';
    perform cron.schedule('seo-indexnow', '*/10 * * * *', 'select public.seo_indexnow_flush()');
  end if;
end $$;

-- ---------------------------------------------------------------------------- 2) monitor runs
create table if not exists public.seo_scan_runs (
  id          uuid primary key default gen_random_uuid(),
  started_by  uuid references auth.users (id) on delete set null default auth.uid(),
  started_at  timestamptz not null default now(),
  pages       int not null default 0,
  summary     jsonb not null default '{}'::jsonb,   -- counts per check
  issues      jsonb not null default '[]'::jsonb    -- [{path, check, level, detail}]
);
create index if not exists seo_scan_runs_started on public.seo_scan_runs (started_at desc);
alter table public.seo_scan_runs enable row level security;
drop policy if exists seo_scan_select on public.seo_scan_runs;
create policy seo_scan_select on public.seo_scan_runs for select to authenticated using ((select public.has_perm('seo')));
drop policy if exists seo_scan_insert on public.seo_scan_runs;
create policy seo_scan_insert on public.seo_scan_runs for insert to authenticated
  with check ((select public.has_perm('seo')) and started_by = (select auth.uid()));
drop policy if exists seo_scan_delete on public.seo_scan_runs;
create policy seo_scan_delete on public.seo_scan_runs for delete to authenticated using ((select public.has_perm('seo.publish')));
grant select, insert, delete on public.seo_scan_runs to authenticated;

-- keep the last 60 runs
create or replace function public.seo_scan_trim()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.seo_scan_runs where id in (select id from public.seo_scan_runs order by started_at desc offset 60);
  return null;
end $$;
drop trigger if exists seo_scan_trim on public.seo_scan_runs;
create trigger seo_scan_trim after insert on public.seo_scan_runs for each statement execute function public.seo_scan_trim();

-- ---------------------------------------------------------------------------- 3) AI assistant log
create table if not exists public.seo_ai_log (
  id          bigint generated always as identity primary key,
  user_id     uuid references auth.users (id) on delete set null default auth.uid(),
  task        text not null,                 -- meta / qa / outline
  target      text,                          -- page path or product slug
  model       text,
  input_tokens  int,
  output_tokens int,
  ok          boolean not null default true,
  error       text,
  created_at  timestamptz not null default now()
);
create index if not exists seo_ai_log_created on public.seo_ai_log (created_at desc);
alter table public.seo_ai_log enable row level security;
drop policy if exists seo_ai_log_select on public.seo_ai_log;
create policy seo_ai_log_select on public.seo_ai_log for select to authenticated using ((select public.has_perm('seo')));
drop policy if exists seo_ai_log_insert on public.seo_ai_log;
create policy seo_ai_log_insert on public.seo_ai_log for insert to authenticated
  with check ((select public.has_perm('seo')) and user_id = (select auth.uid()));
grant select, insert on public.seo_ai_log to authenticated;
