-- Money received: transport money, allowances, payment for small projects and the like, from schools,
-- businesses and anyone else. Kept apart from expenses and budgets so it can be reviewed later
-- (who gave what, for what, and when). Adding it never changes a budget.

create table public.income (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default app.current_user_id() references public.profiles (id) on delete cascade,
  amount numeric(14, 2) not null check (amount > 0),
  -- Who gave it, e.g. "St. Mary's School".
  source text not null check (char_length(btrim(source)) between 1 and 60),
  -- What it was for, e.g. "Transport" or "Website project".
  purpose text check (purpose is null or char_length(btrim(purpose)) between 1 and 60),
  note text check (note is null or char_length(note) <= 280),
  received_on date not null check (received_on >= date '2000-01-01'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index income_user_received_on_idx on public.income (user_id, received_on desc, created_at desc);

create trigger income_set_updated_at
  before update on public.income
  for each row execute function public.set_updated_at();

revoke all on public.income from public;
grant select, delete on public.income to spendwise_user;
grant insert (amount, source, purpose, note, received_on) on public.income to spendwise_user;
grant update (amount, source, purpose, note, received_on) on public.income to spendwise_user;

alter table public.income enable row level security;

create policy "Read own income" on public.income
  for select to spendwise_user using ((select app.current_user_id()) = user_id);
create policy "Create own income" on public.income
  for insert to spendwise_user with check ((select app.current_user_id()) = user_id);
create policy "Update own income" on public.income
  for update to spendwise_user using ((select app.current_user_id()) = user_id) with check ((select app.current_user_id()) = user_id);
create policy "Delete own income" on public.income
  for delete to spendwise_user using ((select app.current_user_id()) = user_id);
