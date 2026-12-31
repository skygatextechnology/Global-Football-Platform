# Global Football Platform

The welcome page is at `index.html`; its **Enter website** button opens the match feed at `matches.html`. Existing home links containing match search or filter parameters continue to open the match feed.
The header's **Home** link returns to the welcome page; **Dashboard** opens the match feed. The dashboard also links to the Live Center.
On phones and tablets, swipe the dashboard's country and confederation filters horizontally to see all regions.
After scrolling more than two screen heights, use the arrow button to return to the top of any page.

Worldwide football live scores, daily fixtures, standings, and historical archive (1960–present) built with HTML5, CSS3, Vanilla ES6+ JavaScript, Supabase PostgreSQL, and Cloudflare Pages.

## Quick Commands (Windows 11 PowerShell)
- `npm install`
- `npm run dev`
- `npm test`
- `npm run sitemap`
- `npm run import:history -- --start-year 1960 --end-year 1969 --phase A`
- `npm run import:international-history`

The archive includes recorded FIFA World Cup and UEFA European Championship results from 1960–1999, imported from the [OpenFootball World Cup](https://github.com/openfootball/worldcup) and [OpenFootball Euro](https://github.com/openfootball/euro) datasets (CC0-1.0). Coverage depends on the match dates/results present in those source files; it is not a complete record of every league or international match.

The History page combines the 1960–1999 World Cup and Euro archive with the CC0 OpenFootball global datasets for 2000 onward, plus API-Football results. The global import covers the available regional and league files in OpenFootball's `world`, `south-america`, `england`, and `football.json` repositories; coverage is broad but not every match or league worldwide. The `Update OpenFootball history` GitHub Actions workflow refreshes and publishes the checked-in year files daily; run `npm run import:global-history` to refresh them manually.

Choose a decade on the History page, then search by year, country, competition, or team individually or in combination. A year must be within the selected decade; changing decades clears the year and retains the other filters. Coverage notices identify source errors and result limits.

History displays current club badges from ESPN for unambiguous matches in selected leagues, and current national flags from FlagCDN for identifiable national teams. Images are not available for every team and may differ from historical emblems. The OpenFootball history workflow also refreshes the badge directory; run `npm run import:team-badges` to update it manually. The directory stores image links, not image files.

The dashboard also shows available provider badges or the same badge directory and national flags; team initials remain visible when images are unavailable. The Premier League standings use the badge directory.

The `Update OpenLigaDB history` workflow separately saves completed Bundesliga results from the current season every day, including those shown on the homepage. It retains earlier saved results and updates corrections. Run `npm run import:openliga-history` to update it manually. Data from [OpenLigaDB](https://www.openligadb.de/), licensed under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/); the separately downloadable database is in `assets/data/openliga-history`. Other homepage sources are not permanently archived without confirmed archival rights.

SportAPI results are cached centrally in Supabase for the homepage and live page and retained for the History page. A daily job refreshes the previous ten days, and today's results refresh on demand at most every ten minutes. The shared budget is capped at 200 requests per UTC day and 6,000 per UTC month, below SportAPI's free-plan limits; other uses of the same key also consume the provider's quota. The `SPORTAPI_API_KEY` must be set as a Supabase Edge Function secret. SportAPI's [terms](https://sportapi.ai/terms) and [FAQ](https://sportapi.ai/faq) allow use and storage but prohibit republishing raw data as a competing feed and do not guarantee third-party rights. The site stores only fields needed to display matches and does not provide a raw-data download.

The leagues directory uses SportAPI's competition list, cached centrally for 24 hours within the same request budget. If SportAPI is unavailable, the page tries API-Football and displays an explicit message if neither source is available.
The countries directory uses API-Football's country list and falls back to countries and areas represented in SportAPI's competition list when necessary. It groups known countries by confederation and lists unknown areas separately; fallback coverage may be incomplete.

A Supabase scheduled job also discovers leagues for API-Football seasons 2022–2024 (the seasons reported available by the configured API plan) and imports completed fixtures, capped at 24 provider requests per UTC day. The collector stores its API key server-side, keeps its queue and request counter private, and exposes only finished match results for public reading. Coverage is limited to the leagues and seasons available on the API-Football plan.

For a specific API-Football lookup, enter a year and competition on the History page, and provide a country when needed to distinguish leagues with the same name. The request uses the `football-feed` Supabase Edge Function so the API key remains server-side.

The homepage combines and deduplicates recent fixtures from API-Football, football-data.org, SportAPI, ESPN's public scoreboard endpoints, OpenFootball, OpenLigaDB, and Supabase. ESPN covers selected Australian, Asian and North American competitions, including finished matches from the previous ten UTC calendar days; today's scoreboard is refreshed every 60 seconds and earlier results are cached for 30 minutes. Coverage depends on the competitions available from each source. The page refreshes every 10 seconds, while provider requests are cached/rate-limited (football-data.org at 10 seconds, OpenLigaDB at 60 seconds, SportAPI today at 10 minutes, and API-Football at 1 hour). football-data.org requires `FOOTBALL_DATA_API_KEY` as a Supabase Edge Function secret. OpenFootball updates the history archive daily. Never put provider keys in frontend code.

The dashboard's Upcoming filter shows scheduled matches with a known kickoff from now until 168 hours later, excluding the end boundary. It adds ESPN schedules for selected competitions and OpenLigaDB fixtures to the other available sources; ESPN monthly schedules are cached for 30 minutes. Coverage is incomplete and source failures are indicated on the page.

The dashboard also displays results, live scores, fixtures, and available team images from [SportScore](https://sportscore.com/), alongside the existing sources. The browser requests the previous ten UTC calendar days and dates covering the next seven days, plus live scores, directly from SportScore; the provider and image host can see the visitor's IP address. Requests are spaced out and cached in the browser for at least 60 seconds (30 minutes for other dates). SportScore's free-tier limit is approximately 10,000 requests per IP per 24 hours, so visitors sharing an IP also share that allowance. Data can be delayed or incomplete, especially because the fixture API returns at most 200 matches per date. The dashboard reports unavailable, stale, invalid, or potentially truncated SportScore data. SportScore matches link to a detail lookup by their provider ID. The free tier requires visible attribution; consult the [SportScore terms](https://sportscore.com/developers/terms/) and verify any third-party logo rights for your use.

Highlightly is another dashboard source for results, fixtures and available team images. The `HIGHLIGHTLY_API_KEY` is a Supabase Edge Function secret and is never sent to the browser. A private shared cache covers the previous ten UTC calendar days and dates in the next seven days. It refreshes today's data at most hourly and other dates daily; future dates become eligible for refresh when their UTC day starts. It fetches at most two 100-match pages per date and has a shared budget of 90 upstream requests per UTC day. External uses of the same key also consume its quota; the integration backs off when the provider reports that the remaining allowance is nearly exhausted. Data may be delayed or incomplete, and failures, plan restrictions and page limits are reported on the dashboard. The feed permits the GitHub Pages origin and local HTTP development; add any custom deployment origin to its allowlist. The Highlightly image host can see the visitor's IP address. Its [terms](https://highlightly.net/terms/) permit display in your own product but restrict data redistribution and place responsibility for commercial logo rights on the user.

When a dashboard filter returns more than 100 matches, use **Show more matches** to load additional results in batches.

The homepage's Premier League table uses OpenLigaDB's current-season standings and refreshes once per minute while the page is open. The displayed retrieval time is not the time of the provider's last update; data may be delayed. Featured competitions are a curated list, not live standings.

Match details use football-data.org metadata and ESPN summaries for supported competitions. Stadium, referee, events, statistics, and lineups are shown when supplied by those providers; availability varies by fixture and competition.
