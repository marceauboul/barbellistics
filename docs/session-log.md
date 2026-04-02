# Session Log

Short notes from each coding session. Keep entries brief: date, goal, changes, gotchas.

---

## 2026-04-02 — Settings layout redesign + GDPR export
- Redesigned settings sub-nav: left sidebar (desktop), horizontal pills (mobile)
- Consolidated Weight Unit, Profile, Bodyweight into single "Body & Units" card
- Added unified "Save Preferences" button (`saveAllPreferences()`) — single batch cloud save
- Removed scattered inline onchange/onkeydown save handlers; unit toggle stays instant
- Added GDPR data export: `downloadAllUserData()` with paginated workout fetch + JSON download
- Gotcha: Supabase caps queries at 1000 rows — must paginate workout export
