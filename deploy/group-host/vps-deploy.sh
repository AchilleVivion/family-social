#!/bin/sh
# Replace the running group-host on the IONOS VPS.
# Keeps /opt/group-host/.env and /var/lib/group-host. Does not print .env.
set -eu

COMPOSE_DIR=/opt/group-host
DATA_DIR=/var/lib/group-host
IMAGE_TAG=group-host:current
UPSTREAM_IMAGE="${1:?usage: vps-deploy.sh ghcr.io/bluesky-social/group-host:<version>}"
# Drop CR/LF so docker pull gets a single reference. A CRLF Dockerfile pin
# otherwise leaves a trailing carriage return on the image name.
UPSTREAM_IMAGE=$(printf '%s' "$UPSTREAM_IMAGE" | tr -d '\r\n')

case "$UPSTREAM_IMAGE" in
  ghcr.io/bluesky-social/group-host:[A-Za-z0-9._-]*) ;;
  *)
    echo "unexpected image: ${UPSTREAM_IMAGE}" >&2
    exit 1
    ;;
esac
# Reject leftover whitespace or other characters docker would refuse.
if ! printf '%s\n' "$UPSTREAM_IMAGE" | grep -Eq '^ghcr\.io/bluesky-social/group-host:[A-Za-z0-9._-]+$'; then
  echo "unexpected image: ${UPSTREAM_IMAGE}" >&2
  exit 1
fi

if [ ! -f "$COMPOSE_DIR/.env" ]; then
  echo "missing ${COMPOSE_DIR}/.env" >&2
  exit 1
fi
if [ ! -d "$DATA_DIR" ]; then
  echo "missing ${DATA_DIR}" >&2
  exit 1
fi
if [ ! -f "$COMPOSE_DIR/docker-compose.yml" ] && [ ! -f "$COMPOSE_DIR/compose.yml" ]; then
  echo "missing Compose file in ${COMPOSE_DIR}" >&2
  exit 1
fi

cd "$COMPOSE_DIR"

# Keep the live data directory. Read only GROUP_HOST_DATA from .env; never print the file.
DATA_FROM_ENV=$(awk -F= '/^GROUP_HOST_DATA=/{print substr($0, index($0, "=") + 1); exit}' .env | tr -d "\"'")
if [ -n "$DATA_FROM_ENV" ] && [ "$DATA_FROM_ENV" != "$DATA_DIR" ]; then
  echo "GROUP_HOST_DATA must stay ${DATA_DIR}" >&2
  exit 1
fi

echo "Pulling ${UPSTREAM_IMAGE}"
docker pull "$UPSTREAM_IMAGE"

echo "Stopping host before starting the new image"
docker compose stop host

docker tag "$UPSTREAM_IMAGE" "$IMAGE_TAG"

echo "Starting Compose project (console and proxy follow the host)"
docker compose up -d

# Health check uses the public hostname from .env. Other keys stay unread.
DOMAIN=$(awk -F= '/^GROUP_HOST_DOMAIN=/{print substr($0, index($0, "=") + 1); exit}' .env | tr -d "\"'")
if [ -z "$DOMAIN" ]; then
  echo "GROUP_HOST_DOMAIN is missing from ${COMPOSE_DIR}/.env" >&2
  exit 1
fi

n=0
while [ "$n" -lt 90 ]; do
  if curl -fsS "https://${DOMAIN}/xrpc/_health" >/tmp/group-host-health.json 2>/dev/null; then
    echo "group-host is healthy at https://${DOMAIN}"
    cat /tmp/group-host-health.json
    echo
    rm -f /tmp/group-host-health.json
    docker compose ps
    exit 0
  fi
  n=$((n + 1))
  sleep 1
done

echo "timed out waiting for https://${DOMAIN}/xrpc/_health" >&2
docker compose ps || true
rm -f /tmp/group-host-health.json
exit 1
