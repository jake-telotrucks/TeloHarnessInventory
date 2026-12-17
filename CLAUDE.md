# TELO Harness Inventory: guide for Claude Code

TELO Harness Inventory is the harness connector inventory for TELO Trucks: every connector, contact, seal and plug, how many there are, and the bin each one lives in. People use it with barcode scanners at the harness bench. It is built like TELO Parts and TELO PM and hosted the same way, but it is smaller. Treat it as production software.

Its data is its own. Nothing is read from TELO Parts, its database or the Master Part Number List, and nothing is written to them.

## How the code is laid out
- **`server/server.js`**: the web server, sign-in (TELO email + team password, Google where Google allows it, access levels) and the API. No npm packages.
- **`server/lib/`**: `store.js` (local JSON store, `data/db.json`, atomic writes), `google.js` (checks a Google sign-in), `update.js` (Update now), `seed.js` + `seed-data.json` (the starting parts, loaded once into an empty store), `env.js`.
- **`web/`**: the app. Plain JavaScript, no framework or build step. `index.html`, `app.css`, and `js/*.js` loaded in order: `packlists.js` (the packing lists, data only), `core.js`, `labels.js`, `scan.js`, `views.js`, `main.js`.
- **`web/js/labels.js`** is TELO Parts' label maker, copied as it is, so both systems print the same labels and one scanner setup reads both. Don't change it here: if TELO Parts changes its labels, copy the section again.
- **`web/vendor/`**: JsBarcode and jsPDF, the same files TELO Parts uses. Never edit these.
- **`desktop/`**: the Windows and Mac app (Electron), TELO Parts' own with this app's names. It loads TELO Harness Inventory from the server; a new installer is only needed when `desktop/` changes. GitHub builds both installers (`.github/workflows/windows-app.yml`, `mac-app.yml`). `server/lib/downloads.js` serves the download page (`/download`) and what the apps check for updates.
- **`server/windows/`, `server/mac/`**: run as a service, back up, update from GitHub (the same scripts as TELO PM).

## How the app works
- State is one object, `S`. Each tab has a skeleton in `SKEL` (drawn once, so a box being typed in keeps its text) and a `renderX()` that fills it in. Call `render()` after changing state.
- Events are delegated: one click handler in `main.js` reads `data-act="…"`.
- **Every change is made by the server**, in `OPS` in `server.js` (`take`, `count`, `tobin`, `part`, `delpart`, `bins`, `bin`, `delbin`, `undo`). The page sends `op({ op, … })`; the server checks it, saves it with one Activity entry, and sends back what changed. A new kind of change is a new entry in `OPS` that ends in `commit(me, { kind, note, msg }, docs)`.
- **Activity and Undo**: each entry keeps what it replaced (`prevs`). Undo puts that back, only while nothing changed those parts or bins again (a part's `rev` is the id of its last change).
- **Parts** (`parts`): `pn` (the identifier, kept as typed), `qty`, `bin` (one bin, or none), `desc`, `maker`, `written` (how the maker writes the number), `counted` (false until someone sets the count). There are no box numbers.
- **Two spellings of one number are one part**: `967067-1` and `9670671` are compared with punctuation and leading zeros removed (`key` in `core.js`, `pnKey` in `server.js`). Keep the two functions the same.
- **Bins** (`bins`): a code shaped like TELO Parts' shelves and bins: letters, a number, an optional `.number` (`HB12`, `HB12.3`; `normLoc`). A bin code can't also be a part number, so a scan is never ambiguous.
- **Scan** (`scan.js`) works like TELO Parts: the scanner types into one box and presses Enter, `onScan` routes the code by mode (`SMODES`), a chime says whether it worked, and the big Undo takes back the last change made in that mode.
- **Pack by J#** shows each packing-list line with its bin and the quantity on hand. Packing does not change counts; Take parts does.
- **The PI Harness Master Doc** (`server/lib/master.js`, `syncMaster` in `server.js`): the harness BOMs in a Google Sheet, read every few minutes as an .xlsx export (no packages; the sheet is "anyone with the link"). Only `BOM - …` tabs. It is kept in the store's `meta.master` and sent with the state; the page links each part to its entries by number or by a number in Notes (`docsOf` in `core.js`). A sync only ever **adds** parts the app doesn't have (at 0, not counted). It never changes quantities, bins or details of parts already here, and never removes a part. `meta.masterSkip` keeps parts removed on purpose from coming back. Test: `scripts/test-master.js`.
- **"Clear the inventory" means quantities, never parts.** Jake's rule (17 Dec 2026): clearing inventory sets every part's `qty` to 0 and `counted` to false. Every part number stays, with its description, maker, type and bin. Never delete parts, bins or Activity for it. Use `scripts/clear-quantities.js` (server stopped first; see the comment at its top): it backs up `db.json` and writes one undoable Activity entry (`kind: 'clear'`).
- Access levels: admin / edit / view / off, kept in the store (`private`). `ADMIN_EMAILS` are always admins.
- Every write needs the `x-telo: 1` header (CSRF).

## Before you push
The repository is **github.com/jake-telotrucks/TeloHarnessInventory** (private). The live folder on the host PC (`C:\TELO\harness-live`) is a clone of `main` that fetches with a read-only deploy key (`C:\TELO\deploy\telo_harness_key`), set up once by `server\windows\setup-github.bat`. On the host PC, `C:\TELO\telo-harness` is a working copy that pushes as jake-telotrucks. **To push from a session that can't reach GitHub:** write a git bundle of `main` (`git bundle create telo-harness.bundle HEAD main`) to `C:\TELO\telo-harness.bundle`; the "TELO Harness push" task (every minute, as Jake, `C:\TELO\push-telo-harness.ps1`, set up by `setup-auto-push.bat`) pushes it within a minute, never forced, and logs to `C:\TELO\push-telo-harness.log`. Auto-update then puts it live. Don't click things on the host PC to push. New desktop installers reach the download page by themselves: GitHub builds them into the release `app-v<version>` and `server\windows\fetch-installers.ps1` (started by the same task) downloads them into `downloads\`. To ship a desktop change, bump `desktop/package.json`'s version.
**Everything pushed to `main` goes live** on the host PC within about 2 minutes (`server/windows/auto-update.ps1` pulls, checks, tests, backs up and restarts; if a step fails, the old version stays live). So always run:
```
npm run check
npm test
```
Never commit `.env`, the Google client files, `data/`, `logs/` or `downloads/` (they're in `.gitignore`).

## Writing style
Plain, short sentences in everything people read (UI text, READMEs, comments). Match the existing code: dense one-line functions, a comment above each section saying what it's for. Use the CSS variables (`--ink`, `--panel`, `--forest`…), not hard-coded colours, and test narrow widths and dark mode.
