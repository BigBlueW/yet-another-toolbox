// Stickers: preset marks, stamps, speech bubbles and emoji drawn as small SVGs, plus the user's own pictures
// (kept in IndexedDB). Used by the PDF editor, the image annotator and the video editor.
// A picked sticker is a "spec": {svg, color, w, h} (colour can be changed), {emoji}, or {blob, name}.

const STK_FONT = () => (typeof fontStack === "function" ? fontStack() : EDIT_FONT).replace(/"/g, "'");

// ---------------------------------------------------------------- the user's own stickers (IndexedDB)

const Stickers = (() => {
  const mem = []; // used when IndexedDB is not available (private windows)
  let dbp = null, memId = 1;
  const open = () => dbp || (dbp = new Promise((resolve, reject) => {
    try {
      const r = indexedDB.open("yatb-stickers", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("stickers", { keyPath: "id", autoIncrement: true });
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    } catch (e) { reject(e); }
  }).catch(() => null));
  const run = async (mode, fn) => {
    const db = await open();
    if (!db) return null;
    return new Promise((resolve, reject) => {
      const tx = db.transaction("stickers", mode), store = tx.objectStore("stickers"), req = fn(store);
      tx.oncomplete = () => resolve(req ? req.result : null);
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  };
  const changed = () => window.dispatchEvent(new Event("yatb-stickers"));
  return {
    ACCEPT: "image/png,image/svg+xml,image/webp,image/jpeg,image/gif,.svg",
    /** [{id, name, blob}] in the order they were added. */
    async list() {
      let l = null;
      try { l = await run("readonly", s => s.getAll()); } catch (e) { /* use memory */ }
      return (l || mem).slice().sort((a, b) => a.id - b.id);
    },
    async add(file) {
      const rec = { name: file.name.replace(/\.[^.]+$/, ""), type: file.type || (/\.svg$/i.test(file.name) ? "image/svg+xml" : ""), blob: file.slice(0, file.size, file.type || "image/svg+xml") };
      try { if (!(await open())) throw 0; rec.id = await run("readwrite", s => s.add(rec)); }
      catch (e) { rec.id = 1e9 + memId++; mem.push(rec); }
      changed();
      return rec;
    },
    async remove(id) {
      try { await run("readwrite", s => s.delete(id)); } catch (e) { /* memory only */ }
      const i = mem.findIndex(r => r.id === id);
      if (i >= 0) mem.splice(i, 1);
      changed();
    },
    /** A PNG File of a spec (for the video editor, which wants files). */
    async toFile(spec, size) {
      const d = await specDrawable(spec), s = size || 768, ar = d.width / d.height || 1;
      const c = el("canvas");
      c.width = ar >= 1 ? s : Math.round(s * ar); c.height = ar >= 1 ? Math.round(s / ar) : s;
      c.getContext("2d").drawImage(d, 0, 0, c.width, c.height);
      return new File([await toBlob(c, "image/png")], (spec.name || (spec.emoji ? "emoji" : "sticker")) + ".png", { type: "image/png" });
    },
  };
})();

// ---------------------------------------------------------------- turning specs into pictures

/** An SVG text as a picture the canvas can draw (stays sharp at any size). */
function svgImage(text) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(L({ zh: "打不開這張圖片", en: "Cannot open this image" })));
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(text);
  });
}
const stickerSvg = (template, color) => template.split("{C}").join(color);

/** An emoji drawn with the system emoji font, on a square canvas. */
function emojiCanvas(text, size) {
  const s = size || 256, c = el("canvas");
  c.width = c.height = s;
  const g = c.getContext("2d");
  g.font = `${Math.round(s * 0.78)}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", "Twemoji Mozilla", sans-serif`;
  g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText(text, s / 2, s / 2 + s * 0.04);
  return c;
}

/** A picture from a file: raster files as bitmaps, SVG (which some browsers cannot make a bitmap of) as an image. */
async function blobDrawable(blob) {
  if (!/svg/i.test(blob.type)) {
    try { return await createImageBitmap(blob, { imageOrientation: "from-image" }); } catch (e) { /* try as an image */ }
  }
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error(L({ zh: "打不開這張圖片", en: "Cannot open this image" }))); i.src = url; });
    if (!img.naturalWidth) { img.width = 256; img.height = 256; } // an SVG without a size
    return img;
  } finally { setTimeout(() => URL.revokeObjectURL(url), 5000); }
}

async function specDrawable(spec) {
  if (spec.svg) return svgImage(stickerSvg(spec.svg, spec.color));
  if (spec.emoji) return emojiCanvas(spec.emoji);
  return blobDrawable(spec.blob);
}

// ---------------------------------------------------------------- the preset drawings (hand-drawn look)

const stkSvg = (w, h, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`;
const stk = (w, h, body) => ({ w, h, svg: stkSvg(w, h, body) });
const LINE = 'fill="none" stroke="{C}" stroke-linecap="round" stroke-linejoin="round"';

/** A star or burst outline with a slightly uneven hand (fixed wobble, so it looks the same every time). */
function stkPoints(cx, cy, n, r1, r2, wob) {
  const pts = [];
  for (let i = 0; i < n * 2; i++) {
    const a = -Math.PI / 2 + i * Math.PI / n, r = (i % 2 ? r2 : r1) * (1 + wob * Math.sin(i * 2.7 + 1));
    pts.push((cx + r * Math.cos(a)).toFixed(1) + "," + (cy + r * Math.sin(a)).toFixed(1));
  }
  return pts.join(" ");
}

const stkMarks = () => [
  { id: "check", color: "#2f7d4f", ...stk(100, 100, `<path d="M17 54C27 61 36 72 42 83C54 55 72 32 89 19" ${LINE} stroke-width="12"/>`) },
  { id: "cross", color: "#c0392b", ...stk(100, 100, `<path d="M21 23C40 40 60 62 80 81M80 21C62 40 40 62 21 80" ${LINE} stroke-width="12"/>`) },
  { id: "exclaim", color: "#c0392b", ...stk(100, 100, `<path d="M50 13C47 38 51 54 50 65" ${LINE} stroke-width="13"/><circle cx="50" cy="85" r="7.5" fill="{C}"/>`) },
  { id: "question", color: "#1f4fb5", ...stk(100, 100, `<path d="M29 33C29 8 72 8 70 33C69 51 50 52 50 67" ${LINE} stroke-width="12"/><circle cx="50" cy="86" r="7.5" fill="{C}"/>`) },
  { id: "star", color: "#e8b93a", ...stk(100, 100, `<polygon points="${stkPoints(50, 54, 5, 42, 18, 0.03)}" fill="{C}" stroke="{C}" stroke-width="6" stroke-linejoin="round"/>`) },
  { id: "heart", color: "#d6455d", ...stk(100, 100, `<path d="M50 86C14 61 7 37 23 24C36 14 48 24 50 35C52 24 65 14 77 24C93 37 86 61 50 86Z" fill="{C}" stroke="{C}" stroke-width="5" stroke-linejoin="round"/>`) },
  { id: "warn", color: "#e8a13a", ...stk(100, 100, `<path d="M50 12C54 22 90 80 92 84C80 86 22 86 8 85C12 78 46 20 50 12Z" ${LINE} stroke-width="7"/><path d="M50 36C49 50 51 58 50 62" ${LINE} stroke-width="7"/><circle cx="50" cy="74" r="4.2" fill="{C}"/>`) },
  { id: "ring", color: "#c0392b", ...stk(100, 100, `<path d="M52 10C80 9 92 30 91 52C90 76 70 91 48 90C25 89 9 72 10 50C11 28 30 11 56 12" ${LINE} stroke-width="7"/>`) },
  ...Array.from({ length: 10 }, (_, i) => ({
    id: "n" + (i + 1), color: "#c0392b",
    ...stk(100, 100, `<path d="M52 8C78 8 93 28 92 51C91 76 72 92 48 91C24 90 8 72 9 49C10 26 28 8 52 9" ${LINE} stroke-width="6"/><text x="50" y="52" dy=".35em" text-anchor="middle" font-family="${STK_FONT()}" font-weight="bold" font-size="${i === 9 ? 42 : 52}" fill="{C}">${i + 1}</text>`),
  })),
];

const STK_STAMPS_DEF = [
  { id: "approved", color: "#2f7d4f", text: { zh: "已核准", en: "APPROVED" } },
  { id: "rejected", color: "#c0392b", text: { zh: "已退回", en: "REJECTED" } },
  { id: "draft", color: "#1f4fb5", text: { zh: "草稿", en: "DRAFT" } },
  { id: "confidential", color: "#c0392b", text: { zh: "機密", en: "CONFIDENTIAL" } },
  { id: "sample", color: "#7a3e9d", text: { zh: "範例", en: "SAMPLE" } },
  { id: "done", color: "#2f7d4f", text: { zh: "已完成", en: "DONE" } },
];
const stkStamps = () => STK_STAMPS_DEF.map(s => {
  const txt = L(s.text), cjk = /[　-鿿]/.test(txt), n = [...txt].length;
  const size = Math.min(46, cjk ? 190 / n : 196 / (n * 0.68));
  return {
    id: s.id, color: s.color, ...stk(240, 120,
      `<g transform="rotate(-6 120 60)" opacity=".93"><path d="M14 24C80 21 160 25 227 23C230 40 229 76 227 96C160 98 80 94 13 97C10 76 11 40 14 24Z" ${LINE} stroke-width="5.5"/>` +
      `<path d="M22 31C84 29 156 32 219 30C221 44 220 74 219 89C156 91 84 88 21 90C19 74 20 44 22 31Z" ${LINE} stroke-width="1.8"/>` +
      `<text x="120" y="61" dy=".35em" text-anchor="middle" font-family="${STK_FONT()}" font-weight="bold" font-size="${size.toFixed(1)}" fill="{C}"${cjk ? ' letter-spacing="6"' : ""}>${txt.replace(/&/g, "&amp;")}</text></g>`),
  };
});

const BUBBLE_FILL = "#fffdf5";
const STK_BUBBLES = [
  { id: "talk", color: "#24508c", ...stk(120, 100, `<path d="M60 7C99 6 115 26 114 43C113 63 94 77 66 78C61 78 57 78 52 77L27 94L36 72C15 66 6 56 6 43C6 25 24 8 60 7Z" fill="${BUBBLE_FILL}" stroke="{C}" stroke-width="4.5" stroke-linejoin="round"/>`) },
  { id: "talk2", color: "#24508c", ...stk(120, 100, `<g transform="translate(120 0) scale(-1 1)"><path d="M60 7C99 6 115 26 114 43C113 63 94 77 66 78C61 78 57 78 52 77L27 94L36 72C15 66 6 56 6 43C6 25 24 8 60 7Z" fill="${BUBBLE_FILL}" stroke="{C}" stroke-width="4.5" stroke-linejoin="round"/></g>`) },
  { id: "box", color: "#24508c", ...stk(120, 100, `<path d="M20 9C50 7 80 9 100 9Q112 10 112 22C113 36 112 48 112 58Q112 70 100 70L50 70L27 92L31 70L20 70Q8 70 8 58C7 46 8 34 8 22Q8 10 20 9Z" fill="${BUBBLE_FILL}" stroke="{C}" stroke-width="4.5" stroke-linejoin="round"/>`) },
  { id: "thought", color: "#24508c", ...stk(120, 100, `<path d="M32 66C14 66 8 44 24 38C20 20 44 12 58 22C70 8 98 14 98 32C116 34 116 62 96 64C92 76 70 78 62 68C54 76 38 76 32 66Z" fill="${BUBBLE_FILL}" stroke="{C}" stroke-width="4.5" stroke-linejoin="round"/><circle cx="26" cy="82" r="6" fill="${BUBBLE_FILL}" stroke="{C}" stroke-width="4"/><circle cx="12" cy="93" r="3.5" fill="${BUBBLE_FILL}" stroke="{C}" stroke-width="3.5"/>`) },
  { id: "shout", color: "#c0392b", ...stk(120, 100, `<polygon points="${stkPoints(60, 50, 11, 54, 33, 0.05)}" fill="${BUBBLE_FILL}" stroke="{C}" stroke-width="4.5" stroke-linejoin="round" transform="scale(1 .92) translate(0 4)"/>`) },
  { id: "dots", color: "#24508c", ...stk(120, 100, `<path d="M60 7C99 6 115 26 114 43C113 63 94 77 66 78C61 78 57 78 52 77L27 94L36 72C15 66 6 56 6 43C6 25 24 8 60 7Z" fill="${BUBBLE_FILL}" stroke="{C}" stroke-width="4.5" stroke-linejoin="round"/><circle cx="36" cy="42" r="5.5" fill="{C}"/><circle cx="60" cy="42" r="5.5" fill="{C}"/><circle cx="84" cy="42" r="5.5" fill="{C}"/>`) },
];

const STK_EMOJI = ("👍 👎 👌 ✌️ 🙏 👏 💪 👀 ❤️ 🔥 ⭐ ✨ 🎉 ✅ ❌ ⚠️ ❓ ❗ 💡 📌 📎 🔔 🔒 💯 😀 😂 🥹 😍 😎 🤔 😅 😢 😡 😴 🙄 🤯 🚀 🏆 ✏️ 📷 📍 ➡️ ⬅️ ⬆️ ⬇️ 🔴 🟢 🔵 🟡").split(" ");

const STK_SETS = () => [
  { id: "mine", label: { zh: "我的貼圖", en: "My stickers" } },
  { id: "marks", label: { zh: "標記", en: "Marks" }, items: stkMarks() },
  { id: "stamps", label: { zh: "印章", en: "Stamps" }, items: stkStamps() },
  { id: "bubbles", label: { zh: "對話框", en: "Speech bubbles" }, items: STK_BUBBLES },
  { id: "emoji", label: { zh: "Emoji", en: "Emoji" } },
];

// ---------------------------------------------------------------- the picker

let STK_TAB = null; // the tab last used; the first time it is the user's own stickers if there are any

/** A small preview of a preset (its own colour). */
const stkThumb = p => el("img", { src: "data:image/svg+xml;charset=utf-8," + encodeURIComponent(stickerSvg(p.svg, p.color)), alt: "", draggable: "false" });

/** Opens the sticker window; resolves with a spec ({svg, color, w, h} | {emoji} | {blob, name}) or null. */
function stickerPicker() {
  return new Promise(async resolve => {
    let result = null;
    const body = el("div", { class: "stk-body" });
    const tabs = el("div", { class: "seg stk-tabs" });
    const sets = STK_SETS();
    const mine = await Stickers.list();
    if (!STK_TAB || (STK_TAB === "mine" && !mine.length)) STK_TAB = mine.length ? "mine" : "marks";
    const done = spec => { result = spec; d.close(); };
    const urls = [];
    const drawTab = async () => {
      $$("button", tabs).forEach(b => b.classList.toggle("on", b.dataset.id === STK_TAB));
      body.replaceChildren();
      urls.splice(0).forEach(u => URL.revokeObjectURL(u));
      const grid = el("div", { class: "stk-grid" });
      if (STK_TAB === "mine") {
        const list = await Stickers.list();
        for (const r of list) {
          const u = URL.createObjectURL(r.blob);
          urls.push(u);
          grid.append(el("div", { class: "stk-cell mine" },
            el("button", { class: "stk-pick", title: r.name, onclick: () => done({ blob: r.blob, name: r.name }) }, el("img", { src: u, alt: "", draggable: "false" })),
            el("button", { class: "fx stk-del", title: t("remove"), onclick: async () => { await Stickers.remove(r.id); drawTab(); } }, icon("x", 12))));
        }
        grid.append(el("button", { class: "stk-cell stk-add", title: L({ zh: "加入圖片", en: "Add pictures" }), onclick: async () => {
          const fs = (await pickFiles(Stickers.ACCEPT, true)).filter(f => accepts(Stickers.ACCEPT, f));
          for (const f of fs) await Stickers.add(f);
          if (fs.length) drawTab();
        } }, icon("plus", 22)));
        body.append(grid);
      } else if (STK_TAB === "emoji") {
        for (const e of STK_EMOJI) grid.append(el("button", { class: "stk-cell stk-emoji", onclick: () => done({ emoji: e }) }, e));
        const inp = el("input", { type: "text", class: "stk-emoji-in", placeholder: "😀" });
        const go = () => { const v = inp.value.trim(); if (v) done({ emoji: v }); };
        inp.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); go(); } });
        body.append(el("div", { class: "stk-emoji-row" }, inp, btn("plus", L({ zh: "加入", en: "Add" }), go, "ghost small")), grid);
      } else {
        const set = sets.find(s => s.id === STK_TAB);
        for (const p of set.items) grid.append(el("button", { class: "stk-cell" + (STK_TAB === "stamps" ? " wide" : ""), onclick: () => done({ svg: p.svg, color: p.color, w: p.w, h: p.h, name: p.id }) }, stkThumb(p)));
        body.append(grid);
      }
    };
    for (const s of sets) tabs.append(el("button", { "data-id": s.id, onclick: () => { STK_TAB = s.id; drawTab(); } }, L(s.label)));
    const d = modal(el("h3", {}, L({ zh: "貼圖", en: "Stickers" })), tabs, body);
    d.classList.add("stickers");
    d.addEventListener("close", () => { urls.forEach(u => URL.revokeObjectURL(u)); resolve(result); });
    drawTab();
    setTimeout(() => { if (document.activeElement && d.contains(document.activeElement)) document.activeElement.blur(); }, 0);
  });
}

/** For the settings page: the user's own stickers (view, delete, add). */
function stickerSettingsSection() {
  const box = el("div", { class: "stk-manage" });
  const urls = [];
  const draw = async () => {
    urls.splice(0).forEach(u => URL.revokeObjectURL(u));
    const list = await Stickers.list(), grid = el("div", { class: "stk-grid" });
    for (const r of list) {
      const u = URL.createObjectURL(r.blob);
      urls.push(u);
      grid.append(el("div", { class: "stk-cell mine" },
        el("div", { class: "stk-pick", title: r.name }, el("img", { src: u, alt: "", draggable: "false" })),
        el("button", { class: "fx stk-del", title: t("remove"), onclick: () => Stickers.remove(r.id) }, icon("x", 12))));
    }
    grid.append(el("button", { class: "stk-cell stk-add", title: L({ zh: "加入圖片", en: "Add pictures" }), onclick: async () => {
      const fs = (await pickFiles(Stickers.ACCEPT, true)).filter(f => accepts(Stickers.ACCEPT, f));
      for (const f of fs) await Stickers.add(f);
    } }, icon("plus", 22)));
    box.replaceChildren(el("div", { class: "stk-manage-title" }, L({ zh: "我的貼圖", en: "My stickers" })), grid);
  };
  const onChange = () => { if (box.isConnected) draw(); else window.removeEventListener("yatb-stickers", onChange); };
  window.addEventListener("yatb-stickers", onChange);
  draw();
  return box;
}

/** The video editor: pick a sticker and put it on the timeline as a picture. */
async function edPickSticker() {
  const spec = await stickerPicker();
  if (spec) tlAddFiles([await Stickers.toFile(spec)]);
}
