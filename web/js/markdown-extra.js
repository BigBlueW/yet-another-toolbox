// Extras of the Markdown editor: images kept out of the text (blob: addresses), the table "+" buttons, the right-click menu, and PDF export.
// markdown.js calls into this file; everything runs in the browser.

Object.assign(ICONS, {
  bold: '<path d="M7 4.5h6a3.5 3.5 0 0 1 0 7H7z"/><path d="M7 11.5h7a3.5 3.5 0 0 1 0 7H7z"/>',
  italic: '<path d="M10 4.5h8M6 19.5h8M14.5 4.5l-5 15"/>',
  strike: '<path d="M4 12h16"/><path d="M16.5 7.5c-.5-2-2.3-3-4.5-3-2.5 0-4.2 1.3-4.2 3.2 0 1.6 1.2 2.4 3 3"/><path d="M8 16.5c.6 1.7 2.2 2.5 4.2 2.5 2.5 0 4.5-1.2 4.5-3.2 0-1.2-.6-2-1.7-2.6"/>',
  mdcode: '<path d="m8 7-5 5 5 5"/><path d="m16 7 5 5-5 5"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  quote: '<path d="M4 6v12"/><path d="M9 8h11M9 12h11M9 16h7"/>',
  hr: '<path d="M3 12h18"/><path d="M7 6.5h10M7 17.5h10" stroke-dasharray="1 3"/>',
  mdtable: '<rect x="3.5" y="4.5" width="17" height="15" rx="1.5"/><path d="M3.5 10h17M3.5 15h17M9.5 4.5v15"/>',
  heading: '<path d="M6 4v16M18 4v16M6 12h12"/>',
  paste: '<rect x="5" y="4.5" width="14" height="16" rx="2"/><path d="M9 4.5v-1h6v1"/><path d="M9 11h6M9 15h4"/>',
  alignL: '<path d="M4 6h16M4 10h10M4 14h16M4 18h10"/>',
  alignC: '<path d="M4 6h16M7 10h10M4 14h16M7 18h10"/>',
  alignR: '<path d="M4 6h16M10 10h10M4 14h16M10 18h10"/>',
});

// ---------------------------------------------------------------- pictures: data: addresses stay out of the editor

/** A picture that is embedded as base64 would make the editor show (and re-parse) megabytes of text. Inside the editor those
 *  addresses are swapped for short blob: addresses; every way out of the editor swaps them back, so the file keeps its own data. */
const MDIMG = { blob: new Map(), data: new Map() };
const MDIMG_RE = /data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]+/gi;

function mdBlobify(text) {
  if (!text || !text.includes("data:image/")) return text;
  return text.replace(MDIMG_RE, u => {
    let b = MDIMG.blob.get(u);
    if (!b) {
      const m = u.match(/^data:([^;]+);base64,(.*)$/s);
      let bytes;
      try { bytes = Uint8Array.from(atob(m[2]), c => c.charCodeAt(0)); } catch (e) { return u; }
      b = URL.createObjectURL(new Blob([bytes], { type: m[1] }));
      MDIMG.blob.set(u, b); MDIMG.data.set(b, u);
    }
    return b;
  });
}
function mdUnblob(text) {
  if (!text || !text.includes("blob:")) return text;
  return text.replace(/blob:[^\s)"'<>\]]+/g, u => MDIMG.data.get(u) || u);
}

// ---------------------------------------------------------------- tables

/** Table edits work on the table's DOM; the editor then re-reads the table (like a typed change), so undo and the Markdown stay right. */
const MDT_OPS = {
  newCell: (tr, align) => { const c = document.createElement(tr.parentNode.nodeName === "THEAD" ? "th" : "td"); if (align) c.setAttribute("align", align); return c; },
  /** a new column before column i (i = number of columns: at the end) */
  insertCol(t, i) {
    let first = null;
    for (const tr of t.rows) {
      const ref = tr.cells[i], c = this.newCell(tr, (tr.cells[Math.max(0, i - 1)] || {}).align || null);
      if (ref) ref.before(c); else tr.append(c);
      first ||= c;
    }
    return first;
  },
  /** a new body row before row j (1 = right under the header; j = number of rows: at the end) */
  insertRow(t, j) {
    const tb = t.tBodies[0] || t.appendChild(document.createElement("tbody"));
    const tr = document.createElement("tr");
    for (const h of t.rows[0].cells) { const c = document.createElement("td"); if (h.align) c.setAttribute("align", h.align); tr.append(c); }
    const ref = t.rows[j];
    if (ref && ref.parentNode === tb) ref.before(tr); else tb.append(tr);
    return tr.cells[0];
  },
  delRow(t, j) { const r = t.rows[j]; const f = (t.rows[j + 1] || t.rows[j - 1]).cells[0]; r.remove(); return f; },
  delCol(t, i) { for (const tr of t.rows) tr.cells[i] && tr.cells[i].remove(); return t.rows[0].cells[Math.min(i, t.rows[0].cells.length - 1)]; },
  align(t, i, a) { for (const tr of t.rows) tr.cells[i] && tr.cells[i].setAttribute("align", a); return t.rows[0].cells[i]; },
};

/** Puts the caret at the start of a cell and tells the editor its content changed. */
function mdCommit(pre, cell) {
  pre.focus({ preventScroll: true });
  const r = document.createRange();
  r.selectNodeContents(cell); r.collapse(true);
  const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  pre.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText" }));
}

function mdDeleteTable(pre, t) {
  pre.focus({ preventScroll: true });
  const r = document.createRange(); r.selectNode(t);
  const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  document.execCommand("delete");
  if (t.isConnected) { // the editor did not take it: remove by hand
    const next = t.nextElementSibling || t.previousElementSibling;
    t.remove();
    if (next) mdCommit(pre, next); else pre.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "deleteContent" }));
  }
}

/** The round "+" buttons that show near the edges of a table. */
function mdTablePlus(host, pre) {
  const layer = el("div", { class: "md-plus-layer" });
  const mk = () => el("button", { class: "md-plus", type: "button", tabindex: "-1", onmousedown: e => e.preventDefault() }, icon("plus", 14));
  const b = mk();
  layer.append(b);
  host.append(layer);
  let act = null;
  b.addEventListener("click", () => { const a = act; hide(); if (a) mdCommit(pre, a()); });
  const hide = () => { b.style.display = "none"; act = null; };
  hide();
  const place = (x, y, title, fn) => {
    const hr = host.getBoundingClientRect();
    b.style.left = (x - hr.left - 11) + "px"; b.style.top = (y - hr.top - 11) + "px";
    b.title = L(title);
    b.style.display = "flex"; act = fn;
  };
  const near = (v, list, d) => { let best = -1, bd = d + 1; list.forEach((x, i) => { const k = Math.abs(x - v); if (k < bd) { bd = k; best = i; } }); return best; };
  const EDGE = 28;
  const onMove = e => {
    if (e.buttons || (e.target.closest && e.target.closest(".md-plus"))) return;
    if (!e.target.closest || !host.contains(e.target) || e.target.closest(".vditor-toolbar")) return hide();
    const x = e.clientX, y = e.clientY;
    let t = null, r = null, hdr = null, rowR = null;
    for (const tb of pre.querySelectorAll("table")) {
      if (!tb.rows.length) continue;
      // the table element can be wider than its cells: use what is drawn
      const h = [...tb.rows[0].cells].map(c => c.getBoundingClientRect()), rr = [...tb.rows].map(tr => tr.getBoundingClientRect());
      const q = { left: h[0].left, right: h[h.length - 1].right, top: rr[0].top, bottom: rr[rr.length - 1].bottom };
      if (x >= q.left - EDGE && x <= q.right + EDGE && y >= q.top - EDGE && y <= q.bottom + EDGE) { t = tb; r = q; hdr = h; rowR = rr; break; }
    }
    if (!t) return hide();
    const colX = [hdr[0].left, ...hdr.map(c => c.right)];
    const rowY = rowR.slice(1).map(q => q.top).concat([rowR[rowR.length - 1].bottom]); // boundary j (1..n) sits at rowY[j-1]
    const nCols = hdr.length, nRows = t.rows.length;
    const midY = (r.top + r.bottom) / 2, midX = (r.left + r.right) / 2;
    // order matters: one button at a time
    if (y < r.top + 14) {
      const i = near(x, colX, 22);
      if (i >= 0) return place(colX[i], r.top, { zh: "在這裡加一欄", en: "Add a column here" }, () => MDT_OPS.insertCol(t, i));
    }
    if (x < r.left + 14 && nRows > 1) {
      const j = near(y, rowY, 22);
      if (j >= 0) return place(r.left, rowY[j], { zh: "在這裡加一列", en: "Add a row here" }, () => MDT_OPS.insertRow(t, j + 1));
    }
    if (x > r.right - EDGE) return place(r.right, midY, { zh: "加一欄", en: "Add a column" }, () => MDT_OPS.insertCol(t, nCols));
    if (y > r.bottom - EDGE) return place(midX, r.bottom, { zh: "加一列", en: "Add a row" }, () => MDT_OPS.insertRow(t, nRows));
    hide();
  };
  host.addEventListener("mousemove", onMove);
  host.addEventListener("mouseleave", hide);
  pre.addEventListener("scroll", hide);
  pre.addEventListener("input", hide);
  const scroller = pre.parentNode;
  scroller.addEventListener("scroll", hide, true);
  return () => { host.removeEventListener("mousemove", onMove); host.removeEventListener("mouseleave", hide); layer.remove(); };
}

// ---------------------------------------------------------------- right-click menu

function mdContextMenu(vd, pre, e) {
  if (e.shiftKey) return; // the browser's own menu
  e.preventDefault();
  const sel = getSelection();
  // right-click does not move the caret by itself: put it where the click was, unless the click is inside the selection
  let inSel = false;
  if (sel.rangeCount && !sel.isCollapsed) {
    for (const q of sel.getRangeAt(0).getClientRects()) if (e.clientX >= q.left - 1 && e.clientX <= q.right + 1 && e.clientY >= q.top - 1 && e.clientY <= q.bottom + 1) inSel = true;
  }
  if (!inSel) {
    let r = null;
    if (document.caretPositionFromPoint) { const p = document.caretPositionFromPoint(e.clientX, e.clientY); if (p) { r = document.createRange(); r.setStart(p.offsetNode, p.offset); } }
    else if (document.caretRangeFromPoint) r = document.caretRangeFromPoint(e.clientX, e.clientY);
    if (r && pre.contains(r.startContainer)) { r.collapse(true); sel.removeAllRanges(); sel.addRange(r); }
  }
  const saved = sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
  const back = () => { pre.focus({ preventScroll: true }); if (saved) { const s = getSelection(); s.removeAllRanges(); s.addRange(saved); } };
  const run = fn => () => { back(); fn(); };
  const tool = name => run(() => { const b = vd.vditor.toolbar.elements[name]; b && b.children[0].click(); });
  const cell = e.target.closest && e.target.closest("td,th");
  const table = cell && pre.contains(cell) ? cell.closest("table") : null;

  const items = [];
  if (table) {
    const ri = cell.parentNode.rowIndex, ci = cell.cellIndex, nCols = table.rows[0].cells.length, head = ri === 0;
    const op = (fn) => run(() => mdCommit(pre, fn()));
    items.push(
      !head && { icon: "plus", label: L({ zh: "上方加一列", en: "Insert row above" }), fn: op(() => MDT_OPS.insertRow(table, ri)) },
      { icon: "plus", label: L({ zh: "下方加一列", en: "Insert row below" }), fn: op(() => MDT_OPS.insertRow(table, ri + 1)) },
      { icon: "plus", label: L({ zh: "左邊加一欄", en: "Insert column left" }), fn: op(() => MDT_OPS.insertCol(table, ci)) },
      { icon: "plus", label: L({ zh: "右邊加一欄", en: "Insert column right" }), fn: op(() => MDT_OPS.insertCol(table, ci + 1)) },
      "-",
      !head && { icon: "minus", label: L({ zh: "刪除這一列", en: "Delete row" }), fn: op(() => MDT_OPS.delRow(table, ri)) },
      nCols > 1 && { icon: "minus", label: L({ zh: "刪除這一欄", en: "Delete column" }), fn: op(() => MDT_OPS.delCol(table, ci)) },
      { row: el("div", { class: "md-ctxrow" },
        ...[["alignL", "left", { zh: "靠左", en: "Align left" }], ["alignC", "center", { zh: "置中", en: "Align centre" }], ["alignR", "right", { zh: "靠右", en: "Align right" }]].map(([ic, a, lab]) =>
          el("button", { title: L(lab), onclick: () => { closeMenu(); op(() => MDT_OPS.align(table, ci, a))(); } }, icon(ic, 16)))) },
      { icon: "trash", label: L({ zh: "刪除表格", en: "Delete table" }), fn: run(() => mdDeleteTable(pre, table)) },
      "-");
  }
  const rowBtns = list => el("div", { class: "md-ctxrow" }, ...list.map(([label, title, fn, ic]) =>
    el("button", { title, onclick: () => { closeMenu(); run(fn)(); } }, ic ? icon(ic, 16) : label)));
  const heading = n => () => { const b = vd.vditor.toolbar.elements.headings.querySelector(`[data-tag=h${n}]`); b && b.click(); };
  items.push(
    { icon: "scissors", label: L({ zh: "剪下", en: "Cut" }), key: "Ctrl+X", fn: run(() => document.execCommand("cut")) },
    { icon: "copy", label: L({ zh: "複製", en: "Copy" }), key: "Ctrl+C", fn: run(() => document.execCommand("copy")) },
    { icon: "paste", label: L({ zh: "貼上", en: "Paste" }), key: "Ctrl+V", fn: run(() => mdPasteFromClipboard(vd)) },
    "-",
    { row: rowBtns([
      ["B", L({ zh: "粗體", en: "Bold" }), tool("bold"), "bold"], ["I", L({ zh: "斜體", en: "Italic" }), tool("italic"), "italic"],
      ["S", L({ zh: "刪除線", en: "Strikethrough" }), tool("strike"), "strike"], ["<>", L({ zh: "行內程式碼", en: "Inline code" }), tool("inline-code"), "mdcode"],
      ["L", L({ zh: "連結", en: "Link" }), tool("link"), "link"]]) },
    { row: rowBtns([1, 2, 3, 4, 5, 6].map(n => ["H" + n, L({ zh: "標題 ", en: "Heading " }) + n, heading(n)])) },
    "-",
    { icon: "mdtable", label: L({ zh: "插入表格", en: "Insert table" }), fn: tool("table") },
    { icon: "mdcode", label: L({ zh: "插入程式碼區塊", en: "Insert code block" }), fn: tool("code") },
    { icon: "quote", label: L({ zh: "插入引用", en: "Insert quote" }), fn: tool("quote") },
    { icon: "hr", label: L({ zh: "插入分隔線", en: "Insert divider" }), fn: tool("line") },
    { icon: "image", label: L({ zh: "插入圖片…", en: "Insert image…" }), fn: async () => {
      const fs = await pickFiles("image/*", true);
      back();
      for (const f of fs) if (f.type.startsWith("image/")) vd.insertValue(await imageToMd(f));
    } });
  contextMenu(e.clientX, e.clientY, items);
}

/** Menu "Paste": reads the clipboard (the browser may ask once); a picture is embedded, page content becomes Markdown. */
async function mdPasteFromClipboard(vd) {
  try {
    const list = await navigator.clipboard.read();
    for (const it of list) {
      const img = it.types.find(x => x.startsWith("image/"));
      if (img) return vd.insertValue(await imageToMd(new File([await it.getType(img)], "image." + img.split("/")[1].replace(/\+.*/, ""), { type: img })));
      if (it.types.includes("text/html")) { const h = await (await it.getType("text/html")).text(); if (h.trim()) return vd.insertValue(mdBlobify(vd.html2md(h))); }
      if (it.types.includes("text/plain")) return vd.insertValue(mdBlobify(await (await it.getType("text/plain")).text()));
    }
  } catch (e) {
    try { const t = await navigator.clipboard.readText(); if (t) return vd.insertValue(mdBlobify(t)); } catch (e2) { /* not allowed */ }
    toast(L({ zh: "瀏覽器不讓我讀剪貼簿，請用 Ctrl+V", en: "The browser did not allow reading the clipboard; use Ctrl+V" }), 4000);
  }
}

// ---------------------------------------------------------------- wiring

/** Hooks everything onto a running editor; returns a function that removes them again. */
function mdSetupExtras(vd, vdEl, host) {
  const pre = vd.vditor.ir.element;
  const off = [];
  const on = (t, ev, fn, cap) => { t.addEventListener(ev, fn, cap); off.push(() => t.removeEventListener(ev, fn, cap)); };
  // text copied from the editor carries the real picture data, not the short addresses
  const swapOut = e => {
    const d = e.clipboardData;
    if (!d) return;
    const set = d.setData.bind(d);
    d.setData = (type, v) => set(type, mdUnblob(v));
  };
  on(vdEl, "copy", swapOut, true);
  on(vdEl, "cut", swapOut, true);
  // pasted text or page content with embedded pictures: shorten before it enters the editor
  on(vdEl, "paste", e => {
    const d = e.clipboardData;
    if (!d || d.files.length) return;
    const html = d.getData("text/html"), text = d.getData("text/plain");
    if (!(html + text).includes("data:image/")) return;
    e.preventDefault(); e.stopPropagation();
    vd.insertValue(mdBlobify(html.trim() ? vd.html2md(html) : text));
  }, true);
  on(pre, "contextmenu", e => mdContextMenu(vd, pre, e));
  off.push(mdTablePlus(host, pre));
  return () => off.forEach(f => f());
}

// ---------------------------------------------------------------- PDF export

/** Renders the Markdown (maths and code colours included) into a hidden frame and opens the browser's print window; "Save as PDF" there keeps the text selectable. */
async function mdExportPdf(md, name) {
  await loadVditor();
  const holder = el("div", { class: "vditor-reset", style: { position: "fixed", left: "-99999px", top: "0", width: "780px" } });
  document.body.append(holder);
  let body;
  try {
    await new Promise(r => Vditor.preview(holder, mdUnblob(md), {
      cdn: VDITOR_CDN(), mode: "light", lang: LANG === "zh" ? "zh_TW" : "en_US", hljs: { style: "github", lineNumber: false }, math: { engine: "KaTeX", inlineDigit: true },
      theme: { current: "light", path: VDITOR_CDN() + "/dist/css/content-theme" }, after: r }));
    await new Promise(r => setTimeout(r, 60));
    body = holder.innerHTML;
  } finally { holder.remove(); }
  const title = withMd(name).replace(/\.(md|markdown|mdown)$/i, "");
  const esc = s => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const css = `
    @page { size: A4; margin: 18mm 16mm; }
    html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    body { margin: 0; background: #fff; color: #1d1d1d; font: 11pt/1.7 "Noto Serif TC", "Source Han Serif TC", "PingFang TC", "Microsoft JhengHei", Georgia, "Times New Roman", serif; }
    .vditor-reset { font: inherit; color: inherit; background: none; padding: 0; margin: 0; word-wrap: break-word; }
    h1, h2, h3, h4, h5, h6 { break-after: avoid; page-break-after: avoid; break-inside: avoid; }
    pre, blockquote, table, img, figure, .vditor-math, .language-math { break-inside: avoid; page-break-inside: avoid; }
    pre { white-space: pre-wrap; word-break: break-all; font-size: 9.5pt; line-height: 1.5; border: 1px solid #ddd; }
    p, li { orphans: 3; widows: 3; }
    table { border-collapse: collapse; max-width: 100%; }
    thead { display: table-header-group; }
    th, td { border: 1px solid #bbb; padding: 4px 10px; }
    th { background: #f2f2f2; }
    blockquote { margin: .8em 0; padding: .1em 1em; border-left: 3px solid #bbb; color: #555; }
    code { font-size: 90%; }
    pre { padding: 8px 12px; border-radius: 4px; }
    tr { break-inside: avoid; page-break-inside: avoid; }
    img { max-width: 100%; max-height: 250mm; object-fit: contain; }
    .vditor-copy, .vditor-anchor, textarea, button { display: none !important; }
    a { color: #1a4fa0; text-decoration: none; }
    h1, h2 { border-bottom: 1px solid #ccc; padding-bottom: .2em; }`;
  const L1 = p => `<link rel="stylesheet" href="${vendorUrl(p)}">`;
  const html = `<!DOCTYPE html><html lang="${LANG === "zh" ? "zh-TW" : "en"}"><head><meta charset="utf-8"><title>${esc(title)}</title>`
    + L1("vditor/dist/css/content-theme/light.css") + L1("vditor/dist/js/katex/katex.min.css") + L1("vditor/dist/js/highlight.js/styles/github.min.css")
    + `<style>${css}</style></head><body><div class="vditor-reset">${body}</div></body></html>`;
  document.querySelectorAll("iframe.md-print-frame").forEach(f => f.remove());
  const fr = el("iframe", { class: "md-print-frame", "aria-hidden": "true", style: { position: "fixed", right: "0", bottom: "0", width: "1px", height: "1px", opacity: "0", border: "0", pointerEvents: "none" } });
  const loaded = new Promise(r => fr.addEventListener("load", r, { once: true }));
  fr.srcdoc = html;
  document.body.append(fr);
  await loaded;
  const w = fr.contentWindow;
  try { await w.document.fonts.ready; } catch (e) { /* no font API */ }
  await new Promise(r => setTimeout(r, 150));
  // the print window names the file after the page title
  const oldTitle = document.title;
  document.title = title;
  const done = () => { document.title = oldTitle; };
  w.addEventListener("afterprint", () => { done(); setTimeout(() => fr.remove(), 500); }, { once: true });
  w.focus();
  w.print();
  setTimeout(done, 1500);
}
