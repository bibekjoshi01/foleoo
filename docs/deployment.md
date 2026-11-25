# Deployment and recovery

## Vercel and managed PostgreSQL

The repository includes a Vite frontend and a Node.js function at `api/index.ts`.
Keep the Vercel framework preset as **Vite**, build with `npm run build`, and use
`dist` as the output directory. `vercel.json` sends application pages, APIs,
uploads, and health checks to Express while built assets are served by Vercel.
The existing Docker and local development entry points continue to work.

Set these variables in the Vercel **Production** environment:

- `NODE_ENV=production`
- `PUBLIC_URL`: the permanent HTTPS application origin for preview deployments
  and non-Vercel hosting. Vercel Production uses `https://foleoo.cloud`.
- `DATABASE_URL`: the managed PostgreSQL connection URL, using a pooled endpoint
  for serverless deployment
- `DATABASE_SSL=verify-full`; set `DATABASE_CA` only if the provider requires it
- `DB_POOL_SIZE=3` to limit connections per warm function instance
- `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`
- `TRUST_PROXY=1` for Vercel's trusted forwarding layer
- `CRON_SECRET`: a randomly generated secret of at least 32 characters
- `LOG_LEVEL=info`

The permanent origin is embedded in venue QR codes. The QR-origin migration
updates existing draft and published venue links to the configured origin when
this deployment is applied.

With `DATABASE_SSL=verify-full`, the Vercel adapter removes provider `ssl*` URL
parameters before configuring strict certificate verification through
`DATABASE_SSL` and `DATABASE_CA`. Other entry points retain their explicit TLS
validation. Do not put secrets in
`VITE_*` variables. Keep preview deployments on a separate database and OAuth
configuration; never point an untrusted preview at the production database.

The function reuses its PostgreSQL pool, registers the pool with Vercel's
instance lifecycle, and performs one migration check per warm instance. Existing
transaction-scoped advisory locks serialize schema initialization. A daily
Vercel Cron calls `/api/internal/cleanup` with `Authorization: Bearer CRON_SECRET`;
expired sessions are rejected on every request regardless of cleanup frequency.
The serverless entry point does not open a listening port or run background timers.

Set the Google OAuth redirect URI to exactly
`https://foleoo.cloud/api/auth/google/callback` for Vercel Production. After deploying, check `/health/ready`,
Google login, image upload, publishing, and an unauthenticated guest menu.
Importing a repository does not copy the local PostgreSQL data: migrate it
explicitly if required, including the uploaded photos stored in PostgreSQL.

## Configure before launch

- Point a stable domain at the server. Open ports 80/443 for Caddy; expose neither PostgreSQL nor port 3000 to the internet. Keep the domain for the lifetime of printed QRs.
- Create a Google OAuth Web application client and configure the exact `https://DOMAIN/api/auth/google/callback` redirect. Publish/configure Google's consent audience for your intended users. The code cannot provision or verify your Google Cloud project automatically.
- Set separate long, random `POSTGRES_PASSWORD` (database administrator) and `APP_DATABASE_PASSWORD` (application role) values using URL-safe characters (letters, digits, `-`, `_`) for the bundled compose URL. Set `DOMAIN`, `GOOGLE_CLIENT_ID`, and `GOOGLE_CLIENT_SECRET` in an untracked `.env` or deployment secret store. Never put secrets into browser environment variables or commit them.
- Provision persistent PostgreSQL storage and offsite backups. The app and uploaded photos are backed by PostgreSQL; app replicas do not need shared filesystem storage. Use managed PostgreSQL with point-in-time recovery for higher availability.
- For managed PostgreSQL set `DATABASE_SSL=verify-full` and supply `DATABASE_CA` if needed. Put TLS configuration in these variables rather than conflicting `sslmode` query parameters. Do not use `rejectUnauthorized:false`. The compose database uses a private internal network with transport TLS disabled explicitly.
- Set `TRUST_PROXY` to the exact number of trusted reverse-proxy hops. Only the reverse proxy should be able to reach the app. A publicly reachable app with an overly broad proxy configuration can allow forged forwarding headers.

## Build and start

`docker compose up -d --build` starts PostgreSQL, applies the app's versioned schema migrations under an advisory lock, starts the app, and starts Caddy after readiness succeeds. The PostgreSQL initialization script creates a non-superuser `folio` application role that owns only its database. The administrator password is not passed to the app container. Initialization scripts run only on a fresh volume; upgrading an existing database requires explicitly provisioning/granting the role, never deleting the volume.

The application runs as the unprivileged `node` user with a read-only root filesystem and no capabilities. Image uploads are validated and stored in PostgreSQL, so no writable upload volume is required.

`/health/live` reports process liveness; `/health/ready` queries PostgreSQL. These two routes accept internal HTTP for container health checks; production traffic otherwise requires HTTPS from a trusted proxy. Never route external traffic directly to the app's internal port.

For rolling deployments keep enough database connections available (`DB_POOL_SIZE`, default 10 per replica). Rate limits, sessions, OAuth login state, and venue edits are shared in PostgreSQL. Venue row locks serialize competing updates, and revisions prevent lost writes. On termination, the server stops accepting traffic and gives in-flight requests up to 30 seconds before closing connections.

Migrations currently contain five versions: the initial schema, daily venue analytics totals, per-venue customer feedback, vendor administration and audit records, and optional customer feedback names. Future incompatible migrations must follow an expand/migrate/contract rollout so old and new app versions can overlap. Back up before applying migrations; application rollback alone cannot undo a destructive schema migration.

## Verify a configured deployment

1. Check `/health/ready` returns 200 over HTTPS and the app is not directly reachable over its internal port.
2. Sign in with a real Google account. Confirm an unconfigured/invalid redirect is rejected by Google and that a second owner cannot see the first owner's venues.
3. Create a venue, upload a photo, add dishes, and publish. Open its `/m/ID` URL in an incognito session. A draft-only photo and unpublished menu must not be accessible there.
4. Print a test QR. Scan it on iOS and Android over mobile data. Edit and publish a price, scan the same QR again, and confirm the new price appears.
5. Test two editing tabs: a stale save must show the conflict message, offer a local copy, and require reloading the latest version.
6. Monitor server request IDs and structured logs; do not enable request-body, Cookie, authorization-code, or access-token logging. Audit records contain actions and revisions, not menu snapshots, email addresses, or credentials. Audit retention is 180 days.

No live Google, real-domain TLS, mobile-camera scan, container deployment, or disaster-recovery claim should be inferred from local integration tests alone.

## Backups

Run `npm run backup` from an operator environment with `pg_dump` installed and `DATABASE_URL` set. Use a pg_dump client compatible with the database server. It takes credentials from environment variables, never arguments. Dumps contain personal information and active session hashes: encrypt them and restrict access. A custom database CA must also be configured for the PostgreSQL client (`PGSSLROOTCERT`).

With the bundled stack, an alternative consistent backup is:

```sh
mkdir -p backups
umask 077
docker compose exec -T postgres pg_dump -U folio -d folio -Fc --no-owner --no-acl > backups/foleoo.dump
```

Schedule encrypted offsite backups in your deployment provider, define retention and recovery objectives, and restore to an isolated database regularly. Do not treat a successful backup command as evidence that restore works.

## Restore

Stop the application or switch maintenance traffic off. Create a new empty database, then restore with `pg_restore --no-owner --no-acl --dbname=RESTORE_DATABASE backups/foleoo.dump` using PostgreSQL client environment variables for credentials. Point the app at the restored database and run migrations/readiness checks before restoring traffic. Keep the same `PUBLIC_URL` and venue IDs. Revoke sessions after disaster recovery with `DELETE FROM sessions; DELETE FROM auth_flows;` in the restored database.

## Legacy JSON import

Sign in once as the intended Google owner. Back up the source JSON and database. `npm run migrate:legacy -- owner@example.com /path/to/menu.json` assigns that specific venue to that existing owner; it preserves the original immutable ID and leaves the original file unchanged. The source path is required; no local sample file is supplied or read automatically. The importer refuses ambiguous owner emails and duplicate venue IDs.

Supported embedded base64 photos are decoded, validated, stripped of metadata, re-encoded, and imported into PostgreSQL in the same transaction as the venue. Quotas apply. Bundled sample-photo paths, remote-image URLs, and upload references from another database are rejected. Replace unsupported photo references with embedded photos or empty strings before importing. Unsupported data causes the transaction to fail and leaves the original JSON unchanged. Never delete the original file as part of migration. After import, test the guest URL and print only QR cards using the configured permanent domain.
