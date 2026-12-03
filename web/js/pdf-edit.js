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

/** Where to draw something w x h (as shown) so that its top-left corner is at shown point (x, y). */
function placeShown(page, x, y, w, h) {
  const p = shownToPdf(page, x + w / 2, y + h / 2), a = p.r * Math.PI / 180;
  return { x: p.x - (w / 2 * Math.cos(a) - h / 2 * Math.sin(a)), y: p.y - (w / 2 * Math.sin(a) + h / 2 * Math.cos(a)), width: w, height: h, rotate: degrees(p.r) };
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

const Signs = {
  get() { try { return JSON.parse(localStorage.getItem("yatb.signs") || "[]"); } catch (e) { return []; } },
  set(list) { localStorage.setItem("yatb.signs", JSON.stringify(list.slice(0, 6))); },
};

/** Opens the signature pad; resolves with a PNG Blob (transparent background), or null. */
function signaturePad() {
  return new Promise(resolve => {
    let result = null, color = "#1d2a4a", empty = true;
    const c = el("canvas", { class: "signpad" });
    const W = 560, H = 200, dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = W * dpr; c.height = H * dpr;
    c.style.width = W + "px"; c.style.height = H + "px";
    const g = c.getContext("2d");
    g.scale(dpr, dpr);
    g.lineCap = g.lineJoin = "round";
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
    const drawSaved = () => {
      saved.replaceChildren(...Signs.get().map((url, i) => el("div", { class: "signitem" },
        el("img", { src: url, alt: "", onclick: async () => { result = await (await fetch(url)).blob(); d.close(); } }),
        el("button", { class: "fx", title: t("remove"), onclick: () => { const l = Signs.get(); l.splice(i, 1); Signs.set(l); drawSaved(); } }, icon("x", 12)))));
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
      if (keep.checked) Signs.set([out.toDataURL("image/png"), ...Signs.get()]);
      result = await toBlob(out, "image/png");
      d.close();
    };
    const colors = el("div", { class: "seg" }, [["#1d2a4a", { zh: "深藍", en: "Navy" }], ["#111111", { zh: "黑", en: "Black" }], ["#1f4fb5", { zh: "藍", en: "Blue" }]].map(([v, lab], i) =>
      el("button", { class: i ? "" : "on", onclick: e => { color = v; $$("button", colors).forEach(b => b.classList.toggle("on", b === e.currentTarget)); } }, L(lab))));
    const d = modal(
      el("h3", {}, L({ zh: "簽名", en: "Signature" })),
      saved,
      el("div", { class: "signwrap" }, c, el("span", { class: "signline" })),
      el("div", { class: "signbar" }, colors,
        el("label", { class: "check" }, keep, el("span", {}, L({ zh: "記在這個瀏覽器", en: "Keep in this browser" }))),
        el("span", { class: "grow" }),
        btn("trash", L({ zh: "重簽", en: "Clear" }), () => { g.clearRect(0, 0, W, H); empty = true; }, "ghost small"),
        btn("check", L({ zh: "使用", en: "Use" }), use, "primary")));
    d.classList.add("signmodal");
    drawSaved();
    d.addEventListener("close", () => resolve(result));
  });
}

// =====================================================================================================
// edit: text, images and signatures on the pages

/** Text drawn on a canvas, `k` pixels per point; returns the canvas (its size / k is the size in points). */
function textCanvas(text, size, color, k, bold) {
  const lines = String(text).split("\n"), font = `${bold ? "bold " : ""}${size * k}px ${EDIT_FONT}`;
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
    const props = el("div", { class: "optgrid" });
    const st = { file: null, stack: null, items: [], sel: null, undo: [], redo: [], last: { size: 16, color: "#1d2a4a", bold: false } };
    const nodes = new Map();
    let nextId = 1;

    const snapshot = () => JSON.stringify(st.items.map(({ blob, url, ...rest }) => rest));
    const blobs = new Map(); // item id -> image Blob (kept out of the undo snapshots)
    const commit = () => { st.undo.push(st.lastSnap); st.redo = []; st.lastSnap = snapshot(); if (st.undo.length > 100) st.undo.shift(); };
    const restore = snap => { st.items = JSON.parse(snap); st.lastSnap = snap; if (st.sel && !st.items.some(x => x.id === st.sel)) st.sel = null; render(); };
    const history = dir => {
      const from = dir < 0 ? st.undo : st.redo, to = dir < 0 ? st.redo : st.undo;
      if (!from.length) return;
      to.push(st.lastSnap);
      restore(from.pop());
    };

    const pageOf = it => st.stack.pages[it.page];
    const node = it => {
      if (nodes.has(it.id)) return nodes.get(it.id);
      const n = el("div", { class: "eitem " + it.type, tabindex: -1 });
      if (it.type === "text") {
        const txt = el("div", { class: "etext", spellcheck: "false" });
        txt.addEventListener("input", () => { const x = byId(it.id); if (x) { x.text = txt.innerText.replace(/\n$/, ""); measure(x); place(x); } });
        txt.addEventListener("blur", () => {
          txt.contentEditable = "false";
          const x = byId(it.id);
          if (!x) return;
          if (!x.text.trim()) { st.items = st.items.filter(y => y !== x); render(); }
          if (snapshot() !== st.lastSnap) commit();
        });
        txt.addEventListener("keydown", e => { if (e.key === "Escape") txt.blur(); });
        n.append(txt);
      } else n.append(el("img", { alt: "", draggable: "false" }));
      n.append(el("span", { class: "ehandle", "data-h": "se" }), el("button", { class: "fx edel", title: t("remove"), onclick: e => { e.stopPropagation(); remove(it.id); } }, icon("x", 12)));
      n.addEventListener("pointerdown", e => {
        if (e.button !== 0 || e.target.closest(".edel")) return;
        const x = byId(it.id);
        if (x.type === "text" && n.querySelector(".etext").isContentEditable) return; // typing: let the caret move
        e.preventDefault();
        select(x.id);
        const p = pageOf(x), k = p.k, x0 = x.x, y0 = x.y, w0 = x.w, h0 = x.h, s0 = x.size;
        const resize = e.target.dataset.h === "se";
        dragPointer(e, (dx, dy) => {
          if (resize) {
            const w = Math.max(8, w0 + dx / k);
            x.w = w; x.h = h0 * w / w0;
            if (x.type === "text") x.size = Math.max(4, s0 * w / w0);
          } else {
            x.x = Math.max(-x.w * 0.8, Math.min(p.W - x.w * 0.2, x0 + dx / k));
            x.y = Math.max(-x.h * 0.8, Math.min(p.H - x.h * 0.2, y0 + dy / k));
          }
          place(x);
        }, moved => { if (moved) { if (x.type === "text") measure(x); commit(); drawProps(); } });
      });
      n.addEventListener("dblclick", () => { const x = byId(it.id); if (x.type === "text") editText(x); });
      nodes.set(it.id, n);
      return n;
    };
    const byId = id => st.items.find(x => x.id === id);
    /** A text item's size follows its text. */
    const measure = x => {
      const c = textCanvas(x.text || " ", x.size, x.color, 1, x.bold);
      x.w = c.width; x.h = c.height;
    };
    const place = x => {
      const n = node(x), p = pageOf(x), k = p.k;
      if (n.parentElement !== p.layer) p.layer.append(n);
      Object.assign(n.style, { left: x.x * k + "px", top: x.y * k + "px", width: x.w * k + "px", height: x.h * k + "px" });
      if (x.type === "text") {
        const txt = n.querySelector(".etext");
        Object.assign(txt.style, { fontSize: x.size * k + "px", color: x.color, fontWeight: x.bold ? "700" : "400" });
        if (!txt.isContentEditable && txt.innerText !== x.text) txt.innerText = x.text;
      } else {
        const img = n.querySelector("img");
        if (!img.src && blobs.has(x.id)) img.src = URL.createObjectURL(blobs.get(x.id));
      }
      n.classList.toggle("sel", st.sel === x.id);
    };
    const render = () => {
      const ids = new Set(st.items.map(x => x.id));
      for (const [id, n] of nodes) if (!ids.has(id)) { n.remove(); nodes.delete(id); }
      st.items.forEach(place);
      drawProps();
    };
    const select = id => { st.sel = id; st.items.forEach(x => node(x).classList.toggle("sel", x.id === id)); drawProps(); };
    const remove = id => { st.items = st.items.filter(x => x.id !== id); if (st.sel === id) st.sel = null; render(); commit(); };
    const editText = x => {
      select(x.id);
      const txt = node(x).querySelector(".etext");
      txt.contentEditable = "true";
      txt.focus();
      const r = document.createRange(); r.selectNodeContents(txt);
      const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    };

    const addText = (p, at) => {
      p = p || pageInView(st.stack.pages);
      const x = { id: nextId++, type: "text", page: p.i, text: L({ zh: "文字", en: "Text" }), size: st.last.size, color: st.last.color, bold: st.last.bold, x: 0, y: 0, w: 0, h: 0 };
      measure(x);
      x.x = at ? at[0] : (p.W - x.w) / 2; x.y = at ? at[1] - x.h / 2 : (p.H - x.h) / 2;
      st.items.push(x);
      render();
      commit();
      editText(x);
    };
    const addImage = async (blob, widthShare) => {
      let bmp;
      try { bmp = await createImageBitmap(blob, { imageOrientation: "from-image" }); }
      catch (e) { return toast(L({ zh: "打不開這張圖片", en: "Cannot open this image" })); }
      const p = pageInView(st.stack.pages), w = p.W * (widthShare || 0.35), h = w * bmp.height / bmp.width;
      const x = { id: nextId++, type: "image", page: p.i, x: (p.W - w) / 2, y: (p.H - h) / 2, w, h };
      blobs.set(x.id, blob);
      st.items.push(x);
      render();
      commit();
      select(x.id);
    };

    const drawProps = () => {
      const x = st.sel && byId(st.sel);
      props.replaceChildren();
      if (!x) return;
      if (x.type === "text") {
        const set = (k, v) => { x[k] = v; st.last[k] = v; measure(x); place(x); commit(); };
        props.append(
          el("div", { class: "opt" }, el("label", {}, L({ zh: "字的大小", en: "Font size" })),
            el("div", { class: "inp" }, el("input", { type: "number", min: 4, max: 300, step: 1, value: Math.round(x.size * 10) / 10, oninput: e => { const v = parseFloat(e.target.value); if (v >= 4 && v <= 300) set("size", v); } }), el("span", { class: "unit" }, "pt"))),
          el("div", { class: "opt" }, el("label", {}, L({ zh: "顏色", en: "Colour" })),
            el("div", { class: "inp" }, el("input", { type: "color", value: x.color, onchange: e => set("color", e.target.value) }))),
          el("div", { class: "opt" }, el("label", {}, L({ zh: "粗體", en: "Bold" })),
            el("label", { class: "switch" }, el("input", { type: "checkbox", checked: !!x.bold, onchange: e => set("bold", e.target.checked) }), el("span"))));
      }
      props.append(btn("trash", t("remove"), () => remove(x.id), "ghost small"));
    };

    const save = async () => {
      try {
        const doc = await loadPdf(st.file), pages = doc.getPages();
        for (const x of st.items) {
          const page = pages[x.page];
          let img;
          if (x.type === "text") {
            if (!x.text.trim()) continue;
            const c = textCanvas(x.text, x.size, x.color, 6, x.bold);
            img = await doc.embedPng(new Uint8Array(await (await toBlob(c, "image/png")).arrayBuffer()));
          } else {
            const blob = blobs.get(x.id), bmp = await createImageBitmap(blob, { imageOrientation: "from-image" });
            const s = Math.min(1, 2400 / Math.max(bmp.width, bmp.height)), jpg = /jpe?g/i.test(blob.type);
            const c = drawScaled(bmp, 0, 0, bmp.width, bmp.height, bmp.width * s, bmp.height * s, jpg ? "image/jpeg" : "image/png");
            const bytes = new Uint8Array(await (await toBlob(c, jpg ? "image/jpeg" : "image/png", 0.92)).arrayBuffer());
            img = jpg ? await doc.embedJpg(bytes) : await doc.embedPng(bytes);
          }
          page.drawImage(img, placeShown(page, x.x, x.y, x.w, x.h));
        }
        showResults(results, [pdfOut(await doc.save(), baseName(st.file.name) + "_edited.pdf")]);
        results.scrollIntoView({ behavior: REDUCED ? "auto" : "smooth", block: "nearest" });
      } catch (e) { console.error(e); results.replaceChildren(el("div", { class: "error" }, e.message)); }
    };

    const load = async fs => {
      const f = fs.find(x => accepts(PDF, x));
      if (!f) return;
      try { await PDFJS.pageCount(f); } catch (e) { return toast(t("err.pdf")); }
      st.file = f; st.items = []; st.sel = null; st.undo = []; st.redo = []; st.lastSnap = snapshot();
      nodes.clear(); blobs.clear();
      results.innerHTML = "";
      draw();
      if (st.stack) st.stack.destroy();
      st.stack = await pageStack(f, host);
      hookPages();
    };
    /** A click on a page clears the selection; a double click there writes text. */
    const hookPages = () => {
      for (const p of st.stack.pages) {
        p.layer.addEventListener("pointerdown", e => {
          if (e.target !== p.layer) return;
          if (document.activeElement && document.activeElement.isContentEditable) document.activeElement.blur();
          select(null);
        });
        p.layer.addEventListener("dblclick", e => {
          if (e.target !== p.layer) return;
          const r = p.wrap.getBoundingClientRect();
          addText(p, [(e.clientX - r.left) / p.k, (e.clientY - r.top) / p.k]);
        });
      }
    };
    const pickImage = async () => { const [f] = await pickFiles("image/*", false); if (f) addImage(f); };
    const sign = async () => { const b = await signaturePad(); if (b) addImage(b, 0.28); };
    const draw = () => {
      work.innerHTML = "";
      if (!st.file) { work.append(dropStage({ accept: PDF, multiple: false, onFiles: load, iconName: "pen" })); return; }
      work.append(el("div", { class: "split2" },
        el("div", { class: "main-col" }, el("div", { class: "bar" }, el("span", { class: "fileline" }, icon("file", 16), st.file.name)), results, host),
        el("div", { class: "side note-paper sticky" },
          el("div", { class: "side-title" }, icon("plus", 16), L({ zh: "加上", en: "Add" })),
          el("div", { class: "addrow" },
            btn("text", L({ zh: "文字", en: "Text" }), () => addText(), "ghost"),
            btn("image", L({ zh: "圖片", en: "Image" }), pickImage, "ghost"),
            btn("sign", L({ zh: "簽名", en: "Signature" }), sign, "ghost")),
          props,
          el("div", { class: "addrow" }, btn("undo", null, () => history(-1), "icon"), btn("redo", null, () => history(1), "icon")),
          btn("folder", t("change"), async () => load(await pickFiles(PDF, false)), "ghost"),
          btn("download", L({ zh: "存檔", en: "Save" }), save, "primary big"))));
    };
    const keys = e => {
      if (!st.file || !body.isConnected || isTyping(e) || document.querySelector("dialog[open]")) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "z") { e.preventDefault(); history(e.shiftKey ? 1 : -1); return; }
      if (mod && e.key.toLowerCase() === "y") { e.preventDefault(); history(1); return; }
      const x = st.sel && byId(st.sel);
      if (!x) return;
      if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); remove(x.id); }
      else if (e.key === "Escape") select(null);
      else if (e.key === "Enter" && x.type === "text") { e.preventDefault(); editText(x); }
      else if (e.key.startsWith("Arrow")) {
        e.preventDefault();
        const d = e.shiftKey ? 10 : 1;
        if (e.key === "ArrowLeft") x.x -= d; if (e.key === "ArrowRight") x.x += d;
        if (e.key === "ArrowUp") x.y -= d; if (e.key === "ArrowDown") x.y += d;
        place(x); commit();
      }
    };
    let resizeTimer = 0;
    // a new window size lays the pages out again, and the items go back on them
    const onResize = () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(async () => {
        if (!st.file || !body.isConnected) return;
        st.stack.destroy();
        nodes.clear();
        st.stack = await pageStack(st.file, host);
        hookPages();
        render();
      }, 300);
    };
    window.addEventListener("keydown", keys);
    window.addEventListener("resize", onResize);
    body.append(work);
    // a PDF opens; images dropped or pasted while a PDF is open go onto the page in view
    setPageDrop(PDF + ",image/*", fs => {
      const pdf = fs.find(f => accepts(PDF, f));
      if (pdf) return load([pdf]);
      if (!st.file) return toast(L({ zh: "先放一個 PDF", en: "Open a PDF first" }));
      fs.filter(f => f.type.startsWith("image/")).forEach(f => addImage(f));
    });
    draw();
    if (incoming) load(incoming);
    return () => { window.removeEventListener("keydown", keys); window.removeEventListener("resize", onResize); if (st.stack) st.stack.destroy(); };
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
    const st = { file: null, stack: null, boxes: [], mode: "text", sel: null, undo: [] };
    let nextId = 1;
    const exact = () => LOCAL && CAPS.mutool;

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
    const takeSelection = () => {
      const s = getSelection();
      if (!s.rangeCount || s.isCollapsed || !host.contains(s.anchorNode)) return;
      const rects = [];
      for (let i = 0; i < s.rangeCount; i++) rects.push(...s.getRangeAt(i).getClientRects());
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
        const walk = document.createTreeWalker(layer, NodeFilter.SHOW_TEXT);
        for (let n; (n = walk.nextNode());) {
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
            const r = document.createRange();
            r.setStart(node, from); r.setEnd(node, to + 1);
            rects.push(...r.getClientRects());
            k++;
          }
        }
      }
      const boxes = mergeBoxes(rectsToBoxes(rects));
      addBoxes(boxes);
      toast(boxes.length ? L({ zh: `找到 ${boxes.length} 處，已塗黑`, en: `Found ${boxes.length}; blacked out` }) : L({ zh: "沒找到", en: "Not found" }));
    };

    const save = async () => {
      try {
        const doc = await loadPdf(st.file), pages = doc.getPages();
        for (const x of st.items) {
          const page = pages[x.page];
          let img;
          if (x.type === "text") {
            if (!x.text.trim()) continue;
            const c = textCanvas(x.text, x.size, x.color, 6, x.bold);
            img = await doc.embedPng(new Uint8Array(await (await toBlob(c, "image/png")).arrayBuffer()));
          } else {
            const blob = blobs.get(x.id), bmp = await createImageBitmap(blob, { imageOrientation: "from-image" });
            const s = Math.min(1, 2400 / Math.max(bmp.width, bmp.height)), jpg = /jpe?g/i.test(blob.type);
            const c = drawScaled(bmp, 0, 0, bmp.width, bmp.height, bmp.width * s, bmp.height * s, jpg ? "image/jpeg" : "image/png");
            const bytes = new Uint8Array(await (await toBlob(c, jpg ? "image/jpeg" : "image/png", 0.92)).arrayBuffer());
            img = jpg ? await doc.embedJpg(bytes) : await doc.embedPng(bytes);
          }
          page.drawImage(img, placeShown(page, x.x, x.y, x.w, x.h));
        }
        showResults(results, [pdfOut(await doc.save(), baseName(st.file.name) + "_edited.pdf")]);
        results.scrollIntoView({ behavior: REDUCED ? "auto" : "smooth", block: "nearest" });
      } catch (e) { console.error(e); results.replaceChildren(el("div", { class: "error" }, e.message)); }
    };

    const load = async fs => {
      const f = fs.find(x => accepts(PDF, x));
      if (!f) return;
      try { await PDFJS.pageCount(f); } catch (e) { return toast(t("err.pdf")); }
      st.file = f; st.items = []; st.sel = null; st.undo = []; st.redo = []; st.lastSnap = snapshot();
      nodes.clear(); blobs.clear();
      results.innerHTML = "";
      draw();
      if (st.stack) st.stack.destroy();
      st.stack = await pageStack(f, host);
      hookPages();
    };
    /** A click on a page clears the selection; a double click there writes text. */
    const hookPages = () => {
      for (const p of st.stack.pages) {
        p.layer.addEventListener("pointerdown", e => {
          if (e.target !== p.layer) return;
          if (document.activeElement && document.activeElement.isContentEditable) document.activeElement.blur();
          select(null);
        });
        p.layer.addEventListener("dblclick", e => {
          if (e.target !== p.layer) return;
          const r = p.wrap.getBoundingClientRect();
          addText(p, [(e.clientX - r.left) / p.k, (e.clientY - r.top) / p.k]);
        });
      }
    };
    const pickImage = async () => { const [f] = await pickFiles("image/*", false); if (f) addImage(f); };
    const sign = async () => { const b = await signaturePad(); if (b) addImage(b, 0.28); };
    const draw = () => {
      work.innerHTML = "";
      if (!st.file) { work.append(dropStage({ accept: PDF, multiple: false, onFiles: load, iconName: "pen" })); return; }
      work.append(el("div", { class: "split2" },
        el("div", { class: "main-col" }, el("div", { class: "bar" }, el("span", { class: "fileline" }, icon("file", 16), st.file.name)), results, host),
        el("div", { class: "side note-paper sticky" },
          el("div", { class: "side-title" }, icon("plus", 16), L({ zh: "加上", en: "Add" })),
          el("div", { class: "addrow" },
            btn("text", L({ zh: "文字", en: "Text" }), () => addText(), "ghost"),
            btn("image", L({ zh: "圖片", en: "Image" }), pickImage, "ghost"),
            btn("sign", L({ zh: "簽名", en: "Signature" }), sign, "ghost")),
          props,
          el("div", { class: "addrow" }, btn("undo", null, () => history(-1), "icon"), btn("redo", null, () => history(1), "icon")),
          btn("folder", t("change"), async () => load(await pickFiles(PDF, false)), "ghost"),
          btn("download", L({ zh: "存檔", en: "Save" }), save, "primary big"))));
    };
    const keys = e => {
      if (!st.file || !body.isConnected || isTyping(e) || document.querySelector("dialog[open]")) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "z") { e.preventDefault(); history(e.shiftKey ? 1 : -1); return; }
      if (mod && e.key.toLowerCase() === "y") { e.preventDefault(); history(1); return; }
      const x = st.sel && byId(st.sel);
      if (!x) return;
      if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); remove(x.id); }
      else if (e.key === "Escape") select(null);
      else if (e.key === "Enter" && x.type === "text") { e.preventDefault(); editText(x); }
      else if (e.key.startsWith("Arrow")) {
        e.preventDefault();
        const d = e.shiftKey ? 10 : 1;
        if (e.key === "ArrowLeft") x.x -= d; if (e.key === "ArrowRight") x.x += d;
        if (e.key === "ArrowUp") x.y -= d; if (e.key === "ArrowDown") x.y += d;
        place(x); commit();
      }
    };
    let resizeTimer = 0;
    // a new window size lays the pages out again, and the items go back on them
    const onResize = () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(async () => {
        if (!st.file || !body.isConnected) return;
        st.stack.destroy();
        nodes.clear();
        st.stack = await pageStack(st.file, host);
        hookPages();
        render();
      }, 300);
    };
    window.addEventListener("keydown", keys);
    window.addEventListener("resize", onResize);
    body.append(work);
    // a PDF opens; images dropped or pasted while a PDF is open go onto the page in view
    setPageDrop(PDF + ",image/*", fs => {
      const pdf = fs.find(f => accepts(PDF, f));
      if (pdf) return load([pdf]);
      if (!st.file) return toast(L({ zh: "先放一個 PDF", en: "Open a PDF first" }));
      fs.filter(f => f.type.startsWith("image/")).forEach(f => addImage(f));
    });
    draw();
    if (incoming) load(incoming);
    return () => { window.removeEventListener("keydown", keys); window.removeEventListener("resize", onResize); if (st.stack) st.stack.destroy(); };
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
    const st = { file: null, stack: null, boxes: [], mode: "text", sel: null, undo: [] };
    let nextId = 1;
    const exact = () => LOCAL && CAPS.mutool;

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
    const takeSelection = () => {
      const s = getSelection();
      if (!s.rangeCount || s.isCollapsed || !host.contains(s.anchorNode)) return;
      const rects = [];
      for (let i = 0; i < s.rangeCount; i++) rects.push(...s.getRangeAt(i).getClientRects());
      s.removeAllRanges();
      addBoxes(rectsToBoxes(rects));
    };
    const search = q => {
      q = q.trim().toLowerCase();
      if (!q) return;
      const rects = [];
      for (const p of st.stack.pages) {
        for (const span of p.wrap.querySelectorAll(".textLayer span")) {
          const tn = span.firstChild;
          if (!tn || tn.nodeType !== 3) continue;
          const text = tn.data.toLowerCase();
          for (let i = text.indexOf(q); i >= 0; i = text.indexOf(q, i + q.length)) {
            const r = document.createRange();
            r.setStart(tn, i); r.setEnd(tn, i + q.length);
            rects.push(...r.getClientRects());
          }
        }
      }
      const boxes = rectsToBoxes(rects);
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
    const draw = () => {
      work.innerHTML = "";
      if (!st.file) { work.append(dropStage({ accept: PDF, multiple: false, onFiles: load, iconName: "redact" })); return; }
      const modeSeg = el("div", { class: "seg modeseg" }, [["text", { zh: "選文字", en: "Select text" }], ["box", { zh: "拉框", en: "Draw boxes" }]].map(([m, lab]) =>
        el("button", { "data-m": m, class: st.mode === m ? "on" : "", onclick: () => setMode(m) }, L(lab))));
      work.append(el("div", { class: "split2" },
        el("div", { class: "main-col" }, el("div", { class: "bar" }, el("span", { class: "fileline" }, icon("file", 16), st.file.name), el("span", { class: "grow" }), count), results, host),
        el("div", { class: "side note-paper sticky" },
          el("div", { class: "side-title" }, icon("sliders", 16), t("options")),
          el("div", { class: "optgrid" },
            el("div", { class: "opt" }, el("label", {}, L({ zh: "方式", en: "How" })), modeSeg),
            el("div", { class: "opt" }, el("label", {}, L({ zh: "搜尋", en: "Search" })), el("div", { class: "inp" }, findInput),
              btn("redact", L({ zh: "全部塗黑", en: "Black out all" }), () => search(findInput.value), "ghost small"))),
          el("p", { class: "aside" }, exact() ? L({ zh: "會把框裡的字、圖和線條從檔案裡刪掉，其他內容不變。", en: "Text, pictures and lines under the boxes are removed from the file; the rest stays." }) :
            L({ zh: "有塗黑的頁面會轉成圖片，那幾頁的字就不能再選取。", en: "Pages with boxes become pictures, so their text can no longer be selected." }) + " " +
            L(LOCAL ? { zh: "裝了 MuPDF（mutool）就只會刪掉框裡的內容。", en: "With MuPDF (mutool) installed, only what is under the boxes is removed." } :
              { zh: "本機版裝了 MuPDF 就只會刪掉框裡的內容。", en: "The local version with MuPDF removes only what is under the boxes." })),
          el("div", { class: "addrow" }, btn("undo", null, undo, "icon"),
            btn("trash", L({ zh: "全部清除", en: "Clear all" }), () => { if (st.boxes.length) { pushUndo(); st.boxes.forEach(b => b.node && b.node.remove()); st.boxes = []; drawBoxes(); } }, "ghost small")),
          btn("folder", t("change"), async () => load(await pickFiles(PDF, false)), "ghost"),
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
