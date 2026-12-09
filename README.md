# Cow Database - tablet app (v01.3)

Offline web app for the Samsung Galaxy Tab S11 (Android 16, Chrome). Shows the herd and the PC's View screens (Home, Cow Book, Calving record, Weight Matrix, Data Quality - read-only, as of the last herd file) and records calvings, treatments, weights, sold/dead/missing, health and camp moves. Syncs with the Main PC through **OneDrive**, without any Microsoft app registration (route B, 9 Dec 2026).

- **Source:** `E:\Apps\Python_Apps\Cow_Database\tablet_app\` (this folder)
- **Web address:** `https://<your GitHub user>.github.io/cow-database-tablet/`. The repository is public, so it holds **code only**: no herd data, tokens or backups.
- **Exchange in OneDrive** (`F:\OneDrive\CowDB\`):

  | File | Written by | Folder |
  | --- | --- | --- |
  | `herd.json` | PC | `CowDB\Snapshot\` |
  | `cowdb-tablet-<date-time>.txt` | Tablet | `CowDB\Outbox\Tablet\` |

  The PC only reads the tablet's files; it never changes or deletes them.
- **Export fallback:** a tablet export file goes into `F:\Documents\Documents\Cow_Database\Imports\`.

## One-time setup

1. **GitHub Pages:** public repository `cow-database-tablet`; upload every file in this folder; **Settings → Pages**, branch `main`, folder `/ (root)`. This is already done.
2. **PC:** create the folder `F:\OneDrive\CowDB\Outbox\Tablet\` once in File Explorer.
3. **Tablet:**
   - Install the **OneDrive** app and sign in with your Microsoft account.
   - Open the web address in **Chrome** → **⋮ → Add to home screen → Install**.
   - Make sure the tablet has a screen lock.
4. **PC:** open the Cow Database. It writes `herd.json` into `CowDB\Snapshot\`.
5. **Tablet:** **Sync & settings → Get herd from OneDrive** → in the picker, choose **OneDrive** → `CowDB` → `Snapshot` → `herd.json`.

## Daily use

1. Record entries anywhere, no signal needed. The badge shows how many are **not sent**.
2. **Send to OneDrive** → choose **OneDrive** in the share menu → folder `CowDB` → `Outbox` → `Tablet` → **Upload**.
3. On the PC, the Cow Database takes the entries in when it opens, or on **Sync now**:
   - a backup is made first;
   - each entry is checked by the PC's rules and applied only once;
   - refused entries are shown at start-up and listed in `F:\Documents\Documents\Reports\Cow_Database\tablet_refused.csv`.
4. **Get herd from OneDrive** again. **My entries** then shows *Taken in* or *Refused*, with the reason.

**Sending twice does no harm:** an entry is applied only once. Entries stay on the tablet until the PC has taken them in.

## Optional later: one-tap sync

The app still contains one-tap sync (Microsoft sign-in, `OneDrive\Apps\Cow_Database\`). It needs a Microsoft app registration, which requires an Azure directory; Reynard decided against that for now (9 Dec). It's under **Sync & settings → Optional**.

## Updating the app

1. Change the files, then bump `VERSION` in `sw.js` and `APP_VERSION` in `app.js`.
2. Upload the changed files to the repository. The tablet picks up the new version the next time it opens the app with internet.
