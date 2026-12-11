// Markdown tools: an editor that is also the reader (Vditor, instant rendering), and web page -> Markdown (Turndown + Readability).
// Both run in the browser, so both work on the web version too.

const MD_TOOLS = [
  { id: "markdown", icon: "markdown", accept: ".md,.markdown,.mdown,.txt", group: { zh: "文件", en: "Documents" },
    title: { zh: "Markdown 編輯器", en: "Markdown editor" }, brief: { zh: "看和改在同一個畫面的 Markdown 文件", en: "Read and edit Markdown in one view" },
    desc: { zh: "即時預覽的 Markdown 編輯器。",
      en: "Read and edit Markdown in one view." } },
  { id: "html2md", icon: "htmlmd", accept: ".html,.htm,.xhtml", title: { zh: "網頁轉 Markdown", en: "Web page to Markdown" },
    brief: { zh: "網頁、HTML 檔轉成 Markdown", en: "Web pages and HTML files to Markdown" },
    desc: { zh: "把網頁或 HTML 轉成 Markdown。",
      en: "Turn web pages and HTML into Markdown." } },
];
GENERAL_TOOLS.push(...MD_TOOLS);
// the section now has two groups: give the first one a heading too
if (!GENERAL_TOOLS[0].group) GENERAL_TOOLS[0].group = { zh: "檔案", en: "Files" };
const MDT = id => MD_TOOLS.find(x => x.id === id);

// ---------------------------------------------------------------- shared helpers

const vendorUrl = p => new URL("vendor/" + p, document.baseURI).href;
const loadedScripts = {};
function loadScript(src) {
  return loadedScripts[src] ||= new Promise((res, rej) => {
    const s = el("script", { src });
    s.onload = res;
    s.onerror = () => { delete loadedScripts[src]; rej(new Error("Could not load " + src)); };
    document.head.append(s);
  });
}
/** Vditor and its styles, loaded the first time they are needed (Vditor fetches its own parts from vendor/vditor). */
function loadVditor() {
  if (!document.querySelector("link[data-vditor]")) {
    document.head.append(el("link", { rel: "stylesheet", href: vendorUrl("vditor/dist/index.css"), "data-vditor": "" }),
      // the Markdown engine (the biggest part) downloads at the same time, instead of after Vditor asks for it
      el("link", { rel: "preload", as: "script", href: vendorUrl("vditor/dist/js/lute/lute.min.js") }));
  }
  return loadScript(vendorUrl("vditor/dist/index.min.js"));
}
const VDITOR_CDN = () => vendorUrl("vditor");
const mdName = n => (n || "").replace(/[\\/:*?"<>|]+/g, "_").trim().slice(0, 90) || "document";
const withMd = n => (/\.(md|markdown|mdown)$/i.test(n) ? n : mdName(n.replace(/\.[^.]*$/, "")) + ".md");
const fileStamp = () => new Date().toISOString().slice(0, 19).replace(/[-:]/g, "").replace("T", "-");
const hasFsApi = () => typeof window.showSaveFilePicker === "function" && typeof window.showOpenFilePicker === "function";
const MD_TYPES = [{ description: "Markdown", accept: { "text/markdown": [".md", ".markdown", ".mdown"], "text/plain": [".txt"] } }];

/** Bytes -> text, using the page's own charset when it says one (UTF-8 otherwise). */
function decodeBytes(buf, headerCharset) {
  const u = new Uint8Array(buf);
  let cs = headerCharset;
  if (u[0] === 0xef && u[1] === 0xbb && u[2] === 0xbf) cs = "utf-8";
  else if (u[0] === 0xff && u[1] === 0xfe) cs = "utf-16le";
  else if (u[0] === 0xfe && u[1] === 0xff) cs = "utf-16be";
  if (!cs) {
    const head = new TextDecoder("latin1").decode(u.slice(0, 4096));
    const m = head.match(/<meta[^>]+charset=["']?\s*([\w-]+)/i);
    cs = m ? m[1] : "utf-8";
  }
  try { return new TextDecoder(cs).decode(u); } catch (e) { return new TextDecoder("utf-8").decode(u); }
}

// ---------------------------------------------------------------- the editor

/** The document being edited; it stays when you switch tools. */
const MDE = { init: false, name: "", text: "", saved: "", fresh: true, handle: null, vd: null, root: null, onDoc: null, warned: false };
const MD_DRAFT = "yatb.md.draft";
const mdDirty = () => MDE.text !== MDE.saved;

// saved is stored as null when it equals the text (nothing to restore, and pictures are not stored twice)
function mdSaveDraft() {
  try { localStorage.setItem(MD_DRAFT, JSON.stringify({ name: MDE.name, text: MDE.text, saved: MDE.saved === MDE.text ? null : MDE.saved })); }
  catch (e) {
    if (!MDE.warned) { MDE.warned = true; toast(L({ zh: "草稿過大，無法自動儲存，請記得存檔", en: "The draft is too big to keep automatically; remember to save" }), 5000); }
  }
}
let mdDraftTimer = 0;
const mdDraftSoon = () => { clearTimeout(mdDraftTimer); mdDraftTimer = setTimeout(mdSaveDraft, 400); };

function mdInit() {
  if (MDE.init) return;
  MDE.init = true;
  try {
    const d = JSON.parse(localStorage.getItem(MD_DRAFT) || "null");
    if (d && typeof d.text === "string") {
      const saved = typeof d.saved === "string" ? d.saved : d.text;
      Object.assign(MDE, { name: d.name || "", text: d.text, saved, fresh: saved === d.text, restored: saved !== d.text });
    }
  } catch (e) { /* no draft */ }
  if (!MDE.name) MDE.name = L({ zh: "未命名.md", en: "untitled.md" });
}

/** Asks before the current document is replaced while it has unsaved changes. */
function mdConfirmReplace() {
  if (!mdDirty()) return Promise.resolve(true);
  return new Promise(res => {
    const d = modal(el("h3", {}, L({ zh: "目前文件尚未儲存", en: "This document is not saved" })),
      el("p", {}, L({ zh: "要放棄目前的修改並開啟其他內容嗎？", en: "Drop the changes and open something else?" })),
      el("div", { class: "ed-pane-actions", style: { marginTop: "16px" } },
        btn(null, L({ zh: "放棄並開啟", en: "Drop and open" }), () => { res(true); d.close(); }, "primary"),
        btn(null, L({ zh: "取消", en: "Cancel" }), () => d.close(), "ghost")));
    d.addEventListener("close", () => res(false));
  });
}

const MarkdownEditor = {
  /** Opens text in the editor (from another tool, a file or a result). Returns false if the user kept the current document. */
  async openText(name, text, handle) {
    if (!(await mdConfirmReplace())) return false;
    Object.assign(MDE, { name: withMd(name || "document.md"), text, saved: text, fresh: true, handle: handle || null });
    mdSaveDraft();
    if (MDE.root && MDE.root.isConnected && MDE.onDoc) MDE.onDoc();
    else App.open("general", "markdown");
    return true;
  },
  async openFile(file, handle) { return this.openText(file.name, await file.text(), handle); },
  /** A "continue with" button for a .md result (name, and blob or server id). */
  thenButton(o) {
    return btn("markdown", L({ zh: "編輯", en: "Edit" }), async () => {
      const text = o.blob ? await o.blob.text() : await (await fetch(API.fileUrl(o.id))).text();
      MarkdownEditor.openText(o.name, text);
    }, "ghost");
  },
};

const imageToMd = async f => {
  const url = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f); });
  const alt = (f.name || "image").replace(/\.\w+$/, "").replace(/[\[\]()]/g, "");
  return mdBlobify(`![${alt}](${url})\n\n`); // the editor only sees a short blob: address; saving puts the data back
};

MDT("markdown").mount = (body, incoming) => {
  mdInit();
  body.classList.add("mdfull");
  let gone = false, ready = false, offExtras = null;
  const nameIn = el("input", { class: "md-name", value: MDE.name, spellcheck: "false", title: L({ zh: "檔名", en: "File name" }),
    onchange: () => { MDE.name = nameIn.value.trim() || MDE.name; MDE.handle = null; mdDraftSoon(); } });
  const dot = el("span", { class: "md-dot", title: L({ zh: "尚未儲存", en: "Not saved" }) }, "●");
  const refresh = () => { dot.style.visibility = mdDirty() ? "visible" : "hidden"; if (document.activeElement !== nameIn) nameIn.value = MDE.name; };

  const host = el("div", { class: "md-host" });
  const vdEl = el("div");
  // Ctrl+Alt+7 / 8 / 9 would switch the editor to its other modes (a split view with share-to-WeChat buttons); this one stays as it is
  vdEl.addEventListener("keydown", e => {
    if ((e.ctrlKey || e.metaKey) && e.altKey && /^(Digit|Numpad)[789]$/.test(e.code)) { e.preventDefault(); e.stopPropagation(); }
  }, true);
  // Shift+Enter at the end of a paragraph: the new line is only drawn once something follows it, so the cursor stayed on the old line.
  // A zero-width space after the break gives the line something to show; the editor leaves it out of the Markdown.
  vdEl.addEventListener("keydown", e => {
    if (e.key !== "Enter" || !e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
    setTimeout(() => {
      const sel = getSelection();
      if (!sel.rangeCount) return;
      const r = sel.getRangeAt(0), n = r.startContainer;
      if (!r.collapsed || n.nodeType !== 3 || r.startOffset !== n.length || !n.data.endsWith("\n") || !vdEl.contains(n)) return;
      if (n.nextSibling && n.nextSibling.textContent) return;   // text follows: the line shows already
      n.data += "\u200b";
      r.setStart(n, n.length - 1); r.collapse(true);
      sel.removeAllRanges(); sel.addRange(r);
    }, 20);   // after the editor has put its line break in
  }, true);
  // the editor's parts take a few seconds on a slow (phone) connection the first time
  const loading = el("div", { class: "md-loading" }, el("span", { class: "md-dots" }, el("i"), el("i"), el("i")), L({ zh: "載入編輯器…", en: "Loading the editor…" }));
  host.append(vdEl, loading);

  /** The document as it is saved: the editor's short picture addresses turned back into the pictures' own data. */
  const vdText = () => mdUnblob(MDE.vd.getValue());
  /** Puts MDE.text into the editor and treats it as saved (the editor may tidy the Markdown a little). */
  const show = () => {
    if (!ready || !MDE.vd) return;
    MDE.vd.setValue(mdBlobify(MDE.text), true);
    const norm = vdText();
    if (MDE.fresh) { MDE.text = MDE.saved = norm; MDE.fresh = false; }
    else MDE.text = norm;
    refresh();
  };
  MDE.onDoc = show;
  MDE.root = body;

  const save = async as => {
    const text = MDE.vd ? vdText() : MDE.text;
    const name = withMd(MDE.name);
    const done = () => { MDE.text = MDE.saved = text; mdSaveDraft(); refresh(); toast(L({ zh: "已存：", en: "Saved: " }) + MDE.name); };
    if (hasFsApi()) {
      try {
        if (!MDE.handle || as) MDE.handle = await showSaveFilePicker({ suggestedName: name, types: MD_TYPES });
        const w = await MDE.handle.createWritable();
        await w.write(text);
        await w.close();
        MDE.name = MDE.handle.name;
        return done();
      } catch (e) {
        if (e.name === "AbortError") return;
        MDE.handle = null; // not allowed here: download instead
      }
    }
    saveBlob(new Blob([text], { type: "text/markdown" }), name);
    done();
  };

  const newDoc = async () => {
    if (!(await mdConfirmReplace())) return;
    Object.assign(MDE, { name: L({ zh: "未命名.md", en: "untitled.md" }), text: "", saved: "", fresh: true, handle: null });
    mdSaveDraft();
    show();
    MDE.vd && MDE.vd.focus();
  };
  const pick = async () => {
    try {
      if (hasFsApi()) {
        const [h] = await showOpenFilePicker({ types: MD_TYPES });
        return MarkdownEditor.openFile(await h.getFile(), h);
      }
    } catch (e) { if (e.name === "AbortError") return; }
    const fs = await pickFiles(".md,.markdown,.mdown,.txt", false);
    if (fs[0]) MarkdownEditor.openFile(fs[0]);
  };

  body.append(
    el("div", { class: "md-bar" },
      icon("markdown", 26), nameIn, dot, el("span", { class: "grow" }), keysButton(shortcutsOf("markdown")),
      btn("filePlus", L({ zh: "新增", en: "New" }), newDoc, "ghost"),
      btn("upload", L({ zh: "開啟", en: "Open" }), pick, "ghost"),
      btn("printer", L({ zh: "匯出 PDF", en: "Export PDF" }), () => mdExportPdf(MDE.vd ? vdText() : MDE.text, MDE.name).catch(e => toast(e.message, 5000)), "ghost"),
      // to another device (Send to device): it opens in this editor there
      btn("send", L({ zh: "傳到其他裝置", en: "Send to a device" }), () => {
        const f = new File([MDE.vd ? vdText() : MDE.text], withMd(MDE.name), { type: "text/markdown" });
        f.xfOpen = "markdown";
        App.open("general", "transfer", [f]);
      }, "ghost"),
      hasFsApi() ? btn("download", L({ zh: "另存新檔", en: "Save as" }), () => save(true), "ghost") : null,
      btn("download", hasFsApi() ? L({ zh: "儲存", en: "Save" }) : L({ zh: "下載 .md", en: "Download .md" }), () => save(false), "primary")),
    host);

  // dropped and pasted files: Markdown files open here; images are taken by the editor itself
  setPageDrop(".md,.markdown,.mdown,.txt,image/*", fs => {
    const f = fs.find(x => /\.(md|markdown|mdown|txt)$/i.test(x.name));
    if (f) MarkdownEditor.openFile(f);
  });
  const onKey = e => { if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "s") { e.preventDefault(); save(false); } };
  window.addEventListener("keydown", onKey);
  // the editor reports changes after a short pause: write the last ones down before the page goes away
  const flush = () => { if (MDE.vd) { MDE.text = vdText(); mdSaveDraft(); } };
  window.addEventListener("pagehide", flush);

  const start = async () => {
    try { await loadVditor(); }
    catch (e) { return host.replaceChildren(el("div", { class: "notice" }, icon("x", 22), el("div", {}, e.message))); }
    if (gone) return;
    const vd = new Vditor(vdEl, {
      cdn: VDITOR_CDN(), mode: "ir", lang: LANG === "zh" ? "zh_TW" : "en_US", height: "100%", theme: "classic", icon: "ant",
      placeholder: L({ zh: "開始寫…", en: "Start writing…" }), cache: { enable: false }, tab: "  ",
      toolbarConfig: { pin: true }, counter: { enable: true, type: "text" },
      toolbar: ["headings", "bold", "italic", "strike", "|", "line", "quote", "list", "ordered-list", "check", "|", "code", "inline-code", "link", "table", "upload", "|", "undo", "redo", "|", "outline"],
      preview: { actions: [], hljs: { style: "github", lineNumber: false }, math: { engine: "KaTeX", inlineDigit: true }, theme: { current: "light", path: VDITOR_CDN() + "/dist/css/content-theme" } },
      upload: {
        accept: "image/*", multiple: true,
        handler: async files => {
          for (const f of files) if (f && f.type.startsWith("image/")) vd.insertValue(await imageToMd(f));
          return null;
        },
      },
      input: v => { MDE.text = mdUnblob(v); refresh(); mdDraftSoon(); },
      after: () => {
        if (gone) return;
        ready = true; MDE.vd = vd;
        loading.remove();
        offExtras = mdSetupExtras(vd, vdEl, host);
        // tooltips open downwards: upwards they go under the bar above
        for (const t of vdEl.querySelectorAll(".vditor-tooltipped__n, .vditor-tooltipped__ne, .vditor-tooltipped__nw"))
          for (const d of ["n", "ne", "nw"]) t.classList.replace("vditor-tooltipped__" + d, "vditor-tooltipped__s" + d.slice(1));
        // the word count's tooltip says what the number is (the editor's own label is just "text")
        const counter = vdEl.querySelector(".vditor-counter");
        if (counter) counter.dataset.label = L({ zh: "字數", en: "Characters" });
        show();
        if (MDE.restored) { MDE.restored = false; toast(L({ zh: "已還原上次的草稿", en: "Restored your last draft" })); }
        if (incoming && incoming.length) MarkdownEditor.openFile(incoming[0]);
      },
    });
  };
  refresh();
  start();

  return () => {
    gone = true;
    if (offExtras) offExtras();
    window.removeEventListener("keydown", onKey);
    window.removeEventListener("pagehide", flush);
    body.classList.remove("mdfull");
    if (MDE.vd) { MDE.text = vdText(); try { MDE.vd.destroy(); } catch (e) { /* already gone */ } }
    mdSaveDraft();
    MDE.vd = MDE.root = MDE.onDoc = null;
  };
};

// ---------------------------------------------------------------- web page -> Markdown

let turndownService = null;
function turndown() {
  if (turndownService) return turndownService;
  const td = turndownService = new TurndownService({ headingStyle: "atx", codeBlockStyle: "fenced", bulletListMarker: "-", emDelimiter: "*", hr: "---" });
  // list items with one space after the marker (Turndown's default pads to four); added first so the task-list rule of the plugin still wins
  td.addRule("listItem", {
    filter: "li",
    replacement(content, node, options) {
      const parent = node.parentNode;
      let prefix = options.bulletListMarker + " ";
      if (parent.nodeName === "OL") {
        const start = parent.getAttribute("start"), i = Array.prototype.indexOf.call(parent.children, node);
        prefix = (start ? Number(start) + i : i + 1) + ". ";
      }
      content = content.replace(/^\n+/, "").replace(/\n+$/, "\n").replace(/\n/gm, "\n" + " ".repeat(prefix.length));
      return prefix + content + (node.nextSibling && !/\n$/.test(content) ? "\n" : "");
    },
  });
  td.use(turndownPluginGfm.gfm);
  td.remove(["script", "style", "noscript", "template", "iframe", "svg", "canvas", "head"]);
  return td;
}

/** html text -> {md, title}. base: the page's address (to make links absolute); main: keep only the article. */
function htmlToMarkdown(html, base, main) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  // links are made absolute by hand; <base> keeps Readability from resolving them against this page
  for (const b of doc.querySelectorAll("base")) b.remove();
  doc.head.prepend(el("base", { href: base || "about:blank" }));
  for (const img of doc.querySelectorAll("img")) {
    // lazy-loaded pictures keep the real address in data-src
    const lazy = img.getAttribute("data-src") || img.getAttribute("data-original");
    const src = img.getAttribute("src") || "";
    if (lazy && (!src || src.startsWith("data:"))) img.setAttribute("src", lazy);
  }
  let title = (doc.title || "").trim(), root = doc.body;
  if (main && typeof Readability === "function") {
    try {
      const art = new Readability(doc.cloneNode(true), { keepClasses: true }).parse();
      if (art && art.content) {
        const holder = doc.createElement("div");
        holder.innerHTML = art.content;
        root = holder;
        title = (art.title || title).trim();
      }
    } catch (e) { /* use the whole page */ }
  }
  if (base) {
    for (const [sel, attr] of [["a[href]", "href"], ["img[src]", "src"]]) for (const n of root.querySelectorAll(sel)) {
      try { n.setAttribute(attr, new URL(n.getAttribute(attr), base).href); } catch (e) { /* leave it */ }
    }
  }
  for (const a of root.querySelectorAll('a[href^="javascript:"]')) a.removeAttribute("href");
  // a Markdown table needs a header row: a table without one gets its first row as the header
  for (const tb of root.querySelectorAll("table")) {
    const first = tb.rows[0];
    if (!first || first.parentNode.nodeName === "THEAD" || [...first.cells].some(c => c.nodeName === "TH")) continue;
    for (const c of [...first.cells]) {
      const th = doc.createElement("th");
      th.append(...c.childNodes);
      c.replaceWith(th);
    }
  }
  let md = turndown().turndown(root).replace(/\n{3,}/g, "\n\n").trim();
  if (main && title && !/^#\s/.test(md)) {
    // Readability turns the article's own h1 into h2: drop it when it only repeats the title
    const m = md.match(/^#{1,6}\s+(.+)\n+/);
    if (m && (title.includes(m[1].trim()) || m[1].trim().includes(title))) md = md.slice(m[0].length);
    md = "# " + title + "\n\n" + md;
  }
  return { md: md + "\n", title };
}

/** A web page address -> {url, html}: the local server downloads it; the web version can only read pages that allow it. */
async function fetchPage(src) {
  if (LOCAL) {
    try { return await API.post("/api/page", { src }); }
    catch (e) { throw new Error(L({ zh: "無法讀取該網頁", en: "Could not get that page" }) + "（" + e.message + "）"); }
  }
  let r;
  try { r = await fetch(src); } catch (e) { throw new Error(L({ zh: "靜態網頁版無法讀取該網站", en: "The static web version cannot read that site" })); }
  if (!r.ok) throw new Error(r.status + " " + r.statusText);
  const cs = ((r.headers.get("content-type") || "").match(/charset=([\w-]+)/i) || [])[1];
  return { url: r.url || src, html: decodeBytes(await r.arrayBuffer(), cs) };
}

MDT("html2md").mount = (body, incoming) => {
  body.append(toolHead(MDT("html2md")));
  const out = el("div", { class: "cbout" });
  const urlIn = el("input", { type: "text", class: "md-url", placeholder: L({ zh: "貼上網址", en: "Paste a link" }), spellcheck: "false",
    onkeydown: e => { if (e.key === "Enter") go(); } });
  const go = async () => {
    const src = urlIn.value.trim();
    if (!/^https?:\/\/\S+$/i.test(src)) return toast(L({ zh: "請貼上 http(s) 開頭的網址", en: "Paste a link starting with http(s)" }));
    toast(L({ zh: "讀取中…", en: "Fetching…" }), 60000);
    try {
      const p = await fetchPage(src);
      urlIn.value = "";
      add({ html: p.html, base: p.url, main: true, fallback: new URL(p.url).hostname });
      toast(L({ zh: "已讀取", en: "Fetched" }));
    } catch (e) { toast(e.message, 6000); }
  };
  const stage = dropStage({ accept: ".html,.htm,.xhtml", multiple: true, iconName: "htmlmd", onFiles: fs => addFiles(fs),
    title: L({ zh: "把 .html 檔拖進來", en: "Drop .html files here" }), hint: L({ zh: "或點一下、貼上網頁內容", en: "or click to choose, or paste page content with Ctrl+V" }) });
  stage.style.minHeight = "190px";
  body.append(el("div", { class: "md-urlrow" }, urlIn, btn("arrowRight", L({ zh: "轉換", en: "Convert" }), go, "primary")), stage, out);

  const addFiles = async fs => {
    for (const f of fs) {
      try { add({ html: decodeBytes(await f.arrayBuffer()), name: f.name.replace(/\.\w+$/, ""), main: false }); }
      catch (e) { toast(f.name + ": " + e.message, 5000); }
    }
  };

  /** One result card; the "only the main content" switch converts again. */
  const add = it => {
    const view = el("div", { class: "md-view" });
    const sizeEl = el("span", { class: "count" });
    const nameEl = el("code", {});
    let mode = "preview", res = null, token = 0;
    const draw = async () => {
      const my = ++token;
      res = htmlToMarkdown(it.html, it.base, it.main);
      const name = mdName(it.name || res.title || it.fallback || "paste-" + fileStamp()) + ".md";
      res.name = name;
      nameEl.textContent = name;
      sizeEl.textContent = fmtSize(new Blob([res.md]).size);
      view.replaceChildren();
      if (mode === "source") return view.append(el("pre", { class: "cbpre md-src" }, res.md));
      const pv = el("div", { class: "md-preview" });
      view.append(pv);
      try {
        await loadVditor();
        if (my !== token) return;
        await new Promise(r => Vditor.preview(pv, res.md, {
          cdn: VDITOR_CDN(), mode: "light", lang: LANG === "zh" ? "zh_TW" : "en_US", hljs: { style: "github", lineNumber: false }, math: { engine: "KaTeX", inlineDigit: true },
          theme: { current: "light", path: VDITOR_CDN() + "/dist/css/content-theme" }, after: r }));
      } catch (e) { pv.replaceWith(el("pre", { class: "cbpre md-src" }, res.md)); }
    };
    const seg = el("div", { class: "seg small" }, [["preview", { zh: "預覽", en: "Preview" }], ["source", { zh: "Markdown", en: "Markdown" }]].map(([k, lab]) =>
      el("button", { class: k === mode ? "on" : "", onclick: e => { mode = k; $$("button", seg).forEach(b => b.classList.toggle("on", b === e.currentTarget)); draw(); } }, L(lab))));
    const main = el("input", { type: "checkbox", checked: it.main || null, onchange: () => { it.main = main.checked; draw(); } });
    const card = el("section", { class: "cbcard pop" },
      el("div", { class: "cbhead" }, nameEl, sizeEl, el("span", { class: "grow" }),
        el("label", { class: "md-check" }, main, el("span", {}, L({ zh: "只留主要內容", en: "Main content only" })))),
      el("div", { class: "md-cardbar" }, seg, el("span", { class: "grow" }),
        btn("copy", L({ zh: "複製", en: "Copy" }), async () => { await navigator.clipboard.writeText(res.md); toast(L({ zh: "已複製", en: "Copied" })); }, "ghost small"),
        btn("download", t("download"), () => saveBlob(new Blob([res.md], { type: "text/markdown" }), res.name), "primary small"),
        btn("markdown", L({ zh: "在編輯器開啟", en: "Open in editor" }), () => MarkdownEditor.openText(res.name, res.md), "ghost small")),
      view);
    out.prepend(card);
    stage.style.minHeight = "110px";
    draw();
  };

  // files dropped on the page; pasted page content or a link (this tool reads the paste before the general paste handler does)
  setPageDrop(".html,.htm,.xhtml", fs => addFiles(fs));
  const onPaste = e => {
    const cd = e.clipboardData, t = e.target;
    if (!body.isConnected || !cd || cd.files.length) return;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
    const html = cd.getData("text/html"), text = cd.getData("text/plain").trim();
    if (/^https?:\/\/\S+$/i.test(text) && !html.replace(/<[^>]*>/g, "").trim().replace(text, "").trim()) { e.preventDefault(); e.stopImmediatePropagation(); urlIn.value = text; return go(); }
    if (html.trim()) { e.preventDefault(); e.stopImmediatePropagation(); return add({ html, main: false, name: "paste-" + fileStamp() }); }
    if (/^<(!doctype|html|body|div|p|h\d|table|article)/i.test(text)) { e.preventDefault(); e.stopImmediatePropagation(); add({ html: text, main: false, name: "paste-" + fileStamp() }); }
  };
  window.addEventListener("paste", onPaste, true);
  if (incoming && incoming.length) addFiles(incoming);
  return () => window.removeEventListener("paste", onPaste, true);
};
