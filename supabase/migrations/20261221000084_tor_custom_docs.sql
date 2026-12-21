-- TOR: customers add their own document lines ("+ เพิ่มรายการ"); several typed lines per request use the
-- "Other" type, so the one-per-type rule now counts the typed text too. Supply confirmation letter removed
-- from the request form (old requests keep it). Safe to run more than once.
do $$
declare c text;
begin
  select conname into c from pg_constraint
   where conrelid = 'public.tor_doc_requests'::regclass and contype = 'u'
     and pg_get_constraintdef(oid) = 'UNIQUE (registration_id, doc_type_id)';
  if c is not null then execute format('alter table public.tor_doc_requests drop constraint %I', c); end if;
end $$;
create unique index if not exists tor_docreq_reg_type_text_idx
  on public.tor_doc_requests (registration_id, doc_type_id, coalesce(other_text, ''));

update public.tor_doc_types set is_active = false where code = 'SUPPLY';

notify pgrst, 'reload schema';
