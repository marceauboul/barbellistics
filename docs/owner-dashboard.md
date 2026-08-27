# Private Owner Dashboard

## What It Shows

The logged-in app contains a read-only **Clients** tab for the Barbellistics
owner. It combines Supabase Auth activity metadata with the existing
Stripe-backed `subscriptions` table.

The browser receives only the limited information needed for this console:

- client display name, when present in Supabase Auth metadata
- client email address
- a deterministic anonymous client label such as `Client 7A41C829`
- account creation and last-sign-in timestamps
- a retained Auth audit-log sign-in count, when database audit logs exist
- subscription plan, status, renewal/end date, and cancellation flag
- aggregate totals

It does not return raw user UUIDs, Stripe identifiers, IP addresses, user
agents, credentials, card information, or workout data.

Names and emails are direct PII. They are returned only by the exact-owner API
and are never used for authorization. Access control is enforced on the server,
not by hiding the page URL.

## Security Boundary

The `owner-dashboard` Edge Function:

1. accepts only the production Barbellistics origins (plus the local UI test origin)
2. requires a valid Supabase user JWT
3. compares the authenticated user UUID to the `OWNER_USER_ID` function secret
4. creates its service-role client only after that exact owner check passes
5. performs read-only queries
6. returns an allowlisted, minimal response with `Cache-Control: no-store`

If `OWNER_USER_ID` is absent, the function fails closed with HTTP 503. A normal
authenticated client receives HTTP 403 and no dashboard data.

The app first makes a data-free `access-check` request. Only a successful owner
response reveals the **Clients** header button and navigation items. This is a
usability measure; the Edge Function repeats the exact owner check before every
dashboard response, so hiding or manually changing browser HTML cannot grant
access.

The tab has no mutating controls. It cannot cancel subscriptions, refund
payments, delete users, edit plans, or read workouts.

## One-Time Production Setup

Find the owner's UUID in Supabase Dashboard under **Authentication → Users**.
Use the UUID, not an email address, because an account UUID is immutable and
cannot be confused by case or email changes.

Confirm the production project before any deployment:

```text
Project: barbellistics
Project ref: lazpjqivgjjafmyjmvjd
```

Set the owner-only function secret:

```bash
supabase secrets set OWNER_USER_ID=<owner-auth-user-uuid> --project-ref lazpjqivgjjafmyjmvjd
```

Apply `20260827000000_owner_dashboard_login_counts.sql` before deploying the
function. Then deploy only `owner-dashboard`. It needs CORS preflight support,
so gateway JWT verification may be disabled only because the function performs
its own `auth.getUser()` validation before creating the privileged client:

```bash
supabase functions deploy owner-dashboard --project-ref lazpjqivgjjafmyjmvjd --no-verify-jwt --use-api
```

The static `owner.css` and `owner.js` files deploy with `app.html` through the
same frontend workflow as the rest of Barbellistics. They contain no client
data; client data is requested only after the owner opens the tab and API
responses are marked `no-store`.

## Sign-In Counts

The database helper counts retained Auth audit entries whose action is `login`.
The UI deliberately labels this **Recorded sign-ins**, not lifetime logins.

If database Auth audit logging is disabled or no retained login entries exist,
the dashboard displays an unavailable marker while continuing to show each
account's `last_sign_in_at` value from Supabase Auth.
