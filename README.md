# Cow Database - tablet app (v01.1)

Offline web app for the Samsung Galaxy Tab S11 (Android 16, Chrome). Shows the herd and records calvings, treatments, weights, sold/dead/missing, health and camp moves. Syncs with the Main PC through OneDrive (CR 3).

- **Source:** `E:\Apps\Python_Apps\Cow_Database\tablet_app\` (this folder)
- **Web address:** `https://<your GitHub user>.github.io/cow-database-tablet/`. The repository is public, so it holds **code only**: no herd data, tokens or backups.
- **Sync folder:** `OneDrive\Apps\Cow_Database\`, holding only:
  - `herd.json`, written by the PC;
  - `tablet.json`, written by the tablet.
- **Export fallback:** a tablet export file goes into `F:\Documents\Documents\Cow_Database\Imports\`.

## One-time setup

### 1. Microsoft app registration (you do this; never paste the ID in a chat)

1. Go to <https://entra.microsoft.com> and sign in with the Microsoft account that owns your OneDrive.
2. Open **App registrations → New registration**.
3. Fill in the form:
   - **Name:** `Cow_Database`. This exact name becomes the OneDrive folder name.
   - **Supported account types:** *Personal Microsoft accounts only*.
   - **Redirect URI:** platform **Single-page application (SPA)**, value `https://<your GitHub user>.github.io/cow-database-tablet/` (with the final slash).
4. Click **Register**.
5. Open **API permissions → Add → Microsoft Graph → Delegated** and tick:
   - `Files.ReadWrite.AppFolder`
   - `offline_access`

   Do not add `Files.ReadWrite`. No client secret is needed.
6. Copy the **Application (client) ID**. You'll type it into the tablet in step 3.

### 2. Publish the app on GitHub Pages

1. Create a public GitHub repository named `cow-database-tablet`.
2. Upload every file in this folder: `index.html`, `app.css`, `core.js`, `onedrive.js`, `app.js`, `sw.js`, `manifest.webmanifest`, `icons/`. `README.md` is optional.
3. In the repository, open **Settings → Pages**, set the source to *Deploy from a branch*, choose `main` and `/ (root)`, then click **Save**.
4. After about a minute, the address above opens the app.

### 3. On the tablet

1. Open the address in **Chrome**. Use **⋮ → Add to home screen → Install**, then open the app from its cow icon.
2. Go to **Sync & settings**:
   - paste the client ID and tap **Save client ID**;
   - tap **Sign in to OneDrive** and allow access;
   - tap **Send**. This creates `OneDrive\Apps\Cow_Database\` with an empty `tablet.json`.
3. On the PC, open the Cow Database (or click **Sync now**). It writes `herd.json` into that folder.
4. On the tablet, tap **Get herd**.
5. Make sure the tablet has a screen lock (PIN or fingerprint).

## Daily use

1. Record entries anywhere, no signal needed. The badge shows how many are **not sent**.
2. With internet, tap **Send + Get herd**.
3. The PC takes tablet entries in automatically the next time the Cow Database opens, or on **Sync now**:
   - each entry is checked by the PC's rules;
   - a backup is made first;
   - refused entries are listed at start-up and in `F:\Documents\Documents\Reports\Cow_Database\tablet_refused.csv`.
4. After the next **Get herd**, **My entries** shows *Taken in* or *Refused* with the reason. Use **Fix & re-enter** to correct a refused entry.

**If OneDrive is not working:** on the tablet, tap **Export entries file**, then copy the file into `F:\Documents\Documents\Cow_Database\Imports\`. The PC takes it in at the next start and moves it to `Imports\Done\`.

## Updating the app

1. Change the files, then bump `VERSION` in `sw.js` and `APP_VERSION` in `app.js`.
2. Upload the changed files to the repository. The tablet picks up the new version the next time it opens the app with internet.
