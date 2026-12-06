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
- **Ghostscript** for compressing PDFs, and for PDF passwords when MuPDF is not installed (MuPDF changes
  only the encryption; Ghostscript writes the whole file anew, so its size changes).
- **ffmpeg** (with ffprobe) for the image and video tools and for exporting from the editor.
- Optional AI part (installed from the gear in the page header, see **Settings** below): speech to text. They need `python -m venv` and pip; `yatb.py` itself still needs no packages.
- Optional: **ImageMagick** (better image conversion, HEIC), **MuPDF** (`mutool`: PDF passwords that change only the encryption;
  redaction removes only what is under the boxes instead of turning those pages into pictures).

On Ubuntu: `sudo apt install ghostscript ffmpeg imagemagick mupdf-tools`.

Nothing is uploaded to the internet. The page talks only to the small server started by `yatb.py`, which listens on
127.0.0.1 only (unless you start it with `--host`, below) and asks for a random key on every request. Its working files are deleted when it stops.

### From other devices on your network

```
python3 yatb.py --host 0.0.0.0                 # every network of this computer
python3 yatb.py --host 100.101.102.103            # only one of its addresses (e.g. Tailscale)
python3 yatb.py --host 0.0.0.0 --allow 192.168.1.0/24
```

It prints the addresses to open on the other devices (`http://<this computer>:8765/`). Who may connect: this computer, plus
the networks in `--allow` (default: private networks, i.e. home/office LANs and Tailscale: `10.0.0.0/8`, `172.16.0.0/12`,
`192.168.0.0/16`, `100.64.0.0/10`, and the IPv6 equivalents). Everyone else gets "403".

Other devices can use every tool with the files they drop in. Three things work only on the computer running `yatb.py`,
because they reach beyond the uploaded files: reading a pasted file path, installing or choosing programs in
**Settings → Components**, and stopping the server. Pasted links from other devices must point to public sites.
There is no login: anyone on an allowed network who opens the address can use it, so keep `--allow` to networks you trust.
On a machine without a screen, add `--no-browser --keep`. On Windows, the firewall may ask whether to allow Python.

### Without the server

The `web/` folder also works as a static site; `.github/workflows/pages.yml` publishes it to GitHub Pages on every
push. There everything that runs in the browser works: all PDF tools except compress and passwords; converting
images and PDFs, hidden information in images and PDFs, the clipboard inspector; resizing, collages, background removal
and frame grabs. The other tools (the video editor too, as it exports with ffmpeg) are shown crossed out. `python3 yatb.py --static` shows the
page that way on your own computer.

## Tools

Files can be dropped anywhere on the page, chosen with a click, or pasted with Ctrl+V: copied files, screenshots,
links to files and file paths (the local version downloads links and reads paths itself; the web version can only
fetch links from sites that allow it). A zip file given to a tool that takes several files is opened and the
files inside it are used.

The home page starts with **Favourites**: hover a card and click its star; drag the favourites to order them. They are
kept in this browser.

**Search**: the magnifier at the top right (or `/`) finds tools by name, by format (gif, heic…) and by other words.

**Any file**
- Convert: drop any images, videos, recordings or PDFs and pick a format; the list only offers what all of them can
  become (images and PDFs in the browser, video and audio with ffmpeg; icons with a choice of sizes)
- Hidden information: lists what a file carries out of sight (where a photo was taken, the camera, times, authors,
  software, comment authors in PDFs, video tags) and removes it; JPEG / PNG / WebP / GIF are cleaned without
  re-encoding (a photo keeps only which way is up), PDFs are rewritten without their information and XMP, videos are
  copied without their tags (local version)
- Send to device: add files to get a 6-digit code (and a QR code); type it on the other device (or scan the QR code)
  and the files go straight from one browser to the other, with progress, per-file download and a zip of them all.
  Works on the web version too (a phone can open the page). The two pages find each other through public relays
  (Nostr or WebTorrent trackers, via Trystero) and Google / Cloudflare STUN servers, never through a server of ours;
  the code expires after 10 minutes or once a device has connected, and its owner must allow that device
- QR code: make one from text or a link (foreground / background colour, size, an optional picture in the middle with a
  size slider and a background pad; error correction goes to level H automatically; download PNG or SVG), or read one
  from an image (pick, drop, Ctrl+V) or the camera (starts only when you click). Works on the web version too (the
  browser's BarcodeDetector when it has one, otherwise jsQR)
- Clipboard inspector: press Ctrl+V or drop something to see every format it carries (plain text, HTML shown and as
  source, links, images, files); copy or download any one of them on its own
- Markdown editor (Vditor, instant rendering): one view that is both reader and editor, like Typora. Open a file
  (button, drop, paste), save back to the same file with Ctrl+S (Chrome; elsewhere it downloads), pasted images are
  embedded in the file (the editor shows them as short links, so big pictures do not slow it down), maths (KaTeX) and code
  colouring work offline, the draft survives a reload. Round "+" buttons near a table's edges add rows and columns, the
  right-click menu has formatting, insert and table actions (Shift+right-click for the browser's own menu), and
  "Export PDF" opens the print window with the rendered document (choose "Save as PDF"). Diagrams
  (Mermaid etc.) are not included. Other tools can send `.md` results to it ("Continue with")
- Web page to Markdown (Turndown + Readability): an `.html` file, pasted page content (Ctrl+V) or a link; tables and
  code are kept, "Main content only" keeps just the article; preview, copy, download or open in the editor. The local
  version downloads links itself; the web version only reads sites that allow it

**PDF** (pdf-lib writes the files, pdf.js draws the pages; both run in the browser)
- Merge & arrange: thumbnails of every page; drag to reorder (several at once), rotate, delete, duplicate,
  insert blank pages, save only the selected pages; a file view to reorder whole files; undo
- Compress; images to PDF; to images or flatten (separate images, a zip, or a flattened PDF)
- Split: select pages on the top strip (Shift / Ctrl) and drag them into output files below; quick splits
- Edit PDF: put text, images, signatures, arrows, boxes, ellipses, pen lines and stickers on the pages; drag, resize and rotate
  them; boxes and ellipses can be filled (a translucent fill works as a highlighter); signatures are drawn on a pad and
  can be saved to My stickers; undo
- Redact: select text, drag boxes or search (also across text that the PDF stores letter by letter); with MuPDF the
  text, pictures and lines under the boxes are removed from the file and the rest stays, without it the pages with
  boxes become pictures
- Page numbers (custom format with `{n}` and `{total}`), watermark (text or image), each with a live preview; text uses the font pair from Settings
- Add / remove password (a wrong password is reported, not saved as an empty file)
- Crop: drag the box (Shift keeps the centre) or type the margins; lock to A4, A5, Letter, 16:9 … (shapes drawn at their real proportions); trim white margins
- Pages per sheet, booklet, printer flip (turn even pages 180° for duplex printers that print the back upside down)
- Every PDF result can be passed straight on to another tool ("Continue with")

**Images**
- Batch resize: limit the size, scale by percent, or change to a shape (A4 / A5 / Letter at 72–300 dpi, 16:9, 1:1, photo prints and ID photos, or your own sizes from the "+") by cropping, padding with white / black / transparent / a colour, or stretching; with one picture, drag a frame to pick the part kept; live preview (HEIC input with the local version)
- Remove a plain background (transparent PNG)
- Collage: images in a column, a row or a grid, with a live preview; drag the cards to reorder
- Split image: one picture cut into tiles (1 × 3 carousel, 3 × 3 grid, or your own), each tile at a chosen shape; drag the frame over the part to use; files numbered in posting order
- Photo sheet: ID photos or prints laid out on 4×6, A4 or your own paper; fills the sheet, each photo with its own size, number of copies and crop; drag photos for a free layout; cut lines; JPG or PDF at 300 dpi
- Annotate image: arrows, boxes (can be filled, translucent), ellipses, pen, text, mosaic, blur, pictures, a signature and stickers; move, resize, rotate, undo; the pen keeps drawing until you put it down, Shift draws squares, circles and 45° arrows, and the lock keeps other tools picked; saved at the original size as PNG or JPG
- Stickers (Edit PDF, Annotate image, video editor): marks, numbers, speech bubbles, emoji, and your own PNG / SVG / WebP pictures and saved signatures (kept in this browser)
- Images to GIF (or MP4)
- A link to [Photopea](https://www.photopea.com/) for editing single images

**Video**
- Compress a video (to a target size), grab a frame at full size, video to GIF (a player: drag the start and end handles on the timeline, play loops the part, I / O keys, frame steps), speed up / slow down

- Speech to text: audio or video to a transcript (`.txt`) and subtitles (`.srt`, `.vtt`) with faster-whisper; models
  large-v3-turbo (default), large-v3, medium, small and Breeze-ASR-25 (Taiwanese Mandarin); language detected or
  chosen; Chinese comes out in Traditional characters; silence is skipped (local version, needs the speech component)


**Settings** (the gear in the header; a page, also on the web version): the language, and one font pair (a Latin font and a
Chinese font, typed, picked from the fonts installed on the computer where the browser supports it, or uploaded as a
TTF / OTF / WOFF file kept in the browser) used for video subtitles, watermarks and page numbers. In the local version it
also installs the optional components, each into its own virtual
environment under `~/.local/share/yatb/` (`%LOCALAPPDATA%\yatb` on Windows; `YATB_DATA` overrides), shows their size,
removes them, or points to a Python you already have (a field per component, saved in `config.json` there). Workers
in `workers/` run in that environment and report progress to the page.

**Video editor** (in the Video section; multi-track, like a small CapCut)
- Several videos, music and images in a media bin; drag them onto the timeline
- Tracks for video, audio (any number), stickers (any number) and subtitles
- Clips can be moved, trimmed at both ends, split and deleted; they snap to the playhead and to each other;
  "Close gaps" keeps the video track without holes
- A video's sound is its own clip on an audio track, linked to the video; detach it to move it separately
- Right-click a clip: speed (0.25×–3×), detach / link audio, mute, duplicate, split, delete
- Stickers: drag, resize and rotate them on the preview; set how long they show on the timeline
- Subtitles: one style for all (the font pair from Settings, size, colour, outline or background box, position — drag it on the preview);
  import / export `.srt`; **Auto subtitles** fills the subtitle track from the selected clip's speech (local version)
- Wheel scrolls the timeline, Shift+wheel scrolls the tracks, Ctrl+wheel zooms, Alt+wheel over a clip changes its length
- Frame size is set in the editor (original, or a preset such as 1920×1080 or 1080×1920), so the preview
  shows the real frame; export MP4; save and open the project as a `.json` file; undo / redo
- Videos the browser cannot play, or that seek slowly (few keyframes, e.g. screen recordings), are previewed from an
  H.264 copy made on import (a keyframe every second); the export still uses the original

## Files

| File | What |
|---|---|
| `yatb.py` | the local server (serves the page, runs Ghostscript / ffmpeg jobs) |
| `yatb_ai.py`, `workers/` | optional AI components: virtual environments, installer, speech worker |
| `web/js/core.js` | shared parts: server calls, page thumbnails, drag-and-drop lists, results |
| `web/js/general.js`, `markdown.js`, `pdf-tools.js`, `pdf-edit.js`, `media.js`, `photo.js`, `gifclip.js`, `editor.js` | the tools |
| `web/js/edit-core.js`, `stickers.js` | what Edit PDF and Annotate image share (selecting, moving, rotating, undo), and the sticker window |
| `web/js/app.js` | home page and switching between tools |
| `web/vendor/` | pdf-lib 1.17.1 (MIT), pdf.js 4.10.38 (Apache 2.0), Vditor 4.0.1 (MIT; with Lute, KaTeX, highlight.js), Turndown 7.2.5 and turndown-plugin-gfm 1.0.2 (MIT), Readability 0.6.0 (Apache 2.0), Trystero 0.27 (MIT, bundled with noble-secp256k1), qrcode-generator (MIT), jsQR 1.4.0 (Apache 2.0) |

---

## 中文說明

一個在瀏覽器裡用的工具箱，檔案都留在自己電腦上。

**啟動**：`python3 yatb.py`，會自動打開瀏覽器。按 Ctrl+C 結束；關掉網頁幾分鐘後也會自己結束（加 `--keep` 就不會）。Windows 雙擊 `yatb.bat`。

**讓同網路的其他裝置用**：`python3 yatb.py --host 0.0.0.0`（這台電腦所有網路）或 `--host 100.101.102.103`（只開其中一個位址，例如 Tailscale）。啟動時會印出其他裝置要開的網址。能連的只有這台電腦和 `--allow` 列的網段（預設是私有網路：家裡／辦公室的區網和 Tailscale），例如 `--allow 192.168.1.0/24` 只讓那個區網連。其他裝置可以用所有工具處理自己拖進來的檔案；但讀這台電腦裡的路徑、在「設定 → 元件」安裝或指定程式、關掉伺服器，只能在執行 `yatb.py` 的那台電腦上做，從其他裝置貼的連結也只能是公開網站。沒有登入，允許的網段裡誰打開網址都能用，所以 `--allow` 只放信得過的網路。沒有螢幕的機器加 `--no-browser --keep`。

**需要**：Python 3（不用另外裝套件）、Ghostscript、ffmpeg。有裝 MuPDF（`mutool`）的話，塗黑只會刪掉框裡的內容。Ubuntu：`sudo apt install ghostscript ffmpeg imagemagick mupdf-tools`。

**網頁版**：<https://bigbluew.github.io/yet-another-toolbox/>（每次推上 GitHub 會自動更新）。在瀏覽器裡跑的功能都能用（PDF 工具除了壓縮和密碼；圖片和 PDF 的格式轉換、隱藏資訊、剪貼簿檢視、Markdown 編輯器、網頁轉 Markdown；改尺寸、拼圖、去背、影片截圖），要 ffmpeg 或 Ghostscript 的功能會劃掉（影片剪輯輸出要 ffmpeg，所以也劃掉）。在自己電腦上用 `python3 yatb.py --static` 可以看網頁版的樣子。

**放檔案**：拖到頁面任何地方、點一下選，或 Ctrl+V 貼上（複製的檔案、截圖、檔案連結、檔案路徑都可以；本機版會自己下載連結、讀路徑，網頁版只能抓允許的網站）。可以放多個檔案的工具也收 zip，會自動解壓縮、讀裡面的檔案。

**找工具**：右上角的放大鏡（或按 `/`），工具名稱、格式（例如 gif、heic）和其他說法都找得到。

**我的最愛**：首頁卡片右上角的星星可以加到最上面的「我的最愛」，拖動排順序（存在這個瀏覽器）。

**通用**：格式轉換（任何圖片、影片、聲音、PDF，只列出全部檔案都能轉的格式；ICO 可選尺寸）、查看・移除隱藏資訊（列出拍攝地點、相機、時間、作者等，再一鍵刪掉，畫質不變）、QR code（輸入文字或網址產生，可改前景色、背景色和大小，中間可放圖示（可調大小、有底墊，放圖示時自動用最高容錯 H），下載 PNG 或 SVG；也能讀取圖片（選檔、拖進來、Ctrl+V）或用鏡頭讀；鏡頭按了才會開；網頁版也能用）、剪貼簿檢視（Ctrl+V 或拖進來，列出每一種格式的內容，每一種都可以單獨複製或下載）、Markdown 編輯器（Vditor；看和改在同一個畫面，像 Typora；可開啟、拖進來、Ctrl+S 存回原檔（Chrome，其他瀏覽器是下載）、貼圖片會嵌進檔案（編輯器裡只顯示短連結，大圖不會卡）、表格邊緣的「+」可加列加欄、右鍵選單（格式、插入、表格操作；Shift+右鍵是瀏覽器原本的選單）、匯出 PDF（開列印視窗，選「另存為 PDF」）、數學式和程式碼上色可離線用、草稿重新整理不會不見；不含流程圖等圖表；別的工具產生的 .md 可以「接著用」）、網頁轉 Markdown（Turndown + Readability；.html 檔、貼上網頁內容或網址，表格和程式碼會保留，可只留文章主體；可預覽、複製、下載或在編輯器開啟；本機版自己下載網址，網頁版只能讀允許的網站）、裝置互傳（加檔案拿到 6 位數代碼和 QR code，另一台裝置輸入代碼或掃描就能收，檔案在兩個瀏覽器之間直接傳，手機開網頁版也行；代碼 10 分鐘內有效、一台裝置連上就失效，還要代碼的主人按允許）。

**PDF**：合併・整理頁面（縮圖拖拉、多選、轉向、刪除、複製、空白頁、只存選的頁、復原）、壓縮、圖片轉 PDF、轉圖片・平面化、拆分（上面選頁拖到下面的檔案）、編輯 PDF（加文字、圖片、簽名、箭頭、方框、橢圓、畫筆、貼圖，可拖動、縮放、旋轉；方框和橢圓可填色，半透明填色可當螢光筆）、塗黑遮蔽（選文字、拉框或搜尋；有 MuPDF 只刪框裡的內容，沒有的話有塗黑的頁面轉成圖片）、頁碼（格式可自訂，用 {n}、{total}）、浮水印（都有即時預覽）、加／移除密碼（密碼打錯會提示）、裁切（比例選單的形狀照真實比例畫出）、一張印多頁、小冊子、影印機翻面。結果可以「接著用」另一個工具。

**圖片**：批次改尺寸（限制大小、百分比，或改成 A4、A5、Letter、16:9、1:1、相片和證件照尺寸，或用「+」加自己的尺寸；可裁切、補邊〔白、黑、透明、自選色〕或拉伸；只有一張圖時可以拖框選要留的部分；有即時預覽）、去背（純色背景）、拼圖（直、橫、格子，有預覽）、切圖（一張圖切成 1 × 3 輪播、3 × 3 九宮格或自訂格數，每格的形狀可選，拖框選範圍，檔名照發文順序）、相片排版（證件照或相片排在 4×6、A4 或自訂相紙上，自動排滿；每張照片可選尺寸、張數、裁切；可自由拖動；裁切線；存成 300 dpi 的 JPG 或 PDF）、標註圖片（箭頭、方框、橢圓、畫筆、文字、馬賽克、模糊、圖片、簽名、貼圖；可拖動、縮放、旋轉、復原；方框和橢圓可填色；畫筆會一直畫到放下為止，Shift 畫正方形、正圓、45° 箭頭，鎖頭讓其他工具也保持；用原尺寸存成 PNG 或 JPG）、多張圖轉 GIF。修單張圖用 Photopea。

**影片**：影片壓縮、影片截圖（原尺寸）、影片轉 GIF（有播放器和時間軸，拖兩個把手選片段，播放會循環該段，I／O 鍵、逐格）、加速／慢動作。

**語音轉文字**（影片區）：聲音或影片轉成文字稿（.txt）和字幕（.srt、.vtt），用 faster-whisper；模型有 large-v3-turbo（預設）、large-v3、medium、small、Breeze-ASR-25（台灣華語）；中文輸出繁體、可跳過靜音（本機版，要先在設定裝語音元件）。

**貼圖**（編輯 PDF、標註圖片、影片剪輯）：標記、數字、對話框、emoji，和自己的 PNG／SVG／WebP 圖片；簽名板畫的簽名也可以存進「我的貼圖」（都存在這個瀏覽器）。

**設定**（右上角齒輪，是一頁，網頁版也有）：切換語言；設定一組字型（一個英文字型加一個中文字型，可以輸入名稱、從這台電腦已安裝的字型挑（瀏覽器支援時）、或上傳 TTF / OTF / WOFF 檔存在瀏覽器裡），影片字幕、浮水印、頁碼都用它。本機版另外可以安裝可選的元件（各自放在 `~/.local/share/yatb/` 底下的獨立 venv，Windows 在 `%LOCALAPPDATA%\yatb`）、看大小、移除，或指定自己已有的 Python。影片剪輯的字幕軌有「自動字幕」。

**影片剪輯**（在「影片」裡，多軌）：多個影片、音樂、圖片；影片、音訊、貼圖、字幕軌；片段可以拖、裁頭尾、切開、刪除，會貼齊；「自動靠攏」；影片的聲音是獨立的音訊片段（可分離）；右鍵可以調速度、分離音訊、複製；貼圖在預覽畫面上拖、縮放、旋轉；字幕統一樣式（字型用設定裡那一組、大小、顏色、外框或底色、位置）；Alt+滾輪調長度、Shift+滾輪上下捲；畫面大小在編輯器裡設（原比例，或 1920×1080、1080×1920 等），預覽就是實際畫面；輸出 MP4；存專案；瀏覽器播不了或跳時間很慢的影片（例如螢幕錄影，關鍵影格很少）匯入時會自動轉一份預覽用的 H.264，輸出還是用原檔。

介面可以切換中文／English（右上角）。

## License

MIT. pdf-lib is MIT licensed (`web/vendor/pdf-lib.LICENSE.md`); pdf.js is Apache 2.0 (`web/vendor/pdfjs/LICENSE`). Vditor (`web/vendor/vditor/LICENSE`), Turndown and turndown-plugin-gfm are MIT; Readability is Apache 2.0 (`web/vendor/readability.LICENSE.md`); Trystero and qrcode-generator are MIT (`web/vendor/trystero.LICENSE.md`, `web/vendor/qrcode.LICENSE.md`); jsQR is Apache 2.0 (`web/vendor/jsqr.LICENSE`); the licences sit next to each library.
