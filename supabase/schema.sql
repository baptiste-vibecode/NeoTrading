-- NeoTrading — schéma Supabase (tables préfixées nt_, RLS : chaque utilisateur ne voit que ses lignes)
create table if not exists public.nt_accounts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  cash numeric not null default 100000,
  initial_deposit numeric not null default 100000,
  prefs jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.nt_positions (
  user_id uuid not null references auth.users(id) on delete cascade,
  symbol text not null,
  name text,
  qty numeric not null,
  avg_price numeric not null,
  opened_at timestamptz not null default now(),
  primary key (user_id, symbol)
);
create table if not exists public.nt_orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  symbol text not null,
  name text,
  side text not null check (side in ('buy','sell')),
  type text not null check (type in ('market','limit','stop')),
  qty numeric not null check (qty > 0),
  limit_price numeric,
  status text not null default 'open' check (status in ('open','filled','cancelled')),
  fill_price numeric,
  fee numeric default 0,
  pnl numeric,
  created_at timestamptz not null default now(),
  filled_at timestamptz
);
create index if not exists nt_orders_user_idx on public.nt_orders(user_id, created_at desc);
create table if not exists public.nt_equity (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  ts timestamptz not null default now(),
  equity numeric not null
);
create index if not exists nt_equity_user_idx on public.nt_equity(user_id, ts);

alter table public.nt_accounts enable row level security;
alter table public.nt_positions enable row level security;
alter table public.nt_orders enable row level security;
alter table public.nt_equity enable row level security;

create policy nt_accounts_own on public.nt_accounts for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy nt_positions_own on public.nt_positions for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy nt_orders_own on public.nt_orders for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy nt_equity_own on public.nt_equity for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
