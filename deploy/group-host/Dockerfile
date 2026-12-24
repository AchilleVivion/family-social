FROM caddy:2.11.9 AS caddy

FROM ghcr.io/bluesky-social/group-host:0.10.0

USER root
COPY --from=caddy /usr/bin/caddy /usr/bin/caddy
COPY start.sh Caddyfile /app/
RUN chmod 755 /usr/bin/caddy /app/start.sh \
    && chown node:node /app/start.sh /app/Caddyfile
USER node
WORKDIR /app

CMD ["/app/start.sh"]
