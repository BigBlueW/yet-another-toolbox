// Shared pieces: DOM helpers, the local server, PDF thumbnails, drag-and-drop sorting, drop areas, options, results.

const $ = (sel, root) => (root || document).querySelector(sel);
const $$ = (sel, root) => [...(root || document).querySelectorAll(sel)];

/** el("div", {class, onclick, ...}, children...) */
function el(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const k in attrs || {}) {
    const v = attrs[k];
    if (v == null || v === false) continue;
    if (k === "class") e.className = v;
    else if (k === "style" && typeof v === "object") Object.assign(e.style, v);
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (k === "html") e.innerHTML = v;
    else e.setAttribute(k, v === true ? "" : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(c));
  return e;
}

/** A button with an icon and (optionally) a label. */
function btn(iconName, label, onclick, cls) {
  const b = el("button", { class: "btn " + (cls || ""), onclick, title: typeof label === "string" ? label : null }, iconName ? icon(iconName) : null);
  if (label) b.append(el("span", {}, label));
  return b;
}

/** Puts one thing on the clipboard: a string, an HTML blob (only the formatted copy), other text, or an image (as PNG). */
async function clipCopy(x) {
  if (typeof x === "string") return navigator.clipboard.writeText(x);
  if (x.type === "text/html") return navigator.clipboard.write([new ClipboardItem({ "text/html": x })]);
  if (x.type.startsWith("text/")) return navigator.clipboard.writeText(await x.text());
  if (x.type.startsWith("image/") || /\.(png|jpe?g|gif|webp|avif|bmp)$/i.test(x.name || "")) {
    // browsers take images only as PNG
    const png = x.type === "image/png" ? x : (async () => {
      const bmp = await createImageBitmap(x), c = el("canvas");
      c.width = bmp.width; c.height = bmp.height;
      c.getContext("2d").drawImage(bmp, 0, 0);
      return new Promise(r => c.toBlob(r, "image/png"));
    })();
    return navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
  }
  throw new Error("cannot copy this");
}
/** A "Copy" button; get() returns what clipCopy takes. label null: just the icon. */
function copyBtn(get, cls = "ghost small", label = L({ zh: "複製", en: "Copy" })) {
  const b = btn("copy", label, async () => {
    try { await clipCopy(await get()); toast(L({ zh: "已複製", en: "Copied" })); }
    catch (e) { toast(L({ zh: "無法複製", en: "Could not copy" })); }
  }, cls);
  b.title = L({ zh: "複製", en: "Copy" });
  return b;
}

function toast(msg, ms) {
  const b = $("#toast");
  b.textContent = msg;
  b.classList.add("show");
  clearTimeout(b._t);
  b._t = setTimeout(() => b.classList.remove("show"), ms || 2400);
}

function fmtSize(n) {
  if (n < 1024) return n + " B";
  if (n < 1048576) return (n / 1024).toFixed(1) + " KB";
  if (n < 1073741824) return (n / 1048576).toFixed(1) + " MB";
  return (n / 1073741824).toFixed(2) + " GB";
}

/** Seconds -> "m:ss.d" / "h:mm:ss.d". */
function fmtTime(s, digits = 1) {
  if (!isFinite(s)) s = 0;
  const neg = s < 0;
  s = Math.abs(s);
  const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
  let sec = (s % 60).toFixed(digits);
  if (parseFloat(sec) >= 60) sec = (0).toFixed(digits);
  sec = sec.padStart(digits ? 3 + digits : 2, "0");
  return (neg ? "-" : "") + (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + sec;
}

/** "75", "1:15", "0:01:15.5" -> seconds (NaN if not a time). */
function parseTime(str) {
  str = String(str).trim().replace(",", ".");
  if (!/^[\d:.]+$/.test(str)) return NaN;
  return str.split(":").reduce((acc, p) => acc * 60 + parseFloat(p || 0), 0);
}

/** "1-3, 5, 8-" (1-based, n pages) -> groups of 0-based indices; throws on bad input. */
function parseRanges(str, n) {
  const groups = [];
  for (let part of String(str).split(/[,，;]/)) {
    part = part.trim();
    if (!part) continue;
    const m = part.match(/^(\d*)\s*[-~–]\s*(\d*)$/);
    let a, b;
    if (m) { a = m[1] ? +m[1] : 1; b = m[2] ? +m[2] : n; }
    else if (/^\d+$/.test(part)) a = b = +part;
    else throw new Error(L({ zh: "頁碼格式錯誤：", en: "Cannot read: " }) + part);
    if (a < 1 || b > n || a > b) throw new Error(L({ zh: "頁碼超出範圍（共 " + n + " 頁）：", en: "Out of range (" + n + " pages): " }) + part);
    groups.push(Array.from({ length: b - a + 1 }, (_, i) => a - 1 + i));
  }
  return groups;
}

const baseName = name => name.replace(/\.[^.]+$/, "");
const readBytes = async file => new Uint8Array(await file.arrayBuffer());
let UID = 0;
const uid = () => "k" + (++UID);

function saveBlob(blob, name) {
  const a = el("a", { href: URL.createObjectURL(blob), download: name });
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 20000);
}

function pickFiles(accept, multiple) {
  const zip = multiple && accept && !takesZip(accept);
  return new Promise(resolve => {
    const inp = el("input", { type: "file", accept: zip ? accept + ",.zip,application/zip" : accept, multiple });
    inp.onchange = async () => resolve(zip ? (await openZips([...inp.files])).filter(f => accepts(accept, f)) : [...inp.files]);
    inp.click();
  });
}

// ---------------------------------------------------------------- zip files dropped, pasted or picked: their files are used

const isZip = f => /\.zip$/i.test(f.name) || f.type === "application/zip" || f.type === "application/x-zip-compressed";
const takesZip = accept => accepts(accept, new File([], "a.zip", { type: "application/zip" }));
const EXT_MIME = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", bmp: "image/bmp", svg: "image/svg+xml",
  avif: "image/avif", heic: "image/heic", heif: "image/heif", tif: "image/tiff", tiff: "image/tiff", ico: "image/x-icon", pdf: "application/pdf",
  mp4: "video/mp4", m4v: "video/mp4", mov: "video/quicktime", webm: "video/webm", mkv: "video/x-matroska", avi: "video/x-msvideo",
  mp3: "audio/mpeg", wav: "audio/wav", m4a: "audio/mp4", aac: "audio/aac", ogg: "audio/ogg", opus: "audio/ogg", flac: "audio/flac",
  md: "text/markdown", markdown: "text/markdown", txt: "text/plain", srt: "text/plain", vtt: "text/vtt", html: "text/html", htm: "text/html" };

/** The files in a zip (folders flattened, in the zip's order). Stored and deflated entries; not encrypted or zip64 ones. */
async function unzip(file) {
  const buf = new Uint8Array(await file.arrayBuffer()), dv = new DataView(buf.buffer);
  let e = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error(L({ zh: "zip 檔無法辨識", en: "Not a valid zip file" }));
  const count = dv.getUint16(e + 10, true);
  let p = dv.getUint32(e + 16, true), skipped = 0;
  const out = [], utf8 = new TextDecoder("utf-8", { fatal: true });
  const nameOf = (bytes, flags) => {
    if (flags & 0x800) return new TextDecoder().decode(bytes);
    try { return utf8.decode(bytes); } catch (err) { /* older Windows zips: try Big5 */ }
    try { return new TextDecoder("big5").decode(bytes); } catch (err) { return new TextDecoder("latin1").decode(bytes); }
  };
  for (let k = 0; k < count && dv.getUint32(p, true) === 0x02014b50; k++) {
    const flags = dv.getUint16(p + 8, true), method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
    const nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true), lho = dv.getUint32(p + 42, true);
    const path = nameOf(buf.subarray(p + 46, p + 46 + nlen), flags);
    p += 46 + nlen + xlen + clen;
    const base = path.split("/").pop();
    if (!base || path.startsWith("__MACOSX/") || base.startsWith(".")) continue;
    if ((flags & 1) || csize === 0xffffffff || (method !== 0 && method !== 8)) { skipped++; continue; }
    const start = lho + 30 + dv.getUint16(lho + 26, true) + dv.getUint16(lho + 28, true), raw = buf.subarray(start, start + csize);
    const bytes = method === 0 ? raw : new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer());
    out.push(new File([bytes], base, { type: EXT_MIME[base.split(".").pop().toLowerCase()] || "", lastModified: file.lastModified }));
  }
  if (skipped) toast(L({ zh: `zip 裡有 ${skipped} 個檔案打不開`, en: `${skipped} files in the zip could not be opened` }), 5000);
  return out;
}

/** Zips replaced by the files inside them. */
async function openZips(files) {
  const out = [];
  for (const f of files) {
    if (!isZip(f)) { out.push(f); continue; }
    try { out.push(...await unzip(f)); } catch (err) { toast(f.name + "：" + err.message, 5000); }
  }
  return out;
}

function accepts(accept, f) {
  if (!accept) return true;
  const name = f.name.toLowerCase();
  return accept.split(",").some(a => {
    a = a.trim().toLowerCase();
    if (a.startsWith(".")) return name.endsWith(a);
    if (a.endsWith("/*")) return f.type.startsWith(a.slice(0, -1));
    return f.type === a;
  });
}

/** Tool options: kept while the page is open (going to another tool and back), not after a reload. */
const PREFS = new Map();
const Prefs = {
  get(id, defs) { return { ...defs, ...(PREFS.get(id) || {}) }; },
  set(id, v) { PREFS.set(id, JSON.parse(JSON.stringify(v))); },
};
// earlier versions kept them in the browser: clear those
Object.keys(localStorage).filter(k => k.startsWith("yatb.opt.")).forEach(k => localStorage.removeItem(k));

// ---------------------------------------------------------------- local server

/** True when the page is served by yatb.py (not a static copy such as GitHub Pages). */
const LOCAL = typeof YATB_TOKEN === "string" && !YATB_TOKEN.startsWith("__");
let CAPS = { gs: false, ffmpeg: false, magick: false };

const API = {
  async post(path, body) {
    const r = await fetch(path, { method: "POST", headers: { "X-Token": YATB_TOKEN, "Content-Type": "application/json" }, body: JSON.stringify(body || {}) });
    const j = await r.json().catch(() => ({ error: r.statusText }));
    if (!r.ok || j.error) throw new Error(j.error || r.statusText);
    return j;
  },
  async get(path) {
    const r = await fetch(path + (path.includes("?") ? "&" : "?") + "t=" + YATB_TOKEN);
    if (!r.ok) throw new Error(r.statusText);
    return r.json();
  },
  fileUrl(id, download) { return "/api/file/" + id + "?t=" + YATB_TOKEN + (download ? "&dl=1" : ""); },
  upload(file, onProgress) {
    return new Promise((resolve, reject) => {
      const x = new XMLHttpRequest();
      x.open("POST", "/api/upload");
      x.setRequestHeader("X-Token", YATB_TOKEN);
      x.setRequestHeader("X-Filename", encodeURIComponent(file.name));
      x.upload.onprogress = e => onProgress && e.lengthComputable && onProgress(e.loaded / e.total);
      x.onload = () => {
        try { const j = JSON.parse(x.responseText); j.error ? reject(new Error(j.error)) : resolve(j); }
        catch (e) { reject(new Error(x.statusText || "upload failed")); }
      };
      x.onerror = () => reject(new Error("upload failed"));
      x.send(file);
    });
  },
  async job(tool, inputs, options, onProgress) {
    const { job } = await API.post("/api/job", { tool, inputs, options });
    API.lastJob = job;
    for (;;) {
      await new Promise(r => setTimeout(r, 300));
      const s = await API.get("/api/job/" + job);
      onProgress && onProgress(s.progress, s);
      if (s.state === "done") return s.outputs;
      if (s.state === "error") throw new Error(s.error);
      if (s.state === "cancelled") throw new Error(L({ zh: "已取消", en: "Canceled" }));
    }
  },
};

/** Uploads the files (once) and runs a server tool; progress(p, label). Returns [{id, name, size}]. */
async function serverTool(tool, files, opts, progress) {
  const ids = [];
  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    if (!f._srv) f._srv = await API.upload(f, p => progress((i + p) / files.length, t("uploading")));
    ids.push(f._srv.id);
  }
  progress(0, t("running"));
  return API.job(tool, ids, opts, (p, s) => progress(p, (s && s.label && L(s.label)) || t("running")));
}

/** A server output -> a File in the browser (for previews and for passing on to another tool). */
async function serverFile(o) {
  const blob = await (await fetch(API.fileUrl(o.id))).blob();
  const f = new File([blob], o.name, { type: blob.type });
  f._srv = o;
  return f;
}

// ---------------------------------------------------------------- PDF rendering (pdf.js)

const PDFJS = {
  lib: null, docs: new WeakMap(), cache: new Map(), queue: [], active: 0,
  async load() {
    if (!this.lib) {
      this.lib = await import(new URL("vendor/pdfjs/pdf.min.mjs", document.baseURI).href);
      this.lib.GlobalWorkerOptions.workerSrc = new URL("vendor/pdfjs/pdf.worker.min.mjs", document.baseURI).href;
    }
    return this.lib;
  },
  /** The pdf.js document of a File (cached). */
  doc(file) {
    if (!this.docs.has(file)) {
      this.docs.set(file, (async () => {
        const lib = await this.load();
        return lib.getDocument({ data: await readBytes(file), isEvalSupported: false }).promise;
      })());
    }
    return this.docs.get(file);
  },
  async pageCount(file) { return (await this.doc(file)).numPages; },
  /** Renders page i (0-based) to a canvas `width` CSS pixels wide (extraRotation in degrees). */
  async render(file, i, width, extraRotation) {
    const doc = await this.doc(file);
    const page = await doc.getPage(i + 1);
    const base = page.getViewport({ scale: 1, rotation: (page.rotate + (extraRotation || 0)) % 360 });
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const vp = page.getViewport({ scale: width / base.width * dpr, rotation: (page.rotate + (extraRotation || 0)) % 360 });
    const c = el("canvas");
    c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
    const g = c.getContext("2d");
    g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: g, viewport: vp }).promise;
    return c;
  },
  /** An object URL of a thumbnail (cached, at most 3 renders at once). */
  thumb(file, i, width) {
    file._fid = file._fid || uid();
    const key = file._fid + ":" + i + ":" + width;
    if (!this.cache.has(key)) {
      this.cache.set(key, new Promise((resolve, reject) => {
        this.queue.push(async () => {
          try {
            const c = await this.render(file, i, width);
            const blob = await new Promise(r => c.toBlob(r, "image/jpeg", 0.85));
            resolve(URL.createObjectURL(blob));
          } catch (e) { this.cache.delete(key); reject(e); }
        });
        this.pump();
      }));
    }
    return this.cache.get(key);
  },
  pump() {
    while (this.active < 3 && this.queue.length) {
      const job = this.queue.shift();
      this.active++;
      job().finally(() => { this.active--; this.pump(); });
    }
  },
};

/** An <img> that fills in when the page thumbnail is ready. */
function pageThumb(file, i, width, cls) {
  const img = el("img", { class: "thumbimg loading " + (cls || ""), alt: "", draggable: "false" });
  PDFJS.thumb(file, i, width).then(u => { img.src = u; img.onload = () => img.classList.remove("loading"); })
    .catch(e => { img.classList.remove("loading"); img.classList.add("broken"); img.title = /password/i.test(e.name + e.message) ? t("err.locked") : t("err.pdf"); });
  return img;
}

/** A thumbnail for any file: first PDF page, the image itself, or a video frame. */
function fileThumb(file, width) {
  if (/pdf$/i.test(file.type) || /\.pdf$/i.test(file.name)) return pageThumb(file, 0, width);
  if (file.type.startsWith("image/") && !/hei[cf]/i.test(file.type + file.name)) {
    file._url = file._url || URL.createObjectURL(file);
    return el("img", { class: "thumbimg", src: file._url, alt: "", draggable: "false" });
  }
  if (file.type.startsWith("video/") || /\.(mkv|mov|avi|webm|m4v)$/i.test(file.name)) {
    const img = el("img", { class: "thumbimg loading", alt: "", draggable: "false" });
    videoFrame(file).then(u => { img.src = u; img.classList.remove("loading"); }).catch(() => { img.replaceWith(el("div", { class: "thumbicon" }, icon("film", 34))); });
    return img;
  }
  if (file.type.startsWith("audio/")) return el("div", { class: "thumbicon" }, icon("music", 34));
  return el("div", { class: "thumbicon" }, icon(file.type.startsWith("image/") ? "image" : "file", 34));
}

function videoFrame(file) {
  if (file._frame) return file._frame;
  return file._frame = new Promise((resolve, reject) => {
    const v = el("video", { muted: true, preload: "auto", playsinline: true });
    const url = URL.createObjectURL(file);
    v.src = url;
    v.onloadedmetadata = () => { v.currentTime = Math.min(1, (v.duration || 2) / 3); };
    v.onseeked = () => {
      const c = el("canvas");
      c.width = 320; c.height = Math.round(320 * v.videoHeight / v.videoWidth) || 180;
      c.getContext("2d").drawImage(v, 0, 0, c.width, c.height);
      c.toBlob(b => { URL.revokeObjectURL(url); resolve(URL.createObjectURL(b)); }, "image/jpeg", 0.8);
    };
    v.onerror = () => { URL.revokeObjectURL(url); reject(new Error("no preview")); };
  });
}

// ---------------------------------------------------------------- animation helpers

const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Records element positions; call the returned function after the DOM changed to slide them to their new places. */
function flip(nodes) {
  const before = new Map();
  for (const n of nodes) if (n.isConnected) before.set(n, n.getBoundingClientRect());
  return () => {
    if (REDUCED) return;
    for (const [n, r] of before) {
      if (!n.isConnected) continue;
      const r2 = n.getBoundingClientRect();
      const dx = r.left - r2.left, dy = r.top - r2.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
      n.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: 220, easing: "cubic-bezier(.2,.8,.2,1)" });
    }
  };
}

// ---------------------------------------------------------------- sortable, selectable lists

/**
 * A list of cards that can be selected (click, Shift = range, Ctrl = toggle) and dragged to reorder, also between
 * lists of the same group. Cards come from opts.node(key) and must be the same element for the same key.
 *   new SortList(container, {keys, node(key), group, copyOut, cloneKey(key), onChange(list), tail})
 * copyOut: dragging out of this list copies (its own order is fixed); dropping cards on it removes them from their list.
 */
class SortList {
  constructor(container, opts) {
    this.el = container;
    this.opts = opts;
    this.keys = opts.keys || [];
    this.sel = new Set();
    this.anchor = null;
    container.classList.add("sortlist");
    container._sortlist = this;
    SortList.all.add(this);
    container.addEventListener("pointerdown", e => this.down(e));
    this.render();
    this.ready = true; // callbacks only after construction (the caller may not have set up its functions yet)
  }
  set(keys) { this.keys = keys; this.sel = new Set([...this.sel].filter(k => keys.includes(k))); this.render(); }
  nodes() { return this.keys.map(k => this.opts.node(k)); }
  render(animate) {
    const nodes = this.nodes();
    const done = animate ? flip([...this.el.children]) : null;
    const keep = new Set(nodes);
    for (const c of [...this.el.children]) if (!keep.has(c) && c !== this.opts.tail && !c.classList.contains("static")) c.remove();
    nodes.forEach((n, i) => {
      n.dataset.key = this.keys[i];
      n.classList.toggle("sel", this.sel.has(this.keys[i]));
      if (this.el.children[i] !== n) this.el.insertBefore(n, this.el.children[i] || null);
    });
    if (this.opts.tail && this.el.lastElementChild !== this.opts.tail) this.el.append(this.opts.tail);
    if (done) done();
    if (this.ready && this.opts.onSelect) this.opts.onSelect(this);
  }
  select(keys, anchor) { this.sel = new Set(keys); if (anchor !== undefined) this.anchor = anchor; this.render(); }
  selected() { return this.keys.filter(k => this.sel.has(k)); }

  down(e) {
    if (e.button !== 0) return;
    const card = e.target.closest("[data-key]");
    const control = e.target.closest("button, input, textarea, select, .nodrag");
    if (!card || card.parentElement !== this.el || (control && control !== card)) {
      if (!card && e.target === this.el && !e.shiftKey && !e.ctrlKey && !e.metaKey) this.select([]);
      return;
    }
    const key = card.dataset.key;
    let deferSelect = false;
    if (e.ctrlKey || e.metaKey) { this.sel.has(key) ? this.sel.delete(key) : this.sel.add(key); this.anchor = key; this.render(); }
    else if (e.shiftKey && this.anchor && this.keys.includes(this.anchor)) {
      const a = this.keys.indexOf(this.anchor), b = this.keys.indexOf(key);
      this.select(this.keys.slice(Math.min(a, b), Math.max(a, b) + 1));
    } else if (!this.sel.has(key)) this.select([key], key);
    else deferSelect = true;
    const sx = e.clientX, sy = e.clientY;
    const move = ev => {
      if (!SortList.drag && Math.hypot(ev.clientX - sx, ev.clientY - sy) > 6) this.startDrag(key, ev);
      if (SortList.drag) SortList.dragMove(ev);
    };
    const up = ev => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      if (SortList.drag) SortList.dragEnd(ev);
      else if (deferSelect) this.select([key], key);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  startDrag(key, e) {
    if (this.opts.sortable === false && !this.opts.copyOut) return;
    const keys = this.selected().length ? this.selected() : [key];
    const lists = [...SortList.all].filter(l => l.opts.group === this.opts.group && l.el.isConnected);
    const snapshot = new Map(lists.map(l => [l, l.keys.slice()]));
    const first = this.opts.node(keys[0]);
    const r = first.getBoundingClientRect();
    const ghost = el("div", { class: "drag-ghost" }, first.cloneNode(true));
    if (keys.length > 1) ghost.append(el("span", { class: "drag-count" }, String(keys.length)));
    ghost.style.width = r.width + "px";
    document.body.append(ghost);
    document.body.classList.add("dragging");
    SortList.drag = { src: this, keys, moving: this.opts.copyOut ? null : keys, placed: this.opts.copyOut ? null : this, lists, snapshot, ghost,
      ox: e.clientX - r.left, oy: e.clientY - r.top, x: e.clientX, y: e.clientY };
    if (!this.opts.copyOut) keys.forEach(k => this.opts.node(k).classList.add("lifted"));
    SortList.autoScroll();
    SortList.dragMove(e);
  }

  /** Index among the cards (ignoring the ones being dragged) where a card dropped at (x, y) should go. */
  indexAt(x, y, skip) {
    let i = 0;
    for (const k of this.keys) {
      if (skip.has(k)) continue;
      const r = this.opts.node(k).getBoundingClientRect();
      if (y < r.top || (y < r.bottom && x < r.left + r.width / 2)) return i;
      i++;
    }
    return i;
  }
}
SortList.all = new Set();
SortList.drag = null;

SortList.dragMove = function (e) {
  const d = SortList.drag;
  d.x = e.clientX; d.y = e.clientY;
  d.ghost.style.transform = `translate(${e.clientX - d.ox}px, ${e.clientY - d.oy}px) rotate(-2deg)`;
  const under = document.elementFromPoint(e.clientX, e.clientY);
  const target = d.lists.find(l => l.el.contains(under) || (l.opts.dropZone && l.opts.dropZone.contains(under)));
  d.lists.forEach(l => l.el.classList.toggle("drop-target", l === target && l !== d.src));
  if (!target) return;
  if (target.opts.copyOut) { // over the fixed source list: cards dropped here are taken out of their list
    if (d.placed && d.placed !== target) {
      const done = flip([...d.placed.el.children]);
      d.placed.keys = d.placed.keys.filter(k => !d.moving.includes(k));
      d.placed.render();
      done();
      d.placed = null;
    }
    return;
  }
  if (!d.moving) d.moving = d.keys.map(k => d.src.opts.cloneKey(k));
  const skip = new Set(d.moving);
  const idx = target.indexAt(e.clientX, e.clientY, skip);
  const rest = target.keys.filter(k => !skip.has(k));
  const next = [...rest.slice(0, idx), ...d.moving, ...rest.slice(idx)];
  if (d.placed === target && next.join() === target.keys.join()) return;
  const changed = new Set([target]);
  if (d.placed && d.placed !== target) { d.placed.keys = d.placed.keys.filter(k => !skip.has(k)); changed.add(d.placed); }
  const nodes = [...changed].flatMap(l => [...l.el.children]);
  const done = flip(nodes);
  target.keys = next;
  d.placed = target;
  d.moving.forEach(k => target.opts.node(k).classList.add("lifted"));
  changed.forEach(l => l.render());
  done();
};

SortList.dragEnd = function () {
  const d = SortList.drag;
  SortList.drag = null;
  SortList.lastDrop = performance.now();
  document.body.classList.remove("dragging");
  d.lists.forEach(l => l.el.classList.remove("drop-target"));
  const target = d.placed;
  if (target && !REDUCED) {
    const n = target.opts.node(d.moving[0]), r = n.getBoundingClientRect(), g = d.ghost.getBoundingClientRect();
    d.ghost.animate([{ transform: d.ghost.style.transform, opacity: 1 }, { transform: `translate(${r.left}px, ${r.top}px)`, opacity: 0.2 }], { duration: 160, easing: "ease-out" }).onfinish = () => d.ghost.remove();
  } else d.ghost.remove();
  (d.moving || []).forEach(k => { const n = (target || d.src).opts.node(k); n && n.classList.remove("lifted"); });
  d.keys.forEach(k => d.src.opts.node(k) && d.src.opts.node(k).classList.remove("lifted"));
  if (target) { target.sel = new Set(d.moving); target.render(); }
  const changed = d.lists.filter(l => l.keys.join() !== d.snapshot.get(l).join());
  changed.forEach(l => l.opts.onChange && l.opts.onChange(l));
};

SortList.cancel = function () {
  const d = SortList.drag;
  if (!d) return;
  SortList.drag = null;
  document.body.classList.remove("dragging");
  d.ghost.remove();
  for (const [l, keys] of d.snapshot) { l.keys = keys; l.el.querySelectorAll(".lifted").forEach(n => n.classList.remove("lifted")); l.render(true); }
};

/** While dragging, scrolls the page area (or a horizontal strip) when the pointer is near its edge. */
SortList.autoScroll = function () {
  const d = SortList.drag;
  if (!d) return;
  const under = document.elementFromPoint(d.x, d.y);
  for (let n = under; n && n !== document.body; n = n.parentElement) {
    const cs = getComputedStyle(n);
    const r = n.getBoundingClientRect();
    if (/(auto|scroll)/.test(cs.overflowX) && n.scrollWidth > n.clientWidth) {
      if (d.x < r.left + 50) { n.scrollLeft -= 14; break; }
      if (d.x > r.right - 50) { n.scrollLeft += 14; break; }
    }
    if (/(auto|scroll)/.test(cs.overflowY) && n.scrollHeight > n.clientHeight) {
      if (d.y < r.top + 50) { n.scrollTop -= 14; break; }
      if (d.y > r.bottom - 50) { n.scrollTop += 14; break; }
    }
  }
  requestAnimationFrame(SortList.autoScroll);
};

window.addEventListener("keydown", e => { if (e.key === "Escape" && SortList.drag) SortList.cancel(); });

// ---------------------------------------------------------------- drop areas

/** The big empty-state drop area. */
function dropStage({ accept, multiple, onFiles, title, hint, iconName }) {
  const d = el("div", { class: "stage", tabindex: 0 },
    el("div", { class: "stage-inner" },
      el("div", { class: "stage-icon" }, icon(iconName || "upload", 54)),
      el("div", { class: "stage-title" }, title || t("drop.title")),
      el("div", { class: "stage-sub" }, hint || t("drop.sub"))));
  const pick = async () => { const fs = await pickFiles(accept, multiple); if (fs.length) onFiles(fs); };
  d.onclick = pick;
  d.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); } };
  return d;
}

/** The current tool's drop handler (files dropped anywhere on the page go here). */
let PAGE_DROP = null;
function setPageDrop(accept, fn) { PAGE_DROP = fn ? { accept, fn } : null; }

(function pageDrop() {
  let depth = 0;
  const over = () => $("#dropveil");
  window.addEventListener("dragenter", e => {
    if (!e.dataTransfer || ![...e.dataTransfer.types].includes("Files")) return;
    e.preventDefault();
    depth++;
    if (PAGE_DROP) over().classList.add("show");
  });
  window.addEventListener("dragleave", () => { if (--depth <= 0) { depth = 0; over().classList.remove("show"); } });
  window.addEventListener("dragover", e => e.preventDefault());
  window.addEventListener("drop", e => {
    e.preventDefault();
    depth = 0;
    over().classList.remove("show");
    if (!PAGE_DROP || !e.dataTransfer) return;
    droppedFiles(e.dataTransfer).then(giveFiles);
  });
})();

/** The files in a drop; a dropped folder gives every file in it (and in its folders). */
async function droppedFiles(dt) {
  // the entries must be taken during the drop event, before anything is awaited
  const entries = [...(dt.items || [])].filter(i => i.kind === "file").map(i => i.webkitGetAsEntry && i.webkitGetAsEntry());
  if (!entries.some(x => x && x.isDirectory)) return [...dt.files];
  const out = [];
  const walk = async entry => {
    if (!entry || entry.name.startsWith(".")) return;
    if (entry.isFile) { out.push(await new Promise((ok, bad) => entry.file(ok, bad))); return; }
    const reader = entry.createReader();
    // a folder is read in batches until an empty one comes back
    for (;;) {
      const batch = await new Promise((ok, bad) => reader.readEntries(ok, bad));
      if (!batch.length) break;
      batch.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
      for (const x of batch) await walk(x);
    }
  };
  try { for (const x of entries) await walk(x); }
  catch (err) { toast(L({ zh: "部分檔案無法讀取", en: "Some files could not be read" }), 4000); }
  return out;
}

/** Hands files to the current tool, like a drop. */
async function giveFiles(files) {
  if (!PAGE_DROP || !files.length) return;
  const drop = PAGE_DROP;
  if (!takesZip(drop.accept) && files.some(isZip)) files = await openZips(files);
  if (PAGE_DROP !== drop) return; // the tool changed meanwhile
  const fs = files.filter(f => accepts(drop.accept, f));
  if (fs.length) drop.fn(fs);
  else toast(L({ zh: "該工具無法處理這種檔案", en: "This tool does not take that kind of file" }));
}

/** Pasted links and file paths (one per line); null if the text is something else. */
function pastedSources(text) {
  const lines = (text || "").split(/\r?\n/).map(x => x.trim().replace(/^["']|["']$/g, "")).filter(x => x && !x.startsWith("#"));
  const ok = x => /^(https?|file):\/\/\S+$/i.test(x) || /^(\/|~\/|[A-Za-z]:\\)[^\n]*[^\/\\]$/.test(x);
  return lines.length && lines.length <= 50 && lines.every(ok) ? lines : null;
}

/** A pasted link or path -> a File (the local server fetches it; the web version can only fetch links that allow it). */
async function fetchSource(src) {
  if (LOCAL) {
    if (CAPS && CAPS.remote && !/^https?:/i.test(src))
      throw new Error(L({ zh: "無法讀取路徑；請把檔案拖進來", en: "Cannot read the path; drop the file instead" }));
    let r;
    try { r = await API.post("/api/grab", { src }); }
    catch (e) { throw new Error(L({ zh: "無法存取該檔案或連結", en: "Could not get that file or link" }) + "（" + e.message + "）"); }
    const blob = await (await fetch(API.fileUrl(r.id))).blob();
    return new File([blob], r.name, { type: blob.type });
  }
  if (!/^https?:/i.test(src)) throw new Error(L({ zh: "無法讀取路徑；請把檔案拖進來", en: "Cannot read the path; drop the file instead" }));
  let r;
  try { r = await fetch(src); } catch (e) { throw new Error(L({ zh: "靜態網頁版無法讀取該網站", en: "The static web version cannot read that site" })); }
  if (!r.ok) throw new Error(r.status + " " + r.statusText);
  const blob = await r.blob();
  let name = decodeURIComponent(new URL(r.url || src).pathname.split("/").pop() || "") || "download";
  if (!/\.\w+$/.test(name) && blob.type) name += "." + blob.type.split("/")[1].split(/[+;]/)[0];
  return new File([blob], name, { type: blob.type });
}

/** Ctrl+V: pasted files, screenshots, links and file paths go to the current tool, like a drop. */
window.addEventListener("paste", async e => {
  if (!PAGE_DROP || !e.clipboardData) return;
  const t = e.target;
  const typing = t && (t.isContentEditable || t.tagName === "TEXTAREA" || (t.tagName === "INPUT" && !["checkbox", "radio", "range", "button", "color", "file"].includes(t.type)));
  const stamp = new Date().toISOString().slice(0, 19).replace(/[-:]/g, "").replace("T", "-");
  const files = [...e.clipboardData.files].map(f =>
    // a screenshot arrives as "image.png": give it a name that will not clash
    /^image\.\w+$/.test(f.name) ? new File([f], "paste-" + stamp + "." + f.name.split(".")[1], { type: f.type }) : f);
  if (files.length) { e.preventDefault(); return giveFiles(files); }
  const srcs = pastedSources(e.clipboardData.getData("text/uri-list") || e.clipboardData.getData("text/plain"));
  // in a text box a pasted link is just text (the search box on the home page is the exception)
  if (!srcs || (typing && !(t.classList.contains("hs-input") && App.tab === "home"))) return;
  e.preventDefault();
  toast(L({ zh: "讀取中…", en: "Fetching…" }), 60000);
  const got = [];
  for (const src of srcs) {
    try { got.push(await fetchSource(src)); }
    catch (err) { toast((srcs.length > 1 ? src.split(/[\/\\]/).pop() + ": " : "") + err.message, 5000); }
  }
  if (got.length) { toast(L({ zh: "已貼上 ", en: "Pasted " }) + got.map(f => f.name).join("、")); giveFiles(got); }
});

// ---------------------------------------------------------------- option panels

/**
 * Option controls from a list of descriptions:
 * {key, type: number|text|password|color|select|check, label, choices: [[value, label, disabled]], min, max, step, unit, hint, show(opts)}
 * Selects with up to four short choices become segmented buttons.
 */
function optionsPanel(schema, opts, onChange) {
  const box = el("div", { class: "optgrid" });
  const rows = [], refresh = [];
  // every control is made once; a change only shows or hides rows, so nothing being typed in is replaced
  const visible = () => { rows.forEach(([o, row]) => { row.style.display = o.show && !o.show(opts) ? "none" : ""; }); refresh.forEach(f => f()); };
  const draw = () => {
    for (const o of schema) {
      const row = el("div", { class: "opt" }, el("label", {}, L(o.label)));
      row.append(control(o));
      if (o.hint) row.append(el("div", { class: "hint" }, L(o.hint)));
      rows.push([o, row]);
      box.append(row);
    }
    visible();
  };
  const set = (o, v) => { opts[o.key] = v; onChange && onChange(o.key); visible(); };
  const control = o => {
    if (o.type === "select" && o.choices.length <= 4 && !o.dropdown) {
      return el("div", { class: "seg" }, o.choices.map(([v, lab, off]) => el("button", {
        class: String(opts[o.key]) === String(v) ? "on" : "", disabled: !!off, onclick: e => { e.currentTarget.parentElement.querySelectorAll("button").forEach(b => b.classList.remove("on")); e.currentTarget.classList.add("on"); set(o, v); },
      }, L(lab))));
    }
    if (o.type === "select") {
      const s = el("select", { onchange: () => set(o, s.value) }, o.choices.map(([v, lab, off]) => (v === "-" ? el("option", { disabled: true }, "──────") :
        el("option", { value: v, selected: String(opts[o.key]) === String(v), disabled: !!off }, L(lab)))));
      return s;
    }
    if (o.type === "pair") { // two numbers, e.g. a ratio 4 : 5 or a size 1080 x 1350
      const box2 = el("div", { class: "inp pair" });
      o.keys.forEach((k, j) => {
        if (j) box2.append(el("span", { class: "unit" }, o.sep || "×"));
        box2.append(el("input", { type: "number", value: opts[k] ?? "", min: o.min, max: o.max, step: o.step, oninput: e => { const v = parseFloat(e.target.value); if (isFinite(v)) set({ key: k }, v); } }));
      });
      if (o.unit) box2.append(el("span", { class: "unit" }, o.unit));
      return box2;
    }
    if (o.type === "spectrum") { // a slider over a color band, with the usual values marked on it
      const lo = o.min, hi = o.max, pos = v => ((v - lo) / (hi - lo) * 100) + "%";
      const num = el("input", { type: "number", min: lo, max: hi, step: o.step || 1, value: opts[o.key] });
      const r = el("input", { type: "range", min: lo, max: hi, step: o.step || 1, value: opts[o.key] });
      const put = v => { v = Math.max(lo, Math.min(hi, v)); r.value = num.value = v; set(o, v); };
      r.oninput = () => put(+r.value);
      num.oninput = () => { const v = parseFloat(num.value); if (isFinite(v)) put(v); };
      // opacity: the band goes from see-through (a checkerboard) to the color itself, which may be another option
      if (o.alpha) {
        const paint = () => { const c = typeof o.alpha === "function" ? o.alpha(opts) : "#24211c"; r.style.background = `linear-gradient(90deg, transparent, ${c}), repeating-conic-gradient(#d8d2c4 0 25%, #fffdf7 0 50%) 0 0 / 8px 8px`; };
        paint();
        refresh.push(paint);
      }
      const marks = el("div", { class: "spec-marks" }, (o.marks || []).map(m => el("button", { type: "button", style: { left: pos(m) }, onclick: () => put(m) }, String(m))));
      return el("div", { class: "spectrum" + (o.reverse ? " rev" : "") },
        el("div", { class: "spec-row" }, el("div", { class: "spec-track" }, r, marks,
          o.ends ? el("div", { class: "spec-ends" }, el("span", {}, L(o.ends[0])), el("span", {}, L(o.ends[1]))) : null),
          el("div", { class: "inp spec-num" }, num)));
    }
    if (o.type === "ratio") return ratioPicker({ ids: o.ids, list: o.list, mine: o.mine || "any", value: opts[o.key], onChange: v => set(o, v) });
    if (o.type === "check") {
      const c = el("input", { type: "checkbox", checked: !!opts[o.key], onchange: () => set(o, c.checked) });
      return el("label", { class: "switch" }, c, el("span"));
    }
    if (o.type === "file") {
      const box2 = el("div", { class: "inp filepick" });
      const show = () => {
        const f = opts[o.key];
        box2.replaceChildren(
          btn("folder", f instanceof Blob ? L({ zh: "換一張", en: "Change" }) : L({ zh: "選檔案…", en: "Choose…" }), async () => { const [x] = await pickFiles(o.accept, false); if (x) { set(o, x); show(); } }, "ghost small"),
          el("span", { class: "fname" }, f instanceof Blob ? f.name : ""));
      };
      show();
      return box2;
    }
    if (o.type === "color") return el("div", { class: "inp" }, colorPicker(opts[o.key] || "#000000", v => { if (o.live) o.live(v); }, v => set(o, v)));
    // a password box that browsers do not offer to save: text drawn as dots (where that is supported)
    const dots = o.type === "password" && CSS.supports("-webkit-text-security", "disc");
    const i = el("input", {
      type: o.type === "number" ? "number" : o.type === "password" && !dots ? "password" : "text",
      class: dots ? "secret" : null, autocomplete: o.type === "password" ? "off" : null, spellcheck: o.type === "password" ? "false" : null,
      value: o.zero && +opts[o.key] === 0 ? "" : opts[o.key] ?? "", min: o.min, max: o.max, step: o.step, placeholder: L(o.zero || o.placeholder),
      oninput: () => {
        if (o.type !== "number") return set(o, i.value);
        if (o.zero && i.value.trim() === "") return set(o, 0); // empty = the "zero" meaning (no limit, same as the first…)
        const v = parseFloat(i.value);
        if (isFinite(v)) set(o, v); // an empty or half-typed number keeps the last value
      },
    });
    if (o.presets) { // a text box with ready-made values to click: [[value, label]]
      const chips = el("div", { class: "chips" }, (typeof o.presets === "function" ? o.presets() : o.presets).map(([v, lab]) => el("button", { type: "button", class: "btn ghost small", onclick: () => { i.value = v; set(o, v); } }, L(lab))));
      return el("div", { class: "presets" }, el("div", { class: "inp" }, i), chips);
    }
    return el("div", { class: "inp" }, i, o.unit ? el("span", { class: "unit" }, L(o.unit)) : null);
  };
  draw();
  return box;
}

/** "Other files" button for the line with the file's name. */
const changeBtn = (accept, load) => btn("folder", t("change"), async () => load(await pickFiles(accept, false)), "ghost small");

// ---------------------------------------------------------------- side panel that does not move

/**
 * The options panel beside a file stays where it first appears: it sticks at its own starting height (not at the top),
 * so scrolling the pages never shifts it. A panel taller than the space left scrolls by itself.
 */
function pinSide(side) {
  const tb = $("#toolbody");
  if (!tb || !side.isConnected || innerWidth <= 1000) { side.style.top = side.style.maxHeight = ""; return; }
  side.style.position = "static";
  const top = side.getBoundingClientRect().top - tb.getBoundingClientRect().top + tb.scrollTop;
  side.style.position = "";
  side.style.top = Math.max(0, top) + "px";
  side.style.maxHeight = Math.max(240, tb.clientHeight - top - 16) + "px";
}
const pinAllSides = () => $$("#toolbody .side").forEach(pinSide);
new MutationObserver(muts => { if (muts.some(m => [...m.addedNodes].some(n => n.nodeType === 1 && (n.matches(".side") || n.querySelector(".side"))))) { requestAnimationFrame(pinAllSides); setTimeout(pinAllSides, 450); } }) // again once the page's rise-in is over
  .observe(document.getElementById("toolbody"), { childList: true, subtree: true });
window.addEventListener("resize", () => requestAnimationFrame(pinAllSides));

// ---------------------------------------------------------------- crop frame

/**
 * A picture with a frame on it: drag inside the frame to move it, a corner to resize it (kept at `ratio`, width/height,
 * when given). rect {x, y, w, h} is in picture pixels (null: the largest frame in the middle); onChange(rect) after each drag.
 * grid [cols, rows]: lines inside the frame. size: the longest side on screen. Returns the element, with .rect() and .setRatio(q).
 */
function cropBox(bmp, { ratio = null, rect = null, onChange, grid = null, size = 560 } = {}) {
  const W = bmp.width, H = bmp.height, k = Math.min(1, size / Math.max(W, H)) || 1;
  const c = el("canvas", { class: "crop-img" });
  c.width = Math.round(W * k); c.height = Math.round(H * k);
  c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
  const box = el("div", { class: "crop-frame" }, ...["nw", "ne", "sw", "se"].map(h => el("span", { class: "crop-h " + h, "data-h": h })));
  const wrap = el("div", { class: "crop-wrap", style: { width: c.width + "px", height: c.height + "px" } }, c, box);
  const centered = q => { let w = W, h = W / q; if (h > H) { h = H; w = H * q; } return { x: (W - w) / 2, y: (H - h) / 2, w, h }; };
  let r = rect ? { ...rect } : ratio ? centered(ratio) : { x: 0, y: 0, w: W, h: H };
  const draw = () => {
    Object.assign(box.style, { left: r.x * k + "px", top: r.y * k + "px", width: r.w * k + "px", height: r.h * k + "px" });
    if (grid) {
      const [cols, rows] = grid;
      box.style.backgroundImage = [
        cols > 1 ? `repeating-linear-gradient(to right, transparent 0 calc(${100 / cols}% - 1px), rgba(255,255,255,.9) calc(${100 / cols}% - 1px) ${100 / cols}%)` : "",
        rows > 1 ? `repeating-linear-gradient(to bottom, transparent 0 calc(${100 / rows}% - 1px), rgba(255,255,255,.9) calc(${100 / rows}% - 1px) ${100 / rows}%)` : ""].filter(Boolean).join(",") || "none";
    }
  };
  box.addEventListener("pointerdown", e => {
    if (e.button !== 0) return;
    e.preventDefault();
    box.setPointerCapture(e.pointerId);
    const h = e.target.dataset.h, r0 = { ...r }, sx = e.clientX, sy = e.clientY;
    const move = ev => {
      const dx = (ev.clientX - sx) / k, dy = (ev.clientY - sy) / k;
      if (!h) { r.x = Math.max(0, Math.min(W - r.w, r0.x + dx)); r.y = Math.max(0, Math.min(H - r.h, r0.y + dy)); }
      else {
        // the opposite corner stays put
        const ax = h.includes("w") ? r0.x + r0.w : r0.x, ay = h.includes("n") ? r0.y + r0.h : r0.y;
        let w = Math.max(16 / k, r0.w + (h.includes("w") ? -dx : dx)), hh = Math.max(16 / k, r0.h + (h.includes("n") ? -dy : dy));
        const maxW = h.includes("w") ? ax : W - ax, maxH = h.includes("n") ? ay : H - ay;
        if (ratio) { if (w / hh > ratio) hh = w / ratio; else w = hh * ratio; const f = Math.min(1, maxW / w, maxH / hh); w *= f; hh *= f; }
        else { w = Math.min(w, maxW); hh = Math.min(hh, maxH); }
        r = { x: h.includes("w") ? ax - w : ax, y: h.includes("n") ? ay - hh : ay, w, h: hh };
      }
      draw();
    };
    const up = () => { box.removeEventListener("pointermove", move); box.removeEventListener("pointerup", up); onChange && onChange({ ...r }); };
    box.addEventListener("pointermove", move);
    box.addEventListener("pointerup", up);
  });
  draw();
  wrap.rect = () => ({ ...r });
  wrap.setRatio = q => { ratio = q; r = q ? centered(q) : { x: 0, y: 0, w: W, h: H }; draw(); };
  wrap.setGrid = g => { grid = g; draw(); };
  return wrap;
}

// ---------------------------------------------------------------- color picker

const hexOk = v => /^#?[0-9a-f]{6}$/i.test(v) || /^#?[0-9a-f]{3}$/i.test(v);
function hexToRgb(h) {
  h = h.replace("#", "");
  if (h.length === 3) h = [...h].map(c => c + c).join("");
  return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16));
}
const rgbToHex = (r, g, b) => "#" + [r, g, b].map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");
function rgbToHsv(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0;
  if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, mx ? d / mx : 0, mx];
}
function hsvToRgb(h, s, v) {
  const f = n => { const k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
  return [f(5) * 255, f(3) * 255, f(1) * 255];
}

/** The color of the page at a point: from a picture, a canvas or a video under it, else the background. Null if it cannot be read. */
function colorAt(x, y) {
  const hexOf = (r, g, b) => rgbToHex(r, g, b);
  for (const n of document.elementsFromPoint(x, y)) {
    if (n.closest && n.closest(".pickveil")) continue;
    if (n instanceof HTMLCanvasElement || n instanceof HTMLImageElement || n instanceof HTMLVideoElement) {
      const r = n.getBoundingClientRect();
      const w = n.naturalWidth || n.videoWidth || n.width, h = n.naturalHeight || n.videoHeight || n.height;
      if (!w || !h || !r.width || !r.height) continue;
      // where the picture is drawn in its box ("contain" leaves bands)
      let bx = r.left, by = r.top, bw = r.width, bh = r.height;
      if (getComputedStyle(n).objectFit === "contain") {
        const k = Math.min(r.width / w, r.height / h);
        bw = w * k; bh = h * k; bx += (r.width - bw) / 2; by += (r.height - bh) / 2;
      }
      const px = Math.floor((x - bx) / bw * w), py = Math.floor((y - by) / bh * h);
      if (px < 0 || py < 0 || px >= w || py >= h) continue;
      try {
        let d;
        if (n instanceof HTMLCanvasElement && n.getContext("2d")) d = n.getContext("2d").getImageData(px, py, 1, 1).data;
        else {
          const c = document.createElement("canvas"); c.width = 1; c.height = 1;
          const g = c.getContext("2d", { willReadFrequently: true });
          g.drawImage(n, px, py, 1, 1, 0, 0, 1, 1);
          d = g.getImageData(0, 0, 1, 1).data;
        }
        if (d[3] > 0) return hexOf(d[0], d[1], d[2]);
      } catch (e) { /* a picture from another site cannot be read */ }
      continue;
    }
    for (let m = n; m && m.nodeType === 1; m = m.parentElement) {
      const c = getComputedStyle(m).backgroundColor.match(/[\d.]+/g);
      if (c && (c.length < 4 || +c[3] > 0)) return hexOf(+c[0], +c[1], +c[2]);
    }
  }
  return null;
}

/** Where the browser has no eyedropper (phones): the next tap on the page gives its color; Esc or a second tap on the note cancels. */
function pickFromPage() {
  return new Promise(resolve => {
    const veil = el("div", { class: "pickveil" }, el("div", { class: "pickveil-note" }, icon("pipette", 16), L({ zh: "點一下要吸的顏色", en: "Tap the color to pick" })));
    const done = v => { veil.remove(); document.removeEventListener("keydown", esc, true); resolve(v); };
    const esc = e => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); done(null); } };
    veil.addEventListener("pointerdown", e => {
      e.preventDefault();
      if (e.target.closest(".pickveil-note")) return done(null);
      const v = colorAt(e.clientX, e.clientY);
      if (!v) toast(L({ zh: "顏色無法辨識", en: "Could not read the color there" }));
      done(v);
    });
    document.addEventListener("keydown", esc, true);
    (document.querySelector("dialog[open]") || document.body).append(veil);
  });
}

/**
 * A color swatch. Hovering it (or tapping, on touch) opens a panel: saturation/brightness square, hue bar,
 * R G B and hex boxes, and an eyedropper where the browser has one. live(hex) while dragging; change(hex) when a color is set.
 */
function colorPicker(value, live, change) {
  let hex = hexOk(value) ? (value[0] === "#" ? value : "#" + value).toLowerCase() : "#000000";
  let [h, s, v] = rgbToHsv(...hexToRgb(hex));
  const sw = el("button", { type: "button", class: "cswatch", title: hex }, el("span", { style: { background: hex } }));
  let pop = null, leaveTimer = 0, dragging = false, setTimer = 0, hoverAt = 0;

  const emit = final => {
    sw.firstChild.style.background = hex; sw.title = hex;
    live && live(hex);
    clearTimeout(setTimer);
    // while dragging the color is set a few times a second; at the end it is set at once
    if (final) change(hex); else setTimer = setTimeout(() => change(hex), 120);
  };
  const fromHsv = final => { hex = rgbToHex(...hsvToRgb(h, s, v)); sync(); emit(final); };
  const fromHex = (x, final) => { if (!hexOk(x)) return; hex = rgbToHex(...hexToRgb(x)); [h, s, v] = rgbToHsv(...hexToRgb(hex)); sync(true); emit(final); };

  let sq, dot, hue, knob, inR, inG, inB, inHex;
  const sync = keepTyping => {
    if (!pop) return;
    sq.style.background = `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, hsl(${h} 100% 50%))`;
    dot.style.left = s * 100 + "%"; dot.style.top = (1 - v) * 100 + "%"; dot.style.background = hex;
    knob.style.left = h / 360 * 100 + "%";
    const [r, g, b] = hexToRgb(hex), act = document.activeElement;
    [[inR, r], [inG, g], [inB, b]].forEach(([i, n]) => { if (i !== act) i.value = n; });
    if (inHex !== act || !keepTyping) inHex.value = hex.slice(1);
  };
  const drag = (elem, onPos) => elem.addEventListener("pointerdown", e => {
    e.preventDefault();
    elem.setPointerCapture(e.pointerId);
    dragging = true;
    const at = ev => { const r = elem.getBoundingClientRect(); onPos(Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)), Math.max(0, Math.min(1, (ev.clientY - r.top) / r.height))); };
    at(e);
    const mv = ev => at(ev);
    const up = () => { elem.removeEventListener("pointermove", mv); elem.removeEventListener("pointerup", up); dragging = false; emit(true); };
    elem.addEventListener("pointermove", mv);
    elem.addEventListener("pointerup", up);
  });
  const place = () => {
    const r = sw.getBoundingClientRect(), pw = pop.offsetWidth, ph = pop.offsetHeight;
    let x = r.left, y = r.bottom + 6;
    if (x + pw > innerWidth - 8) x = innerWidth - 8 - pw;
    if (y + ph > innerHeight - 8) y = Math.max(8, r.top - 6 - ph);
    pop.style.left = Math.max(8, x) + "px"; pop.style.top = y + "px";
  };
  const open = () => {
    clearTimeout(leaveTimer);
    if (pop) return;
    sq = el("div", { class: "cp-sq" }, dot = el("span", { class: "cp-dot" }));
    hue = el("div", { class: "cp-hue" }, knob = el("span", { class: "cp-knob" }));
    drag(sq, (x, y) => { s = x; v = 1 - y; fromHsv(false); });
    drag(hue, x => { h = Math.min(359.9, x * 360); fromHsv(false); });
    const num = () => el("input", { type: "number", min: 0, max: 255, class: "cp-n", oninput: () => {
      const vals = [inR, inG, inB].map(i => Math.max(0, Math.min(255, parseInt(i.value, 10) || 0)));
      fromHex(rgbToHex(...vals), true);
    } });
    inR = num(); inG = num(); inB = num();
    inHex = el("input", { type: "text", class: "cp-hex", maxlength: 7, spellcheck: "false", oninput: () => fromHex(inHex.value.trim(), true) });
    const row = el("div", { class: "cp-row" },
      el("label", {}, el("span", {}, "R"), inR), el("label", {}, el("span", {}, "G"), inG), el("label", {}, el("span", {}, "B"), inB),
      el("label", { class: "cp-hexl" }, el("span", {}, "#"), inHex));
    pop = el("div", { class: "cpop" }, sq, hue, row);
    pop.addEventListener("pointerenter", () => clearTimeout(leaveTimer));
    pop.addEventListener("pointerleave", e => { if (e.pointerType === "mouse") leaveSoon(); });
    // shown on the top layer where the browser can (so a dialog does not clip it); inside a dialog it stays a part of it
    (sw.closest("dialog") || document.body).append(pop);
    if (pop.showPopover) { pop.popover = "manual"; pop.showPopover(); }
    sync();
    place();
    const shown = pop;
    requestAnimationFrame(() => shown.classList.add("show")); // fades in
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("keydown", esc, true);
  };
  const close = () => {
    clearTimeout(leaveTimer);
    if (!pop) return;
    // fades out, then goes
    const gone = pop;
    gone.classList.remove("show");
    setTimeout(() => gone.remove(), 160);
    pop = null;
    document.removeEventListener("pointerdown", outside, true);
    document.removeEventListener("keydown", esc, true);
  };
  // the mouse leaving closes it after a moment (not while dragging or typing in it)
  const leaveSoon = () => {
    clearTimeout(leaveTimer);
    leaveTimer = setTimeout(() => {
      if (!pop || dragging || pop.contains(document.activeElement) || pop.matches(":hover") || sw.matches(":hover")) return;
      close();
    }, 280);
  };
  const outside = e => { if (pop && !pop.contains(e.target) && !sw.contains(e.target)) close(); };
  const esc = e => { if (e.key === "Escape" && pop) { e.preventDefault(); e.stopPropagation(); close(); sw.focus(); } };
  // a mouse opens it by pointing at it; a finger or pen by tapping
  sw.addEventListener("pointerenter", e => { if (e.pointerType === "mouse") { if (!pop) hoverAt = performance.now(); open(); } });
  sw.addEventListener("pointerleave", e => { if (e.pointerType === "mouse") leaveSoon(); });
  sw.addEventListener("click", () => (pop && performance.now() - hoverAt > 600 ? close() : open()));
  // a swatch taken off the page takes its panel with it
  const gone = new MutationObserver(() => { if (pop && !sw.isConnected) { close(); gone.disconnect(); } });
  sw.addEventListener("pointerenter", () => gone.observe(document.body, { childList: true, subtree: true }), { once: true });
  const wrap = el("span", { class: "cpick" }, sw);
  // the eyedropper sits beside the swatch; where the browser has none (phones), a tap on the page picks from it
  wrap.append(el("button", { type: "button", class: "btn icon ghost cp-drop", title: L({ zh: "從畫面吸色", en: "Pick a color from the screen" }), onclick: async () => {
    close();
    if (window.EyeDropper) { try { const r = await new EyeDropper().open(); fromHex(r.sRGBHex, true); } catch (e) { /* cancelled */ } return; }
    const got = await pickFromPage();
    if (got) fromHex(got, true);
  } }, icon("pipette", 17)));
  wrap.setValue = x => { if (hexOk(x)) { hex = rgbToHex(...hexToRgb(x)); [h, s, v] = rgbToHsv(...hexToRgb(hex)); sw.firstChild.style.background = hex; sw.title = hex; sync(); } };
  return wrap;
}

// ---------------------------------------------------------------- shape / ratio picker (PDF crop, batch resize)

/** Shared target shapes. w, h: proportions (paper in mm); mm: a paper size (can be given a DPI); dash: no fixed shape. */
const RATIO_PRESETS = [
  { id: "free", dash: true, label: { zh: "自由", en: "Free" } },
  { id: "page", page: true, label: { zh: "原頁面比例", en: "Page ratio" } },
  "-",
  { id: "a4p", w: 210, h: 297, mm: true, label: { zh: "A4 直式", en: "A4 portrait" } },
  { id: "a4l", w: 297, h: 210, mm: true, label: { zh: "A4 橫式", en: "A4 landscape" } },
  { id: "a5p", w: 148, h: 210, mm: true, label: { zh: "A5 直式", en: "A5 portrait" } },
  { id: "a5l", w: 210, h: 148, mm: true, label: { zh: "A5 橫式", en: "A5 landscape" } },
  { id: "ltp", w: 215.9, h: 279.4, mm: true, label: { zh: "Letter 直式", en: "Letter portrait" } },
  { id: "ltl", w: 279.4, h: 215.9, mm: true, label: { zh: "Letter 橫式", en: "Letter landscape" } },
  "-",
  ...[[16, 9], [9, 16], [4, 3], [3, 4], [3, 2], [2, 3], [1, 1]].map(([w, h]) => ({ id: w + ":" + h, w, h, label: w + ":" + h })),
  "-",
  // photo prints (inches) and ID photos (Taiwan: 1 inch = 2.8 x 3.5 cm, 2 inch = 3.5 x 4.5 cm)
  ...[[3, 5], [4, 6], [5, 7], [8, 10]].map(([w, h]) => ({ id: `in${w}x${h}`, w: w * 25.4, h: h * 25.4, mm: true, label: { zh: `${w}×${h} 吋`, en: `${w}×${h} in` } })),
  { id: "id1", w: 28, h: 35, mm: true, label: { zh: "1 吋大頭照", en: "1-inch ID photo" } },
  { id: "id2", w: 35, h: 45, mm: true, label: { zh: "2 吋／護照", en: "2-inch / passport" } },
  { id: "us2", w: 50.8, h: 50.8, mm: true, label: { zh: "美國 2×2 吋", en: "US 2×2 in" } },
];

/** Sizes added with "+" (kept in this browser): {id, w, h, unit: ratio | mm | cm | in | px, name}. */
const MyShapes = {
  list() { try { return JSON.parse(localStorage.getItem("yatb.shapes") || "[]"); } catch (e) { return []; } },
  save(l) { localStorage.setItem("yatb.shapes", JSON.stringify(l)); },
  add(s) { const l = this.list(); s.id = "my" + Date.now().toString(36); l.push(s); this.save(l); return s.id; },
  remove(id) { this.save(this.list().filter(s => s.id !== id)); },
  /** As a preset: paper sizes in mm, exact pixels (px), or a plain ratio. */
  preset(s) {
    const k = { mm: 1, cm: 10, in: 25.4 }[s.unit];
    const num = n => +(+n).toFixed(2);
    const label = s.name || (s.unit === "ratio" ? `${num(s.w)}:${num(s.h)}` : `${num(s.w)}×${num(s.h)} ${{ px: "px", mm: "mm", cm: "cm", in: L({ zh: "吋", en: "in" }) }[s.unit]}`);
    return { id: s.id, w: k ? s.w * k : +s.w, h: k ? s.h * k : +s.h, mm: !!k, px: s.unit === "px", mine: true, label };
  },
};
const ratioPreset = id => RATIO_PRESETS.find(r => r.id === id) || ((s => s && MyShapes.preset(s))(MyShapes.list().find(s => s.id === id)));
/** width / height of a preset (the page's own for "page"); null when it has no fixed shape. */
function ratioOfId(id, pw, ph) {
  const r = ratioPreset(id);
  if (!r || r.dash) return null;
  return r.page ? pw / ph : r.w / r.h;
}

const SVGNS = "http://www.w3.org/2000/svg";
/** A small rectangle drawn at the true proportions w : h (a dashed one for shapes that are not fixed). */
function ratioSvg(r, size = 24) {
  const [w, h] = r.page ? [3, 4] : r.dash ? [4, 3] : [r.w, r.h];
  const k = (size - 4) / Math.max(w, h), rw = w * k, rh = h * k;
  const s = document.createElementNS(SVGNS, "svg");
  s.setAttribute("viewBox", `0 0 ${size} ${size}`); s.setAttribute("width", size); s.setAttribute("height", size); s.setAttribute("class", "ratiosvg");
  const rect = document.createElementNS(SVGNS, "rect");
  for (const [a, v] of Object.entries({ x: (size - rw) / 2, y: (size - rh) / 2, width: rw, height: rh, rx: 1 })) rect.setAttribute(a, v);
  if (r.dash) rect.setAttribute("stroke-dasharray", "3 2");
  s.append(rect);
  if (r.page) { // a folded corner
    const p = document.createElementNS(SVGNS, "path"), x = (size + rw) / 2, y = (size - rh) / 2;
    p.setAttribute("d", `M${x - 5} ${y}v5h5`); s.append(p);
  }
  return s;
}

/**
 * A button that opens a small popover of shapes, each drawn at its true proportions.
 * ids: which presets to offer (or list: own entries {id, w, h, label, dash} and "-"); value: the selected id; onChange(id).
 * Returns the button, with .set(id).
 */
function ratioPicker({ ids, list, value, onChange, mine = "any", toId }) {
  const base = list || RATIO_PRESETS.filter(r => r === "-" || ids.includes(r.id));
  // sizes added with "+": all of them, or (mine: "px") only pixel sizes; toId gives them an id the caller understands
  const myItems = () => mine ? MyShapes.list().filter(s => mine === "any" || (mine === "px" ? s.unit === "px" : ["mm", "cm", "in"].includes(s.unit))).map(s => ({ ...MyShapes.preset(s), id: toId ? toId(s) : s.id, myId: s.id })) : [];
  let items = base, clean = [];
  const find = id => items.find(r => r !== "-" && r.id === id);
  const fresh = () => {
    const my = myItems();
    items = my.length ? [...base, "-", ...my] : base;
    clean = items.filter((r, i) => r !== "-" || (i > 0 && items[i - 1] !== "-"));
    while (clean.length && clean[clean.length - 1] === "-") clean.pop();
  };
  fresh();
  ids = ids || base.filter(r => r !== "-").map(r => r.id);
  const cur = el("span", { class: "ratio-cur" });
  const b = el("button", { class: "ratiobtn", type: "button", "aria-haspopup": "true" }, cur, icon("chevDown", 14));
  const show = () => { const r = find(value) || find(ids[0]); cur.replaceChildren(ratioSvg(r), el("span", {}, L(r.label))); };
  const pick = id => { value = id; show(); closeMenu(); b.focus(); onChange && onChange(id); };
  const open = () => {
    closeMenu();
    fresh();
    const menu = el("div", { class: "menu floating ratiomenu", role: "listbox" });
    for (const r of clean) {
      if (r === "-") { menu.append(el("hr")); continue; }
      const item = el("button", { type: "button", role: "option", class: (r.id === value ? "on" : "") + (r.wide ? " wide" : ""), "data-id": r.id, onclick: () => pick(r.id) }, ratioSvg(r), el("span", {}, L(r.label)));
      if (r.myId) item.append(el("span", { class: "ratiodel", role: "button", title: t("remove"), onclick: e => {
        e.stopPropagation();
        MyShapes.remove(r.myId);
        if (value === r.id) { value = ids[0]; show(); onChange && onChange(value); }
        open();
      } }, icon("x", 12)));
      menu.append(item);
    }
    menu.addEventListener("keydown", e => {
      const bs = [...menu.querySelectorAll("button")], i = bs.indexOf(document.activeElement);
      const go = d => { e.preventDefault(); bs[Math.max(0, Math.min(bs.length - 1, i + d))].focus(); };
      if (e.key === "Escape") b.focus();
      else if (e.key === "ArrowDown") go(2);
      else if (e.key === "ArrowUp") go(-2);
      else if (e.key === "ArrowRight") go(1);
      else if (e.key === "ArrowLeft") go(-1);
    });
    document.body.append(menu);
    const r = b.getBoundingClientRect(), h = menu.offsetHeight, w = menu.offsetWidth, below = innerHeight - r.bottom;
    menu.style.top = Math.max(8, Math.min(innerHeight - h - 8, below >= h + 12 || r.top < below ? r.bottom + 6 : r.top - h - 6)) + "px";
    menu.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left)) + "px";
    MENU.el = menu; MENU.owner = b; MENU.at = Date.now();
    requestAnimationFrame(() => { menu.classList.add("open"); (menu.querySelector("button.on") || menu.querySelector("button")).focus({ preventScroll: true }); });
  };
  b.onclick = e => { e.stopPropagation(); if (MENU.owner === b) closeMenu(); else open(); };
  if (!mine) { b.set = id => { value = id; show(); }; show(); return b; }
  const plus = el("button", { type: "button", class: "btn icon ratioplus", title: L({ zh: "自訂尺寸", en: "Add a size" }), onclick: e => {
    e.stopPropagation();
    if (MENU.owner === plus) return closeMenu();
    shapeForm(plus, mine === "px" ? ["px"] : mine === "paper" ? ["cm", "mm", "in"] : ["ratio", "cm", "mm", "in", "px"], s => { fresh(); pick(toId ? toId(s) : s.id); });
  } }, icon("plus", 16));
  const wrap = el("span", { class: "ratiowrap" }, b, plus);
  wrap.set = id => { value = id; show(); };
  show();
  return wrap;
}

/** The unit last used in the "+" form (for this visit only). */
let SHAPE_UNIT = null;
localStorage.removeItem("yatb.shapes.unit");

/** The small form behind "+": width, height, unit and an optional name; added(shape) once saved. */
function shapeForm(anchor, units, added) {
  closeMenu();
  const UNIT = { ratio: { zh: "比例", en: "Ratio" }, cm: "cm", mm: "mm", in: { zh: "吋", en: "inch" }, px: "px" };
  let unit = SHAPE_UNIT;
  if (!units.includes(unit)) unit = units[0];
  const num = (v) => el("input", { type: "number", min: 0.01, step: "any", value: v, class: "short" });
  const w = num(unit === "px" ? 1080 : 4), h = num(unit === "px" ? 1350 : 5);
  const sep = el("span", { class: "unit" }, unit === "ratio" ? ":" : "×");
  const name = el("input", { type: "text", placeholder: L({ zh: "名稱（選填）", en: "Name (optional)" }) });
  const seg = el("div", { class: "seg" }, units.map(u => el("button", { type: "button", class: u === unit ? "on" : "", onclick: e => {
    unit = u; sep.textContent = u === "ratio" ? ":" : "×";
    $$("button", seg).forEach(x => x.classList.toggle("on", x === e.currentTarget));
  } }, L(UNIT[u]))));
  const save = () => {
    const W = parseFloat(w.value), H = parseFloat(h.value);
    if (!(W > 0 && H > 0)) return (W > 0 ? h : w).focus();
    SHAPE_UNIT = unit;
    const s = { w: W, h: H, unit, name: name.value.trim() };
    s.id = MyShapes.add(s);
    closeMenu();
    added(s);
  };
  const menu = el("div", { class: "menu floating shapeform", onkeydown: e => { if (e.key === "Enter") { e.preventDefault(); save(); } } },
    units.length > 1 ? seg : null,
    el("div", { class: "inp pair" }, w, sep, h),
    name,
    btn("check", L({ zh: "加入", en: "Add" }), save, "primary small"));
  menu.addEventListener("click", e => e.stopPropagation());
  document.body.append(menu);
  const r = anchor.getBoundingClientRect(), mh = menu.offsetHeight, mw = menu.offsetWidth;
  menu.style.top = (innerHeight - r.bottom >= mh + 12 ? r.bottom + 6 : Math.max(8, r.top - mh - 6)) + "px";
  menu.style.left = Math.max(8, Math.min(innerWidth - mw - 8, r.right - mw)) + "px";
  MENU.el = menu; MENU.owner = anchor; MENU.at = Date.now();
  requestAnimationFrame(() => { menu.classList.add("open"); w.focus(); w.select(); });
}

/** A progress bar with a label; .set(p, label), .hide(). */
function progressBar() {
  const bar = el("div", { class: "prog" }, el("div", { class: "prog-fill" }), el("span", { class: "prog-label" }));
  bar.set = (p, label) => { bar.classList.add("show"); bar.firstChild.style.width = Math.round(p * 100) + "%"; if (label) bar.lastChild.textContent = label; };
  bar.hide = () => bar.classList.remove("show");
  return bar;
}

// ---------------------------------------------------------------- results

/**
 * Result cards for outputs [{name, blob}] or server outputs [{id, name, size}]; PDFs get a "continue with" menu.
 * inputSize: shown as "before -> after" when there is one output.
 */
function showResults(box, outs, inputSize) {
  box.innerHTML = "";
  if (outs.length > 1) {
    // several files: one button for all of them (the browser may ask once whether to allow several downloads)
    box.append(el("div", { class: "res-all" }, el("span", { class: "count" }, outs.length + L({ zh: " 個檔案", en: outs.length === 1 ? " file" : " files" })),
      btn("download", L({ zh: "全部下載", en: "Download all" }), async () => {
        for (const o of outs) {
          saveBlob(o.blob || await (await fetch(API.fileUrl(o.id))).blob(), o.name);
          await new Promise(r => setTimeout(r, 250));
        }
      }, "primary")));
  }
  outs.forEach((o, i) => {
    const size = o.blob ? o.blob.size : o.size;
    const href = o.blob ? URL.createObjectURL(o.blob) : API.fileUrl(o.id);
    const dl = o.blob ? href : API.fileUrl(o.id, true);
    const isPdf = /\.pdf$/i.test(o.name), isImg = /\.(png|jpe?g|gif|webp|avif|bmp|ico)$/i.test(o.name), isVid = /\.(mp4|webm|mov)$/i.test(o.name), isMd = /\.(md|markdown)$/i.test(o.name);
    const prev = el("div", { class: "res-thumb" });
    if (isPdf) (o.blob ? Promise.resolve(new File([o.blob], o.name, { type: "application/pdf" })) : serverFile(o)).then(f => { o._file = f; prev.append(pageThumb(f, 0, 90)); });
    else if (isImg) prev.append(el("img", { class: "thumbimg", src: href }));
    else if (isVid) prev.append(el("video", { src: href, muted: true, preload: "metadata", class: "thumbimg" }));
    else prev.append(icon(/\.zip$/i.test(o.name) ? "layers" : /\.(mp3|wav|m4a|ogg|opus|flac|aac)$/i.test(o.name) ? "music" : "file", 30));
    let sizeText = fmtSize(size);
    if (inputSize && outs.length === 1) {
      const pct = Math.round((1 - size / inputSize) * 100);
      sizeText = fmtSize(inputSize) + " → " + fmtSize(size) + (pct > 0 ? `（−${pct}%）` : "");
    }
    const card = el("div", { class: "res", style: { animationDelay: i * 60 + "ms" } },
      prev,
      el("div", { class: "res-info" }, el("div", { class: "res-name", title: o.name }, o.name), el("div", { class: "res-size" }, sizeText), o.note ? el("div", { class: "res-note" }, o.note) : null),
      el("div", { class: "res-actions" },
        isPdf && thenMenu(o),
        isMd && MarkdownEditor.thenButton(o),
        isImg && copyBtn(async () => o.blob || await (await fetch(API.fileUrl(o.id))).blob(), "ghost", null),
        el("a", { href, target: "_blank", class: "btn ghost", title: t("open") }, icon("external")),
        el("a", { href: dl, download: o.name, class: "btn primary" }, icon("download"), el("span", {}, t("download")))));
    box.append(card);
    // transcripts and Markdown: show the start of the text
    if (!o.blob && /\.(txt|md|srt|vtt)$/i.test(o.name) && size < 2e6) {
      const pre = el("pre", { class: "res-text" });
      box.append(pre);
      fetch(href).then(r => r.text()).then(x => { pre.textContent = x.length > 6000 ? x.slice(0, 6000) + "\n…" : x; });
    }
  });
}

/** "Continue with" menu: open this output in another PDF tool. */
// The menu lives on <body> with a fixed position, so nothing on the page can cover or clip it.
const MENU = { el: null, owner: null };
function closeMenu() {
  if (!MENU.el) return;
  const m = MENU.el;
  MENU.el = MENU.owner = null;
  m.classList.remove("open");
  setTimeout(() => m.remove(), 200);
}
function thenMenu(o) {
  const b = btn("arrowRight", t("then"), e => {
    e.stopPropagation();
    if (MENU.owner === b) return closeMenu();
    closeMenu();
    const menu = el("div", { class: "menu floating" });
    for (const tool of PDF_TOOLS.filter(x => x.chain !== false)) {
      menu.append(el("button", {
        onclick: async () => {
          closeMenu();
          const f = o._file || (o.blob ? new File([o.blob], o.name, { type: "application/pdf" }) : await serverFile(o));
          App.open("pdf", tool.id, [f]);
        },
      }, icon(tool.icon, 16), el("span", {}, L(tool.title))));
    }
    document.body.append(menu);
    const r = b.getBoundingClientRect(), h = menu.offsetHeight, w = menu.offsetWidth;
    const below = innerHeight - r.bottom;
    const top = below >= h + 12 || r.top < below ? r.bottom + 6 : r.top - h - 6; // open upwards near the bottom
    menu.style.top = Math.max(8, Math.min(innerHeight - h - 8, top)) + "px";
    menu.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.right - w)) + "px";
    MENU.el = menu; MENU.owner = b;
    requestAnimationFrame(() => menu.classList.add("open"));
  }, "ghost");
  return b;
}
document.addEventListener("click", e => { if (MENU.el && !MENU.el.contains(e.target)) closeMenu(); });
window.addEventListener("resize", closeMenu);
document.addEventListener("scroll", e => { if (MENU.el && (MENU.el.contains(e.target) || Date.now() - (MENU.at || 0) < 250)) return; closeMenu(); }, true); // not for the menu's own scrolling, nor the scroll that brought the button into view
window.addEventListener("keydown", e => { if (e.key === "Escape") closeMenu(); });

/** A right-click menu at a screen point; items: {icon, label, fn, key} | {row: element} | "-" (falsy items are skipped). */
function contextMenu(x, y, items) {
  closeMenu();
  const menu = el("div", { class: "menu floating ctx" });
  for (const it of items) {
    if (!it) continue;
    if (it === "-") { if (menu.lastChild && menu.lastChild.tagName !== "HR") menu.append(el("hr")); continue; }
    if (it.row) { menu.append(it.row); continue; }
    menu.append(el("button", { onclick: () => { closeMenu(); it.fn(); } }, icon(it.icon, 16), el("span", {}, it.label), it.key ? el("kbd", {}, it.key) : null));
  }
  if (menu.lastChild && menu.lastChild.tagName === "HR") menu.lastChild.remove();
  document.body.append(menu);
  const w = menu.offsetWidth, h = menu.offsetHeight;
  menu.style.left = Math.max(8, Math.min(x, innerWidth - w - 8)) + "px";
  menu.style.top = Math.max(8, Math.min(y, innerHeight - h - 8)) + "px";
  MENU.el = menu; MENU.owner = null;
  requestAnimationFrame(() => menu.classList.add("open"));
}

/** Calls fn(event, key) when a card of a SortList is right-clicked; the card gets selected first if it was not. */
function onCardMenu(list, fn) {
  list.el.addEventListener("contextmenu", e => {
    const card = e.target.closest("[data-key]");
    if (!card || card.parentElement !== list.el) return;
    e.preventDefault();
    const key = card.dataset.key;
    if (!list.sel.has(key)) list.select([key], key);
    fn(e, key);
  });
}

/** Whether a tool cannot run here: it needs a program and there is no local server, or the program is missing. */
const INSTALLABLE = ["asr"]; // optional components the settings panel can install: a missing one does not lock a tool
function isLocked(tool) {
  const needs = tool.needs || [];
  return needs.length > 0 && (!LOCAL || needs.some(n => !CAPS[n] && !INSTALLABLE.includes(n)));
}

/** A pop-up window; it closes with its buttons, Esc, or a click beside it. Returns the <dialog>. */
function modal(...kids) {
  const d = el("dialog", { class: "modal" }, ...kids);
  d.addEventListener("close", () => d.remove());
  document.body.append(d);
  d.showModal();
  return d;
}
// a click on the dimmed area around any open dialog closes it
document.addEventListener("click", e => {
  const d = e.target;
  if (d.tagName !== "DIALOG" || !d.open) return;
  const r = d.getBoundingClientRect();
  if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close();
});

/** Explains why a tool (or a whole section) cannot be used on the web version. */
function lockedPopup(title) {
  const d = modal(
    el("div", { class: "modal-icon" }, icon("lock", 28)),
    el("h3", {}, L(title)),
    el("p", {}, t(LOCAL ? "missing.short" : "local.how")),
    el("div", { class: "ed-pane-actions", style: { marginTop: "16px" } },
      LOCAL ? null : el("a", { class: "btn primary", href: "https://github.com/BigBlueW/yet-another-toolbox", target: "_blank", rel: "noopener" }, icon("external"), el("span", {}, t("local.get"))),
      btn(null, t("ok"), () => d.close(), "ghost")));
  return d;
}

/** "Download it from GitHub…" with the word GitHub as the link. */
const githubLine = () => t("local.how").split("GitHub").flatMap((part, i) => i ? [el("a", { href: "https://github.com/BigBlueW/yet-another-toolbox", target: "_blank", rel: "noopener" }, "GitHub"), part] : [part]);

/** Notice for tools that need the local server or a missing program; returns null when the tool can run. */
const COMPONENT_NAME = { asr: { zh: "語音辨識", en: "Speech recognition" } };
function needsNotice(needs) {
  if (!needs || !needs.length) return null;
  if (!LOCAL) return el("div", { class: "notice locked-note" }, icon("lock", 22), el("div", {}, el("b", {}, t("local.only")), el("div", {}, ...githubLine())));
  const missing = needs.filter(n => !CAPS[n]);
  if (!missing.length) return null;
  const parts = missing.filter(n => INSTALLABLE.includes(n));
  if (parts.length) return el("div", { class: "notice" }, icon("sliders", 22), el("div", {}, el("b", {}, L({ zh: "需預先安裝：", en: "Needs to be installed first: " }) + parts.map(n => L(COMPONENT_NAME[n])).join("、")),
    el("div", {}, btn("sliders", L({ zh: "開啟設定", en: "Open settings" }), () => openSettings(), "primary small"))));
  return el("div", { class: "notice" }, icon("x", 22), el("div", {}, t("missing", { x: missing.map(n => ({ gs: "Ghostscript", ffmpeg: "ffmpeg", pdfcrypt: "MuPDF / Ghostscript" })[n] || n).join(", ") })));
}

// ---------------------------------------------------------------- zip (stored; PDFs and images are compressed already)

const CRC_TABLE = (() => {
  const tb = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; tb[n] = c >>> 0; }
  return tb;
})();
function crc32(b) { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC_TABLE[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

/** [{name, bytes}] -> zip Blob. */
function makeZip(files) {
  const enc = new TextEncoder(), parts = [], central = [];
  let off = 0;
  for (const f of files) {
    const name = enc.encode(f.name), crc = crc32(f.bytes), n = f.bytes.length;
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true);
    h.setUint32(14, crc, true); h.setUint32(18, n, true); h.setUint32(22, n, true); h.setUint16(26, name.length, true);
    parts.push(h.buffer, name, f.bytes);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true);
    c.setUint32(16, crc, true); c.setUint32(20, n, true); c.setUint32(24, n, true); c.setUint16(28, name.length, true);
    c.setUint32(42, off, true);
    central.push(c.buffer, name);
    off += 30 + name.length + n;
  }
  const size = central.reduce((s, b) => s + b.byteLength, 0);
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true);
  e.setUint32(12, size, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...central, e.buffer], { type: "application/zip" });
}

/** [{name, bytes}] -> [{name, blob}]: one file as it is, several in a zip. */
function bundle(outs, zipName, mime) {
  if (outs.length === 1) return [{ name: outs[0].name, blob: new Blob([outs[0].bytes], { type: mime }) }];
  return [{ name: zipName, blob: makeZip(outs) }];
}

// ---------------------------------------------------------------- shortcuts and sticky notes
// The shortcuts of each tool, shown on a sticky note from the keyboard button beside its title.
// "Ctrl+Shift+Z / Ctrl+Y": keys joined by +, other ways after " / "; @click, @drag, @wheel, @right, @dbl are mouse actions;
// a {zh, en} pair in place of keys is an action in words.
const SHORTCUTS = {
  pages: [
    ["Ctrl+A", { zh: "全選", en: "Select all" }], ["Shift+@click", { zh: "連續多選", en: "Select a range" }], ["Ctrl+@click", { zh: "加選", en: "Add to the selection" }],
    ["Ctrl+D", { zh: "複製", en: "Duplicate" }], ["Delete", { zh: "刪除", en: "Delete" }],
    ["R", { zh: "向左轉", en: "Rotate left" }], ["Shift+R", { zh: "向右轉", en: "Rotate right" }],
    ["Ctrl+Z", { zh: "復原", en: "Undo" }], ["Ctrl+Shift+Z / Ctrl+Y", { zh: "重做", en: "Redo" }], ["@right", { zh: "頁面選單", en: "Page menu" }]],
  split: [["Shift+@click", { zh: "連續多選", en: "Select a range" }], ["Ctrl+@click", { zh: "加選", en: "Add to the selection" }]],
  crop: [["Shift+@drag", { zh: "以中心縮放", en: "Resize from the center" }]],
  pdfedit: "draw", annotate: "draw",
  redact: [["Delete", { zh: "刪除選取的框", en: "Delete the selected box" }], ["Ctrl+Z", { zh: "復原", en: "Undo" }]],
  photosheet: [["Alt+@drag", { zh: "移動時不吸附", en: "Move without snapping" }]],
  gifvideo: [
    ["Space", { zh: "播放／暫停", en: "Play / pause" }], ["I", { zh: "設為開始", en: "Set the start" }], ["O", { zh: "設為結束", en: "Set the end" }],
    ["← →", { zh: "前後一幀", en: "One frame" }], ["Shift+← →", { zh: "前後一秒", en: "One second" }]],
  markdown: [
    ["Ctrl+B", { zh: "粗體", en: "Bold" }], ["Ctrl+I", { zh: "斜體", en: "Italic" }], ["Ctrl+D", { zh: "刪除線", en: "Strikethrough" }],
    ["Ctrl+G", { zh: "行內程式碼", en: "Inline code" }], ["Ctrl+K", { zh: "連結", en: "Link" }], ["Ctrl+Alt+1～6", { zh: "標題 1～6", en: "Heading 1–6" }],
    ["Ctrl+L", { zh: "清單", en: "List" }], ["Ctrl+O", { zh: "編號清單", en: "Numbered list" }], ["Ctrl+J", { zh: "待辦清單", en: "Checklist" }],
    ["Ctrl+;", { zh: "引用", en: "Quote" }], ["Ctrl+M", { zh: "表格", en: "Table" }],
    ["Ctrl+Z", { zh: "復原", en: "Undo" }], ["Ctrl+Y", { zh: "重做", en: "Redo" }], ["Ctrl+S", { zh: "儲存", en: "Save" }],
    ["@right", { zh: "編輯選單", en: "Edit menu" }], ["Shift+@right", { zh: "瀏覽器選單", en: "The browser's menu" }]],
  editor: [
    ["Space", { zh: "播放／暫停", en: "Play / pause" }], ["S", { zh: "在播放位置切開（有選就切選的，沒選就切全部）", en: "Split at the playhead (selected clips, or all)" }],
    ["Delete", { zh: "刪除選取的片段", en: "Delete the selected clips" }], ["N", { zh: "在播放位置新增字幕", en: "New subtitle at the playhead" }],
    ["[ / ]", { zh: "把選取片段的開頭／結尾移到播放位置", en: "Move the selected clip's start / end to the playhead" }],
    ["← →", { zh: "前後一幀", en: "One frame" }], ["Shift+← →", { zh: "前後一秒", en: "One second" }],
    ["Ctrl+Z", { zh: "復原", en: "Undo" }], ["Ctrl+Shift+Z", { zh: "重做", en: "Redo" }], ["Shift+@click", { zh: "多選", en: "Select several" }],
    ["@drag", { zh: "移動片段，會貼齊播放位置和其他片段", en: "Move a clip; snaps to the playhead and other clips" }],
    ["@drag", { zh: "拖片段兩邊：裁頭尾", en: "A clip's edge: trim" }],
    ["Ctrl+@wheel", { zh: "縮放時間軸", en: "Zoom the timeline" }], ["@wheel", { zh: "左右捲動", en: "Scroll left / right" }],
    ["Shift+@wheel", { zh: "上下捲動軌道", en: "Scroll the tracks" }], ["Alt+@wheel", { zh: "在片段上：調整長度", en: "Over a clip: change its length" }],
    ["@right", { zh: "片段選單：速度、分離音訊、複製…", en: "Clip menu: speed, detach audio, duplicate…" }],
    ["@dbl", { zh: "在字幕軌上：新增字幕", en: "On the subtitle track: new subtitle" }],
    ["@drag", { zh: "把素材從左邊拖到時間軸", en: "Media from the left onto the timeline" }],
    [{ zh: "預覽畫面", en: "Preview" }, { zh: "拖貼圖或字幕移動、右下角縮放、上方圓點旋轉貼圖（Shift 每 15°）、右上角 × 刪除；右鍵有更多選項", en: "Drag a sticker or subtitle; bottom-right corner resizes, top dot rotates a sticker (Shift: 15° steps), × deletes; right-click for more" }]],
  draw: [
    ["Ctrl+Z", { zh: "復原", en: "Undo" }], ["Ctrl+Shift+Z / Ctrl+Y", { zh: "重做", en: "Redo" }],
    ["Delete", { zh: "刪除選取的物件", en: "Delete the selected item" }], ["Enter", { zh: "編輯選取的文字", en: "Edit the selected text" }],
    ["Esc", { zh: "放下工具／取消選取", en: "Put the tool down / deselect" }],
    ["← ↑ → ↓", { zh: "移動 1 px", en: "Move 1 px" }], ["Shift+← ↑ → ↓", { zh: "移動 10 px", en: "Move 10 px" }],
    ["Shift+@drag", { zh: "畫正方形、正圓；箭頭每 45°；旋轉每 15°", en: "Squares and circles; arrows in 45° steps; rotation in 15° steps" }]],
};
const shortcutsOf = id => { const v = SHORTCUTS[id]; return typeof v === "string" ? SHORTCUTS[v] : v; };
const MOUSE = { click: { zh: "點", en: "Click" }, drag: { zh: "拖", en: "Drag" }, wheel: { zh: "滾輪", en: "Wheel" }, right: { zh: "右鍵", en: "Right-click" }, dbl: { zh: "雙擊", en: "Double-click" } };
/** A small mouse with the button in use filled: rays for a click, arrows for a drag or the wheel. */
function mouseIcon(kind) {
  // drawn on a 28 x 28 grid: the mouse in the middle, room around it for rays and arrows
  const body = '<rect x="8" y="5" width="12" height="19" rx="6"/><path d="M14 5v7M8 12h12"/>';
  const left = '<path class="fill" d="M13.4 5.7v5.7H8.7V11a4.7 4.7 0 0 1 4.7-5.3z"/>', right = '<path class="fill" d="M14.6 5.7v5.7h4.7V11a4.7 4.7 0 0 0-4.7-5.3z"/>';
  const raysL = '<path d="M6 5 3.8 2.8M5 8.3H2M8.6 3 8 .6"/>', raysR = '<path d="M22 5l2.2-2.2M23 8.3h3M19.4 3l.6-2.4"/>';
  const extra = {
    click: left + raysL,
    dbl: left + raysL + '<path d="M5.4 11.6 2.8 12.6"/>',
    right: right + raysR,
    drag: left + '<path d="M5.5 17H1.5M3.2 15.2 1.5 17l1.7 1.8M22.5 17h4M24.8 15.2l1.7 1.8-1.7 1.8"/>',
    wheel: '<rect class="fill" x="12.8" y="6.8" width="2.4" height="4" rx="1.2"/><path d="M14 .6v2.6M12.4 1.9 14 .4l1.6 1.5M14 25v2.6M12.4 26.1l1.6 1.5 1.6-1.5"/>',
  }[kind];
  const s = el("span", { class: "kmouse", title: L(MOUSE[kind]) });
  s.innerHTML = `<svg viewBox="0 0 28 28" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}${extra}</svg>`;
  s.setAttribute("aria-label", L(MOUSE[kind]));
  return s;
}
const ARROWS = { "←": "M19 12H5M11 6l-6 6 6 6", "→": "M5 12h14M13 6l6 6-6 6", "↑": "M12 19V5M6 11l6-6 6 6", "↓": "M12 5v14M6 13l6 6 6-6" };
/** One keycap; arrow keys are drawn, the font's arrows are too thin. */
function keycap(t) {
  if (!ARROWS[t]) return el("kbd", {}, t);
  const k = el("kbd", { class: "karrow", "aria-label": t });
  k.innerHTML = `<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="${ARROWS[t]}"/></svg>`;
  return k;
}

/** Keys like "Ctrl+Shift+Z / Ctrl+Y" drawn as keycaps. */
function keyCombo(k) {
  if (typeof k === "object") return el("span", { class: "kcombo" }, el("span", { class: "kact" }, L(k)));
  const out = el("span", { class: "kcombo" });
  k.split(" / ").forEach((alt, i) => {
    if (i) out.append(el("span", { class: "kor" }, "/"));
    alt.split("+").forEach((t, j) => {
      if (j) out.append(el("span", { class: "kplus" }, "+"));
      if (t[0] === "@") out.append(mouseIcon(t.slice(1)));
      else t.split(" ").forEach(x => out.append(keycap(x)));
    });
  });
  return out;
}

let NOTE = null;
/** Sticks a note on `anchor` (it comes in from in front of the screen); clicking it, the anchor again or Esc tears it off. */
function stickNote(anchor, content) {
  const again = NOTE && NOTE.anchor === anchor;
  tearNote();
  if (again) return;
  const note = el("div", { class: "sticky", role: "note", onclick: e => { e.stopPropagation(); tearNote(); } }, content);
  note.style.setProperty("--tilt", (Math.random() * 5 - 2.5).toFixed(1) + "deg");
  document.body.append(note);
  const r = anchor.getBoundingClientRect(), w = note.offsetWidth, h = note.offsetHeight;
  // the note's top-left corner lands on the anchor, moved in so it stays on the screen
  const x = Math.max(10, Math.min(r.left + r.width / 2 - 28, innerWidth - w - 10)), y = Math.max(10, Math.min(r.top + r.height / 2 - 20, innerHeight - h - 10));
  const dx = x - r.left, dy = y - r.top;
  const follow = () => {   // stays on the anchor while the page scrolls
    if (!NOTE || NOTE.el !== note) return;
    const q = anchor.getBoundingClientRect();
    if (!anchor.isConnected || (!q.width && !q.height)) return tearNote();   // gone, or its page was hidden
    note.style.left = q.left + dx + "px"; note.style.top = q.top + dy + "px";
    NOTE.raf = requestAnimationFrame(follow);
  };
  NOTE = { el: note, anchor };
  follow();
}
function tearNote() {
  if (!NOTE) return;
  const n = NOTE.el; cancelAnimationFrame(NOTE.raf); NOTE = null;
  n.classList.add("torn");
  setTimeout(() => n.remove(), 700);
}
window.addEventListener("keydown", e => { if (e.key === "Escape" && NOTE) tearNote(); });

/** The keyboard button that sticks a tool's shortcuts on the page (not shown on touch screens). */
function keysButton(rows) {
  const b = el("button", { class: "keysbtn nodrag", type: "button", title: L({ zh: "快捷鍵", en: "Shortcuts" }), "aria-label": L({ zh: "快捷鍵", en: "Shortcuts" }),
    onclick: e => { e.stopPropagation(); stickNote(b, el("div", { class: "note-keys" },
      el("div", { class: "note-title" }, icon("keyboard", 16), L({ zh: "快捷鍵", en: "Shortcuts" })),
      ...rows.map(([k, d]) => el("div", { class: "krow" }, keyCombo(k), el("span", { class: "kdesc" }, L(d)))))); } }, icon("keyboard", 19));
  return b;
}
