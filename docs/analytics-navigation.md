# Analytics navigation

The same categories appear in the browser, mobile More menu, and desktop sidebar.
Athletes can use all categories; there is no exclusive lifter/CrossFit/hybrid mode.

| Category | Tabs | What it helps answer |
| --- | --- | --- |
| Your training | Overview, All Workouts, Period vs Period | What did I do, and what changed from the previous block? |
| Strength | Strength Progress, PRs & Records, Volume & Frequency, Strength Standards | Am I getting stronger, where is my training volume going, and how do my lifts compare with reference standards? |
| Conditioning | CrossFit / HIIT (desktop: HIIT, CrossFit and Hyrox), Endurance, Hybrid Balance (desktop: inside HIIT) | How is conditioning progressing, and how does it fit alongside lifting? |
| Account | Settings, owner-only Clients | Manage sources and preferences. |

Period vs Period compares the selected period with the preceding equivalent period.
Strength Standards keeps its own estimated 1RM/logged-max toggle and profile link.
The old `?tab=comparison` and `?tab=cardio` links still work; `cardio` opens Hybrid Balance (HIIT on the desktop).
`?tab=crossfit`, `?tab=endurance`, and `?tab=standards` open the individual views.
The split analytics keep the existing Pro access rules on the hosted app; desktop remains free.

Hybrid Balance adds unique training days, recorded duration by modality, and duration coverage.
Its charts count canonical merged sessions once. A HIIT session can contain strength work,
so these counts do not measure every minute spent on each skill or movement.
The existing conditioning visibility preference controls all three conditioning tabs.
On the desktop it controls HIIT (which includes Hybrid balance) and Endurance; CrossFit and Hyrox have their
own Auto/on/off settings and a benchmark and race log (see `docs/local-sports.md`).
Auto also recognises imported/manual conditioning, without requiring a Strava connection.

## Athlete paths

- **Lifter:** Strength Progress → PRs & Records → Volume & Frequency → Strength Standards.
- **CrossFitter:** CrossFit / HIIT → Strength Progress/Standards → Hybrid Balance.
- **Hybrid athlete:** Hybrid Balance → Endurance → Strength Progress → Period vs Period.

## Next additions worth evaluating

| Priority | Addition | Data needed and boundaries |
| --- | --- | --- |
| 1 | CrossFit benchmark results and repeat attempts | Done on the desktop for the official Girls and Heroes (`docs/local-sports.md`). Still open: custom benchmarks, time caps, movement standards, and the hosted app. |
| 2 | Endurance sport filter and comparable performance trends | Separate running, cycling, rowing, etc. before comparing distance or pace. Heart-rate zones require an athlete-specific threshold or zone configuration. |
| 3 | Strength movement balance and rep-specific records | Use recorded exercises/sets to show squat, hinge, push, pull and carry coverage, with editable exercise mapping. Keep estimated 1RM distinct from actual rep records. |
| 4 | Training response check-in | Collect session RPE and optional next-day feedback before showing response trends. Session counts or logged effort alone cannot establish recovery/readiness. |

Keep Volume & Frequency together for now: weekly sets, muscle distribution and frequency
answer the same training-dose question. Keep PRs separate from Strength Standards:
one compares the athlete with their own history, the other with an external reference.
