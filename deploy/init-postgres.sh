#!/bin/sh
set -eu
# This runs only when PostgreSQL initializes a new persistent volume.
# psql's quoted variable substitution avoids interpolating a password as SQL.
psql --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" -v ON_ERROR_STOP=1 -v app_password="$APP_DATABASE_PASSWORD" <<'SQL'
CREATE ROLE folio WITH LOGIN PASSWORD :'app_password' NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
ALTER DATABASE folio OWNER TO folio;
SQL
