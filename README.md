# TELO Harness Inventory

The harness connector inventory for TELO Trucks: every connector, contact, seal and plug, **how many there are**, and **the bin each one lives in**. Built like TELO Parts and TELO PM and hosted the same way, but smaller.

- **Home**: one search box for a part number, a bin or a J number, the totals, and what still needs doing (parts without a bin, counts not confirmed, parts that are out).
- **Find**: every part with its quantity and bin. Type or scan to look one up; tap it to change its count or bin.
- **Bins**: make bins (one, or a run such as HB 1 to HB 24), name them, see what is in each.
- **Scan**: the same scanning as TELO Parts. The scanner types into one big box and presses Enter. Six modes: Look up, Take parts, Fix counts, Part to bin, New part, Create bins. A chime says whether a scan worked, and Undo takes back the last one.
- **Pack by J#**: type a J number to see what to pack, with each line's bin and the quantity on hand.
- **Labels**: the same labels TELO Parts prints (Code 128, 2 × 1 in and three other sizes), as a print job, a PDF or ZPL. A part label holds the part number; a bin label holds the bin code.
- **Activity**: every change, who made it, and Undo.
- **Settings**: screen size and theme, scanner setup, people and access (admins), app version and Update now (admins).
- **Desktop app**: TELO Harness Inventory as its own app for Windows and Mac, from the download page (`/download`).

The data is this app's own. Nothing is read from TELO Parts, its database or the Master Part Number List, and nothing is written to them.

Plain Node.js with no packages to install. Data lives in `data/db.json`.

## Try it

```bash
npm run demo
```

This opens http://localhost:8100 and lets you sign in with any name. `npm start` runs it for real.

## Where the parts come from

The first time the server starts with no data, it loads the 233 part numbers from the Harness Inventory sheet (read 8 Dec 2026), kept in `server/lib/seed-data.json`. Three things to know:

1. **Box numbers are not kept.** A part that sat in several boxes is one part now, with the pieces added up.
2. **No part has a bin yet.** Make the bins, print their labels, then put parts in with Scan → Part to bin.
3. **No count is confirmed.** The sheet listed bags and reels, not single pieces, so every part shows **Not counted** until someone sets its count (Scan → Fix counts, or the part's own window).

After that first load, parts are added in the app (Scan → New part). The seed file is not read again.

### The PI Harness Master Doc
The harness BOMs live in the Google Sheet **PI Harness Master Doc** (`MASTER_SHEET_ID` in `.env`). The server reads it soon after it starts and then every `MASTER_SYNC_MINUTES` (default 5). It never writes to it.

- Only the tabs named **BOM - …** are read (one per harness): Part Number, Manufacturer, Description, Type, Connector #, Quantity, Cost Per, Status and Notes.
- Each part shows the sheet's details in its window: maker, description, cost, order status, where it is bought, and each harness and J# that uses it, with how many a truck takes.
- A sheet part matches a part here by its number, or by the number in Notes that it is bought as (a Digi-Key number, say). A part on a BOM that isn't here yet is added at 0 and **Not counted**, with one Activity entry. Rows with no real part number yet (TBD, Telo-Supplied, Pigtail Provided) are listed on the More tab and skipped.
- Nothing else changes: quantities and bins are only ever changed in this app, and a part that leaves the sheet stays here. A part removed here on purpose is not added back.
- The sheet is read as "anyone with the link", so no Google key is needed. If that sharing is turned off, the More tab says so and the last details read stay.
- More → PI Harness Master Doc shows when it was last read. Admins can press **Read it now**. The last read is also in `logs\master-sync.txt`.

The packing lists are in `web/js/packlists.js` (from Telo Harness Packing Lists, 10 Nov 2026). They are reference data: change them there and push.

## Running on the host PC (Windows)
Built the same way as TELO Parts and TELO PM, and it can run on the same PC (TELO Parts uses port 8080, TELO PM 8090, TELO Harness Inventory 8100).
1. Install Node.js 20 or newer and Git (already there if TELO Parts runs on this PC).
2. Clone this repository into a folder used only for the live site, for example `C:\TELO\harness-live`, and never edit it by hand.
3. Copy `.env.example` to `.env`. Set `TEAM_PASSWORD` and `ADMIN_EMAILS`.
4. Double-click `server\windows\setup.bat` and approve the administrator prompt (it checks the app, then runs the next command for you and waits for the server to answer). Or, as Administrator, from that folder: `powershell -ExecutionPolicy Bypass -File server\windows\install-service.ps1`. TELO Harness Inventory now starts with the PC, restarts if it stops, opens its firewall port, and backs up `data\db.json` every night at 2:00 (to `data\backups`, newest 30 kept).

People then open `http://<the PC's name or address>:8100`.

To run it in a window instead: `server\windows\start.bat`. On a Mac host: `server/mac/install-service.command`. To stop it starting by itself: `server\windows\uninstall-service.ps1`.

## Sign-in
- **TELO email + team password** (as TELO Parts): anyone with an `@telotrucks.com` address and the password in `.env` (`TEAM_PASSWORD`). A sign-in lasts 30 days on that device. This is what works at the office-network address.
- **Google sign-in** (optional): Google only returns a sign-in to `http://localhost` or to an `https` address, never to a plain office-network address. So it works on the host PC's own screen, and at an https address if the app is given one:
  1. In https://console.cloud.google.com, make a project for this app (or use an existing TELO one). OAuth consent screen: user type **Internal**.
  2. **Credentials → Create credentials → OAuth client ID**, type **Desktop app**. Save its JSON here as `google-oauth-client.json` and set `GOOGLE_OAUTH_CLIENT_FILE=google-oauth-client.json`.
  3. For an https address: a second client of type **Web application** with the redirect URI `<APP_URL>/auth/callback`, saved as `google-oauth-web-client.json`, with `GOOGLE_OAUTH_WEB_CLIENT_FILE` and `APP_URL` set.
  4. Restart the server. The sign-in page shows **Sign in with Google** wherever Google allows it.
- **Access** (Settings → People, admins only): Admin, Can change, View only, Off. Everyone who signs in can change counts and bins unless set otherwise. `ADMIN_EMAILS` are always admins.

## Updates from GitHub
The same system as TELO Parts and TELO PM: **everything pushed to `main` goes live** within about 2 minutes. Run `npm run check` and `npm test` before pushing.

**Automatically (Windows):** double-click `server\windows\setup-github.bat` and approve the prompt. It makes a read-only deploy key (`C:\TELO\deploy\telo_harness_key`), waits until its `.pub` is added on GitHub under the repository's **Settings → Deploy keys** (write access off), makes the live folder a clone of `main` and turns on auto-update. Log: `logs\setup-github.log`. By hand, the same steps are:
1. Give the live clone a read-only **deploy key**: create an SSH key, add its `.pub` file on GitHub under the repository's **Settings → Deploy keys** (leave "Allow write access" off), and point the clone at it:
   `git remote set-url origin git@github.com:jake-telotrucks/TeloHarnessInventory.git` and `git config core.sshCommand "ssh -i C:/TELO/deploy/telo_harness_key -o UserKnownHostsFile=C:/TELO/deploy/known_hosts -o StrictHostKeyChecking=accept-new"`
2. As Administrator, from the live folder: `powershell -ExecutionPolicy Bypass -File server\windows\install-auto-update.ps1`

Every 2 minutes it makes sure TELO Harness Inventory is running, then checks `main`. A new commit is pulled, syntax-checked and tested, the data is backed up (at most once an hour), and TELO Harness Inventory is asked to save and stop, then restarted. If any step fails, or the update stops halfway, the last good version is put back. What happened is written to `logs\auto-update.log`. To turn it off: `Unregister-ScheduledTask -TaskName 'TELO Harness auto-update' -Confirm:$false`.

**From the app:** admins open **Settings → App version**. It shows the version running, anything newer waiting on GitHub, the update history, and **Update now**, which starts the same update straight away. Open pages notice a new version by themselves and offer a reload.

**By hand:** `server\windows\update.ps1` as Administrator (Mac: `server/mac/update.command`).

## Desktop apps (Windows and Mac)
The same kind of app as TELO Parts': a window onto this server, with its own icon. It finds the host PC by itself, people sign in as they do in the browser, and a push to `main` updates it too. A new installer is only needed when `desktop/` changes.

1. Push to GitHub. The **Windows app** and **Mac app** workflows build `TELO-Harness-Setup-<version>.exe` and `TELO-Harness-<version>.dmg` and put them on the repository's **Releases** page.
2. Copy both files into `downloads\` in the live folder on the host PC (for the Mac file from GitHub, also make an empty `TELO-Harness-<version>.dmg.adhoc` next to it).
3. People open `http://<the PC>:8100/download` and install. Later versions reach the Windows app by themselves; the Mac app says when one is waiting.

See `desktop/README.md` for signing the Mac app with TELO's Developer ID, building on your own machine, and how the app finds the server.

**Updates, like any app:** change `desktop/` (and its `version`), push, and the rest happens by itself. GitHub builds both installers into the release `app-v<version>`; the host PC's `server\windows\fetch-installers.ps1` (run by the "TELO Harness push" task as Jake, at most every 5 minutes, with this PC's GitHub sign-in) downloads them into `downloads\` after checking GitHub's sha256; the installed apps find the new version when they open and every 6 hours. Windows installs it on the next restart; a Mac shows where to download it. Log: `logs\fetch-installers.log`.

## Scanners and labels
Any USB or Bluetooth scanner in keyboard mode works, with no driver, the same as for TELO Parts. For a Zebra DS2208 or DS2278, scan the "Add an Enter key" barcode from its Quick Start Guide. Scans without Enter are caught too.

- A **part label** holds the part number exactly as the app stores it. A maker's own barcode works as well when it holds the same number written another way: `967067-1` and `9670671` are the same part here.
- A **bin label** holds the bin code. Bin codes are letters and a number, like `HB12` or `HB12.3`, the same shape as TELO Parts' shelves and bins. A bin code can't also be a part number, so a scan is never ambiguous.
- Use different letters from TELO Parts' shelves for these bins, so nobody mixes up the two systems' labels. The two apps don't share data: a TELO Parts label means nothing here unless the same code was made here.


**Digi-Key and Mouser bags.** Scan the 2D code on the bag label in any mode or search box: the app reads the maker's part number (the `1P` field) and uses that part, or the Digi-Key number (`P`) if only that is a part here. The result shows the bag's quantity. In New part, a new part starts with the bag's quantity. Scanners in keyboard mode send the separators inside the code in different ways (Ctrl+], Alt codes, or none); all of them work (`web/js/bags.js`, checked by `scripts/test-bags.js`).

**Saving.** Pieces and bins save by themselves: in New part and Fix counts a moment after typing stops, at once when a bin is scanned or picked, and in the part window on Enter or leaving the box. Anything typed is also saved when the panel or window is closed, another part is scanned, the mode or tab changes, or the app is closed. Undo takes any of it back.

## Data and backups
Everything is in `data/db.json`: parts, bins, people, and Activity (the newest 5,000 entries). Backups go to `data/backups` nightly and before each update. To restore: stop the server, copy a `db-*.json` back to `data/db.json`, start it again. If `db.json` can't be read at start, the newest good backup is loaded instead.

### Clearing the inventory
Clearing the inventory sets every quantity to 0 and marks each part "Not counted". It never removes parts: every part number stays, with its details and its bin. On the host PC:
1. Stop the server: create an empty file named `stop-now` in `data\` (the server saves and stops within a second).
2. `node scripts\clear-quantities.js --by you@telotrucks.com`. It copies `db.json` to `data\backups\db-before-clear-<date>-<time>.json` first.
3. Start the server: double-click `server\windows\setup.bat` and approve the prompt.

Activity shows one "Cleared" entry. Undo on it puts every quantity back, as long as no part was changed since.

## Files

| Path | What it is |
|---|---|
| `server/server.js` | Web server, sign-in, and every change (`OPS`) with its Activity entry |
| `server/lib/store.js` | Local JSON store, with safe writes |
| `server/lib/seed.js`, `seed-data.json` | The starting parts, loaded once |
| `server/lib/google.js` | Checks a Google sign-in (no Google packages needed) |
| `server/lib/update.js` | Update now: the version running and what's waiting on GitHub |
| `server/lib/master.js` | Reads the PI Harness Master Doc (the .xlsx export, no packages needed) |
| `web/` | The app: `index.html`, `app.css`, `js/*` |
| `web/js/labels.js`, `web/vendor/` | TELO Parts' label maker and its barcode and PDF libraries, copied as they are |
| `web/js/packlists.js` | The packing lists |
| `server/lib/downloads.js`, `web/download.html`, `web/download/` | The download page (TELO Parts' page, with its pictures) and the installers in `downloads/` |
| `desktop/` | The Windows and Mac desktop app (Electron) |
| `.github/workflows/` | Build the Windows and Mac installers on GitHub |
| `server/windows/`, `server/mac/` | Run as a service, back up, update from GitHub |
| `scripts/backup.js` | Backs up `data/db.json` (newest 30 kept) |
| `scripts/clear-quantities.js` | Clears the inventory: every quantity to 0, parts kept (server stopped first) |
| `scripts/test-data.js`, `test-smoke.js`, `test-master.js` | Checks the shipped data; starts a real server on throwaway data and walks every kind of change; checks reading the master doc from a small test sheet |

`npm run check` syntax-checks everything. `npm test` runs the three tests.
