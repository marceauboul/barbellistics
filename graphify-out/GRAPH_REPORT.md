# Graph Report - .  (2026-05-03)

## Corpus Check
- Large corpus: 82 files · ~588,359 words. Semantic extraction will be expensive (many Claude tokens). Consider running on a subfolder, or use --no-semantic to run AST-only.

## Summary
- 780 nodes · 1645 edges · 49 communities detected
- Extraction: 95% EXTRACTED · 5% INFERRED · 0% AMBIGUOUS · INFERRED: 77 edges (avg confidence: 0.82)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- [[_COMMUNITY_App Core Functions|App Core Functions]]
- [[_COMMUNITY_Settings And Sync|Settings And Sync]]
- [[_COMMUNITY_Workout Cards|Workout Cards]]
- [[_COMMUNITY_WOD Pages|WOD Pages]]
- [[_COMMUNITY_External Sync|External Sync]]
- [[_COMMUNITY_Chart Dates|Chart Dates]]
- [[_COMMUNITY_Manual Logging|Manual Logging]]
- [[_COMMUNITY_Theme Periods|Theme Periods]]
- [[_COMMUNITY_Supabase Functions|Supabase Functions]]
- [[_COMMUNITY_Comparison Filters|Comparison Filters]]
- [[_COMMUNITY_Rep Charts|Rep Charts]]
- [[_COMMUNITY_PR Records UI|PR Records UI]]
- [[_COMMUNITY_Analytics Cards|Analytics Cards]]
- [[_COMMUNITY_Main Dashboard|Main Dashboard]]
- [[_COMMUNITY_Strength Standards|Strength Standards]]
- [[_COMMUNITY_Settings Formulas|Settings Formulas]]
- [[_COMMUNITY_Hybrid Training UI|Hybrid Training UI]]
- [[_COMMUNITY_Data Sources Settings|Data Sources Settings]]
- [[_COMMUNITY_Workout List Code|Workout List Code]]
- [[_COMMUNITY_Period Comparison|Period Comparison]]
- [[_COMMUNITY_Workout List UI|Workout List UI]]
- [[_COMMUNITY_Muscle Charts|Muscle Charts]]
- [[_COMMUNITY_Strength Progress UI|Strength Progress UI]]
- [[_COMMUNITY_Workout Details UI|Workout Details UI]]
- [[_COMMUNITY_Exercise History|Exercise History]]
- [[_COMMUNITY_Architecture Rules|Architecture Rules]]
- [[_COMMUNITY_Refactor Plan|Refactor Plan]]
- [[_COMMUNITY_Security Controls|Security Controls]]
- [[_COMMUNITY_Powerlifting Imagery|Powerlifting Imagery]]
- [[_COMMUNITY_Dark Mode UI|Dark Mode UI]]
- [[_COMMUNITY_WOD Charting|WOD Charting]]
- [[_COMMUNITY_PWA Shell|PWA Shell]]
- [[_COMMUNITY_Founder Lifting Image|Founder Lifting Image]]
- [[_COMMUNITY_Billing And OAuth|Billing And OAuth]]
- [[_COMMUNITY_CrossFit Imagery|CrossFit Imagery]]
- [[_COMMUNITY_Bodybuilding Imagery|Bodybuilding Imagery]]
- [[_COMMUNITY_Cardio Rendering|Cardio Rendering]]
- [[_COMMUNITY_Resend Helpers|Resend Helpers]]
- [[_COMMUNITY_Marketing Positioning|Marketing Positioning]]
- [[_COMMUNITY_Cloud Data Layer|Cloud Data Layer]]
- [[_COMMUNITY_Hybrid Training Image|Hybrid Training Image]]
- [[_COMMUNITY_Secret Boundary|Secret Boundary]]
- [[_COMMUNITY_Hyrox Mini App|Hyrox Mini App]]
- [[_COMMUNITY_SVG App Icon|SVG App Icon]]
- [[_COMMUNITY_Logo Assets|Logo Assets]]
- [[_COMMUNITY_Inline Handler Risk|Inline Handler Risk]]
- [[_COMMUNITY_Premium Tabs|Premium Tabs]]
- [[_COMMUNITY_Audit Plan|Audit Plan]]
- [[_COMMUNITY_Empty Image|Empty Image]]

## God Nodes (most connected - your core abstractions)
1. `getFilteredWorkouts()` - 31 edges
2. `initApp()` - 31 edges
3. `refreshAllCharts()` - 26 edges
4. `dispUnit()` - 25 edges
5. `showDashboard()` - 23 edges
6. `cv()` - 22 edges
7. `upsertChart()` - 19 edges
8. `switchTab()` - 19 edges
9. `initWodPage` - 18 edges
10. `renderStrengthStandards()` - 17 edges

## Surprising Connections (you probably didn't know these)
- `Effort Scoring` --conceptually_related_to--> `buildAllWorkouts`  [INFERRED]
  README.md → app.js
- `Low-Risk Helper Modules` --conceptually_related_to--> `upsertChart`  [AMBIGUOUS]
  docs/frontend-refactor-plan.md → app.js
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

## Communities (57 total, 4 thin omitted)

### Community 0 - "App Core Functions"
Cohesion: 0.04
Nodes (40): _buildFeedbackHref(), _buildWhiteboardSection(), dismissProTeaser(), executeAccountDeletion(), _getActiveTab(), _getAttachCandidates(), gotoMonth(), gotoWeek() (+32 more)

### Community 1 - "Settings And Sync"
Cohesion: 0.08
Nodes (53): apply1RMFormulaSetting(), _applyAutoReloadBtns(), applyHiitLabel(), applyHybridTabSetting(), buildAllWorkouts(), clearAllCloudData(), clearAllSampleData(), clearDemoAndConnect() (+45 more)

### Community 2 - "Workout Cards"
Cohesion: 0.08
Nodes (48): activityIcon(), ageBandFromAge(), applyBodyweightDisplay(), _buildEffortCard(), _buildStravaBody(), _buildWDLifting(), _buildWDStrava(), _buildWorkoutCard() (+40 more)

### Community 3 - "WOD Pages"
Cohesion: 0.12
Nodes (36): Annie WOD Analysis Page, Badger Mark Carter Memorial Story, Badger WOD Analysis Page, Cindy WOD Analysis Page, Diane WOD Analysis Page, DT Timothy Davis Memorial Story, DT WOD Analysis Page, Elizabeth WOD Analysis Page (+28 more)

### Community 4 - "External Sync"
Cohesion: 0.08
Nodes (34): _applyAutoPushBtns(), autoPushNewToStrava(), connectAPI(), connectStrava(), dismissActivityBar(), fetchStravaActivities(), friendlySyncError(), _gabEnsureEl() (+26 more)

### Community 5 - "Chart Dates"
Cohesion: 0.2
Nodes (30): _animateGoalBars(), cv(), destroyChart(), fmtMonthLabel(), generateMonthKeys(), generateWeekKeys(), getPeriodBounds(), getWeekKey() (+22 more)

### Community 6 - "Manual Logging"
Cohesion: 0.09
Nodes (27): _attachToWorkout(), closeLogWorkout(), _collectWbExercises(), _defaultManualName(), _fillWdNavPreview(), getMuscleGroup(), guessGroup(), loadData() (+19 more)

### Community 7 - "Theme Periods"
Cohesion: 0.16
Nodes (25): applyCustomRange(), applyTheme(), closePeriodMore(), _closePeriodMoreOutside(), fmtDate(), invalidateRenderCache(), refreshAllCharts(), save1RMFormula() (+17 more)

### Community 8 - "Supabase Functions"
Cohesion: 0.14
Nodes (25): Subscriptions Table, Anthropic Messages API, Delete Account Edge Function, Hevy API, Connected Services Table, User Preferences Table, Workouts Table, Liftosaur API (+17 more)

### Community 9 - "Comparison Filters"
Cohesion: 0.14
Nodes (22): computeCumulativeMetrics(), getFilteredCardioWorkouts(), getFilteredLiftWorkouts(), getFilteredWorkouts(), getPeriodRange(), getPeriodStart(), getPreviousPeriodRange(), _initExerciseCombo() (+14 more)

### Community 10 - "Rep Charts"
Cohesion: 0.13
Nodes (22): Two Column Analysis Card Layout, Barbellistics Analytics Dashboard, Workout Date Timeline, 16+ Endurance Rep Range, 7-10 Hypertrophy Rep Range, Light Theme Top Navigation, Period Filter Control, 1-3 Power Rep Range (+14 more)

### Community 11 - "PR Records UI"
Cohesion: 0.12
Nodes (22): All-Time Strength Records Panel, Average E1RM Change +116.7 Percent Metric, Barbellistics Header, Bench Press Declining Record Row, Deadlift Record Row, Exercise Record Rows, 57 Exercises Tracked Metric, Front Squat Declining Record Row (+14 more)

### Community 12 - "Analytics Cards"
Cohesion: 0.16
Nodes (18): Barbellistics Analytics Dashboard, Core Category Small Share, Workout Density Efficiency Explanation, Legs Share 18 Percent, Monthly Volume By Muscle Group Chart, More Period Dropdown, Multi Card Chart Layout, Muscle Balance Health Explanation (+10 more)

### Community 13 - "Main Dashboard"
Cohesion: 0.2
Nodes (18): Average Duration 51 Minutes Per Session, Average Effort 57, Average 4.2 Activities Per Week, Barbellistics Fitness Analytics App, Calendar Color Legend For Lifting Cardio Crossfit Mixed, Card Based Analytics Layout, Monthly Volume Chart In Pounds Lifted, Overview Tab (+10 more)

### Community 14 - "Strength Standards"
Cohesion: 0.19
Nodes (17): Back Squat Standard 375 lb Intermediate, Barbell Row Standard 241 lb Intermediate, Bench Press Standard 278 lb Intermediate, Exercise Standards Card Grid, Deadlift Standard 465 lb Intermediate, Front Squat Standard 305 lb Intermediate, Hip Thrust Standard 327 lb Novice, Incline Bench Press Standard 240 lb Intermediate (+9 more)

### Community 15 - "Settings Formulas"
Cohesion: 0.2
Nodes (16): 1RM Estimation Formula, Alternative 1RM Formulas, Bodyweight Exercise Multipliers, Bodyweight Input, Bodyweight Volume, Card-Based Settings Layout, Crossfit Label Value, Epley Formula (+8 more)

### Community 16 - "Hybrid Training UI"
Cohesion: 0.16
Nodes (15): Analytics Navigation Tabs, Barbellistics Brand Header, Cardio Dominant Training Split, Cardio Sessions Metric, CrossFit HIIT Sessions Metric, Hybrid Training View, Modality Color System, Overall Summary Cards (+7 more)

### Community 17 - "Data Sources Settings"
Cohesion: 0.17
Nodes (15): Auto Reload On Open Setting, Data Management Tab, Data Sources Tab, Hevy API Integration, Liftosaur API Integration, Liftosaur Connected Status With 200 Workouts Synced, Top Period Navigation With 1 Year Selected, Preferences Tab (+7 more)

### Community 18 - "Workout List Code"
Cohesion: 0.15
Nodes (14): _appendWorkoutPage(), _clearWorkoutHash(), closeWorkoutDetail(), filterWorkoutsList(), handleSearchKey(), hideSearchSuggestions(), _renderFilteredWorkouts(), _renderSearchTags() (+6 more)

### Community 19 - "Period Comparison"
Cohesion: 0.25
Nodes (14): Body Part Filter Chips, Cumulative Volume Comparison Chart, Current Period Line, Duration Metric Card, Effort Metric Card, Exercise Dropdown Filter, Period vs Period Dashboard, Previous Period Line (+6 more)

### Community 20 - "Workout List UI"
Cohesion: 0.21
Nodes (14): Workout Activity List, All Workouts Tab, Barbellistics Fitness Analytics Dashboard, Cardio Workout Row, Search And Activity Filters, Performance Score Ring, Period Selector, List Workouts Screenshot (+6 more)

### Community 21 - "Muscle Charts"
Cohesion: 0.18
Nodes (12): _applyMuscleMetric(), _applyTopExMetric(), _applyWeeklyVolMetric(), effectiveSetWeight(), _fwKey(), getMuscleGroupVolume(), renderMuscleChart(), renderTopExercises() (+4 more)

### Community 22 - "Strength Progress UI"
Cohesion: 0.24
Nodes (12): Barbellistics header with fitness analytics tagline and period controls, Squat estimated 1RM chart shows fluctuating strength history from late 2022 to late 2025 with peaks near 375 lb and several sharp low outliers in 2025, Dashboard design uses light background, white rounded cards, muted blue-gray labels, and orange active accents, Estimated 1RM metric selected for charting strength progress in pounds, Exercise selector set to Squat (50x) with quick filter chips for Pull Up, Squat, Bench Press, Push Up, and Bent Over Row, Progress navigation tabs with Strength Progress selected, Period segmented control with This week selected and options through 1 year plus More, Barbellistics progress tab screenshot showing strength analytics (+4 more)

### Community 23 - "Workout Details UI"
Cohesion: 0.23
Nodes (12): All Workouts Tab, Barbellistics Analytics App, Exercise Breakdown Table, Expanded Workout Detail Card, High Effort Score, Liftosaur Data Source, Period Selector, Workout Details Screenshot (+4 more)

### Community 24 - "Exercise History"
Cohesion: 0.22
Nodes (11): _buildComboList(), chartOpts(), _getExAllSets(), getExerciseHistory(), getExerciseList(), getFilteredExerciseHistory(), gotoStrengthProgress(), populateProgressSelect() (+3 more)

### Community 25 - "Architecture Rules"
Cohesion: 0.18
Nodes (11): Main App Scope, Required Main App Checks, Workout Merge Model, Main App Runtime Flow, Evergreen Main App Memory, Workout Merge and Classification Notes, Local Validation Checklist, Persist Viewer IndexedDB Cache (+3 more)

### Community 26 - "Refactor Plan"
Cohesion: 0.18
Nodes (11): Vanilla JavaScript Rule, Chart.js and Supabase Browser Assets, allWorkouts Canonical List, buildAllWorkouts, showDashboard, upsertChart, Safe Change Strategy, Low-Risk Helper Modules (+3 more)

### Community 27 - "Security Controls"
Cohesion: 0.2
Nodes (10): Account Deletion Flow, downloadAllUserData, Security Non-Negotiables, Google Tag Manager on Marketing Pages, Privacy Page Redirects to Security Page, Export and Delete Data Controls, Privacy Data and Security Policy, Marketing Tracking Boundary (+2 more)

### Community 28 - "Powerlifting Imagery"
Cohesion: 0.39
Nodes (9): Racked Barbell, Bench Press Setup, Black And White Gritty Photography Style, Alora Griffiths Powerlifters Web Image, Power Rack Uprights, Powerlifting Athlete, Strength Built Through Ritual Text, Strength Training Context (+1 more)

### Community 29 - "Dark Mode UI"
Cohesion: 0.28
Nodes (9): Barbellistics Analytics Dashboard, Overview Tab, Period Filter Set To 1 Year, Dark Mode Screenshot, Overview Summary Metrics, Dark Theme Toggle, Training Split Visualization, Training Type Legend (+1 more)

### Community 30 - "WOD Charting"
Cohesion: 0.43
Nodes (6): computeAnalytics(), escapeHtml(), getExerciseVolume(), renderAllCharts(), renderGauge(), renderTimeline()

### Community 31 - "PWA Shell"
Cohesion: 0.32
Nodes (8): Logged-In App Shell, Workout Detail Overlay, initApp, Robots Indexing Policy, Mobile PWA Polish Session, Cache-First Static Asset Strategy, Network-First HTML and API Strategy, Service Worker Cache

### Community 32 - "Founder Lifting Image"
Cohesion: 0.29
Nodes (8): Indoor Weightlifting Competition Setting, Founder2 Image, Olympic Weightlifting, Overhead Barbell Lift, Selective Color Sports Photography Style, Spectators Watching Athlete, Supra Bumper Plates, Weightlifter Holding Barbell Overhead

### Community 33 - "Billing And OAuth"
Cohesion: 0.29
Nodes (7): Supabase Deployment and Edge Function Rules, Strava OAuth Flow, Stripe Checkout Flow, Supabase Edge Functions, OAuth CSRF Fix Recommendation, Pricing Plan Selection, Subscription Terms

### Community 34 - "CrossFit Imagery"
Cohesion: 0.38
Nodes (7): Air Bike Workout, Black and White Documentary Fitness Style, CrossFit Gym Environment, Focused Athlete Exercising, Corey Young CrossFit Web Image, Intense Training Brand Mood, Observing Fitness Community

### Community 35 - "Bodybuilding Imagery"
Cohesion: 0.52
Nodes (7): Barbell Back Squat Position, Bodybuilding Training Theme, Dark Gym Environment, Sven Mieke Bodybuilding Web Screenshot, Monochrome Fitness Photography, Loaded Weight Plate, Woman Strength Athlete

### Community 36 - "Cardio Rendering"
Cohesion: 0.33
Nodes (6): getFilteredHiitActivities(), getFilteredStravaActivities(), renderCardioStats(), renderCardioTab(), renderCrossfitSection(), renderCrossfitStats()

### Community 38 - "Marketing Positioning"
Cohesion: 0.33
Nodes (6): Strength Analytics Gap, Athlete Data UX Principles, Marketing Site, Supabase Auth Redirect to App, Privacy-First Fitness Analytics App, WOD Analytics Redirect

### Community 39 - "Cloud Data Layer"
Cohesion: 0.33
Nodes (6): loadWorkoutsFromCloud, syncWorkoutsToCloud, Supabase Data Model, Scalability and Data Layer Plan, Supabase and Edge Function Client Modules, Row-Level Security

### Community 40 - "Hybrid Training Image"
Cohesion: 0.47
Nodes (6): Bodyweight Conditioning, Dark Athletic Web Visual, Marked Grid Floor Layout, Group Workout, Monochrome Training Photo, Alexandre Ricart Hybrid Web Screenshot

### Community 42 - "Secret Boundary"
Cohesion: 0.4
Nodes (5): Supabase Browser Client, syncStravaActivities, Browser Backend Secret Boundary, Encrypted Credential Storage, Strava Branding and Deauthorization Session

### Community 43 - "Hyrox Mini App"
Cohesion: 0.5
Nodes (4): Hyrox localStorage State, Cindy's Hyrox Mini App, Hyrox PLAN Constant, Hyrox YouTube Video Lookup

### Community 44 - "SVG App Icon"
Cohesion: 0.67
Nodes (4): Barbell, Barbell App Icon, Orange Rounded Square Background, Weight Plates

### Community 45 - "Logo Assets"
Cohesion: 0.67
Nodes (4): Logo HD Image, Orange Rounded Square App Icon, Strength Training Branding, White Barbell Icon

### Community 48 - "Inline Handler Risk"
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
- **4 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **What is the exact relationship between `Marketing Site` and `WOD Analytics Redirect`?**
  _Edge tagged AMBIGUOUS (relation: conceptually_related_to) - confidence is low._
- **What is the exact relationship between `upsertChart` and `Low-Risk Helper Modules`?**
  _Edge tagged AMBIGUOUS (relation: conceptually_related_to) - confidence is low._
- **Why does `initApp` connect `PWA Shell` to `Billing And OAuth`, `Cloud Data Layer`, `Secret Boundary`, `Architecture Rules`, `Refactor Plan`?**
  _High betweenness centrality (0.004) - this node is a cross-community bridge._
- **Why does `Main App Runtime Flow` connect `Architecture Rules` to `PWA Shell`?**
  _High betweenness centrality (0.002) - this node is a cross-community bridge._
- **Why does `Privacy Data and Security Policy` connect `Security Controls` to `Secret Boundary`, `Cloud Data Layer`?**
  _High betweenness centrality (0.002) - this node is a cross-community bridge._
- **What connects `Vanilla JavaScript Rule`, `Supabase Deployment and Edge Function Rules`, `Required Main App Checks` to the rest of the system?**
  _111 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `App Core Functions` be split into smaller, more focused modules?**
  _Cohesion score 0.04 - nodes in this community are weakly interconnected._