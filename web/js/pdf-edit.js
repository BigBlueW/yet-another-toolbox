// PDF tools that put things on the pages: edit (text, images, signatures) and redact (black boxes over removed content).
// Both show every page one under another; positions are kept in points on the page as shown (origin top left).

const EDIT_FONT = `"Noto Sans TC", "Noto Sans CJK TC", "Microsoft JhengHei", "PingFang TC", system-ui, sans-serif`;

/** A point on the page as shown (points, origin top left) -> PDF coordinates (crop box and page rotation taken into account). */
function shownToPdf(page, cx, cy) {
  const box = page.getCropBox(), r = rotOf(page), W = box.width, H = box.height;
  const dx = cx, dy = (r % 180 ? W : H) - cy;
  let x = dx, y = dy;
  if (r === 90) { x = W - dy; y = dx; } else if (r === 180) { x = W - dx; y = H - dy; } else if (r === 270) { x = dy; y = H - dx; }
  return { x: x + box.x, y: y + box.y, r };
}

/** Where to draw something w x h (as shown) so that its top-left corner is at shown point (x, y); `turn`: degrees it is turned clockwise about its centre. */
function placeShown(page, x, y, w, h, turn) {
  const p = shownToPdf(page, x + w / 2, y + h / 2), a = (p.r - (turn || 0)) * Math.PI / 180;
  return { x: p.x - (w / 2 * Math.cos(a) - h / 2 * Math.sin(a)), y: p.y - (w / 2 * Math.sin(a) + h / 2 * Math.cos(a)), width: w, height: h, rotate: degrees(p.r - (turn || 0)) };
}

/**
 * Every page of a PDF, one under another, drawn when it scrolls into view.
 * Returns {pages: [{i, W, H, k, wrap, layer}], destroy()}; W, H: page size in points, k: CSS pixels per point.
 */
async function pageStack(file, host, { textLayer } = {}) {
  const doc = await PDFJS.doc(file);
  const width = Math.max(300, Math.min(host.clientWidth - 6, 860));
  const pages = [];
  for (let i = 0; i < doc.numPages; i++) {
    const page = await doc.getPage(i + 1), vp = page.getViewport({ scale: 1 }), k = width / vp.width;
    const wrap = el("div", { class: "pgwrap", "data-page": i, style: { width: width + "px", height: vp.height * k + "px" } },
      el("span", { class: "pgno" }, String(i + 1)));
    wrap.style.setProperty("--scale-factor", k);
    const layer = el("div", { class: "pglayer" });
    pages.push({ i, page, W: vp.width, H: vp.height, k, wrap, layer, drawn: false });
    if (textLayer) {
      const tl = el("div", { class: "textLayer" });
      wrap.append(tl);
      new PDFJS.lib.TextLayer({ textContentSource: page.streamTextContent(), container: tl, viewport: page.getViewport({ scale: k }) }).render().catch(() => {});
    }
    wrap.append(layer);
  }
  host.replaceChildren(...pages.map(p => p.wrap));
  const draw = async p => {
    if (p.drawn) return;
    p.drawn = true;
    const dpr = Math.min(2, window.devicePixelRatio || 1), vp = p.page.getViewport({ scale: p.k * dpr });
    const c = el("canvas", { class: "pgcanvas" });
    c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
    const g = c.getContext("2d");
    g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
    p.wrap.prepend(c);
    await p.page.render({ canvasContext: g, viewport: vp }).promise.catch(() => {});
  };
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) draw(pages[+e.target.dataset.page]); }), { rootMargin: "800px 0px" });
  pages.forEach(p => io.observe(p.wrap));
  return { pages, destroy: () => io.disconnect() };
}

/** The page most in view (for adding things "here"). */
function pageInView(pages) {
  let best = pages[0], most = -1;
  for (const p of pages) {
    const r = p.wrap.getBoundingClientRect(), seen = Math.min(r.bottom, innerHeight) - Math.max(r.top, 0);
    if (seen > most) { most = seen; best = p; }
  }
  return best;
}

/** Moves a box with the pointer; onMove(dx, dy) in CSS pixels, onEnd(moved). */
function dragPointer(e, onMove, onEnd) {
  const sx = e.clientX, sy = e.clientY;
  let moved = false;
  const target = e.currentTarget;
  target.setPointerCapture(e.pointerId);
  const move = ev => { if (Math.hypot(ev.clientX - sx, ev.clientY - sy) > 2) moved = true; if (moved) onMove(ev.clientX - sx, ev.clientY - sy, ev); };
  const up = () => { target.removeEventListener("pointermove", move); target.removeEventListener("pointerup", up); onEnd && onEnd(moved); };
  target.addEventListener("pointermove", move);
  target.addEventListener("pointerup", up);
}

const isTyping = e => { const tg = e.target; return tg && (tg.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(tg.tagName)); };

// =====================================================================================================
// signatures: draw one (kept in this browser if wanted), or pick a saved one

/** Opens the signature pad; resolves with a PNG Blob (transparent background), or null. */
function signaturePad() {
  return new Promise(resolve => {
    let result = null, color = "#1d2a4a", empty = true;
    const c = el("canvas", { class: "signpad" });
    const H = 200, dpr = Math.min(2, window.devicePixelRatio || 1);
    let W = 560;
    c.style.height = H + "px";
    const g = c.getContext("2d");
    // the pad is as wide as the dialog (phones included): size its pixels once the dialog is shown
    const fit = () => {
      W = Math.max(200, Math.round(c.clientWidth || W));
      c.width = W * dpr; c.height = H * dpr;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.lineCap = g.lineJoin = "round";
    };
    let last = null, lastMid = null;
    c.addEventListener("pointerdown", e => {
      c.setPointerCapture(e.pointerId);
      const r = c.getBoundingClientRect();
      last = lastMid = [e.clientX - r.left, e.clientY - r.top];
      g.fillStyle = color;
      g.beginPath(); g.arc(last[0], last[1], 1.3, 0, Math.PI * 2); g.fill();
      empty = false;
    });
    c.addEventListener("pointermove", e => {
      if (!last) return;
      const r = c.getBoundingClientRect(), p = [e.clientX - r.left, e.clientY - r.top], mid = [(last[0] + p[0]) / 2, (last[1] + p[1]) / 2];
      g.strokeStyle = color;
      g.lineWidth = 2.6;
      g.beginPath(); g.moveTo(lastMid[0], lastMid[1]); g.quadraticCurveTo(last[0], last[1], mid[0], mid[1]); g.stroke();
      last = p; lastMid = mid;
    });
    const stop = () => { last = null; };
    c.addEventListener("pointerup", stop);
    c.addEventListener("pointercancel", stop);
    const keep = el("input", { type: "checkbox", checked: true });
    const saved = el("div", { class: "signsaved" });
    // saved signatures are stickers of kind "sign" (they also show under My stickers)
    const drawSaved = async () => {
      const list = (await Stickers.list()).filter(r => r.kind === "sign").reverse();
      saved.replaceChildren(...list.map(r => el("div", { class: "signitem" },
        el("img", { src: URL.createObjectURL(r.blob), alt: "", onclick: () => { result = r.blob; d.close(); } }),
        el("button", { class: "fx", title: t("remove"), onclick: async () => { await Stickers.remove(r.id); drawSaved(); } }, icon("x", 12)))));
      saved.style.display = saved.children.length ? "" : "none";
    };
    const use = async () => {
      if (empty) return toast(L({ zh: "先簽名", en: "Sign first" }));
      // cut to the drawn part
      const img = g.getImageData(0, 0, c.width, c.height).data;
      let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
      for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (img[(y * c.width + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      const pad = 6 * dpr, sx = Math.max(0, x0 - pad), sy = Math.max(0, y0 - pad);
      const out = el("canvas");
      out.width = Math.min(c.width, x1 + pad) - sx; out.height = Math.min(c.height, y1 + pad) - sy;
      out.getContext("2d").drawImage(c, sx, sy, out.width, out.height, 0, 0, out.width, out.height);
      result = await toBlob(out, "image/png");
      if (keep.checked) await Stickers.add(new File([result], L({ zh: "簽名", en: "signature" }) + ".png", { type: "image/png" }), { kind: "sign" });
      d.close();
    };
    // three usual inks, or any colour from the picker
    const pick = colorPicker(color, null, v => { color = v; $$("button", seg).forEach(b => b.classList.remove("on")); });
    const seg = el("div", { class: "seg" }, [["#1d2a4a", { zh: "深藍", en: "Navy" }], ["#111111", { zh: "黑", en: "Black" }], ["#1f4fb5", { zh: "藍", en: "Blue" }]].map(([v, lab], i) =>
      el("button", { class: i ? "" : "on", onclick: e => { color = v; pick.setValue(v); $$("button", seg).forEach(b => b.classList.toggle("on", b === e.currentTarget)); } }, L(lab))));
    const colors = el("div", { class: "signcolors" }, seg, pick);
    const d = modal(
      el("h3", {}, L({ zh: "簽名", en: "Signature" })),
      saved,
      el("div", { class: "signwrap" }, c, el("span", { class: "signline" })),
      el("div", { class: "signbar" }, colors,
        el("label", { class: "check" }, keep, el("span", {}, L({ zh: "存到我的貼圖", en: "Save to My stickers" }))),
        el("span", { class: "grow" }),
        btn("trash", L({ zh: "重簽", en: "Clear" }), () => { g.clearRect(0, 0, W, H); empty = true; }, "ghost small"),
        btn("check", L({ zh: "使用", en: "Use" }), use, "primary")));
    d.classList.add("signmodal");
    fit();
    drawSaved();
    d.addEventListener("close", () => resolve(result));
  });
}

// =====================================================================================================
// edit: text, images and signatures on the pages

/** Text drawn on a canvas, `k` pixels per point; returns the canvas (its size / k is the size in points). */
function textCanvas(text, size, color, k, bold) {
  const lines = String(text).split("\n"), font = `${bold ? "bold " : ""}${size * k}px ${typeof fontStack === "function" ? fontStack() : EDIT_FONT}`;
  const probe = el("canvas").getContext("2d");
  probe.font = font;
  const lh = size * k * 1.25, w = Math.max(1, ...lines.map(l => probe.measureText(l).width));
  const c = el("canvas");
  c.width = Math.ceil(w) + 2; c.height = Math.ceil(lh * lines.length);
  const g = c.getContext("2d");
  g.font = font; g.fillStyle = color; g.textBaseline = "middle";
  lines.forEach((l, i) => g.fillText(l, 1, lh * i + lh / 2));
  return c;
}

function pdfEditor(tool) {
  return (body, incoming) => {
    body.append(toolHead(tool));
    const work = el("div", { class: "work" });
    const results = el("div", { class: "results" });
    const host = el("div", { class: "pgstack" });
    const st = { file: null, stack: null };
    const core = editCore({
      unit: "pt", maxSize: 300, effects: false, textTool: false,
      last: { size: 16, color: "#e0322b", bold: false, lw: 2, strength: 50, fill: false, fillColor: "#f3d97a", fillA: 50 },
      surfaceOf: it => (st.stack ? st.stack.pages[it.page] : null),
      defaultSurface: () => (st.stack ? pageInView(st.stack.pages) : null),
      active: () => st.file && body.isConnected,
    });

    const save = async () => {
      core.commit();
      try {
        await core.ready();
        const doc = await loadPdf(st.file), pages = doc.getPages();
        for (const x of core.st.items) {
          if (x.type === "text" && !x.text.trim()) continue;
          const page = pages[x.page], { canvas, jpeg } = await core.raster(x);
          const mime = jpeg ? "image/jpeg" : "image/png", bytes = new Uint8Array(await (await toBlob(canvas, mime, 0.92)).arrayBuffer());
          const img = jpeg ? await doc.embedJpg(bytes) : await doc.embedPng(bytes);
          page.drawImage(img, placeShown(page, x.x, x.y, x.w, x.h, x.rot));
        }
        showResults(results, [pdfOut(await doc.save(), baseName(st.file.name) + "_edited.pdf")]);
        results.scrollIntoView({ behavior: REDUCED ? "auto" : "smooth", block: "nearest" });
      } catch (e) { console.error(e); results.replaceChildren(el("div", { class: "error" }, e.message)); }
    };

    const load = async fs => {
      const f = fs.find(x => accepts(PDF, x));
      if (!f) return;
      try { await PDFJS.pageCount(f); } catch (e) { return toast(t("err.pdf")); }
      st.file = f;
      core.reset();
      results.innerHTML = "";
      draw();
      if (st.stack) st.stack.destroy();
      st.stack = await pageStack(f, host);
      hookPages();
    };
    /** A click on a page clears the selection (or draws with the tool picked); a double click there writes text. */
    const hookPages = () => {
      for (const p of st.stack.pages) {
        core.hook(p);
        p.layer.addEventListener("dblclick", e => {
          if (e.target !== p.layer) return;
          const r = p.wrap.getBoundingClientRect();
          core.addText(p, [(e.clientX - r.left) / p.k, (e.clientY - r.top) / p.k], true);
        });
      }
    };
    const draw = () => {
      work.innerHTML = "";
      if (!st.file) { work.append(dropStage({ accept: PDF, multiple: false, onFiles: load, iconName: "pen" })); return; }
      work.append(el("div", { class: "split2" },
        el("div", { class: "main-col" }, el("div", { class: "bar" }, el("span", { class: "fileline", title: st.file.name }, icon("file", 16), st.file.name), changeBtn(PDF, load)), results, host),
        el("div", { class: "side note-paper" },
          el("div", { class: "side-title" }, icon("plus", 16), L({ zh: "加上", en: "Add" })),
          core.addRow(),
          core.props,
          core.historyRow(),
          btn("download", L({ zh: "存檔", en: "Save" }), save, "primary big"))));
    };
    let resizeTimer = 0;
    // a new window size lays the pages out again, and the items go back on them
    const onResize = () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(async () => {
        if (!st.file || !body.isConnected) return;
        st.stack.destroy();
        st.stack = await pageStack(st.file, host);
        core.relayout();
        hookPages();
      }, 300);
    };
    window.addEventListener("resize", onResize);
    body.append(work);
    // a PDF opens; images dropped or pasted while a PDF is open go onto the page in view
    setPageDrop(PDF + ",image/*", fs => {
      const pdf = fs.find(f => accepts(PDF, f));
      if (pdf) return load([pdf]);
      if (!st.file) return toast(L({ zh: "先放一個 PDF", en: "Open a PDF first" }));
      fs.filter(f => f.type.startsWith("image/")).forEach(f => core.addPicture(f, 0.35));
    });
    draw();
    if (incoming) load(incoming);
    return () => { core.dispose(); window.removeEventListener("resize", onResize); clearTimeout(resizeTimer); if (st.stack) st.stack.destroy(); };
  };
}

// =====================================================================================================
// redact: boxes over text (selected, searched) or areas; the content under them is removed

function redactor(tool) {
  return (body, incoming) => {
    body.append(toolHead(tool));
    const work = el("div", { class: "work" });
    const results = el("div", { class: "results" });
    const host = el("div", { class: "pgstack" });
    const count = el("span", { class: "count" });
    const st = { file: null, stack: null, boxes: [], mode: "text", sel: null, undo: [], picture: false };
    let nextId = 1;
    const exact = () => LOCAL && CAPS.mutool && !st.picture;

    const boxNode = b => {
      if (b.node) return b.node;
      b.node = el("div", { class: "rbox" }, el("button", { class: "fx", title: t("remove"), onclick: e => { e.stopPropagation(); removeBox(b.id); } }, icon("x", 12)));
      b.node.addEventListener("pointerdown", e => { if (e.button === 0 && !e.target.closest(".fx")) { e.stopPropagation(); st.sel = b.id; drawBoxes(); } });
      return b.node;
    };
    const drawBoxes = () => {
      for (const p of st.stack.pages) p.layer.querySelectorAll(".rbox").forEach(n => { if (!st.boxes.some(b => b.node === n)) n.remove(); });
      for (const b of st.boxes) {
        const p = st.stack.pages[b.page], n = boxNode(b);
        if (n.parentElement !== p.layer) p.layer.append(n);
        Object.assign(n.style, { left: b.x * p.k + "px", top: b.y * p.k + "px", width: b.w * p.k + "px", height: b.h * p.k + "px" });
        n.classList.toggle("sel", st.sel === b.id);
      }
      const pages = new Set(st.boxes.map(b => b.page)).size;
      count.textContent = st.boxes.length ? L({ zh: `${st.boxes.length} 個框・${pages} 頁`, en: `${st.boxes.length} boxes · ${pages} pages` }) : "";
    };
    const pushUndo = () => { st.undo.push(st.boxes.map(({ node, ...b }) => b)); if (st.undo.length > 100) st.undo.shift(); };
    const addBoxes = list => {
      if (!list.length) return;
      pushUndo();
      for (const b of list) st.boxes.push({ id: nextId++, ...b });
      drawBoxes();
    };
    const removeBox = id => { pushUndo(); st.boxes = st.boxes.filter(b => b.id !== id); if (st.sel === id) st.sel = null; drawBoxes(); };
    const undo = () => {
      if (!st.undo.length) return;
      st.boxes.forEach(b => b.node && b.node.remove());
      st.boxes = st.undo.pop();
      drawBoxes();
    };

    /** Screen rectangles -> boxes in page points (a little larger than the text). */
    const rectsToBoxes = rects => {
      const out = [];
      for (const r of rects) {
        if (r.width < 1 || r.height < 1) continue;
        const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        const p = st.stack.pages.find(pg => { const w = pg.wrap.getBoundingClientRect(); return cx >= w.left && cx <= w.right && cy >= w.top && cy <= w.bottom; });
        if (!p) continue;
        // a little taller than the text, but not wider: the next letter would be removed too
        const w = p.wrap.getBoundingClientRect(), pad = 1, inset = 0.3;
        out.push({ page: p.i, x: (r.left - w.left) / p.k + inset, y: (r.top - w.top) / p.k - pad, w: r.width / p.k - 2 * inset, h: r.height / p.k + 2 * pad });
      }
      return out;
    };
    /**
     * Some PDFs draw the same text several times on (almost) the same spot, e.g. for fake bold. Only one copy can be
     * selected, but every copy has to go: the copies of a piece of text are found here.
     */
    const copies = new WeakMap();
    const copiesOf = node => {
      if (copies.has(node)) return copies.get(node);
      const r = node.parentElement.getBoundingClientRect(), out = [];
      for (const sp of node.parentElement.closest(".textLayer").querySelectorAll("span")) {
        const tn = sp.firstChild;
        if (!tn || tn === node || tn.nodeType !== 3 || tn.data !== node.data) continue;
        const q = sp.getBoundingClientRect();
        if (Math.abs(q.left - r.left) < 4 && Math.abs(q.top - r.top) < 4) out.push(tn);
      }
      copies.set(node, out);
      return out;
    };
    /** Screen rectangles of characters from..to of a text node and of its copies. */
    const textRects = (node, from, to) => {
      const rects = [];
      for (const n of [node, ...copiesOf(node)]) {
        const r = document.createRange();
        r.setStart(n, from); r.setEnd(n, to);
        rects.push(...r.getClientRects());
      }
      return rects;
    };
    const takeSelection = () => {
      const s = getSelection();
      if (!s.rangeCount || s.isCollapsed || !host.contains(s.anchorNode)) return;
      const rects = [];
      for (let i = 0; i < s.rangeCount; i++) {
        const range = s.getRangeAt(i), root = range.commonAncestorContainer;
        const walk = document.createTreeWalker(root.nodeType === 3 ? root.parentNode : root, NodeFilter.SHOW_TEXT);
        let any = false;
        for (let n; (n = walk.nextNode());) {
          if (!range.intersectsNode(n) || !n.parentElement.closest(".textLayer")) continue;
          const from = n === range.startContainer ? range.startOffset : 0, to = n === range.endContainer ? range.endOffset : n.length;
          if (to > from) { rects.push(...textRects(n, from, to)); any = true; }
        }
        if (!any) rects.push(...range.getClientRects());
      }
      s.removeAllRanges();
      addBoxes(mergeBoxes(rectsToBoxes(rects)));
    };
    /** Boxes next to each other on one line become one box. */
    const mergeBoxes = list => {
      const out = [];
      for (const b of list.sort((x, y) => x.page - y.page || x.y - y.y || x.x - y.x)) {
        const m = out.find(o => o.page === b.page && Math.min(o.y + o.h, b.y + b.h) - Math.max(o.y, b.y) > 0.6 * Math.min(o.h, b.h) && b.x <= o.x + o.w + 2 && b.x + b.w >= o.x - 2);
        if (!m) { out.push({ ...b }); continue; }
        const x0 = Math.min(m.x, b.x), y0 = Math.min(m.y, b.y), x1 = Math.max(m.x + m.w, b.x + b.w), y1 = Math.max(m.y + m.h, b.y + b.h);
        Object.assign(m, { x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
      }
      return out;
    };
    /**
     * Finds text on every page. PDF text often comes in pieces (one per character) and with look-alike characters
     * (such as the Kangxi radical "⾏" for "行"), so pieces are joined, spaces ignored and characters normalised first.
     */
    const search = q => {
      const norm = x => x.normalize("NFKC").toLowerCase();
      const needle = norm(q).replace(/\s+/g, "");
      if (!needle) return;
      const rects = [];
      for (const p of st.stack.pages) {
        const layer = p.wrap.querySelector(".textLayer");
        if (!layer) continue;
        let hay = "";
        const at = []; // for each code unit of hay: [text node, offset]
        const seen = new Set();
        const walk = document.createTreeWalker(layer, NodeFilter.SHOW_TEXT);
        for (let n; (n = walk.nextNode());) {
          // some PDFs draw the same text several times on the same spot (fake bold): read it once
          const r = n.parentElement.getBoundingClientRect(), key = n.data + "|" + Math.round(r.left / 3) + "|" + Math.round(r.top / 3);
          if (seen.has(key)) continue;
          seen.add(key);
          for (let i = 0; i < n.data.length; i++) {
            const c = norm(n.data[i]).replace(/\s+/g, "");
            for (let j = 0; j < c.length; j++) at.push([n, i]);
            hay += c;
          }
        }
        for (let i = hay.indexOf(needle); i >= 0; i = hay.indexOf(needle, i + needle.length)) {
          // one range per text node the match runs through
          let k = i;
          const end = i + needle.length;
          while (k < end) {
            const [node, from] = at[k];
            let to = from;
            while (k + 1 < end && at[k + 1][0] === node) to = at[++k][1];
            rects.push(...textRects(node, from, to + 1));
            k++;
          }
        }
      }
      const boxes = mergeBoxes(rectsToBoxes(rects));
      addBoxes(boxes);
      toast(boxes.length ? L({ zh: `找到 ${boxes.length} 處，已塗黑`, en: `Found ${boxes.length}; blacked out` }) : L({ zh: "沒找到", en: "Not found" }));
    };

    const save = async () => {
      if (!st.boxes.length) return toast(L({ zh: "還沒有塗黑任何地方", en: "Nothing is blacked out yet" }));
      const prog = el("div", { class: "count" }, t("running") + "…");
      results.replaceChildren(prog);
      try {
        const byPage = {};
        for (const b of st.boxes) (byPage[b.page] = byPage[b.page] || []).push(b);
        let out;
        if (exact()) {
          const boxes = {};
          for (const k in byPage) boxes[k] = byPage[k].map(b => [b.x, b.y, b.x + b.w, b.y + b.h]);
          out = await serverTool("pdf.redact", [st.file], { boxes }, () => {});
          out = out.map(o => ({ ...o, note: L({ zh: "框裡的內容已從檔案中刪除", en: "The content under the boxes was removed from the file" }) }));
        } else {
          // no MuPDF: the pages with boxes become pictures with the boxes painted in
          const doc = await loadPdf(st.file), src = await PDFJS.doc(st.file);
          for (const k of Object.keys(byPage).map(Number)) {
            const page = await src.getPage(k + 1), vp = page.getViewport({ scale: 200 / 72 }), s = 200 / 72;
            const c = el("canvas");
            c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
            const g = c.getContext("2d");
            g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
            await page.render({ canvasContext: g, viewport: vp, annotationMode: PDFJS.lib.AnnotationMode.ENABLE_FORMS }).promise;
            g.fillStyle = "#000";
            for (const b of byPage[k]) g.fillRect(b.x * s, b.y * s, b.w * s, b.h * s);
            const img = await doc.embedJpg(new Uint8Array(await (await toBlob(c, "image/jpeg", 0.9)).arrayBuffer()));
            const v1 = page.getViewport({ scale: 1 });
            const np = doc.insertPage(k, [v1.width, v1.height]);
            np.drawImage(img, { x: 0, y: 0, width: v1.width, height: v1.height });
            doc.removePage(k + 1);
          }
          out = [{ ...pdfOut(await doc.save(), baseName(st.file.name) + "_redacted.pdf"), note: L({ zh: "有塗黑的頁面已轉成圖片", en: "Pages with boxes were turned into pictures" }) }];
        }
        showResults(results, out);
        results.scrollIntoView({ behavior: REDUCED ? "auto" : "smooth", block: "nearest" });
      } catch (e) { console.error(e); results.replaceChildren(el("div", { class: "error" }, e.message)); }
    };

    const setMode = m => {
      st.mode = m;
      host.classList.toggle("boxmode", m === "box");
      $$(".modeseg button", work).forEach(b => b.classList.toggle("on", b.dataset.m === m));
    };
    const hookPages = () => {
      for (const p of st.stack.pages) {
        p.layer.addEventListener("pointerdown", e => {
          if (st.mode !== "box" || e.button !== 0 || e.target !== p.layer) return;
          e.preventDefault();
          st.sel = null;
          const r = p.wrap.getBoundingClientRect(), x0 = (e.clientX - r.left) / p.k, y0 = (e.clientY - r.top) / p.k;
          const ghost = el("div", { class: "rbox ghost" });
          p.layer.append(ghost);
          let box = null;
          dragPointer(e, (dx, dy) => {
            const x1 = x0 + dx / p.k, y1 = y0 + dy / p.k;
            box = { page: p.i, x: Math.max(0, Math.min(x0, x1)), y: Math.max(0, Math.min(y0, y1)), w: Math.abs(x1 - x0), h: Math.abs(y1 - y0) };
            Object.assign(ghost.style, { left: box.x * p.k + "px", top: box.y * p.k + "px", width: box.w * p.k + "px", height: box.h * p.k + "px" });
          }, () => { ghost.remove(); if (box && box.w > 2 && box.h > 2) addBoxes([box]); else drawBoxes(); });
        });
      }
      host.addEventListener("pointerup", () => { if (st.mode === "text") setTimeout(takeSelection, 0); });
    };
    const load = async fs => {
      const f = fs.find(x => accepts(PDF, x));
      if (!f) return;
      try { await PDFJS.pageCount(f); } catch (e) { return toast(t("err.pdf")); }
      st.file = f; st.boxes = []; st.undo = []; st.sel = null;
      results.innerHTML = "";
      draw();
      if (st.stack) st.stack.destroy();
      st.stack = await pageStack(f, host, { textLayer: true });
      hookPages();
      setMode(st.mode);
      drawBoxes();
    };
    const findInput = el("input", { type: "text", placeholder: L({ zh: "要塗黑的字", en: "Text to black out" }), onkeydown: e => { if (e.key === "Enter") search(findInput.value); } });
    let howNote = null;
    const howText = () => (exact() ? L({ zh: "會把框裡的字、圖和線條從檔案裡刪掉，其他內容不變。", en: "Text, pictures and lines under the boxes are removed from the file; the rest stays." }) :
      L({ zh: "有塗黑的頁面會轉成圖片，那幾頁的字就不能再選取。", en: "Pages with boxes become pictures, so their text can no longer be selected." }) + (LOCAL && CAPS.mutool ? "" : " " +
      L(LOCAL ? { zh: "裝了 MuPDF（mutool）就只會刪掉框裡的內容。", en: "With MuPDF (mutool) installed, only what is under the boxes is removed." } :
        { zh: "本機版裝了 MuPDF 就只會刪掉框裡的內容。", en: "The local version with MuPDF removes only what is under the boxes." })));
    const draw2 = () => { if (howNote) howNote.textContent = howText(); };
    const draw = () => {
      work.innerHTML = "";
      if (!st.file) { work.append(dropStage({ accept: PDF, multiple: false, onFiles: load, iconName: "redact" })); return; }
      const modeSeg = el("div", { class: "seg modeseg" }, [["text", { zh: "選文字", en: "Select text" }], ["box", { zh: "拉框", en: "Draw boxes" }]].map(([m, lab]) =>
        el("button", { "data-m": m, class: st.mode === m ? "on" : "", onclick: () => setMode(m) }, L(lab))));
      work.append(el("div", { class: "split2" },
        el("div", { class: "main-col" }, el("div", { class: "bar" }, el("span", { class: "fileline", title: st.file.name }, icon("file", 16), st.file.name), changeBtn(PDF, load), el("span", { class: "grow" }), count), results, host),
        el("div", { class: "side note-paper" },
          el("div", { class: "side-title" }, icon("sliders", 16), t("options")),
          el("div", { class: "optgrid" },
            el("div", { class: "opt" }, el("label", {}, L({ zh: "方式", en: "How" })), modeSeg),
            el("div", { class: "opt" }, el("label", {}, L({ zh: "搜尋", en: "Search" })), el("div", { class: "inp" }, findInput),
              btn("redact", L({ zh: "全部塗黑", en: "Black out all" }), () => search(findInput.value), "ghost small"),
              el("div", { class: "hint" }, L({ zh: "不保證找得到全部，存檔前請自己看過", en: "It may miss some; look it over before saving" }))),
            LOCAL && CAPS.mutool ? el("div", { class: "opt" }, el("label", {}, L({ zh: "有塗黑的頁面轉成圖片", en: "Turn pages with boxes into pictures" })),
              el("label", { class: "switch" }, el("input", { type: "checkbox", checked: st.picture, onchange: e => { st.picture = e.target.checked; draw2(); } }), el("span"))) : null),
          howNote = el("p", { class: "aside" }, howText()),
          el("div", { class: "addrow" }, btn("undo", null, undo, "icon"),
            btn("trash", L({ zh: "全部清除", en: "Clear all" }), () => { if (st.boxes.length) { pushUndo(); st.boxes.forEach(b => b.node && b.node.remove()); st.boxes = []; drawBoxes(); } }, "ghost small")),
          btn("redact", L({ zh: "塗黑並存檔", en: "Redact and save" }), save, "primary big"))));
    };
    const keys = e => {
      if (!st.file || !body.isConnected || isTyping(e) || document.querySelector("dialog[open]")) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); undo(); }
      else if ((e.key === "Delete" || e.key === "Backspace") && st.sel) { e.preventDefault(); removeBox(st.sel); }
    };
    let resizeTimer = 0;
    const onResize = () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(async () => {
        if (!st.file || !body.isConnected) return;
        st.stack.destroy();
        st.boxes.forEach(b => { b.node = null; });
        st.stack = await pageStack(st.file, host, { textLayer: true });
        hookPages();
        drawBoxes();
      }, 300);
    };
    window.addEventListener("keydown", keys);
    window.addEventListener("resize", onResize);
    body.append(work);
    setPageDrop(PDF, load);
    draw();
    if (incoming) load(incoming);
    return () => { window.removeEventListener("keydown", keys); window.removeEventListener("resize", onResize); if (st.stack) st.stack.destroy(); };
  };
}

T("pdfedit").mount = pdfEditor(T("pdfedit"));
T("redact").mount = redactor(T("redact"));
