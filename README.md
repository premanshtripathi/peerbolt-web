# PeerBolt Website (`peerbolt.premansh.in`)

Static Astro 7 + Tailwind CSS v4 website and Cloudflare Workers + D1 edge API (`POST /api/v1/stats`) for [PeerBolt](https://github.com/premanshtripathi/peerbolt).

## Local Development

```bash
npm install
npm run sync:docs          # Pulls authoritative docs from ../peerbolt
npm run check              # Astro check + strict browser & Worker TypeScript checks
npm run test:worker        # Zero-PII stats validator & Worker security tests
npm run build              # Static build + strict zero-inline CSP audit
npm run d1:migrate:local   # Initialize local Cloudflare D1 table
npm run wrangler:dev       # Preview full static + Worker stack locally
```

## Production Deployment (Cloudflare Workers + D1)

1. `npx wrangler login`
2. `npx wrangler d1 create peerbolt-stats` and put the returned `database_id` into `wrangler.jsonc`.
3. `npm run d1:migrate:remote`
4. `npm run wrangler:deploy`
5. Attach custom domain `peerbolt.premansh.in` in Cloudflare Workers and add a WAF rate-limit rule on `POST /api/v1/stats`.
