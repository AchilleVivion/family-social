# group-host on Fly.io

Deploy skeleton for [bluesky-social/group-host](https://github.com/bluesky-social/group-host). We **do not vendor** upstream source; we run the published container image and document Fly-specific setup.

Upstream is beta. Pin a version on purpose (see [CHANGELOG](https://github.com/bluesky-social/group-host/blob/main/CHANGELOG.md)).

## What runs

One image (`ghcr.io/bluesky-social/group-host` or `knotless.dev/chadtmiller.com/group-host`) contains:

- **`group-host`** — Rust PDS-for-groups over SQLite (default port **2600**)
- **console** — SvelteKit UI (`node /app/build`, port **2601**)
- **`atgrp`** — CLI / MCP tools

A reverse proxy must split paths: `/xrpc/*`, `/oauth/*`, `/.well-known/*`, `/img/*` → host; everything else → console. Wildcard DNS for group handles is required. Full detail: [upstream Deploying](https://github.com/bluesky-social/group-host/blob/main/docs/deploying.md).

## Files here

| File | Purpose |
| --- | --- |
| [`fly.toml`](fly.toml) | Fly app skeleton (image pin, volume, HTTP service) |
| [`Dockerfile`](Dockerfile) | Thin wrapper `FROM` the published image (optional build path) |
| [`.env.example`](.env.example) | Env vars mapped from upstream compose |

## Prerequisites (Achille)

1. [Fly.io](https://fly.io) account + `flyctl` authenticated.
2. A domain for the host (e.g. `groups.example.com`) and a **wildcard** for handles (e.g. `*.groups.example.com`).
3. Plan TLS + path routing (Fly HTTP service / proxy). Upstream’s reference layout uses Caddy; on Fly you may use a single machine with both processes plus a small proxy, or two Fly apps — start simple, match [upstream routing](https://github.com/bluesky-social/group-host/blob/main/docs/deploying.md#routing-through-the-proxy).

## Suggested first deploy (outline — not executed in this repo yet)

```sh
# From this directory
fly apps create family-social-group-host   # pick a free name
fly volumes create group_host_data --size 3 --region <region>

# Set secrets / env (see .env.example). PUBLIC_URL and HANDLE_DOMAIN are required.
fly secrets set \
  PUBLIC_URL=https://groups.example.com \
  HANDLE_DOMAIN=.groups.example.com \
  PDS_CRAWLERS=https://bsky.network

# Pin image version in fly.toml, then:
fly deploy
```

Alternatively pull/tag locally per upstream:

```sh
docker pull ghcr.io/bluesky-social/group-host:0.10.0
```

Create the data volume **before** first start; the process runs as uid 1000 and expects writable `/data`.

### After it is up

- Health: `GET https://<domain>/xrpc/_health`
- Start “The Family” group via console or `atgrp` (operators in `HOST_ADMINS` can always found groups).
- Invite test accounts; verify group OAuth + roles.
- Back up `/data/host.sqlite` (SQLite snapshot, not a live file copy) and keep **`host-secrets.json`** separately and securely — losing rotation keys can strand group DIDs.

### Upgrades

Never run two hosts against the same data directory. Stop → replace image tag → start (see upstream [Upgrading](https://github.com/bluesky-social/group-host/blob/main/docs/deploying.md#upgrading)).

## Local compose (optional)

For Docker Compose on a VPS instead of Fly, use upstream’s [`deploy/docker-compose.yml`](https://github.com/bluesky-social/group-host/blob/main/deploy/docker-compose.yml) — not duplicated here.

## Next (product)

Wire `NEXT_PUBLIC_GROUP_HOST_URL` in `apps/web` once the host has a public URL. Do not deploy from this skeleton until domains and backups are ready.
