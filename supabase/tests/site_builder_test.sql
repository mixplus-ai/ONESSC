-- Migration 60: website builder pages, permissions, publish.
\set ON_ERROR_STOP on
begin;
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000aa01', 'webeditor@ssc.test', '{}'),
  ('00000000-0000-0000-0000-00000000aa02', 'webpages@ssc.test', '{}'),
  ('00000000-0000-0000-0000-00000000aa03', 'nobody@ssc.test', '{}');
update public.profiles set role = 'staff' where email in ('webeditor@ssc.test', 'webpages@ssc.test', 'nobody@ssc.test');
insert into public.staff_permissions (user_id, perm) values
  ('00000000-0000-0000-0000-00000000aa01', 'web.edit'),
  ('00000000-0000-0000-0000-00000000aa02', 'web.edit'),
  ('00000000-0000-0000-0000-00000000aa02', 'web.pages'),
  ('00000000-0000-0000-0000-00000000aa02', 'web.publish');
set local role authenticated;

-- web.pages creates pages; reserved / bad slugs refused
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000aa02', true);
insert into public.site_pages (title, slug, draft) values ('บริการ', 'services', '{"schemaVersion":1}');
insert into public.site_pages (title, slug, parent_id)
  select 'ติดตั้ง', 'services/install', id from public.site_pages where slug = 'services';
do $$ begin
  begin insert into public.site_pages (title, slug) values ('x', 'products'); raise exception 'reserved slug allowed';
  exception when check_violation then null; end;
  begin insert into public.site_pages (title, slug) values ('x', 'Bad Slug'); raise exception 'bad slug allowed';
  exception when check_violation then null; end;
  -- parent can't move under its child
  begin
    update public.site_pages set parent_id = (select id from public.site_pages where slug = 'services/install') where slug = 'services';
    raise exception 'cycle allowed';
  exception when raise_exception then
    if sqlerrm = 'cycle allowed' then raise; end if;
  end;
end $$;

-- web.edit: edits content, can't rename or create
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000aa01', true);
update public.site_pages set draft = '{"schemaVersion":1,"x":1}', draft_rev = draft_rev + 1 where slug = 'services';
do $$ begin
  assert (select draft ->> 'x' from public.site_pages where slug = 'services') = '1', 'editor saved draft';
  begin update public.site_pages set slug = 'svc' where slug = 'services'; raise exception 'editor renamed';
  exception when raise_exception then if sqlerrm = 'editor renamed' then raise; end if; end;
  begin insert into public.site_pages (title, slug) values ('y', 'yy'); raise exception 'editor created';
  exception when insufficient_privilege then null; end;
  begin perform public.publish_site_page((select id from public.site_pages where slug = 'services')); raise exception 'editor published';
  exception when raise_exception then if sqlerrm = 'editor published' then raise; end if; end;
end $$;
insert into public.site_page_versions (page_id, content) select id, draft from public.site_pages where slug = 'services';

-- no permission: sees nothing
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000aa03', true);
do $$ begin assert (select count(*) from public.site_pages) = 0, 'no-perm staff sees no pages'; end $$;

-- publish; anon reads the published copy only; rename follows
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000aa02', true);
select public.publish_site_page(id) from public.site_pages where slug = 'services';
update public.site_pages set slug = 'our-services' where slug = 'services';
set local role anon;
select set_config('request.jwt.claim.sub', '', true);
do $$ begin
  assert (select count(*) from public.site_pages) = 0, 'anon sees no drafts';
  assert (select content ->> 'x' from public.site_published_pages where slug = 'our-services') = '1', 'anon reads published, slug synced';
end $$;
\echo ALL SITE BUILDER TESTS PASSED
rollback;
