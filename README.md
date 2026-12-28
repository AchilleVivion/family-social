# FamilySocial

Private family **moments feed + messages** on [Atmosphere Groups](https://www.atmospheregroups.org/) / ATProto Spaces.

This monorepo holds:

| Path | Role | Host |
| --- | --- | --- |
| [`apps/web`](apps/web) | Next.js (App Router) UI — moments + messages | **Vercel** |
| [`deploy/group-host`](deploy/group-host) | Fly.io group-host + console (same origin) | **Fly.io** |

Achille owns DNS and cloud accounts. Staging group-host is live; see [Next steps](#next-steps-achille).

## Architecture (minimal path)

- **Public / hosted PDSes** hold each member’s account, records, and photo blobs (e.g. Bluesky or another Atmosphere host with Spaces).
- **`group-host` on Fly** holds the family group DID, membership/roles, space policy, and group OAuth. It does **not** store member photo binaries.
- **Console sign-in** is served from the same origin as the host: [https://family-social-group-host.fly.dev](https://family-social-group-host.fly.dev). `CONSOLE_URL` must be that origin.
- The separate Fly app `family-social-group-console` is **unused**.
- **Next.js on Vercel** is the product UI; it talks to member PDSes (ATProto OAuth / XRPC) and to the group host.
- **Privacy (MVP):** Spaces **group ACL** only. Custom client-side E2E encryption is optional later and is **not** the default (it would break interoperable Groups-aware clients and complicate keys for ~5–15 relatives).
- **Interoperability:** stay on Atmosphere Groups so other Groups-aware apps can work with the same family.

```
[Family devices]
      |
      v
[Next.js on Vercel] ---- [group-host + console on Fly.io]
      |                         |
      |                         +-- family DID, members/roles, space policy, group OAuth
      |
      +-- reads/writes via each member’s PDS (records + photo blobs)
               |
               v
      [Public PDSes — Bluesky / other Atmosphere hosts]
```

Spaces / Groups are **beta** — expect lexicon/API churn; keep export/migration in mind.

## Package manager

**npm** workspaces (Node ≥ 22). App lives under `apps/web`.

```sh
npm install          # from repo root
npm run dev          # Next.js on http://localhost:3000
npm run build
npm run lint
npm run test:coverage
npm run test:e2e     # builds then Playwright smoke
```

Or work only in the app: `cd apps/web && npm run dev`.

## CI/CD

GitHub Actions (`.github/workflows/ci.yml`) mirrors the portfolio pipeline: unit coverage + Playwright, Semgrep, `npm audit` (high), lint, build, SonarCloud, Vercel staging → security headers + ZAP → Vercel production (main) → Fly `group-host` (main).

Vercel project **Root Directory** is `apps/web`. Git auto-deploy is ignored; Actions deploys with `VERCEL_*` secrets. Fly uses `FLY_API_TOKEN` and `deploy/group-host/fly.toml`, which **builds** [`deploy/group-host/Dockerfile`](deploy/group-host/Dockerfile) (official group-host 0.10.0 + Caddy + console). Pull requests run tests and scans only; they do not deploy.

## Repo layout

```
family-social/
├── apps/web/                 # Next.js App Router (TypeScript) — Vercel
├── deploy/group-host/        # Fly: Dockerfile, start.sh, Caddyfile, fly.toml
├── .github/workflows/ci.yml  # Portfolio-style CI/CD
├── sonar-project.properties
├── package.json              # npm workspaces root
├── .env.example
└── README.md
```

## Next steps (Achille)

1. **Domains** — pick hostnames (e.g. app → Vercel, groups → Fly) and point DNS when ready. Until then, group-host and console sign-in are `https://family-social-group-host.fly.dev`.
2. **Fly: group-host** — follow [`deploy/group-host/README.md`](deploy/group-host/README.md). Console sign-in is `https://family-social-group-host.fly.dev`; set `CONSOLE_URL` to that same origin. Do not use the unused `family-social-group-console` app. Create “The Family” group; invite 2–3 test accounts.
3. **Vercel: Next.js** — import this repo, set **Root Directory** to `apps/web`, attach the app domain, set env from `.env.example` / `apps/web/.env.example`.
4. **Wire ATProto OAuth** — personal login is in `apps/web`. Set `AUTH_SECRET` on Vercel, keep the public callback at `/api/auth/callback`, and allow Bluesky to fetch `/oauth-client-metadata.json`. Signed-in members load groups from the group host with PDS service auth.
5. **Moments Space** — Moments groups use `social.grain.group.pool` / `self`. Members write photos and posts to their PDS; the feed reads them through the host index.
6. **Messages Space** — each group gets `social.kinspaces.community` / `chat` for group messages. Messages-only groups skip the moments Space. Contact chats are one-to-one `social.familysocial.contact.chat` Spaces owned by the person who sent the request, with a private `com.atproto.memberspace.policy` that admits only the other contact. They create no group and no handle. Messages are Space records, not Bluesky DMs, and this server does not store them.
7. **Founder invite** — group-host 0.10.0 starts groups only for founders. Redeem an invite code, or add the test accounts as founders, before creating groups from the app. Invite test accounts into The Family and create the moments and messenger Spaces as a group admin if they are not already there.

Do **not** treat early beta data as permanent; schedule backups of the Fly volume (`host.sqlite`, especially `host-secrets.json`).

## References

- [group-host](https://github.com/bluesky-social/group-host) · [Deploying](https://github.com/bluesky-social/group-host/blob/main/docs/deploying.md)
- [Atmosphere Groups build guide](https://www.atmospheregroups.org/build/)
- [ATProto Spaces beta](https://atproto.com/blog/the-spaces-public-beta-is-now-live)

Licensed under the PolyForm Noncommercial License 1.0.0. See [LICENSE](LICENSE).
