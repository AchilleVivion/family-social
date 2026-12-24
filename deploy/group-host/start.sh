#!/bin/sh
set -eu

if [ -z "${PUBLIC_URL:-}" ]; then
  echo "PUBLIC_URL is required" >&2
  exit 1
fi

DATA_DIR="${DATA_DIR:-/data}"
BODY_SIZE_LIMIT="${BLOB_UPLOAD_LIMIT:-52428800}"

PORT=2600 DATA_DIR="$DATA_DIR" group-host &
HOST_PID=$!

HOST=0.0.0.0 \
PORT=2601 \
GROUP_HOST=http://127.0.0.1:2600 \
ORIGIN="$PUBLIC_URL" \
BODY_SIZE_LIMIT="$BODY_SIZE_LIMIT" \
node /app/build &
CONSOLE_PID=$!

wait_http() {
  url="$1"
  n=0
  while [ "$n" -lt 60 ]; do
    if node -e "fetch(process.argv[1]).then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))" "$url"; then
      return 0
    fi
    n=$((n + 1))
    sleep 1
  done
  echo "timed out waiting for $url" >&2
  return 1
}

wait_http http://127.0.0.1:2600/xrpc/_health
wait_http http://127.0.0.1:2601/_app/version.json

export XDG_CONFIG_HOME=/tmp/caddy-config
export XDG_DATA_HOME=/tmp/caddy-data
caddy run --config /app/Caddyfile --adapter caddyfile &
CADDY_PID=$!

shutdown() {
  kill "$CADDY_PID" "$CONSOLE_PID" "$HOST_PID" 2>/dev/null || true
  wait || true
}
trap shutdown INT TERM

wait
