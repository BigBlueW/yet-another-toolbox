// Page setup: home page, sections, the table of contents, switching tools, language.

const SECTIONS = { pdf: PDF_TOOLS, media: MEDIA_TOOLS };
const EDITOR_CARD = { id: "editor", icon: "film", title: { zh: "影片剪輯", en: "Video editor" },
  desc: { zh: "剪片、調音量、上字幕（拖時間軸、匯入匯出 srt），輸出 MP4。", en: "Cut, set volumes and add subtitles (drag on the timeline, srt in and out); export MP4." } };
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
      if (incoming && incoming[0]) edLoad(incoming[0]);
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
      toc.append(el("button", { class: tool.id === this.tool[this.tab] ? "active" : "", onclick: () => this.open(this.tab, tool.id) }, icon(tool.icon, 18), el("span", {}, L(tool.title))));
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
    const c = el("button", { class: "hcard", style: { animationDelay: Math.min(n * 30, 500) + "ms" }, onclick: () => {
      const files = pending && pending.filter(f => accepts(acceptOf(tool.id), f));
      App.open(tab, tool.id, files && files.length ? files : null);
    } }, el("span", { class: "hicon" }, icon(tool.icon, 24)), el("span", { class: "htitle" }, L(tool.title)), el("span", { class: "hdesc" }, L(tool.desc)));
    c._text = [L(tool.title), L(tool.desc), tool.title.zh, tool.title.en, tool.desc.zh, tool.desc.en, tool.id].join(" ").toLowerCase();
    c._id = tool.id;
    cards.push(c);
    return c;
  };
  const section = (title, tab, tools, start) => el("section", { class: "hsec" },
    el("h3", {}, el("i", {}, String(start).padStart(2, "0")), title),
    el("div", { class: "hgrid" }, tools.map((tool, i) => card(tab, tool, start * 6 + i))));

  const filter = () => {
    const q = search.value.trim().toLowerCase();
    let shown = 0;
    for (const c of cards) {
      const okText = !q || q.split(/\s+/).every(w => c._text.includes(w));
      const okFile = !pending || pending.some(f => accepts(acceptOf(c._id), f));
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
      el("div", { class: "home-searchwrap" }, icon("zoomIn", 20), search),
      dropped),
    section(L({ zh: "PDF", en: "PDF" }), "pdf", PDF_TOOLS, 1),
    section(L({ zh: "圖片・影片", en: "Images & video" }), "media", MEDIA_TOOLS, 2),
    section(L({ zh: "剪輯", en: "Editing" }), "editor", [EDITOR_CARD], 3),
    empty,
    el("p", { class: "home-foot" }, el("a", { href: "https://www.photopea.com/", target: "_blank", rel: "noopener" }, "Photopea ↗"), " ",
      L({ zh: "可以修單張圖片。", en: "is there for editing single images." }))));
  // tools of the editor section open the editor itself
  $$(".hsec:nth-of-type(3) .hcard", root).forEach(c => { c.onclick = () => App.open("editor", null, pending && pending.filter(f => accepts(acceptOf("editor"), f))); });
  setPageDrop("", fs => setPending(fs));
  filter();
  search.focus({ preventScroll: true });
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
