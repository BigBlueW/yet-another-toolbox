// Annotate an image: arrows, boxes, ellipses, freehand lines, text, mosaic, blur, pictures, stickers and a signature.
// Everything runs in the browser. Items are kept in pixels of the original image, so the saved picture has the
// original size. Selecting, moving, turning, settings and undo are shared with the PDF editor (edit-core.js).

function annotator(tool) {
  return (body, incoming) => {
    body.append(toolHead(tool));
    const work = el("div", { class: "work" });
    const results = el("div", { class: "results" });
    const host = el("div", { class: "anhost" });
    const st = { file: null, bmp: null, W: 0, H: 0, k: 1 };
    const out = { format: "png", quality: 92 };
    let layer = null, baseCanvas = null;
    // the picture is the one surface; its scale changes with the window
    const surface = { get layer() { return layer; }, get k() { return st.k; }, get W() { return st.W; }, get H() { return st.H; } };
    const core = editCore({
      unit: "px", maxSize: 2000, effects: true, textTool: true,
      last: { color: "#e0322b", lw: 2, size: 16, bold: false, strength: 50, fill: false, fillColor: "#f3d97a", fillA: 50 },
      surfaceOf: () => surface,
      defaultSurface: () => (st.file ? surface : null),
      env: () => ({ base: st.bmp, W: st.W, H: st.H }),
      active: () => st.file && body.isConnected,
    });

    // ---------------------------------------------------------------- saving
    const save = async () => {
      core.commit();
      try {
        await core.ready();
        const mime = out.format === "jpg" ? "image/jpeg" : "image/png", c = el("canvas");
        c.width = st.W; c.height = st.H;
        const g = c.getContext("2d");
        if (mime === "image/jpeg") { g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); }
        g.drawImage(st.bmp, 0, 0);
        for (const it of core.st.items) core.drawItem(g, it);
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
      core.st.items.forEach(core.place);
    };
    const buildStage = () => {
      baseCanvas = el("canvas", { class: "anbase" });
      baseCanvas.width = st.W; baseCanvas.height = st.H;
      baseCanvas.getContext("2d").drawImage(st.bmp, 0, 0);
      layer = el("div", { class: "anlayer" });
      core.hook(surface);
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
      core.reset();
      const big = Math.max(st.W, st.H), last = core.st.last;
      // the same settings carry over to the next image, only the first guess depends on its size
      if (!st.sized) { st.sized = true; Object.assign(last, { lw: Math.max(2, Math.round(big / 400)), size: Math.max(14, Math.round(big / 32)) }); }
      results.innerHTML = "";
      draw();
    };
    const draw = () => {
      work.innerHTML = "";
      if (!st.file) { work.append(dropStage({ accept: IMG, multiple: false, onFiles: load, iconName: "annotate" })); return; }
      work.append(el("div", { class: "split2" },
        el("div", { class: "main-col" }, el("div", { class: "bar" }, el("span", { class: "fileline", title: st.file.name }, icon("file", 16), st.file.name)), results, host),
        el("div", { class: "side note-paper" },
          el("div", { class: "side-title" }, icon("plus", 16), L({ zh: "加上", en: "Add" })),
          core.addRow(),
          core.props,
          core.historyRow(),
          btn("folder", t("change"), async () => load(await pickFiles(IMG, false)), "ghost"),
          optionsPanel([
            { key: "format", type: "select", label: { zh: "存成", en: "Save as" }, choices: [["png", "PNG"], ["jpg", "JPG"]] },
            { key: "quality", type: "spectrum", label: { zh: "品質", en: "Quality" }, min: 40, max: 100, marks: [70, 85, 92], ends: [{ zh: "檔案小", en: "Smaller" }, { zh: "畫質好", en: "Sharper" }], show: o => o.format === "jpg" },
          ], out),
          btn("download", L({ zh: "存檔", en: "Save" }), save, "primary big"))));
      buildStage();
      core.setTool(null);
    };

    let resizeTimer = 0;
    const onResize = () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { if (st.file && body.isConnected) layout(); }, 150); };
    window.addEventListener("resize", onResize);
    body.append(work);
    // an image opens; pictures dropped or pasted while one is open go onto it
    setPageDrop("image/*,.heic,.heif", fs => {
      if (!st.file) return load(fs);
      fs.filter(f => f.type.startsWith("image/")).forEach(f => core.addPicture(f, 0.35));
    });
    draw();
    if (incoming) load(incoming);
    return () => { core.dispose(); window.removeEventListener("resize", onResize); clearTimeout(resizeTimer); };
  };
}

M("annotate").mount = annotator(M("annotate"));
