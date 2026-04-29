# Persist

Personal tooling for browsing my weekly Persist (Functional Bodybuilding) program PDFs and exporting them to Liftosaur.

Two pieces:

- `download_persist_pdfs.py` — fetches the weekly PDFs from the Shopify CDN.
- `persist_viewer.html` — a single-file local viewer that parses dropped PDFs, lets me browse any track / any week / any day, and exports a Liftoscript program I can paste into Liftosaur.

Everything stays on my machine. The viewer parses PDFs in-browser and caches the parsed data in IndexedDB.

## Quick start

```sh
# 1. Grab any new weeks since the last run
python3 download_persist_pdfs.py

# 2. Open the viewer
open persist_viewer.html

# 3. Drag the contents of persist_pdfs/ onto the drop zone (first time only)
```

After the first import, the parsed weeks live in the browser's IndexedDB for that file's `file://` origin. Subsequent opens are instant. Re-run the downloader weekly and drop just the new PDF into the running viewer — it merges into the cache.

## Downloader

URL pattern: `https://cdn.shopify.com/s/files/1/0864/4041/1457/files/persist-MMDDYY.pdf`

The script walks dates 7 days at a time, attempts each URL, and skips 404s. Defaults: start Jan 5, 2026, end today, output to `./persist_pdfs/`. Already-downloaded files are skipped, so re-running is idempotent.

```sh
python3 download_persist_pdfs.py                                  # defaults
python3 download_persist_pdfs.py --start 03/30/2026               # custom range
python3 download_persist_pdfs.py --out ~/Downloads/persist_pdfs   # custom dir
```

## Viewer

Open `persist_viewer.html` in any browser (no server, no install). Drop one or more `persist-MMDDYY.pdf` files on the drop zone and it parses them with pdf.js client-side.

What you get:

- A track dropdown for the eight Persist tracks (Pump Lift 3x/4x/5x, Pump Condition 3x/4x/5x, Perform, Minimalist).
- A week list down the left, sorted newest first.
- Day tabs Mon–Sun for the selected week. Arrow keys cycle days.
- Each day's sections (Daily Focus, Warmup, Strength Intensity 1/2, Strength Balance, Finisher, Cooldown) rendered as cards. Strength sections show a per-set table with reps and color-coded RPE; supersets render as a circuit. Prose sections are reflowed to fix the PDF's hard line wraps.
- A "▶ video" link on every exercise that opens a YouTube search in a new tab.
- Light/dark theme toggle (top-right). Defaults to system preference, persists once toggled.
- "Export to Liftosaur →" button that builds a Liftoscript program for the current week+track.

## Liftosaur export

The export targets Liftosaur's "Create Program from text" feature. Strength lifts come out as proper exercise lines:

```
# Week of Jan 12, 2026

## Monday Jan 12, 2026
Romanian Deadlift / 3x10 @9 0lb+ / 180s // tempo 20X1
Incline Prone DB Row / 3x10 @9 0lb+ / 120s // tempo 20X1
```

`0lb+` means Liftosaur asks me for the weight on the first set. Tempo notations (`20X1`, `22X1`, etc.) are inline `//` comments since Liftosaur doesn't model tempo natively. Conditioning sections (AMRAPs, GRINDER, chipper) become a `Conditioning / 1x1 0lb` placeholder with the workout breakdown above it as `///` notes. Active recovery / lesson days export as comments only.

To use: open Liftosaur → Programs → "+" → Create New Program → Create from text → paste.

The output is a starting scaffold — RPE-driven programs don't fit Liftosaur's progression model perfectly. I usually paste it, set actual weights for the first session, and tweak the placeholders.

## Folder layout

```
~/code/persist/
├── persist_viewer.html        # the viewer (open in browser)
├── download_persist_pdfs.py   # weekly downloader
├── persist_pdfs/              # downloaded PDFs (one per week)
└── README.md                  # this file
```

## Notes

- The viewer is one HTML file. pdf.js is loaded from a CDN; everything else is self-contained.
- Parsed PDF text is cached per-week in IndexedDB. **Clear** in the viewer wipes the cache, not the PDF files. The "Add PDFs" button merges new ones in.
- The IndexedDB origin is the `file://` path of `persist_viewer.html`. Moving the file invalidates the cache; just re-drop the PDFs.
- The PDF format has shifted at least once (date format, sentinel ordering). The parser handles both, but if a future PDF breaks, drop the failing file as a context hint and I'll patch the parser.
