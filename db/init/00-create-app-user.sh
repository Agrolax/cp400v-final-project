#!/bin/sh
# CP400V Final Project - creates the least-privilege application role.
#
# Runs once, during first initialisation of the data volume. The password is
# read from an environment variable supplied by Docker Compose, so no
# credential is ever written into a committed file.
set -eu

: "${APP_DB_USER:?APP_DB_USER must be set}"
: "${APP_DB_PASSWORD:?APP_DB_PASSWORD must be set}"

psql -v ON_ERROR_STOP=1 \
     --username "$POSTGRES_USER" \
     --dbname "$POSTGRES_DB" \
     -v app_user="$APP_DB_USER" \
     -v app_pass="$APP_DB_PASSWORD" <<-'EOSQL'
    SELECT format('CREATE ROLE %I LOGIN PASSWORD %L', :'app_user', :'app_pass')
    \gexec
EOSQL

echo "[init] application role '$APP_DB_USER' created"
