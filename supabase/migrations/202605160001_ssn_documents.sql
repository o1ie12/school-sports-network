create table if not exists public.ssn_documents (
  key text primary key,
  payload jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.ssn_documents enable row level security;

drop policy if exists "Public can read SSN documents" on public.ssn_documents;
create policy "Public can read SSN documents"
on public.ssn_documents
for select
to anon, authenticated
using (true);

drop policy if exists "Authenticated users can write SSN documents" on public.ssn_documents;
create policy "Authenticated users can write SSN documents"
on public.ssn_documents
for all
to authenticated
using (true)
with check (true);

create or replace function public.touch_ssn_documents_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists touch_ssn_documents_updated_at on public.ssn_documents;
create trigger touch_ssn_documents_updated_at
before update on public.ssn_documents
for each row
execute function public.touch_ssn_documents_updated_at();

alter publication supabase_realtime add table public.ssn_documents;
