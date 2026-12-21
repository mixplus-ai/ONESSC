-- TOR: the Approver fixes the document no. and date of the MAF / warranty letters (SPPM-CD-XXXX-XXXX until then).
-- Safe to run more than once.

-- content guard: RPCs (tor.rpc = on) may change content_html / doc_fields
create or replace function public.tor_docreq_content_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and not public.has_perm('tor.admin') and coalesce(current_setting('tor.rpc', true), '') <> 'on' then
    if tg_op = 'INSERT' then new.content_html := null; new.doc_fields := null;
    elsif new.content_html is distinct from old.content_html or new.doc_fields is distinct from old.doc_fields then
      raise exception 'เฉพาะ Admin แก้ไขเนื้อหาเอกสารได้' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;

-- Admin or Approver sets the letter no. + date (only MAF / WARRANTY, once the request is under review or later).
-- p_content: the saved wording with the date text swapped (sent by the app); null keeps it.
create or replace function public.tor_doc_set_fields(p_req uuid, p_no text, p_date date, p_content text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare d record; t record; r record; v_old jsonb;
begin
  if not (public.has_perm('tor.admin') or public.has_perm('tor.approve')) then raise exception 'ไม่มีสิทธิ์' using errcode = '42501'; end if;
  select * into d from public.tor_doc_requests where id = p_req for update;
  if not found then raise exception 'ไม่พบคำขอเอกสาร' using errcode = 'P0002'; end if;
  select * into t from public.tor_doc_types where id = d.doc_type_id;
  if t.code not in ('MAF', 'WARRANTY') then raise exception 'แก้ได้เฉพาะ MAF และหนังสือรับประกัน' using errcode = '22023'; end if;
  select * into r from public.tor_registrations where id = d.registration_id;
  if r.stage in ('draft', 'queue') then raise exception 'ยังไม่ถึงขั้นตอนออกเอกสาร' using errcode = '55000'; end if;
  if length(trim(coalesce(p_no, ''))) < 3 then raise exception 'กรุณาระบุเลขที่เอกสาร' using errcode = '22023'; end if;
  if p_date is null then raise exception 'กรุณาระบุวันที่เอกสาร' using errcode = '22023'; end if;
  if p_content is not null and length(p_content) > 200000 then raise exception 'เนื้อหายาวเกินไป' using errcode = '22023'; end if;
  v_old := coalesce(d.doc_fields, '{}'::jsonb);
  perform set_config('tor.rpc', 'on', true);
  update public.tor_doc_requests
     set doc_fields = v_old || jsonb_build_object('no', trim(p_no), 'date', to_char(p_date, 'YYYY-MM-DD')),
         content_html = coalesce(p_content, content_html)
   where id = p_req;
  perform set_config('tor.rpc', '', true);
  if v_old->>'no' is distinct from trim(p_no) or v_old->>'date' is distinct from to_char(p_date, 'YYYY-MM-DD') then
    perform public.tor_log(d.registration_id, 'doc_fields', null, null,
      'แก้เลขที่/วันที่ ' || t.name_th || ' → ' || trim(p_no) || ' · ' || to_char(p_date, 'YYYY-MM-DD'), false);
  end if;
end $$;
revoke execute on function public.tor_doc_set_fields(uuid, text, date, text) from public, anon;
grant execute on function public.tor_doc_set_fields(uuid, text, date, text) to authenticated;

notify pgrst, 'reload schema';
