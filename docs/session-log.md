# Session Log

Short notes from each coding session. Keep entries brief: date, goal, changes, gotchas.

---

## 2026-04-02 — Strava API branding compliance
- Replaced custom OAuth button with official branded "Connect with Strava" SVG (193×48px, #FC5200)
- Changed activity link text from "Strava ↗" to "View on Strava" with bold + orange styling
- Added "Compatible with Strava" attribution badge in settings (app.html) and landing page (index.html)
- Updated Strava brand color from `#FC4C02` to official `#FC5200`, replaced hardcoded values with `var(--strava)`
- Audited logo usage: verified Strava logo only in OAuth button + attribution badge, never as app icon, always separate from Barbellistics branding
- Gotcha: Strava API brand guidelines require exact color (#FC5200) and official button design; logos must be in approved contexts only

## 2026-04-02 — Settings layout redesign + GDPR export
- Redesigned settings sub-nav: left sidebar (desktop), horizontal pills (mobile)
- Consolidated Weight Unit, Profile, Bodyweight into single "Body & Units" card
- Added unified "Save Preferences" button (`saveAllPreferences()`) — single batch cloud save
- Removed scattered inline onchange/onkeydown save handlers; unit toggle stays instant
- Added GDPR data export: `downloadAllUserData()` with paginated workout fetch + JSON download
- Gotcha: Supabase caps queries at 1000 rows — must paginate workout export
