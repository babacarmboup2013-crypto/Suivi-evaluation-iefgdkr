-- Suivi-évaluation IGDKR - Supabase schema
-- Run this in Supabase SQL Editor (https://supabase.com/dashboard > SQL Editor).

create table if not exists public.app_state (
  id text primary key default 'main',
  data jsonb not null,
  updated_at timestamptz not null default now(),
  constraint app_state_singleton check (id = 'main')
);

-- Keep updated_at fresh on every write.
create or replace function public.touch_app_state_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists app_state_touch_updated_at on public.app_state;
create trigger app_state_touch_updated_at
before update on public.app_state
for each row
execute function public.touch_app_state_updated_at();

-- This app uses its own email/password auth (kept for compatibility) and
-- accesses Supabase with the anon key from the browser. Enable RLS and allow
-- anon/authenticated access to the singleton row. For stricter security,
-- replace these policies with Supabase Auth-based policies.
-- Table-level privileges for the browser (anon key) and authenticated clients.
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on table public.app_state to anon, authenticated;
grant select, insert, update, delete on table public.app_state to service_role;

alter table public.app_state enable row level security;

drop policy if exists "app_state_select" on public.app_state;
create policy "app_state_select"
on public.app_state for select
to anon, authenticated
using (id = 'main');

drop policy if exists "app_state_insert" on public.app_state;
create policy "app_state_insert"
on public.app_state for insert
to anon, authenticated
with check (id = 'main');

drop policy if exists "app_state_update" on public.app_state;
create policy "app_state_update"
on public.app_state for update
to anon, authenticated
using (id = 'main')
with check (id = 'main');

drop policy if exists "app_state_delete" on public.app_state;
create policy "app_state_delete"
on public.app_state for delete
to anon, authenticated
using (id = 'main');
