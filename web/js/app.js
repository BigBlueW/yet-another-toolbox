// Page setup: home page, sections, the table of contents, switching tools, language.

const SECTIONS = { general: GENERAL_TOOLS, pdf: PDF_TOOLS, image: IMAGE_TOOLS, video: VIDEO_TOOLS };
const SECTION_TITLE = { general: { zh: "通用", en: "Any file" }, pdf: { zh: "PDF", en: "PDF" }, image: { zh: "圖片", en: "Images" }, video: { zh: "影片", en: "Video" } };
/** What kind of files a tool takes (for the home page's drop suggestions). */
const acceptOf = tool => tool.accept ?? PDF;
const findTool = (tab, id) => (SECTIONS[tab] ? SECTIONS[tab].find(x => x.id === id) : null);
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
    if (!SECTIONS[tab] && tab !== "home") tab = "home";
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
    if (toolId && findTool(tab, toolId)) this.tool[tab] = toolId;
    this.tab = tab;
    const hash = "#" + tab + (SECTIONS[tab] ? "/" + this.tool[tab] : "");
    if (location.hash !== hash) history.replaceState(null, "", hash);
    const editing = tab === "video" && this.tool.video === "editor";
    $$("#tabs button").forEach(b => b.classList.toggle("active", b.dataset.tab === tab));
    $("#tab-home").classList.toggle("active", tab === "home");
    $("#tab-tools").classList.toggle("active", !!SECTIONS[tab]);
    $("#tab-tools").classList.toggle("ed", editing);
    $("#tab-editor").classList.toggle("active", editing);
    if (this.cleanup) { this.cleanup(); this.cleanup = null; }
    setPageDrop(null);
    if (tab === "home") return home();
    this.drawToc();
    const body = $("#toolbody");
    body.innerHTML = "";
    if (editing) {
      if (!this.editorReady) { editorInit($("#tab-editor")); this.editorReady = true; }
      editorActivate();
      if (incoming && incoming.length) tlAddFiles(incoming);
      // the web version cannot export: say so once per visit
      if (!LOCAL && !sessionStorage.getItem("yatb.edweb")) {
        sessionStorage.setItem("yatb.edweb", "1");
        const d = modal(el("div", { class: "modal-icon" }, icon("film", 28)), el("h3", {}, t("ed.web.title")), el("p", {}, t("ed.web.body")),
          el("div", { class: "ed-pane-actions", style: { marginTop: "16px" } }, btn(null, t("ok"), () => d.close(), "primary")));
      }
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
  let cards = [];
  const search = el("input", { type: "text", class: "home-search", placeholder: t("home.search"), oninput: () => filter() });
  const dropped = el("div", { class: "home-dropped" });
  const empty = el("p", { class: "home-empty" }, t("home.nomatch"));
  const openTool = (tab, tool) => {
    const files = pending && pending.filter(f => accepts(acceptOf(tool), f));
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
      el("span", { class: "htitle" }, L(tool.title), locked ? icon("lock", 14) : null, tool.id === "editor" && !LOCAL ? el("span", { class: "partial" }, t("partial")) : null),
      el("span", { class: "hdesc" }, L(tool.brief || tool.desc)), star); // the home page only says what a tool is
    c._locked = locked;
    c._text = [L(tool.title), L(tool.desc), tool.title.zh, tool.title.en, tool.desc.zh, tool.desc.en, tool.id].join(" ").toLowerCase();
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
    const q = search.value.trim().toLowerCase();
    let shown = 0;
    for (const c of cards) {
      const okText = !q || q.split(/\s+/).every(w => c._text.includes(w));
      const okFile = !pending || (!c._locked && pending.some(f => accepts(acceptOf(c._tool), f)));
      c.classList.toggle("hide", !okText);
      c.classList.toggle("dim", !okFile);
      c.classList.toggle("match", !!pending && okFile);
      if (okText && !c._fav) shown++;
    }
    $$(".hsec, .hgroup", root).forEach(s => s.classList.toggle("hide", !$$(".hcard:not(.hide)", s).length));
    empty.style.display = shown ? "none" : "";
  };
  const setPending = fs => {
    pending = fs;
    dropped.innerHTML = "";
    if (fs) dropped.append(icon("file", 18), el("span", {}, t("home.dropped", { n: fs.length }) + " " + fs.slice(0, 3).map(f => f.name).join("、") + (fs.length > 3 ? "…" : "")),
      btn("x", t("home.cancel"), () => setPending(null), "ghost small"));
    dropped.classList.toggle("show", !!fs);
    filter();
  };

  root.innerHTML = "";
  root.append(el("div", { class: "home" },
    el("div", { class: "home-hero" },
      el("h1", {}, t("home.title")),
      LOCAL ? null : el("p", { class: "home-banner" }, icon("lock", 15), el("span", {}, t("local.banner") + " "),
        el("a", { href: "https://github.com/BigBlueW/yet-another-toolbox", target: "_blank", rel: "noopener" }, "GitHub ↗")),
      el("div", { class: "home-searchwrap" }, icon("zoomIn", 20), search),
      dropped),
    favSec,
    section("general", 1),
    section("pdf", 2),
    section("image", 3,
      el("p", { class: "home-foot" }, L({ zh: "要修單張圖片，可以用 ", en: "To edit a single image, try " }),
        el("a", { href: "https://www.photopea.com/", target: "_blank", rel: "noopener" }, "Photopea ↗"), L({ zh: "（外部網站）。", en: " (an outside website)." }))),
    section("video", 4),
    empty,
    credits()));
  drawFavs();
  setPageDrop("", fs => setPending(fs));
  filter();
  search.focus({ preventScroll: true });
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
      a("qrcode-generator", "https://github.com/kazuhikoarase/qrcode-generator", L({ zh: "裝置互傳的 QR code（MIT）", en: "the QR code in send to device (MIT)" })),
      a("JetBrains Mono", "https://www.jetbrains.com/lp/mono/", L({ zh: "字型（OFL）", en: "font (OFL)" }))),
    el("p", {}, "Yet Another Toolbox · MIT · ", el("a", { href: "https://github.com/BigBlueW/yet-another-toolbox", target: "_blank", rel: "noopener" }, "GitHub")));
}

// ---------------------------------------------------------------- language, start

function setLang(lang) {
  LANG = lang;
  localStorage.setItem("yatb.lang", lang);
  document.documentElement.lang = lang === "zh" ? "zh-Hant" : "en";
  $("#lang").textContent = lang === "zh" ? "EN" : "中文";
  applyI18n();
  if (App.editorReady) editorRelabel();
}

const editingNow = () => App.tab === "video" && App.tool.video === "editor";
$$("#tabs button").forEach(b => b.onclick = () => App.open(b.dataset.tab));
$("#lang").onclick = () => { setLang(LANG === "zh" ? "en" : "zh"); if (editingNow()) App.drawToc(); else App.open(App.tab); };
window.addEventListener("hashchange", () => {
  const [tab, tool] = location.hash.slice(1).split("?")[0].split("/");
  if (tab !== App.tab || (tool && tool !== App.tool[tab])) App.open(tab, tool);
});

setLang(LANG);
(async () => {
  if (LOCAL) {
    try { CAPS = await API.get("/api/caps"); } catch (e) { /* server gone */ }
    // tell the server this page is still open (it stops by itself a while after the last page closes)
    setInterval(() => API.post("/api/ping").catch(() => {}), 20000);
    API.post("/api/ping").catch(() => {});
  }
  const [tab, tool] = location.hash.slice(1).split("?")[0].split("/");
  App.open(tab || "home", tool);
})();
