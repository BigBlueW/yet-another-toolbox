# Yet Another Toolbox

A toolbox that runs in your browser and keeps your files on your own computer: PDF tools, image and video tools,
and a small video editor with subtitles. Yes, many tools like this exist; this one is built for my own needs.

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

The `web/` folder also works as a static site (for example GitHub Pages, or `python3 -m http.server -d web`).
Then everything that runs in the browser works: all PDF tools except compress and passwords, and editing in the
video editor. The ffmpeg / Ghostscript tools say that they need the local version.

## Tools

**PDF** (pdf-lib writes the files, pdf.js draws the pages; both run in the browser)
- Merge & arrange: thumbnails of every page; drag to reorder (several at once), rotate, delete, duplicate,
  insert blank pages, save only the selected pages; a file view to reorder whole files; undo
- Printer flip: turn even pages 180° as soon as a file is dropped (for duplex printers that print the back upside down)
- Split: select pages on the top strip (Shift / Ctrl) and drag them into output files below; quick splits
- Crop: drag the box (Shift keeps the centre) or type the margins; lock to A4, Letter, 16:9 …; trim white margins
- Booklet, pages per sheet, page numbers, watermark (any language), each with a live preview
- Images to PDF, PDF to images, compress, add / remove password
- Every PDF result can be passed straight on to another tool ("Continue with")

**Images and video**
- Convert and resize many images at once (JPG / PNG / WebP, HEIC input)
- Images to GIF (or MP4), video to GIF
- Compress a video (to a target size), extract the audio, speed up / slow down
- A link to [Photopea](https://www.photopea.com/) for editing single images

**Video editor**
- Split at the playhead, delete segments, set the volume of each segment, with a waveform timeline
- Subtitles: add at the playhead, drag on the timeline, resize by the edges, set start / end with `[` `]`
- Import / export `.srt` (and read `.vtt`); save and open the project as a `.json` file
- Export MP4 (subtitles burned in, as a switchable track, or none) or MP3
- Undo / redo; the "Keys" tab lists all shortcuts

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

**不開伺服器也能用**：`web/` 資料夾可以直接當靜態網站（例如 GitHub Pages）。這時在瀏覽器裡跑的功能都能用（PDF 工具除了壓縮和密碼、影片剪輯的編輯），要 ffmpeg 或 Ghostscript 的功能會說要用本機版。

**PDF**：合併・整理頁面（縮圖拖拉、多選、轉向、刪除、複製、空白頁、只存選的頁、復原）、影印機翻面（放進來就轉好偶數頁）、拆分（上面選頁拖到下面的檔案）、裁切（拖框，按住 Shift 以中心縮放，可鎖 A4 等比例、自動切白邊）、小冊子、一張印多頁、頁碼、浮水印（都有即時預覽）、圖片轉 PDF、PDF 轉圖片、壓縮、加／移除密碼。結果可以「接著用」另一個工具。

**圖片・影片**：批次轉檔縮圖（可讀 HEIC）、多張圖轉 GIF、影片轉 GIF、影片壓縮、轉音訊、加速／慢動作。修單張圖用 Photopea。

**影片剪輯**：切開、刪段、每段音量、聲音波形；字幕在時間軸上拖、拉邊緣調長短、`[` `]` 設開頭結尾；匯入／匯出 srt；存專案；輸出 MP4 或 MP3。

介面可以切換中文／English（右上角）。

## License

MIT. pdf-lib is MIT licensed (`web/vendor/pdf-lib.LICENSE.md`); pdf.js is Apache 2.0 (`web/vendor/pdfjs/LICENSE`).
