-- Promotions page: a promotion can be shown under its own "CLEARANCE SALE" heading.
alter table public.promotions add column if not exists is_clearance boolean not null default false;
notify pgrst, 'reload schema';
