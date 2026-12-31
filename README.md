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

For API-Football historical lookup, enter a specific year and competition on the History page, and provide a country when needed to distinguish leagues with the same name. The request uses the `football-feed` Supabase Edge Function so the API key remains server-side; available seasons depend on API-Football coverage and plan limits.
