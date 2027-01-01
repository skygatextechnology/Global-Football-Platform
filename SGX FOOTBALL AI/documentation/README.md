# SGX FOOTBALL AI

OpenAI-powered football intelligence module for the **Global Football Platform** (Sky GateX Technology).

## Key Capabilities
- Multi-language football assistant: English (`en`), Arabic (`ar` with RTL layout), French (`fr`), German (`de`).
- Connects to the existing Supabase project using the main website's public config; the same-origin client can share its saved sign-in session.
- FastAPI backend using the OpenAI Responses API and a Poisson statistical prediction engine.
- Centralized 20-second live match synchronization worker (`backend/app/tasks/live_sync.py`) with one OpenAI briefing per refresh while live fixtures are available.
- Historical football coverage target: 1960–2027.

## Main website integration
- Open the AI module from the Global Football Platform navigation; use its sidebar link to return to the dashboard.
- The module imports the main website's public Supabase URL and publishable key, so authentication can be shared on the same origin.
- For local development, start the FastAPI backend at `http://localhost:8000`. For deployment, define `window.SGX_BACKEND_URL` before `assets/js/config.js` loads, using the backend API base URL (for example, `https://api.example.com/api`); the backend must allow the website origin through `ALLOWED_ORIGINS`.
- The module displays backend connectivity at startup. A deployed site without `SGX_BACKEND_URL` will report that the backend URL is not configured instead of sending API requests to each visitor's localhost.