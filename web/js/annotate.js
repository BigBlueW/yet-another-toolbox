// Annotate an image: arrows, boxes, ellipses, freehand lines, text, mosaic, blur, pictures and a signature.
// Everything runs in the browser. Items are kept in pixels of the original image, so the saved picture has the
// original size. The item model (id / type / x / y / w / h, JSON snapshots for undo) follows the PDF editor's.

const ANN_TYPES = ["arrow", "rect", "ellipse", "pen", "text", "mosaic", "blur", "image", "sign"];

/** Space an item needs around its drawing: half a stroke, and for arrows room for the head. */
const annHead = lw => Math.max(12, lw * 4);
const annPad = it => (it.type === "arrow" ? it.lw / 2 + annHead(it.lw) * 0.55 : it.type === "pen" ? it.lw / 2 : 0);

/** Pen strokes are kept as points (0..1) inside the box; the box follows the points. */
function annSetPen(it, raw) {
  const xs = raw.map(p => p[0]), ys = raw.map(p => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), pad = annPad(it);
  const sx = x1 - x0, sy = y1 - y0;
  Object.assign(it, { x: x0 - pad, y: y0 - pad, w: sx + 2 * pad, h: sy + 2 * pad, pts: raw.map(p => [sx ? (p[0] - x0) / sx : 0, sy ? (p[1] - y0) / sy : 0]) });
}

/** Mosaic and blur: the part of the picture under the item, changed. Block size / radius follow the image size. */
function annEffect(g, it, base, W, H) {
  const w = Math.max(1, Math.round(it.w)), h = Math.max(1, Math.round(it.h)), big = Math.max(W, H), k = it.strength / 100;
  if (it.type === "mosaic") {
    const b = Math.max(2, k * big * 0.05), tw = Math.max(1, Math.round(w / b)), th = Math.max(1, Math.round(h / b));
    const tiny = document.createElement("canvas");
    tiny.width = tw; tiny.height = th;
    const tg = tiny.getContext("2d");
    tg.imageSmoothingQuality = "high";
    tg.drawImage(base, it.x, it.y, it.w, it.h, 0, 0, tw, th);
    g.save();
    g.imageSmoothingEnabled = false;
    g.drawImage(tiny, 0, 0, tw, th, 0, 0, it.w, it.h);
    g.restore();
    return;
  }
  const r = Math.max(1, k * big * 0.03), ex = Math.ceil(r * 2.5);
  const sx = Math.max(0, it.x - ex), sy = Math.max(0, it.y - ex), sx1 = Math.min(W, it.x + it.w + ex), sy1 = Math.min(H, it.y + it.h + ex);
  const tmp = document.createElement("canvas");
  tmp.width = w; tmp.height = h;
  const tg = tmp.getContext("2d");
  if ("filter" in tg) {
    tg.filter = `blur(${r}px)`;
    tg.drawImage(base, sx, sy, sx1 - sx, sy1 - sy, sx - it.x, sy - it.y, sx1 - sx, sy1 - sy);
  } else { // no canvas filters (older Safari): shrink and enlarge instead
    const f = Math.max(1, r), sm = document.createElement("canvas");
    sm.width = Math.max(1, Math.round(w / f)); sm.height = Math.max(1, Math.round(h / f));
    const sg = sm.getContext("2d");
    sg.imageSmoothingQuality = "high";
    sg.drawImage(base, it.x, it.y, it.w, it.h, 0, 0, sm.width, sm.height);
    tg.imageSmoothingQuality = "high";
    tg.drawImage(sm, 0, 0, w, h);
  }
  g.drawImage(tmp, 0, 0, w, h, 0, 0, it.w, it.h);
}

/** Draws one item with its top left corner at (0, 0), in pixels of the original image. Not for text (a text box is drawn by the page). */
function annPaint(g, it, env) {
  const w = it.w, h = it.h;
  g.save();
  g.lineCap = g.lineJoin = "round";
  g.strokeStyle = g.fillStyle = it.color;
  g.lineWidth = it.lw;
  if (it.type === "rect") {
    g.strokeRect(it.lw / 2, it.lw / 2, Math.max(0, w - it.lw), Math.max(0, h - it.lw));
  } else if (it.type === "ellipse") {
    g.beginPath();
    g.ellipse(w / 2, h / 2, Math.max(0, w / 2 - it.lw / 2), Math.max(0, h / 2 - it.lw / 2), 0, 0, Math.PI * 2);
    g.stroke();
  } else if (it.type === "arrow") {
    const pad = annPad(it), iw = Math.max(0, w - 2 * pad), ih = Math.max(0, h - 2 * pad), hd = annHead(it.lw);
    const a = it.fx ? [pad + iw, 0] : [pad, 0], b = it.fx ? [pad, 0] : [pad + iw, 0];
    a[1] = it.fy ? pad + ih : pad; b[1] = it.fy ? pad : pad + ih;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len > 0.5) {
      const ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len, back = Math.min(len, hd * 0.8);
      g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0] - ux * back, b[1] - uy * back); g.stroke();
      g.beginPath();
      g.moveTo(b[0], b[1]);
      g.lineTo(b[0] - ux * hd + uy * hd * 0.45, b[1] - uy * hd - ux * hd * 0.45);
      g.lineTo(b[0] - ux * hd - uy * hd * 0.45, b[1] - uy * hd + ux * hd * 0.45);
      g.closePath(); g.fill();
    }
  } else if (it.type === "pen") {
    const pad = annPad(it), iw = Math.max(0, w - 2 * pad), ih = Math.max(0, h - 2 * pad);
    const P = it.pts.map(p => [pad + p[0] * iw, pad + p[1] * ih]);
    if (P.length < 2 || (iw < 0.01 && ih < 0.01)) { g.beginPath(); g.arc(P[0][0], P[0][1], it.lw / 2, 0, Math.PI * 2); g.fill(); }
    else {
      g.beginPath(); g.moveTo(P[0][0], P[0][1]);
      for (let i = 1; i < P.length - 1; i++) g.quadraticCurveTo(P[i][0], P[i][1], (P[i][0] + P[i + 1][0]) / 2, (P[i][1] + P[i + 1][1]) / 2);
      g.lineTo(P[P.length - 1][0], P[P.length - 1][1]);
      g.stroke();
    }
  } else if (it.type === "image" || it.type === "sign") {
    const bmp = env.bitmaps.get(it.id);
    if (bmp) { g.imageSmoothingQuality = "high"; g.drawImage(bmp, 0, 0, w, h); }
  } else if (it.type === "mosaic" || it.type === "blur") {
    annEffect(g, it, env.base, env.W, env.H);
  }
  g.restore();
}

function annotator(tool) {
  return (body, incoming) => {
    body.append(toolHead(tool));
    const work = el("div", { class: "work" });
    const results = el("div", { class: "results" });
    const host = el("div", { class: "anhost" });
    const props = el("div", { class: "optgrid" });
    const st = { file: null, bmp: null, W: 0, H: 0, k: 1, items: [], sel: null, undo: [], redo: [], tool: null, last: null };
    const out = { format: "png", quality: 92 };
    const nodes = new Map(), painted = new Map(), bitmaps = new Map();
    let nextId = 1, layer = null, baseCanvas = null, commitTimer = 0;
    const toolBtns = new Map();

    const byId = id => st.items.find(x => x.id === id);
    const snapshot = () => JSON.stringify(st.items);
    const commit = () => {
      clearTimeout(commitTimer); commitTimer = 0;
      const s = snapshot();
      if (s === st.lastSnap) return;
      st.undo.push(st.lastSnap); st.redo = []; st.lastSnap = s;
      if (st.undo.length > 100) st.undo.shift();
    };
    /** For sliders and typing: one undo step for a burst of changes. */
    const commitSoon = () => { clearTimeout(commitTimer); commitTimer = setTimeout(commit, 400); };
    const restore = snap => {
      st.items = JSON.parse(snap); st.lastSnap = snap;
      if (st.sel && !byId(st.sel)) st.sel = null;
      render(); drawProps();
    };
    const history = dir => {
      if (commitTimer) commit();
      const from = dir < 0 ? st.undo : st.redo, to = dir < 0 ? st.redo : st.undo;
      if (!from.length) return;
      to.push(st.lastSnap);
      restore(from.pop());
    };

    // ---------------------------------------------------------------- items on the page
    const env = () => ({ base: st.bmp, W: st.W, H: st.H, bitmaps });
    /** A text item's size follows its text. */
    const measure = x => { const c = textCanvas(x.text || " ", x.size, x.color, 1, x.bold); x.w = c.width; x.h = c.height; };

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
          commit();
        });
        txt.addEventListener("keydown", e => { if (e.key === "Escape") txt.blur(); });
        n.append(txt);
      } else n.append(el("canvas", { class: "anpaint" }));
      n.append(el("span", { class: "ehandle", "data-h": "se" }), el("button", { class: "fx edel", title: t("remove"), onclick: e => { e.stopPropagation(); remove(it.id); } }, icon("x", 12)));
      n.addEventListener("pointerdown", e => {
        if (e.button !== 0 || e.target.closest(".edel")) return;
        const x = byId(it.id);
        if (x.type === "text" && n.querySelector(".etext").isContentEditable) return; // typing: let the caret move
        e.preventDefault();
        e.stopPropagation();
        if (st.tool) setTool(null);
        select(x.id);
        const k = st.k, x0 = x.x, y0 = x.y, w0 = x.w, h0 = x.h, s0 = x.size;
        const resize = e.target.dataset.h === "se";
        dragPointer(e, (dx, dy) => {
          if (resize) {
            if (x.type === "text" || x.type === "image" || x.type === "sign") { // these keep their proportions
              const w = Math.max(8, w0 + dx / k);
              x.w = w; x.h = h0 * w / w0;
              if (x.type === "text") x.size = Math.max(4, s0 * w / w0);
            } else { x.w = Math.max(4, w0 + dx / k); x.h = Math.max(4, h0 + dy / k); }
          } else {
            x.x = Math.max(-x.w * 0.8, Math.min(st.W - x.w * 0.2, x0 + dx / k));
            x.y = Math.max(-x.h * 0.8, Math.min(st.H - x.h * 0.2, y0 + dy / k));
          }
          place(x);
        }, moved => { if (moved) { if (x.type === "text") measure(x); place(x); commit(); drawProps(); } });
      });
      n.addEventListener("dblclick", () => { const x = byId(it.id); if (x.type === "text") editText(x); });
      nodes.set(it.id, n);
      return n;
    };
    const place = x => {
      const n = node(x), k = st.k;
      if (n.parentElement !== layer) layer.append(n);
      Object.assign(n.style, { left: x.x * k + "px", top: x.y * k + "px", width: x.w * k + "px", height: x.h * k + "px" });
      if (x.type === "text") {
        const txt = n.querySelector(".etext");
        Object.assign(txt.style, { fontSize: x.size * k + "px", color: x.color, fontWeight: x.bold ? "700" : "400" });
        if (!txt.isContentEditable && txt.innerText !== x.text) txt.innerText = x.text;
      } else {
        const c = n.querySelector("canvas"), s = k * Math.min(2, window.devicePixelRatio || 1), key = JSON.stringify(x) + "|" + s;
        if (painted.get(x.id) !== key) {
          painted.set(x.id, key);
          c.width = Math.max(1, Math.ceil(x.w * s)); c.height = Math.max(1, Math.ceil(x.h * s));
          const g = c.getContext("2d");
          g.scale(c.width / x.w, c.height / x.h);
          annPaint(g, x, env());
        }
      }
      n.classList.toggle("sel", st.sel === x.id);
    };
    const render = () => {
      const ids = new Set(st.items.map(x => x.id));
      for (const [id, n] of nodes) if (!ids.has(id)) { n.remove(); nodes.delete(id); painted.delete(id); }
      st.items.forEach(place);
      // the stacking order is the order of the list
      const order = st.items.map(x => nodes.get(x.id));
      if (order.some((n, i) => layer.children[i] !== n)) order.forEach(n => layer.append(n));
    };
    const select = id => {
      if (commitTimer) commit();
      st.sel = id;
      st.items.forEach(x => node(x).classList.toggle("sel", x.id === id));
      drawProps();
    };
    const remove = id => { st.items = st.items.filter(x => x.id !== id); if (st.sel === id) st.sel = null; render(); commit(); drawProps(); };
    const editText = x => {
      select(x.id);
      const txt = node(x).querySelector(".etext");
      txt.contentEditable = "true";
      txt.focus();
      const r = document.createRange(); r.selectNodeContents(txt);
      const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    };

    // ---------------------------------------------------------------- adding
    const base = () => ({ id: nextId++ });
    const add = it => { st.items.push(it); st.sel = it.id; render(); return it; };
    const defaults = type => {
      const L0 = st.last;
      if (type === "mosaic" || type === "blur") return { strength: L0.strength };
      return { color: L0.color, lw: L0.lw };
    };
    /** Starts an item at image point (px, py); returns the function that updates it while the pointer moves. */
    const startItem = (type, px, py) => {
      const it = { ...base(), type, x: px, y: py, w: 0, h: 0, ...defaults(type) };
      const W = st.W, H = st.H;
      if (type === "pen") {
        const raw = [[px, py]];
        annSetPen(it, raw);
        add(it);
        return { it, move: (x, y) => { raw.push([x, y]); annSetPen(it, raw); place(it); }, tap: () => place(it) };
      }
      if (type === "arrow") {
        const pad = annPad(it);
        const set = (x, y) => Object.assign(it, { x: Math.min(px, x) - pad, y: Math.min(py, y) - pad, w: Math.abs(x - px) + 2 * pad, h: Math.abs(y - py) + 2 * pad, fx: px > x, fy: py > y });
        set(px, py);
        add(it);
        return { it, move: (x, y) => { set(x, y); place(it); }, tap: () => { set(Math.min(W, px + W * 0.15), py); place(it); } };
      }
      const set = (x, y) => Object.assign(it, { x: Math.min(px, x), y: Math.min(py, y), w: Math.abs(x - px), h: Math.abs(y - py) });
      add(it);
      return { it, move: (x, y) => { set(x, y); place(it); }, tap: () => { set(Math.min(W, px + W * 0.2), Math.min(H, py + H * 0.14)); place(it); } };
    };
    const addText = (px, py) => {
      const x = { ...base(), type: "text", text: L({ zh: "文字", en: "Text" }), size: st.last.size, color: st.last.color, bold: st.last.bold, x: 0, y: 0, w: 0, h: 0 };
      measure(x);
      x.x = px - x.w / 2; x.y = py - x.h / 2;
      add(x);
      commit();
      editText(x);
    };
    /** A picture on the image, centred; a signature a little smaller. */
    const addImage = async (blob, share, type) => {
      let bmp;
      try { bmp = await createImageBitmap(blob, { imageOrientation: "from-image" }); }
      catch (e) { return toast(L({ zh: "打不開這張圖片", en: "Cannot open this image" })); }
      if (!st.file) return;
      const w = Math.min(st.W * share, bmp.width), h = w * bmp.height / bmp.width;
      const it = { ...base(), type: type || "image", x: (st.W - w) / 2, y: (st.H - h) / 2, w, h };
      bitmaps.set(it.id, bmp);
      add(it);
      commit();
      drawProps();
    };
    const pickImage = async () => { const [f] = await pickFiles("image/*", false); if (f) addImage(f, 0.35); };
    const sign = async () => { const b = await signaturePad(); if (b) addImage(b, 0.28, "sign"); };

    const setTool = name => {
      st.tool = name;
      for (const [id, b] of toolBtns) b.classList.toggle("on", id === name);
      if (layer) layer.classList.toggle("armed", !!name);
      if (name && st.sel) { st.sel = null; st.items.forEach(x => node(x).classList.remove("sel")); }
      drawProps();
    };

    // ---------------------------------------------------------------- settings of what is selected (or of the tool picked)
    const drawProps = () => {
      const x = st.sel && byId(st.sel), type = x ? x.type : st.tool;
      props.replaceChildren();
      if (!type) return;
      const color = { key: "color", type: "color", label: { zh: "顏色", en: "Colour" } };
      const schema = type === "text" ? [
        { key: "size", type: "number", label: { zh: "字的大小", en: "Font size" }, min: 4, max: 2000, unit: "px" }, color,
        { key: "bold", type: "check", label: { zh: "粗體", en: "Bold" } }]
        : type === "mosaic" || type === "blur" ? [
          { key: "strength", type: "spectrum", label: { zh: "強度", en: "Strength" }, min: 1, max: 100, marks: [10, 30, 60, 100], ends: [{ zh: "輕微", en: "Light" }, { zh: "強烈", en: "Strong" }] }]
          : ["arrow", "rect", "ellipse", "pen"].includes(type) ? [color, { key: "lw", type: "number", label: { zh: "線的粗細", en: "Stroke width" }, min: 1, max: 500, unit: "px" }] : [];
      if (schema.length) {
        const opts = { ...st.last };
        if (x) for (const s of schema) if (x[s.key] !== undefined) opts[s.key] = x[s.key];
        props.append(optionsPanel(schema, opts, key => {
          st.last[key] = opts[key];
          if (!x) return;
          x[key] = opts[key];
          if (x.type === "text") measure(x);
          place(x);
          commitSoon();
        }));
      }
      if (x) props.append(btn("trash", t("remove"), () => remove(x.id), "ghost small"));
    };

    // ---------------------------------------------------------------- saving
    const save = async () => {
      commit();
      try {
        const mime = out.format === "jpg" ? "image/jpeg" : "image/png", c = el("canvas");
        c.width = st.W; c.height = st.H;
        const g = c.getContext("2d");
        if (mime === "image/jpeg") { g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); }
        g.drawImage(st.bmp, 0, 0);
        const e = env();
        for (const it of st.items) {
          g.save();
          g.translate(it.x, it.y);
          if (it.type === "text") { if (it.text.trim()) g.drawImage(textCanvas(it.text, it.size, it.color, 1, it.bold), 0, 0, it.w, it.h); }
          else annPaint(g, it, e);
          g.restore();
        }
        const blob = await toBlob(c, mime, out.quality / 100);
        showResults(results, [{ name: baseName(st.file.name) + "_annotated." + (out.format === "jpg" ? "jpg" : "png"), blob }]);
        results.scrollIntoView({ behavior: REDUCED ? "auto" : "smooth", block: "nearest" });
      } catch (e) { console.error(e); results.replaceChildren(el("div", { class: "error" }, e.message)); }
    };

    // ---------------------------------------------------------------- the picture
    const fit = () => {
      const w = Math.max(200, host.clientWidth || 600), maxH = Math.max(280, innerHeight * 0.72);
      st.k = Math.min(2, w / st.W, maxH / st.H);
    };
    const layout = () => {
      fit();
      const stage = host.firstElementChild;
      if (!stage) return;
      Object.assign(stage.style, { width: st.W * st.k + "px", height: st.H * st.k + "px" });
      st.items.forEach(place);
    };
    const imagePoint = e => { const r = layer.getBoundingClientRect(); return [(e.clientX - r.left) / st.k, (e.clientY - r.top) / st.k]; };
    const buildStage = () => {
      baseCanvas = el("canvas", { class: "anbase" });
      baseCanvas.width = st.W; baseCanvas.height = st.H;
      baseCanvas.getContext("2d").drawImage(st.bmp, 0, 0);
      layer = el("div", { class: "anlayer" });
      layer.addEventListener("pointerdown", e => {
        if (e.target !== layer || e.button !== 0) return;
        if (document.activeElement && document.activeElement.isContentEditable) document.activeElement.blur();
        const [px, py] = imagePoint(e);
        if (!st.tool) return select(null);
        const type = st.tool;
        e.preventDefault();
        if (type === "text") { setTool(null); return addText(px, py); }
        const d = startItem(type, px, py);
        setTool(null);
        st.sel = d.it.id; // select it while it is drawn
        dragPointer(e, (dx, dy) => d.move(Math.max(0, Math.min(st.W, px + dx / st.k)), Math.max(0, Math.min(st.H, py + dy / st.k))), moved => {
          if (!moved) d.tap();
          commit();
          select(d.it.id);
        });
      });
      const stage = el("div", { class: "anstage" }, baseCanvas, layer);
      host.replaceChildren(stage);
      layout();
    };

    const load = async fs => {
      const f = fs.find(x => accepts(IMG, x));
      if (!f) return;
      let bmp;
      try { bmp = await openImage(f); } catch (e) { return toast(e.message || L({ zh: "打不開這張圖片", en: "Cannot open this image" })); }
      st.file = f; st.bmp = bmp; st.W = bmp.width; st.H = bmp.height;
      st.items = []; st.sel = null; st.undo = []; st.redo = []; st.tool = null; st.lastSnap = snapshot();
      nodes.clear(); painted.clear(); bitmaps.clear();
      const big = Math.max(st.W, st.H);
      // the same settings carry over to the next image, only the first guess depends on its size
      st.last = st.last || { color: "#e0322b", lw: Math.max(2, Math.round(big / 400)), size: Math.max(14, Math.round(big / 32)), bold: false, strength: 50 };
      results.innerHTML = "";
      draw();
    };
    const draw = () => {
      work.innerHTML = "";
      toolBtns.clear();
      if (!st.file) { work.append(dropStage({ accept: IMG, multiple: false, onFiles: load, iconName: "annotate" })); return; }
      const tb = (id, ic, label, fn) => { const b = btn(ic, label, fn, "ghost"); toolBtns.set(id, b); return b; };
      const T0 = (id, ic, label) => tb(id, ic, label, () => setTool(st.tool === id ? null : id));
      work.append(el("div", { class: "split2" },
        el("div", { class: "main-col" }, el("div", { class: "bar" }, el("span", { class: "fileline", title: st.file.name }, icon("file", 16), st.file.name)), results, host),
        el("div", { class: "side note-paper" },
          el("div", { class: "side-title" }, icon("plus", 16), L({ zh: "加上", en: "Add" })),
          el("div", { class: "addrow" },
            T0("arrow", "arrowDiag", L({ zh: "箭頭", en: "Arrow" })),
            T0("rect", "square", L({ zh: "方框", en: "Box" })),
            T0("ellipse", "ellipse", L({ zh: "橢圓", en: "Ellipse" })),
            T0("pen", "scribble", L({ zh: "畫筆", en: "Pen" })),
            T0("text", "text", L({ zh: "文字", en: "Text" })),
            T0("mosaic", "mosaic", L({ zh: "馬賽克", en: "Mosaic" })),
            T0("blur", "blur", L({ zh: "模糊", en: "Blur" })),
            btn("image", L({ zh: "圖片", en: "Image" }), pickImage, "ghost"),
            btn("sign", L({ zh: "簽名", en: "Signature" }), sign, "ghost")),
          props,
          el("div", { class: "addrow" }, btn("undo", null, () => history(-1), "icon"), btn("redo", null, () => history(1), "icon")),
          btn("folder", t("change"), async () => load(await pickFiles(IMG, false)), "ghost"),
          optionsPanel([
            { key: "format", type: "select", label: { zh: "存成", en: "Save as" }, choices: [["png", "PNG"], ["jpg", "JPG"]] },
            { key: "quality", type: "spectrum", label: { zh: "品質", en: "Quality" }, min: 40, max: 100, marks: [70, 85, 92], ends: [{ zh: "檔案小", en: "Smaller" }, { zh: "畫質好", en: "Sharper" }], show: o => o.format === "jpg" },
          ], out),
          btn("download", L({ zh: "存檔", en: "Save" }), save, "primary big"))));
      buildStage();
      setTool(null);
    };

    const keys = e => {
      if (!st.file || !body.isConnected || isTyping(e) || document.querySelector("dialog[open]")) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "z") { e.preventDefault(); history(e.shiftKey ? 1 : -1); return; }
      if (mod && e.key.toLowerCase() === "y") { e.preventDefault(); history(1); return; }
      if (e.key === "Escape") { if (st.tool) setTool(null); else select(null); return; }
      const x = st.sel && byId(st.sel);
      if (!x) return;
      if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); remove(x.id); }
      else if (e.key === "Enter" && x.type === "text") { e.preventDefault(); editText(x); }
      else if (e.key.startsWith("Arrow")) {
        e.preventDefault();
        const d = e.shiftKey ? 10 : 1;
        if (e.key === "ArrowLeft") x.x -= d; if (e.key === "ArrowRight") x.x += d;
        if (e.key === "ArrowUp") x.y -= d; if (e.key === "ArrowDown") x.y += d;
        place(x); commitSoon();
      }
    };
    let resizeTimer = 0;
    const onResize = () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { if (st.file && body.isConnected) layout(); }, 150); };
    window.addEventListener("keydown", keys);
    window.addEventListener("resize", onResize);
    body.append(work);
    // an image opens; pictures dropped or pasted while one is open go onto it
    setPageDrop("image/*,.heic,.heif", fs => {
      if (!st.file) return load(fs);
      fs.filter(f => f.type.startsWith("image/")).forEach(f => addImage(f, 0.35));
    });
    draw();
    if (incoming) load(incoming);
    return () => { window.removeEventListener("keydown", keys); window.removeEventListener("resize", onResize); clearTimeout(commitTimer); clearTimeout(resizeTimer); };
  };
}

M("annotate").mount = annotator(M("annotate"));
