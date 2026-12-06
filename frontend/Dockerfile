# CP400V Final Project - edge / frontend image
#
# A static Nginx image. There is no application runtime and no package manager
# left in the final image, which gives the smallest practical attack surface
# for the only internet-facing tier.

FROM nginx:1.29-alpine3.22

# Keep base packages current, then discard the index (Phase 4: image updates).
RUN apk upgrade --no-cache

# Replace the stock default site with our own reverse-proxy configuration.
RUN rm /etc/nginx/conf.d/default.conf
COPY nginx.conf        /etc/nginx/conf.d/default.conf
COPY proxy_common.inc  /etc/nginx/conf.d/proxy_common.inc
COPY html/             /usr/share/nginx/html/

# Prepare the image to run as the unprivileged "nginx" user (uid 101) that the
# base image already provides:
#   * drop the "user" directive - a non-root master cannot switch users, and
#     leaving it in only produces a warning on every start
#   * move the pid file off the read-only root filesystem
# Binding to 8080 rather than 80 is what makes non-root possible at all: ports
# below 1024 require CAP_NET_BIND_SERVICE, which we drop.
RUN sed -i -E 's|^user[[:space:]]+.*|# user directive removed: container runs as uid 101 (nginx)|' /etc/nginx/nginx.conf \
 && sed -i -E 's|^pid[[:space:]]+.*|pid /tmp/nginx.pid;|' /etc/nginx/nginx.conf \
 && chown -R nginx:nginx /var/cache/nginx /var/log/nginx /usr/share/nginx/html \
 && nginx -t          # fail the build, not the deployment, on a config error

USER nginx

EXPOSE 8080

HEALTHCHECK --interval=15s --timeout=3s --start-period=5s --retries=3 \
  CMD ["/usr/bin/wget", "--spider", "-q", "http://127.0.0.1:8080/healthz"]

# Foreground, so Nginx is PID 1 and receives signals directly.
CMD ["nginx", "-g", "daemon off;"]
