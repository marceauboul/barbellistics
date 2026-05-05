# Graph Report - barbellistics-ui-smoke-pr  (2026-05-04)

## Corpus Check
- 28 files · ~589,374 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 1156 nodes · 2758 edges · 73 communities detected
- Extraction: 97% EXTRACTED · 3% INFERRED · 0% AMBIGUOUS · INFERRED: 77 edges (avg confidence: 0.82)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `81c8370f`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- [[_COMMUNITY_Community 0|Community 0]]
- [[_COMMUNITY_Community 1|Community 1]]
- [[_COMMUNITY_Community 2|Community 2]]
- [[_COMMUNITY_Community 3|Community 3]]
- [[_COMMUNITY_Community 4|Community 4]]
- [[_COMMUNITY_Community 5|Community 5]]
- [[_COMMUNITY_Community 6|Community 6]]
- [[_COMMUNITY_Community 7|Community 7]]
- [[_COMMUNITY_Community 8|Community 8]]
- [[_COMMUNITY_Community 9|Community 9]]
- [[_COMMUNITY_Community 10|Community 10]]
- [[_COMMUNITY_Community 11|Community 11]]
- [[_COMMUNITY_Community 12|Community 12]]
- [[_COMMUNITY_Community 13|Community 13]]
- [[_COMMUNITY_Community 14|Community 14]]
- [[_COMMUNITY_Community 15|Community 15]]
- [[_COMMUNITY_Community 16|Community 16]]
- [[_COMMUNITY_Community 17|Community 17]]
- [[_COMMUNITY_Community 18|Community 18]]
- [[_COMMUNITY_Community 19|Community 19]]
- [[_COMMUNITY_Community 20|Community 20]]
- [[_COMMUNITY_Community 21|Community 21]]
- [[_COMMUNITY_Community 22|Community 22]]
- [[_COMMUNITY_Community 23|Community 23]]
- [[_COMMUNITY_Community 24|Community 24]]
- [[_COMMUNITY_Community 25|Community 25]]
- [[_COMMUNITY_Community 26|Community 26]]
- [[_COMMUNITY_Community 27|Community 27]]
- [[_COMMUNITY_Community 28|Community 28]]
- [[_COMMUNITY_Community 29|Community 29]]
- [[_COMMUNITY_Community 30|Community 30]]
- [[_COMMUNITY_Community 31|Community 31]]
- [[_COMMUNITY_Community 32|Community 32]]
- [[_COMMUNITY_Community 33|Community 33]]
- [[_COMMUNITY_Community 34|Community 34]]
- [[_COMMUNITY_Community 35|Community 35]]
- [[_COMMUNITY_Community 36|Community 36]]
- [[_COMMUNITY_Community 37|Community 37]]
- [[_COMMUNITY_Community 38|Community 38]]
- [[_COMMUNITY_Community 39|Community 39]]
- [[_COMMUNITY_Community 40|Community 40]]
- [[_COMMUNITY_Community 41|Community 41]]
- [[_COMMUNITY_Community 42|Community 42]]
- [[_COMMUNITY_Community 43|Community 43]]
- [[_COMMUNITY_Community 44|Community 44]]
- [[_COMMUNITY_Community 45|Community 45]]
- [[_COMMUNITY_Community 46|Community 46]]
- [[_COMMUNITY_Community 47|Community 47]]
- [[_COMMUNITY_Community 48|Community 48]]
- [[_COMMUNITY_Community 49|Community 49]]
- [[_COMMUNITY_Community 50|Community 50]]
- [[_COMMUNITY_Community 51|Community 51]]
- [[_COMMUNITY_Community 52|Community 52]]
- [[_COMMUNITY_Community 53|Community 53]]
- [[_COMMUNITY_Community 54|Community 54]]
- [[_COMMUNITY_Community 55|Community 55]]
- [[_COMMUNITY_Community 56|Community 56]]
- [[_COMMUNITY_Community 57|Community 57]]
- [[_COMMUNITY_Community 58|Community 58]]
- [[_COMMUNITY_Community 59|Community 59]]
- [[_COMMUNITY_Community 60|Community 60]]
- [[_COMMUNITY_Community 61|Community 61]]
- [[_COMMUNITY_Community 62|Community 62]]
- [[_COMMUNITY_Community 63|Community 63]]
- [[_COMMUNITY_Community 64|Community 64]]
- [[_COMMUNITY_Community 65|Community 65]]
- [[_COMMUNITY_Community 66|Community 66]]
- [[_COMMUNITY_Community 67|Community 67]]
- [[_COMMUNITY_Community 68|Community 68]]
- [[_COMMUNITY_Community 69|Community 69]]
- [[_COMMUNITY_Community 72|Community 72]]
- [[_COMMUNITY_Community 75|Community 75]]
- [[_COMMUNITY_Community 76|Community 76]]

## God Nodes (most connected - your core abstractions)
1. `getFilteredWorkouts()` - 31 edges
2. `initApp()` - 31 edges
3. `getFilteredWorkouts()` - 31 edges
4. `initApp()` - 31 edges
5. `refreshAllCharts()` - 26 edges
6. `refreshAllCharts()` - 26 edges
7. `dispUnit()` - 25 edges
8. `dispUnit()` - 25 edges
9. `showDashboard()` - 23 edges
10. `showDashboard()` - 23 edges

## Surprising Connections (you probably didn't know these)
- `Low-Risk Helper Modules` --conceptually_related_to--> `upsertChart`  [AMBIGUOUS]
  docs/frontend-refactor-plan.md → app.js
- `Effort Scoring` --conceptually_related_to--> `buildAllWorkouts`  [INFERRED]
  README.md → app.js
- `Mobile PWA Polish Session` --conceptually_related_to--> `Service Worker Cache`  [INFERRED]
  docs/session-log.md → sw.js
- `WOD Analytics Redirect` --conceptually_related_to--> `Marketing Site`  [AMBIGUOUS]
  wods.html → index.html
- `Pricing Plan Selection` --conceptually_related_to--> `Stripe Checkout Flow`  [INFERRED]
  index.html → app.js

## Hyperedges (group relationships)
- **Main App Runtime Loop** — apphtml_app_shell, appjs_init_app, appjs_load_workouts_from_cloud, appjs_build_all_workouts, appjs_all_workouts [EXTRACTED 1.00]
- **Privacy and Secret Boundary** — architecture_browser_backend_boundary, security_credential_storage, security_row_level_security, architecture_edge_functions [EXTRACTED 1.00]
- **Gradual Frontend Refactor Path** — frontend_helper_modules, frontend_source_parser_modules, frontend_supabase_clients, frontend_inline_handler_removal, frontend_state_container [EXTRACTED 1.00]
- **Subscription Billing Contact Sync** — stripe_checkout_handler, stripe_webhook_handler, sync_resend_handler, add_subscriptions_subscriptions, stripe_api, resend_contacts_api [EXTRACTED 1.00]
- **External Service Credentials Flow** — proxy_api_handler, strava_auth_handler, strava_webhook_handler, schema_alignment_encrypted_secret_functions, schema_alignment_service_secrets, initial_schema_connected_services [EXTRACTED 1.00]
- **Manual AI Workout Capture** — parse_whiteboard_handler, anthropic_messages_api, manual_source_constraint, initial_schema_workouts, add_subscriptions_subscriptions [INFERRED 0.78]
- **Girl WODs Collection** — annie_wod_page, cindy_wod_page, diane_wod_page, elizabeth_wod_page, fran_wod_page, grace_wod_page, helen_wod_page, isabel_wod_page, jackie_wod_page, karen_wod_page [EXTRACTED 1.00]
- **Hero WODs Collection** — badger_wod_page, dt_wod_page, michael_wod_page, murph_wod_page, nate_wod_page [EXTRACTED 1.00]
- **WOD Chart Rendering Pipeline** — wod_common_init_wod_page, wod_common_compute_analytics, wod_common_render_all_charts, wod_common_render_gauge, wod_common_render_timeline, wod_common_get_exercise_volume, wod_common_chartjs [EXTRACTED 1.00]

## Communities (77 total, 9 thin omitted)

### Community 0 - "Community 0"
Cohesion: 0.05
Nodes (111): ageBandFromAge(), _animateGoalBars(), applyBodyweightDisplay(), applyHiitLabel(), _buildComboList(), _buildEffortCard(), _buildWDLifting(), _buildWorkoutCard() (+103 more)

### Community 1 - "Community 1"
Cohesion: 0.02
Nodes (17): _buildComboList(), _buildStravaBody(), getExerciseList(), isRunLike(), parseCSVRows(), parseHevyExerciseName(), parseStrongCSV(), populateProgressSelect() (+9 more)

### Community 2 - "Community 2"
Cohesion: 0.07
Nodes (72): _animateGoalBars(), _applyMuscleMetric(), _applyTopExMetric(), _applyWeeklyVolMetric(), chartOpts(), computeCumulativeMetrics(), cv(), destroyChart() (+64 more)

### Community 3 - "Community 3"
Cohesion: 0.07
Nodes (56): activityIcon(), ageBandFromAge(), applyBodyweightDisplay(), _attachToWorkout(), _buildEffortCard(), _buildWDLifting(), _buildWDStrava(), _buildWorkoutCard() (+48 more)

### Community 4 - "Community 4"
Cohesion: 0.12
Nodes (36): Annie WOD Analysis Page, Badger Mark Carter Memorial Story, Badger WOD Analysis Page, Cindy WOD Analysis Page, Diane WOD Analysis Page, DT Timothy Davis Memorial Story, DT WOD Analysis Page, Elizabeth WOD Analysis Page (+28 more)

### Community 5 - "Community 5"
Cohesion: 0.09
Nodes (27): _attachToWorkout(), closeLogWorkout(), _collectWbExercises(), _defaultManualName(), _fillWdNavPreview(), getMuscleGroup(), guessGroup(), loadData() (+19 more)

### Community 6 - "Community 6"
Cohesion: 0.22
Nodes (25): buildAllWorkouts(), clearAllCloudData(), clearDemoAndConnect(), clearHevyData(), clearLiftosaurData(), clearStravaData(), clearStrongData(), deleteCredentialFromCloud() (+17 more)

### Community 7 - "Community 7"
Cohesion: 0.22
Nodes (25): buildAllWorkouts(), clearAllCloudData(), clearDemoAndConnect(), clearHevyData(), clearLiftosaurData(), clearStravaData(), clearStrongData(), deleteCredentialFromCloud() (+17 more)

### Community 8 - "Community 8"
Cohesion: 0.16
Nodes (25): applyCustomRange(), applyTheme(), closePeriodMore(), _closePeriodMoreOutside(), fmtDate(), invalidateRenderCache(), refreshAllCharts(), save1RMFormula() (+17 more)

### Community 9 - "Community 9"
Cohesion: 0.14
Nodes (25): Subscriptions Table, Anthropic Messages API, Delete Account Edge Function, Hevy API, Connected Services Table, User Preferences Table, Workouts Table, Liftosaur API (+17 more)

### Community 10 - "Community 10"
Cohesion: 0.16
Nodes (24): applyCustomRange(), applyTheme(), closePeriodMore(), _closePeriodMoreOutside(), fmtDate(), invalidateRenderCache(), refreshAllCharts(), save1RMFormula() (+16 more)

### Community 11 - "Community 11"
Cohesion: 0.1
Nodes (23): _buildFeedbackHref(), dismissProTeaser(), escapeHtml(), _getActiveTab(), _getAttachCandidates(), gotoMonth(), gotoWeek(), gotoWorkout() (+15 more)

### Community 12 - "Community 12"
Cohesion: 0.1
Nodes (22): _buildFeedbackHref(), dismissProTeaser(), _getActiveTab(), _getAttachCandidates(), gotoMonth(), gotoWeek(), gotoWorkout(), isPremium() (+14 more)

### Community 13 - "Community 13"
Cohesion: 0.13
Nodes (22): clearAllSampleData(), connectAPI(), connectHevy(), dismissActivityBar(), friendlySyncError(), _gabEnsureEl(), _gabRender(), getStravaPeriodDays() (+14 more)

### Community 14 - "Community 14"
Cohesion: 0.13
Nodes (22): Two Column Analysis Card Layout, Barbellistics Analytics Dashboard, Workout Date Timeline, 16+ Endurance Rep Range, 7-10 Hypertrophy Rep Range, Light Theme Top Navigation, Period Filter Control, 1-3 Power Rep Range (+14 more)

### Community 15 - "Community 15"
Cohesion: 0.12
Nodes (22): All-Time Strength Records Panel, Average E1RM Change +116.7 Percent Metric, Barbellistics Header, Bench Press Declining Record Row, Deadlift Record Row, Exercise Record Rows, 57 Exercises Tracked Metric, Front Squat Declining Record Row (+14 more)

### Community 16 - "Community 16"
Cohesion: 0.11
Nodes (21): apply1RMFormulaSetting(), _applyAutoReloadBtns(), applyHybridTabSetting(), getAutoReloadPrefs(), getLastSync(), initApp(), initAppForCurrentSession(), _initSettingsUI() (+13 more)

### Community 17 - "Community 17"
Cohesion: 0.15
Nodes (20): clearAllSampleData(), connectAPI(), connectHevy(), dismissActivityBar(), friendlySyncError(), _gabEnsureEl(), _gabRender(), getStravaPeriodDays() (+12 more)

### Community 18 - "Community 18"
Cohesion: 0.13
Nodes (19): apply1RMFormulaSetting(), _applyAutoReloadBtns(), applyHiitLabel(), applyHybridTabSetting(), getAutoReloadPrefs(), getLastSync(), initApp(), _initSettingsUI() (+11 more)

### Community 19 - "Community 19"
Cohesion: 0.12
Nodes (18): activityIcon(), _buildStravaBody(), _buildWDStrava(), _buildWhiteboardSection(), _buildWorkoutFooter(), fmtPace(), _handleWbFiles(), isRunLike() (+10 more)

### Community 20 - "Community 20"
Cohesion: 0.16
Nodes (18): Barbellistics Analytics Dashboard, Core Category Small Share, Workout Density Efficiency Explanation, Legs Share 18 Percent, Monthly Volume By Muscle Group Chart, More Period Dropdown, Multi Card Chart Layout, Muscle Balance Health Explanation (+10 more)

### Community 21 - "Community 21"
Cohesion: 0.2
Nodes (18): Average Duration 51 Minutes Per Session, Average Effort 57, Average 4.2 Activities Per Week, Barbellistics Fitness Analytics App, Calendar Color Legend For Lifting Cardio Crossfit Mixed, Card Based Analytics Layout, Monthly Volume Chart In Pounds Lifted, Overview Tab (+10 more)

### Community 22 - "Community 22"
Cohesion: 0.19
Nodes (17): Back Squat Standard 375 lb Intermediate, Barbell Row Standard 241 lb Intermediate, Bench Press Standard 278 lb Intermediate, Exercise Standards Card Grid, Deadlift Standard 465 lb Intermediate, Front Squat Standard 305 lb Intermediate, Hip Thrust Standard 327 lb Novice, Incline Bench Press Standard 240 lb Intermediate (+9 more)

### Community 23 - "Community 23"
Cohesion: 0.2
Nodes (16): 1RM Estimation Formula, Alternative 1RM Formulas, Bodyweight Exercise Multipliers, Bodyweight Input, Bodyweight Volume, Card-Based Settings Layout, Crossfit Label Value, Epley Formula (+8 more)

### Community 24 - "Community 24"
Cohesion: 0.16
Nodes (15): Analytics Navigation Tabs, Barbellistics Brand Header, Cardio Dominant Training Split, Cardio Sessions Metric, CrossFit HIIT Sessions Metric, Hybrid Training View, Modality Color System, Overall Summary Cards (+7 more)

### Community 25 - "Community 25"
Cohesion: 0.17
Nodes (15): Auto Reload On Open Setting, Data Management Tab, Data Sources Tab, Hevy API Integration, Liftosaur API Integration, Liftosaur Connected Status With 200 Workouts Synced, Top Period Navigation With 1 Year Selected, Preferences Tab (+7 more)

### Community 26 - "Community 26"
Cohesion: 0.15
Nodes (14): _appendWorkoutPage(), _clearWorkoutHash(), closeWorkoutDetail(), filterWorkoutsList(), handleSearchKey(), hideSearchSuggestions(), _renderFilteredWorkouts(), _renderSearchTags() (+6 more)

### Community 27 - "Community 27"
Cohesion: 0.15
Nodes (14): _appendWorkoutPage(), _clearWorkoutHash(), closeWorkoutDetail(), filterWorkoutsList(), handleSearchKey(), hideSearchSuggestions(), _renderFilteredWorkouts(), _renderSearchTags() (+6 more)

### Community 28 - "Community 28"
Cohesion: 0.25
Nodes (14): Body Part Filter Chips, Cumulative Volume Comparison Chart, Current Period Line, Duration Metric Card, Effort Metric Card, Exercise Dropdown Filter, Period vs Period Dashboard, Previous Period Line (+6 more)

### Community 29 - "Community 29"
Cohesion: 0.21
Nodes (14): Workout Activity List, All Workouts Tab, Barbellistics Fitness Analytics Dashboard, Cardio Workout Row, Search And Activity Filters, Performance Score Ring, Period Selector, List Workouts Screenshot (+6 more)

### Community 30 - "Community 30"
Cohesion: 0.18
Nodes (12): _buildWhiteboardSection(), _handleWbFiles(), _removeWbImage(), _renderNewWorkoutStep(), _renderWbThumbs(), _resizeImage(), _setNewWorkoutType(), _showReparseUI() (+4 more)

### Community 31 - "Community 31"
Cohesion: 0.23
Nodes (12): _applyAutoPushBtns(), autoPushNewToStrava(), _getPushedIds(), getValidStravaToken(), isStravaAutoPush(), _pushWorkoutsToStrava(), pushWorkoutToStrava(), _savePushedIds() (+4 more)

### Community 32 - "Community 32"
Cohesion: 0.21
Nodes (12): _collectWbExercises(), _defaultManualName(), getFilteredLiftWorkouts(), _initExerciseCombo(), loadWorkoutsFromCloud(), _pushWbToHevy(), readStrongFile(), refreshRecentFromCloud() (+4 more)

### Community 33 - "Community 33"
Cohesion: 0.24
Nodes (12): Barbellistics header with fitness analytics tagline and period controls, Squat estimated 1RM chart shows fluctuating strength history from late 2022 to late 2025 with peaks near 375 lb and several sharp low outliers in 2025, Dashboard design uses light background, white rounded cards, muted blue-gray labels, and orange active accents, Estimated 1RM metric selected for charting strength progress in pounds, Exercise selector set to Squat (50x) with quick filter chips for Pull Up, Squat, Bench Press, Push Up, and Bent Over Row, Progress navigation tabs with Strength Progress selected, Period segmented control with This week selected and options through 1 year plus More, Barbellistics progress tab screenshot showing strength analytics (+4 more)

### Community 34 - "Community 34"
Cohesion: 0.23
Nodes (12): All Workouts Tab, Barbellistics Analytics App, Exercise Breakdown Table, Expanded Workout Detail Card, High Effort Score, Liftosaur Data Source, Period Selector, Workout Details Screenshot (+4 more)

### Community 35 - "Community 35"
Cohesion: 0.18
Nodes (11): getMuscleGroup(), guessGroup(), loadData(), loadSampleData(), loadSampleData_LEGACY(), parseExerciseLine(), parseHeader(), parseLiftoHistory() (+3 more)

### Community 36 - "Community 36"
Cohesion: 0.18
Nodes (11): allWorkouts Canonical List, buildAllWorkouts, Workout Merge Model, Workout Merge and Classification Notes, Source Parser and Normalizer Modules, Small State Container, Persist Viewer IndexedDB Cache, Persist to Liftosaur Export (+3 more)

### Community 37 - "Community 37"
Cohesion: 0.24
Nodes (11): Logged-In App Shell, Chart.js and Supabase Browser Assets, Workout Detail Overlay, initApp, showDashboard, upsertChart, Robots Indexing Policy, Mobile PWA Polish Session (+3 more)

### Community 38 - "Community 38"
Cohesion: 0.29
Nodes (10): _applyAutoPushBtns(), autoPushNewToStrava(), _getPushedIds(), getValidStravaToken(), isStravaAutoPush(), _pushWorkoutsToStrava(), pushWorkoutToStrava(), _savePushedIds() (+2 more)

### Community 39 - "Community 39"
Cohesion: 0.53
Nodes (7): computeAnalytics(), escapeHtml(), getExerciseVolume(), initWodPage(), renderAllCharts(), renderGauge(), renderTimeline()

### Community 40 - "Community 40"
Cohesion: 0.22
Nodes (9): loadWorkoutsFromCloud, Supabase Data Model, Scalability and Data Layer Plan, Security Non-Negotiables, Google Tag Manager on Marketing Pages, Privacy Page Redirects to Security Page, Privacy Data and Security Policy, Row-Level Security (+1 more)

### Community 41 - "Community 41"
Cohesion: 0.39
Nodes (9): Racked Barbell, Bench Press Setup, Black And White Gritty Photography Style, Alora Griffiths Powerlifters Web Image, Power Rack Uprights, Powerlifting Athlete, Strength Built Through Ritual Text, Strength Training Context (+1 more)

### Community 42 - "Community 42"
Cohesion: 0.28
Nodes (9): Barbellistics Analytics Dashboard, Overview Tab, Period Filter Set To 1 Year, Dark Mode Screenshot, Overview Summary Metrics, Dark Theme Toggle, Training Split Visualization, Training Type Legend (+1 more)

### Community 43 - "Community 43"
Cohesion: 0.25
Nodes (8): Main App Scope, Required Main App Checks, Vanilla JavaScript Rule, Main App Runtime Flow, Safe Change Strategy, Evergreen Main App Memory, Local Validation Checklist, Low-Risk Helper Modules

### Community 44 - "Community 44"
Cohesion: 0.29
Nodes (8): Indoor Weightlifting Competition Setting, Founder2 Image, Olympic Weightlifting, Overhead Barbell Lift, Selective Color Sports Photography Style, Spectators Watching Athlete, Supra Bumper Plates, Weightlifter Holding Barbell Overhead

### Community 45 - "Community 45"
Cohesion: 0.29
Nodes (7): _applyMuscleMetric(), _applyTopExMetric(), _applyWeeklyVolMetric(), setMuscleMetric(), setTopExMetric(), setWeeklyVolMetric(), syncAllMetricToggles()

### Community 46 - "Community 46"
Cohesion: 0.33
Nodes (7): connectStrava(), fetchStravaActivities(), handleStravaCallback(), refreshStravaActivities(), showStravaError(), updateStravaPanel(), updateStravaUIState()

### Community 47 - "Community 47"
Cohesion: 0.52
Nodes (5): bearerToken(), ensureContactProperties(), getCorsHeaders(), isServiceRoleRequest(), jsonResponse()

### Community 48 - "Community 48"
Cohesion: 0.33
Nodes (7): connectStrava(), fetchStravaActivities(), handleStravaCallback(), refreshStravaActivities(), showStravaError(), updateStravaPanel(), updateStravaUIState()

### Community 49 - "Community 49"
Cohesion: 0.29
Nodes (7): Supabase Deployment and Edge Function Rules, Strava OAuth Flow, Stripe Checkout Flow, Supabase Edge Functions, OAuth CSRF Fix Recommendation, Pricing Plan Selection, Subscription Terms

### Community 50 - "Community 50"
Cohesion: 0.29
Nodes (7): Supabase Browser Client, syncStravaActivities, syncWorkoutsToCloud, Browser Backend Secret Boundary, Supabase and Edge Function Client Modules, Encrypted Credential Storage, Strava Branding and Deauthorization Session

### Community 51 - "Community 51"
Cohesion: 0.38
Nodes (7): Air Bike Workout, Black and White Documentary Fitness Style, CrossFit Gym Environment, Focused Athlete Exercising, Corey Young CrossFit Web Image, Intense Training Brand Mood, Observing Fitness Community

### Community 52 - "Community 52"
Cohesion: 0.52
Nodes (7): Barbell Back Squat Position, Bodybuilding Training Theme, Dark Gym Environment, Sven Mieke Bodybuilding Web Screenshot, Monochrome Fitness Photography, Loaded Weight Plate, Woman Strength Athlete

### Community 53 - "Community 53"
Cohesion: 0.33
Nodes (6): getFilteredCardioWorkouts(), getFilteredLiftWorkouts(), getFilteredWorkouts(), saveProfilePref(), setCalFilter(), _showProfileSaveStatus()

### Community 54 - "Community 54"
Cohesion: 0.53
Nodes (4): detectMediaType(), getCorsHeaders(), isPremiumSubscription(), jsonError()

### Community 55 - "Community 55"
Cohesion: 0.33
Nodes (6): Strength Analytics Gap, Athlete Data UX Principles, Marketing Site, Supabase Auth Redirect to App, Privacy-First Fitness Analytics App, WOD Analytics Redirect

### Community 56 - "Community 56"
Cohesion: 0.47
Nodes (6): Bodyweight Conditioning, Dark Athletic Web Visual, Marked Grid Floor Layout, Group Workout, Monochrome Training Photo, Alexandre Ricart Hybrid Web Screenshot

### Community 57 - "Community 57"
Cohesion: 0.4
Nodes (5): Account Deletion Flow, downloadAllUserData, Export and Delete Data Controls, GDPR Data Export Session, User Owns Fitness Data

### Community 58 - "Community 58"
Cohesion: 0.5
Nodes (4): executeAccountDeletion(), hideAppLoading(), hideDeleteAccountModal(), showAuthSection()

### Community 59 - "Community 59"
Cohesion: 0.5
Nodes (4): executeAccountDeletion(), hideAppLoading(), hideDeleteAccountModal(), showAuthSection()

### Community 62 - "Community 62"
Cohesion: 0.5
Nodes (4): Hyrox localStorage State, Cindy's Hyrox Mini App, Hyrox PLAN Constant, Hyrox YouTube Video Lookup

### Community 63 - "Community 63"
Cohesion: 0.67
Nodes (4): Barbell, Barbell App Icon, Orange Rounded Square Background, Weight Plates

### Community 64 - "Community 64"
Cohesion: 0.67
Nodes (4): Logo HD Image, Orange Rounded Square App Icon, Strength Training Branding, White Barbell Icon

### Community 69 - "Community 69"
Cohesion: 0.67
Nodes (3): Inline Event Handlers, Inline onclick XSS Risk, Inline Event Handler Removal

## Ambiguous Edges - Review These
- `Marketing Site` → `WOD Analytics Redirect`  [AMBIGUOUS]
  wods.html · relation: conceptually_related_to
- `upsertChart` → `Low-Risk Helper Modules`  [AMBIGUOUS]
  docs/frontend-refactor-plan.md · relation: conceptually_related_to

## Knowledge Gaps
- **111 isolated node(s):** `Vanilla JavaScript Rule`, `Supabase Deployment and Edge Function Rules`, `Required Main App Checks`, `Athlete Data UX Principles`, `Security Non-Negotiables` (+106 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **9 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **What is the exact relationship between `Marketing Site` and `WOD Analytics Redirect`?**
  _Edge tagged AMBIGUOUS (relation: conceptually_related_to) - confidence is low._
- **What is the exact relationship between `upsertChart` and `Low-Risk Helper Modules`?**
  _Edge tagged AMBIGUOUS (relation: conceptually_related_to) - confidence is low._
- **Why does `initApp` connect `Community 37` to `Community 40`, `Community 49`, `Community 50`, `Community 43`?**
  _High betweenness centrality (0.002) - this node is a cross-community bridge._
- **Why does `Main App Runtime Flow` connect `Community 43` to `Community 36`, `Community 37`?**
  _High betweenness centrality (0.001) - this node is a cross-community bridge._
- **Why does `Logged-In App Shell` connect `Community 37` to `Community 55`?**
  _High betweenness centrality (0.001) - this node is a cross-community bridge._
- **What connects `Vanilla JavaScript Rule`, `Supabase Deployment and Edge Function Rules`, `Required Main App Checks` to the rest of the system?**
  _111 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Community 0` be split into smaller, more focused modules?**
  _Cohesion score 0.05 - nodes in this community are weakly interconnected._