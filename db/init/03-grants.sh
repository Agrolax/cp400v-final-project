#!/bin/sh
# CP400V Final Project - least-privilege grants for the application role.
#
# The backend connects as this role, never as the postgres superuser. It can
# read and write application rows but cannot create, alter or drop objects,
# and cannot delete or update rows in the append-only audit trail.
set -eu

psql -v ON_ERROR_STOP=1 \
     --username "$POSTGRES_USER" \
     --dbname "$POSTGRES_DB" \
     -v app_user="$APP_DB_USER" \
     -v db_name="$POSTGRES_DB" <<-'EOSQL'
    GRANT CONNECT ON DATABASE :"db_name" TO :"app_user";
    GRANT USAGE  ON SCHEMA public TO :"app_user";
    GRANT SELECT, INSERT, UPDATE, DELETE ON students, courses, enrollments TO :"app_user";
    GRANT SELECT, INSERT ON audit_log TO :"app_user";   -- append-only for the app
    GRANT SELECT ON course_availability TO :"app_user";
    GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO :"app_user";
    REVOKE CREATE ON SCHEMA public FROM PUBLIC;
EOSQL

echo "[init] grants applied to '$APP_DB_USER'"
