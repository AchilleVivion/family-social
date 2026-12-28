# FamilySocial web (`apps/web`)

Next.js App Router (TypeScript) UI for the family moments + messages app.

The signed-out home page is an Atmosphere / Bluesky handle login, plus Create an account. Account creation starts ATProto OAuth at `https://bsky.social` with no handle. `prompt=create` is sent only when that host's OAuth metadata lists `create`. FamilySocial does not collect a PDS password. A new account is not in the family until an admin invites the handle. After ATProto OAuth, FamilySocial loads the signed-in user's Moments groups from the group host, shows real moments for the selected group, and lists message chats. Home is a combined view of every Moments group the user belongs to. Family posts and messages stay on member PDSes and group Spaces; this server does not store them.

## Run locally

From repo root:

```sh
npm install
npm run dev
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000). ATProto loopback OAuth requires `127.0.0.1`, not `localhost`.

Copy `.env.example` to `.env.local` and fill values when ready.

`NEXT_PUBLIC_GROUP_HOST_URL` is preferred; otherwise `NEXT_PUBLIC_GROUP_HOST_URL_DEV` (Fly default `https://family-social-group-host.fly.dev`).

## Vercel

- Import the **family-social** monorepo.
- Set **Root Directory** to `apps/web`.
- Set `AUTH_SECRET` (session cookie encryption).
- Set `NEXT_PUBLIC_GROUP_HOST_URL` or `NEXT_PUBLIC_GROUP_HOST_URL_DEV`.
- Optional: `ATPROTO_PRIVATE_KEY` (ES256 private JWK) for a confidential client.
- Attach the app domain (Achille). Bluesky must be able to fetch `/oauth-client-metadata.json` on that public origin.
- Preview deploys use the deployment host as `client_id`. Vercel Deployment Protection can block that fetch until a bypass or public preview is set.
- Enable **Web Analytics** in the Vercel project dashboard. The app injects `@vercel/analytics` from the root layout. That script sets no cookies, so the settings-cookie banner is unchanged. Page views are recorded after a Vercel deploy with Analytics enabled.
- Phone install uses `/manifest.webmanifest`, home-screen icons, and a service worker. A normal browser tab and sign-in keep working.
- Phone notifications need Web Push keys on Vercel. Generate a pair with `npx web-push generate-vapid-keys` and set:
  - `VAPID_PUBLIC_KEY`
  - `VAPID_PRIVATE_KEY`
  - `VAPID_SUBJECT` (`mailto:` address or the public `https` app URL)
- Do not commit `VAPID_PRIVATE_KEY`. Until those variables are set, messages, contacts, and comments still work; Settings shows that phone notifications are not set up yet.

Sessions are encrypted cookies. Family posts are not stored on this server.

## Auth and Spaces

Personal ATProto OAuth is wired (`lib/atproto/oauth.ts`, `/api/auth/*`). Sign-in talks to the member PDS / Bluesky, not the group console. Create an account uses the same callback and cookie session after the Bluesky PDS finishes registration.

The app requests `atproto transition:generic` plus Space scopes for moments, messages, the member inbox, and one-to-one contact chats and their request mailbox. Moments writes now include `social.grain.comment` and `social.familysocial.moment.reaction`. Bluesky authorization-server metadata still lists only transitional scopes, but the member PDS rejects Space writes that lack the matching `space:` grant. Group membership and Space reads use PDS service auth to group-host 0.10.0 (`did:web:family-social-group-host.fly.dev#atgrp`). Member writes go to `com.atproto.space.createRecord` on the member PDS. Messages does not use Bluesky chat. Messages are not stored on this server.

Sessions that lack `transition:generic`, those Space scopes, or the comment and reaction collections must sign in again. This includes sessions from before one-to-one contact chats.

Creating a group needs a founder account or a redeemed invite code (`describeServer` currently reports `inviteCodeRequired: true`). Creating modality Spaces needs `space.create` and `org.atgrp.internal.getGroupAuth`. A new group's default `member` role carries no permissions. When an admin session can update that role, FamilySocial adds `space:*?manage=create` so members can create missing Spaces. A member whose roles still lack `space.create` cannot create them.

## Data sources

- Left list: `org.atgrp.internal.getActorGroups` for the signed-in DID, Moments groups only.
- Home feed: moments from every Moments group the user belongs to.
- Group feed: `social.grain.photo` and `app.bsky.feed.post` in `social.grain.group.pool` / `self`. Comments use `social.grain.comment`. Emoji reactions use `social.familysocial.moment.reaction`. Group invites use the existing group-host inbox write of `org.atgrp.invite`, then `org.atgrp.requestJoin`. An administrator removes a member by deleting that person's `org.atgrp.membership` record in the members Space as the group.
- Messages: Moments group chats and messages-only groups (`FamilySocial messenger-only group` in the group description) read and write `social.kinspaces.chat.message` in that group's messages Space. Contacts include every group the user belongs to, every user they share a group with, and contacts added by Bluesky handle after the other person accepts from Notifications. People who share a family group become contacts automatically; no invite is required between them. The new contact appears in Messages without a reload. A handle invite to someone outside the group stays pending: the invitee sees it in Notifications and can accept or decline. The two people outside a shared group become contacts only after accept. The inviter then gets a notice stored on their own PDS in `social.familysocial.contact.state`. A non-admin can leave a Moments or Messages group. Removing a contact ends the chat for both people. The remover writes `removed` on their PDS in `social.familysocial.contact.state`; the other person reads that public record from the remover's PDS and hides the contact even if they still share a group.
- Contact chats are one-to-one Spaces, `at:space/<inviter>/social.familysocial.contact.chat/<invitee>`. The inviter's PDS hosts the Space with a `com.atproto.memberspace.policy` whose only member is the invitee. Each person writes `social.familysocial.contact.message` records (`text`, `recipient`, `createdAt`) to their own PDS inside that Space and reads the other's with a Space credential. Before reading or writing, FamilySocial checks that the policy is private and that only the two contacts are members. Requests go to the invitee's `social.familysocial.contact.inbox` Space, which only the invitee can read. Contact chats create no group and no `dm-` handle.
- Contact chats created earlier as two-person `dm-` groups are not opened. Opening that contact starts a one-to-one request instead of creating a group messenger Space. Messages written in the old group are no longer shown in the contact chat. No new contact groups are created.
- Live message updates use a short Server-Sent Events stream (`/api/family/messages/live`) that re-reads member Spaces. Vercel closes the stream at the function duration limit; the browser reconnects, and `/api/family/messages/inbox` is the fallback poll. Message bodies are not stored on this server.
- After a person turns on phone notifications in Settings, this server stores an encrypted Web Push subscription on that person's PDS in `social.familysocial.push.subscription`. New messages, contact requests, contact acceptances, and comments on moments from someone else can then send a phone notification, including when the app is in the background. A person is not notified of their own activity. iPhone notifications still need Add to Home Screen on iOS 16.4 or later. The message text itself is still not stored on this server.
- Last-opened times for each chat and for the notification list are stored on the signed-in member's PDS in `social.familysocial.read.state`, the same public repo-record pattern as conversation prefs. Unread badges count notifications or messages received after that timestamp. The phone Groups badge counts only unread group notifications, and the Messages badge counts unread messages. The first visit writes the current time so older history does not badge. Opening a chat or the notification list clears the badge immediately, then writes the new timestamp; a failed write restores the previous count. Message and group content stay behind Spaces group access control.
- Opening or leaving a chat clears the visible feed immediately. The next chat shows its cached messages, or a loading animation for that chat only.
- A user who is not in a group cannot load that group's feed, messages, or photo blobs.
