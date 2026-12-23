-- Dec 23 (owner): in a certificate-document request the project name is ONE field and must be picked from
-- the customer's registered projects (ลงทะเบียนโครงการ). The name / province / district follow the picked project,
-- and a portal request cannot be submitted without one. Already-submitted and imported requests are not touched.
-- Idempotent: safe to run again.

create or replace function public.tor_reg_project_sync() returns trigger
language plpgsql security definer set search_path = '' as $$
declare pj record;
begin
  -- drafts always follow the project; Admin may still correct a submitted request
  if new.project_id is not null and (tg_op = 'INSERT' or new.project_id is distinct from old.project_id or new.status = 'draft') then
    select p.project_name, p.province, p.district into pj from public.tor_projects p where p.id = new.project_id;
    if found then
      new.project_name := pj.project_name;
      if pj.province is not null then new.province := pj.province; end if;
      if pj.district is not null and coalesce(new.district, '') = '' then new.district := pj.district; end if;
    end if;
  end if;
  -- submit (draft → queue) of a customer request needs a registered project
  if tg_op = 'UPDATE' and old.status = 'draft' and new.status <> 'draft' and coalesce(new.source, 'portal') = 'portal'
     and new.project_id is null then
    raise exception 'กรุณาเลือกชื่อโครงการจากโครงการที่ลงทะเบียนไว้ (เมนู ลงทะเบียนโครงการ)' using errcode = '23514';
  end if;
  return new;
end $$;
drop trigger if exists tor_reg_project_sync on public.tor_registrations;
create trigger tor_reg_project_sync before insert or update on public.tor_registrations
  for each row execute function public.tor_reg_project_sync();

notify pgrst, 'reload schema';
