# FamilySocial web (`apps/web`)

Next.js App Router (TypeScript) UI for the family moments + messenger app.

The signed-out home page is an Atmosphere / Bluesky handle login. After ATProto OAuth, the left panel shows the real signed-in handle. Groups, the moments feed, and messenger stay placeholder sample data.

## Run locally

From repo root:

```sh
npm install
npm run dev
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000). ATProto loopback OAuth requires `127.0.0.1`, not `localhost`.

Copy `.env.example` to `.env.local` and fill values when ready.

## Vercel

- Import the **family-social** monorepo.
- Set **Root Directory** to `apps/web`.
- Set `AUTH_SECRET` (session cookie encryption).
- Optional: `ATPROTO_PRIVATE_KEY` (ES256 private JWK) for a confidential client.
- Attach the app domain (Achille). Bluesky must be able to fetch `/oauth-client-metadata.json` on that public origin.
- Preview deploys use the deployment host as `client_id`. Vercel Deployment Protection can block that fetch until a bypass or public preview is set.

Sessions are encrypted cookies. Family posts are not stored on this server.

## Auth status

Personal ATProto OAuth is wired (`lib/atproto/oauth.ts`, `/api/auth/*`). Sign-in talks to the member PDS / Bluesky, not the group console. Group OAuth against `NEXT_PUBLIC_GROUP_HOST_URL` (or `NEXT_PUBLIC_GROUP_HOST_URL_DEV` until a custom domain) is a later step.
