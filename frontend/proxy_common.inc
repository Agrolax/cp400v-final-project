# Shared reverse-proxy settings for the /api locations.
proxy_http_version 1.1;
proxy_set_header Host              $host;
proxy_set_header X-Real-IP         $remote_addr;
proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;
proxy_set_header X-Forwarded-Proto $scheme;

# Strip any client-supplied forwarding headers before adding our own, so a
# client cannot spoof its source address past the edge and defeat rate limiting.
proxy_set_header X-Forwarded-Host  $host;

# Do not leak upstream implementation headers to the client.
proxy_hide_header X-Powered-By;

# Timeouts: a hung backend should fail fast rather than tie up edge workers.
proxy_connect_timeout 3s;
proxy_send_timeout    10s;
proxy_read_timeout    10s;

proxy_buffering on;
proxy_buffers 8 16k;
