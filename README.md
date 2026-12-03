# <img src="images/icon.svg" width="32" height="32" alt="Icon"> Google Chat Exporter: Velocity Host fork

[![Version](https://img.shields.io/badge/version-2.2.0--vh1-green.svg)](https://github.com/velocity08/Google-Chat-Exporter-vh-style)
[![License: GPL v3](https://img.shields.io/badge/License-GPL%20v3-blue.svg)](https://www.gnu.org/licenses/gpl-3.0.en.html)
[![Upstream](https://img.shields.io/badge/upstream-vishwas--r%2FGoogle--Chat--Exporter-lightgrey.svg)](https://github.com/vishwas-r/Google-Chat-Exporter)

A Chrome extension that exports Google Chat conversations (DMs, group chats, and Spaces) to **TXT** or **offline HTML with all media saved as separate files**. It handles conversations of any size, including chats full of large videos.

This fork is maintained by **Velocity Host Pty Ltd** (https://velocityhost.com.au). It is based on [vishwas-r/Google-Chat-Exporter](https://github.com/vishwas-r/Google-Chat-Exporter) at commit `7120dbf` (v2.2.0) and is licensed under GPL-3.0.

---

## Why this fork exists

The upstream extension, and most other Chrome Web Store Chat exporters, export media like this:

1. Download every attachment and convert it to base64.
2. Send the whole batch to the extension's background worker in **one** `chrome.runtime.sendMessage`.
3. Build a ZIP in memory and download it.

Chrome limits extension messages to **64 MiB** ([Chromium source: `kMaxMessageLength`](https://chromium.googlesource.com/chromium/src/+/a753229/extensions/renderer/messaging_util.cc)). As a result, any chat with a large video, or a lot of media, fails with:

> Export failed: Message exceeded maximum allowed size of 64MiB.

Narrowing the date range does not help if a single file is too big.

This fork removes that ceiling. Sender attribution is unchanged: names are read from the Chat UI exactly as users see them.

---

## What's different from upstream

| Area | Upstream v2.2.0 | This fork (2.2.0-vh1) |
|---|---|---|
| Media transfer | All files base64-encoded in one runtime message (64 MiB cap) | Each file saved on its own via `chrome.downloads`; no file bytes in large messages |
| HTML export output | One `.zip` built in memory | One folder per export: `index.html` + `styles.css` + `media/` |
| Largest attachment | About 48 MB of raw file data | No extension-imposed limit |
| Bad downloads | A sign-in or error page could be saved as "media" | HTML pages saved under a media name are deleted and counted as failed |
| Failed attachments | Generic warning | Named in the export warning; checkpoint doesn't advance |
| Download paths | Anywhere under Downloads | Restricted to `GoogleChatExport/…`; only `https:` or the extension's own `blob:` URLs |
| Permissions | — | Adds `offscreen` |
| Firefox build | — | **Unchanged** (upstream behaviour, still ZIP) |

### How media is saved (Chrome)

Each attachment is tried with these strategies, in order:

1. **Direct download**: `chrome.downloads` fetches the original URL using the browser's signed-in Google session. No data passes through the extension.
2. **Offscreen fetch**: an offscreen document fetches the file using the extension's host permissions and hands `chrome.downloads` a blob URL.
3. **Chunked stream**: the chat page fetches the file and streams it to the offscreen document in 8 MiB chunks over a port. The offscreen document then produces a blob URL for download.

Each download is polled until Chrome reports it complete. Polling also keeps the MV3 service worker alive during long video downloads.

### Export layout

```
Downloads/
└── GoogleChatExport/
    └── <Conversation>_<YYYY-MM-DD-HH-MM-SS>/
        ├── index.html        ← open in any browser, works offline
        ├── styles.css
        └── media/
            ├── 1_site-walkthrough.mp4
            ├── 2_drawing-rev-c.pdf
            └── 3_image.png
```

Every run creates a new timestamped folder, so earlier exports are never overwritten.

---

## Features (retained from upstream)

- **TXT export**: a chronological transcript with senders, timestamps, and multi-line formatting.
- **HTML export**: speech bubbles, sender names and avatars, images, GIFs, voice notes, videos, file attachments, Google Meet links, and bot or card messages.
- **Full-history loading**: scrolls the conversation batch by batch until the start, or until the selected date.
- **Messages since**: stops loading history at a chosen date.
- **New since last export**: per-conversation checkpoints, so each run exports only messages newer than the last completed export.
- **Auto-export on open**: exports each channel once as you open it. Shows an `AUTO` badge and turns off after 10 minutes idle or when the browser restarts.
- **Works in** standalone Google Chat (`chat.google.com`), Gmail-integrated Chat (`mail.google.com`), and PWA windows.
- **Client-side only**: no external servers, tracking, or telemetry.

---

## Installation (Chrome, Edge, Brave)

This fork is **not** on the Chrome Web Store. The store links in upstream's README install the original version, which still has the 64 MiB limit.

1. **Remove any existing Google Chat exporter first.** Open `chrome://extensions/` (or `edge://extensions/` or `brave://extensions/`) and click **Remove** on "Google Chat: Export Chat History with all Media files", "Google Chat Exporter" (the upstream Web Store version), and any other Chat exporter. If an old exporter is still installed, Chat shows duplicate right-click menu items and a second toolbar icon, which makes it easy to run the old version by mistake.
2. Download the packaged extension, **`Google-Chat-Export-VH.zip`** from the [latest release](https://github.com/velocity08/Google-Chat-Exporter-vh-style/releases/latest/download/Google-Chat-Export-VH.zip). Don't use GitHub's "Source code" archives. Unzip it somewhere permanent; it contains one folder, **Google Chat Export VH**.
   *(Developers: alternatively, `git clone` the repo and use the [`chrome/`](chrome) folder.)*
3. Turn on **Developer mode** (top right of the extensions page).
4. Click **Load unpacked** and select the **Google Chat Export VH** folder (or `chrome/` if you cloned the repo).
5. *(Recommended)* Turn off Settings › Downloads › **Ask where to save each file**. Otherwise Chrome may prompt once for every attachment.

Keep the folder in the same place after loading it. Chrome derives an unpacked extension's ID from its path, so moving the folder loses your settings and checkpoints.

To update later, download the latest ZIP and replace the folder's contents (or `git pull` if you cloned the repo). Then click the reload icon on the extension in `chrome://extensions/`.

### Firefox

The [`firefox/`](firefox) folder is upstream code, unchanged, and still has the ZIP and 64 MiB behaviour. To load it: `about:debugging#/runtime/this-firefox` › **Load Temporary Add-on…** › `firefox/manifest.json`.

---

## How to use

1. Open [Google Chat](https://chat.google.com) and go into the DM, group, or Space you want to export.
2. Start the export in either of two ways:
   - **Toolbar popup**: click the extension icon, choose **HTML** (or **TXT**), and click **Export Current Conversation**.
   - **Right-click** inside the chat: choose **🌐 Export Chat as HTML (with media)** or **📄 Export Chat as TXT**.
3. A progress overlay in the bottom-right shows history loading, message extraction, and each media file as it saves.
4. When it finishes, open `Downloads/GoogleChatExport/<Conversation>_<timestamp>/index.html`.

Each attachment appears as its own entry in Chrome's Downloads list. This is expected.

### Export options

- **Load Full History**: loads the whole conversation before exporting. Turn it off to export only the messages currently on screen.
- **Messages Since**: stops loading history at the chosen date.
- **New Since Last Export**: exports only messages newer than the last *completed* export of this conversation. The first run sets the baseline. TXT, HTML, and HTML-with-media each keep their own checkpoint. Checkpoints are stored in the browser profile.
- **Include Media**: saves attachments when HTML is selected.

### Checking an export

- `media/` contains the files at full size (compare a video's size with the original).
- `index.html` plays videos and opens files with no internet connection.
- Sender names match the conversation.
- If any attachments failed, the export warning names them, and the next **New since last export** run includes them again.

---

## Known limitations

- **Image quality**: images are taken from the URLs the Chat UI renders, so some may be previews rather than originals. This is upstream behaviour.
- **Drive files**: files shared as Google Drive links are kept as links, not copied.
- **Very large conversations**: message *text* is still sent to the background worker in one message. This only matters at hundreds of thousands of messages; use **Messages Since** to split those.
- **UI changes**: extraction depends on Chat's DOM. If Google changes the UI and exports come out empty or wrong, update the selectors in [`chrome/selectors.json`](chrome/selectors.json). Check upstream for fixes first.

---

## Privacy and permissions

- **No data collection**: messages and media stay on your machine. The only network requests go to Google, to fetch the attachments you are exporting.
- **Permissions:**
  - `activeTab`, `scripting`: read the open conversation when you start an export.
  - `contextMenus`: right-click export options.
  - `downloads`: save `index.html`, `styles.css`, and each media file.
  - `storage`: export settings and incremental checkpoints.
  - `offscreen` *(fork)*: assembles large attachments into blob URLs for download, so no oversized messages are needed.
  - Host permissions for `chat.google.com`, `mail.google.com`, `*.googleusercontent.com`, `*.usercontent.google.com`, `*.googleapis.com`: read Chat and fetch attachments.

---

## Development

Requires Node.js 18 or later. There are no npm dependencies: tests use Node's built-in runner.

```bash
npm test                 # all tests; fork-specific tests are in tests/vh-fork.test.js
npm run build:chrome     # dist/google-chat-exporter-chrome-v<version>.zip
npm run benchmark        # upstream extraction benchmark
```

Fork changes are confined to:
- `chrome/background.js`: `handleVhMessage()`, folder-based `packageHtml()` (the old ZIP path is kept as `packageHtmlZipLegacy()`)
- `chrome/content.js`: `saveMediaFile()` and helpers, and the media loop in `runExport()`
- `chrome/offscreen.html`, `chrome/offscreen.js`: new files
- `chrome/manifest.json`, `chrome/popup.html`: version and the `offscreen` permission
- `chrome/README-VH.md`: operator notes

### Pulling upstream changes

```bash
git remote add upstream https://github.com/vishwas-r/Google-Chat-Exporter.git   # once
git fetch upstream
git merge upstream/main     # expect conflicts in chrome/background.js and chrome/content.js
npm test
```

---

## Credits and license

- Original extension: **Vishwas R**, [vishwas-r/Google-Chat-Exporter](https://github.com/vishwas-r/Google-Chat-Exporter).
- Large-media changes: **Velocity Host Pty Ltd**, velocityhost.com.au, 1800 937 348.

Licensed under the **GNU General Public License v3.0**; see [LICENSE](LICENSE). As required by the GPL, this fork's source is published in full, and this README documents what was changed from upstream.
