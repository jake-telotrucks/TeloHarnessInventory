# TELO Harness Inventory app (Windows and Mac)

Built the same way as the TELO Parts app. The app is a window onto the TELO Harness Inventory server on the host PC. It contains no copy of TELO Harness Inventory: it loads the screens from the server, so **an update to the server updates everyone's app too**. A new installer is only needed when something in this `desktop/` folder changes.

```
TELO Harness Inventory app (Windows / Mac)
        │  office network or VPN, http://<host PC>:8100
        ▼
TELO Harness Inventory server (host PC) ── data/db.json, downloads/ (the installers)
```

## Finding the server
The app asks each address on its list at once (`/health`) and uses the first one that answers as TELO Harness Inventory. TELO Parts and TELO PM answer `/health` on the same PC, so the app checks the name in the answer. Each time it connects, the server reports its current name and addresses, and the app remembers them. **Server address…** (Ctrl+, on Windows; TELO Harness Inventory → Server address… on a Mac) can fix one address; leave it blank for automatic.

The list is at the top of `main.js` (`DEFAULT_SERVERS`, with the port in `PORT`). It starts with the host PC's name and addresses as TELO Parts knows them. Change it there if TELO Harness Inventory runs on another computer.

## Signing in
People sign in on the server's own page inside the app, with their TELO email and the team password.

Where the server has Google sign-in set up (`GOOGLE_OAUTH_CLIENT_FILE`, a **Desktop app** OAuth client), the page also shows **Sign in with Google** inside the app:
1. Google opens in the person's normal browser and only offers TELO accounts.
2. Google sends a one-time code back to the app on a temporary local address (`http://127.0.0.1:<port>`).
3. The app passes the code to the server (`/api/login/google`). The server trades it with Google, checks that it's a verified @telotrucks.com account (and that their access isn't turned off), and starts a sign-in.

The client secret stays on the server; it isn't in the app.

## Working on the app
You need Node.js 20 or newer. In this folder:
```
npm install
npm start
```
`TELO_SERVER=http://localhost:8100 npm start` tries another server without changing the saved address.
`TELO_UPDATE_TEST=0.9.0 npm start` pretends to be version 0.9.0 to try the update check; it stops before asking to restart.

## Making the installers
| | How | Where | Result |
|---|---|---|---|
| **Windows and Mac, no machine needed** | push to GitHub | GitHub's machines | `.github/workflows/windows-app.yml` and `mac-app.yml` build them and put them on the repository's **Releases** page, under `app-v<version>` |
| **Windows** | double-click `build-windows-app.bat` (or `npm run dist:win`) | Any Windows PC | `dist/TELO-Harness-Setup-1.0.0.exe`; the `.bat` also copies it into the server's `downloads` folder |
| **Mac** | `npm run release:mac` | A Mac only | `dist/TELO-Harness-1.0.0.dmg` (Intel and Apple silicon), signed and notarized |

The two workflows run when `desktop/` changes on `main`, or by hand (Actions → Windows app / Mac app → Run workflow). Raise `"version"` in `package.json` before making a new installer.

**Windows installer:** asks where to install, adds a desktop shortcut and a Start menu entry, and can be removed in Settings → Apps. It isn't signed, so the first time Windows shows "Windows protected your PC": **More info → Run anyway**. Updates install themselves: the app checks `/download/latest.json`, downloads the new installer, checks its sha512, and offers **Restart now** (otherwise it updates when the app closes).

**Mac installer:** `npm run release:mac` signs it with TELO's Developer ID and notarizes it (see the script for the one-time Apple setup). The GitHub workflow builds it ad-hoc signed without Apple secrets (each Mac approves it once in System Settings → Privacy & Security → **Open Anyway**), or fully signed with the secrets listed at the top of the workflow. The Mac app tells people when a newer version is on the download page.

## Putting it on the download page
Copy the installer into the server's downloads folder on the host PC (`DOWNLOADS_DIR`, default `downloads\` in the TELO Harness Inventory folder):
- `TELO-Harness-Setup-<version>.exe`
- `TELO-Harness-<version>.dmg` (for an ad-hoc signed Mac build, also make an empty file `TELO-Harness-<version>.dmg.adhoc` so the page tells people about Open Anyway)

It shows on `/download` straight away, and the apps offer it as an update. The page is TELO Parts' download page with this app's name and features (`web/download.html`, pictures in `web/download/`). Installers can only be added at the host PC: the apps install what is offered there, so nothing can be uploaded through the site.

## The icon
The white TELO mark on TELO green with a small leaf-green wiring harness under it. The design is `build/icon.svg`; its pictures are kept in the repository, made from the SVG in a browser so they match it exactly: `build/icon.png` (1024 px, for the installers), `web/assets/app-icon.png` and `web/download/app-icon.png` (256 px, the site and the download page). To change it, edit the SVG and render those three again. `node build/make-icon.js` (run before every build) checks they are there and the right size.
