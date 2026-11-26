# Foleoo Admin Panel

The restricted admin panel is available at `/vendor-login`. It is not linked
from the public site or included in the sitemap. The route sends
`X-Robots-Tag: noindex, nofollow`; authentication and API authorization remain
the security boundary.

## Configure access

Set both variables in the server environment (including Vercel Production):

- `VENDOR_USERNAME`
- `VENDOR_PASSWORD` (16–256 characters; use a unique password)

If either value is missing or invalid, only the admin login is disabled and
returns `503`; the public menu and customer workspace continue to run. No vendor
credential is stored in PostgreSQL, committed to the repository, or exposed to
the browser.

The admin session is a signed HS256 JWT in an HttpOnly, Secure, SameSite=Strict
cookie scoped to `/api/vendor`, with a two-hour lifetime. The signing key is
HKDF-derived with a vendor-specific context from the existing database
connection secret and public origin, so no third vendor secret is required.
Changing the database URL or either vendor credential invalidates existing
admin tokens. Mutations require the configured origin and a CSRF token bound to
the signed session. Sign-out revokes that session across server instances.
Login attempts are limited to 10 per IP per 15 minutes.

## Admin capabilities

- View total customers, venues, published menus, menu views, unread feedback,
  and banned accounts.
- Search and filter customer accounts; inspect account and venue details,
  usage, publication status, and recent admin activity.
- Change the workspace display name. The Google sign-in email is read-only.
- Correct venue name, tagline, description, address, hours, or currency. These
  changes update both the saved draft and published profile while preserving
  menu items and permanent QR links; the menu revision increases to protect
  against stale owner edits.
- Ban or restore a customer account. A ban revokes owner sessions and hides
  that customer's published menus and photos. Data is retained; restoring the
  account makes existing published menus available again, and the owner must
  sign in again.
- Review a 365-day audit trail of account and venue changes.

There is no hard-delete control in this phase. The admin API is separate from
Google owner authentication, and the vendor cookie is never used by owner or
public-menu endpoints.

## API contract

All endpoints use `/api/vendor`. Read and mutation endpoints, except login,
require the signed vendor cookie. Mutations also require the same-origin
`Origin` header and `X-CSRF-Token` returned by the session endpoint.

| Method  | Path                           | Purpose                                                     |
| ------- | ------------------------------ | ----------------------------------------------------------- |
| `POST`  | `/auth/login`                  | Verify the static operator credentials and issue the cookie |
| `GET`   | `/auth/session`                | Check the session and return its CSRF token and expiry      |
| `POST`  | `/auth/logout`                 | Clear the vendor cookie                                     |
| `GET`   | `/overview`                    | System metrics, latest customers, and recent activity       |
| `GET`   | `/customers`                   | Search, filter, and paginate accounts                       |
| `GET`   | `/customers/:customerId`       | Customer profile, venue summaries, and account activity     |
| `PATCH` | `/customers/:customerId`       | Update the workspace display name                           |
| `POST`  | `/customers/:customerId/ban`   | Ban an account with a required reason                       |
| `POST`  | `/customers/:customerId/unban` | Restore an account                                          |
| `PUT`   | `/venues/:venueId/profile`     | Correct customer-facing venue profile fields                |
| `GET`   | `/activity`                    | Latest vendor admin audit events                            |

All admin API responses use `Cache-Control: no-store`. Responses intentionally
omit menu drafts, Wi-Fi passwords, item data, and uploaded image bytes.
