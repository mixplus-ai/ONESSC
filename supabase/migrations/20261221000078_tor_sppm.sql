-- TOR: after the internal approval a project goes to SPPM for approval (tracked here),
-- Project Lookup matches part of any number or name, and MAF / warranty wording can be edited per request. Safe to run more than once.

alter table public.tor_registrations
  add column if not exists sppm_status     text,
  add column if not exists sppm_sent_at    timestamptz,
  add column if not exists sppm_decided_at timestamptz,
  add column if not exists sppm_note       text,
  add column if not exists sppm_by         uuid references auth.users (id) on delete set null;
do $$ begin
  alter table public.tor_registrations add constraint tor_reg_sppm_status_chk check (sppm_status in ('pending', 'approved', 'rejected'));
exception when duplicate_object then null;
end $$;
create index if not exists tor_reg_sppm_idx on public.tor_registrations (sppm_status) where sppm_status is not null;

-- SPPM columns change only through tor_sppm_set(); approval opens the SPPM step, undoing the approval clears it
create or replace function public.tor_reg_sppm() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_rpc boolean := coalesce(current_setting('tor.rpc', true), '') = 'on';
begin
  if tg_op = 'INSERT' then
    if not v_rpc and auth.uid() is not null then
      new.sppm_status := null; new.sppm_sent_at := null; new.sppm_decided_at := null; new.sppm_note := null; new.sppm_by := null;
    end if;
    return new;
  end if;
  if not v_rpc and auth.uid() is not null and (
       new.sppm_status is distinct from old.sppm_status or new.sppm_sent_at is distinct from old.sppm_sent_at
    or new.sppm_decided_at is distinct from old.sppm_decided_at or new.sppm_note is distinct from old.sppm_note
    or new.sppm_by is distinct from old.sppm_by) then
    raise exception 'เปลี่ยนสถานะ SPPM ได้ผ่านขั้นตอนของระบบเท่านั้น' using errcode = '42501';
  end if;
  if new.status = 'approved' and old.status is distinct from 'approved' and new.source = 'portal' then
    new.sppm_status := 'pending'; new.sppm_sent_at := now(); new.sppm_decided_at := null; new.sppm_note := null; new.sppm_by := null;
  elsif new.status is distinct from 'approved' and old.status = 'approved' then
    new.sppm_status := null; new.sppm_sent_at := null; new.sppm_decided_at := null; new.sppm_note := null; new.sppm_by := null;
  end if;
  return new;
end $$;
drop trigger if exists tor_reg_sppm on public.tor_registrations;
create trigger tor_reg_sppm before insert or update on public.tor_registrations
  for each row execute function public.tor_reg_sppm();

-- requests approved before this change wait for SPPM too
update public.tor_registrations set sppm_status = 'pending', sppm_sent_at = coalesce(decided_at, now())
 where status = 'approved' and source = 'portal' and sppm_status is null;

-- Admin or Approver records the SPPM result (or puts it back to waiting)
create or replace function public.tor_sppm_set(p_id uuid, p_status text, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  select * into r from public.tor_registrations where id = p_id for update;
  if not found or not (public.has_perm('tor.admin') or public.has_perm('tor.approve')) then
    raise exception 'ไม่มีสิทธิ์' using errcode = '42501';
  end if;
  if r.status <> 'approved' then raise exception 'ต้องอนุมัติภายในก่อน จึงส่ง SPPM ได้' using errcode = '55000'; end if;
  if p_status not in ('pending', 'approved', 'rejected') then raise exception 'สถานะ SPPM ไม่ถูกต้อง' using errcode = '22023'; end if;
  if p_status = 'rejected' and length(trim(coalesce(p_note, ''))) < 3 then
    raise exception 'กรุณาระบุเหตุผลที่ SPPM ไม่อนุมัติ' using errcode = '22023';
  end if;
  perform set_config('tor.rpc', 'on', true);
  update public.tor_registrations
     set sppm_status = p_status,
         sppm_sent_at = coalesce(sppm_sent_at, now()),
         sppm_decided_at = case when p_status = 'pending' then null else now() end,
         sppm_by = case when p_status = 'pending' then null else auth.uid() end,
         sppm_note = nullif(trim(coalesce(p_note, '')), '')
   where id = p_id;
  perform set_config('tor.rpc', '', true);
  perform public.tor_log(p_id, 'sppm_' || p_status, 'approved', 'approved', p_note, false);
end $$;
revoke execute on function public.tor_sppm_set(uuid, text, text) from public, anon;
grant execute on function public.tor_sppm_set(uuid, text, text) to authenticated;

-- Project Lookup: part of a registration / project / e-GP / TOR no., agency or project name is enough
create or replace function public.tor_lookup(p_q text)
returns table (reg_no text, legacy_reg_id text, project_name text, project_no text, egp_no text, agency text, province text,
               status text, submitted_at timestamptz, match text, score numeric, company_name text, sales_name text)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_q text := trim(coalesce(p_q, ''));
  v_like text;
  v_full boolean := public.has_perm('tor.admin') or public.has_perm('tor.approve');
begin
  if not (public.has_perm('tor.lookup') or v_full) then raise exception 'ไม่มีสิทธิ์ค้นหาโครงการ' using errcode = '42501'; end if;
  if length(v_q) < 2 then return; end if;
  v_like := '%' || replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  return query
  select x.reg_no, x.legacy_reg_id, x.project_name, x.project_no, x.egp_no, x.agency, x.province, x.status,
         coalesce(x.legacy_created_at, x.submitted_at), x.m, x.sc, case when v_full then x.company_name end, x.sales_name
    from (
      select r.*,
             case when r.reg_no ilike v_like or r.legacy_reg_id ilike v_like then 'registration_id'
                  when r.project_no ilike v_like or (length(public.tor_norm_no(v_q)) >= 2 and public.tor_norm_no(r.project_no) like '%' || public.tor_norm_no(v_q) || '%') then 'project_no'
                  when r.egp_no ilike v_like or (length(public.tor_norm_no(v_q)) >= 2 and public.tor_norm_no(r.egp_no) like '%' || public.tor_norm_no(v_q) || '%') then 'egp_no'
                  when r.tor_no ilike v_like then 'tor_no'
                  when r.project_name ilike v_like then 'name_part'
                  when r.agency ilike v_like then 'agency'
                  else 'name' end as m,
             case when r.project_name ilike v_like then 0.95 else public.tor_similarity(v_q, r.project_name) end::numeric as sc
        from public.tor_registrations r
       where r.stage <> 'draft'
    ) x
   where x.m <> 'name' or x.sc >= 0.6
   order by (x.m in ('registration_id', 'project_no', 'egp_no', 'tor_no')) desc, x.sc desc, x.submitted_at desc
   limit 50;
end $$;
revoke execute on function public.tor_lookup(text) from public, anon;
grant execute on function public.tor_lookup(text) to authenticated;

-- MAF / warranty letters: Admin edits the wording per request before printing (kept here)
alter table public.tor_doc_requests add column if not exists content_html text;
-- per-request letter fields Admin can edit: {"title": "...", "no": "SPPM-CD-6508-2845", "date": "2026-12-17"}
alter table public.tor_doc_requests add column if not exists doc_fields jsonb;
do $$ begin
  alter table public.tor_doc_requests add constraint tor_docreq_content_len check (length(content_html) <= 200000);
exception when duplicate_object then null;
end $$;
create or replace function public.tor_docreq_content_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and not public.has_perm('tor.admin') then
    if tg_op = 'INSERT' then new.content_html := null; new.doc_fields := null;
    elsif new.content_html is distinct from old.content_html or new.doc_fields is distinct from old.doc_fields then
      raise exception 'เฉพาะ Admin แก้ไขเนื้อหาเอกสารได้' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists tor_docreq_content_guard on public.tor_doc_requests;
create trigger tor_docreq_content_guard before insert or update on public.tor_doc_requests
  for each row execute function public.tor_docreq_content_guard();

-- Letter look for MAF / warranty letters: header, footer, watermark, signature and stamp images
-- (files in tor-files/letter/…, uploaded in TOR Settings). Signature + stamp are printed only after SPPM approved.
alter table public.tor_settings add column if not exists letter jsonb not null default '{}'::jsonb;

create or replace function public.tor_file_readable(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.tor_files f
     where f.path = p_name and public.tor_can_read(f.registration_id)
       and (f.kind <> 'internal' or (select public.has_perm('tor.admin')) or (select public.has_perm('tor.approve'))))
  or exists (
    select 1 from public.tor_doc_requests d
     where d.file_path = p_name and public.tor_can_read(d.registration_id))
  or (p_name like 'letter/%' and ((select public.has_perm('tor.admin')) or (select public.has_perm('tor.approve')) or (select public.has_perm('tor.settings'))))
$$;
drop policy if exists tor_files_obj_insert on storage.objects;
create policy tor_files_obj_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'tor-files' and (public.tor_can_edit(public.tor_file_reg(name)) or (select public.has_perm('tor.admin'))
              or (name like 'letter/%' and (select public.has_perm('tor.settings')))));
drop policy if exists tor_files_obj_delete on storage.objects;
create policy tor_files_obj_delete on storage.objects for delete to authenticated
  using (bucket_id = 'tor-files' and (public.tor_can_edit(public.tor_file_reg(name)) or public.tor_can_withdraw(public.tor_file_reg(name))
         or (select public.has_perm('tor.admin')) or (name like 'letter/%' and (select public.has_perm('tor.settings')))));

-- SOLAR PPM wording for the two letters we prepare (from the owner's samples, Dec 2026); still editable in TOR Settings
update public.tor_doc_types set template_html = '<p style="text-align:center">หนังสือฉบับนี้ออกไว้เพื่อแสดงว่า</p><p style="text-align:center">บริษัท โซลาร์ พีพีเอ็ม จำกัด (สำนักงานใหญ่) ตั้งอยู่เลขที่ 33-35 ถนนพิษณุโลก<br>แขวงดุสิต เขตดุสิต กรุงเทพมหานคร 10300<br>เป็นผู้ผลิตและจำหน่าย แผงโซลาร์เซลล์ ที่ได้รับมาตรฐานผลิตภัณฑ์อุตสาหกรรม<br>มอก.61730 เล่ม 2-2567 และ มอก.61215 เล่ม 1 (1) - 2561</p><p style="text-align:center"><b>แต่งตั้งให้</b></p><p style="text-align:center"><b>{{company_name}}</b><br>{{company_address}}<br>เลขประจำตัวผู้เสียภาษีอากร {{tax_id}}</p><p style="text-align:center">เป็นผู้แทนจำหน่าย แผงโซลาร์เซลล์ ภายใต้เครื่องหมายการค้า SOLAR PPM</p><p style="text-align:center"><b>สำหรับโครงการ</b></p><p style="text-align:center">{{project_name}} (เลขที่โครงการ : {{project_ref}})</p><p style="text-align:center">ตั้งแต่วันที่ {{doc_date}} เป็นต้นไป</p><p style="text-align:center">จึงออกหนังสือฉบับนี้ไว้เพื่อแสดงเป็นสำคัญ</p><p style="text-align:center;margin-top:1.5em">[[ลายเซ็น]]</p><p style="text-align:center">( นายชำนาญ พรพิไลลักษณ์ และ นางกนกกร แทนไกรศร )<br>กรรมการผู้มีอำนาจ<br>บริษัท โซลาร์ พีพีเอ็ม จำกัด</p>' where code = 'MAF';
update public.tor_doc_types set template_html = '<p><b>เรื่อง</b> รับประกันผลิตภัณฑ์และรับรองคุณสมบัติ</p><p><b>เรียน</b> ท่านประธานและคณะกรรมการประกวดราคา</p><p style="text-indent:2.5em">ตามประกาศ {{agency}} โครงการ {{project_name}} (เลขที่โครงการ : {{project_ref}})</p><p style="text-indent:2.5em">บริษัท โซลาร์ พีพีเอ็ม จำกัด มีสำนักงานใหญ่ตั้งอยู่เลขที่ 33-35 ถนนพิษณุโลก แขวงดุสิต เขตดุสิต กรุงเทพฯ 10300 และ มีที่ตั้งโรงงานอยู่เลขที่ 17/9-10 หมู่ที่ 3 ตำบลหนองข้างคอก อำเภอเมืองชลบุรี จังหวัดชลบุรี 20000 ในฐานะที่เป็นผู้ผลิต ผลิตภัณฑ์แผงเซลล์แสงอาทิตย์ยี่ห้อ SOLAR PPM รุ่น {{product_list}}</p><p style="text-indent:2.5em">บริษัท โซลาร์ พีพีเอ็ม จำกัด ผู้ผลิตแผงเซลล์แสงอาทิตย์ยี่ห้อ SOLAR PPM ขอรับรองว่าผลิตภัณฑ์ที่นำเสนอ ได้ผ่านการรับรองคุณภาพและการทดสอบคุณสมบัติการออกแบบ ตามมาตรฐานอุตสาหกรรม (มอก) เลขที่ 61215 เล่ม 1(1) - 2561 และเลขที่ 61730 เล่ม 2-2567 ซึ่งผลิตจาก โรงงานที่ได้มาตรฐาน ISO9001, ISO14001 และ ISO45001 โดยผลิตภัณฑ์ที่นำเสนอได้รับรองการรับประกันคุณภาพแผงเซลล์แสงอาทิตย์ไม่น้อยกว่า 15 ปี และรับรองกำลังการผลิตไฟฟ้าของแผงเซลล์แสงอาทิตย์ไม่น้อยกว่าร้อยละ 80 ภายใน 30 ปี โดยผลิตภัณฑ์เป็นของแท้ ของใหม่ ไม่เคยใช้งานมาก่อน ไม่เป็นของเก่า เก็บอยู่ในสภาพที่พร้อมใช้งานได้ทันที เป็นรุ่นที่อยู่ในสายงานผลิตปัจจุบัน โดยแผงเซลล์แสงอาทิตย์ที่เสนอนี้มีคุณสมบัติตามข้อกำหนดของราชการที่กำหนดไว้ในเอกสารทุกประการ</p><p style="text-indent:2.5em">จึงเรียนมาเพื่อโปรดพิจารณา</p><p style="text-align:center;margin-top:2.5em">ขอแสดงความนับถือ</p><p style="text-align:center">[[ลายเซ็น]]</p><p style="text-align:center">( นายชำนาญ พรพิไลลักษณ์ และ นางกนกกร แทนไกรศร )<br>กรรมการผู้มีอำนาจ<br>บริษัท โซลาร์ พีพีเอ็ม จำกัด</p>' where code = 'WARRANTY';

notify pgrst, 'reload schema';
