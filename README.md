# FamilySocial

Private family **moments feed + messages** on [Atmosphere Groups](https://www.atmospheregroups.org/) / ATProto Spaces.

This monorepo holds:

| Path | Role | Host |
| --- | --- | --- |
| [`apps/web`](apps/web) | Next.js (App Router) UI — moments + messages | **Vercel** |
| [`deploy/group-host`](deploy/group-host) | group-host + console (same origin) | **IONOS VPS** |

Achille owns DNS and cloud accounts. The group-host is live at [https://vps-chichou.fr](https://vps-chichou.fr); see [Next steps](#next-steps-achille).

## Architecture (minimal path)

- **Public / hosted PDSes** hold each member’s account, records, and photo blobs (e.g. Bluesky or another Atmosphere host with Spaces).
- **`group-host` on the IONOS VPS** holds the family group DID, membership/roles, space policy, and group OAuth. It does **not** store member photo binaries.
- **Console sign-in** is served from the same origin as the host: [https://vps-chichou.fr](https://vps-chichou.fr). The console origin must be that host.
- **Next.js on Vercel** is the product UI; it talks to member PDSes (ATProto OAuth / XRPC) and to the group host.
- **Privacy (MVP):** Spaces **group ACL** only. Custom client-side E2E encryption is optional later and is **not** the default (it would break interoperable Groups-aware clients and complicate keys for ~5–15 relatives).
- **Interoperability:** stay on Atmosphere Groups so other Groups-aware apps can work with the same family.

```
[Family devices]
      |
      v
[Next.js on Vercel] ---- [group-host + console on the IONOS VPS]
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

GitHub Actions (`.github/workflows/ci.yml`) mirrors the portfolio pipeline: unit coverage + Playwright, Semgrep, `npm audit` (high), lint, build, SonarCloud, Vercel staging → security headers + ZAP → Vercel production (main) → VPS `group-host` (main).

Vercel project **Root Directory** is `apps/web`. Git auto-deploy is ignored; Actions deploys with `VERCEL_*` secrets. The group-host job SSHs to the VPS with `VPS_HOST`, `VPS_USER`, and `VPS_SSH_KEY`, stops the Compose `host` service in `/opt/group-host`, retags `group-host:current` from the pin in [`deploy/group-host/Dockerfile`](deploy/group-host/Dockerfile), and starts the project again. It keeps `/opt/group-host/.env` and `/var/lib/group-host`. Pull requests run tests and scans only; they do not deploy. Setup for the three secrets is in [`deploy/group-host/README.md`](deploy/group-host/README.md).

## Repo layout

```
family-social/
├── apps/web/                 # Next.js App Router (TypeScript) — Vercel
├── deploy/group-host/        # VPS deploy script, version pin, leftover image files
├── .github/workflows/ci.yml  # Portfolio-style CI/CD
├── sonar-project.properties
├── package.json              # npm workspaces root
├── .env.example
└── README.md
```

## Next steps (Achille)

1. **Domains** — the app stays on Vercel. Group-host and console sign-in are `https://vps-chichou.fr`.
2. **VPS: group-host** — follow [`deploy/group-host/README.md`](deploy/group-host/README.md). Add GitHub secrets `VPS_HOST`, `VPS_USER`, and `VPS_SSH_KEY` before the `main` deploy job can succeed. Console sign-in is `https://vps-chichou.fr`.
3. **Vercel: Next.js** — import this repo, set **Root Directory** to `apps/web`, attach the app domain, set env from `.env.example` / `apps/web/.env.example`. For phone notifications, generate VAPID keys with `npx web-push generate-vapid-keys` and set `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `VAPID_SUBJECT` on Vercel. Do not commit the private key. The rest of the app works before those keys exist.
4. **Wire ATProto OAuth** — personal login is in `apps/web`. Set `AUTH_SECRET` on Vercel, keep the public callback at `/api/auth/callback`, and allow Bluesky to fetch `/oauth-client-metadata.json`. Signed-in members load groups from the group host with PDS service auth.
5. **Moments Space** — Moments groups use `social.grain.group.pool` / `self`. Members write photos and posts to their PDS; the feed reads them through the host index.
6. **Messages Space** — each group gets `social.kinspaces.community` / `chat` for group messages. Messages-only groups skip the moments Space. Contact chats are one-to-one `social.familysocial.contact.chat` Spaces owned by the person who sent the request, with a private `com.atproto.memberspace.policy` that admits only the other contact. They create no group and no handle. Messages are Space records, not Bluesky DMs, and this server does not store them.
7. **Founder invite** — group-host 0.10.0 starts groups only for founders. Redeem an invite code, or add the test accounts as founders, before creating groups from the app. Invite test accounts into The Family and create the moments and messenger Spaces as a group admin if they are not already there.

Do **not** treat early beta data as permanent; schedule backups of `/var/lib/group-host` (`host.sqlite`, especially `host-secrets.json`).

## References

- [group-host](https://github.com/bluesky-social/group-host) · [Deploying](https://github.com/bluesky-social/group-host/blob/main/docs/deploying.md)
- [Atmosphere Groups build guide](https://www.atmospheregroups.org/build/)
- [ATProto Spaces beta](https://atproto.com/blog/the-spaces-public-beta-is-now-live)

Licensed under the PolyForm Noncommercial License 1.0.0. See [LICENSE](LICENSE).
