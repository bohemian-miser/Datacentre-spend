# Data centre spend vs humanity's mega projects

A one-page site, hosted on GitHub Pages, that compares AI data centre spending with the largest projects in human history (Apollo, the Manhattan Project, the Interstate Highway System, the Marshall Plan and others). Every figure is inflation-adjusted to current US dollars and every number links to its source.

**Live site:** https://bohemian-miser.github.io/Datacentre-spend/ (once Pages is enabled; see below)

## How it works

- `index.html`, `style.css` and `app.js` make up a static page with no build step and no dependencies. The charts are hand-rolled SVG.
- `data/` holds all the content:
  - `datacentres.json`: Big Tech capex by year and company, other builders (Oracle) and pledged projects (Stargate).
  - `megaprojects.json`: comparison projects, each with its cost, the dollar year that cost is in, and sources.
  - `news.json`: recent data centre investment news, newest first.
  - `cpi.json`: the US CPI-U table used for inflation adjustment. `base_year` sets which year's dollars the site displays.
- `scripts/validate.mjs` sanity-checks the data. CI runs it on every PR and push.
- `.github/workflows/pages.yml` validates and then deploys `main` to GitHub Pages.

## Enabling GitHub Pages (one-time)

Go to repo **Settings → Pages → Build and deployment → Source** and choose **GitHub Actions**. The next push to `main` deploys the site.

## Running locally

```sh
python3 -m http.server 8000   # then open http://localhost:8000
node scripts/validate.mjs
```

## Monthly updates

A scheduled Claude Code cloud task runs once a month. It follows [UPDATING.md](UPDATING.md): research the latest capex figures and investment news, update `data/`, validate, and open a pull request for human review.

To change a figure by hand, edit the JSON, run `node scripts/validate.mjs`, and open a PR.
