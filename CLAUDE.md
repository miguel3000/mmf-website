# michielmaessen.com

Next.js 15 photography site for Michiel Maessen Fotografie. GitHub repo `miguel3000/mmf-website`.

## Hosting and deploys (since 2026-11-04)

Production runs on the owner's own server, **not on Vercel**.

- **Server:** Contabo VPS `13.140.212.122` (SSH alias `hosting`), managed with Coolify at https://coolify.miguelm.nl.
- **Coolify app:** project `michielmaessen`, environment `production`, app `michielmaessen`. Builds from the repo's `Dockerfile` (Next.js `output: "standalone"`), port 3000.
- **Deploy:** commit and push to `main` (GitHub Desktop is fine). Coolify builds and deploys automatically in about 7 to 8 minutes. Deploy logs are in Coolify, under the app's Deployments tab. Never deploy production with `vercel --prod`.
- **Why it isn't faster:** Coolify passes an `--add-host` for every container on its network to `docker build`. Those names include deploy timestamps, and BuildKit counts host names in the cache key, so every `RUN` step (`npm ci`, `next build`) reruns on each deploy. The cache mounts (npm cache, `.next/cache`) still help. The server disk is slow for small synced writes (about 110 per second), which mostly hurts unpacking and "Collecting build traces".
- In Coolify, "Inject build args to Dockerfile" is off for this app, so Coolify doesn't edit the `Dockerfile`. Forced nightly Docker cleanup is off on the server, so the build cache is only pruned once the disk is 80% full.
- **Rollback:** in Coolify, open the app's Rollback section and pick an earlier image. Or revert the commit and push.

## Environment variables

These live in Coolify, under the app's Environment Variables.

| Variable | Where it's available |
|---|---|
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | build time and runtime (baked into the client JS) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_TO`, `TURNSTILE_SECRET` | runtime only, "literal" (no `$` interpolation) |

- After changing a variable, click **Redeploy** in Coolify. A saved variable alone does nothing.
- A new `NEXT_PUBLIC_*` variable must have "Buildtime" switched on, or it ends up empty in the browser.
- The contact form and recipe upload send mail through Antagonist SMTP as `webform@michielmaessen.com`. The server connects over IPv6.

## Domains and DNS

The DNS zone is managed by the owner at one.com (nameservers `webhostingserver.g1-dns.com` and `.one`).

| Host | Record | Served by |
|---|---|---|
| `www.michielmaessen.com` | A `13.140.212.122` | Coolify, primary domain |
| `michielmaessen.com` | A `13.140.212.122` | Coolify, 301 redirect to www |
| `recepten.michielmaessen.com` | A `13.140.212.122` | Traefik file route, see below |
| `japan.michielmaessen.com` | CNAME to Vercel | Japan Flights, a separate project that moves later |

`recepten` is not one of the app's Coolify domains. The app's "redirect to www" would send it to `www.recepten...`. Instead, a Traefik route serves the whole site there, the same as Vercel did. The route lives in `/data/coolify/proxy/dynamic/recepten-michielmaessen.yaml` on the server, with its source in `~/Claude/hosting-server/coolify/proxy/`. It points at the app's docker service `https-1-jee6gubktnw7cbjtj03bftjf`. If the domains are reordered in Coolify, that name changes.

Mail records (MX, `mail`, DKIM, SPF, DMARC, autoconfig) belong to Antagonist. Leave them alone.

## Vercel (fallback only)

The Vercel project `mmf-website` stays as a fallback until about **2026-11-18**. After that, its domains are removed and the project is deleted. Until then, every push also builds on Vercel, which is harmless.

Emergency rollback to Vercel: at one.com, set the apex A record to `76.76.21.21` and `www` to CNAME `bcc6f7dd2b2aa493.vercel-dns-017.com`.

## Notes

- Right after a deploy, the logs may show `Failed to find Server Action`. These come from visitors with a page still open from the old build. They are harmless.
- `.env.local` for local dev used to come from `vercel env pull`. Once Vercel is gone, copy the values from Coolify by hand.
