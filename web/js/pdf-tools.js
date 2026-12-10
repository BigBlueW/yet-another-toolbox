// PDF tools. Editing runs in the browser (pdf-lib to write, pdf.js to draw pages); compressing and passwords use
// the local server (Ghostscript).

const { PDFDocument, StandardFonts, rgb, degrees } = PDFLib;
const PDF = ".pdf,application/pdf";
const IMG = "image/*,.heic,.heif";
const PT_PER_MM = 72 / 25.4;
const PAPER = { A4: [595.28, 841.89], A3: [841.89, 1190.55], A5: [419.53, 595.28], Letter: [612, 792] };
/** A sheet in points: a named paper, or one of my sizes (cm, mm, inches). */
function paperPt(id) {
  if (PAPER[id]) return PAPER[id];
  const r = ratioPreset(id);
  return r && r.mm ? [r.w * 72 / 25.4, r.h * 72 / 25.4] : PAPER.A4;
}
/** Paper choices for the sheet pickers (drawn at their shapes; "+" adds own sizes). */
const paperList = (...ids) => ids.map(id => id === "auto" ? { id, dash: true, label: { zh: "自動", en: "Auto" } } : id === "fit" ? { id, dash: true, label: { zh: "原尺寸", en: "Original size" } } : { id, w: PAPER[id][0], h: PAPER[id][1], label: id });
const INK = ["#b23a2a", "#24508c", "#2f7d4f", "#b07b16", "#7a3e9d", "#2a8a8a"];

const loadPdf = async file => PDFDocument.load(await readBytes(file), { ignoreEncryption: true, updateMetadata: false });
const rotOf = page => ((page.getRotation().angle % 360) + 360) % 360;

function shownSize(page) {
  const { width, height } = page.getSize();
  return rotOf(page) % 180 ? [height, width] : [width, height];
}

/** A point on the page as shown -> page coordinates, and the rotation that makes drawn things look upright. */
function toReal(page, dx, dy) {
  const box = page.getMediaBox(), W = box.width, H = box.height, r = rotOf(page);
  let x = dx, y = dy;
  if (r === 90) { x = W - dy; y = dx; } else if (r === 180) { x = W - dx; y = H - dy; } else if (r === 270) { x = dy; y = H - dx; }
  return { x: x + box.x, y: y + box.y, rotate: r };
}

/** Where to draw something of shown size w x h so that it is centred at shown point (cx, cy). */
function centredAt(page, cx, cy, w, h) {
  const p = toReal(page, cx, cy), a = p.rotate * Math.PI / 180;
  return { x: p.x - (w / 2 * Math.cos(a) - h / 2 * Math.sin(a)), y: p.y - (w / 2 * Math.sin(a) + h / 2 * Math.cos(a)), rotate: degrees(p.rotate) };
}

/** Draws an embedded page (its original rotation rot) to fit a box, centred. */
function drawFitted(out, emb, rot, x, y, w, h) {
  const dw = rot % 180 ? emb.height : emb.width, dh = rot % 180 ? emb.width : emb.height;
  const s = Math.min(w / dw, h / dh), left = x + (w - dw * s) / 2, bottom = y + (h - dh * s) / 2;
  const o = { xScale: s, yScale: s };
  if (rot === 0) Object.assign(o, { x: left, y: bottom });
  else if (rot === 90) Object.assign(o, { x: left, y: bottom + emb.width * s, rotate: degrees(-90) });
  else if (rot === 180) Object.assign(o, { x: left + emb.width * s, y: bottom + emb.height * s, rotate: degrees(180) });
  else Object.assign(o, { x: left + emb.height * s, y: bottom, rotate: degrees(90) });
  out.drawPage(emb, o);
}

function toolHead(tool) {
  return el("div", { class: "tool-head" }, el("h2", {}, icon(tool.icon, 26), el("span", {}, L(tool.title)), shortcutsOf(tool.id) ? keysButton(shortcutsOf(tool.id)) : null), el("p", { class: "desc" }, L(tool.desc)));
}

const pdfOut = (bytes, name) => ({ name, blob: new Blob([bytes], { type: "application/pdf" }) });

// =====================================================================================================
// generic tool: files in, options, run, results

/**
 * cfg: {accept, multiple, ordered, autorun, schema, defaults, needs, runLabel, run(files, opts, progress) -> outputs}
 * optional: schemaFor(files) -> schema (options that depend on the files), preview(files, opts) -> element (live preview),
 * aside(files, opts) -> element or null (a short note under the options),
 * onChoice(key, files, opts) -> true when it took over (e.g. opened another tool).
 */
function simpleTool(tool, cfg) {
  return (body, incoming) => {
    body.append(toolHead(tool));
    const notice = needsNotice(cfg.needs);
    if (notice) { body.append(notice); return; } // locked: nothing to drop files on
    const opts = Prefs.get(tool.id, cfg.defaults || {});
    const secret = new Set((cfg.schema || []).filter(s => s.type === "password").map(s => s.key));
    secret.forEach(k => { opts[k] = ""; });
    // passwords are never stored
    const persist = () => Prefs.set(tool.id, Object.fromEntries(Object.entries(opts).filter(([k]) => !secret.has(k))));
    const files = new Map();
    const nodes = new Map();
    const work = el("div", { class: "work" });
    const stage = dropStage({ accept: cfg.accept, multiple: cfg.multiple, onFiles: fs => add(fs), iconName: cfg.stageIcon });
    const tail = el("button", { class: "fcard addcard static", onclick: async () => add(await pickFiles(cfg.accept, cfg.multiple)) }, icon("plus", 30), el("span", {}, t("add")));
    const grid = el("div", { class: "fgrid" });
    const list = new SortList(grid, {
      group: tool.id, sortable: !!cfg.ordered, tail: cfg.multiple ? tail : null,
      node: k => nodes.get(k) || nodes.set(k, fileCard(files.get(k), k)).get(k),
      onChange: () => refreshPreview(),
    });
    const pvBox = el("div", { class: "livepv " + (cfg.previewClass || "") });
    let pvTimer = 0, pvGen = 0;
    const refreshPreview = () => {
      if (!cfg.preview) return;
      clearTimeout(pvTimer);
      pvTimer = setTimeout(async () => {
        const my = ++pvGen, fs = list.keys.map(k => files.get(k));
        if (!fs.length) return;
        pvBox.classList.add("busy");
        try { const e = await cfg.preview(fs, opts); if (my === pvGen) pvBox.replaceChildren(e); }
        catch (e) { if (my === pvGen) pvBox.replaceChildren(el("div", { class: "error" }, String(e.message || e))); }
        pvBox.classList.remove("busy");
      }, 200);
    };
    const fileCard = (f, k) => el("div", { class: "fcard pop" },
      el("div", { class: "fthumb" }, fileThumb(f, 160)),
      el("div", { class: "fname", title: f.name }, f.name),
      el("div", { class: "fsize" }, fmtSize(f.size)),
      cfg.ordered && el("span", { class: "forder" }),
      el("button", { class: "fx nodrag", title: t("remove"), onclick: () => { files.delete(k); list.set(list.keys.filter(x => x !== k)); draw(); } }, icon("x", 14)));
    const prog = progressBar();
    const results = el("div", { class: "results" });
    const runBtn = btn("sparkle", L(cfg.runLabel) || t("run"), () => run(), "primary big");
    const stopBtn = cfg.cancellable ? btn("x", L({ zh: "取消", en: "Cancel" }), () => API.lastJob && API.post("/api/cancel", { job: API.lastJob }), "ghost small") : null;
    if (stopBtn) stopBtn.style.display = "none";
    const optBox = el("div", {}), asideBox = el("div", {});
    const changed = key => {
      // a choice may hand the files to another tool instead
      const handed = cfg.onChoice && cfg.onChoice(key, list.keys.map(k => files.get(k)), opts);
      persist();
      if (handed) return;
      refreshPreview(); drawAside();
    };
    const drawAside = () => { asideBox.replaceChildren(cfg.aside ? cfg.aside(list.keys.map(k => files.get(k)), opts) || "" : ""); };
    let lastSchema = null;
    const drawOptions = () => {
      const schema = cfg.schemaFor ? cfg.schemaFor(list.keys.map(k => files.get(k)), opts) : cfg.schema;
      const sig = JSON.stringify(schema && schema.map(o => [o.key, o.choices]));
      if (sig === lastSchema) return;
      lastSchema = sig;
      optBox.replaceChildren(schema && schema.length ? optionsPanel(schema, opts, changed) : "");
    };
    const side = el("div", { class: "side note-paper" },
      el("div", { class: "side-title" }, icon("sliders", 16), t("options")),
      optBox, asideBox, runBtn, prog, stopBtn);
    const clearBtn = btn("x", t("clear"), () => { files.clear(); list.set([]); results.innerHTML = ""; draw(); }, "ghost small");
    const add = fs => {
      fs = fs.filter(f => accepts(cfg.accept, f));
      if (!fs.length) return;
      if (!cfg.multiple) { files.clear(); list.keys = []; fs = fs.slice(0, 1); }
      const keys = fs.map(f => { const k = uid(); files.set(k, f); return k; });
      list.set([...list.keys, ...keys]);
      draw();
      if (cfg.autorun) run();
    };
    const run = async () => {
      const fs = list.keys.map(k => files.get(k));
      if (!fs.length) return toast(L({ zh: "請先加入檔案", en: "Add files first" }));
      runBtn.disabled = true;
      if (stopBtn) stopBtn.style.display = "";
      results.innerHTML = "";
      prog.set(0, t("running"));
      try {
        const outs = await cfg.run(fs, opts, (p, label) => prog.set(p, label));
        showResults(results, outs, fs.length === 1 ? fs[0].size : 0);
        results.scrollIntoView({ behavior: REDUCED ? "auto" : "smooth", block: "nearest" });
        prog.set(1, t("done"));
        setTimeout(() => prog.hide(), 900);
      } catch (e) {
        console.error(e);
        prog.hide();
        results.append(el("div", { class: "error" }, String(e.message || e)));
      }
      runBtn.disabled = false;
      if (stopBtn) stopBtn.style.display = "none";
    };
    const draw = () => {
      work.innerHTML = "";
      if (!list.keys.length) { work.append(stage, cfg.below ? cfg.below() : "", results); return; }
      grid.classList.toggle("ordered", !!cfg.ordered);
      drawOptions();
      drawAside();
      refreshPreview();
      work.append(el("div", { class: "split2" }, el("div", { class: "main-col" }, el("div", { class: "bar" }, el("span", { class: "count" }, list.keys.length + " " + L({ zh: "個檔案", en: "files" })), el("span", { class: "grow" }), clearBtn), cfg.preview ? pvBox : null, grid, results), side));
    };
    onCardMenu(list, e => {
      const sel = list.selected();
      const rest = list.keys.filter(k => !sel.includes(k));
      contextMenu(e.clientX, e.clientY, [
        cfg.ordered && { icon: "chevLeft", label: L({ zh: "移到最前面", en: "Move to the front" }), fn: () => list.set([...sel, ...rest]) },
        cfg.ordered && { icon: "chevRight", label: L({ zh: "移到最後面", en: "Move to the end" }), fn: () => list.set([...rest, ...sel]) },
        cfg.ordered && "-",
        { icon: "x", label: t("remove"), fn: () => { sel.forEach(k => files.delete(k)); list.set(rest); draw(); } },
      ]);
    });
    body.append(work);
    setPageDrop(cfg.accept, add);
    draw();
    if (incoming) add(incoming);
  };
}

// =====================================================================================================
// pages workbench: merge, reorder, rotate, delete, duplicate, extract

function workbench(tool) {
  return (body, incoming) => {
    body.append(toolHead(tool));
    const st = { files: [], items: new Map(), undo: [], redo: [], zoom: +(localStorage.getItem("yatb.zoom") || 150) };
    const nodes = new Map();
    const work = el("div", { class: "work" });
    const results = el("div", { class: "results" });
    const status = el("span", { class: "count" });
    const grid = el("div", { class: "pgrid" });
    const fgrid = el("div", { class: "fgrid" });
    let view = "pages";

    const letter = i => String.fromCharCode(65 + (i % 26));
    const node = k => {
      if (nodes.has(k)) return nodes.get(k);
      const it = st.items.get(k);
      const img = it.blank ? el("div", { class: "blankpage" }, L({ zh: "空白頁", en: "Blank" })) : pageThumb(st.files[it.file], it.page, 220);
      const n = el("div", { class: "pcard pop" },
        el("div", { class: "pthumb" }, img),
        el("div", { class: "pmeta" }, it.blank ? "—" : [el("i", { class: "dot", style: { background: INK[it.file % INK.length] } }), (st.files.length > 1 ? letter(it.file) + " · " : "") + (it.page + 1)]),
        el("div", { class: "phover nodrag" },
          el("button", { title: "↺", onclick: () => rotate([k], -90) }, icon("rotateCcw", 15)),
          el("button", { title: "↻", onclick: () => rotate([k], 90) }, icon("rotateCw", 15)),
          el("button", { title: t("remove"), onclick: () => remove([k]) }, icon("trash", 15))),
        el("span", { class: "pcheck" }, icon("check", 13)));
      nodes.set(k, n);
      img.addEventListener("load", () => layoutThumb(k));
      requestAnimationFrame(() => layoutThumb(k));
      return n;
    };
    /** Sizes and turns a thumbnail so the rotated page fits its box (and animates the turn). */
    const layoutThumb = k => {
      const n = nodes.get(k), it = st.items.get(k);
      if (!n || !it) return;
      const img = n.querySelector(".thumbimg, .blankpage");
      const bw = st.zoom, bh = st.zoom * 1.3;
      const nw = img.naturalWidth || (it.blank ? it.size[0] : 210), nh = img.naturalHeight || (it.blank ? it.size[1] : 297);
      const turned = Math.abs(it.view / 90) % 2 === 1;
      const ea = turned ? nh / nw : nw / nh;
      let dw, dh;
      if (ea > bw / bh) { dw = bw; dh = bw / ea; } else { dh = bh; dw = bh * ea; }
      img.style.width = (turned ? dh : dw) + "px";
      img.style.height = (turned ? dw : dh) + "px";
      img.style.transform = `rotate(${it.view}deg)`;
    };
    const list = new SortList(grid, { group: "wb", node, onChange: () => { pushUndoFrom(list._before); updateStatus(); }, onSelect: () => updateStatus() });
    grid.addEventListener("pointerdown", () => { list._before = snapshot(); }, true);

    const fnode = new Map();
    const flist = new SortList(fgrid, {
      group: "wbfiles",
      node: k => {
        if (fnode.has(k)) return fnode.get(k);
        const fi = +k.slice(1), f = st.files[fi];
        const n = el("div", { class: "fcard pop" },
          el("div", { class: "fthumb" }, pageThumb(f, 0, 200)),
          el("div", { class: "fname", title: f.name }, el("i", { class: "dot", style: { background: INK[fi % INK.length] } }), letter(fi) + " · " + f.name),
          el("div", { class: "fsize" }, t("pages", { n: [...st.items.values()].filter(it => it.file === fi).length })),
          el("button", { class: "fx nodrag", title: t("remove"), onclick: () => removeFile(fi) }, icon("x", 14)));
        fnode.set(k, n);
        return n;
      },
      onChange: () => {   // regroup pages by the new file order, keeping each file's own page order
        const order = flist.keys.map(k => +k.slice(1));
        pushUndo();
        list.keys = list.keys.slice().sort((a, b) => order.indexOf(st.items.get(a).file) - order.indexOf(st.items.get(b).file));
        list.render();
      },
    });

    // ---- history
    const snapshot = () => JSON.stringify({ keys: list.keys, items: list.keys.map(k => [k, st.items.get(k)]) });
    const restore = s => {
      const o = JSON.parse(s);
      for (const [k, it] of o.items) { st.items.set(k, it); }
      list.keys = o.keys; list.sel = new Set();
      list.render(true);
      list.keys.forEach(layoutThumb);
      updateStatus();
    };
    const pushUndo = () => { st.undo.push(snapshot()); st.redo = []; if (st.undo.length > 100) st.undo.shift(); };
    const pushUndoFrom = s => { if (s && s !== snapshot()) { st.undo.push(s); st.redo = []; } };
    const history = dir => {
      const from = dir < 0 ? st.undo : st.redo, to = dir < 0 ? st.redo : st.undo;
      if (!from.length) return;
      to.push(snapshot());
      restore(from.pop());
    };

    // ---- actions
    const targets = () => list.selected().length ? list.selected() : list.keys;
    const rotate = (keys, d) => {
      pushUndo();
      for (const k of keys) { const it = st.items.get(k); it.rot = (it.rot + d + 360) % 360; it.view += d; layoutThumb(k); }
    };
    const remove = keys => {
      if (!keys.length) return;
      pushUndo();
      list.keys = list.keys.filter(k => !keys.includes(k));
      list.sel = new Set();
      list.render(true);
      updateStatus();
    };
    const duplicate = () => {
      const sel = list.selected();
      if (!sel.length) return;
      pushUndo();
      const keys = list.keys.slice();
      const last = keys.indexOf(sel[sel.length - 1]);
      const copies = sel.map(k => { const nk = uid(); st.items.set(nk, { ...st.items.get(k) }); return nk; });
      keys.splice(last + 1, 0, ...copies);
      list.keys = keys; list.sel = new Set(copies);
      list.render(true);
      updateStatus();
    };
    const blank = () => {
      pushUndo();
      const sel = list.selected(), keys = list.keys.slice();
      const at = sel.length ? keys.indexOf(sel[sel.length - 1]) + 1 : keys.length;
      const nk = uid();
      st.items.set(nk, { blank: true, size: [595.28, 841.89], rot: 0, view: 0 });
      keys.splice(at, 0, nk);
      list.keys = keys; list.sel = new Set([nk]);
      list.render(true);
      updateStatus();
    };
    const pick = which => {
      list.select(which === "all" ? list.keys : which === "none" ? [] : list.keys.filter((_, i) => i % 2 === (which === "odd" ? 0 : 1)));
    };
    const removeFile = fi => {
      pushUndo();
      list.keys = list.keys.filter(k => st.items.get(k).file !== fi);
      flist.set(flist.keys.filter(k => k !== "f" + fi));
      list.render();
      if (!list.keys.length) { st.files = []; draw(); }
      updateStatus();
    };
    const build = async keys => {
      const docs = await Promise.all(st.files.map(loadPdf));
      const out = await PDFDocument.create();
      for (const k of keys) {
        const it = st.items.get(k);
        if (it.blank) { out.addPage(it.size); continue; }
        const [pg] = await out.copyPages(docs[it.file], [it.page]);
        pg.setRotation(degrees(rotOf(pg) + it.rot));
        out.addPage(pg);
      }
      return out.save();
    };
    const save = async keys => {
      if (!keys.length) return;
      try {
        const name = baseName(st.files[0].name) + (keys !== list.keys ? "_pages" : st.files.length > 1 ? "_merged" : "_edited") + ".pdf";
        showResults(results, [pdfOut(await build(keys), name)]);
        results.scrollIntoView({ behavior: REDUCED ? "auto" : "smooth", block: "nearest" });
      } catch (e) { results.innerHTML = ""; results.append(el("div", { class: "error" }, e.message)); }
    };

    const add = async fs => {
      fs = fs.filter(f => accepts(PDF, f));
      for (const f of fs) {
        let n;
        try { n = await PDFJS.pageCount(f); } catch (e) { toast(f.name + "：" + (/password/i.test(e.name + e.message) ? t("err.locked") : t("err.pdf"))); continue; }
        const fi = st.files.push(f) - 1;
        const keys = [];
        for (let i = 0; i < n; i++) { const k = uid(); st.items.set(k, { file: fi, page: i, rot: 0, view: 0 }); keys.push(k); }
        if (list.keys.length) pushUndo();
        list.keys = [...list.keys, ...keys];
        flist.keys = [...flist.keys, "f" + fi];
      }
      draw();
    };

    const updateStatus = () => {
      const nsel = list.selected().length;
      status.textContent = (st.files.length > 1 ? st.files.length + L({ zh: " 個檔案 · ", en: " files · " }) : "") + t("pages", { n: list.keys.length }) + (nsel ? " · " + t("selected", { n: nsel }) : "");
      $$(".needsel", work).forEach(b => b.disabled = !nsel);
    };
    const setZoom = z => {
      st.zoom = Math.max(90, Math.min(260, z));
      localStorage.setItem("yatb.zoom", st.zoom);
      grid.style.setProperty("--tw", st.zoom + "px");
      list.keys.forEach(layoutThumb);
    };

    const toolbar = () => el("div", { class: "toolbar" },
      el("div", { class: "seg" },
        el("button", { class: view === "pages" ? "on" : "", onclick: () => { view = "pages"; draw(); } }, icon("grid", 16), " " + L({ zh: "頁面", en: "Pages" })),
        el("button", { class: view === "files" ? "on" : "", onclick: () => { view = "files"; draw(); } }, icon("file", 16), " " + L({ zh: "檔案", en: "Files" }))),
      btn("filePlus", t("add"), async () => add(await pickFiles(PDF, true)), "ghost"),
      el("span", { class: "tsep" }),
      view === "pages" && [
        el("div", { class: "seg small" },
          el("button", { onclick: () => pick("all"), title: "Ctrl+A" }, L({ zh: "全選", en: "All" })),
          el("button", { onclick: () => pick("odd") }, L({ zh: "奇數", en: "Odd" })),
          el("button", { onclick: () => pick("even") }, L({ zh: "偶數", en: "Even" })),
          el("button", { onclick: () => pick("none") }, L({ zh: "不選", en: "None" }))),
        btn("rotateCcw", null, () => rotate(targets(), -90), "icon"), btn("rotateCw", null, () => rotate(targets(), 90), "icon"),
        btn("flip180", null, () => rotate(targets(), 180), "icon"),
        btn("copy", null, duplicate, "icon needsel"), btn("filePlus", null, blank, "icon"), btn("trash", null, () => remove(list.selected()), "icon needsel")],
      el("span", { class: "grow" }),
      view === "pages" && btn("download", L({ zh: "只存選的頁", en: "Save selected" }), () => save(list.selected()), "ghost needsel"),
      btn("save", t("save"), () => save(list.keys), "primary"));

    const draw = () => {
      work.innerHTML = "";
      if (!st.files.length) { work.append(dropStage({ accept: PDF, multiple: true, onFiles: add, iconName: "layers", hint: L({ zh: "可一次加入多個 PDF，或 Ctrl+V 貼上", en: "Several PDFs at once is fine; Ctrl+V pastes too" }) })); return; }
      const tb = toolbar();
      // tooltips for the icon-only buttons
      const tips = [["rotateCcw", "↺ R"], ["rotateCw", "↻ Shift+R"], ["flip180", "180°"], ["copy", L({ zh: "複製（Ctrl+D）", en: "Duplicate (Ctrl+D)" })],
        ["filePlus", L({ zh: "插入空白頁", en: "Insert blank page" })], ["trash", L({ zh: "刪除（Delete）", en: "Delete" })], ["undo", "Ctrl+Z"], ["redo", "Ctrl+Shift+Z"],
        ["zoomOut", L({ zh: "縮小", en: "Smaller" })], ["zoomIn", L({ zh: "放大", en: "Larger" })]];
      const sub = el("div", { class: "bar" }, status, el("span", { class: "grow" }),
        view === "pages" && [btn("undo", null, () => history(-1), "icon"), btn("redo", null, () => history(1), "icon"),
          btn("zoomOut", null, () => setZoom(st.zoom - 30), "icon"), btn("zoomIn", null, () => setZoom(st.zoom + 30), "icon")]);
      [...$$(".btn.icon", tb), ...$$(".btn.icon", sub)].forEach((b, i) => { b.title = (tips[i] || [])[1] || ""; });
      work.append(el("div", { class: "sticky" }, tb, sub), results, view === "pages" ? grid : fgrid);
      setZoom(st.zoom);
      if (view === "pages") list.render(); else { flist.render(); }
      updateStatus();
    };

    const keys = e => {
      if (!st.files.length || view !== "pages" || e.target.closest("input, textarea, select") || !body.isConnected) return;
      const k = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey;
      if (ctrl && k === "a") { e.preventDefault(); pick("all"); }
      else if (ctrl && k === "z") { e.preventDefault(); history(e.shiftKey ? 1 : -1); }
      else if (ctrl && k === "y") { e.preventDefault(); history(1); }
      else if (ctrl && k === "d") { e.preventDefault(); duplicate(); }
      else if (!ctrl && (k === "delete" || k === "backspace")) { e.preventDefault(); remove(list.selected()); }
      else if (!ctrl && k === "r") rotate(targets(), e.shiftKey ? 90 : -90);
    };
    onCardMenu(list, e => {
      const sel = list.selected(), many = sel.length > 1;
      const insertBlank = after => {
        pushUndo();
        const ks = list.keys.slice(), at = after ? ks.indexOf(sel[sel.length - 1]) + 1 : ks.indexOf(sel[0]);
        const nk = uid();
        st.items.set(nk, { blank: true, size: [595.28, 841.89], rot: 0, view: 0 });
        ks.splice(at, 0, nk);
        list.keys = ks; list.sel = new Set([nk]);
        list.render(true);
        updateStatus();
      };
      contextMenu(e.clientX, e.clientY, [
        { icon: "rotateCcw", label: L({ zh: "向左轉", en: "Rotate left" }), key: "R", fn: () => rotate(sel, -90) },
        { icon: "rotateCw", label: L({ zh: "向右轉", en: "Rotate right" }), key: "⇧R", fn: () => rotate(sel, 90) },
        { icon: "flip180", label: L({ zh: "轉 180°", en: "Rotate 180°" }), fn: () => rotate(sel, 180) },
        "-",
        { icon: "copy", label: L({ zh: "複製", en: "Duplicate" }), key: "Ctrl+D", fn: duplicate },
        { icon: "filePlus", label: L({ zh: "在前面插入空白頁", en: "Blank page before" }), fn: () => insertBlank(false) },
        { icon: "filePlus", label: L({ zh: "在後面插入空白頁", en: "Blank page after" }), fn: () => insertBlank(true) },
        "-",
        { icon: "download", label: many ? L({ zh: `只存這 ${sel.length} 頁`, en: `Save these ${sel.length} pages` }) : L({ zh: "只存這一頁", en: "Save this page" }), fn: () => save(sel) },
        { icon: "trash", label: t("ed.delete"), key: "Del", fn: () => remove(sel) },
      ]);
    });
    window.addEventListener("keydown", keys);
    body.append(work);
    setPageDrop(PDF, add);
    draw();
    if (incoming) add(incoming);
    return () => window.removeEventListener("keydown", keys);
  };
}

// =====================================================================================================
// split: pages on top, output files below; drag pages into the files

function splitter(tool) {
  return (body, incoming) => {
    body.append(toolHead(tool));
    const work = el("div", { class: "work" });
    let file = null, n = 0;
    const inst = new Map();   // card key -> page index
    const nodes = new Map();
    const rows = [];           // {id, name, list, el}
    const results = el("div", { class: "results" });
    const group = "split";

    const node = k => {
      if (nodes.has(k)) return nodes.get(k);
      const i = inst.get(k);
      const c = el("div", { class: "pcard mini pop" }, el("div", { class: "pthumb" }, pageThumb(file, i, 130)), el("div", { class: "pmeta" }, String(i + 1)), el("span", { class: "badges" }), el("span", { class: "pcheck" }, icon("check", 12)));
      nodes.set(k, c);
      return c;
    };
    const cloneKey = k => { const nk = uid(); inst.set(nk, inst.get(k)); return nk; };
    const strip = el("div", { class: "strip" });
    const stripList = new SortList(strip, { group, copyOut: true, node, cloneKey, onSelect: () => updateBadges() });

    const rowsBox = el("div", { class: "rows" });
    const newRowZone = el("div", { class: "row newrow" });
    const newRowList = new SortList(newRowZone, {
      group, node, cloneKey,
      onChange: l => { if (l.keys.length) { const keys = l.keys; l.keys = []; l.render(); addRow(keys); } },
    });
    newRowZone.append(el("div", { class: "newrow-hint static" }, icon("plus", 20), L({ zh: "把頁面拖到這裡，新增一個檔案", en: "Drop pages here for a new file" })));

    const addRow = (keys, name) => {
      const id = uid();
      const box = el("div", { class: "rowcards" });
      const r = { id, name: name || "", el: null };
      const color = INK[rows.length % INK.length];
      const count = el("span", { class: "rcount" });
      const nameIn = el("input", { type: "text", class: "rname", placeholder: baseName(file.name) + "_" + (rows.length + 1), value: r.name, oninput: e => { r.name = e.target.value; } });
      r.list = new SortList(box, { group, node, cloneKey, keys: keys || [], onChange: () => { updateBadges(); }, onSelect: () => updateBadges() });
      onCardMenu(r.list, e => {
        const sel = r.list.selected();
        const moveTo = dst => { r.list.set(r.list.keys.filter(k => !sel.includes(k))); if (dst) dst.list.set([...dst.list.keys, ...sel]); else addRow(sel); updateBadges(); };
        contextMenu(e.clientX, e.clientY, [
          { icon: "rows", label: L({ zh: "移到新的檔案", en: "Move to a new file" }), fn: () => moveTo(null) },
          ...rows.filter(o => o !== r).slice(0, 8).map(o => ({ icon: "arrowRight", label: L({ zh: "移到「", en: "Move to \"" }) + (o.name || o.el.querySelector(".rname").placeholder) + L({ zh: "」", en: "\"" }), fn: () => moveTo(o) })),
          "-",
          { icon: "x", label: L({ zh: "從這個檔案拿掉", en: "Remove from this file" }), fn: () => { r.list.set(r.list.keys.filter(k => !sel.includes(k))); updateBadges(); } },
        ]);
      });
      r.el = el("div", { class: "row pop", style: { "--rc": color } },
        el("div", { class: "rhead" }, el("i", { class: "dot", style: { background: color } }), nameIn, count, el("span", { class: "grow" }),
          btn("download", null, () => saveRows([r]), "icon"), btn("x", null, () => { rows.splice(rows.indexOf(r), 1); r.el.remove(); SortList.all.delete(r.list); updateBadges(); }, "icon")),
        box);
      r.count = count;
      r.color = color;
      rows.push(r);
      rowsBox.insertBefore(r.el, newRowZone);
      updateBadges();
      return r;
    };
    const clearRows = () => { rows.splice(0).forEach(r => { r.el.remove(); SortList.all.delete(r.list); }); };
    const updateBadges = () => {
      const used = new Map();
      rows.forEach(r => { r.count.textContent = t("pages", { n: r.list.keys.length }); r.list.keys.forEach(k => { const p = inst.get(k); if (!used.has(p)) used.set(p, []); used.get(p).push(r.color); }); });
      stripList.keys.forEach(k => {
        const b = node(k).querySelector(".badges");
        b.innerHTML = "";
        (used.get(inst.get(k)) || []).slice(0, 4).forEach(c => b.append(el("i", { style: { background: c } })));
        node(k).classList.toggle("used", used.has(inst.get(k)));
      });
      selCount.textContent = stripList.selected().length ? t("selected", { n: stripList.selected().length }) : "";
    };
    const selCount = el("span", { class: "count" });
    onCardMenu(stripList, e => {
      const sel = stripList.selected();
      contextMenu(e.clientX, e.clientY, [
        { icon: "rows", label: L({ zh: "做成新的檔案", en: "Make a new file" }), fn: () => { addRow(sel.map(cloneKey)); stripList.select([]); } },
        ...rows.slice(0, 8).map(r => ({ icon: "arrowRight", label: L({ zh: "加到「", en: "Add to \"" }) + (r.name || r.el.querySelector(".rname").placeholder) + L({ zh: "」", en: "\"" }),
          fn: () => { r.list.set([...r.list.keys, ...sel.map(cloneKey)]); updateBadges(); } })),
        "-",
        { icon: "selectAll", label: L({ zh: "全選", en: "Select all" }), fn: () => stripList.select(stripList.keys) },
      ]);
    });

    const fill = mode => {
      let groups;
      try {
        if (mode === "each") groups = [...Array(n).keys()].map(i => [i]);
        else if (mode === "every") { const k = Math.max(1, +everyIn.value || 1); groups = []; for (let i = 0; i < n; i += k) groups.push([...Array(Math.min(k, n - i)).keys()].map(j => i + j)); }
        else groups = parseRanges(rangeIn.value, n);
      } catch (e) { return toast(e.message); }
      clearRows();
      groups.forEach(g => addRow(g.map(i => { const k = uid(); inst.set(k, i); return k; })));
    };
    const everyIn = el("input", { type: "number", value: 2, min: 1, class: "tiny", onkeydown: e => { if (e.key === "Enter") fill("every"); } });
    const rangeIn = el("input", { type: "text", value: "1-3, 4-", class: "short", placeholder: "1-3, 4-6", onkeydown: e => { if (e.key === "Enter") fill("ranges"); } });

    const saveRows = async rs => {
      rs = rs.filter(r => r.list.keys.length);
      if (!rs.length) return toast(L({ zh: "下方尚未加入頁面", en: "No pages in the files yet" }));
      const src = await loadPdf(file);
      const outs = [];
      for (const r of rs) {
        const out = await PDFDocument.create();
        (await out.copyPages(src, r.list.keys.map(k => inst.get(k)))).forEach(p => out.addPage(p));
        outs.push({ name: (r.name || baseName(file.name) + "_" + (rows.indexOf(r) + 1)) + ".pdf", bytes: await out.save() });
      }
      showResults(results, bundle(outs, baseName(file.name) + "_split.zip", "application/pdf"));
      results.scrollIntoView({ behavior: REDUCED ? "auto" : "smooth", block: "nearest" });
    };

    const load = async fs => {
      const f = fs.find(x => accepts(PDF, x));
      if (!f) return;
      try { n = await PDFJS.pageCount(f); } catch (e) { return toast(t("err.pdf")); }
      file = f;
      inst.clear(); nodes.clear(); clearRows();
      const keys = [...Array(n).keys()].map(i => { const k = uid(); inst.set(k, i); return k; });
      stripList.set(keys);
      draw();
    };

    const draw = () => {
      work.innerHTML = "";
      if (!file) { work.append(dropStage({ accept: PDF, multiple: false, onFiles: load, iconName: "scissors" })); return; }
      work.append(
        el("div", { class: "sticky" },
          el("div", { class: "toolbar" },
            el("span", { class: "fileline", title: file.name }, icon("file", 16), file.name, " · ", t("pages", { n })), selCount,
            el("span", { class: "grow" }),
            btn("rows", L({ zh: "選的頁變一個檔", en: "Selection to a new file" }), () => { const s = stripList.selected(); if (!s.length) return toast(L({ zh: "請先在上方選頁", en: "Select pages above first" })); addRow(s.map(cloneKey)); stripList.select([]); }, "ghost"),
            btn("folder", t("change"), async () => load(await pickFiles(PDF, false)), "ghost")),
          strip),
        el("div", { class: "toolbar quick" },
          el("span", { class: "qlabel" }, L({ zh: "快速分：", en: "Quick:" })),
          el("span", { class: "qgroup" }, btn("split", L({ zh: "每頁一個檔", en: "One file per page" }), () => fill("each"), "small")),
          el("span", { class: "qgroup" }, L({ zh: "每", en: "Every" }), everyIn, L({ zh: "頁一個檔", en: "pages" }), btn("arrowRight", L({ zh: "套用", en: "Apply" }), () => fill("every"), "small")),
          el("span", { class: "qgroup" }, L({ zh: "照範圍", en: "Ranges" }), rangeIn, btn("arrowRight", L({ zh: "套用", en: "Apply" }), () => fill("ranges"), "small")),
          btn("trash", L({ zh: "清空下方", en: "Clear files" }), () => { clearRows(); updateBadges(); }, "ghost small"),
          el("span", { class: "grow" }),
          btn("download", L({ zh: "全部下載", en: "Download all" }), () => saveRows(rows), "primary")),
        results, rowsBox);
      rowsBox.append(newRowZone);
      updateBadges();
    };
    body.append(work);
    setPageDrop(PDF, load);
    draw();
    if (incoming) load(incoming);
  };
}

// =====================================================================================================
// crop: drag the box on the page or type the margins

function cropper(tool) {
  const RATIO_IDS = ["free", "page", "a4p", "a4l", "a5p", "a5l", "ltp", "ltl", "16:9", "9:16", "4:3", "3:4", "3:2", "2:3", "1:1"];
  const ratioOf = ratioOfId;
  return (body, incoming) => {
    body.append(toolHead(tool));
    const work = el("div", { class: "work" });
    const st = { file: null, n: 0, cur: 0, pw: 0, ph: 0, m: { t: 0, r: 0, b: 0, l: 0 }, ratio: "free", apply: "all" };
    const results = el("div", { class: "results" });
    const view = el("div", { class: "cropview" });
    const box = el("div", { class: "cropbox" }, ...["nw", "n", "ne", "e", "se", "s", "sw", "w"].map(h => el("span", { class: "h h-" + h, "data-h": h })));
    const canvasWrap = el("div", { class: "croppage" });
    let k = 1; // CSS pixels per point
    const inputs = {};
    const sizeOut = el("div", { class: "cropsize" });

    const place = () => {
      const { t: T, r: R, b: B, l: Lf } = st.m;
      Object.assign(box.style, { left: Lf * k + "px", top: T * k + "px", width: (st.pw - Lf - R) * k + "px", height: (st.ph - T - B) * k + "px" });
      for (const s of ["t", "r", "b", "l"]) if (document.activeElement !== inputs[s]) inputs[s].value = (st.m[s] / PT_PER_MM).toFixed(1);
      sizeOut.textContent = L({ zh: "裁切後 ", en: "Result " }) + ((st.pw - Lf - R) / PT_PER_MM).toFixed(1) + " × " + ((st.ph - T - B) / PT_PER_MM).toFixed(1) + " mm";
    };
    const setRect = (x, y, w, h) => {   // in points, clamped to the page
      w = Math.max(10, Math.min(st.pw, w)); h = Math.max(10, Math.min(st.ph, h));
      x = Math.max(0, Math.min(st.pw - w, x)); y = Math.max(0, Math.min(st.ph - h, y));
      st.m = { l: x, t: y, r: st.pw - x - w, b: st.ph - y - h };
      place();
    };
    const fitRatio = () => {
      const q = ratioOf(st.ratio, st.pw, st.ph);
      if (!q) return;
      const cw = st.pw - st.m.l - st.m.r, ch = st.ph - st.m.t - st.m.b, cx = st.m.l + cw / 2, cy = st.m.t + ch / 2;
      let w = cw, h = cw / q;
      if (h > ch) { h = ch; w = ch * q; }
      if (w < 30 || h < 30) { w = st.pw; h = st.pw / q; if (h > st.ph) { h = st.ph; w = st.ph * q; } }
      setRect(cx - w / 2, cy - h / 2, w, h);
    };

    const show = async () => {
      canvasWrap.innerHTML = "";
      const doc = await PDFJS.doc(st.file);
      const page = await doc.getPage(st.cur + 1);
      const vp = page.getViewport({ scale: 1 });
      const prevW = st.pw, prevH = st.ph;
      st.pw = vp.width; st.ph = vp.height;
      if (prevW && (Math.abs(prevW - st.pw) > 1 || Math.abs(prevH - st.ph) > 1)) {
        // other page size: keep the margins but make sure the box still fits
        st.m.r = Math.min(st.m.r, st.pw - st.m.l - 10); st.m.b = Math.min(st.m.b, st.ph - st.m.t - 10);
      }
      const maxW = Math.min(view.clientWidth - 40, 760), maxH = window.innerHeight * 0.66;
      const w = Math.max(200, Math.min(maxW, maxH * st.pw / st.ph));
      k = w / st.pw;
      const c = await PDFJS.render(st.file, st.cur, w);
      c.style.width = w + "px"; c.style.height = (w * st.ph / st.pw) + "px";
      canvasWrap.append(c, box);
      canvasWrap.style.width = w + "px";
      pageNo.textContent = (st.cur + 1) + " / " + st.n;
      place();
    };

    // dragging the box and its handles
    box.addEventListener("pointerdown", e => {
      e.preventDefault();
      const h = e.target.dataset.h || "move";
      const sx = e.clientX, sy = e.clientY;
      const x0 = st.m.l, y0 = st.m.t, w0 = st.pw - st.m.l - st.m.r, h0 = st.ph - st.m.t - st.m.b;
      const q = ratioOf(st.ratio, st.pw, st.ph);
      box.setPointerCapture(e.pointerId);
      box.classList.add("active");
      const move = ev => {
        const dx = (ev.clientX - sx) / k, dy = (ev.clientY - sy) / k;
        if (h === "move") return setRect(x0 + dx, y0 + dy, w0, h0);
        if (ev.shiftKey) { // Shift: keep the centre where it is, both sides move together
          const cx = x0 + w0 / 2, cy = y0 + h0 / 2;
          let nw = w0, nh = h0;
          if (h.includes("e")) nw = w0 + 2 * dx;
          if (h.includes("w")) nw = w0 - 2 * dx;
          if (h.includes("s")) nh = h0 + 2 * dy;
          if (h.includes("n")) nh = h0 - 2 * dy;
          if (q) {
            if (h === "n" || h === "s") nw = nh * q;
            else if (h === "e" || h === "w") nh = nw / q;
            else if (nw / q > nh) nh = nw / q; else nw = nh * q;
          }
          const maxW = 2 * Math.min(cx, st.pw - cx), maxH = 2 * Math.min(cy, st.ph - cy);
          const f = Math.min(1, maxW / nw, maxH / nh); // shrink both together so the ratio stays
          nw = Math.max(10, nw * (q ? f : 1)); nh = Math.max(10, nh * (q ? f : 1));
          nw = Math.min(nw, maxW); nh = Math.min(nh, maxH);
          return setRect(cx - nw / 2, cy - nh / 2, nw, nh);
        }
        let x = x0, y = y0, w = w0, hh = h0;
        if (h.includes("e")) w = Math.min(st.pw - x0, Math.max(10, w0 + dx));
        if (h.includes("s")) hh = Math.min(st.ph - y0, Math.max(10, h0 + dy));
        if (h.includes("w")) { const nx = Math.max(0, Math.min(x0 + w0 - 10, x0 + dx)); w = x0 + w0 - nx; x = nx; }
        if (h.includes("n")) { const ny = Math.max(0, Math.min(y0 + h0 - 10, y0 + dy)); hh = y0 + h0 - ny; y = ny; }
        if (q) {
          if (h === "n" || h === "s") { const nw = hh * q; x = x0 + (w0 - nw) / 2; w = nw; }
          else if (h === "e" || h === "w") { const nh = w / q; y = y0 + (h0 - nh) / 2; hh = nh; }
          else { // corner: follow the larger change, keep the opposite corner fixed
            if (w / q > hh) hh = w / q; else w = hh * q;
            if (h.includes("w")) x = x0 + w0 - w;
            if (h.includes("n")) y = y0 + h0 - hh;
          }
          if (x < 0 || y < 0 || x + w > st.pw + .01 || y + hh > st.ph + .01) return;
        }
        setRect(x, y, w, hh);
      };
      const up = () => { box.removeEventListener("pointermove", move); box.removeEventListener("pointerup", up); box.classList.remove("active"); };
      box.addEventListener("pointermove", move);
      box.addEventListener("pointerup", up);
    });

    const auto = async () => {
      const c = await PDFJS.render(st.file, st.cur, 500);
      const g = c.getContext("2d"), { width: W, height: H } = c, d = g.getImageData(0, 0, W, H).data;
      let x0 = W, y0 = H, x1 = -1, y1 = -1;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4;
        if (d[i] < 235 || d[i + 1] < 235 || d[i + 2] < 235) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      }
      if (x1 < 0) return toast(L({ zh: "此頁為空白", en: "This page is blank" }));
      const s = st.pw / W, pad = 3 * PT_PER_MM;
      st.ratio = "free"; ratioSel.set("free");
      setRect(x0 * s - pad, y0 * s - pad, (x1 - x0) * s + 2 * pad, (y1 - y0) * s + 2 * pad);
    };

    const save = async () => {
      try {
        const doc = await loadPdf(st.file);
        const pages = doc.getPages();
        const pick = st.apply === "current" ? [st.cur] : pages.map((_, i) => i).filter(i => st.apply === "all" || (st.apply === "odd" ? i % 2 === 0 : i % 2 === 1));
        const shown = [st.m.t, st.m.r, st.m.b, st.m.l];
        for (const i of pick) {
          const page = pages[i], mb = page.getMediaBox(), cb = page.getCropBox(), q = rotOf(page) / 90;
          const [T, R, B, Lf] = [0, 1, 2, 3].map(j => shown[(j + q) % 4]);
          const base = cb || mb;
          if (Lf + R >= base.width || T + B >= base.height) continue;
          const box = [base.x + Lf, base.y + B, base.width - Lf - R, base.height - T - B];
          page.setCropBox(...box);
          page.setMediaBox(...box);
        }
        showResults(results, [pdfOut(await doc.save(), baseName(st.file.name) + "_cropped.pdf")]);
      } catch (e) { results.innerHTML = ""; results.append(el("div", { class: "error" }, e.message)); }
    };

    const ratioSel = ratioPicker({ ids: RATIO_IDS, value: "free", onChange: id => { st.ratio = id; fitRatio(); } });
    const pageNo = el("span", { class: "pageno" });
    const marginInput = (s, label) => {
      const i = el("input", { type: "number", step: 0.5, min: 0 });
      i.oninput = () => {
        const v = parseFloat(i.value);
        if (isNaN(v) || v < 0) return;
        const m = { ...st.m, [s]: v * PT_PER_MM };
        if (m.l + m.r > st.pw - 10 || m.t + m.b > st.ph - 10) return;
        st.ratio = "free"; ratioSel.set("free");
        st.m = m; place();
      };
      inputs[s] = i;
      return el("div", { class: "opt" }, el("label", {}, label), el("div", { class: "inp" }, i, el("span", { class: "unit" }, "mm")));
    };

    const load = async fs => {
      const f = fs.find(x => accepts(PDF, x));
      if (!f) return;
      try { st.n = await PDFJS.pageCount(f); } catch (e) { return toast(t("err.pdf")); }
      st.file = f; st.cur = 0; st.pw = 0;
      draw();
      await show();
      if (!st.m.t && !st.m.r && !st.m.b && !st.m.l) { const d = 10 * PT_PER_MM; st.m = { t: d, r: d, b: d, l: d }; place(); }
    };

    const draw = () => {
      work.innerHTML = "";
      if (!st.file) { work.append(dropStage({ accept: PDF, multiple: false, onFiles: load, iconName: "crop" })); return; }
      view.innerHTML = "";
      view.append(el("div", { class: "pagenav" },
        btn("chevLeft", null, () => { if (st.cur > 0) { st.cur--; show(); } }, "icon"), pageNo,
        btn("chevRight", null, () => { if (st.cur < st.n - 1) { st.cur++; show(); } }, "icon")), canvasWrap);
      const applySeg = el("div", { class: "seg" }, [["all", { zh: "全部", en: "All" }], ["odd", { zh: "奇數", en: "Odd" }], ["even", { zh: "偶數", en: "Even" }], ["current", { zh: "這頁", en: "This" }]].map(([v, lab]) =>
        el("button", { class: st.apply === v ? "on" : "", onclick: e => { st.apply = v; $$("button", applySeg).forEach(b => b.classList.toggle("on", b === e.currentTarget)); } }, L(lab))));
      work.append(el("div", { class: "split2" },
        el("div", { class: "main-col" }, el("div", { class: "bar" }, el("span", { class: "fileline", title: st.file.name }, icon("file", 16), st.file.name), changeBtn(PDF, load)), view, results),
        el("div", { class: "side note-paper" },
          el("div", { class: "side-title" }, icon("sliders", 16), t("options")),
          el("div", { class: "optgrid" },
            el("div", { class: "opt" }, el("label", {}, L({ zh: "比例", en: "Ratio" })), ratioSel),
            el("div", { class: "margins" }, marginInput("t", L({ zh: "上", en: "Top" })), marginInput("b", L({ zh: "下", en: "Bottom" })),
              marginInput("l", L({ zh: "左", en: "Left" })), marginInput("r", L({ zh: "右", en: "Right" }))),
            el("div", { class: "opt" }, el("label", {}, L({ zh: "套用到", en: "Apply to" })), applySeg)),
          sizeOut,
          btn("wand", L({ zh: "自動切掉白邊", en: "Trim white margins" }), auto, "ghost"),
          btn("crop", L({ zh: "裁切並存檔", en: "Crop and save" }), save, "primary big"))));
    };
    const onResize = () => { if (st.file && body.isConnected) show(); };
    window.addEventListener("resize", onResize);
    body.append(work);
    setPageDrop(PDF, load);
    draw();
    if (incoming) load(incoming);
    return () => window.removeEventListener("resize", onResize);
  };
}

// =====================================================================================================
// layout tools with a live preview: booklet, pages per sheet, page numbers, watermark

function previewTool(tool, cfg) {
  return (body, incoming) => {
    body.append(toolHead(tool));
    const work = el("div", { class: "work" });
    const opts = Prefs.get(tool.id, cfg.defaults);
    const fileKeys = cfg.schema.filter(s => s.type === "file").map(s => s.key);
    fileKeys.forEach(k => { opts[k] = null; }); // files are not remembered between visits
    const persist = () => Prefs.set(tool.id, Object.fromEntries(Object.entries(opts).filter(([k]) => !fileKeys.includes(k))));
    let file = null, srcBytes = null, last = null, timer = 0, gen = 0, optBox = null;
    const pv = el("div", { class: "pvgrid" });
    const results = el("div", { class: "results" });
    const info = el("span", { class: "count" });

    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        const my = ++gen;
        pv.classList.add("busy");
        try {
          const bytes = await cfg.build(srcBytes, opts, file);
          if (my !== gen) return;
          last = bytes;
          const f = new File([bytes], "preview.pdf", { type: "application/pdf" });
          const n = await PDFJS.pageCount(f);
          info.textContent = t("pages", { n });
          pv.innerHTML = "";
          // page numbers and watermarks are seen on whole pages, as large as in Edit PDF
          pv.classList.toggle("big", !!cfg.big);
          const w = cfg.big ? Math.round(Math.min(1100, (pv.clientWidth || 760) * (devicePixelRatio || 1))) : 360;
          for (let i = 0; i < Math.min(n, cfg.previewPages || 6); i++) {
            pv.append(el("figure", { class: "pv pop", style: { animationDelay: i * 50 + "ms" } }, pageThumb(f, i, w), el("figcaption", {}, cfg.caption ? cfg.caption(i, n) : String(i + 1))));
          }
          results.innerHTML = "";
        } catch (e) { pv.innerHTML = ""; pv.append(el("div", { class: "error" }, e.message)); }
        pv.classList.remove("busy");
      }, 220);
    };
    const save = () => {
      if (!last) return;
      showResults(results, [pdfOut(last, baseName(file.name) + cfg.suffix)]);
      results.scrollIntoView({ behavior: REDUCED ? "auto" : "smooth", block: "nearest" });
    };
    const load = async fs => {
      const f = fs.find(x => accepts(PDF, x));
      if (!f) return;
      file = f; srcBytes = await readBytes(f);
      draw();
      refresh();
    };
    const draw = () => {
      work.innerHTML = "";
      if (!file) { work.append(dropStage({ accept: PDF, multiple: false, onFiles: load, iconName: tool.icon })); return; }
      work.append(el("div", { class: "split2" },
        el("div", { class: "main-col" }, el("div", { class: "bar" }, el("span", { class: "fileline", title: file.name }, icon("file", 16), file.name), changeBtn(PDF, load), el("span", { class: "grow" }), el("span", { class: "tag" }, t("preview")), info), results, pv),
        el("div", { class: "side note-paper" },
          el("div", { class: "side-title" }, icon("sliders", 16), t("options")),
          optBox = el("div", {}, optionsPanel(cfg.schema, opts, () => { persist(); refresh(); })),
          cfg.note ? el("p", { class: "aside" }, L(cfg.note)) : null,
          btn("download", L({ zh: "存檔", en: "Save" }), save, "primary big"))));
    };
    body.append(work);
    // a tool with an image option also takes images dropped on the page (once a PDF is open)
    setPageDrop(PDF + (cfg.imageKey ? ",image/*" : ""), fs => {
      const img = cfg.imageKey && fs.find(f => f.type.startsWith("image/"));
      if (img && file) {
        opts[cfg.imageKey] = img;
        if (cfg.onImage) cfg.onImage(opts);
        optBox.replaceChildren(optionsPanel(cfg.schema, opts, () => { persist(); refresh(); }));
        refresh();
      }
      if (fs.some(f => accepts(PDF, f))) load(fs);
    });
    draw();
    if (incoming) load(incoming);
  };
}

async function buildBooklet(bytes, o) {
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const n = src.getPageCount(), N = Math.ceil(n / 4) * 4, srcPages = src.getPages();
  const out = await PDFDocument.create();
  const embs = await out.embedPdf(bytes, src.getPageIndices());
  let W, H;
  if (o.paper === "auto") { const [w, h] = shownSize(srcPages[0]); W = 2 * w; H = h; } else [H, W] = paperPt(o.paper);
  const put = (page, idx, left) => { if (idx < n) drawFitted(page, embs[idx], rotOf(srcPages[idx]), left ? 0 : W / 2, 0, W / 2, H); };
  for (let k = 0; k < N / 4; k++) {
    for (let [l, r] of [[N - 1 - 2 * k, 2 * k], [2 * k + 1, N - 2 - 2 * k]]) {
      if (o.rtl) [l, r] = [r, l];
      const page = out.addPage([W, H]);
      put(page, l, true); put(page, r, false);
      if (o.guide) page.drawLine({ start: { x: W / 2, y: 0 }, end: { x: W / 2, y: 8 }, thickness: .5, color: rgb(.6, .6, .6) });
    }
  }
  return out.save();
}

async function buildNup(bytes, o) {
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const n = src.getPageCount(), srcPages = src.getPages(), per = +o.per;
  const out = await PDFDocument.create();
  const embs = await out.embedPdf(bytes, src.getPageIndices());
  const [sw, sh] = shownSize(srcPages[0]);
  let [cols, rows] = { 2: [2, 1], 4: [2, 2], 6: [2, 3], 8: [2, 4], 9: [3, 3] }[per];
  let [pw, ph] = paperPt(o.paper);
  if (per === 2) [pw, ph] = [ph, pw];
  if (sw > sh) { [cols, rows] = [rows, cols]; [pw, ph] = [ph, pw]; }
  const m = 14, cw = (pw - 2 * m) / cols, ch = (ph - 2 * m) / rows;
  for (let i = 0; i < n; i += per) {
    const page = out.addPage([pw, ph]);
    for (let j = 0; j < per && i + j < n; j++) {
      const c = j % cols, r = Math.floor(j / cols), x = m + c * cw, y = ph - m - (r + 1) * ch;
      drawFitted(page, embs[i + j], rotOf(srcPages[i + j]), x + 3, y + 3, cw - 6, ch - 6);
      if (o.border) page.drawRectangle({ x: x + 1, y: y + 1, width: cw - 2, height: ch - 2, borderColor: rgb(.6, .6, .6), borderWidth: .5 });
    }
  }
  return out.save();
}

/** Page numbers are drawn as small pictures of the text (so any font and any script works, as with the watermark),
 * at 6 pixels per point; the same text on several pages is embedded once. */
async function buildNumbers(bytes, o) {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const pages = doc.getPages(), first = Math.max(1, Math.round(o.first || 1)) - 1, start = Math.round(o.start ?? 1);
  const total = pages.length - first + start - 1, m = (o.margin || 0) * PT_PER_MM, size = o.size || 11;
  const fmt = String(o.format ?? "").trim() ? String(o.format) : "{n}";
  const cache = new Map();
  for (let i = first; i < pages.length; i++) {
    const page = pages[i];
    const text = fmt.replaceAll("{n}", i - first + start).replaceAll("{total}", total);
    if (!cache.has(text)) {
      const mark = await textImage(text, size, 0, "#000000", false, 6);
      cache.set(text, { mark, img: await doc.embedPng(mark.bytes) });
    }
    const { mark, img } = cache.get(text), w = mark.w, h = mark.h;
    const [W, H] = shownSize(page);
    let pos = o.pos;
    if (pos === "out") pos = i % 2 === 0 ? "br" : "bl";
    const half = size * 0.36;   // the picture has room above and below the digits: the margin is measured to the digits
    const cx = pos[1] === "c" ? W / 2 : pos[1] === "r" ? W - m - w / 2 : m + w / 2;
    const cy = pos[0] === "b" ? m + half : H - m - half;
    const p = centredAt(page, cx, cy, w, h);
    page.drawImage(img, { x: p.x, y: p.y, width: w, height: h, rotate: p.rotate });
  }
  return doc.save();
}

/** Text drawn on a canvas in the chosen font pair (any script), rotated; PNG bytes and its size in points.
 * k: pixels per point (the text is printed small, so it is drawn larger and shrunk when placed). */
async function textImage(text, size, angle, color, bold = true, k = 4) {
  await fontsReady();
  const font = `${bold ? "bold " : ""}${size * k}px ${fontStack()}`;
  const probe = el("canvas").getContext("2d");
  probe.font = font;
  const tw = probe.measureText(text).width, th = size * k * 1.25, a = angle * Math.PI / 180;
  const W = Math.ceil(Math.abs(tw * Math.cos(a)) + Math.abs(th * Math.sin(a))) + 4;
  const H = Math.ceil(Math.abs(tw * Math.sin(a)) + Math.abs(th * Math.cos(a))) + 4;
  const c = el("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d");
  g.translate(W / 2, H / 2); g.rotate(-a);
  g.font = font; g.fillStyle = color; g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText(text, 0, 0);
  const blob = await new Promise(r => c.toBlob(r, "image/png"));
  return { bytes: new Uint8Array(await blob.arrayBuffer()), w: W / k, h: H / k };
}

/** An image file turned by angle degrees (on a transparent background): PNG bytes and width / height.
 * maxPx: the largest the image needs to be (it is printed small, so a smaller copy is enough and far quicker to draw);
 * kept per file, so changing only the size or opacity does not redo it. */
const MARK_CACHE = new WeakMap();
async function imageMark(file, angle, maxPx = 2000) {
  const key = angle + "/" + maxPx, cached = MARK_CACHE.get(file);
  if (cached && cached.key === key) return cached.mark;
  let bmp;
  try { bmp = await createImageBitmap(file, { imageOrientation: "from-image" }); }
  catch (e) { throw new Error(L({ zh: "無法開啟圖片", en: "Cannot open this image" })); }
  const a = angle * Math.PI / 180, s = Math.min(1, maxPx / Math.max(bmp.width, bmp.height));
  const w = bmp.width * s, h = bmp.height * s;
  const W = Math.ceil(Math.abs(w * Math.cos(a)) + Math.abs(h * Math.sin(a))), H = Math.ceil(Math.abs(w * Math.sin(a)) + Math.abs(h * Math.cos(a)));
  const c = el("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d");
  g.translate(W / 2, H / 2); g.rotate(-a);
  g.drawImage(bmp, -w / 2, -h / 2, w, h);
  const blob = await new Promise(r => c.toBlob(r, "image/png"));
  bmp.close();
  const mark = { bytes: new Uint8Array(await blob.arrayBuffer()), aspect: W / H, frac: w / W }; // frac: the image's own width within the turned box
  MARK_CACHE.set(file, { key, mark });
  return mark;
}

async function buildWatermark(bytes, o) {
  const clamp = (v, lo, hi, d) => (isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d);
  const size = clamp(+o.size, 4, 400, 60), angle = clamp(+o.angle, -360, 360, 45), opacity = clamp(+o.opacity, 0.02, 1, 0.15);
  const isImage = o.kind === "image";
  if (isImage && !(o.image instanceof Blob)) throw new Error(L({ zh: "選一張圖片，或把圖片拖進來", en: "Choose an image, or drop one here" }));
  if (!isImage && !String(o.text).trim()) throw new Error(L({ zh: "請輸入文字", en: "Enter some text" }));
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  // an image mark only needs to be as sharp as 300 dpi at its printed width (the widest page, in steps so a small change reuses it)
  const widest = isImage ? Math.max(...doc.getPages().map(pg => shownSize(pg)[0])) : 0;
  const need = isImage ? Math.min(2000, Math.ceil(clamp(+o.width, 2, 100, 40) / 100 * widest / 72 * 300 / 64) * 64) : 0;
  const mark = isImage ? await imageMark(o.image, angle, need) : await textImage(o.text, size, angle, o.color);
  const img = await doc.embedPng(mark.bytes);
  for (const page of doc.getPages()) {
    const [W, H] = shownSize(page);
    // a text mark has a fixed size in points; an image mark is a share of the page width (of the image itself, before turning)
    const png = isImage ? (() => { const w = clamp(+o.width, 2, 100, 40) / 100 * W / mark.frac; return { w, h: w / mark.aspect }; })() : mark;
    const spots = [];
    if (o.tile) {
      // at least 24 pt apart and at most 200 copies per page, however small the mark is
      let sx = Math.max(24, png.w * 1.3 + 20), sy = Math.max(24, png.h * 1.3 + 20);
      const k = Math.sqrt(Math.max(1, (W / sx) * (H / sy) / 200));
      sx *= k; sy *= k;
      for (let y = sy / 2; y < H + sy / 2; y += sy) for (let x = sx / 2; x < W + sx / 2; x += sx) spots.push([x, y]);
    } else spots.push([W / 2, H / 2]);
    for (const [cx, cy] of spots) {
      const p = centredAt(page, cx, cy, png.w, png.h);
      page.drawImage(img, { x: p.x, y: p.y, width: png.w, height: png.h, rotate: p.rotate, opacity });
    }
  }
  return doc.save();
}

// =====================================================================================================
// the list

const PDF_TOOLS = [
  { id: "pages", group: { zh: "常用", en: "Common" }, icon: "layers", title: { zh: "合併・整理頁面", en: "Merge & arrange" }, brief: { zh: "合併 PDF、調整頁面順序與方向", en: "Merge PDFs, reorder and rotate pages" },
    desc: { zh: "", en: "" } },
  { id: "compress", icon: "compress", needs: ["gs"], title: { zh: "壓縮", en: "Compress" }, brief: { zh: "讓 PDF 變小", en: "Make a PDF smaller" }, desc: { zh: "降低圖片解析度，讓 PDF 變小。", en: "Make a PDF smaller by lowering image resolution." } },
  { id: "img2pdf", icon: "imagesToPdf", accept: IMG, title: { zh: "圖片轉 PDF", en: "Images to PDF" }, brief: { zh: "圖片合成 PDF", en: "Images into a PDF" }, chain: false,
    desc: { zh: "多張圖片合成 PDF，一張一頁。", en: "Images into one PDF, one per page." } },
  { id: "pdfimg", icon: "pdfToImage", title: { zh: "轉圖片・平面化", en: "To images / flatten" }, brief: { zh: "PDF 轉圖片，或平面化", en: "PDF to images, or flatten" }, desc: { zh: "每頁轉成圖片，或平面化成不能編輯的 PDF。", en: "Each page to an image, or a flattened PDF that cannot be edited." } },
  { id: "split", icon: "scissors", title: { zh: "拆分", en: "Split" }, brief: { zh: "把 PDF 拆成多個檔案", en: "Split a PDF into several files" },
    desc: { zh: "在上面選頁，拖到下面的檔案裡。每一列存成一個 PDF。", en: "Select pages above (Shift for a range, Ctrl to add) and drag them into the files below. Each row becomes a PDF." } },
  { id: "pdfedit", group: { zh: "編輯", en: "Edit" }, icon: "pen", title: { zh: "編輯 PDF", en: "Edit PDF" }, brief: { zh: "加文字、圖片、簽名、貼圖", en: "Add text, images, signatures, stickers" },
    desc: { zh: "在頁面上加文字、圖片、簽名、貼圖和形狀。", en: "Put text, images, signatures, stickers and shapes on the pages." } },
  { id: "redact", icon: "redact", title: { zh: "塗黑遮蔽", en: "Redact" }, brief: { zh: "把文字真的刪掉並塗黑", en: "Remove text for good and black it out" },
    desc: { zh: "選取文字、拉框或搜尋，把內容刪掉並蓋上黑框。", en: "Select text, drag boxes or search, then remove the content under black boxes." } },
  { id: "pagenum", icon: "hash", title: { zh: "頁碼", en: "Page numbers" }, brief: { zh: "加上頁碼", en: "Add page numbers" }, desc: { zh: "加上頁碼。", en: "Add page numbers." } },
  { id: "watermark", icon: "stamp", title: { zh: "浮水印", en: "Watermark" }, brief: { zh: "加上文字或圖片浮水印", en: "Add a text or image watermark" }, desc: { zh: "加上文字或圖片浮水印。", en: "Add a text or image watermark." } },
  { id: "protect", group: { zh: "密碼", en: "Password" }, icon: "lock", needs: ["pdfcrypt"], title: { zh: "加密碼", en: "Add password" }, brief: { zh: "設定開啟密碼", en: "Set an open password" }, desc: { zh: "設定開啟密碼。", en: "Set a password to open the PDF." } },
  { id: "unlock", icon: "unlock", needs: ["pdfcrypt"], title: { zh: "移除密碼", en: "Remove password" }, brief: { zh: "移除開啟密碼", en: "Remove the password" }, desc: { zh: "移除開啟密碼。", en: "Remove the password." } },
  { id: "crop", group: { zh: "列印排版", en: "Print layout" }, icon: "crop", title: { zh: "裁切", en: "Crop" }, brief: { zh: "裁掉頁面邊界", en: "Trim page margins" },
    desc: { zh: "拖框或輸入邊界，可鎖定 A4、Letter 等比例。", en: "Drag the box or type the margins; lock to A4, Letter and more. Hold Shift to resize from the centre." } },
  { id: "nup", icon: "grid", title: { zh: "一張印多頁", en: "Pages per sheet" }, brief: { zh: "多頁印在一張紙上", en: "Several pages on one sheet" }, desc: { zh: "多頁縮印在同一張紙上。", en: "Several pages on one sheet." } },
  { id: "booklet", icon: "book", title: { zh: "小冊子", en: "Booklet" }, brief: { zh: "排成對折小冊子", en: "Lay out a folded booklet" },
    desc: { zh: "排成對折裝訂的小冊子，雙面列印選「短邊翻頁」。", en: "Lay out pages for a folded booklet; print duplex, flipping on the short edge." } },
  { id: "flip", icon: "printer", title: { zh: "影印機翻面", en: "Printer flip" }, brief: { zh: "雙面列印背面預先轉 180°", en: "Pre-rotate back sides for duplex printing" },
    desc: { zh: "雙面列印的背面預先轉 180°。", en: "Pre-rotate the back sides for duplex printing." } },
];

const T = id => PDF_TOOLS.find(x => x.id === id);

T("pages").mount = workbench(T("pages"));
T("split").mount = splitter(T("split"));
T("crop").mount = cropper(T("crop"));

T("flip").mount = simpleTool(T("flip"), {
  accept: PDF, multiple: true, autorun: true, stageIcon: "printer",
  defaults: { which: "even" },
  schema: [{ key: "which", type: "select", label: { zh: "轉哪些頁", en: "Turn" }, choices: [["even", { zh: "偶數頁", en: "Even pages" }], ["odd", { zh: "奇數頁", en: "Odd pages" }]] }],
  runLabel: { zh: "再做一次", en: "Run again" },
  async run(files, o) {
    const outs = [];
    for (const f of files) {
      const doc = await loadPdf(f);
      doc.getPages().forEach((p, i) => { if (i % 2 === (o.which === "odd" ? 0 : 1)) p.setRotation(degrees(rotOf(p) + 180)); });
      outs.push({ name: baseName(f.name) + "_flipped.pdf", bytes: await doc.save() });
    }
    return bundle(outs, "flipped.zip", "application/pdf");
  },
});

T("booklet").mount = previewTool(T("booklet"), {
  defaults: { paper: "A4", rtl: false, guide: false }, suffix: "_booklet.pdf", build: buildBooklet, previewPages: 8,
  caption: (i) => L({ zh: `第 ${Math.floor(i / 2) + 1} 張・${i % 2 ? "背面" : "正面"}`, en: `Sheet ${Math.floor(i / 2) + 1} · ${i % 2 ? "back" : "front"}` }),
  note: { zh: "不足 4 的倍數會補空白頁。", en: "Blank pages fill up to a multiple of 4." },
  schema: [
    { key: "paper", type: "ratio", list: paperList("A4", "A3", "Letter", "auto"), mine: "paper", label: { zh: "紙張", en: "Sheet" } },
    { key: "rtl", type: "check", label: { zh: "右翻（直排書）", en: "Right-to-left" } },
    { key: "guide", type: "check", label: { zh: "對折記號", en: "Fold mark" } },
  ],
});

T("nup").mount = previewTool(T("nup"), {
  defaults: { per: "2", paper: "A4", border: false }, suffix: "_nup.pdf", build: buildNup,
  schema: [
    { key: "per", type: "select", dropdown: false, label: { zh: "每張幾頁", en: "Per sheet" }, choices: [["2", "2"], ["4", "4"], ["6", "6"], ["9", "9"]] },
    { key: "paper", type: "ratio", list: paperList("A4", "A3", "Letter"), mine: "paper", label: { zh: "紙張", en: "Sheet" } },
    { key: "border", type: "check", label: { zh: "邊框", en: "Borders" } },
  ],
});

T("pagenum").mount = previewTool(T("pagenum"), {
  defaults: { pos: "bc", format: "{n}", first: 1, start: 1, size: 11, margin: 10 }, suffix: "_numbered.pdf", build: buildNumbers, previewPages: 4, big: true,
  schema: [
    { key: "pos", type: "select", label: { zh: "位置", en: "Position" }, choices: [
      ["bc", { zh: "下・中", en: "Bottom centre" }], ["br", { zh: "下・右", en: "Bottom right" }], ["bl", { zh: "下・左", en: "Bottom left" }],
      ["tc", { zh: "上・中", en: "Top centre" }], ["tr", { zh: "上・右", en: "Top right" }], ["tl", { zh: "上・左", en: "Top left" }],
      ["out", { zh: "外側（奇右偶左）", en: "Outside (odd right, even left)" }]] },
    { key: "format", type: "text", label: { zh: "格式", en: "Format" }, placeholder: "{n} / {total}",
      presets: () => [["{n}", "1"], ["- {n} -", "- 1 -"], ["{n} / {total}", "1 / 10"],
        ...(LANG === "zh" ? [["第 {n} 頁", "第 1 頁"], ["第 {n} 頁，共 {total} 頁", "第 1 頁，共 10 頁"]] : [["Page {n}", "Page 1"], ["Page {n} of {total}", "Page 1 of 10"]])] },
    { key: "first", type: "number", label: { zh: "從第幾頁開始", en: "Start on page" }, min: 1 },
    { key: "start", type: "number", label: { zh: "第一個號碼", en: "First number" } },
    { key: "size", type: "number", label: { zh: "字型大小", en: "Font size" }, min: 4, max: 72, unit: "pt" },
    { key: "margin", type: "number", label: { zh: "離邊緣", en: "From the edge" }, min: 0, max: 100, unit: "mm" },
  ],
});

T("watermark").mount = previewTool(T("watermark"), {
  defaults: { kind: "text", get text() { return L({ zh: "機密", en: "CONFIDENTIAL" }); }, size: 60, image: null, width: 40, angle: 45, opacity: 0.15, color: "#b23a2a", tile: false },
  suffix: "_watermark.pdf", build: buildWatermark, previewPages: 2, big: true,
  imageKey: "image", onImage: o => { o.kind = "image"; },
  schema: [
    { key: "kind", type: "select", label: { zh: "浮水印", en: "Watermark" }, choices: [["text", { zh: "文字", en: "Text" }], ["image", { zh: "圖片", en: "Image" }]] },
    { key: "text", type: "text", label: { zh: "文字", en: "Text" }, show: o => o.kind !== "image" },
    { key: "size", type: "number", label: { zh: "大小", en: "Size" }, min: 6, max: 400, unit: "pt", show: o => o.kind !== "image" },
    { key: "color", type: "color", label: { zh: "顏色", en: "Colour" }, show: o => o.kind !== "image" },
    { key: "image", type: "file", accept: "image/*", label: { zh: "圖片", en: "Image" }, show: o => o.kind === "image" },
    { key: "width", type: "number", label: { zh: "寬度", en: "Width" }, min: 2, max: 100, unit: { zh: "% 頁寬", en: "% of page" }, show: o => o.kind === "image" },
    { key: "angle", type: "number", label: { zh: "角度", en: "Angle" }, min: -180, max: 180, unit: "°" },
    { key: "opacity", type: "spectrum", alpha: o => o.kind === "image" ? "#24211c" : o.color, label: { zh: "不透明度", en: "Opacity" }, min: 0.05, max: 1, step: 0.05, marks: [0.15, 0.3, 0.5, 1], ends: [{ zh: "透明", en: "Clear" }, { zh: "不透明", en: "Solid" }] },
    { key: "tile", type: "check", label: { zh: "鋪滿整頁", en: "Tile" } },
  ],
});

T("img2pdf").mount = simpleTool(T("img2pdf"), {
  accept: IMG, multiple: true, ordered: true, stageIcon: "imagesToPdf",
  defaults: { size: "A4", margin: 10, quality: 90 }, runLabel: { zh: "做成 PDF", en: "Make PDF" },
  schema: [
    { key: "size", type: "ratio", list: paperList("A4", "A5", "Letter", "fit"), mine: "paper", label: { zh: "頁面", en: "Page" } },
    { key: "margin", type: "number", label: { zh: "邊界", en: "Margin" }, min: 0, max: 50, unit: "mm" },
    { key: "quality", label: { zh: "JPEG 品質", en: "JPEG quality" }, type: "spectrum", min: 30, max: 100, marks: [50, 75, 90], ends: [{ zh: "檔案小", en: "Smaller" }, { zh: "清楚", en: "Sharper" }], reverse: true },
  ],
  async run(files, o, progress) {
    const out = await PDFDocument.create();
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      let bmp;
      try { bmp = await createImageBitmap(f, { imageOrientation: "from-image" }); }
      catch (e) { throw new Error(f.name + L({ zh: "：瀏覽器無法開啟此格式，請先用「格式轉換」轉成 JPG", en: ": the browser cannot open this image; convert it to JPG first" })); }
      const c = el("canvas"); c.width = bmp.width; c.height = bmp.height;
      const g = c.getContext("2d"), png = /png|gif|webp/i.test(f.type);
      if (!png) { g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); }
      g.drawImage(bmp, 0, 0);
      const bytes = new Uint8Array(await (await new Promise(r => c.toBlob(r, png ? "image/png" : "image/jpeg", o.quality / 100))).arrayBuffer());
      const img = png ? await out.embedPng(bytes) : await out.embedJpg(bytes);
      const m = o.margin * PT_PER_MM;
      if (o.size === "fit") {
        const w = bmp.width * .75, h = bmp.height * .75;
        out.addPage([w + 2 * m, h + 2 * m]).drawImage(img, { x: m, y: m, width: w, height: h });
      } else {
        let [W, H] = paperPt(o.size);
        if (bmp.width > bmp.height) [W, H] = [H, W];
        const s = Math.min((W - 2 * m) / bmp.width, (H - 2 * m) / bmp.height), w = bmp.width * s, h = bmp.height * s;
        out.addPage([W, H]).drawImage(img, { x: (W - w) / 2, y: (H - h) / 2, width: w, height: h });
      }
      progress((i + 1) / files.length);
    }
    return [pdfOut(await out.save(), baseName(files[0].name) + ".pdf")];
  },
});

T("pdfimg").mount = simpleTool(T("pdfimg"), {
  accept: PDF, multiple: true, stageIcon: "pdfToImage", defaults: { out: "zip", dpi: "150", format: "png", quality: 85 }, runLabel: { zh: "開始", en: "Run" },
  schema: [
    { key: "out", type: "select", label: { zh: "得到", en: "Output" }, choices: [
      ["files", { zh: "個別圖片", en: "Separate images" }], ["zip", { zh: "圖片打包 zip", en: "Images in a zip" }], ["pdf", { zh: "平面化 PDF", en: "Flattened PDF" }]] },
    { key: "dpi", type: "select", label: { zh: "解析度", en: "Resolution" }, choices: [["96", "96 dpi"], ["150", { zh: "螢幕（150 dpi）", en: "Screen (150 dpi)" }], ["200", "200 dpi"], ["300", { zh: "印刷（300 dpi）", en: "Print (300 dpi)" }]] },
    { key: "format", type: "select", label: { zh: "圖片格式", en: "Image format" }, choices: [["png", "PNG"], ["jpg", "JPEG"]] },
    { key: "quality", label: { zh: "JPEG 品質", en: "JPEG quality" }, type: "spectrum", min: 30, max: 100, marks: [50, 75, 90], ends: [{ zh: "檔案小", en: "Smaller" }, { zh: "清楚", en: "Sharper" }], reverse: true, show: o => o.format === "jpg" },
  ],
  async run(files, o, progress) {
    const jpg = o.format === "jpg", ext = jpg ? "jpg" : "png", mime = jpg ? "image/jpeg" : "image/png";
    const images = [], pdfs = [];
    let done = 0, totalPages = 0;
    for (const f of files) totalPages += await PDFJS.pageCount(f);
    for (const f of files) {
      const src = await PDFJS.doc(f), out = o.out === "pdf" ? await PDFDocument.create() : null;
      for (let i = 0; i < src.numPages; i++) {
        const page = await src.getPage(i + 1);
        const size = page.getViewport({ scale: 1 }); // page size in points, already turned by its rotation
        const vp = page.getViewport({ scale: +o.dpi / 72 });
        const c = el("canvas"); c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
        const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
        // annotations and form fields are drawn into the image too
        await page.render({ canvasContext: g, viewport: vp, annotationMode: PDFJS.lib.AnnotationMode.ENABLE_FORMS }).promise;
        const bytes = new Uint8Array(await (await new Promise(r => c.toBlob(r, mime, (o.quality || 85) / 100))).arrayBuffer());
        if (out) {
          const img = jpg ? await out.embedJpg(bytes) : await out.embedPng(bytes);
          out.addPage([size.width, size.height]).drawImage(img, { x: 0, y: 0, width: size.width, height: size.height });
        } else images.push({ name: `${baseName(f.name)}_${String(i + 1).padStart(3, "0")}.${ext}`, bytes });
        progress(++done / totalPages);
      }
      if (out) pdfs.push({ name: baseName(f.name) + "_flat.pdf", bytes: await out.save() });
    }
    if (o.out === "pdf") return bundle(pdfs, "flattened.zip", "application/pdf");
    if (o.out === "files") return images.map(x => ({ name: x.name, blob: new Blob([x.bytes], { type: mime }) }));
    return [{ name: (files.length === 1 ? baseName(files[0].name) : "pages") + "_images.zip", blob: makeZip(images) }];
  },
});

T("compress").mount = simpleTool(T("compress"), {
  accept: PDF, multiple: true, needs: ["gs"], stageIcon: "compress", defaults: { level: "ebook" }, runLabel: { zh: "壓縮", en: "Compress" },
  schema: [{ key: "level", type: "select", label: { zh: "程度", en: "Level" }, choices: [["screen", { zh: "最小（72 dpi）", en: "Smallest (72 dpi)" }], ["ebook", { zh: "中等（150 dpi）", en: "Medium (150 dpi)" }], ["printer", { zh: "印刷（300 dpi）", en: "Print (300 dpi)" }]] }],
  run: (files, o, progress) => serverTool("pdf.compress", files, o, progress),
});

T("protect").mount = simpleTool(T("protect"), {
  accept: PDF, multiple: true, needs: ["pdfcrypt"], stageIcon: "lock", defaults: { password: "" }, runLabel: { zh: "加密碼", en: "Protect" },
  schema: [{ key: "password", type: "password", label: { zh: "密碼", en: "Password" } }],
  run: (files, o, progress) => serverTool("pdf.protect", files, o, progress),
});

T("unlock").mount = simpleTool(T("unlock"), {
  accept: PDF, multiple: true, needs: ["pdfcrypt"], stageIcon: "unlock", defaults: { password: "" }, runLabel: { zh: "移除密碼", en: "Unlock" },
  schema: [{ key: "password", type: "password", label: { zh: "密碼", en: "Password" } }],
  async run(files, o, progress) {
    // check here first: a PDF without a password is left alone, and a wrong password gets a clear message
    const lib = await PDFJS.load();
    for (const f of files) {
      const doc = await PDFDocument.load(await readBytes(f), { ignoreEncryption: true, updateMetadata: false });
      if (!doc.isEncrypted) throw new Error(f.name + L({ zh: "：此 PDF 沒有密碼", en: ": this PDF has no password" }));
      try { await (await lib.getDocument({ data: await readBytes(f), password: o.password, isEvalSupported: false }).promise).destroy(); }
      catch (e) {
        if (e.name === "PasswordException") throw new Error(f.name + L(o.password ? { zh: "：密碼錯誤", en: ": wrong password" } : { zh: "：請輸入密碼", en: ": enter the password" }));
        throw e;
      }
    }
    return serverTool("pdf.unlock", files, o, progress);
  },
});
