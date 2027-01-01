# Standalone Installation (Windows 11)

1. Run the Phase 1 PowerShell folder setup script.
2. Apply `database/migrations/001_ai_tables.sql` and `database/policies/001_ai_rls.sql` in the existing Supabase SQL Editor.
3. Configure and install the backend:
   ```powershell
   cd "SGX FOOTBALL AI\backend"
   python -m venv .venv
   .\.venv\Scripts\Activate.ps1
   pip install -r requirements.txt
   copy .env.example .env
   ```
4. Set `OPENAI_API_KEY`, `FOOTBALL_API_BASE_URL`, and `FOOTBALL_API_KEY` in `.env`. The backend checks live fixtures and requests one OpenAI briefing every `LIVE_SYNC_INTERVAL_SECONDS` (20 seconds by default). Without live fixtures or an OpenAI key, the Live Matches view displays the current status instead.
