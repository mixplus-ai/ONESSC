-- TOR: QR code on the MAF / warranty letters → public page that confirms the letter is genuine.
-- Each requested document gets a random, unguessable token; the QR opens /verify/doc/<token>.
-- Safe to run more than once.

alter table public.tor_doc_requests add column if not exists verify_token uuid not null default gen_random_uuid();
create unique index if not exists tor_docreq_verify_idx on public.tor_doc_requests (verify_token);

-- Public check (also for people who are not signed in): only what is printed on the letter + approval status.
create or replace function public.tor_verify_doc(p_token uuid)
returns table (doc_title text, doc_no text, doc_date date, project_name text, project_no text, egp_no text, agency text,
               company_name text, doc_status text, ssc_status text, ssc_at timestamptz, sppm_status text, sppm_at timestamptz, valid boolean)
language sql stable security definer set search_path = '' as $$
  select coalesce(nullif(d.doc_fields->>'title', ''), t.name_th),
         coalesce(nullif(d.doc_fields->>'no', ''), d.doc_no),
         coalesce(case when (d.doc_fields->>'date') ~ '^\d{4}-\d{2}-\d{2}$' then (d.doc_fields->>'date')::date end,
                  (d.issued_at at time zone 'Asia/Bangkok')::date),
         r.project_name, r.project_no, r.egp_no, r.agency, r.company_name,
         d.status,
         r.status, r.decided_at,
         r.sppm_status, r.sppm_decided_at,
         (d.status = 'issued' and r.status = 'approved' and r.sppm_status = 'approved')
    from public.tor_doc_requests d
    join public.tor_doc_types t on t.id = d.doc_type_id
    join public.tor_registrations r on r.id = d.registration_id
   where d.verify_token = p_token and r.stage <> 'draft'
$$;
revoke execute on function public.tor_verify_doc(uuid) from public;
grant execute on function public.tor_verify_doc(uuid) to anon, authenticated;

notify pgrst, 'reload schema';
