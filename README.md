# Everything for Free

Persian (RTL) community list of free services and tools, live at
https://everything4free.dpdns.org

- `index.html` — landing page (built from `src/landing-template.html`)
- `everything-for-free.html` — the feed app (built from `src/feed-template.html`,
  `src/feed-app.js` and `data/free-providers-raw.md`)
- `rules.html` — posting rules and privacy (static)
- `server/` — small auth API (accounts only); see `server/README.md`

Build and check (Python 3 only):

```bash
python3 build.py
python3 tests/check.py   # rebuilds first, then runs all checks
```

Pushing to `main` deploys to the live site within about 5 minutes.
Full docs in Persian: `README.fa.md` and `CONTRIBUTING.fa.md`.
