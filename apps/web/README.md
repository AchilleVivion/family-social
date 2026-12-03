# FamilySocial web (`apps/web`)

Next.js App Router (TypeScript) placeholder for the family moments + messenger UI.

## Run locally

From repo root:

```sh
npm install
npm run dev
```

Or:

```sh
cd apps/web
npm install
npm run dev
```

Copy `.env.example` to `.env.local` and fill values when ready.

## Vercel

- Import the **family-social** monorepo.
- Set **Root Directory** to `apps/web`.
- Attach the app domain (Achille).
- Do not deploy until ATProto OAuth redirect URIs match the production URL.

## Auth status

ATProto OAuth is **stubbed** (`lib/atproto/oauth.ts`, `/api/auth/*`). Wire personal OAuth, then group OAuth against `NEXT_PUBLIC_GROUP_HOST_URL`.
