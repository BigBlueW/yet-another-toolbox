# Yet Another Toolbox

A small toolbox that runs in your browser and keeps your files on your own computer: PDF tools, image and video
tools, and a simple video editor with subtitles. Yes, many tools like this exist; this one is built for my own needs.

[中文說明在下面](#中文說明)

## Start

```
python3 yatb.py
```

It opens the toolbox in your browser (`http://127.0.0.1:8765/`). Press Ctrl+C in the terminal, or "Quit" in the page, to stop.
On Windows, double-click `yatb.bat`.

Needs:
- **Python 3.8+**, standard library only (no `pip install`).
- **Ghostscript** for compressing PDFs, PDF to images, passwords and page thumbnails.
- **ffmpeg** (with ffprobe) for everything with images and video.
- Optional: **ImageMagick** (better image conversion, HEIC), **qpdf** (stronger PDF passwords).

On Ubuntu: `sudo apt install ghostscript ffmpeg imagemagick`. Tools whose program is missing say so on their page.

Nothing is uploaded to the internet. The page talks only to the small server started by `yatb.py`, which listens
on 127.0.0.1 only and asks for a random key on every request. Its working files are deleted when it stops.

## Tools

**PDF** (most of them run inside the browser with [pdf-lib](https://github.com/Hopding/pdf-lib))
- Merge, split, extract pages, delete pages
- Organize pages: thumbnails, drag to reorder, rotate, delete; several PDFs at once
- Rotate pages; turn even pages 180° (for duplex printers that print the back upside down)
- Booklet (fold-in-half imposition), several pages per sheet
- Page numbers, text watermark (any language), crop margins
- Images to PDF, PDF to images, compress, add / remove password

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
- Videos the browser cannot play (e.g. some MKV / HEVC) get a small preview copy; the export still uses the original

## Files

| File | What |
|---|---|
| `yatb.py` | the local server (runs Ghostscript / ffmpeg jobs, serves the page) |
| `web/` | the page: `tools-pdf.js`, `tools-media.js`, `editor.js`, shared code in `common.js`, texts in `i18n.js` |
| `web/vendor/` | pdf-lib 1.17.1 (MIT) |

---

## 中文說明

一個在瀏覽器裡用的工具箱，檔案都留在自己電腦上：PDF 工具、圖片和影片工具，還有可以上字幕的簡單剪輯。

**啟動**：`python3 yatb.py`，會自動打開瀏覽器。Windows 雙擊 `yatb.bat`。要關掉就在終端機按 Ctrl+C，或按網頁右上角「關閉」。

**需要**：Python 3（不用另外裝套件）、Ghostscript、ffmpeg。Ubuntu：`sudo apt install ghostscript ffmpeg imagemagick`。

**PDF**：合併、拆分、取出／刪除頁面、拖拉整理頁面、旋轉、偶數頁轉 180°（給背面會印顛倒的影印機）、小冊子、一張印多頁、頁碼、浮水印（中文可以）、裁切、圖片轉 PDF、PDF 轉圖片、壓縮、加／移除密碼。

**圖片・影片**：批次轉檔縮圖（可讀 HEIC）、多張圖轉 GIF、影片轉 GIF、影片壓縮（指定大小）、轉音訊、加速／慢動作。修單張圖用 Photopea（右上角連結）。

**影片剪輯**：切開、刪段、每段音量、聲音波形；字幕可以在時間軸上拖、拉邊緣調長短、`[` `]` 設開頭結尾；匯入／匯出 srt；存專案；輸出 MP4（字幕燒進畫面或可開關）或 MP3。快捷鍵在右邊「快捷鍵」分頁。

介面可以切換中文／English（右上角）。

## License

MIT. pdf-lib is MIT licensed (`web/vendor/pdf-lib.LICENSE.md`).
