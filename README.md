# Global Football Platform

Worldwide football live scores, daily fixtures, standings, and historical archive (1960–present) built with HTML5, CSS3, Vanilla ES6+ JavaScript, Supabase PostgreSQL, and Cloudflare Pages.

## Quick Commands (Windows 11 PowerShell)
- `npm install`
- `npm run dev`
- `npm test`
- `npm run sitemap`
- `npm run import:history -- --start-year 1960 --end-year 1969 --phase A`
- `npm run import:international-history`

The archive includes recorded FIFA World Cup and UEFA European Championship results from 1960–1999, imported from the [OpenFootball World Cup](https://github.com/openfootball/worldcup) and [OpenFootball Euro](https://github.com/openfootball/euro) datasets (CC0-1.0). Coverage depends on the match dates/results present in those source files; it is not a complete record of every league or international match.

The History page combines the 1960–1999 World Cup and Euro archive with the CC0 OpenFootball global datasets for 2000 onward, plus API-Football results. The global import covers the available regional and league files in OpenFootball's `world`, `south-america`, `england`, and `football.json` repositories; coverage is broad but not every match or league worldwide. Refresh the checked-in year files with `npm run import:global-history`.

A Supabase scheduled job also discovers leagues for API-Football seasons 2022–2024 (the seasons reported available by the configured API plan) and imports completed fixtures, capped at 24 provider requests per UTC day. The collector stores its API key server-side, keeps its queue and request counter private, and exposes only finished match results for public reading. Coverage is limited to the leagues and seasons available on the API-Football plan.

For a specific API-Football lookup, enter a year and competition on the History page, and provide a country when needed to distinguish leagues with the same name. The request uses the `football-feed` Supabase Edge Function so the API key remains server-side.
