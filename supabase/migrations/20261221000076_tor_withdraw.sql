-- TOR add-on (Dec 21 2026): customers can delete their own request (draft, or submitted but not yet taken by an Admin).
-- Safe to run more than once. Same content as in 20261221000074 for new databases.
-- Customer deletes their own request: a draft, or a submitted one an Admin has not taken from the queue yet.
-- Files are removed by the app first (storage policy below); history goes with the row, audit_logs keeps a copy.
create or replace function public.tor_can_withdraw(p_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.tor_registrations r
                  where r.id = p_id and r.user_id = (select auth.uid())
                    and (r.status = 'draft' or (r.status = 'in_progress' and r.stage = 'queue')))
$$;
create or replace function public.tor_withdraw(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  select * into r from public.tor_registrations where id = p_id for update;
  if not found or r.user_id is distinct from auth.uid() then
    raise exception 'ไม่พบคำขอนี้' using errcode = '42501';
  end if;
  if not (r.status = 'draft' or (r.status = 'in_progress' and r.stage = 'queue')) then
    raise exception 'เจ้าหน้าที่รับเรื่องแล้ว ลบคำขอนี้ไม่ได้ กรุณาติดต่อเจ้าหน้าที่' using errcode = '55000';
  end if;
  delete from public.tor_registrations where id = p_id;
end $$;
revoke execute on function public.tor_withdraw(uuid) from public, anon;
grant execute on function public.tor_withdraw(uuid) to authenticated;

drop policy if exists tor_files_obj_delete on storage.objects;
create policy tor_files_obj_delete on storage.objects for delete to authenticated
  using (bucket_id = 'tor-files' and (public.tor_can_edit(public.tor_file_reg(name)) or public.tor_can_withdraw(public.tor_file_reg(name))
         or (select public.has_perm('tor.admin'))));
