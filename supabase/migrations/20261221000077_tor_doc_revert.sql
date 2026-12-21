-- TOR (Dec 21 2026): Admin can take back an issued document (back to "requested") or cancel / reopen a requested document.
-- The document number is kept, so issuing again reuses it. Every change is written to the history.
-- Safe to run more than once.
create or replace function public.tor_doc_set_status(p_req uuid, p_status text, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare d record; t record; v_action text; v_msg text;
begin
  if not public.has_perm('tor.admin') then raise exception 'ไม่มีสิทธิ์' using errcode = '42501'; end if;
  if p_status not in ('requested', 'cancelled') then raise exception 'สถานะไม่ถูกต้อง' using errcode = '22023'; end if;
  select * into d from public.tor_doc_requests where id = p_req for update;
  if not found then raise exception 'ไม่พบคำขอเอกสาร' using errcode = 'P0002'; end if;
  if d.status = p_status then return; end if;
  select * into t from public.tor_doc_types where id = d.doc_type_id;
  update public.tor_doc_requests
     set status = p_status, issued_at = null, issued_by = null,
         file_path = case when p_status = 'requested' then null else file_path end
   where id = p_req;
  v_action := case when p_status = 'cancelled' then 'doc_cancelled' when d.status = 'issued' then 'doc_reverted' else 'doc_reopened' end;
  v_msg := case v_action when 'doc_cancelled' then 'ยกเลิกเอกสาร ' when 'doc_reverted' then 'ย้อนกลับเอกสารเป็นรอออก ' else 'เปิดคำขอเอกสารใหม่ ' end
           || t.name_th || coalesce(' เลขที่ ' || d.doc_no, '') || coalesce(' · ' || nullif(trim(p_note), ''), '');
  perform public.tor_log(d.registration_id, v_action, null, null, v_msg, true);
end $$;
revoke execute on function public.tor_doc_set_status(uuid, text, text) from public, anon;
grant execute on function public.tor_doc_set_status(uuid, text, text) to authenticated;

-- Approver takes back a decision (approved / rejected by mistake): back to Admin review so the data can be fixed.
create or replace function public.tor_reopen(p_id uuid, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  select * into r from public.tor_registrations where id = p_id for update;
  if not found or not public.has_perm('tor.approve') then raise exception 'ไม่มีสิทธิ์' using errcode = '42501'; end if;
  if r.status not in ('approved', 'rejected') then raise exception 'รายการนี้ยังไม่มีผลการพิจารณา' using errcode = '55000'; end if;
  if length(trim(coalesce(p_note, ''))) < 3 then raise exception 'กรุณาระบุเหตุผลที่ย้อนกลับ' using errcode = '22023'; end if;
  perform set_config('tor.rpc', 'on', true);
  update public.tor_registrations
     set status = 'in_progress', stage = 'admin_review', decided_by = null, decided_at = null, decision_reason = null,
         reviewer_id = case when public.has_perm('tor.admin') then auth.uid() else reviewer_id end,
         review_started_at = now()
   where id = p_id;
  perform set_config('tor.rpc', '', true);
  perform public.tor_log(p_id, 'reopened', r.stage, 'admin_review', 'ย้อนกลับผลการพิจารณาเพื่อแก้ไข · ' || trim(p_note), true);
end $$;
revoke execute on function public.tor_reopen(uuid, text) from public, anon;
grant execute on function public.tor_reopen(uuid, text) to authenticated;
