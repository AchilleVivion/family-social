# group-host on the IONOS VPS

Deploy for [bluesky-social/group-host](https://github.com/bluesky-social/group-host). We **do not vendor** upstream source. The live host runs the published `ghcr.io/bluesky-social/group-host:0.10.0` image, tagged locally as `group-host:current`.

Upstream is beta. Pin a version on purpose (see [CHANGELOG](https://github.com/bluesky-social/group-host/blob/main/CHANGELOG.md)). The pin lives in [`Dockerfile`](Dockerfile) (`FROM ghcr.io/bluesky-social/group-host:0.10.0`). CI reads that pin and pulls the same image onto the VPS.

The live origin is:

```text
https://vps-chichou.fr
```

Console sign-in is the same origin. Group handles use `.vps-chichou.fr`.

## What runs

The VPS Compose project lives in `/opt/group-host`:

- **`host`** — official group-host image, command `group-host`, port **2600**
- **`console`** — same image, command `node /app/build`, port **2601**
- **Caddy** — TLS on 80/443, path split to host and console

Compose reads `/opt/group-host/.env`. Persistent group data is `/var/lib/group-host` (`host.sqlite`, blobs, `host-secrets.json`). Only one host may use that directory at a time.

The files in this folder (`Dockerfile`, `start.sh`, `Caddyfile`, `fly.toml`) are the previous single-machine image layout. CI no longer deploys them, and it does not run `flyctl`.

## GitHub secrets (Achille)

The `deploy-group-host` job needs these **repository Actions secrets**. Do not put the values in the repo.

| Secret | Meaning |
| --- | --- |
| `VPS_HOST` | SSH hostname or address of the IONOS VPS |
| `VPS_USER` | SSH user that can run `docker compose` in `/opt/group-host` |
| `VPS_SSH_KEY` | Private deploy key for that user (full PEM, including `BEGIN` / `END` lines) |

Setup, once:

1. Create a dedicated key (no passphrase):

   ```sh
   ssh-keygen -t ed25519 -f family-social-vps-deploy -C "github-actions-family-social" -N ""
   ```

2. Authorize the **public** key on the VPS for `VPS_USER` (`~/.ssh/authorized_keys`). That user must be able to run Docker without a password prompt.
3. In GitHub: **Settings → Secrets and variables → Actions → New repository secret**. Add `VPS_HOST`, `VPS_USER`, and `VPS_SSH_KEY`. Paste the **private** key into `VPS_SSH_KEY`.

Until those three secrets exist, a push to `main` fails the group-host job on purpose.

## Redeploy from this repo

GitHub Actions on **main**, after the Vercel production deploy, SSHs to the VPS and runs [`vps-deploy.sh`](vps-deploy.sh). That script:

1. Leaves `/opt/group-host/.env` and `/var/lib/group-host` in place
2. Pulls the pinned `ghcr.io/bluesky-social/group-host` image
3. **Stops** the `host` service
4. Tags the image `group-host:current`
5. Starts the Compose project
6. Waits for `https://<GROUP_HOST_DOMAIN>/xrpc/_health`

The job never prints `.env` or the SSH key. Pull requests do not deploy.

Do not copy `.env` into git. Do not run two hosts against `/var/lib/group-host`.

### After it is up

- Health: `GET https://vps-chichou.fr/xrpc/_health`
- Console UI: `GET https://vps-chichou.fr/`
- Sign-in: `https://vps-chichou.fr/console/login`
- Back up `/var/lib/group-host/host.sqlite` (SQLite snapshot, not a live file copy) and keep **`host-secrets.json`** separately and securely — losing rotation keys can strand group DIDs.

### Upgrades

Never run two hosts against the same data directory. Stop the host, replace `group-host:current`, then start (see upstream [Upgrading](https://github.com/bluesky-social/group-host/blob/main/docs/deploying.md#upgrading)). Bump the version pin in [`Dockerfile`](Dockerfile) so the next `main` deploy pulls that tag.

## Local compose (optional)

For Docker Compose on a machine you control, use upstream’s [`deploy/docker-compose.yml`](https://github.com/bluesky-social/group-host/blob/v0.10.0/deploy/docker-compose.yml). The live VPS already has that project in `/opt/group-host`.

## Next (product)

Point `NEXT_PUBLIC_GROUP_HOST_URL` in `apps/web` at `https://vps-chichou.fr`.
