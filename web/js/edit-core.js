// Putting objects on a surface: the shared part of "Edit PDF" and "Annotate image".
// Items are {id, type, x, y, w, h, rot, ...} in the surface's own units (PDF: points on the page as shown, origin
// top left; image: pixels of the original). This file does selection, moving, resizing, rotating, undo / redo,
// the settings panel and drawing an item; each tool only says where the surface is and how to save.
//
// Types: arrow, rect, ellipse, pen, text, image (pictures and stickers), sign, and (images only) mosaic, blur.

const EC_ROTATABLE = ["rect", "ellipse", "text", "image", "sign"];
const EC_KEEP_RATIO = ["text", "image", "sign"];
const ecIsPic = it => it.type === "image" || it.type === "sign";
const ecFont = () => (typeof fontStack === "function" ? fontStack() : EDIT_FONT);

/** Space an item needs around its drawing: half a stroke, and for arrows room for the head. */
const ecHead = lw => Math.max(12, lw * 4);
const ecPad = it => (it.type === "arrow" ? it.lw / 2 + ecHead(it.lw) * 0.55 : it.type === "pen" ? it.lw / 2 : 0);

/** Pen strokes are kept as points (0..1) inside the box; the box follows the points. */
function ecSetPen(it, raw) {
  const xs = raw.map(p => p[0]), ys = raw.map(p => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), pad = ecPad(it);
  const sx = x1 - x0, sy = y1 - y0;
  Object.assign(it, { x: x0 - pad, y: y0 - pad, w: sx + 2 * pad, h: sy + 2 * pad, pts: raw.map(p => [sx ? (p[0] - x0) / sx : 0, sy ? (p[1] - y0) / sy : 0]) });
}

/** Mosaic and blur: the part of the picture under the item, changed. Block size / radius follow the image size. */
function ecEffect(g, it, base, W, H) {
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

/**
 * Draws one item with its top left corner at (0, 0), not rotated, in the item's units. Not for text (a text box is
 * drawn by textCanvas). env: {drawable(it), base, W, H}; base is only needed for mosaic and blur.
 */
function ecPaint(g, it, env) {
  const w = it.w, h = it.h;
  g.save();
  g.lineCap = g.lineJoin = "round";
  g.strokeStyle = g.fillStyle = it.color;
  g.lineWidth = it.lw;
  if (it.type === "rect" || it.type === "ellipse") {
    if (it.fill) {
      g.save();
      g.globalAlpha = (it.fillA == null ? 50 : it.fillA) / 100;
      g.fillStyle = it.fillColor || "#f3d97a";
      g.beginPath();
      if (it.type === "rect") g.rect(0, 0, w, h); else g.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
    if (it.lw > 0) {
      if (it.type === "rect") g.strokeRect(it.lw / 2, it.lw / 2, Math.max(0, w - it.lw), Math.max(0, h - it.lw));
      else {
        g.beginPath();
        g.ellipse(w / 2, h / 2, Math.max(0, w / 2 - it.lw / 2), Math.max(0, h / 2 - it.lw / 2), 0, 0, Math.PI * 2);
        g.stroke();
      }
    }
  } else if (it.type === "arrow") {
    const pad = ecPad(it), iw = Math.max(0, w - 2 * pad), ih = Math.max(0, h - 2 * pad), hd = ecHead(it.lw);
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
    const pad = ecPad(it), iw = Math.max(0, w - 2 * pad), ih = Math.max(0, h - 2 * pad);
    const P = it.pts.map(p => [pad + p[0] * iw, pad + p[1] * ih]);
    if (P.length < 2 || (iw < 0.01 && ih < 0.01)) { g.beginPath(); g.arc(P[0][0], P[0][1], it.lw / 2, 0, Math.PI * 2); g.fill(); }
    else {
      g.beginPath(); g.moveTo(P[0][0], P[0][1]);
      for (let i = 1; i < P.length - 1; i++) g.quadraticCurveTo(P[i][0], P[i][1], (P[i][0] + P[i + 1][0]) / 2, (P[i][1] + P[i + 1][1]) / 2);
      g.lineTo(P[P.length - 1][0], P[P.length - 1][1]);
      g.stroke();
    }
  } else if (ecIsPic(it)) {
    const d = env.drawable(it);
    if (d) { g.imageSmoothingQuality = "high"; g.drawImage(d, 0, 0, w, h); }
  } else if (it.type === "mosaic" || it.type === "blur") {
    ecEffect(g, it, env.base, env.W, env.H);
  }
  g.restore();
}

/**
 * The object editor of one tool.
 * cfg: {
 *   unit: "pt" | "px", maxSize,
 *   surfaceOf(item) -> {layer, k, W, H, i?}   where an item lives: its layer element, CSS pixels per unit, size in units
 *                                              (i: the page number, kept in item.page)
 *   defaultSurface() -> surface | null        where new things go
 *   env() -> {base, W, H}                     for mosaic / blur (image tool only)
 *   effects: bool                             offer mosaic and blur
 *   textTool: bool                            the text button arms a tool (click where) instead of adding at once
 *   active() -> bool,                         whether keys apply
 *   last: {size, color, bold, lw, strength, fill, fillColor, fillA}   what the next item starts with
 * }
 */
/** The lock (keep a tool picked after drawing): shared by the editors, for this visit only (a reload turns it off). */
let EC_LOCK = false;
localStorage.removeItem("yatb.ec.lock"); // an earlier version kept it

function editCore(cfg) {
  const st = { items: [], sel: null, undo: [], redo: [], tool: null, last: cfg.last, lastSnap: "[]", get lock() { return EC_LOCK; }, set lock(v) { EC_LOCK = v; } };
  const nodes = new Map(), painted = new Map(), blobs = new Map(), drawables = new Map(), dkeys = new Map(), pending = new Map();
  const layers = new Set(), toolBtns = new Map();
  const props = el("div", { class: "optgrid" });
  let nextId = 1, commitTimer = 0;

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

  // ---------------------------------------------------------------- pictures of image items (kept out of the undo snapshots)
  const dkeyOf = it => (it.svg ? it.svg + "|" + it.color : it.emoji ? "e" + it.emoji : "b");
  /** The picture of an image item if it is ready; otherwise starts making it (the item is drawn again then). */
  const drawable = it => {
    if (drawables.has(it.id) && dkeys.get(it.id) === dkeyOf(it)) return drawables.get(it.id);
    load(it).catch(() => {});
    return null;
  };
  const load = it => {
    const key = dkeyOf(it), pk = it.id + "|" + key;
    if (drawables.has(it.id) && dkeys.get(it.id) === key) return Promise.resolve(drawables.get(it.id));
    if (pending.has(pk)) return pending.get(pk);
    const p = (async () => {
      const d = await specDrawable(it.svg ? { svg: it.svg, color: it.color } : it.emoji ? { emoji: it.emoji } : { blob: blobs.get(it.id) });
      drawables.set(it.id, d); dkeys.set(it.id, key);
      pending.delete(pk);
      const x = byId(it.id);
      if (x) { painted.delete(it.id); place(x); }
      return d;
    })();
    pending.set(pk, p);
    return p;
  };
  const env = () => ({ ...(cfg.env ? cfg.env() : {}), drawable });
  /** Waits until every picture is ready (before saving). */
  const ready = () => Promise.all(st.items.filter(ecIsPic).map(load));

  // ---------------------------------------------------------------- items on the surface
  /** A text item's size follows its text. */
  const measure = x => { const c = textCanvas(x.text || " ", x.size, x.color, 1, x.bold); x.w = c.width; x.h = c.height; };

  const node = it => {
    if (nodes.has(it.id)) return nodes.get(it.id);
    const n = el("div", { class: "eitem " + it.type + (EC_ROTATABLE.includes(it.type) ? " rotable" : ""), tabindex: -1 });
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
    n.append(el("span", { class: "ehandle", "data-h": "se" }), el("span", { class: "erot", "data-h": "rot", title: L({ zh: "拖曳旋轉（Shift：15° 一格）", en: "Drag to rotate (Shift: 15° steps)" }) }),
      el("button", { class: "fx edel", title: t("remove"), onclick: e => { e.stopPropagation(); remove(it.id); } }, icon("x", 12)));
    n.addEventListener("pointerdown", e => {
      if (e.button !== 0 || e.target.closest(".edel")) return;
      const x = byId(it.id);
      if (x.type === "text" && n.querySelector(".etext").isContentEditable) return; // typing: let the caret move
      e.preventDefault();
      e.stopPropagation();
      if (st.tool) setTool(null);
      select(x.id);
      const sf = cfg.surfaceOf(x), k = sf.k, x0 = x.x, y0 = x.y, w0 = x.w, h0 = x.h, s0 = x.size, h = e.target.dataset.h;
      if (h === "rot") {
        const r = n.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        const a0 = Math.atan2(e.clientY - cy, e.clientX - cx), rot0 = x.rot || 0;
        dragPointer(e, (dx, dy, ev) => {
          let deg = rot0 + (Math.atan2(ev.clientY - cy, ev.clientX - cx) - a0) * 180 / Math.PI;
          if (ev.shiftKey) deg = Math.round(deg / 15) * 15;
          x.rot = Math.round((((deg % 360) + 540) % 360 - 180) * 10) / 10;
          place(x);
        }, moved => { if (moved) { commit(); drawProps(); } });
        return;
      }
      const th = (x.rot || 0) * Math.PI / 180, cs = Math.cos(th), sn = Math.sin(th);
      dragPointer(e, (dx, dy) => {
        if (h === "se") {
          const lx = (dx * cs + dy * sn) / k, ly = (-dx * sn + dy * cs) / k; // the pointer's move along the item's own sides
          let w, hh;
          if (EC_KEEP_RATIO.includes(x.type)) { w = Math.max(8, w0 + lx); hh = h0 * w / w0; if (x.type === "text") x.size = Math.max(4, s0 * w / w0); }
          else { w = Math.max(4, w0 + lx); hh = Math.max(4, h0 + ly); }
          // the top left corner stays where it is on the surface, also when the item is turned
          const c0 = [x0 + w0 / 2, y0 + h0 / 2];
          const tl = [c0[0] - w0 / 2 * cs + h0 / 2 * sn, c0[1] - w0 / 2 * sn - h0 / 2 * cs];
          const c1 = [tl[0] + w / 2 * cs - hh / 2 * sn, tl[1] + w / 2 * sn + hh / 2 * cs];
          Object.assign(x, { w, h: hh, x: c1[0] - w / 2, y: c1[1] - hh / 2 });
        } else {
          x.x = Math.max(-x.w * 0.8, Math.min(sf.W - x.w * 0.2, x0 + dx / k));
          x.y = Math.max(-x.h * 0.8, Math.min(sf.H - x.h * 0.2, y0 + dy / k));
        }
        place(x);
      }, moved => { if (moved) { if (x.type === "text") measure(x); place(x); commit(); drawProps(); } });
    });
    n.addEventListener("dblclick", () => { const x = byId(it.id); if (x.type === "text") editText(x); });
    n.addEventListener("contextmenu", e => {
      e.preventDefault();
      const x = byId(it.id);
      if (!x) return;
      select(x.id);
      contextMenu(e.clientX, e.clientY, [
        EC_ROTATABLE.includes(x.type) && { icon: "rotateCcw", label: L({ zh: "取消旋轉", en: "Reset rotation" }), fn: () => { x.rot = 0; place(x); commit(); drawProps(); } },
        { icon: "trash", label: t("remove"), fn: () => remove(x.id) },
      ]);
    });
    nodes.set(it.id, n);
    return n;
  };
  const place = x => {
    const sf = cfg.surfaceOf(x);
    if (!sf || !sf.layer) return;
    const n = node(x), k = sf.k;
    if (n.parentElement !== sf.layer) sf.layer.append(n);
    Object.assign(n.style, { left: x.x * k + "px", top: x.y * k + "px", width: x.w * k + "px", height: x.h * k + "px", transform: x.rot ? `rotate(${x.rot}deg)` : "" });
    if (x.type === "text") {
      const txt = n.querySelector(".etext");
      Object.assign(txt.style, { fontSize: x.size * k + "px", color: x.color, fontWeight: x.bold ? "700" : "400", fontFamily: ecFont() });
      if (!txt.isContentEditable && txt.innerText !== x.text) txt.innerText = x.text;
    } else {
      const c = n.querySelector("canvas"), s = k * Math.min(2, window.devicePixelRatio || 1);
      // moving and turning do not change the drawing (mosaic and blur look at what is under them)
      const key = JSON.stringify({ ...x, x: x.type === "mosaic" || x.type === "blur" ? x.x : 0, y: x.type === "mosaic" || x.type === "blur" ? x.y : 0, rot: 0 }) + "|" + s + "|" + (ecIsPic(x) && !!drawable(x));
      if (painted.get(x.id) !== key) {
        painted.set(x.id, key);
        c.width = Math.max(1, Math.ceil(x.w * s)); c.height = Math.max(1, Math.ceil(x.h * s));
        const g = c.getContext("2d");
        g.scale(c.width / x.w, c.height / x.h);
        ecPaint(g, x, env());
      }
    }
    n.classList.toggle("sel", st.sel === x.id);
  };
  const render = () => {
    const ids = new Set(st.items.map(x => x.id));
    for (const [id, n] of nodes) if (!ids.has(id)) { n.remove(); nodes.delete(id); painted.delete(id); }
    st.items.forEach(place);
    // the stacking order is the order of the list, on each layer
    const perLayer = new Map();
    for (const x of st.items) { const sf = cfg.surfaceOf(x); if (sf && sf.layer && nodes.has(x.id)) { if (!perLayer.has(sf.layer)) perLayer.set(sf.layer, []); perLayer.get(sf.layer).push(nodes.get(x.id)); } }
    for (const [layer, order] of perLayer) {
      const now = [...layer.children].filter(c => c.classList.contains("eitem"));
      if (order.some((n, i) => now[i] !== n)) order.forEach(n => layer.append(n));
    }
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
  const add = (it, sf) => { if (sf.i !== undefined) it.page = sf.i; st.items.push(it); st.sel = it.id; render(); return it; };
  const defaults = type => {
    const L0 = st.last;
    if (type === "mosaic" || type === "blur") return { strength: L0.strength };
    if (type === "rect" || type === "ellipse") return { color: L0.color, lw: L0.lw, fill: !!L0.fill, fillColor: L0.fillColor, fillA: L0.fillA, rot: 0 };
    return { color: L0.color, lw: L0.lw };
  };
  /** Starts a shape at point (px, py) of a surface; returns the function that updates it while the pointer moves. */
  const startItem = (sf, type, px, py) => {
    // Shift: squares and circles; arrows in steps of 45°
    const square = (x, y, ev) => {
      if (!ev || !ev.shiftKey) return [x, y];
      const s = Math.max(Math.abs(x - px), Math.abs(y - py));
      return [px + Math.sign(x - px || 1) * s, py + Math.sign(y - py || 1) * s];
    };
    const snap = (x, y, ev) => {
      if (!ev || !ev.shiftKey) return [x, y];
      const a = Math.round(Math.atan2(y - py, x - px) / (Math.PI / 4)) * (Math.PI / 4), r = Math.hypot(x - px, y - py);
      return [px + Math.cos(a) * r, py + Math.sin(a) * r];
    };
    const it = { id: nextId++, type, x: px, y: py, w: 0, h: 0, ...defaults(type) };
    const W = sf.W, H = sf.H;
    if (type === "pen") {
      const raw = [[px, py]];
      ecSetPen(it, raw);
      add(it, sf);
      return { it, move: (x, y) => { raw.push([x, y]); ecSetPen(it, raw); place(it); }, tap: () => place(it) };
    }
    if (type === "arrow") {
      const pad = ecPad(it);
      const set = (x, y) => Object.assign(it, { x: Math.min(px, x) - pad, y: Math.min(py, y) - pad, w: Math.abs(x - px) + 2 * pad, h: Math.abs(y - py) + 2 * pad, fx: px > x, fy: py > y });
      set(px, py);
      add(it, sf);
      return { it, move: (x, y, ev) => { set(...snap(x, y, ev)); place(it); }, tap: () => { set(Math.min(W, px + W * 0.15), py); place(it); } };
    }
    const set = (x, y) => Object.assign(it, { x: Math.min(px, x), y: Math.min(py, y), w: Math.abs(x - px), h: Math.abs(y - py) });
    add(it, sf);
    return { it, move: (x, y, ev) => { set(...square(x, y, ev)); place(it); }, tap: () => { set(Math.min(W, px + W * 0.2), Math.min(H, py + H * 0.14)); place(it); } };
  };
  /** Text: at a point (its centre, or its left middle with `left`), or in the middle of the surface. */
  const addText = (sf, at, left) => {
    sf = sf || cfg.defaultSurface();
    if (!sf) return;
    const x = { id: nextId++, type: "text", text: L({ zh: "文字", en: "Text" }), size: st.last.size, color: st.last.color, bold: st.last.bold, x: 0, y: 0, w: 0, h: 0, rot: 0 };
    measure(x);
    const [px, py] = at || [sf.W / 2, sf.H / 2];
    x.x = left ? px : px - x.w / 2; x.y = py - x.h / 2;
    add(x, sf);
    commit();
    editText(x);
  };
  /** A picture (or sticker) in the middle of the surface, `share` of its width at most. */
  const addPicture = async (blob, share, type, extra) => {
    let d;
    try { d = await blobDrawable(blob); }
    catch (e) { return toast(L({ zh: "打不開這張圖片", en: "Cannot open this image" })); }
    const sf = cfg.defaultSurface();
    if (!sf) return;
    const nw = d.naturalWidth || d.width, nh = d.naturalHeight || d.height;
    const w = Math.min(sf.W * share, nw), h = w * nh / nw;
    const it = { id: nextId++, type: type || "image", x: (sf.W - w) / 2, y: (sf.H - h) / 2, w, h, rot: 0, ...extra };
    blobs.set(it.id, blob); drawables.set(it.id, d); dkeys.set(it.id, "b");
    add(it, sf);
    commit();
    drawProps();
  };
  const pickImage = async () => { const [f] = await pickFiles("image/*", false); if (f) addPicture(f, 0.35); };
  const sign = async () => { const b = await signaturePad(); if (b) addPicture(b, 0.28, "sign"); };
  const addSticker = async () => {
    const spec = await stickerPicker();
    if (!spec) return;
    if (spec.blob) return addPicture(spec.blob, 0.25, "image", { sticker: true });
    const sf = cfg.defaultSurface();
    if (!sf) return;
    const ar = spec.emoji ? 1 : spec.w / spec.h, w = Math.min(sf.W * (ar > 1.5 ? 0.32 : 0.2), sf.H * 0.3 * ar), h = w / ar;
    const it = { id: nextId++, type: "image", sticker: true, x: (sf.W - w) / 2, y: (sf.H - h) / 2, w, h, rot: 0, ...(spec.emoji ? { emoji: spec.emoji } : { svg: spec.svg, color: spec.color }) };
    add(it, sf);
    commit();
    drawProps();
  };

  const setTool = name => {
    st.tool = name;
    for (const [id, b] of toolBtns) b.classList.toggle("on", id === name);
    for (const l of layers) { if (!l.isConnected) layers.delete(l); else l.classList.toggle("armed", !!name); }
    if (name && st.sel) { st.sel = null; st.items.forEach(x => node(x).classList.remove("sel")); }
    drawProps();
  };
  /** Makes a surface react to clicks: draws the armed tool's shape, or clears the selection. */
  const hook = sf => {
    layers.add(sf.layer);
    sf.layer.classList.toggle("armed", !!st.tool);
    sf.layer.addEventListener("pointerdown", e => {
      if (e.target !== sf.layer || e.button !== 0) return;
      if (document.activeElement && document.activeElement.isContentEditable) document.activeElement.blur();
      const r = sf.layer.getBoundingClientRect(), px = (e.clientX - r.left) / sf.k, py = (e.clientY - r.top) / sf.k;
      if (!st.tool) return select(null);
      const type = st.tool;
      e.preventDefault();
      // the pen stays picked; other tools only with the lock on
      const keep = type === "pen" || st.lock;
      if (type === "text") { if (!keep) setTool(null); return addText(sf, [px, py]); }
      const d = startItem(sf, type, px, py);
      if (!keep) { setTool(null); st.sel = d.it.id; } // select it while it is drawn
      else st.sel = null;
      const clamp = (v, max) => Math.max(0, Math.min(max, v));
      dragPointer(e, (dx, dy, ev) => d.move(clamp(px + dx / sf.k, sf.W), clamp(py + dy / sf.k, sf.H), ev), moved => {
        if (!moved) d.tap();
        commit();
        if (keep) { st.sel = null; node(d.it).classList.remove("sel"); }
        else select(d.it.id);
      });
    });
  };

  // ---------------------------------------------------------------- settings of what is selected (or of the tool picked)
  const drawProps = () => {
    const x = st.sel && byId(st.sel), type = x ? x.type : st.tool;
    props.replaceChildren();
    if (!type) return;
    const color = { key: "color", type: "color", label: { zh: "顏色", en: "Colour" } };
    const lw = { key: "lw", type: "number", label: { zh: "線的粗細", en: "Stroke width" }, min: 1, max: 500, unit: cfg.unit };
    const rot = { key: "rot", type: "number", label: { zh: "旋轉", en: "Rotation" }, min: -360, max: 360, unit: "°" };
    let schema = [];
    if (type === "text") schema = [{ key: "size", type: "number", label: { zh: "字的大小", en: "Font size" }, min: 4, max: cfg.maxSize || 2000, unit: cfg.unit }, color, { key: "bold", type: "check", label: { zh: "粗體", en: "Bold" } }];
    else if (type === "mosaic" || type === "blur") schema = [{ key: "strength", type: "spectrum", label: { zh: "強度", en: "Strength" }, min: 1, max: 100, marks: [10, 30, 60, 100], ends: [{ zh: "輕微", en: "Light" }, { zh: "強烈", en: "Strong" }] }];
    else if (type === "rect" || type === "ellipse") schema = [
      { ...color, label: { zh: "線的顏色", en: "Line colour" } }, { ...lw, min: 0, zero: { zh: "無", en: "None" } },
      { key: "fill", type: "check", label: { zh: "填色", en: "Fill" } },
      { key: "fillColor", type: "color", label: { zh: "填色的顏色", en: "Fill colour" }, show: o => o.fill },
      { key: "fillA", type: "spectrum", alpha: o => o.fillColor, label: { zh: "填色不透明度", en: "Fill opacity" }, min: 5, max: 100, marks: [25, 50, 75, 100], ends: [{ zh: "透明", en: "Clear" }, { zh: "不透明", en: "Solid" }], show: o => o.fill }];
    else if (type === "arrow" || type === "pen") schema = [color, lw];
    else if (x && x.svg) schema = [color];
    if (x && EC_ROTATABLE.includes(type)) schema.push(rot);
    if (schema.length) {
      const opts = { ...st.last };
      if (x) for (const s of schema) if (x[s.key] !== undefined) opts[s.key] = x[s.key];
      if (x && x.rot === undefined) opts.rot = 0;
      props.append(optionsPanel(schema, opts, key => {
        if (!(x && ecIsPic(x)) && key !== "rot") st.last[key] = opts[key];
        if (!x) return;
        x[key] = opts[key];
        if (x.type === "text") measure(x);
        place(x);
        commitSoon();
      }));
    }
    if (x) props.append(btn("trash", t("remove"), () => remove(x.id), "ghost small"));
  };

  // ---------------------------------------------------------------- buttons and keys
  /** The "add" buttons: shapes and text (armed tools), pictures, signature, stickers. */
  const addRow = () => {
    const T0 = (id, ic, label) => {
      const b = btn(ic, label, () => (id === "text" && !cfg.textTool ? addText() : setTool(st.tool === id ? null : id)), "ghost");
      toolBtns.set(id, b);
      return b;
    };
    toolBtns.clear();
    return el("div", { class: "addrow" },
      T0("arrow", "arrowDiag", L({ zh: "箭頭", en: "Arrow" })),
      T0("rect", "square", L({ zh: "方框", en: "Box" })),
      T0("ellipse", "ellipse", L({ zh: "橢圓", en: "Ellipse" })),
      T0("pen", "scribble", L({ zh: "畫筆", en: "Pen" })),
      T0("text", "text", L({ zh: "文字", en: "Text" })),
      cfg.effects ? T0("mosaic", "mosaic", L({ zh: "馬賽克", en: "Mosaic" })) : null,
      cfg.effects ? T0("blur", "blur", L({ zh: "模糊", en: "Blur" })) : null,
      lockBtn(),
      btn("image", L({ zh: "圖片", en: "Image" }), pickImage, "ghost"),
      btn("sign", L({ zh: "簽名", en: "Signature" }), sign, "ghost"),
      btn("sticker", L({ zh: "貼圖", en: "Sticker" }), addSticker, "ghost"));
  };
  /** The lock: on, a tool stays picked after drawing (the pen always does). */
  const lockBtn = () => {
    const b = el("button", { type: "button", class: "btn icon eclock" + (st.lock ? " on" : ""), onclick: () => {
      st.lock = !st.lock;
      b.classList.toggle("on", st.lock);
      b.replaceChildren(icon(st.lock ? "lock" : "unlock"));
      b.title = lockTitle();
    } }, icon(st.lock ? "lock" : "unlock"));
    const lockTitle = () => st.lock ? L({ zh: "鎖住：畫完保持同一個工具", en: "Locked: the tool stays after drawing" }) : L({ zh: "畫完回到選取（按一下鎖住）", en: "Back to selecting after drawing (click to lock)" });
    b.title = lockTitle();
    return b;
  };
  const historyRow = () => el("div", { class: "addrow" }, btn("undo", null, () => history(-1), "icon"), btn("redo", null, () => history(1), "icon"));

  const keys = e => {
    if (!cfg.active() || isTyping(e) || document.querySelector("dialog[open]")) return;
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
  window.addEventListener("keydown", keys);
  const outside = e => {
    if (!st.tool || !cfg.active()) return;
    const tg = e.target;
    if (!(tg instanceof Element) || tg.closest(".anlayer, .pglayer, .side, .cpop, dialog, .menu")) return;
    setTool(null);
  };
  document.addEventListener("pointerdown", outside, true);

  // ---------------------------------------------------------------- saving
  /** Draws an item (turned about its centre) on a canvas in the item's units. Call `ready()` first. */
  const drawItem = (g, it) => {
    g.save();
    g.translate(it.x + it.w / 2, it.y + it.h / 2);
    if (it.rot) g.rotate(it.rot * Math.PI / 180);
    g.translate(-it.w / 2, -it.h / 2);
    if (it.type === "text") { if (it.text.trim()) g.drawImage(textCanvas(it.text, it.size, it.color, 1, it.bold), 0, 0, it.w, it.h); }
    else ecPaint(g, it, env());
    g.restore();
  };
  /**
   * An item as a picture for a PDF (not turned; the PDF turns it): {canvas, jpeg}. Shapes are drawn at up to 6
   * pixels per point, the same drawing as on screen.
   */
  const raster = async it => {
    if (it.type === "text") return { canvas: textCanvas(it.text, it.size, it.color, 6, it.bold) };
    if (ecIsPic(it)) {
      const d = it.emoji ? emojiCanvas(it.emoji, 512) : await load(it), nw = d.naturalWidth || d.width, nh = d.naturalHeight || d.height;
      const photo = !it.svg && !it.emoji, jpeg = photo && /jpe?g/i.test((blobs.get(it.id) || {}).type || "");
      const s = photo ? Math.min(1, 2400 / Math.max(nw, nh)) : Math.min(6, 2400 / Math.max(it.w, it.h));
      const cw = photo ? nw * s : it.w * s, ch = photo ? nh * s : it.h * s;
      return { canvas: drawScaled(d, 0, 0, nw, nh, cw, ch, jpeg ? "image/jpeg" : "image/png"), jpeg };
    }
    const s = Math.min(6, 4000 / Math.max(it.w, it.h)), c = el("canvas");
    c.width = Math.max(1, Math.ceil(it.w * s)); c.height = Math.max(1, Math.ceil(it.h * s));
    const g = c.getContext("2d");
    g.scale(c.width / it.w, c.height / it.h);
    ecPaint(g, it, env());
    return { canvas: c };
  };

  /** A new file: everything starts again. */
  const reset = () => {
    clearTimeout(commitTimer); commitTimer = 0;
    st.items = []; st.sel = null; st.undo = []; st.redo = []; st.tool = null; st.lastSnap = snapshot();
    nodes.clear(); painted.clear(); blobs.clear(); drawables.clear(); dkeys.clear(); pending.clear(); layers.clear();
  };
  /** The surfaces were made again (new window size, new picture): put every item back on them. */
  const relayout = () => { nodes.clear(); painted.clear(); layers.clear(); render(); drawProps(); };
  const dispose = () => { window.removeEventListener("keydown", keys); document.removeEventListener("pointerdown", outside, true); clearTimeout(commitTimer); };

  return { st, props, byId, commit, commitSoon, select, remove, render, place, history, setTool, hook, addText, addPicture, addSticker, editText,
    addRow, historyRow, drawProps, ready, drawItem, raster, reset, relayout, dispose, env };
}
