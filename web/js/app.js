// Page setup: home page, sections, the table of contents, switching tools, language.

const SECTIONS = { pdf: PDF_TOOLS, media: MEDIA_TOOLS };
const EDITOR_CARD = { id: "editor", icon: "film", title: { zh: "影片剪輯", en: "Video editor" }, brief: { zh: "多軌剪輯影片", en: "Multi-track video editing" },
  desc: { zh: "多軌剪輯：字幕、貼圖、變速，輸出 MP4。", en: "Multi-track editing: subtitles, stickers, speed; export MP4." } };
/** What kind of files each tool takes (for the home page's drop suggestions). */
const ACCEPTS = { img2pdf: IMG, imgconvert: IMG, gifimages: IMG, gifvideo: VIDEO, vcompress: VIDEO, vaudio: VIDEO + ",audio/*", vspeed: VIDEO, editor: VIDEO + ",audio/*" };
const acceptOf = id => ACCEPTS[id] || PDF;

const App = {
  tab: "home",
  tool: { pdf: "pages", media: "imgconvert" },
  cleanup: null,
  editorReady: false,

  /** Shows a page (and a tool in it); incoming: files handed over from another tool or the home page. */
  open(tab, toolId, incoming) {
    if (!SECTIONS[tab] && tab !== "editor" && tab !== "home") tab = "home";
    // tools that cannot run here are not opened: explain instead (and stay where we are)
    if (SECTIONS[tab]) {
      const want = SECTIONS[tab].find(x => x.id === (toolId || this.tool[tab]));
      const usable = SECTIONS[tab].filter(x => !isLocked(x));
      let popup = null;
      if (want && isLocked(want)) {
        if (toolId || !usable.length) popup = toolId ? want.title : { zh: t("media.locked"), en: t("media.locked") };
        else toolId = usable[0].id;
      }
      if (popup) {
        lockedPopup(popup);
        if (!this.shown) this.open("home");
        return;
      }
    }
    this.shown = true;
    if (toolId && SECTIONS[tab] && SECTIONS[tab].some(x => x.id === toolId)) this.tool[tab] = toolId;
    this.tab = tab;
    const hash = "#" + tab + (SECTIONS[tab] ? "/" + this.tool[tab] : "");
    if (location.hash !== hash) history.replaceState(null, "", hash);
    $$("#tabs button").forEach(b => b.classList.toggle("active", b.dataset.tab === tab));
    $("#tab-home").classList.toggle("active", tab === "home");
    $("#tab-tools").classList.toggle("active", !!SECTIONS[tab]);
    $("#tab-editor").classList.toggle("active", tab === "editor");
    if (this.cleanup) { this.cleanup(); this.cleanup = null; }
    setPageDrop(null);
    if (tab === "home") return home();
    if (tab === "editor") {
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
    this.drawToc();
    const tool = SECTIONS[tab].find(x => x.id === this.tool[tab]);
    const body = $("#toolbody");
    body.innerHTML = "";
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
      toc.append(el("button", { class: (tool.id === this.tool[this.tab] ? "active " : "") + (locked ? "locked" : ""), title: locked ? t("locked") : null, onclick: () => this.open(this.tab, tool.id) },
        icon(tool.icon, 18), el("span", {}, L(tool.title)), locked ? icon("lock", 13) : null));
    }
  },
};

// ---------------------------------------------------------------- home page

function home() {
  const root = $("#tab-home");
  document.title = "Yet Another Toolbox";
  let pending = null;   // files dropped on the home page, waiting for a tool
  const cards = [];
  const search = el("input", { type: "text", class: "home-search", placeholder: t("home.search"), oninput: () => filter() });
  const dropped = el("div", { class: "home-dropped" });
  const empty = el("p", { class: "home-empty" }, t("home.nomatch"));

  const card = (tab, tool, n) => {
    const locked = isLocked(tool);
    const c = el("button", { class: "hcard" + (locked ? " locked" : ""), title: locked ? t("locked") : null, style: { animationDelay: Math.min(n * 30, 500) + "ms" }, onclick: () => {
      const files = pending && pending.filter(f => accepts(acceptOf(tool.id), f));
      App.open(tab, tool.id, files && files.length ? files : null);
    } }, el("span", { class: "hicon" }, icon(tool.icon, 24)),
      el("span", { class: "htitle" }, L(tool.title), locked ? icon("lock", 14) : null, tool.id === "editor" && !LOCAL ? el("span", { class: "partial" }, t("partial")) : null),
      el("span", { class: "hdesc" }, L(tool.brief || tool.desc))); // the home page only says what a tool is
    c._locked = locked;
    c._text = [L(tool.title), L(tool.desc), tool.title.zh, tool.title.en, tool.desc.zh, tool.desc.en, tool.id].join(" ").toLowerCase();
    c._id = tool.id;
    cards.push(c);
    return c;
  };
  const section = (title, tab, tools, start, extra) => el("section", { class: "hsec" },
    el("h3", {}, el("i", {}, String(start).padStart(2, "0")), title),
    el("div", { class: "hgrid" }, tools.map((tool, i) => card(tab, tool, start * 6 + i))),
    extra || null);

  const filter = () => {
    const q = search.value.trim().toLowerCase();
    let shown = 0;
    for (const c of cards) {
      const okText = !q || q.split(/\s+/).every(w => c._text.includes(w));
      const okFile = !pending || (!c._locked && pending.some(f => accepts(acceptOf(c._id), f)));
      c.classList.toggle("hide", !okText);
      c.classList.toggle("dim", !okFile);
      c.classList.toggle("match", !!pending && okFile);
      if (okText) shown++;
    }
    $$(".hsec", root).forEach(s => s.classList.toggle("hide", !$$(".hcard:not(.hide)", s).length));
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
    section(L({ zh: "PDF", en: "PDF" }), "pdf", PDF_TOOLS, 1),
    section(L({ zh: "圖片・影片", en: "Images & video" }), "media", MEDIA_TOOLS, 2,
      el("p", { class: "home-foot" }, L({ zh: "要修單張圖片，可以用 ", en: "To edit a single image, try " }),
        el("a", { href: "https://www.photopea.com/", target: "_blank", rel: "noopener" }, "Photopea ↗"), L({ zh: "（外部網站）。", en: " (an outside website)." }))),
    section(L({ zh: "剪輯", en: "Editing" }), "editor", [EDITOR_CARD], 3),
    empty,
    credits()));
  // tools of the editor section open the editor itself
  $$(".hsec:nth-of-type(3) .hcard", root).forEach(c => { c.onclick = () => App.open("editor", null, pending && pending.filter(f => accepts(acceptOf("editor"), f))); });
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
      a("ImageMagick", "https://imagemagick.org/", L({ zh: "圖片轉檔（本機版，有裝才用）", en: "image conversion (local version, if installed)" })),
      a("Noto Serif TC", "https://fonts.google.com/noto/specimen/Noto+Serif+TC", L({ zh: "字型（OFL）", en: "font (OFL)" })),
      a("LXGW WenKai TC", "https://github.com/lxgw/LxgwWenkaiTC", L({ zh: "字型（OFL）", en: "font (OFL)" })),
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

$$("#tabs button").forEach(b => b.onclick = () => App.open(b.dataset.tab));
$("#lang").onclick = () => { setLang(LANG === "zh" ? "en" : "zh"); if (App.tab !== "editor") App.open(App.tab); };
window.addEventListener("hashchange", () => { const [tab, tool] = location.hash.slice(1).split("/"); if (tab !== App.tab || (tool && tool !== App.tool[tab])) App.open(tab, tool); });

setLang(LANG);
(async () => {
  if (LOCAL) {
    try { CAPS = await API.get("/api/caps"); } catch (e) { /* server gone */ }
    // tell the server this page is still open (it stops by itself a while after the last page closes)
    setInterval(() => API.post("/api/ping").catch(() => {}), 20000);
    API.post("/api/ping").catch(() => {});
  }
  const [tab, tool] = location.hash.slice(1).split("/");
  App.open(tab || "home", tool);
})();
