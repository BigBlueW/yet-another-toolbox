// Shared UI strings. Tool texts sit next to each tool as {zh, en} pairs; pick one with L().
const STRINGS = {
  zh: {
    "tab.home": "首頁", "tab.general": "通用", "tab.pdf": "PDF", "tab.image": "圖片", "tab.video": "影片", "tab.editor": "影片剪輯",
    "home.search": "找工具…",
    "home.dropped": "{n} 個檔案，選一個工具：", "home.cancel": "取消", "home.nomatch": "工具不存在",
    "drop.title": "把檔案拖進來", "drop.sub": "或點一下、貼上", "drop.release": "放開，加入檔案",
    "add": "加檔案", "clear": "清空", "change": "換檔案", "run": "開始", "save": "儲存成 PDF", "download": "下載",
    "open": "開啟", "then": "傳到…", "running": "處理中…", "uploading": "傳給本機伺服器…", "done": "完成",
    "pages": "{n} 頁", "selected": "已選 {n}", "remove": "移除", "undo": "復原", "redo": "重做",
    "local.only": "靜態網頁版不能用這個功能",
    "local.how": "請從 GitHub 下載並在自己的電腦繼續使用。",
    "local.get": "GitHub", "local.banner": "靜態網頁版部分功能受限；完整版請在自己的電腦上執行：", "locked": "靜態網頁版不能用",
    "ok": "確定", "missing.short": "套件缺失。",
    "missing": "這台電腦無法找到 {x}，此功能無法使用。",
    "err.pdf": "PDF 無法開啟", "err.locked": "PDF 無法開啟（請先解密）",
    "preview": "預覽", "options": "設定", "result": "結果",
  },
  en: {
    "tab.home": "Home", "tab.general": "Any file", "tab.pdf": "PDF", "tab.image": "Images", "tab.video": "Video", "tab.editor": "Video editor",
    "home.search": "Find a tool…",
    "home.dropped": "{n} file(s). Pick a tool:", "home.cancel": "Cancel", "home.nomatch": "No tool matches",
    "drop.title": "Drop files here", "drop.sub": "or click, or paste", "drop.release": "Release to add",
    "add": "Add files", "clear": "Clear", "change": "Other files", "run": "Run", "save": "Save as PDF", "download": "Download",
    "open": "Open", "then": "Send to…", "running": "Working…", "uploading": "Sending to the local server…", "done": "Done",
    "pages": "{n} pages", "selected": "{n} selected", "remove": "Remove", "undo": "Undo", "redo": "Redo",
    "local.only": "Not available on the static web version",
    "local.how": "Download it from GitHub and keep using it on your computer.",
    "local.get": "GitHub", "local.banner": "Some tools are limited on the static web version. For everything, run it on your own computer:", "locked": "Not on the static web version",
    "ok": "OK", "missing.short": "A required package is missing.",
    "missing": "{x} was not found on this computer, so this tool cannot run.",
    "err.pdf": "Cannot open this PDF", "err.locked": "Cannot open the PDF (remove the password first)",
    "preview": "Preview", "options": "Settings", "result": "Result",
  },
};

let LANG = localStorage.getItem("yatb.lang") || (navigator.language.startsWith("zh") ? "zh" : "en");

function t(key, vars) {
  let s = (STRINGS[LANG] && STRINGS[LANG][key]) || STRINGS.en[key] || key;
  if (vars) for (const k in vars) s = s.replace("{" + k + "}", vars[k]);
  if (LANG === "en" && vars && vars.n === 1) s = s.replace(/^1 (page|file)s\b/, "1 $1");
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
