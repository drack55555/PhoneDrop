# PhoneDrop

A simple, local, **zero-database** web app for dropping any videos, photos, or files into a folder on your Windows PC and downloading or streaming them directly on your iPhone over Wi-Fi.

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
   - Your browser opens automatically with a **Scan on iPhone** QR code button.
3. Make sure your iPhone is on the **same Wi-Fi network**, scan the QR code with your iPhone Camera, and tap the link to open it in Safari.
4. Tap **Download** on any file, or tap a video to stream it inline!

> **Tip for Windows Firewall:** The first time you run `start.bat`, Windows may ask whether to allow Node.js to communicate on your network. Check **Private networks** and click **Allow**.
>
> If your iPhone can't reach the page, run this once in an **Administrator** PowerShell (only opens port 3000 on your Private Wi-Fi network):
> ```powershell
> New-NetFirewallRule -DisplayName "PhoneDrop" -Direction Inbound -Protocol TCP -LocalPort 3000 -Profile Private -Action Allow
> ```

## Saving Videos to iPhone Photos

- Tapping **Download** saves the video directly into your iPhone's **Files → Downloads** folder.
- To add it to **Photos**: open it in **Files** → tap **Share** → **Save Video**.
- To use PhoneDrop like a native app: in Safari tap **Share → Add to Home Screen**.

## Share an Existing Folder (like your Videos folder)

No need to move files! Edit **`config.json`** and change `sharedDir`:

```json
{
  "port": 3000,
  "sharedDir": "C:\\Users\\You\\Videos",
  "pin": "",
  "allowUpload": true,
  "maxUploadGB": 20
}
```

Or pass any folder straight from the terminal:

```powershell
node server.js "D:\MyVideos"
```

## Optional PIN Lock

Set `"pin": "1234"` in `config.json` (or pass `--pin 1234`) if you want a PIN prompt before files are visible or downloadable on the Wi-Fi network.

## Notes

- **No database**: files are read live directly from your folder. Adding, renaming, organizing into subfolders, or deleting files on your PC updates the webpage immediately on refresh.
- **Large videos**: served with streaming HTTP Range requests (`206 Partial Content`), so iPhone Safari can play and scrub multi-GB videos smoothly without buffering them into RAM.
- **Two-way transfer**: drag-and-drop files onto the page or tap **Upload** to send files from your iPhone straight into the PC folder.
- **Read-only safety**: PhoneDrop does not expose a delete button over the web, so nothing can be accidentally removed from your phone.
