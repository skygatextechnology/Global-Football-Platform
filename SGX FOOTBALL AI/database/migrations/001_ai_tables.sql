-- SGX FOOTBALL AI additive tables (safe to run against existing Supabase project)
-- Does NOT modify or recreate existing matches, teams, players, or competitions tables.

create extension if not exists pgcrypto;

create table if not exists public.ai_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  title text not null default 'New Football Conversation',
  language text not null default 'en' check (language in ('en', 'ar', 'fr', 'de')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.ai_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.ai_conversations(id) on delete cascade,
  user_id uuid not null,
  role text not null check (role in ('user', 'assistant', 'system')),
  content text not null,
  sources jsonb not null default '[]'::jsonb,
  data_timestamp timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.ai_analysis_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid,
  report_type text not null,
  entity_ref text,
  language text not null default 'en',
  summary text not null,
  payload jsonb not null default '{}'::jsonb,
  storage_path text,
  created_at timestamptz not null default now()
);

create table if not exists public.ai_predictions (
  id uuid primary key default gen_random_uuid(),
  match_id text,
  model_name text not null default 'poisson',
  home_win_pct numeric(5,2),
  draw_pct numeric(5,2),
  away_win_pct numeric(5,2),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.ai_knowledge_documents (
  id uuid primary key default gen_random_uuid(),
  category text not null,
  title text not null,
  language text not null default 'en',
  source text not null,
  source_url text,
  storage_path text not null,
  verification_status text not null default 'unverified',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.ai_sync_logs (
  id uuid primary key default gen_random_uuid(),
  status text not null check (status in ('ok', 'error', 'skipped')),
  updated_count integer not null default 0,
  details text not null default '',
  synced_at timestamptz not null default now()
);

create table if not exists public.ai_feedback (
  id uuid primary key default gen_random_uuid(),
  message_id uuid references public.ai_messages(id) on delete set null,
  user_id uuid not null,
  rating smallint check (rating in (-1, 1)),
  comment text,
  created_at timestamptz not null default now()
);

create index if not exists idx_ai_conversations_user on public.ai_conversations(user_id, updated_at desc);
create index if not exists idx_ai_messages_conv on public.ai_messages(conversation_id, created_at asc);
create index if not exists idx_ai_sync_logs_time on public.ai_sync_logs(synced_at desc);
create index if not exists idx_ai_predictions_match on public.ai_predictions(match_id, created_at desc);