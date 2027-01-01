# SGX FOOTBALL AI

OpenAI-powered football intelligence module for the **Global Football Platform** (Sky GateX Technology).

## Key Capabilities
- Multi-language football assistant: English (`en`), Arabic (`ar` with RTL layout), French (`fr`), German (`de`).
- Reuses the existing Supabase project and client (`window.supabaseClient` or parent frame) without duplicating credentials.
- FastAPI backend using the OpenAI Responses API and a Poisson statistical prediction engine.
- Centralized 20-second live match synchronization worker (`backend/app/tasks/live_sync.py`).
- Historical football coverage target: 1960–2027.