-- Migration 66: SEO & AI Visibility Center tables, permissions, Q&A workflow, suggested redirects, anon visibility.
\set ON_ERROR_STOP on
begin;
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000cc01', 'seo@ssc.test', '{}'),
  ('00000000-0000-0000-0000-00000000cc02', 'seopub@ssc.test', '{}'),
  ('00000000-0000-0000-0000-00000000cc03', 'plain@ssc.test', '{}');
update public.profiles set role = 'staff' where email in ('seo@ssc.test', 'seopub@ssc.test', 'plain@ssc.test');
insert into public.staff_permissions (user_id, perm) values
  ('00000000-0000-0000-0000-00000000cc01', 'seo'),
  ('00000000-0000-0000-0000-00000000cc02', 'seo'),
  ('00000000-0000-0000-0000-00000000cc02', 'seo.publish'),
  ('00000000-0000-0000-0000-00000000cc02', 'products');

do $$ begin
  assert (select count(*) from public.site_settings where key in ('seo_config', 'seo_entity')) = 2, 'settings seeded';
  assert jsonb_array_length((select value -> 'product_types' from public.site_settings where key = 'seo_entity')) = 3, '3 product types';
end $$;

set local role authenticated;
-- 'seo' writes page SEO and drafts Q&A, but can't approve / publish
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000cc01', true);
insert into public.seo_pages (path, title, description) values ('/about', 'เกี่ยวกับเรา', 'ข้อมูลบริษัท');
insert into public.seo_qa (question, short_answer, page_paths, ai_generated) values ('อินเวอร์เตอร์รับประกันกี่ปี', '12 ปี', '{/about}', true);
update public.seo_qa set status = 'review';
do $$ begin
  begin update public.seo_qa set status = 'approved'; raise exception 'seo approved';
  exception when raise_exception then if sqlerrm = 'seo approved' then raise; end if; end;
  begin insert into public.seo_qa (question, short_answer, status) values ('ถามอะไร', 'ตอบ', 'published'); raise exception 'seo published';
  exception when raise_exception then if sqlerrm = 'seo published' then raise; end if; end;
end $$;
update public.site_settings set value = value || '{"llms_enabled": true}' where key = 'seo_config';

-- seo.publish: AI answer must be approved before published
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000cc02', true);
do $$ begin
  begin update public.seo_qa set status = 'published'; raise exception 'ai skipped approval';
  exception when raise_exception then if sqlerrm = 'ai skipped approval' then raise; end if; end;
end $$;
update public.seo_qa set status = 'approved';
update public.seo_qa set status = 'published';
do $$ begin
  assert (select approved_by from public.seo_qa) = '00000000-0000-0000-0000-00000000cc02', 'approver stamped';
  assert (select published_at from public.seo_qa) is not null, 'published stamped';
end $$;

-- a plain staff member without 'seo' can't write SEO rows or settings
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000cc03', true);
do $$ begin
  begin insert into public.seo_pages (path, title) values ('/x', 'x'); raise exception 'plain wrote seo';
  exception when insufficient_privilege then null; end;
end $$;
update public.site_settings set value = '{}' where key = 'seo_config';
do $$ begin
  assert (select value ->> 'llms_enabled' from public.site_settings where key = 'seo_config') = 'true', 'plain staff could not change settings';
end $$;

-- slug change → inactive suggested 301
reset role;
insert into public.brands (id, name, slug) values ('00000000-0000-0000-0000-0000000000b1', 'SEO Brand', 'seo-brand');
insert into public.products (id, brand_id, name, slug, is_published) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'SEO Inverter', 'seo-inv', true);
update public.products set slug = 'seo-inv-2' where id = '00000000-0000-0000-0000-0000000000a1';
update public.products set slug = 'seo-inv-3' where id = '00000000-0000-0000-0000-0000000000a1';
do $$ begin
  assert (select count(*) from public.seo_redirects where source = 'slug_change' and not is_active) = 2, 'two suggestions';
  assert (select to_path from public.seo_redirects where from_path = '/products/seo-inv') = '/products/seo-inv-3', 'no redirect chain';
end $$;
update public.products set slug = 'seo-inv' where id = '00000000-0000-0000-0000-0000000000a1';
do $$ begin
  assert not exists (select 1 from public.seo_redirects where from_path = '/products/seo-inv'), 'live URL not redirected';
end $$;
insert into public.seo_qa (question, short_answer, status) values ('ร่างที่ยังไม่เผยแพร่', 'ร่าง', 'draft');
insert into public.seo_experts (full_name, is_published) values ('ซ่อน', false), ('วิศวกร ก', true);
update public.seo_redirects set is_active = true where from_path = '/products/seo-inv-2';

-- anon: sees only published / public rows; never the team link of experts
set local role anon;
do $$ begin
  assert (select count(id) from public.seo_qa) = 1, 'anon sees published Q&A only';
  assert (select count(id) from public.seo_experts) = 1, 'anon sees published experts only';
  assert (select count(from_path) from public.seo_redirects) = 1, 'anon sees active redirects only';
  assert (select count(path) from public.seo_pages) = 1, 'anon reads page SEO';
  begin perform team_member_id from public.seo_experts; raise exception 'anon read team link';
  exception when insufficient_privilege then null; end;
  begin perform note from public.seo_references; raise exception 'anon read ref note';
  exception when insufficient_privilege then null; end;
  begin perform created_by from public.seo_qa; raise exception 'anon read qa author id';
  exception when insufficient_privilege then null; end;
  begin insert into public.seo_pages (path) values ('/hack'); raise exception 'anon wrote';
  exception when insufficient_privilege then null; end;
end $$;
rollback;
\echo ALL SEO CENTER TESTS PASSED
