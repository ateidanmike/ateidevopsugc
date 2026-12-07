# Setup: receive uploads in your Google Drive

The form sends everything to your Google account:

- **Videos and photos** go into a Drive folder, `Atei Devops UGC Submissions`, with one subfolder per creator. Each creator's subfolder has `Videos` and `Photos` folders inside it.
- **Answers** go into a Google Sheet, with one row per creator, plus an `answers.txt` file in her folder.
- **An email** reaches you each time someone submits, and the creator gets a confirmation email if she gave an address.
- **Video covers** she picks go into a `Video covers` folder inside her subfolder.

Files can be up to 1 GB each, and they upload straight to Drive.

## 1. Create the script (5 minutes)

1. Go to <https://script.google.com> and click **New project**. Use the Google account that should receive the files.
2. Rename the project to `Atei Devops UGC Intake`.
3. Replace everything in `Code.gs` with the contents of [`apps-script/Code.gs`](apps-script/Code.gs).
4. Click **Project Settings** (the gear icon), turn on **Show "appsscript.json" manifest file in editor**, then go back to the editor. Replace the contents of `appsscript.json` with [`apps-script/appsscript.json`](apps-script/appsscript.json).
5. Optional: in `Code.gs`, set `NOTIFY_EMAIL` if submission emails should go to a different address.
6. Pick `setup` in the function dropdown at the top and click **Run**. Approve the permissions. Google shows an "unverified app" warning because this is your own script: click **Advanced**, then **Go to Atei Devops UGC Intake**. This step creates the Drive folder and the Sheet.

## 2. Deploy it as a web app

1. Click **Deploy**, then **New deployment**. Click the gear icon next to **Select type** and choose **Web app**.
2. Set **Execute as** to **Me** and **Who has access** to **Anyone**.
3. Click **Deploy**, then copy the **Web app URL**. It ends in `/exec`.

## 3. Connect the form

In `index.html`, near the top of the `<script>`, find this line:

```js
const ENDPOINT=''; // Paste your Google Apps Script web app URL here
```

Paste your URL between the quotes. You can also set your WhatsApp number on the line below it, as `AGENCY_WA` (digits only, for example `2547XXXXXXXX`).

Commit the change, then publish the page with GitHub Pages: open **Settings**, then **Pages**, choose **Deploy from a branch**, then `main` and `/ (root)`.

## 4. Your admin page

`admin.html` lists every creator with her contact details, tags, and links to each video, cover and photo, plus a search box and a link to the Sheet. It lives at `https://ateidanmike.github.io/ateidevopsugc/admin.html`.

It's protected by a private key. To see yours, select **showAdminKey** in the Apps Script function dropdown, click **Run**, and copy the key from the log. Enter it on the admin page once; your browser remembers it after that. Don't share the key.

## If you change `Code.gs` later

Click **Deploy**, then **Manage deployments**, then the edit (pencil) icon. Set **Version** to **New version** and click **Deploy**. Doing it this way keeps the same URL.

## How it behaves

| Where the page runs | Uploads | Answers |
|---|---|---|
| Your site, with `ENDPOINT` set | Go to your Google Drive | Go to the Sheet and an email when she taps **Submit** |
| Your site, with `ENDPOINT` empty | Hidden | Saved in her browser only; sent with **WhatsApp** or **Copy** |
| claude.ai artifact | Stored in the artifact | Saved in the artifact database |

A creator's draft is saved in her browser as she types. She can upload, leave, come back on the same device and submit later. If she resubmits, her row in the Sheet is updated rather than duplicated.
