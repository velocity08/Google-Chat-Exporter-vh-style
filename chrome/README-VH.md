# Google Chat Exporter — VH large-media fork (2.2.0-vh1)

Fork of https://github.com/vishwas-r/Google-Chat-Exporter (GPL-3.0), based on upstream commit `7120dbf` (2026-10-15). Only the Chrome build has been changed.

## Problem fixed
In upstream, all media is base64-encoded, sent to the service worker in one `chrome.runtime.sendMessage`, and then zipped in memory. Chrome limits extension messages to 64 MiB, so large chats fail with "Message exceeded maximum allowed size of 64MiB".

## What changed
- Each attachment is saved as a separate file using `chrome.downloads`. No file bytes are sent in a single large message.
  - **A. Direct:** the browser downloads the original URL using the signed-in session.
  - **B. Offscreen fetch:** if A fails, an offscreen document fetches the file using the extension's host permissions, creates a blob URL, and downloads that.
  - **C. Chunked:** if B also fails, the content script fetches the file and streams it to the offscreen document in 8 MiB chunks. The offscreen document builds a blob URL, which is then downloaded.
- HTML exports no longer produce a ZIP. Each export writes a folder:
  ```
  Downloads/GoogleChatExport/<Conversation>_<YYYY-MM-DD-HH-MM-SS>/
    index.html      <- open this
    styles.css
    media/NNN_<name>.<ext>
  ```
- If a "media" download turns out to be an HTML page (for example, an expired sign-in), the file is deleted and the download counts as failed.
- Failed attachments are listed by name in the export's progress or warning message, and the checkpoint does not advance.
- Download paths are restricted to `GoogleChatExport/…`, and only `https:` and the extension's own `blob:` URLs are accepted.
- New permission: `offscreen`.
- The TXT export, sender attribution, date range, and incremental checkpoints are unchanged.

## Install (unpacked)
1. **Remove any existing Google Chat exporter first.** In `chrome://extensions`, click **Remove** on "Google Chat: Export Chat History with all Media files", "Google Chat Exporter" (the upstream Web Store version), and any other Chat exporter. If an old exporter is still installed, Chat shows duplicate menu items and a second toolbar icon, and it's easy to run the old one by mistake and hit the 64 MiB error again.
2. Download `Google-Chat-Export-VH.zip` from https://github.com/velocity08/Google-Chat-Exporter-vh-style/releases/latest/download/Google-Chat-Export-VH.zip and unzip it to a permanent location. It contains one folder, **Google Chat Export VH**.
3. Go to `chrome://extensions` and turn on **Developer mode**.
4. Click **Load unpacked** and select the **Google Chat Export VH** folder (the folder that contains `manifest.json`).
5. Optional: if Chrome prompts for a location for every file, turn off Settings → Downloads → **Ask where to save each file**.

Keep the folder in the same place. Chrome derives an unpacked extension's ID from its path, so moving the folder loses your settings and "New since last export" checkpoints.

## Test plan
1. Open a conversation that contains a video larger than 64 MB.
2. Choose **HTML** with media enabled, then run the export.
3. Check:
   - The export completes with no 64 MiB error.
   - `media/` contains the video at full size.
   - `index.html` plays the video offline.
   - Sender names match the original conversation.
4. Look at the Downloads list. Expect one entry per attachment, which is normal for this approach.

## Known limitations
- Each media file appears as its own entry in the browser's Downloads list.
- Image URLs are the ones the Chat UI renders, so some may be previews rather than the originals. This behaviour comes from upstream.
- Message text and metadata are still sent in one message. This only matters for conversations with hundreds of thousands of messages; for those, use the date range.
- Drive-linked files are saved as links, not copied.
