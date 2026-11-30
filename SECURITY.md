# Security and private data

## Reporting a vulnerability

Please do not post exploit details, credentials, account identifiers or private
workout exports in a public issue or pull request.

If enabled, use **Security → Advisories → Report a vulnerability** on GitHub
to contact the maintainer privately. If that option is unavailable, open an
issue titled **Private security reporting channel requested**, with no
vulnerability details or sensitive attachments, and wait for a private route.
Private vulnerability reporting must be configured as part of the public
launch; its availability is not asserted by this file.

Include the affected version/commit, OS, impact, and minimal reproduction steps
using synthetic data. This project does not currently promise a response-time
SLA, bug bounty or security fixes for every historical version. Maintainers
prioritize the current code and supported releases.

## Data handling for contributors

- Use fake workouts and identities in tests, screenshots, logs and issues.
- Keep real exports, databases, backups, `.env` files, signing certificates,
  service-role keys and third-party credentials out of Git.
- The desktop database and JSON backups contain private workout data. The app
  does not encrypt them. Treat them as private files and back up appropriately.
- The desktop preview denies renderer network requests and exposes only narrow
  storage, AI and workout-provider operations. HTTPS calls use fixed official
  endpoints in the main process, with no redirects or automatic retries. Strava
  authorization uses a temporary loopback callback with random path/state. Keys use OS-backed encrypted
  storage outside the database/backups. Preserve these boundaries when adding features.
- Hosted browser code may contain a Supabase URL and public anonymous key.
  These are not service-role secrets. User data still depends on appropriate
  server authorization and row-level security.
- Do not test against production accounts, deploy functions, change repository
  access, or use production credentials merely to reproduce a community bug.

Adding a file to `.gitignore` does not remove already tracked copies or old
commits. If an actual secret was committed, privately notify the maintainer so
it can be revoked/rotated and the appropriate history cleanup planned. See
[GitHub's sensitive-data removal guidance](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/removing-sensitive-data-from-a-repository).
