# Thin wrapper around the published group-host image.
# Prefer fly.toml `[build].image` so Fly pulls the registry directly.
# Build locally only if you need a private mirror or extra layers:
#
#   docker build -t family-social-group-host:0.10.0 .
#
# Upstream: https://github.com/bluesky-social/group-host
# Registries: ghcr.io/bluesky-social/group-host , knotless.dev/chadtmiller.com/group-host

ARG GROUP_HOST_VERSION=0.10.0
FROM ghcr.io/bluesky-social/group-host:${GROUP_HOST_VERSION}

# Image defaults: DATA_DIR=/data, PORT=2600, CMD=["group-host"], user node (uid 1000).
# Override command for the console process: node /app/build
