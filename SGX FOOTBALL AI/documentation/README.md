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
- AI Chat can run without the FastAPI host through the `supabase/functions/sgx-chat` Edge Function. It uses OpenAI web search for current match information, includes the user's local date/time for date questions, and displays source links when search citations are returned. Answers are synthesized in clear, concise language rather than copied from search results. Deploy it to the same Supabase project configured by the main site and add `OPENAI_API_KEY` as a Supabase Edge Function secret. The function validates the caller's Supabase access token and requires a verified email; deploy with `--no-verify-jwt` because this validation is performed inside the function. Live-match synchronization and other FastAPI routes still require a separately hosted backend.
- Club Fan Rooms use the `supabase/functions/sgx-fan-rooms` Edge Function, so they do not require `SGX_BACKEND_URL` on GitHub Pages. Apply `supabase/migrations/014_fan_rooms.sql` and `supabase/migrations/015_fan_room_service_role_grants.sql`, then deploy with `supabase functions deploy sgx-fan-rooms --no-verify-jwt`. The function uses Supabase's service-role environment key for database writes and independently verifies the user's confirmed email before creating a favorite-team room or posting. The room picker reads saved teams from the main site's `gfp_favorite_teams` browser storage.
- When `SGX_BACKEND_URL` is unset on a deployment, the sidebar checks the Supabase AI Chat function instead of attempting to contact a visitor's localhost backend.