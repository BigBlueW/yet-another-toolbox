// Two image tools that run in the browser: cutting one picture into tiles (carousels, grids) and laying photos out on
// a print (ID photos on 4x6 and so on).

IMAGE_TOOLS.splice(IMAGE_TOOLS.findIndex(x => x.id === "collage") + 1, 0,
  { id: "imgsplit", icon: "tiles", accept: IMG, title: { zh: "切圖", en: "Split image" }, brief: { zh: "一張圖切成幾格（輪播、九宮格）", en: "One picture cut into tiles (carousel, grid)" },
    desc: { zh: "選格數和每格的形狀，拖框選要用的範圍。", en: "Pick the tiles and their shape, then drag the frame over the part to use." } },
  { id: "photosheet", icon: "idphoto", accept: IMG, title: { zh: "相片排版", en: "Photo sheet" }, brief: { zh: "證件照、相片排在 4×6 等相紙上列印", en: "ID photos and pictures laid out on a 4×6 or other print" },
    desc: { zh: "選相紙和照片尺寸，自動排滿；點照片可以裁切，也可以自己拖動位置。", en: "Pick the paper and the photo size; it fills the sheet. Click a photo to crop it, or drag photos where you want them." } });

// ---------------------------------------------------------------- split image

/** Tile shapes: the picture's own (split evenly) or a fixed ratio. */
const TILE_SHAPES = [{ id: "free", dash: true, label: { zh: "依圖片", en: "As the picture" } }, "-",
  ...[[1, 1], [4, 5], [3, 4], [9, 16], [16, 9]].map(([w, h]) => ({ id: w + ":" + h, w, h, label: w + ":" + h }))];
const SPLIT_LAYOUTS = [["1x2", "1 × 2"], ["1x3", "1 × 3"], ["1x4", "1 × 4"], ["2x2", "2 × 2"], ["2x3", "2 × 3"], ["3x3", "3 × 3"], ["custom", { zh: "自訂", en: "Custom" }]];

/** Columns and rows of the chosen layout ("1x3" is one row of three). */
function splitGrid(o) {
  if (o.layout !== "custom") { const [r, c] = o.layout.split("x").map(Number); return [c, r]; }
  return [Math.round(clampNum(o.cols, 1, 20, 3)), Math.round(clampNum(o.rows, 1, 20, 1))];
}
/** Width / height of the whole cut-out (null: the picture as it is). */
function splitRatio(o) {
  const [cols, rows] = splitGrid(o);
  const s = TILE_SHAPES.find(x => x !== "-" && x.id === o.tile) || ratioPreset(o.tile);
  return !s || s.dash ? null : (s.w / s.h) * cols / rows;
}

M("imgsplit").mount = simpleTool(M("imgsplit"), {
  accept: IMG, multiple: false, stageIcon: "tiles", runLabel: { zh: "切圖", en: "Split" },
  defaults: { layout: "1x3", cols: 3, rows: 1, tile: "4:5", order: "post", format: "jpg", quality: 92 },
  schema: [
    { key: "layout", type: "select", dropdown: true, label: { zh: "格數（列 × 欄）", en: "Tiles (rows × columns)" }, choices: SPLIT_LAYOUTS },
    { key: "cols", keys: ["rows", "cols"], type: "pair", min: 1, max: 20, label: { zh: "列 × 欄", en: "Rows × columns" }, show: o => o.layout === "custom" },
    { key: "tile", type: "ratio", list: TILE_SHAPES, label: { zh: "每格的形狀", en: "Tile shape" } },
    { key: "order", type: "select", label: { zh: "編號", en: "Numbering" }, choices: [["post", { zh: "發文順序（右下是 1）", en: "Posting order (bottom right is 1)" }], ["read", { zh: "從左上開始", en: "From the top left" }]], show: o => splitGrid(o)[1] > 1 },
    { key: "format", type: "select", label: { zh: "存成", en: "Save as" }, choices: [["jpg", "JPG"], ["png", "PNG"]] },
    { key: "quality", type: "spectrum", label: { zh: "品質", en: "Quality" }, min: 60, max: 100, marks: [80, 90, 95], ends: [{ zh: "檔案小", en: "Smaller" }, { zh: "清楚", en: "Sharper" }], show: o => o.format === "jpg" },
  ],
  preview: async (files, o) => {
    const f = files[0], bmp = await openImage(f), q = splitRatio(o) || bmp.width / bmp.height, grid = splitGrid(o);
    const box = cropBox(bmp, { ratio: q, rect: cropOf(f, q), grid, size: Math.min(560, innerWidth - 60), onChange: r => { f._crop = { ...r, q }; info(); } });
    if (!cropOf(f, q)) f._crop = { ...box.rect(), q };
    const count = el("div", { class: "count" });
    const info = () => { const r = f._crop; count.textContent = `${grid[0] * grid[1]} × ${Math.round(r.w / grid[0])} × ${Math.round(r.h / grid[1])} px`; };
    info();
    return el("div", { class: "pvwrap" }, box, count);
  },
  async run(files, o, progress) {
    const f = files[0], bmp = await openImage(f), q = splitRatio(o) || bmp.width / bmp.height, [cols, rows] = splitGrid(o);
    let r = cropOf(f, q);
    if (!r) { let w = bmp.width, h = w / q; if (h > bmp.height) { h = bmp.height; w = h * q; } r = { x: (bmp.width - w) / 2, y: (bmp.height - h) / 2, w, h }; }
    const tw = r.w / cols, th = r.h / rows, n = cols * rows, jpg = o.format === "jpg", outs = [];
    const digits = String(n).length;
    for (let i = 0; i < n; i++) {
      const row = Math.floor(i / cols), col = i % cols;
      const c = drawScaled(bmp, r.x + col * tw, r.y + row * th, tw, th, Math.round(tw), Math.round(th), jpg ? "image/jpeg" : "image/png");
      // posting order: a grid of posts fills from the top left with the newest, so the bottom right goes up first
      const num = o.order === "post" && rows > 1 ? n - i : i + 1;
      outs.push({ name: `${baseName(f.name)}_${String(num).padStart(Math.max(2, digits), "0")}.${jpg ? "jpg" : "png"}`, blob: await toBlob(c, jpg ? "image/jpeg" : "image/png", clampNum(o.quality, 1, 100, 92) / 100) });
      progress((i + 1) / n);
    }
    return outs.sort((a, b) => a.name.localeCompare(b.name));
  },
});

// ---------------------------------------------------------------- photo sheet

const SHEET_PAPERS = ["in4x6", "in3x5", "in5x7", "a4p", "ltp"];
const SHEET_SIZES = ["id1", "id2", "us2", "in3x5", "in4x6", "in5x7"];
/** A preset (or own size) in millimetres as [w, h]; null when it is not a physical size. */
const mmOf = id => { const r = ratioPreset(id); return r && r.mm ? [r.w, r.h] : null; };

/**
 * Where the photos go on a sheet W x H (mm): fixed copies first, then photos set to "fill" take turns until the sheet is
 * full. Rows from the top left, the whole block centred. photos: [{w, h, copies}] (copies 0 = fill). Returns [{p, x, y, w, h}].
 */
function sheetLayout(W, H, photos, margin, gap) {
  const pack = list => {
    const out = [];
    let x = margin, y = margin, rowH = 0;
    for (const c of list) {
      if (x + c.w > W - margin + 1e-6 && x > margin) { x = margin; y += rowH + gap; rowH = 0; }
      if (x + c.w > W - margin + 1e-6 || y + c.h > H - margin + 1e-6) return null;
      out.push({ ...c, x, y });
      x += c.w + gap; rowH = Math.max(rowH, c.h);
    }
    return out;
  };
  const cells = [];
  photos.forEach((ph, p) => { for (let i = 0; i < ph.copies; i++) cells.push({ p, w: ph.w, h: ph.h }); });
  let best = pack(cells) || [];
  if (cells.length && best.length < cells.length) { // too many fixed copies: as many as fit
    for (let n = cells.length - 1; n >= 0; n--) { const t = pack(cells.slice(0, n)); if (t) { best = t; break; } }
  } else {
    const fill = photos.map((ph, p) => (ph.copies ? -1 : p)).filter(p => p >= 0);
    for (let i = 0; fill.length && i < 400; i++) {
      const p = fill[i % fill.length], t = pack([...cells, { p, w: photos[p].w, h: photos[p].h }]);
      if (!t) break;
      cells.push({ p, w: photos[p].w, h: photos[p].h }); best = t;
    }
  }
  if (!best.length) return [];
  // centre the block on the sheet
  const x1 = Math.max(...best.map(c => c.x + c.w)), y1 = Math.max(...best.map(c => c.y + c.h));
  const dx = (W - x1 - margin) / 2, dy = (H - y1 - margin) / 2;
  return best.map(c => ({ ...c, x: c.x + dx, y: c.y + dy }));
}

M("photosheet").mount = (body, incoming) => {
  const tool = M("photosheet");
  body.append(toolHead(tool));
  const opts = Prefs.get("photosheet", { paper: "in4x6", orient: "auto", size: "id2", margin: 3, gap: 2, cut: true, format: "jpg" });
  opts.free = false; // free layout is for this visit only
  const keep = () => Prefs.set("photosheet", Object.fromEntries(Object.entries(opts).filter(([k]) => k !== "free")));
  const st = { photos: [], cells: [], moved: null, W: 0, H: 0 };   // photo: {file, bmp, size, copies, crop, thumb}
  const work = el("div", { class: "work" }), results = el("div", { class: "results" });
  const sheetBox = el("div", { class: "ps-sheetbox" }), listBox = el("div", { class: "ps-list" }), countLbl = el("span", { class: "count" });

  const centred = (bmp, q) => { let w = bmp.width, h = w / q; if (h > bmp.height) { h = bmp.height; w = h * q; } return { x: (bmp.width - w) / 2, y: (bmp.height - h) / 2, w, h }; };
  const sizeOf = ph => mmOf(ph.size) || mmOf("id2");
  /** The part of the photo used: picked in the crop dialog, or the largest part in the middle at the photo size's shape. */
  const cropFor = ph => { const [w, h] = sizeOf(ph), q = w / h; return ph.crop && Math.abs(ph.cropQ - q) < 1e-3 ? ph.crop : centred(ph.bmp, q); };

  // ---------------------------------------------------------------- layout
  const relayout = () => {
    const [pw, ph] = mmOf(opts.paper) || mmOf("in4x6");
    const margin = clampNum(opts.margin, 0, 50, 3), gap = clampNum(opts.gap, 0, 50, 2);
    const photos = st.photos.map(x => { const [w, h] = sizeOf(x); return { w, h, copies: Math.max(0, Math.round(+x.copies || 0)) }; });
    const tryOn = (W, H) => ({ W, H, cells: sheetLayout(W, H, photos, margin, gap) });
    const port = tryOn(Math.min(pw, ph), Math.max(pw, ph)), land = tryOn(Math.max(pw, ph), Math.min(pw, ph));
    const pick = opts.orient === "p" ? port : opts.orient === "l" ? land : (land.cells.length > port.cells.length ? land : port);
    st.W = pick.W; st.H = pick.H; st.cells = pick.cells; st.moved = null;
    drawSheet();
  };

  // ---------------------------------------------------------------- the sheet on screen
  const thumbOf = ph => {
    const r = cropFor(ph), key = JSON.stringify(r);
    if (ph.thumb && ph.thumbKey === key) return ph.thumb;
    const k = Math.min(1, 360 / Math.max(r.w, r.h));
    ph.thumb = drawScaled(ph.bmp, r.x, r.y, r.w, r.h, r.w * k, r.h * k, "image/png"); ph.thumbKey = key;
    return ph.thumb;
  };
  const drawSheet = () => {
    sheetBox.innerHTML = "";
    if (!st.photos.length) return;
    const avail = Math.max(220, Math.min(620, (sheetBox.parentElement && sheetBox.parentElement.clientWidth) || 560) - 4);
    const k = Math.min(avail / st.W, (innerHeight * 0.62) / st.H);
    const sheet = el("div", { class: "ps-sheet" + (opts.free ? " free" : ""), style: { width: st.W * k + "px", height: st.H * k + "px" } });
    const cells = st.moved || st.cells;
    cells.forEach((c, i) => {
      const ph = st.photos[c.p], tc = thumbOf(ph);
      const img = el("canvas", { width: tc.width, height: tc.height });
      img.getContext("2d").drawImage(tc, 0, 0);
      const cell = el("div", { class: "ps-cell" + (opts.cut ? " cut" : ""), title: opts.free ? L({ zh: "拖動移位置，點一下裁切", en: "Drag to move, click to crop" }) : L({ zh: "點一下裁切", en: "Click to crop" }),
        style: { left: c.x * k + "px", top: c.y * k + "px", width: c.w * k + "px", height: c.h * k + "px" } }, img);
      cell.addEventListener("pointerdown", e => {
        if (e.button !== 0) return;
        e.preventDefault();
        const sx = e.clientX, sy = e.clientY, x0 = c.x, y0 = c.y;
        let moved = false;
        cell.setPointerCapture(e.pointerId);
        const mv = ev => {
          if (!opts.free) return;
          if (Math.hypot(ev.clientX - sx, ev.clientY - sy) > 3) moved = true;
          if (!moved) return;
          if (!st.moved) st.moved = st.cells.map(x => ({ ...x }));
          const m = st.moved[i];
          m.x = Math.max(0, Math.min(st.W - m.w, x0 + (ev.clientX - sx) / k));
          m.y = Math.max(0, Math.min(st.H - m.h, y0 + (ev.clientY - sy) / k));
          if (!ev.altKey) snap(m, i, 8 / k); // a light pull towards the other photos and the margins (Alt: none)
          cell.style.left = m.x * k + "px"; cell.style.top = m.y * k + "px";
          markOverlaps(sheet);
        };
        const up = () => { cell.removeEventListener("pointermove", mv); cell.removeEventListener("pointerup", up); if (!moved) cropDialog(ph); else drawSheet(); };
        cell.addEventListener("pointermove", mv);
        cell.addEventListener("pointerup", up);
      });
      sheet.append(cell);
    });
    markOverlaps(sheet);
    const fmt = n => +n.toFixed(1);
    countLbl.textContent = L({ zh: `${cells.length} 張 · ${fmt(st.W)} × ${fmt(st.H)} mm`, en: `${cells.length} photos · ${fmt(st.W)} × ${fmt(st.H)} mm` });
    sheetBox.append(sheet);
    if (!cells.length) sheetBox.append(el("div", { class: "error" }, L({ zh: "照片比相紙大，放不下", en: "The photo is larger than the paper" })));
  };

  /** Moves a dragged photo onto a nearby edge: beside another photo (at the gap), lined up with one, or at the margin. */
  const snap = (m, i, reach) => {
    const gap = clampNum(opts.gap, 0, 50, 2), margin = clampNum(opts.margin, 0, 50, 3);
    const others = st.moved.filter((_, j) => j !== i);
    const xs = [margin, st.W - margin - m.w], ys = [margin, st.H - margin - m.h];
    for (const o of others) {
      xs.push(o.x, o.x + o.w - m.w, o.x + o.w + gap, o.x - gap - m.w);
      ys.push(o.y, o.y + o.h - m.h, o.y + o.h + gap, o.y - gap - m.h);
    }
    const near = (v, list) => { let best = v, d = reach; for (const t of list) if (Math.abs(t - v) < d) { d = Math.abs(t - v); best = t; } return best; };
    m.x = Math.max(0, Math.min(st.W - m.w, near(m.x, xs)));
    m.y = Math.max(0, Math.min(st.H - m.h, near(m.y, ys)));
  };
  /** Photos lying over one another get a red outline (allowed, just shown). */
  const markOverlaps = sheet => {
    const cells = st.moved || st.cells, nodes = sheet.querySelectorAll(".ps-cell");
    cells.forEach((a, i) => nodes[i] && nodes[i].classList.toggle("overlap", cells.some((b, j) => j !== i &&
      a.x < b.x + b.w - .01 && b.x < a.x + a.w - .01 && a.y < b.y + b.h - .01 && b.y < a.y + a.h - .01)));
  };

  const cropDialog = ph => {
    const [w, h] = sizeOf(ph);
    // as large as fits in the dialog: size is the longer side on screen
    const B = ph.bmp, big = Math.max(B.width, B.height), maxW = Math.min(660, innerWidth - 90), maxH = Math.max(200, innerHeight - 250);
    const box = cropBox(B, { ratio: w / h, rect: cropFor(ph), size: Math.min(maxW * big / B.width, maxH * big / B.height) });
    const d = modal(el("h3", {}, L({ zh: "裁切", en: "Crop" })), el("div", { class: "ps-cropwrap" }, box),
      el("div", { class: "ps-dlgbar" }, el("span", { class: "grow" }),
        btn("check", L({ zh: "完成", en: "Done" }), () => { ph.crop = box.rect(); ph.cropQ = w / h; d.close(); drawSheet(); drawList(); }, "primary")));
    d.classList.add("ps-cropdlg");
  };

  // ---------------------------------------------------------------- the photos and their settings
  const sizeList = () => [...RATIO_PRESETS.filter(r => r !== "-" && SHEET_SIZES.includes(r.id))];
  const drawList = () => {
    listBox.replaceChildren(...st.photos.map((ph, i) => {
      const tc = thumbOf(ph), th = el("canvas", { class: "ps-thumb", width: tc.width, height: tc.height });
      th.getContext("2d").drawImage(tc, 0, 0);
      const copies = el("input", { type: "number", min: 0, max: 99, value: ph.copies || "", placeholder: L({ zh: "排滿", en: "Fill" }), class: "short",
        oninput: () => { ph.copies = Math.max(0, parseInt(copies.value, 10) || 0); relayout(); } });
      return el("div", { class: "ps-row" },
        el("button", { type: "button", class: "ps-thumbbtn", title: L({ zh: "裁切", en: "Crop" }), onclick: () => cropDialog(ph) }, th),
        el("div", { class: "ps-rowopts" },
          el("div", { class: "fname", title: ph.file.name }, ph.file.name),
          el("div", { class: "ps-rowline" },
            ratioPicker({ list: sizeList(), mine: "paper", value: ph.size, onChange: v => { ph.size = v; opts.size = v; keep(); relayout(); drawList(); } }),
            el("label", { class: "ps-copies" }, el("span", {}, L({ zh: "張數", en: "Copies" })), copies))),
        el("button", { class: "btn icon ghost", title: t("remove"), onclick: () => { st.photos.splice(i, 1); st.photos.length ? (relayout(), drawList()) : draw(); } }, icon("x", 16)));
    }));
  };

  const add = async fs => {
    for (const f of fs.filter(x => accepts(IMG, x))) {
      try { st.photos.push({ file: f, bmp: await openImage(f), size: opts.size, copies: 0, crop: null }); }
      catch (e) { toast(e.message || L({ zh: "打不開這張圖片", en: "Cannot open this image" })); }
    }
    if (!st.photos.length) return;
    if (!work.querySelector(".split2")) draw(); else { relayout(); drawList(); }
  };

  // ---------------------------------------------------------------- saving
  const save = async () => {
    const cells = st.moved || st.cells;
    if (!cells.length) return;
    const ppm = 300 / 25.4, c = el("canvas");
    c.width = Math.round(st.W * ppm); c.height = Math.round(st.H * ppm);
    const g = c.getContext("2d");
    g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
    g.imageSmoothingQuality = "high";
    for (const cell of cells) {
      const ph = st.photos[cell.p], r = cropFor(ph);
      g.drawImage(ph.bmp, r.x, r.y, r.w, r.h, cell.x * ppm, cell.y * ppm, cell.w * ppm, cell.h * ppm);
    }
    if (opts.cut) { // thin grey lines around each photo, to cut along
      g.strokeStyle = "#b8b8b8"; g.lineWidth = Math.max(1, 0.12 * ppm);
      for (const cell of cells) g.strokeRect(cell.x * ppm, cell.y * ppm, cell.w * ppm, cell.h * ppm);
    }
    const name = baseName(st.photos[0].file.name) + "_sheet";
    const jpeg = await toBlob(c, "image/jpeg", 0.95);
    if (opts.format === "pdf") {
      const doc = await PDFDocument.create();
      const img = await doc.embedJpg(new Uint8Array(await jpeg.arrayBuffer()));
      const pw = st.W * PT_PER_MM, phh = st.H * PT_PER_MM;
      doc.addPage([pw, phh]).drawImage(img, { x: 0, y: 0, width: pw, height: phh });
      showResults(results, [pdfOut(await doc.save(), name + ".pdf")]);
    } else showResults(results, [{ name: name + ".jpg", blob: jpeg }]);
    results.scrollIntoView({ behavior: REDUCED ? "auto" : "smooth", block: "nearest" });
  };

  const draw = () => {
    work.innerHTML = "";
    if (!st.photos.length) { work.append(dropStage({ accept: IMG, multiple: true, onFiles: add, iconName: "idphoto" })); return; }
    const panel = optionsPanel([
      { key: "paper", type: "ratio", list: RATIO_PRESETS.filter(r => r !== "-" && SHEET_PAPERS.includes(r.id)), mine: "paper", label: { zh: "相紙", en: "Paper" } },
      { key: "orient", type: "select", label: { zh: "方向", en: "Orientation" }, choices: [["auto", { zh: "自動", en: "Auto" }], ["p", { zh: "直", en: "Portrait" }], ["l", { zh: "橫", en: "Landscape" }]] },
      { key: "margin", type: "number", label: { zh: "邊界", en: "Margin" }, min: 0, max: 50, unit: "mm" },
      { key: "gap", type: "number", label: { zh: "間距", en: "Gap" }, min: 0, max: 50, unit: "mm" },
      { key: "cut", type: "check", label: { zh: "裁切線", en: "Cut lines" } },
      { key: "free", type: "check", label: { zh: "自由排版（拖動照片）", en: "Free layout (drag photos)" } },
      { key: "format", type: "select", label: { zh: "存成", en: "Save as" }, choices: [["jpg", "JPG"], ["pdf", "PDF"]] },
    ], opts, key => {
      keep();
      if (key === "free" && !opts.free) st.moved = null; // back to the arranged layout
      if (key === "cut" || key === "free" || key === "format") drawSheet(); else relayout();
    });
    work.append(el("div", { class: "split2" },
      el("div", { class: "main-col" },
        el("div", { class: "bar" }, countLbl, el("span", { class: "grow" }),
          btn("plus", L({ zh: "加照片", en: "Add photos" }), async () => add(await pickFiles(IMG, true)), "ghost small"),
          btn("rotateCcw", L({ zh: "重新排列", en: "Arrange again" }), () => relayout(), "ghost small")),
        el("div", { class: "livepv ps-pv" }, sheetBox), listBox, results),
      el("div", { class: "side note-paper" },
        el("div", { class: "side-title" }, icon("sliders", 16), t("options")),
        panel,
        btn("download", L({ zh: "存檔", en: "Save" }), save, "primary big"))));
    relayout();
    drawList();
  };
  let resizeTimer = 0;
  const onResize = () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { if (st.photos.length && body.isConnected) drawSheet(); }, 200); };
  window.addEventListener("resize", onResize);
  body.append(work);
  setPageDrop(IMG, add);
  draw();
  if (incoming) add(incoming);
  return () => { window.removeEventListener("resize", onResize); clearTimeout(resizeTimer); };
};
