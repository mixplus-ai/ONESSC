-- TOR: customers download staff-uploaded documents right away, but the MAF / warranty letters only after
-- SPPM approved (also enforced on the file itself, not only hidden in the app). Safe to run more than once.
create or replace function public.tor_file_readable(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select (
    exists (
      select 1 from public.tor_files f
       where f.path = p_name and public.tor_can_read(f.registration_id)
         and (f.kind <> 'internal' or (select public.has_perm('tor.admin')) or (select public.has_perm('tor.approve'))))
    or exists (
      select 1 from public.tor_doc_requests d
       where d.file_path = p_name and public.tor_can_read(d.registration_id))
    or (p_name like 'letter/%' and ((select public.has_perm('tor.admin')) or (select public.has_perm('tor.approve')) or (select public.has_perm('tor.settings'))))
  ) and (
    (select public.has_perm('tor.admin')) or (select public.has_perm('tor.approve'))
    or not exists (
      select 1 from public.tor_doc_requests d
        join public.tor_doc_types t on t.id = d.doc_type_id
        join public.tor_registrations r on r.id = d.registration_id
       where d.file_path = p_name and t.code in ('MAF', 'WARRANTY') and r.sppm_status is distinct from 'approved')
  )
$$;

notify pgrst, 'reload schema';
