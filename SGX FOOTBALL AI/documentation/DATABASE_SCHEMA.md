# Additive Database Schema
- `ai_conversations` — Per-user chat threads.
- `ai_messages` — Messages, source citations, and data timestamps.
- `ai_analysis_reports` — Saved analysis summaries and Supabase Storage paths.
- `ai_predictions` — Model probability outputs linked to match IDs.
- `ai_knowledge_documents` — Metadata catalog for documents stored in Supabase Storage.
- `ai_sync_logs` — Audit log of 20-second live match sync runs.
- `ai_feedback` — User thumbs up/down feedback on AI responses.