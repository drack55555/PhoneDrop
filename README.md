# PhoneDrop

A fast, local, **zero-database** web app for dropping any videos, photos, or files into a folder on your Windows PC and streaming or downloading them directly on your iPhone over Wi-Fi.

## What's Inside

- **Zero database** — files stay strictly in your PC folder. Live-watched via Server-Sent Events so dropping or deleting a file on your PC updates your iPhone automatically.
- **iPhone-first downloads & streaming** — HTTP `206 Partial Content` streaming for smooth scrubbing on multi-GB videos, plus RFC 5987 Unicode `attachment` downloads.
- **Streaming ZIP downloads (no compression)** — download any entire subfolder as `.zip`, or toggle **Select** to pick multiple files/folders and download them together at full Wi-Fi speed (CRC32 + UTF-8 filenames, zero RAM buffering).
- **Rich media preview** — inline video/audio player with **playback speed controls (`0.5×–2×`)**, **swipe left/right** on iPhone, tap-to-zoom photos, inline text/markdown/JSON preview (up to 512 KB), and **Copy link** for opening MKV/AVI files in VLC or Infuse.
- **Two-way transfer & organization** — drag-and-drop or upload multiple files from your iPhone with live **speed (MB/s), ETA, and cancel**, plus a **New folder** button.
- **Dark / Light theme**, live category counts, 6 sort modes (`Newest`, `Oldest`, `Name A–Z/Z–A`, `Largest`, `Smallest`), **Open folder** button on the PC banner, free disk space readout, optional **mDNS `.local`** URL, and QR code scanning.
- **Safe defaults** — optional **PIN lock**, optional **rename/delete** (both off by default in `config.json`), and strict path-traversal protection.

## Setup

1. Make sure [Node.js](https://nodejs.org/) (v18+) is installed.
2. Clone the repo and install the optional QR dependency:
   ```bash
   git clone https://github.com/drack55555/PhoneDrop.git
   cd PhoneDrop
   npm install
   ```

## Quick Start

1. Double-click **`open-folder.bat`** (or open the `files` folder inside `PhoneDrop`) and drop any videos, photos, subfolders, or files inside.
2. Double-click **`start.bat`**.
   - A terminal window shows the QR code and your PC's Wi-Fi URL (e.g., `http://192.168.x.x:3000`).
   - Your browser opens automatically with **Open folder**, free disk space, and a **Scan on iPhone** QR button.
3. Make sure your iPhone is on the **same Wi-Fi network**, scan the QR code with your iPhone Camera, and tap the link to open it in Safari.
4. Tap **Download** on any file, tap a video to stream it inline, or use **Select → Download ZIP** to grab multiple items at once.

> **Windows Firewall note:** The first time you run `start.bat`, Windows may ask whether to allow Node.js on your network. Check **Private networks** and click **Allow**.
>
> If your iPhone still can't reach the page, run this once in an **Administrator** PowerShell (only opens port 3000 on your Private Wi-Fi network):
> ```powershell
> New-NetFirewallRule -DisplayName "PhoneDrop" -Direction Inbound -Protocol TCP -LocalPort 3000 -Profile Private -Action Allow
> ```

## Saving Videos to iPhone Photos

- Tapping **Download** saves the video directly into your iPhone's **Files → Downloads** folder.
- To add it to **Photos**: open it in **Files** → tap **Share** → **Save Video**.
- To use PhoneDrop like an app: in Safari tap **Share → Add to Home Screen**.
- For `.mkv` / `.avi` / `.wmv` videos that Safari won't play inline: tap **Copy link** inside the preview and paste it into **VLC** or **Infuse**.

## Configuration (`config.json`)

```json
{
  "port": 3000,
  "sharedDir": "./files",
  "pin": "",
  "allowUpload": true,
  "allowRename": false,
  "allowDelete": false,
  "maxUploadGB": 20
}
```

- **Share an existing folder** (e.g., `C:\\Users\\You\\Videos`): change `sharedDir`, or run `node server.js "D:\MyVideos"`.
- **Enable PIN lock**: set `"pin": "1234"` (or pass `--pin 1234`).
- **Enable renaming/deleting from phone**: set `"allowRename": true` and/or `"allowDelete": true` (or pass `--allow-rename` / `--allow-delete`).

## Keyboard Shortcuts (PC)

- `/` — Focus search
- `←` / `→` — Previous / Next file in preview
- `Space` — Play / Pause video or audio
- `F` — Fullscreen video
- `Esc` — Close modal
