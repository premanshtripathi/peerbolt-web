# PeerBolt Website (`peerbolt.premansh.in`)

Static Astro 7 + Tailwind CSS v4 website and Cloudflare Workers + D1 edge API (`POST /api/v1/stats`, `GET /api/v1/health`) for [PeerBolt](https://github.com/premanshtripathi/peerbolt).

## Architecture & Edge Bindings

- **Static Site (SSG):** 18 pre-rendered routes, strict zero-inline CSP (`public/_headers`), self-hosted `Inter` + `JetBrains Mono` variable fonts, WCAG 2.1 AA light/dark themes, `sitemap-index.xml`, `robots.txt`, and machine-readable `/llms.txt` + `/llms-full.txt`.
- **Authoritative Docs Sync:** `scripts/sync-docs.mjs` mirrors 9 authoritative docs and `LICENSE` from `../peerbolt` into `src/docs-synced/`, `public/docs/`, and `public/llms-full.txt`.
- **Cloudflare Worker (`worker/`):**
  - `env.STATS_DB` (`peerbolt-stats`, Cloudflare D1): Stores 7-field zero-PII daily rollups (`daily_stats_v1`) with scheduled 365-day pruning and zero IP/`User-Agent` logging.
  - `env.STATS_RATE_LIMITER` (`120 requests / 60 s`): Coarse edge rate limiter protecting `POST /api/v1/stats`.

## Local Development & Verification

```bash
npm install
npm run sync:docs                  # Pull authoritative docs from ../peerbolt & regenerate llms.txt / llms-full.txt
node scripts/sync-docs.mjs --check # Verify synced docs are up to date (CI gate)
npm run check                      # Astro check + strict browser & Worker TypeScript checks
npm run test:worker                # 16 zero-PII validator, security header, D1 & rate-limiter tests
npm run build                      # Static build + CSP, internal links, docs structure & WCAG AA contrast audits
npm run wrangler:dry-run           # Validate Worker bundle & Cloudflare bindings without deploying
npm run d1:migrate:local           # Initialize local Cloudflare D1 schema
npm run wrangler:dev               # Preview full static + Worker stack locally
```

## Production Deployment (Cloudflare Workers + D1)

1. `npx wrangler login`
2. `npx wrangler d1 create peerbolt-stats` and place the returned `database_id` into `wrangler.jsonc`.
3. `npm run d1:migrate:remote`
4. Sign `public/updates.json` offline with `peerbolt manifest sign` and verify with `peerbolt manifest verify`.
5. `npm run wrangler:deploy`
6. Attach custom domain `peerbolt.premansh.in` in Cloudflare Workers and verify `GET /api/v1/health` and `GET /updates.json`.
