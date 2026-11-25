# Foleoo

Foleoo gives restaurants, cafés, and small hotels a digital menu they can update without replacing their printed QR code. Owners manage and publish menus in a private workspace; guests scan the QR code to view the published menu.

## Stack

- **Frontend:** React, TypeScript, and Vite (`src/`)
- **Backend:** Express, TypeScript, and PostgreSQL (`server/`)
- **Shared types and validation:** `shared/`

## Run locally

You need Node.js 24+, npm, Docker, and Google OAuth credentials.

1. Install dependencies and create your local environment file:

   ```sh
   npm ci
   cp .env.example .env
   ```

2. In `.env`, set a local database password and connection URL. For example:

   ```env
   POSTGRES_PASSWORD=localdev
   DATABASE_URL=postgresql://folio:localdev@localhost:5432/folio
   ```

   Add your Google OAuth web-client values to `GOOGLE_CLIENT_ID` and
   `GOOGLE_CLIENT_SECRET`. In Google Cloud Console, allow this redirect URI:

   ```text
   http://localhost:3000/api/auth/google/callback
   ```

3. Start PostgreSQL and Foleoo:

   ```sh
   docker compose -f compose.dev.yml up -d
   npm run dev
   ```

4. Open <http://localhost:3000> and sign in with Google. The app creates the
   database tables on startup. New accounts start with no venues; create one in
   the workspace.

Use a local development database only. Never put production credentials in
`.env` or commit them.

## How the frontend and backend work together

They are separate parts of the codebase, but local development starts them with
one command. `npm run dev` starts the Express server on port 3000 and attaches
Vite to it as development middleware. Vite serves the React app and provides
hot reload; Express handles `/api` requests, Google sign-in, and PostgreSQL.
The browser calls the API on the same origin, so there is no second dev server
or separate frontend/API URL to configure.

For production, Vite builds the frontend into `dist/`. Express serves that build
in a standard server deployment. On Vercel, the static frontend and Express API
function deploy in the same project and use the same PostgreSQL database.

See [the deployment guide](docs/deployment.md) for production setup. Use
`npm run build` to create production assets and `npm run typecheck` to check the
TypeScript code.
