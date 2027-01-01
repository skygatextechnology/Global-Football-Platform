create table if not exists public.ai_live_match_updates (
  provider_match_id text primary key,
  home_team text not null,
  away_team text not null,
  league text not null default '',
  home_score integer,
  away_score integer,
  status text not null,
  minute integer,
  ai_summary text,
  ai_generated_at timestamptz,
  provider_updated_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_ai_live_match_updates_provider_updated
  on public.ai_live_match_updates(provider_updated_at desc);

alter table public.ai_live_match_updates enable row level security;

drop policy if exists "ai_live_match_updates_read_all" on public.ai_live_match_updates;
create policy "ai_live_match_updates_read_all"
  on public.ai_live_match_updates
  for select
  using (true);

grant select on public.ai_live_match_updates to anon, authenticated;
grant all on public.ai_live_match_updates to service_role;
