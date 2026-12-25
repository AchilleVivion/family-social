# FamilySocial web (`apps/web`)

Next.js App Router (TypeScript) front model for the family moments + messenger UI.

The home page is a responsive placeholder: left menu and Famileo groups, center moments feed, right messenger. Feed group selection and messenger chat selection are independent. The messenger lists matching Famileo group chats, messenger-only groups, and contacts. Wide layouts show three panels; phones use bottom tabs. Content is local sample data — no live OAuth, group-host, or messenger backend.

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
