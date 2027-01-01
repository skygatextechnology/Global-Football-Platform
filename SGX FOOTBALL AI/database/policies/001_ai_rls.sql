-- Row Level Security policies for SGX FOOTBALL AI tables
-- Backend service role bypasses RLS; authenticated users only see their own conversations.

alter table public.ai_conversations enable row level security;
alter table public.ai_messages enable row level security;
alter table public.ai_analysis_reports enable row level security;
alter table public.ai_predictions enable row level security;
alter table public.ai_knowledge_documents enable row level security;
alter table public.ai_sync_logs enable row level security;
alter table public.ai_feedback enable row level security;

drop policy if exists "ai_conv_owner_all" on public.ai_conversations;
create policy "ai_conv_owner_all"
  on public.ai_conversations
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "ai_msg_owner_all" on public.ai_messages;
create policy "ai_msg_owner_all"
  on public.ai_messages
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "ai_feedback_owner_all" on public.ai_feedback;
create policy "ai_feedback_owner_all"
  on public.ai_feedback
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "ai_predictions_read_auth" on public.ai_predictions;
create policy "ai_predictions_read_auth"
  on public.ai_predictions
  for select
  using (auth.role() = 'authenticated');

drop policy if exists "ai_reports_read_owner" on public.ai_analysis_reports;
create policy "ai_reports_read_owner"
  on public.ai_analysis_reports
  for select
  using (auth.uid() = user_id);