# Monthly update procedure

The scheduled monthly Claude run follows this procedure, and a human doing a manual refresh can use it too. The goal is a small, well-sourced pull request. Never push directly to `main`.

## 1. Research (web search)

Look for anything published since `last_updated` in `data/datacentres.json`:

1. **Big Tech capex.** Check the latest quarterly results and full-year guidance for Amazon, Alphabet, Microsoft and Meta, plus Oracle.
   - Prefer primary sources: investor-relations press releases, earnings call transcripts and SEC filings. Use reputable press (Reuters, CNBC, Bloomberg, FT, The Register) when primary pages can't be reached. Use aggregator or tracker sites only as a last resort, and lower the `confidence`/`kind` accordingly.
   - Use calendar years. Microsoft's fiscal year ends in June and Oracle's in May, so note any approximation in `note`.
   - The current year is `kind: "estimate"` and drawn solid: Q1–Q3 reported (recorded in `ytd`) plus Q4 implied by full-year guidance. Once full-year actuals are reported (late Jan to early Feb), replace its values with the reported totals, set `kind` to `actual` and remove `ytd`.
   - The next year is the dashed projection. Use `kind: "forecast"` (analyst consensus) until companies give their own outlook, then switch to `guidance` with company figures. Keep exactly one projected year after the current one.
   - For a guidance range, store the midpoint and state the range in `note`.
2. **Major projects and pledges.** Check Stargate and any new multi-$10bn programmes (sovereign AI, other hyperscalers, xAI, Anthropic, neoclouds). Add a project to `projects` only if it is large enough to matter on the chart (roughly ≥ $50bn), and mark pledges `"status": "planned"`.
3. **News.** Add the most significant 3–10 data centre investment stories of the month to `data/news.json`, newest first. Give each a date, a one-line neutral headline, `amount_bn` (or `null`) and a URL. Trim the list to about the 20 most recent items.
4. **CPI.** If BLS has published a new annual average CPI-U (usually mid-January for the prior year), replace the estimated value in `data/cpi.json` and remove that year from `estimated`. In January, add an estimate for the new year and move `base_year` forward.

5. **Growth chart.** For projects with `trajectory: true`, `start_year`/`end_year` set the spending span and the optional `profile` gives the year-by-year split. If you find a reliable annual breakdown for a project that lacks one, add it as a `profile` and cite it in `profile_note`. A new project also needs a `color` that differs clearly from the others, plus a `source_short`. Don't extend `end_year` for ongoing projects unless `cost_bn` is updated to match.

## 2. Edit the data

- Change only `data/*.json` unless something is actually broken in the page.
- Every figure needs at least one source with a working URL.
- Update `last_updated` in `data/datacentres.json` to today's date.
- Don't silently change a mega-project figure. If you find a better source, change it and say why in the PR.

## 3. Validate

```sh
node scripts/validate.mjs
```

Optionally serve the page (`python3 -m http.server`) and screenshot it with Playwright to check that it renders.

## 4. Open a PR

- Branch name: `data-update-YYYY-MM`.
- Title: `Data update: <Month YYYY>`.
- In the body, list each number changed (old → new, with source), the news items added, and anything you couldn't verify. Flag low-confidence figures clearly so the reviewer can check them.
- If nothing material changed, still update the news and `last_updated`. If there is genuinely nothing new, open no PR and say so.
