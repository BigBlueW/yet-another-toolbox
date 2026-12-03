# Yet Another Toolbox

A toolbox that runs in your browser and keeps your files on your own computer: PDF tools, image and video tools,
and a small video editor with subtitles. Yes, many tools like this exist; this one is built for my own needs.

**Web version: <https://bigbluew.github.io/yet-another-toolbox/>** (the PDF tools and video editing work there;
tools that need ffmpeg or Ghostscript need the local version below).

[中文說明在下面](#中文說明)

## Start

```
python3 yatb.py
```

It opens the toolbox in your browser (`http://127.0.0.1:8765/`). It stops when you press Ctrl+C, or by itself a few
minutes after you close the page (`--keep` turns that off). On Windows, double-click `yatb.bat`.

Needs:
- **Python 3.8+**, standard library only (no `pip install`).
- **Ghostscript** for compressing PDFs and for PDF passwords.
- **ffmpeg** (with ffprobe) for the image and video tools and for exporting from the editor.
- Optional: **ImageMagick** (better image conversion, HEIC), **qpdf** (stronger PDF passwords).

On Ubuntu: `sudo apt install ghostscript ffmpeg imagemagick`.

Nothing is uploaded to the internet. The page talks only to the small server started by `yatb.py`, which listens on
127.0.0.1 only and asks for a random key on every request. Its working files are deleted when it stops.

### Without the server

The `web/` folder also works as a static site; `.github/workflows/pages.yml` publishes it to GitHub Pages on every
push. There everything that runs in the browser works: all PDF tools except compress and passwords, and editing in
the video editor (but not its export). The other tools are shown crossed out. `python3 yatb.py --static` shows the
page that way on your own computer.

## Tools

Files can be dropped anywhere on the page, chosen with a click, or pasted with Ctrl+V: copied files, screenshots,
links to files and file paths (the local version downloads links and reads paths itself; the web version can only
fetch links from sites that allow it).

**PDF** (pdf-lib writes the files, pdf.js draws the pages; both run in the browser)
- Merge & arrange: thumbnails of every page; drag to reorder (several at once), rotate, delete, duplicate,
  insert blank pages, save only the selected pages; a file view to reorder whole files; undo
- Printer flip: turn even pages 180° as soon as a file is dropped (for duplex printers that print the back upside down)
- Split: select pages on the top strip (Shift / Ctrl) and drag them into output files below; quick splits
- Crop: drag the box (Shift keeps the centre) or type the margins; lock to A4, Letter, 16:9 …; trim white margins
- Booklet, pages per sheet, page numbers, watermark (text or image), each with a live preview
- Images to PDF; to images or flatten (separate images, a zip, or a flattened PDF); compress; add / remove password
- Every PDF result can be passed straight on to another tool ("Continue with")

**Images and video**
- Convert and resize many images at once (JPG / PNG / WebP, HEIC input)
- Remove a plain background (transparent PNG; runs in the browser, also on the web version)
- Images to GIF (or MP4), video to GIF
- Compress a video (to a target size), extract the audio, speed up / slow down
- A link to [Photopea](https://www.photopea.com/) for editing single images

**Video editor** (multi-track, like a small CapCut)
- Several videos, music and images in a media bin; drag them onto the timeline
- Tracks for video, audio (any number), stickers (any number) and subtitles
- Clips can be moved, trimmed at both ends, split and deleted; they snap to the playhead and to each other;
  "Close gaps" keeps the video track without holes
- A video's sound is its own clip on an audio track, linked to the video; detach it to move it separately
- Right-click a clip: speed (0.25×–3×), detach / link audio, mute, duplicate, split, delete
- Stickers: drag, resize and rotate them on the preview; set how long they show on the timeline
- Subtitles: one style for all (font, size, colour, outline or background box, position — drag it on the preview);
  import / export `.srt`
- Wheel scrolls the timeline, Shift+wheel scrolls the tracks, Ctrl+wheel zooms, Alt+wheel over a clip changes its length
- Export MP4 (choose the frame size) or MP3; save and open the project as a `.json` file; undo / redo

## Files

| File | What |
|---|---|
| `yatb.py` | the local server (serves the page, runs Ghostscript / ffmpeg jobs) |
| `web/js/core.js` | shared parts: server calls, page thumbnails, drag-and-drop lists, results |
| `web/js/pdf-tools.js`, `media.js`, `editor.js` | the tools |
| `web/js/app.js` | home page and switching between tools |
| `web/vendor/` | pdf-lib 1.17.1 (MIT), pdf.js 4.10.38 (Apache 2.0) |

---

## 中文說明

一個在瀏覽器裡用的工具箱，檔案都留在自己電腦上。

**啟動**：`python3 yatb.py`，會自動打開瀏覽器。按 Ctrl+C 結束；關掉網頁幾分鐘後也會自己結束（加 `--keep` 就不會）。Windows 雙擊 `yatb.bat`。

**需要**：Python 3（不用另外裝套件）、Ghostscript、ffmpeg。Ubuntu：`sudo apt install ghostscript ffmpeg imagemagick`。

**網頁版**：<https://bigbluew.github.io/yet-another-toolbox/>（每次推上 GitHub 會自動更新）。在瀏覽器裡跑的功能都能用（PDF 工具除了壓縮和密碼、影片剪輯的編輯但不能輸出），要 ffmpeg 或 Ghostscript 的功能會劃掉。在自己電腦上用 `python3 yatb.py --static` 可以看網頁版的樣子。

**放檔案**：拖到頁面任何地方、點一下選，或 Ctrl+V 貼上（複製的檔案、截圖、檔案連結、檔案路徑都可以；本機版會自己下載連結、讀路徑，網頁版只能抓允許的網站）。

**PDF**：合併・整理頁面（縮圖拖拉、多選、轉向、刪除、複製、空白頁、只存選的頁、復原）、影印機翻面（放進來就轉好偶數頁）、拆分（上面選頁拖到下面的檔案）、裁切（拖框，按住 Shift 以中心縮放，可鎖 A4 等比例、自動切白邊）、小冊子、一張印多頁、頁碼、浮水印（都有即時預覽）、圖片轉 PDF、轉圖片・平面化（下載圖片、zip 或平面化 PDF）、壓縮、加／移除密碼。浮水印可以用文字或圖片。結果可以「接著用」另一個工具。

**圖片・影片**：批次轉檔縮圖（可讀 HEIC）、去背（純色背景，網頁版也能用）、多張圖轉 GIF、影片轉 GIF、影片壓縮、轉音訊、加速／慢動作。修單張圖用 Photopea。

**影片剪輯**（多軌）：多個影片、音樂、圖片；影片、音訊、貼圖、字幕軌；片段可以拖、裁頭尾、切開、刪除，會貼齊；「自動靠攏」；影片的聲音是獨立的音訊片段（可分離）；右鍵可以調速度、分離音訊、複製；貼圖在預覽畫面上拖、縮放、旋轉；字幕統一樣式（字型、大小、顏色、外框或底色、位置）；Alt+滾輪調長度、Shift+滾輪上下捲；輸出 MP4 或 MP3；存專案。

介面可以切換中文／English（右上角）。

## License

MIT. pdf-lib is MIT licensed (`web/vendor/pdf-lib.LICENSE.md`); pdf.js is Apache 2.0 (`web/vendor/pdfjs/LICENSE`).
