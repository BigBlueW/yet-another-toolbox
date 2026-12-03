// Shared helpers: talking to the local server, files, downloads, the generic tool page, a tiny zip writer.

const $ = (sel, root) => (root || document).querySelector(sel);
const el = (tag, attrs, ...kids) => {
  const e = document.createElement(tag);
  for (const k in attrs || {}) {
    const v = attrs[k];
    if (v == null || v === false) continue;
    if (k === "class") e.className = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (k === "html") e.innerHTML = v;
    else e.setAttribute(k, v === true ? "" : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(c));
  return e;
};

function toast(msg, ms) {
  const b = $("#toast");
  b.textContent = msg;
  b.classList.add("show");
  clearTimeout(b._t);
  b._t = setTimeout(() => b.classList.remove("show"), ms || 2200);
}

function fmtSize(n) {
  if (n < 1024) return n + " B";
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + " KB";
  if (n < 1024 ** 3) return (n / 1024 / 1024).toFixed(1) + " MB";
  return (n / 1024 ** 3).toFixed(2) + " GB";
}

/** Seconds -> "m:ss.d" or "h:mm:ss.d". */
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

/** "75", "1:15", "0:01:15.5", "1:15,5" -> seconds (NaN if not a time). */
function parseTime(str) {
  str = String(str).trim().replace(",", ".");
  if (!/^[\d:.]+$/.test(str)) return NaN;
  return str.split(":").reduce((acc, p) => acc * 60 + parseFloat(p || 0), 0);
}

/**
 * Page ranges like "1-3, 5, 8-" (1-based, n pages) -> list of groups of 0-based indices.
 * Throws on pages outside 1..n.
 */
function parseRanges(str, n) {
  const groups = [];
  for (let part of String(str).split(/[,，;]/)) {
    part = part.trim();
    if (!part) continue;
    const m = part.match(/^(\d*)\s*[-~–]\s*(\d*)$/);
    let a, b;
    if (m) { a = m[1] ? +m[1] : 1; b = m[2] ? +m[2] : n; }
    else if (/^\d+$/.test(part)) a = b = +part;
    else throw new Error((LANG === "zh" ? "看不懂的頁碼：" : "Cannot read page range: ") + part);
    if (a < 1 || b > n || a > b) throw new Error((LANG === "zh" ? "頁碼超出範圍（共 " + n + " 頁）：" : "Out of range (" + n + " pages): ") + part);
    const g = [];
    for (let i = a; i <= b; i++) g.push(i - 1);
    groups.push(g);
  }
  return groups;
}

/** Which pages (0-based) a page selector picks: all | odd | even | a range string. */
function pickPages(which, custom, n) {
  if (which === "odd") return [...Array(n).keys()].filter(i => i % 2 === 0);
  if (which === "even") return [...Array(n).keys()].filter(i => i % 2 === 1);
  if (which === "custom") return parseRanges(custom, n).flat();
  return [...Array(n).keys()];
}

function baseName(name) { return name.replace(/\.[^.]+$/, ""); }

// ---------------------------------------------------------------- server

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
  /** Sends a File to the local server; onProgress(0..1). Returns {id, name, size}. */
  upload(file, onProgress) {
    return new Promise((resolve, reject) => {
      const x = new XMLHttpRequest();
      x.open("POST", "/api/upload");
      x.setRequestHeader("X-Token", YATB_TOKEN);
      x.setRequestHeader("X-Filename", encodeURIComponent(file.name));
      x.upload.onprogress = e => onProgress && e.lengthComputable && onProgress(e.loaded / e.total);
      x.onload = () => {
        try {
          const j = JSON.parse(x.responseText);
          j.error ? reject(new Error(j.error)) : resolve(j);
        } catch (e) { reject(new Error(x.statusText || "upload failed")); }
      };
      x.onerror = () => reject(new Error("upload failed"));
      x.send(file);
    });
  },
  /** Starts a server job and waits for it; onProgress(0..1). Returns the outputs [{id, name, size}]. */
  async job(tool, inputs, options, onProgress) {
    const { job } = await API.post("/api/job", { tool, inputs, options });
    for (;;) {
      await new Promise(r => setTimeout(r, 350));
      const s = await API.get("/api/job/" + job);
      onProgress && onProgress(s.progress);
      if (s.state === "done") return s.outputs;
      if (s.state === "error") throw new Error(s.error);
    }
  },
};

let CAPS = { gs: true, ffmpeg: true, qpdf: false, magick: false };

/** Uploads files (if not uploaded yet) and runs a server tool. ctx.progress(p, label). */
async function serverTool(tool, files, opts, ctx) {
  const ids = [];
  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    if (!f._srv) f._srv = await API.upload(f, p => ctx.progress((i + p) / files.length, t("uploading")));
    ids.push(f._srv.id);
  }
  ctx.progress(0, t("running"));
  return API.job(tool, ids, opts, p => ctx.progress(p, t("running")));
}

// ---------------------------------------------------------------- downloads

function saveBlob(blob, name) {
  const a = el("a", { href: URL.createObjectURL(blob), download: name });
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 10000);
}

function pickFiles(accept, multiple) {
  return new Promise(resolve => {
    const inp = el("input", { type: "file", accept, multiple });
    inp.onchange = () => resolve([...inp.files]);
    inp.click();
  });
}

// ---------------------------------------------------------------- zip (stored, no compression)

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** files: [{name, bytes: Uint8Array}] -> Blob (a zip; PDFs and images are compressed already). */
function makeZip(files) {
  const enc = new TextEncoder(), parts = [], central = [];
  let off = 0;
  for (const f of files) {
    const name = enc.encode(f.name), crc = crc32(f.bytes), n = f.bytes.length;
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); // UTF-8 names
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

/** Several outputs [{name, bytes}] -> one result: the file itself, or a zip if there are many. */
function bundle(outs, zipName, mime) {
  if (outs.length === 1) return [{ name: outs[0].name, blob: new Blob([outs[0].bytes], { type: mime }) }];
  return [{ name: zipName, blob: makeZip(outs) }];
}

// ---------------------------------------------------------------- generic tool page

/**
 * Renders one tool: a drop zone, the file list, the options, a run button and the results.
 * tool: {id, title, desc, accept, multiple, ordered, needs, options: [...], run(files, opts, ctx)}
 * run returns [{name, blob}] (made in the browser) or [{id, name, size}] (made by the server).
 */
function renderTool(tool, body) {
  body.innerHTML = "";
  if (tool.custom) return tool.custom(body);
  const state = tool._state || (tool._state = { files: [], opts: {} });
  for (const o of tool.options || []) if (!(o.key in state.opts)) state.opts[o.key] = o.def;

  body.append(el("h2", {}, L(tool.title)), el("p", { class: "desc" }, L(tool.desc)));
  const missing = (tool.needs || []).filter(n => !CAPS[n]);
  if (missing.length) body.append(el("p", { class: "error" }, t("nothing.server", { x: missing.map(n => ({ gs: "Ghostscript", ffmpeg: "ffmpeg" })[n] || n).join(", ") })));

  const list = el("ul", { class: "filelist" });
  const addFiles = fs => {
    fs = fs.filter(f => accepts(tool.accept, f));
    if (!tool.multiple) state.files = fs.slice(0, 1);
    else state.files.push(...fs);
    drawList();
  };
  const drop = dropZone(tool.accept, tool.multiple, addFiles);
  const drawList = () => {
    list.innerHTML = "";
    state.files.forEach((f, i) => {
      list.append(el("li", {},
        el("span", { class: "name", title: f.name }, (tool.ordered ? (i + 1) + ". " : "") + f.name),
        el("span", { class: "size" }, fmtSize(f.size)),
        tool.ordered && el("button", { class: "small ghost", disabled: i === 0, onclick: () => { [state.files[i - 1], state.files[i]] = [state.files[i], state.files[i - 1]]; drawList(); } }, "↑"),
        tool.ordered && el("button", { class: "small ghost", disabled: i === state.files.length - 1, onclick: () => { [state.files[i + 1], state.files[i]] = [state.files[i], state.files[i + 1]]; drawList(); } }, "↓"),
        el("button", { class: "small ghost", title: t("remove"), onclick: () => { state.files.splice(i, 1); drawList(); } }, "✕")));
    });
    drop.querySelector("span").textContent = state.files.length && tool.multiple ? t("drop.more") : t("drop");
  };
  body.append(drop, list);

  if ((tool.options || []).length) {
    const grid = el("div", { class: "opts" });
    for (const o of tool.options) {
      if (o.show && !o.show(state.opts)) continue;
      grid.append(el("label", {}, L(o.label)), optionInput(o, state.opts, () => renderTool(tool, body)));
      if (o.hint) grid.append(el("div", { class: "hint" }, L(o.hint)));
    }
    body.append(grid);
  }

  const bar = el("div", { class: "progress" }, el("div"));
  const status = el("span", { class: "note" });
  const results = el("div", { class: "results" });
  const btn = el("button", {
    onclick: async () => {
      if (!state.files.length) return toast(t("need.files"));
      btn.disabled = true;
      results.innerHTML = "";
      bar.style.display = "block";
      const ctx = { progress: (p, label) => { bar.firstChild.style.width = (100 * p) + "%"; if (label) status.textContent = label; } };
      ctx.progress(0, t("running"));
      try {
        const outs = await tool.run(state.files, state.opts, ctx);
        showResults(results, outs, state.files);
        status.textContent = t("done");
      } catch (e) {
        console.error(e);
        results.append(el("p", { class: "error" }, String(e.message || e)));
        status.textContent = "";
      }
      bar.style.display = "none";
      btn.disabled = false;
    },
  }, t("run"));
  body.append(el("div", { class: "actions" }, btn,
    el("button", { class: "ghost", onclick: () => { state.files = []; drawList(); results.innerHTML = ""; } }, t("clear")), bar, status),
    results, el("p", { class: "note" }, t("local.note")));
  drawList();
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

function dropZone(accept, multiple, onFiles) {
  const d = el("div", { class: "drop" }, el("span", {}, t("drop")));
  d.onclick = async () => onFiles(await pickFiles(accept, multiple));
  d.ondragover = e => { e.preventDefault(); d.classList.add("over"); };
  d.ondragleave = () => d.classList.remove("over");
  d.ondrop = e => { e.preventDefault(); d.classList.remove("over"); onFiles([...e.dataTransfer.files]); };
  return d;
}

function optionInput(o, opts, rerender) {
  const set = v => { opts[o.key] = v; if (o.rerender) rerender(); };
  if (o.type === "select") {
    const s = el("select", { onchange: () => set(s.value) },
      o.choices.map(([v, lab]) => el("option", { value: v, selected: String(opts[o.key]) === String(v) }, L(lab))));
    return s;
  }
  if (o.type === "check") {
    const c = el("input", { type: "checkbox", checked: !!opts[o.key], onchange: () => set(c.checked) });
    return el("div", {}, c);
  }
  const i = el("input", {
    type: o.type === "number" ? "number" : o.type === "password" ? "password" : o.type === "color" ? "color" : "text",
    value: opts[o.key] ?? "", min: o.min, max: o.max, step: o.step, placeholder: L(o.placeholder),
    oninput: () => set(o.type === "number" ? parseFloat(i.value) : i.value),
  });
  return el("div", {}, i, o.unit ? " " + L(o.unit) : "");
}

function showResults(box, outs, inputs) {
  const inSize = inputs.reduce((s, f) => s + f.size, 0);
  for (const o of outs) {
    const size = o.blob ? o.blob.size : o.size;
    const href = o.blob ? URL.createObjectURL(o.blob) : API.fileUrl(o.id, false);
    const dl = o.blob ? href : API.fileUrl(o.id, true);
    const viewable = /\.(pdf|png|jpe?g|gif|webp|mp4|mp3|wav|m4a)$/i.test(o.name);
    box.append(el("div", { class: "item" },
      el("span", { class: "name" }, o.name),
      el("span", { class: "note" }, outs.length === 1 && inputs.length === 1 ? t("result.size", { a: fmtSize(inSize), b: fmtSize(size) }) : fmtSize(size)),
      viewable && el("a", { href, target: "_blank" }, t("open")),
      el("a", { href: dl, download: o.name }, el("button", {}, t("download")))));
  }
}

async function readBytes(file) { return new Uint8Array(await file.arrayBuffer()); }
