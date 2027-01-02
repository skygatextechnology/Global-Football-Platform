create table if not exists public.ai_fan_rooms (
  slug text primary key,
  club_name text not null,
  league text not null default 'Global',
  created_at timestamptz not null default now()
);

create table if not exists public.ai_fan_messages (
  id uuid primary key default gen_random_uuid(),
  room_slug text not null references public.ai_fan_rooms(slug) on delete cascade,
  user_id uuid,
  sender_name text not null default 'Fan',
  message text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_ai_fan_messages_room_time
  on public.ai_fan_messages(room_slug, created_at desc);

insert into public.ai_fan_rooms (slug, club_name, league) values
  ('real-madrid', 'Real Madrid', 'La Liga'),
  ('barcelona', 'FC Barcelona', 'La Liga'),
  ('manchester-city', 'Manchester City', 'Premier League'),
  ('liverpool', 'Liverpool FC', 'Premier League'),
  ('arsenal', 'Arsenal FC', 'Premier League'),
  ('bayern-munich', 'Bayern Munich', 'Bundesliga'),
  ('psg', 'Paris Saint-Germain', 'Ligue 1'),
  ('inter-milan', 'Inter Milan', 'Serie A'),
  ('al-hilal', 'Al Hilal', 'Saudi Pro League'),
  ('al-ahly', 'Al Ahly SC', 'Egyptian Premier League')
on conflict (slug) do nothing;

alter table public.ai_fan_rooms enable row level security;
alter table public.ai_fan_messages enable row level security;

drop policy if exists "fan_rooms_read_all" on public.ai_fan_rooms;
create policy "fan_rooms_read_all"
  on public.ai_fan_rooms for select using (true);

drop policy if exists "fan_messages_read_all" on public.ai_fan_messages;
create policy "fan_messages_read_all"
  on public.ai_fan_messages for select using (true);

drop policy if exists "fan_messages_insert_auth" on public.ai_fan_messages;
grant select on public.ai_fan_rooms, public.ai_fan_messages to anon, authenticated;
revoke insert, update, delete on public.ai_fan_rooms, public.ai_fan_messages from anon, authenticated;

do $$
begin
  alter publication supabase_realtime add table public.ai_fan_messages;
exception
  when duplicate_object then null;
  when undefined_object then null;
end;
$$;
