// UI strings. Tool texts live next to each tool as {zh, en} pairs.
const STRINGS = {
  zh: {
    "tab.pdf": "PDF", "tab.media": "圖片・影片", "tab.editor": "影片剪輯",
    "link.photopea": "Photopea（修圖）↗", "quit": "關閉", "quit.done": "已關閉，可以關掉這個分頁。",
    "drop": "把檔案拖到這裡，或點一下選檔案", "drop.more": "再加檔案", "run": "開始", "clear": "清空",
    "running": "處理中…", "uploading": "上傳到本機伺服器…", "done": "完成", "download": "下載", "open": "開啟",
    "need.files": "請先加入檔案", "need.one": "這個工具一次處理一個檔案", "up": "上移", "down": "下移", "remove": "移除",
    "nothing.server": "這個功能需要 {x}，但這台電腦找不到。", "result.size": "{a} → {b}",
    "local.note": "檔案只在這台電腦上處理，不會上傳到網路。",
    "group.organize": "整理", "group.edit": "編輯", "group.convert": "轉換", "group.security": "安全",
    "group.image": "圖片", "group.video": "影片",
  },
  en: {
    "tab.pdf": "PDF", "tab.media": "Images & Video", "tab.editor": "Video editor",
    "link.photopea": "Photopea (image editing) ↗", "quit": "Quit", "quit.done": "Stopped. You can close this tab.",
    "drop": "Drop files here, or click to choose", "drop.more": "Add more files", "run": "Run", "clear": "Clear",
    "running": "Working…", "uploading": "Sending to the local server…", "done": "Done", "download": "Download", "open": "Open",
    "need.files": "Add some files first", "need.one": "This tool takes one file at a time", "up": "Up", "down": "Down", "remove": "Remove",
    "nothing.server": "This needs {x}, which was not found on this computer.", "result.size": "{a} → {b}",
    "local.note": "Files are processed on this computer only; nothing is uploaded to the internet.",
    "group.organize": "Organize", "group.edit": "Edit", "group.convert": "Convert", "group.security": "Security",
    "group.image": "Images", "group.video": "Video",
  },
};

let LANG = localStorage.getItem("yatb.lang") || (navigator.language.startsWith("zh") ? "zh" : "en");

function t(key, vars) {
  let s = (STRINGS[LANG] && STRINGS[LANG][key]) || STRINGS.en[key] || key;
  if (vars) for (const k in vars) s = s.replace("{" + k + "}", vars[k]);
  return s;
}

/** Picks the current language from a {zh, en} pair (or returns a plain string as is). */
function L(pair) {
  if (pair == null) return "";
  if (typeof pair === "string") return pair;
  return pair[LANG] || pair.en || pair.zh || "";
}

function applyI18n(root) {
  (root || document).querySelectorAll("[data-i18n]").forEach(el => { el.textContent = t(el.dataset.i18n); });
  (root || document).querySelectorAll("[data-i18n-title]").forEach(el => { el.title = t(el.dataset.i18nTitle); });
}
