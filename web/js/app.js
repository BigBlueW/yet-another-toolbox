// Page setup: home page, sections, the table of contents, switching tools, language.

const SECTIONS = { general: GENERAL_TOOLS, pdf: PDF_TOOLS, image: IMAGE_TOOLS, video: VIDEO_TOOLS };
const SECTION_TITLE = { general: { zh: "通用", en: "Any file" }, pdf: { zh: "PDF", en: "PDF" }, image: { zh: "圖片", en: "Images" }, video: { zh: "影片", en: "Video" } };
/** What kind of files a tool takes (for the home page's drop suggestions). */
const acceptOf = tool => tool.accept ?? PDF;
/** Whether a file dropped on the home page lights up a tool: its own test where "any file" is wider than what it can do. */
const homeTakes = (tool, f) => (tool.takes ? tool.takes(f) : accepts(acceptOf(tool), f));
const homeTakesZip = tool => homeTakes(tool, new File([], "a.zip", { type: "application/zip" }));
const findTool = (tab, id) => (SECTIONS[tab] ? SECTIONS[tab].find(x => x.id === id) : null);
/** Extra words a tool is found by (formats, other names); the titles and descriptions count too. */
const TOOL_KEYS = {
  convert: "轉檔 轉換 格式 heic heif jpeg jpg png webp svg avif bmp tiff ico gif mp4 webm mov mkv avi mp3 m4a wav ogg flac opus 音樂 聲音 影片 圖片 pdf",
  rename: "改名 重新命名 檔名 批次 批量 rename batch exif 日期 時間 編號 照片 date number",
  meta: "exif metadata gps 位置 地點 隱私 privacy 相機 作者",
  clipboard: "貼上 剪貼簿 paste html 複製 copy",
  pages: "合併 merge combine 排序 旋轉 rotate 刪頁 delete pages",
  compress: "壓縮 縮小 變小 smaller size",
  img2pdf: "jpg png 圖片 照片 photo",
  pdfimg: "png jpg 平面化 flatten 圖片",
  split: "拆分 分割 抽頁 extract",
  pdfedit: "簽名 signature sign 填表 form 文字 text 貼圖 sticker 圖片 註解 annotate",
  redact: "塗黑 遮蔽 刪除 隱私 privacy black",
  pagenum: "頁碼 page number 編號",
  watermark: "浮水印 機密 confidential stamp",
  protect: "密碼 加密 password encrypt lock",
  unlock: "密碼 解密 password decrypt",
  crop: "裁切 白邊 margin trim",
  nup: "縮印 列印 print 2合1 4合1",
  booklet: "小冊子 對折 列印 print",
  flip: "雙面 duplex 列印 print 翻面",
  imgresize: "縮放 尺寸 大小 resize scale 裁切 crop 比例 ratio a4 16:9 1:1 吋 inch",
  bgremove: "去背 背景 透明 transparent png",
  collage: "拼圖 合併 拼接 長圖 grid",
  imgsplit: "切圖 分割 九宮格 輪播 instagram ig carousel grid tiles 全景 panorama",
  photosheet: "證件照 大頭照 護照 1吋 2吋 相紙 4x6 列印 print id photo passport 排版",
  annotate: "標註 箭頭 框 文字 馬賽克 模糊 mosaic blur 截圖 screenshot 畫筆 pen",
  gifimages: "gif 動圖 動畫 mp4 animation",
  vcompress: "壓縮 縮小 mp4 smaller",
  vframe: "截圖 畫面 frame screenshot png jpg",
  gifvideo: "gif 動圖 動畫 animation",
  vspeed: "加速 慢動作 速度 speed slow",
  editor: "剪輯 剪接 剪片 字幕 合併 trim cut",
  asr: "語音 字幕 逐字稿 whisper srt vtt transcript subtitles",
  markdown: "md markdown 筆記 編輯器",
  html2md: "html 網頁 markdown md",
  transfer: "傳檔 互傳 手機 airdrop send",
  qr: "qr qrcode 條碼 掃描 scan",
};
/** Everything a tool can be found by, in lower case. */
const toolText = tool => [tool.title.zh, tool.title.en, tool.brief && tool.brief.zh, tool.brief && tool.brief.en, tool.desc && tool.desc.zh, tool.desc && tool.desc.en,
  tool.id, TOOL_KEYS[tool.id]].filter(Boolean).join(" ").toLowerCase();
/** Tools matching a search, best first: [{tab, tool}]. Every word must match; a match in the title ranks higher. */
function searchTools(q) {
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const hits = [];
  for (const tab of Object.keys(SECTIONS)) for (const tool of SECTIONS[tab]) {
    const text = toolText(tool);
    if (!words.every(w => text.includes(w))) continue;
    const title = (tool.title.zh + " " + tool.title.en).toLowerCase();
    hits.push({ tab, tool, score: words.filter(w => title.includes(w)).length * 2 - (isLocked(tool) ? 1 : 0) });
  }
  return hits.sort((a, b) => b.score - a.score);
}

/** Old addresses (from before the sections were split) -> [tab, tool]. */
const OLD_HASH = {
  "media/imgconvert": ["image", "imgresize"], "media/bgremove": ["image", "bgremove"], "media/gifimages": ["image", "gifimages"],
  "media/gifvideo": ["video", "gifvideo"], "media/vcompress": ["video", "vcompress"], "media/vaudio": ["general", "convert"],
  "media/vspeed": ["video", "vspeed"], "media": ["image"], "editor": ["video", "editor"],
};

const App = {
  tab: "home",
  tool: { general: "convert", pdf: "pages", image: "imgresize", video: "vcompress" },
  cleanup: null,
  editorReady: false,

  /** Shows a page (and a tool in it); incoming: files handed over from another tool or the home page. */
  open(tab, toolId, incoming) {
    const old = OLD_HASH[tab + (toolId ? "/" + toolId : "")] || (tab === "media" ? OLD_HASH.media : null);
    if (old) [tab, toolId] = old;
    if (!SECTIONS[tab] && tab !== "home" && tab !== "settings") tab = "home";
    // tools that cannot run here are not opened: explain instead (and stay where we are)
    if (SECTIONS[tab]) {
      const want = findTool(tab, toolId || this.tool[tab]);
      const usable = SECTIONS[tab].filter(x => !isLocked(x));
      let popup = null;
      if (want && isLocked(want)) {
        if (toolId || !usable.length) popup = toolId ? want.title : SECTION_TITLE[tab];
        else toolId = usable[0].id;
      }
      if (popup) {
        lockedPopup(popup);
        if (!this.shown) this.open("home");
        return;
      }
    }
    this.shown = true;
    if (tab === "settings" && this.tab !== "settings") this.before = this.tab;
    if (toolId && findTool(tab, toolId)) this.tool[tab] = toolId;
    this.tab = tab;
    const hash = "#" + tab + (SECTIONS[tab] ? "/" + this.tool[tab] : "");
    if (location.hash !== hash) history.replaceState(null, "", hash);
    const editing = tab === "video" && this.tool.video === "editor" && !isLocked(findTool("video", "editor"));
    $$("#tabs button").forEach(b => b.classList.toggle("active", b.dataset.tab === tab));
    $("#tab-home").classList.toggle("active", tab === "home");
    $("#tab-settings").classList.toggle("active", tab === "settings");
    $("#settings").classList.toggle("on", tab === "settings");
    $("#tab-tools").classList.toggle("active", !!SECTIONS[tab]);
    $("#tab-tools").classList.toggle("ed", editing);
    $("#tab-editor").classList.toggle("active", editing);
    if (this.cleanup) { this.cleanup(); this.cleanup = null; }
    setPageDrop(null);
    if (tab === "settings") { this.cleanup = settingsPage() || null; return; }
    App.homeFilter = null;
    HeaderSearch.sync();
    if (tab === "home") return home();
    this.drawToc();
    const body = $("#toolbody");
    body.innerHTML = "";
    if (editing) {
      if (!this.editorReady) { editorInit($("#tab-editor")); this.editorReady = true; }
      editorActivate();
      if (incoming && incoming.length) tlAddFiles(incoming);
      return;
    }
    const tool = findTool(tab, this.tool[tab]);
    body.classList.remove("enter");
    void body.offsetWidth;
    body.classList.add("enter");
    body.scrollTop = 0;
    document.title = L(tool.title) + " · Yet Another Toolbox";
    this.cleanup = tool.mount(body, incoming) || null;
  },

  drawToc() {
    const toc = $("#toc");
    toc.innerHTML = "";
    let g = 0;
    for (const tool of SECTIONS[this.tab]) {
      if (tool.group) toc.append(el("h4", {}, el("i", {}, String(++g).padStart(2, "0")), L(tool.group)));
      const locked = isLocked(tool);
      toc.append(el("button", { class: (tool.id === this.tool[this.tab] ? "active " : "") + (locked ? "locked" : ""), title: locked ? t("locked") : L(tool.title), onclick: () => this.open(this.tab, tool.id) },
        icon(tool.icon, 18), el("span", {}, L(tool.title)), locked ? icon("lock", 13) : null));
    }
    // on a phone the table of contents is a sideways strip: bring the open tool into view
    const on = toc.querySelector(".active");
    if (on && toc.scrollWidth > toc.clientWidth && toc.scrollHeight <= toc.clientHeight + 2) toc.scrollLeft = on.offsetLeft - (toc.clientWidth - on.offsetWidth) / 2;
  },
};

// ---------------------------------------------------------------- favourites (kept in this browser)

const Favs = {
  get() {
    try { return JSON.parse(localStorage.getItem("yatb.favs") || "[]").filter(k => findTool(...k.split("/"))); }
    catch (e) { return []; }
  },
  set(keys) { localStorage.setItem("yatb.favs", JSON.stringify(keys)); },
  toggle(key) { const f = this.get(); this.set(f.includes(key) ? f.filter(k => k !== key) : [...f, key]); },
};

// ---------------------------------------------------------------- home page

function home() {
  const root = $("#tab-home");
  document.title = "Yet Another Toolbox";
  let pending = null;   // files dropped on the home page, waiting for a tool
  let unzipped = null;  // the same with each zip replaced by the files in it (for tools that do not take zips)
  const forTool = tool => (pending && unzipped && !homeTakesZip(tool) ? unzipped : pending);
  let cards = [];
  const dropped = el("div", { class: "home-dropped" });
  const empty = el("p", { class: "home-empty" }, t("home.nomatch"));
  const openTool = (tab, tool) => {
    const files = pending && forTool(tool).filter(f => homeTakes(tool, f));
    App.open(tab, tool.id, files && files.length ? files : null);
  };

  const card = (tab, tool, n, inFavs) => {
    const locked = isLocked(tool), key = tab + "/" + tool.id;
    const fav = Favs.get().includes(key);
    const star = el("span", { class: "hstar nodrag" + (fav ? " on" : ""), role: "button", title: L(fav ? { zh: "從我的最愛移除", en: "Remove from favourites" } : { zh: "加到我的最愛", en: "Add to favourites" }),
      onclick: e => { e.stopPropagation(); Favs.toggle(key); drawFavs(); syncStars(); } }, icon("star", 17));
    const c = el("button", { class: "hcard" + (locked ? " locked" : ""), title: locked ? t("locked") : null, style: { animationDelay: Math.min(n * 30, 500) + "ms" }, onclick: () => {
      if (performance.now() - (SortList.lastDrop || 0) < 300) return; // the click that ends a drag does not open the tool
      openTool(tab, tool);
    } }, el("span", { class: "hicon" }, icon(tool.icon, 24)),
      el("span", { class: "htitle" }, L(tool.title), locked ? icon("lock", 14) : null),
      el("span", { class: "hdesc" }, L(tool.brief || tool.desc)), star); // the home page only says what a tool is
    c._locked = locked;
    c._text = toolText(tool);
    c._tool = tool;
    c._key = key;
    c._fav = inFavs;
    cards.push(c);
    return c;
  };
  const syncStars = () => {
    const f = Favs.get();
    for (const c of cards) {
      const on = f.includes(c._key), s = c.querySelector(".hstar");
      s.classList.toggle("on", on);
      s.title = L(on ? { zh: "從我的最愛移除", en: "Remove from favourites" } : { zh: "加到我的最愛", en: "Add to favourites" });
    }
  };

  // my favourites: drag to reorder; the section is not shown while it is empty
  const favNodes = new Map();
  const favGrid = el("div", { class: "hgrid favgrid" });
  const favSec = el("section", { class: "hsec favsec" }, el("h3", {}, el("i", {}, "★"), L({ zh: "我的最愛", en: "Favourites" })), favGrid);
  const favList = new SortList(favGrid, {
    group: "favs",
    node: k => {
      if (!favNodes.has(k)) { const [tab, id] = k.split("/"); favNodes.set(k, card(tab, findTool(tab, id), 0, true)); }
      return favNodes.get(k);
    },
    onChange: l => Favs.set(l.keys),
  });
  const drawFavs = () => {
    const keys = Favs.get();
    for (const [k, n] of favNodes) if (!keys.includes(k)) { favNodes.delete(k); cards = cards.filter(c => c !== n); }
    favList.set(keys);
    favList.select([]);
    favSec.classList.toggle("none", !keys.length);
    filter();
  };

  // a section shows its groups (the same as in the table of contents) with a small heading each
  const section = (tab, start, extra) => {
    const groups = [];
    for (const tool of SECTIONS[tab]) {
      if (tool.group || !groups.length) groups.push({ title: tool.group, tools: [] });
      groups[groups.length - 1].tools.push(tool);
    }
    let n = start * 6;
    return el("section", { class: "hsec" },
      el("h3", {}, el("i", {}, String(start).padStart(2, "0")), L(SECTION_TITLE[tab])),
      groups.map(g => el("div", { class: "hgroup" },
        groups.length > 1 && g.title && L(g.title) !== L(SECTION_TITLE[tab]) ? el("h4", { class: "hgroup-title" }, L(g.title)) : null,
        el("div", { class: "hgrid" }, g.tools.map(tool => card(tab, tool, n++))))),
      extra || null);
  };

  const filter = () => {
    const q = HeaderSearch.query().toLowerCase();
    let shown = 0;
    for (const c of cards) {
      const okText = !q || q.split(/\s+/).every(w => c._text.includes(w));
      const okFile = !pending || (!c._locked && forTool(c._tool).some(f => homeTakes(c._tool, f)));
      c.classList.toggle("hide", !okText);
      c.classList.toggle("dim", !okFile);
      c.classList.toggle("match", !!pending && okFile);
      if (okText && !c._fav) shown++;
    }
    const extOk = !q || q.split(/\s+/).every(w => extCard._text.includes(w));
    extCard.classList.toggle("hide", !extOk);
    extCard.classList.toggle("dim", !!pending); // files dropped on the home page do not go to an outside website
    $$(".hsec, .hgroup", root).forEach(s => s.classList.toggle("hide", !$$(".hcard:not(.hide)", s).length));
    empty.style.display = shown ? "none" : "";
  };
  const setPending = async fs => {
    pending = fs;
    unzipped = null;
    if (fs && fs.some(isZip)) {
      const got = await openZips(fs);
      if (pending !== fs) return; // something else was dropped meanwhile
      unzipped = got;
    }
    dropped.innerHTML = "";
    if (fs) dropped.append(icon("file", 18), el("span", {}, t("home.dropped", { n: fs.length }) + " " + fs.slice(0, 3).map(f => f.name).join("、") + (fs.length > 3 ? "…" : "")),
      btn("x", t("home.cancel"), () => setPending(null), "ghost small"));
    dropped.classList.toggle("show", !!fs);
    filter();
  };

  // an outside website for editing one image: a card like the others, drawn in blue, at the end of the image section
  const extCard = el("a", { class: "hcard extcard", href: "https://www.photopea.com/", target: "_blank", rel: "noopener", style: { animationDelay: "500ms" } },
    el("span", { class: "hicon" }, icon("photopea", 44)),
    el("span", { class: "htitle" }, "Photopea", icon("external", 14)),
    el("span", { class: "hdesc" }, L({ zh: "修單張圖片（外部網站）", en: "Edit a single image (an outside website)" })));
  extCard._text = "photopea photoshop 修圖 編輯 圖片 edit image 外部";
  const imageSec = section("image", 3);
  [...imageSec.querySelectorAll(".hgrid")].pop().append(extCard);

  root.innerHTML = "";
  root.append(el("div", { class: "home" },
    el("div", { class: "home-hero" },
      el("h1", {}, t("home.title")),
      LOCAL ? null : el("p", { class: "home-banner" }, icon("lock", 15), el("span", {}, t("local.banner") + " ",
        el("a", { href: "https://github.com/BigBlueW/yet-another-toolbox", target: "_blank", rel: "noopener" }, "GitHub ↗"))),
      dropped),
    favSec,
    section("general", 1),
    section("pdf", 2),
    imageSec,
    section("video", 4),
    empty,
    credits()));
  drawFavs();
  setPageDrop("", fs => setPending(fs));
  filter();
  App.homeFilter = filter;
}

/** Thanks to the projects this toolbox is built on. */
function credits() {
  const a = (name, href, note) => el("li", {}, el("a", { href, target: "_blank", rel: "noopener" }, name), el("span", {}, " · " + note));
  return el("footer", { class: "credits" },
    el("h4", {}, L({ zh: "致謝", en: "Credits" })),
    el("ul", {},
      a("pdf-lib", "https://github.com/Hopding/pdf-lib", L({ zh: "寫 PDF（MIT）", en: "writing PDFs (MIT)" })),
      a("PDF.js", "https://github.com/mozilla/pdf.js", L({ zh: "畫 PDF 頁面（Apache 2.0）", en: "drawing PDF pages (Apache 2.0)" })),
      a("FFmpeg", "https://ffmpeg.org/", L({ zh: "影片、聲音、GIF（本機版）", en: "video, audio, GIF (local version)" })),
      a("Ghostscript", "https://www.ghostscript.com/", L({ zh: "壓縮 PDF、密碼（本機版）", en: "PDF compression, passwords (local version)" })),
      a("MuPDF", "https://mupdf.com/", L({ zh: "塗黑時刪掉文字（本機版，有裝才用）", en: "removing text when redacting (local version, if installed)" })),
      a("ImageMagick", "https://imagemagick.org/", L({ zh: "圖片轉檔（本機版，有裝才用）", en: "image conversion (local version, if installed)" })),
      a("Vditor", "https://github.com/Vanessa219/vditor", L({ zh: "Markdown 編輯器（MIT，含 Lute、KaTeX、highlight.js）", en: "Markdown editor (MIT, with Lute, KaTeX, highlight.js)" })),
      a("Turndown", "https://github.com/mixmark-io/turndown", L({ zh: "網頁轉 Markdown（MIT）", en: "web page to Markdown (MIT)" })),
      a("Readability", "https://github.com/mozilla/readability", L({ zh: "抓出網頁主要內容（Apache 2.0）", en: "finding a page's main content (Apache 2.0)" })),
      a("faster-whisper", "https://github.com/SYSTRAN/faster-whisper", L({ zh: "語音轉文字（本機版，要另外安裝，MIT）", en: "speech to text (local version, installed separately, MIT)" })),
      a("Noto Serif TC", "https://fonts.google.com/noto/specimen/Noto+Serif+TC", L({ zh: "字型（OFL）", en: "font (OFL)" })),
      a("LXGW WenKai TC", "https://github.com/lxgw/LxgwWenkaiTC", L({ zh: "字型（OFL）", en: "font (OFL)" })),
      a("Trystero", "https://github.com/dmotz/trystero", L({ zh: "裝置互傳：讓兩台裝置找到彼此（MIT）", en: "send to device: lets two devices find each other (MIT)" })),
      a("qrcode-generator", "https://github.com/kazuhikoarase/qrcode-generator", L({ zh: "產生 QR code（MIT）", en: "making QR codes (MIT)" })),
      a("jsQR", "https://github.com/cozmo/jsQR", L({ zh: "讀取 QR code（瀏覽器沒有內建時用，Apache 2.0）", en: "reading QR codes (when the browser has none built in, Apache 2.0)" })),
      a("JetBrains Mono", "https://www.jetbrains.com/lp/mono/", L({ zh: "字型（OFL）", en: "font (OFL)" })),
      a("Photopea", "https://www.photopea.com/", L({ zh: "修單張圖片的外部網站（只是連結；卡片用它的標誌）", en: "an outside website for editing an image (a link only; the card uses its mark)" }))),
    el("p", {}, "Yet Another Toolbox · MIT · ", el("a", { href: "https://github.com/BigBlueW/yet-another-toolbox", target: "_blank", rel: "noopener" }, "GitHub")));
}

// ---------------------------------------------------------------- search box in the header

/** A search button that opens into a box; on the home page it filters the cards, elsewhere it lists matching tools. */
const HeaderSearch = (() => {
  const wrap = $("#hsearch");
  const input = el("input", { type: "search", class: "hs-input", placeholder: t("home.search"), autocomplete: "off", spellcheck: "false" });
  const list = el("div", { class: "hs-list", role: "listbox" });
  const toggle = el("button", { class: "btn icon hs-btn", type: "button", title: L({ zh: "找工具（/）", en: "Find a tool (/)" }), onclick: () => (wrap.classList.contains("open") && !input.value ? close() : open()) }, icon("search", 19));
  wrap.append(toggle, input, list);
  let hits = [], cur = 0;
  const open = () => { wrap.classList.add("open"); document.body.classList.add("hs-open"); input.focus(); draw(); };
  const close = () => {
    input.value = ""; wrap.classList.remove("open"); document.body.classList.remove("hs-open"); list.innerHTML = ""; list.classList.remove("show");
    if (App.homeFilter) App.homeFilter();
  };
  const go = h => { close(); App.open(h.tab, h.tool.id); };
  const draw = () => {
    if (App.homeFilter) { App.homeFilter(); list.classList.remove("show"); return; }
    hits = searchTools(input.value).slice(0, 12); cur = 0;
    list.replaceChildren(...hits.map((h, i) => el("button", { type: "button", class: "hs-item" + (i === cur ? " on" : "") + (isLocked(h.tool) ? " locked" : ""), onmousedown: e => e.preventDefault(), onclick: () => go(h) },
      icon(h.tool.icon, 17), el("span", { class: "hs-title" }, L(h.tool.title)), el("span", { class: "hs-sec" }, L(SECTION_TITLE[h.tab])))));
    if (input.value.trim() && !hits.length) list.append(el("div", { class: "hs-none" }, t("home.nomatch")));
    list.classList.toggle("show", !!input.value.trim());
  };
  const mark = () => $$(".hs-item", list).forEach((b, i) => b.classList.toggle("on", i === cur));
  input.addEventListener("input", draw);
  input.addEventListener("keydown", e => {
    if (e.key === "Escape") { e.preventDefault(); close(); input.blur(); }
    else if (e.key === "ArrowDown" && hits.length) { e.preventDefault(); cur = (cur + 1) % hits.length; mark(); }
    else if (e.key === "ArrowUp" && hits.length) { e.preventDefault(); cur = (cur + hits.length - 1) % hits.length; mark(); }
    else if (e.key === "Enter") {
      e.preventDefault();
      if (App.homeFilter) { const c = $(".hgrid:not(.favgrid) .hcard:not(.hide):not(.locked)", $("#tab-home")); if (c) { close(); c.click(); } }
      else if (hits[cur]) go(hits[cur]);
    }
  });
  // a click anywhere else closes it (when nothing is typed, or the list is showing)
  document.addEventListener("pointerdown", e => { if (wrap.classList.contains("open") && !wrap.contains(e.target) && (!App.homeFilter || !input.value)) close(); });
  window.addEventListener("keydown", e => {
    if (e.key === "/" && !isTyping(e) && !document.querySelector("dialog[open]") && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); open(); }
  });
  return {
    query: () => input.value.trim(),
    /** Called when the page changes: a search for tools is finished, the home page keeps its filter. */
    sync() { if (App.tab !== "home" && wrap.classList.contains("open")) close(); },
    relabel() { input.placeholder = t("home.search"); toggle.title = L({ zh: "找工具（/）", en: "Find a tool (/)" }); },
  };
})();

// ---------------------------------------------------------------- language, start

function setLang(lang) {
  LANG = lang;
  localStorage.setItem("yatb.lang", lang);
  document.documentElement.lang = lang === "zh" ? "zh-Hant" : "en";
  applyI18n();
  if (typeof HeaderSearch !== "undefined") HeaderSearch.relabel();
  if (App.editorReady) editorRelabel();
}

$$("#tabs button").forEach(b => b.onclick = () => App.open(b.dataset.tab));
window.addEventListener("hashchange", () => {
  const [tab, tool] = location.hash.slice(1).split("?")[0].split("/");
  if (tab !== App.tab || (tool && tool !== App.tool[tab])) App.open(tab, tool);
});

setLang(LANG);
(async () => {
  if (LOCAL) {
    try { CAPS = await API.get("/api/caps"); } catch (e) { /* server gone */ }
  }
  const [tab, tool] = location.hash.slice(1).split("?")[0].split("/");
  App.open(tab || "home", tool);
})();
