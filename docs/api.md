# HTTP contract

All owner APIs require an opaque HttpOnly session cookie. Every mutation also requires `Origin: PUBLIC_URL` and `X-CSRF-Token` from the authenticated session response. Responses are JSON; errors are `{error, code, requestId}`. Authentication failures are 401; tenant mismatches are 404; invalid input is 400; CSRF is 403; stale revisions are 409; quotas and throttling are 429. Guest reads never return drafts, owner identities, or QR configuration.

- `GET /api/auth/google`: begin Google authorization code login with state, nonce, and PKCE. Redirects to Google; requests only openid/email/profile.
- `GET /api/auth/google/callback`: consumes a browser-bound, one-use login state, verifies Google's ID token, creates/rotates the application session, and redirects to `/`. Google tokens are never returned to the browser or retained.
- `GET /api/auth/session`: `{user:{id,name,email}, venues:[{id,name}], csrfToken}` or 401.
- `POST /api/auth/logout`: revoke the current server session; 204.
- `GET /api/account/plan` returns the owner's current plan, usage counts, and limits. Free includes 3 venues and 50 photos per account. Pro includes 10 venues and 1,000 photos.
- `POST /api/venues` `{name, currency}` creates an isolated blank venue within the account's venue limit and returns 201 `{id,name}`.
- `GET /api/venues/:id/menu`: `{draft, published, publishedAt, revision}`; `published` and `publishedAt` start as null.
- `PUT /api/venues/:id/menu` `{menu, revision}`: transactionally save draft and increment revision. Immutable menu ID and canonical base URL must match the venue/server. Images must belong to this venue.
- `POST /api/venues/:id/publish` `{revision}`: atomically publish the saved draft and increment revision. The first publication requires at least one available item; otherwise returns 400 `EMPTY_MENU`. Published venues may subsequently mark all items sold out. The permanent guest URL is unchanged.
- `POST /api/venues/:id/images`: raw JPG/PNG/WebP bytes with the matching Content-Type, maximum 2 MB. The browser silently compresses photos up to 20 MB before upload. The server validates, strips metadata, resizes to at most 1,600 pixels, and stores an optimized WebP in PostgreSQL; 201 `{url,imagesUsed,imagesLimit,limitReached}`. Free accounts can store 50 images across all their venues; the existing 50 MB storage limit also applies per venue.
- A Pro venue can save one optional `menu.advertisement` with `enabled`, `headline`, `message`, `image`, and `link`. The optional `format` selects a `feature` banner with a headline over a photo, image-only `banner`, `card`, or `text` announcement. Each supports an optional HTTPS link. The optional `placement` selects `top`, `middle`, or `bottom`. Existing ads default to a card at the top. Publishing applies changes to the guest menu. Turning it off and publishing hides it. Downgrading immediately hides it from guest responses while preserving the saved content.
- `GET /uploads/:id.webp` serves photos to the venue owner. Guests can read photos used by available published items or the venue’s enabled, published Pro advertisement. Browsers revalidate guest photos before reuse. Owner-only photos use private/no-store.
- `GET /api/public/:id`: `{menu:{id, restaurant, categories, items}, publishedAt, feedbackEnabled}`. Only available items in a published venue. No login needed. No-store ensures the next scan sees current content; this read does not increment analytics.
- `POST /api/public/:id/view`: record one successful menu opening for a published venue; 204. No body, visitor ID, cookie, or IP is stored in the analytics table. The browser sends this once after the menu loads. Repeat opens count again; the service cannot distinguish QR scans from shared links.
- `POST /api/public/:id/feedback`: `{message, fullName?}`; 204 when feedback is enabled for the published venue. Messages are trimmed and limited to 2,000 characters. `fullName` is optional, trimmed, and limited to 120 characters; it is stored as null when omitted. No email, visitor ID, or IP is stored with a message. Requests are rate limited.
- `GET /api/venues/:id/analytics?days=30`: owner-only daily menu-view totals, with `days` set to `7`, `30` (default), or `90`. Returns `{days,totalViews,todayViews,dailyViews:[{date,views}]}` using UTC dates. A venue owned by another account returns 404. Activity begins when analytics is deployed; there is no historical backfill.
- `GET /api/venues/:id/feedback?offset=0`: owner-scoped feedback inbox, newest first, 50 messages per page; returns the venue's `enabled` setting, message text, optional `fullName` (null when omitted), timestamps, and `hasMore`.
- `PUT /api/venues/:id/feedback/enabled`: `{enabled:boolean}`; enables or disables feedback for that venue.
- `POST /api/venues/:id/feedback/:feedbackId/read`: marks an inbox message as read; idempotent and owner-scoped.
- `GET /health/live`: liveness, no dependency details.
- `GET /health/ready`: 200 when PostgreSQL is ready, 503 otherwise.

Save/publish conflicts require reloading the latest venue state before retrying. A session expires after seven days, or 24 hours without use. Login state expires after ten minutes. Rate limits persist in PostgreSQL across application restarts and are shared across replicas.
