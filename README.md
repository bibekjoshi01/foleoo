# Foleoo

A TypeScript QR-menu application for restaurants, cafés, and small hotels. React frontend, Express server, PostgreSQL storage, and Google-only sign-in. Guest menus are public; owner workspaces are authenticated and isolated by venue.

## Local development

Requires Node.js 24+, npm, PostgreSQL 16+, and Google OAuth web-client credentials.

```sh
npm ci
cp .env.example .env
# Configure .env as described below.
docker compose -f compose.dev.yml up -d
npm run dev
```

For the development compose file, set `POSTGRES_PASSWORD` and use the same password in `DATABASE_URL` for the `folio` role and database. No database password is supplied by default. The server applies versioned migrations before accepting requests. Existing PostgreSQL installations work as well. Do not point test configuration at a production database.

Open http://localhost:3000, continue with Google, and create your first venue. New venues start as private, empty drafts. There are no demo credentials or authentication bypasses.

### Configure Google login

1. In [Google Cloud Console](https://console.cloud.google.com/auth/clients), create an OAuth client of type **Web application** and configure the Google Auth consent screen with your actual product name and support contact.
2. Add the exact redirect URI `http://localhost:3000/api/auth/google/callback` for development. For production, add `https://YOUR_DOMAIN/api/auth/google/callback`.
3. Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `PUBLIC_URL` in `.env` or your deployment secret store. Secrets stay on the server; do not prefix them with `VITE_`.
4. If your Google app is in Testing, add allowed test users. Configure the Google app's audience for your intended users before launch. Supply your real privacy policy and terms links in Google's consent configuration as required for your app.

Only `openid`, `email`, and `profile` scopes are requested. No Gmail, Drive, or offline access is requested. Google authorization codes and tokens are not stored. Google identity is keyed by the verified `sub`, never automatically linked by email.

## Working flows

- Google sign-in, session rotation, sign-out, automatic session expiry, and first-venue onboarding.
- Multiple private venues per owner, immutable public menu IDs, tenant-scoped authorization on every owner endpoint.
- Menu categories, dishes, prices, availability, photo uploads, draft preview, and atomic publication.
- Responsive guest menus with category filters, accent-insensitive search, visible prices, optional venue information, and graceful missing-photo handling. The same menu component powers phone and laptop draft previews.
- Clear saved/published status, unsaved-form protection, and mobile workspace navigation. First publication requires an available dish; published menus can subsequently hide every sold-out dish.
- Three QR card templates, five high-contrast colours, custom text, SVG/PNG exports, and print layout.
- Server-managed permanent QR origin. Clients cannot change the domain or venue ID.
- Re-encoded, metadata-stripped WebP photos in PostgreSQL; draft photos are owner-only until referenced in a published menu.
- Revision-based conflict detection; unsaved drafts display retry, local-copy download, and reload controls.
- Request IDs, structured logs, security headers, origin/CSRF checks, persistent rate limits, audit events, liveness/readiness, and graceful shutdown.

Photos are stored as PostgreSQL `bytea`, so database transactions and backups cover both menus and images. Each venue is limited to 500 images/50 MB; raw uploads are limited to 2 MB and 20 megapixels. Uploads remain immutable. If an active venue reaches its quota, an operator can remove unreferenced uploads after a backup; public deletion is deliberately not automatic. Move images to object storage when scale warrants it, keeping existing `/uploads/...` URLs stable.

## Checks

Create a separate disposable database and set `TEST_DATABASE_URL`:

```sh
# Example with the development PostgreSQL container:
docker compose -f compose.dev.yml exec postgres createdb -U folio folio_test
# Set TEST_DATABASE_URL in .env, using the development database credentials.
npm run check
```

The integration suite creates and drops a uniquely named schema in that database; the test role needs CREATE permission there. It exercises the real Express app and PostgreSQL. Google's boundary is substituted in integration tests, so no real Google account or external Google calls are used by the suite. Live Google login requires your configured OAuth client.

The guest and workspace redesign was also checked in Chrome at a laptop viewport and emulated iPhone SE (375 × 667) and iPhone 16 (393 × 852) sizes. Manual checks covered item creation/editing, category ordering, venue renaming, draft privacy, publication, search recovery, QR PNG export, long text, light accent colours, missing photos, and unpublished guest links. Physical-device camera scanning and Safari still need verification before release.

`npm run check` runs strict type checking, tests, production builds, and formatting checks. Each build cleans previous output and runs `check:production` to reject test fixtures, seed modules, local data, and environment files in the production artifacts. Test inputs live only in `tests/fixtures/` and are excluded from the server build. CI additionally audits production dependencies and builds the Docker image. Tests do not silently skip when PostgreSQL is missing.

## Production deployment

See [the deployment runbook](docs/deployment.md). The provided Docker Compose stack uses PostgreSQL, a non-root app container, and Caddy for automatic HTTPS. Keep `PUBLIC_URL` and the venue IDs permanent after printing QRs.

```sh
# Set real values for DOMAIN, POSTGRES_PASSWORD, APP_DATABASE_PASSWORD, GOOGLE_CLIENT_ID,
# and GOOGLE_CLIENT_SECRET in .env before running this.
docker compose up -d --build
```

For managed PostgreSQL, use `DATABASE_SSL=verify-full` and the provider's trusted CA if necessary. Never disable certificate verification. The supplied compose stack uses an internal Docker-only database network; its PostgreSQL port is not published.

To run a build outside Docker: `npm run build`, then `NODE_ENV=production npm start` with an HTTPS `PUBLIC_URL`, `HOST`, credentials, and `TRUST_PROXY` configured for your TLS reverse proxy. Compiled JavaScript is emitted to `dist-server/`; source code and tests are TypeScript.

## Import existing menu data

There is no bundled sample menu or automatic seed. Your PostgreSQL database contains only venues created by signed-in owners. To import a menu from an earlier installation, sign in as the intended owner and explicitly supply the source file:

```sh
npm run migrate:legacy -- owner@example.com /path/to/menu.json
```

The importer preserves the menu ID and original file. It fails if that venue ID already exists. Embedded JPG/PNG/WebP photos are migrated to venue-owned uploads; bundled sample-photo paths and remote images are rejected. See the runbook for image migration details. Back up both the source file and the database before importing.

## Backups and API

`npm run backup` uses `pg_dump` to save a consistent custom-format dump including images. Install a `pg_dump` client matching your PostgreSQL major version, store backups encrypted offsite, and test restores. See [deployment and recovery](docs/deployment.md) and [the API contract](docs/api.md). A read-only Postman smoke collection is included at `postman/collections/smoke.postman_collection.json`; provide the compiled server base URL and a published menu ID when running it.

Menu photos come from venue uploads. Login-page photography and icon attribution are listed in [assets](docs/assets.md). Google Fonts have system-font fallbacks.
