-- SEO & AI Visibility Center, round 4: numbers pulled from Search Console, GA4, Bing Webmaster Tools and
-- PageSpeed Insights by the server function seo-data (keys in Netlify env, never in the browser or here).
-- Each pull is one row; the dashboard shows the latest row per source and "Not Connected" when there is none.
-- Safe to run again.
create table if not exists public.seo_metric_snapshots (
  id          uuid primary key default gen_random_uuid(),
  source      text not null check (source in ('gsc', 'ga4', 'bing', 'psi')),
  target      text,                                 -- page path for PageSpeed
  data        jsonb not null default '{}'::jsonb,
  fetched_by  uuid references auth.users (id) on delete set null default auth.uid(),
  fetched_at  timestamptz not null default now()
);
create index if not exists seo_metric_snapshots_latest on public.seo_metric_snapshots (source, target, fetched_at desc);

alter table public.seo_metric_snapshots enable row level security;
drop policy if exists seo_metrics_select on public.seo_metric_snapshots;
create policy seo_metrics_select on public.seo_metric_snapshots for select to authenticated using ((select public.has_perm('seo')));
drop policy if exists seo_metrics_insert on public.seo_metric_snapshots;
create policy seo_metrics_insert on public.seo_metric_snapshots for insert to authenticated
  with check ((select public.has_perm('seo')) and fetched_by = (select auth.uid()));
grant select, insert on public.seo_metric_snapshots to authenticated;

-- keep one year of history
create or replace function public.seo_metrics_trim()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.seo_metric_snapshots where fetched_at < now() - interval '400 days';
  return null;
end $$;
drop trigger if exists seo_metrics_trim on public.seo_metric_snapshots;
create trigger seo_metrics_trim after insert on public.seo_metric_snapshots for each statement execute function public.seo_metrics_trim();
