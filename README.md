# Yet Another Toolbox

A toolbox that runs in your browser and keeps your files on your own computer: PDF tools, image and video tools,
and a small video editor with subtitles. Yes, many tools like this exist; this one is built for my own needs.

**Web version: <https://bigbluew.github.io/yet-another-toolbox/>**

<details>
<summary><b>中文說明</b> — 點擊展開</summary>

一個在瀏覽器裡用的工具箱，檔案都留在自己的電腦上：PDF、圖片和影片工具，加上一個可以上字幕的小型影片剪輯。這類工具很多，這個是照我自己的需要做的。

**網頁版：<https://bigbluew.github.io/yet-another-toolbox/>**

### 功能

- **通用**：格式轉換、查看・移除隱藏資訊、裝置互傳、QR code、剪貼簿檢視、Markdown 編輯器、網頁轉 Markdown
- **PDF**：合併・整理頁面、壓縮、圖片轉 PDF、轉圖片、拆分、編輯（文字、圖片、簽名、圖形）、塗黑遮蔽、頁碼、浮水印、加／移除密碼、裁切、一張印多頁、小冊子
- **圖片**：批次改尺寸、去背、拼圖、切圖、相片排版、標註圖片、轉 GIF
- **影片**：壓縮、截圖、轉 GIF、變速、語音轉文字（字幕）
- **影片剪輯**：多軌時間軸，可放影片、音樂、圖片、貼圖和字幕，輸出 MP4

### 開始

```
python3 yatb.py
```

會自動打開瀏覽器（`http://127.0.0.1:8765/`）。按 Ctrl+C 結束，關掉網頁幾分鐘後也會自己結束。Windows 雙擊 `yatb.bat`。

需要 Python 3.8 以上（只用標準函式庫）、Ghostscript、ffmpeg；ImageMagick 和 MuPDF 可選。Ubuntu：

```
sudo apt install ghostscript ffmpeg imagemagick mupdf-tools
```

語音轉文字是可選的元件，從頁面右上角的齒輪安裝。

### 選項

| 選項 | 作用 |
|---|---|
| `--port 8765` | 埠號（被占用就往後找） |
| `--no-browser` | 不自動打開瀏覽器 |
| `--keep` | 關掉網頁後不要自己結束 |
| `--static` | 用網頁版的樣子顯示（需要伺服器的工具會鎖住） |
| `--host 0.0.0.0` | 讓同網路的其他裝置也能用（也可以填這台電腦的某個位址，例如 Tailscale） |
| `--allow 192.168.1.0/24` | 搭配 `--host`：允許連線的網段，用逗號分隔；預設是私有網路（區網和 Tailscale） |

用 `--host` 時，其他裝置可以用所有工具處理自己放進來的檔案；但讀這台電腦裡的路徑、安裝元件、關掉伺服器只能在這台電腦上做。沒有登入，所以 `--allow` 只放信得過的網路。沒有螢幕的機器加 `--no-browser --keep`。

### 網頁版

在瀏覽器裡跑的工具網頁版都能用。需要 ffmpeg 或 Ghostscript 的工具（影片工具、影片剪輯、語音轉文字、PDF 壓縮和密碼）要用本機版。

### 隱私

檔案不會上傳到網路。頁面只跟 `yatb.py` 開的伺服器溝通，伺服器結束時會刪掉工作檔。

</details>

## Features

- **Any file**: convert formats, view and remove hidden information, send files to another device, QR codes,
  clipboard inspector, Markdown editor, web page to Markdown
- **PDF**: merge and arrange pages, compress, images to PDF, PDF to images, split, edit (text, images, signatures,
  shapes), redact, page numbers, watermark, add / remove password, crop, pages per sheet, booklet
- **Images**: batch resize, remove background, collage, split into tiles, photo sheet, annotate, images to GIF
- **Video**: compress, grab a frame, video to GIF, change speed, speech to text (subtitles)
- **Video editor**: a multi-track timeline for videos, music, images, stickers and subtitles; exports MP4

## Start

```
python3 yatb.py
```

It opens the toolbox in your browser (`http://127.0.0.1:8765/`). Press Ctrl+C to stop; it also stops a few minutes
after you close the page. On Windows, double-click `yatb.bat`.

Needs Python 3.8+ (standard library only), Ghostscript and ffmpeg; ImageMagick and MuPDF are optional. On Ubuntu:

```
sudo apt install ghostscript ffmpeg imagemagick mupdf-tools
```

Speech to text is an optional component, installed from the gear at the top right of the page.

## Options

| Option | What it does |
|---|---|
| `--port 8765` | port (the next free one is used if it is taken) |
| `--no-browser` | do not open the browser |
| `--keep` | keep running after the page is closed |
| `--static` | show the page as the web version would (tools that need the server are locked) |
| `--host 0.0.0.0` | let other devices on your network use it (or give one address of this computer, e.g. Tailscale) |
| `--allow 192.168.1.0/24` | with `--host`: comma-separated networks that may connect; default: private networks (LAN, Tailscale) |

With `--host`, other devices can use every tool on the files they add; reading paths on this computer, installing
components and stopping the server work only on this computer. There is no login, so keep `--allow` to networks you
trust. On a machine without a screen, add `--no-browser --keep`.

## Web version

Everything that runs in the browser works on the web version. Tools that need ffmpeg or Ghostscript (the video tools,
the video editor, speech to text, PDF compression and passwords) need the local version.

## Privacy

Nothing is uploaded to the internet. The page talks only to the server started by `yatb.py`, which deletes its working
files when it stops.

## License

MIT. Bundled libraries keep their own licences, next to each library in `web/vendor/`: pdf-lib, Vditor, Turndown,
Trystero and qrcode-generator (MIT); pdf.js, Readability and jsQR (Apache 2.0).
