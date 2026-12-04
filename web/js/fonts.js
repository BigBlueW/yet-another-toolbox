// The font pair used for all text the toolbox draws (video subtitles, watermarks, page numbers):
// one Latin font and one Chinese font. Each is a name (typed, or picked from the fonts on this device)
// or an uploaded font file (kept in this browser, so it also works on the web version).

const FONT_DEFAULT_STACK = '"Noto Sans TC", "Noto Sans CJK TC", "Microsoft JhengHei", "PingFang TC", system-ui, sans-serif';
const FONT_DEFAULT_ASS = "Noto Sans CJK TC";
const FONT_SLOTS = ["latin", "cjk"];
const FONT_EXT = /\.(ttf|otf|ttc|woff2?)$/i;

const FontPair = {
  // per slot: {name: "" (= default), file: true when the font file was uploaded}
  state: { latin: { name: "", file: false }, cjk: { name: "", file: false } },
  faces: {},      // slot -> FontFace
  ready: null,

  load() {
    try {
      const s = JSON.parse(localStorage.getItem("yatb.fonts") || "{}");
      for (const k of FONT_SLOTS) if (s[k] && typeof s[k].name === "string") this.state[k] = { name: s[k].name, file: !!s[k].file };
    } catch (e) { /* keep the defaults */ }
  },
  save() {
    localStorage.setItem("yatb.fonts", JSON.stringify(this.state));
    document.dispatchEvent(new Event("yatb-fonts"));
  },

  // ---- the uploaded files, in IndexedDB (database of its own)
  db() {
    if (!this._db) this._db = new Promise((res, rej) => {
      const r = indexedDB.open("yatb-fonts", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("fonts", { keyPath: "slot" });
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    return this._db;
  },
  async tx(mode, fn) {
    const db = await this.db();
    return new Promise((res, rej) => {
      const t = db.transaction("fonts", mode), q = fn(t.objectStore("fonts"));
      t.oncomplete = () => res(q && q.result);
      t.onerror = t.onabort = () => rej(t.error);
    });
  },
  getFile(slot) { return this.tx("readonly", s => s.get(slot)).catch(() => null); },

  async register(slot, rec) {
    if (this.faces[slot]) { document.fonts.delete(this.faces[slot]); delete this.faces[slot]; }
    if (!rec) return;
    const face = new FontFace(rec.name, await rec.blob.arrayBuffer());
    await face.load();
    document.fonts.add(face);
    this.faces[slot] = face;
  },

  /** Registers the uploaded fonts (once, at page load). */
  init() {
    this.load();
    this.ready = Promise.all(FONT_SLOTS.map(async k => {
      if (!this.state[k].file) return;
      const rec = await this.getFile(k);
      if (!rec) { this.state[k].file = false; return; }
      try { await this.register(k, rec); } catch (e) { /* a damaged file: the name is still tried as an installed font */ }
    })).then(() => {});
  },

  async setName(slot, name) {
    this.state[slot] = { name: String(name).trim(), file: false };
    await this.tx("readwrite", s => s.delete(slot)).catch(() => {});
    await this.register(slot, null);
    this.save();
  },
  /** Stores an uploaded font file for a slot; returns its family name. */
  async setFile(slot, file) {
    const buf = await file.arrayBuffer();
    const name = (await fontFamilyOf(buf)) || file.name.replace(/\.[^.]+$/, "");
    const rec = { slot, name, blob: new Blob([buf], { type: file.type || "font/ttf" }), fileName: file.name };
    await this.register(slot, rec);   // throws when the browser cannot read it
    await this.tx("readwrite", s => s.put(rec));
    this.state[slot] = { name, file: true };
    this.save();
    return name;
  },
};

/** CSS font-family for everything the toolbox draws: Latin font, Chinese font, then the usual fallbacks. */
function fontStack() {
  const q = n => '"' + n.replace(/["\\]/g, "") + '"';
  const names = FONT_SLOTS.map(k => FontPair.state[k].name).filter(Boolean).map(q);
  return [...names, FONT_DEFAULT_STACK].join(", ");
}

/** Resolves when the uploaded fonts are registered and can be drawn. */
function fontsReady() { return FontPair.ready || Promise.resolve(); }

/** The uploaded font files in use: [{slot: "latin" | "cjk", name, blob}] (for sending along with a server job). */
async function userFontFiles() {
  const out = [];
  for (const k of FONT_SLOTS) {
    if (!FontPair.state[k].file) continue;
    const rec = await FontPair.getFile(k);
    if (rec) out.push({ slot: k, name: rec.name, blob: rec.blob, fileName: rec.fileName });
  }
  return out;
}

/** Font names for the ASS subtitles of a server export: {latin, cjk} (the default one when nothing is chosen). */
function fontNamesForExport() {
  const l = FontPair.state.latin.name, c = FontPair.state.cjk.name;
  return { latin: l || c || FONT_DEFAULT_ASS, cjk: c || FONT_DEFAULT_ASS };
}

// ---------------------------------------------------------------- is a font on this device?

let _fcanvas = null;
/** True when a font with this name can be drawn here (an installed font or an uploaded one). */
function fontAvailable(name, slot) {
  name = String(name || "").trim();
  if (!name) return true;
  if (FontPair.faces[slot] && FontPair.faces[slot].family === name) return true;
  const g = (_fcanvas = _fcanvas || document.createElement("canvas")).getContext("2d");
  const text = slot === "cjk" ? "中文字體測試永國愛mmmlli" : "mmmmmmmmmmlliWWW0123";
  const width = (f) => { g.font = "64px " + f; return g.measureText(text).width; };
  const q = '"' + name.replace(/["\\]/g, "") + '"';
  return ["monospace", "serif", "sans-serif"].some(b => width(q + ", " + b) !== width(b));
}

/** Family names of the fonts installed on this device (asks permission); null where the browser cannot list them. */
async function localFontFamilies() {
  if (!window.queryLocalFonts) return null;
  const list = await window.queryLocalFonts();
  return [...new Set(list.map(f => f.family))].sort((a, b) => a.localeCompare(b));
}

// ---------------------------------------------------------------- reading a font's family name

/** The family name (name id 1) inside a TTF / OTF / TTC / WOFF file; "" when it cannot be read (e.g. WOFF2). */
async function fontFamilyOf(buf) {
  try {
    const v = new DataView(buf);
    const tag = o => String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3));
    let base = 0, kind = tag(0);
    if (kind === "ttcf") { base = v.getUint32(12); kind = tag(base); }
    let table = null;
    if (kind === "wOFF") {
      const n = v.getUint16(12);
      for (let i = 0; i < n; i++) {
        const e = 44 + i * 20;
        if (tag(e) !== "name") continue;
        const off = v.getUint32(e + 4), comp = v.getUint32(e + 8), orig = v.getUint32(e + 12);
        const raw = buf.slice(off, off + comp);
        if (comp === orig) table = raw;
        else {
          const ds = new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate"));
          table = await new Response(ds).arrayBuffer();
        }
      }
    } else if (kind === "wOF2") {
      return "";
    } else {
      const n = v.getUint16(base + 4);
      for (let i = 0; i < n; i++) {
        const e = base + 12 + i * 16;
        if (tag(e) === "name") { const off = v.getUint32(e + 8); table = buf.slice(off, off + v.getUint32(e + 12)); }
      }
    }
    if (!table) return "";
    const t = new DataView(table), count = t.getUint16(2), strings = t.getUint16(4);
    let best = "", bestScore = -1;
    for (let i = 0; i < count; i++) {
      const r = 6 + i * 12, plat = t.getUint16(r), lang = t.getUint16(r + 4), id = t.getUint16(r + 6), len = t.getUint16(r + 8), off = t.getUint16(r + 10);
      if (id !== 1) continue;
      let s = "";
      if (plat === 3 || plat === 0) for (let j = 0; j + 1 < len; j += 2) s += String.fromCharCode(t.getUint16(strings + off + j));
      else if (plat === 1) for (let j = 0; j < len; j++) s += String.fromCharCode(t.getUint8(strings + off + j));
      else continue;
      const score = (plat === 3 && lang === 0x409 ? 3 : plat === 1 ? 2 : 1);   // prefer the English name
      if (s && score > bestScore) { best = s; bestScore = score; }
    }
    return best;
  } catch (e) { return ""; }
}

FontPair.init();
