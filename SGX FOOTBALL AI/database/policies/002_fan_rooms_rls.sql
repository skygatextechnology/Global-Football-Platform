alter table public.ai_fan_rooms enable row level security;
alter table public.ai_fan_messages enable row level security;

drop policy if exists "fan_rooms_read_all" on public.ai_fan_rooms;
create policy "fan_rooms_read_all"
  on public.ai_fan_rooms
  for select
  using (true);

drop policy if exists "fan_messages_read_all" on public.ai_fan_messages;
create policy "fan_messages_read_all"
  on public.ai_fan_messages
  for select
  using (true);

drop policy if exists "fan_messages_insert_auth" on public.ai_fan_messages;
create policy "fan_messages_insert_auth"
  on public.ai_fan_messages
  for insert
  with check (auth.role() = 'authenticated' or auth.role() = 'service_role');