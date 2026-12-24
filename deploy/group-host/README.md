# group-host on Fly.io

Deploy for [bluesky-social/group-host](https://github.com/bluesky-social/group-host). We **do not vendor** upstream source. The image is the published `ghcr.io/bluesky-social/group-host:0.10.0` plus Caddy, with host, console, and reverse proxy on one Fly machine.

Upstream is beta. Pin a version on purpose (see [CHANGELOG](https://github.com/bluesky-social/group-host/blob/main/CHANGELOG.md)).

Staging app **`family-social-group-host`** already runs this image. Sign in at:

```text
https://family-social-group-host.fly.dev
```

`CONSOLE_URL` must be that same origin (`https://family-social-group-host.fly.dev`). A split console hostname breaks Bluesky client-metadata fetch.

The separate Fly app **`family-social-group-console` is unused**. Do not sign in there. Stopping it is optional.

## What runs

The official image contains:

- **`group-host`** — Rust PDS-for-groups over SQLite (port **2600**)
- **console** — SvelteKit UI (`node /app/build`, port **2601**)
- **`atgrp`** — CLI / MCP tools

This deploy copies **Caddy** from `caddy:2.11.9` and starts all three from [`start.sh`](start.sh). Caddy listens on **8080** (Fly terminates TLS) and splits paths: `/xrpc/*`, `/oauth/*`, `/.well-known/*`, `/img/*`, `/tls/ask`, `/console/client-metadata.json` → host; everything else → console. Full detail: [upstream Deploying](https://github.com/bluesky-social/group-host/blob/main/docs/deploying.md).

## Files here

| File | Purpose |
| --- | --- |
| [`fly.toml`](fly.toml) | Fly app: Dockerfile build, volume, HTTP on 8080, process `host` |
| [`Dockerfile`](Dockerfile) | Official 0.10.0 image + Caddy + start script |
| [`start.sh`](start.sh) | Host + console + Caddy; waits for health before Caddy |
| [`Caddyfile`](Caddyfile) | Path split on `:8080` |
| [`.dockerignore`](.dockerignore) | Keep `fly.toml` and `.git` out of the image |
| [`.env.example`](.env.example) | Env vars mapped from upstream compose |

## Prerequisites (Achille)

1. [Fly.io](https://fly.io) account + `flyctl` authenticated.
2. Public origin `https://family-social-group-host.fly.dev` (custom domain later). Wildcard DNS for group handles is required for handle hosting.
3. Volume `group_host_data` already attached at `/data`. Keep process group name `host`.

## Redeploy from this repo

GitHub Actions on **main** runs `flyctl deploy --remote-only` from this directory. `fly.toml` `[build].dockerfile` makes Fly **build this Dockerfile**. The old image-only config (`[build].image` + `group-host` only, internal port 2600) would drop the console.

Manual (do not run unless you intend to replace the live machine):

```sh
cd deploy/group-host
fly deploy --remote-only
```

Do **not** set a global `PORT=2600` in `fly.toml` `[env]`: the console would bind the host port.

Secrets (override `[env]`):

```sh
fly secrets set \
  PUBLIC_URL=https://family-social-group-host.fly.dev \
  HANDLE_DOMAIN=.family-social-group-host.fly.dev \
  CONSOLE_URL=https://family-social-group-host.fly.dev \
  PDS_CRAWLERS=https://bsky.network
```

Create the data volume **before** first start; processes run as uid 1000 and expect writable `/data`.

### After it is up

- Health: `GET https://family-social-group-host.fly.dev/xrpc/_health`
- Console UI: `GET https://family-social-group-host.fly.dev/` (SvelteKit)
- Sign-in: `https://family-social-group-host.fly.dev/console/login`
- Start “The Family” group via console or `atgrp` (operators in `HOST_ADMINS` can always found groups).
- Invite test accounts; verify group OAuth + roles.
- Back up `/data/host.sqlite` (SQLite snapshot, not a live file copy) and keep **`host-secrets.json`** separately and securely — losing rotation keys can strand group DIDs.

### Upgrades

Never run two hosts against the same data directory. Stop → replace image → start (see upstream [Upgrading](https://github.com/bluesky-social/group-host/blob/main/docs/deploying.md#upgrading)). Fly health `grace_period` above one minute is lowered to one minute; this config uses `60s`.

## Local compose (optional)

For Docker Compose on a VPS instead of Fly, use upstream’s [`deploy/docker-compose.yml`](https://github.com/bluesky-social/group-host/blob/main/deploy/docker-compose.yml) — not duplicated here.

## Next (product)

Wire `NEXT_PUBLIC_GROUP_HOST_URL` in `apps/web` to `https://family-social-group-host.fly.dev` (or the later custom domain).
