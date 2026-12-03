// Shared UI strings. Tool texts sit next to each tool as {zh, en} pairs; pick one with L().
const STRINGS = {
  zh: {
    "tab.home": "首頁", "tab.general": "通用", "tab.pdf": "PDF", "tab.image": "圖片", "tab.video": "影片", "tab.editor": "影片剪輯",
    "home.title": "今天要處理什麼？", "home.search": "找工具…（例如：合併、GIF、字幕）",
    "home.dropped": "{n} 個檔案，選一個工具：", "home.cancel": "取消", "home.nomatch": "找不到這個工具",
    "drop.title": "把檔案拖進來", "drop.sub": "或點一下選檔案、Ctrl+V 貼上", "drop.release": "放開，加入檔案",
    "add": "加檔案", "clear": "清空", "change": "換檔案", "run": "開始", "save": "存成 PDF", "download": "下載",
    "open": "開啟", "then": "接著用", "running": "處理中", "uploading": "傳給本機伺服器", "done": "完成",
    "pages": "{n} 頁", "selected": "已選 {n}", "remove": "移除", "undo": "復原", "redo": "重做",
    "local.only": "網頁版不能用這個功能",
    "local.how": "它要用到 ffmpeg 或 Ghostscript。把工具箱下載到自己的電腦，執行 python3 yatb.py 就能用。",
    "local.get": "下載與說明（GitHub）↗", "local.banner": "這是網頁版：劃掉的功能要在自己電腦上執行才能用。", "locked": "網頁版不能用",
    "ok": "知道了", "missing.short": "這台電腦沒有裝需要的程式（ffmpeg 或 Ghostscript），所以不能用。",
    "partial": "網頁版不能輸出",
    "ed.web.title": "網頁版的影片剪輯", "ed.web.body": "可以剪片、拖時間軸、上字幕和貼圖、匯出字幕、存專案，但不能輸出影片（輸出要用 ffmpeg）。想輸出的話，存成專案，再用自己電腦上的版本打開輸出。",
    "missing": "這台電腦找不到 {x}，這個功能不能用。",
    "err.pdf": "這個 PDF 打不開", "err.locked": "這個 PDF 有密碼",
    "preview": "預覽", "options": "設定", "result": "結果",
  },
  en: {
    "tab.home": "Home", "tab.general": "Any file", "tab.pdf": "PDF", "tab.image": "Images", "tab.video": "Video", "tab.editor": "Video editor",
    "home.title": "What are we working on?", "home.search": "Find a tool… (merge, GIF, subtitles)",
    "home.dropped": "{n} file(s). Pick a tool:", "home.cancel": "Cancel", "home.nomatch": "No tool matches",
    "drop.title": "Drop files here", "drop.sub": "or click to choose, or paste with Ctrl+V", "drop.release": "Release to add",
    "add": "Add files", "clear": "Clear", "change": "Other files", "run": "Run", "save": "Save as PDF", "download": "Download",
    "open": "Open", "then": "Continue with", "running": "Working", "uploading": "Sending to the local server", "done": "Done",
    "pages": "{n} pages", "selected": "{n} selected", "remove": "Remove", "undo": "Undo", "redo": "Redo",
    "local.only": "Not available on the web version",
    "local.how": "It needs ffmpeg or Ghostscript. Download the toolbox and run python3 yatb.py on your computer to use it.",
    "local.get": "Download and instructions (GitHub) ↗", "local.banner": "This is the web version: crossed-out tools need to run on your own computer.", "locked": "Not on the web version",
    "ok": "OK", "missing.short": "A program it needs (ffmpeg or Ghostscript) is not installed on this computer.",
    "partial": "No export on the web version",
    "ed.web.title": "The video editor on the web version", "ed.web.body": "You can cut, arrange the timeline, add subtitles and stickers, export subtitles and save the project, but not export the video (that needs ffmpeg). To export, save the project and open it in the version on your own computer.",
    "missing": "{x} was not found on this computer, so this tool cannot run.",
    "err.pdf": "Cannot open this PDF", "err.locked": "This PDF has a password",
    "preview": "Preview", "options": "Settings", "result": "Result",
  },
};

let LANG = localStorage.getItem("yatb.lang") || (navigator.language.startsWith("zh") ? "zh" : "en");

function t(key, vars) {
  let s = (STRINGS[LANG] && STRINGS[LANG][key]) || STRINGS.en[key] || key;
  if (vars) for (const k in vars) s = s.replace("{" + k + "}", vars[k]);
  return s;
}

/** The current language's text from a {zh, en} pair (a plain string is returned as it is). */
function L(pair) {
  if (pair == null) return "";
  if (typeof pair === "string") return pair;
  return pair[LANG] || pair.en || pair.zh || "";
}

function applyI18n(root) {
  (root || document).querySelectorAll("[data-i18n]").forEach(e => { e.textContent = t(e.dataset.i18n); });
}
