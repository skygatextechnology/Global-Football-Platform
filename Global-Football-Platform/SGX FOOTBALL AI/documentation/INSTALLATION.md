# Standalone Installation (Windows 11)

1. Run the Phase 1 PowerShell folder setup script.
2. Apply `database/migrations/001_ai_tables.sql` and `database/policies/001_ai_rls.sql` in the existing Supabase SQL Editor.
3. Configure the backend:
   ```powershell
   cd "SGX FOOTBALL AI\backend"
   python -m venv .venv
   .\.venv\Scripts\Activate.ps1
   pip install -r requirements.txt
   copy .env.example .env