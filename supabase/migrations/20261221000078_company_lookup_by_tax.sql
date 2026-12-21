-- Profile page "ค้นหา" button (Dec 21 2026): signed-in users look up a company name by its exact
-- 13-digit tax ID. Returns only the name of the matching company in our system (nothing else),
-- so customers can fill the company name the same way it is stored. Safe to run more than once.
create or replace function public.lookup_company_by_tax(p_tax_id text)
returns text language sql stable security definer set search_path = '' as $$
  select c.name from public.companies c
   where c.tax_id = regexp_replace(coalesce(p_tax_id, ''), '\D', '', 'g')
     and length(regexp_replace(coalesce(p_tax_id, ''), '\D', '', 'g')) = 13
   limit 1
$$;
revoke execute on function public.lookup_company_by_tax(text) from public, anon;
grant execute on function public.lookup_company_by_tax(text) to authenticated;
