// QR code: make one (colours, size, a picture in the middle) or read one (from an image or the camera).
// Everything happens in the page, so it works the same in the web version.

const QR_TOOL = { id: "qr", icon: "qr", accept: "-", title: { zh: "QR code", en: "QR code" },
  brief: { zh: "產生 QR code，或讀取圖片、鏡頭裡的 QR code", en: "Make a QR code, or read one from an image or the camera" },
  desc: { zh: "輸入文字或網址產生 QR code，或讀取圖片、鏡頭裡的。", en: "Make a QR code from text or a link, or read one from an image or the camera." } };
// sits after "send to device", before the Documents group
{ const i = GENERAL_TOOLS.findIndex((t, k) => k > 0 && t.group); GENERAL_TOOLS.splice(i < 0 ? GENERAL_TOOLS.length : i, 0, QR_TOOL); }

// ---------------------------------------------------------------- making one

const QR_QUIET = 4;             // empty border, in modules

/** The dark/light grid of a QR code for the text (UTF-8); level L, M, Q or H. */
function qrMatrix(text, level) {
  const old = qrcode.stringToBytes;
  qrcode.stringToBytes = qrcode.stringToBytesFuncs["UTF-8"];
  try {
    const q = qrcode(0, level);
    q.addData(text);
    q.make();
    const n = q.getModuleCount();
    return { n, dark: (x, y) => q.isDark(y, x) };
  } finally { qrcode.stringToBytes = old; }
}

/** Where the middle picture goes, in modules: its box and the pad behind it (both square, centred). */
function qrIconBox(n, frac) {
  const s = n + 2 * QR_QUIET, side = s * frac, pad = side * 0.12;
  return { s, side, pad, x: (s - side) / 2, y: (s - side) / 2 };
}

/** A picture (File) -> a PNG data URL, at most 512 px, plus its size. */
async function qrLoadIcon(file) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 512 / Math.max(bmp.width, bmp.height));
  const c = el("canvas");
  c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
  c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
  return { url: c.toDataURL("image/png"), w: c.width, h: c.height, img: await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = c.toDataURL("image/png"); }) };
}

/** The code as SVG text. o: {text, fg, bg, iconSize (% of the code), icon: {url, w, h} or null, pad} */
function qrSvg(o) {
  const level = o.icon ? "H" : "M", m = qrMatrix(o.text, level);
  const b = qrIconBox(m.n, o.iconSize / 100);
  let d = "";
  for (let y = 0; y < m.n; y++) for (let x = 0; x < m.n; x++) if (m.dark(x, y)) d += `M${x + QR_QUIET} ${y + QR_QUIET}h1v1h-1z`;
  let extra = "";
  if (o.icon) {
    const k = Math.min(b.side / o.icon.w, b.side / o.icon.h), w = o.icon.w * k, h = o.icon.h * k;
    if (o.pad) extra += `<rect x="${(b.x - b.pad).toFixed(3)}" y="${(b.y - b.pad).toFixed(3)}" width="${(b.side + 2 * b.pad).toFixed(3)}" height="${(b.side + 2 * b.pad).toFixed(3)}" rx="${(b.pad * 1.2).toFixed(3)}" fill="${o.bg}"/>`;
    extra += `<image x="${(b.s / 2 - w / 2).toFixed(3)}" y="${(b.s / 2 - h / 2).toFixed(3)}" width="${w.toFixed(3)}" height="${h.toFixed(3)}" href="${o.icon.url}"/>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${b.s} ${b.s}" width="${o.size}" height="${o.size}" shape-rendering="crispEdges"><rect width="${b.s}" height="${b.s}" fill="${o.bg}"/><path d="${d}" fill="${o.fg}"/>${extra}</svg>`;
}

/** Draws the code on a canvas of size px (sharp modules: the size is rounded to whole pixels per module). */
function qrDraw(canvas, o) {
  const level = o.icon ? "H" : "M", m = qrMatrix(o.text, level), s = m.n + 2 * QR_QUIET;
  const cell = Math.max(1, Math.round(o.size / s)), px = cell * s;
  canvas.width = canvas.height = px;
  const g = canvas.getContext("2d");
  g.fillStyle = o.bg; g.fillRect(0, 0, px, px);
  g.fillStyle = o.fg;
  for (let y = 0; y < m.n; y++) for (let x = 0; x < m.n; x++) if (m.dark(x, y)) g.fillRect((x + QR_QUIET) * cell, (y + QR_QUIET) * cell, cell, cell);
  if (o.icon) {
    const b = qrIconBox(m.n, o.iconSize / 100), u = px / s;
    if (o.pad) {
      g.fillStyle = o.bg;
      g.beginPath();
      (g.roundRect || g.rect).call(g, (b.x - b.pad) * u, (b.y - b.pad) * u, (b.side + 2 * b.pad) * u, (b.side + 2 * b.pad) * u, b.pad * 1.2 * u);
      g.fill();
    }
    const k = Math.min(b.side / o.icon.w, b.side / o.icon.h) * u, w = o.icon.w * k, h = o.icon.h * k;
    g.imageSmoothingQuality = "high";
    g.drawImage(o.icon.img, px / 2 - w / 2, px / 2 - h / 2, w, h);
  }
  return px;
}

// ---------------------------------------------------------------- reading one

let QR_JSQR = null;
/** jsQR is only fetched when the browser has no BarcodeDetector. */
function qrLoadJsqr() {
  if (typeof jsQR === "function") return Promise.resolve();
  return QR_JSQR || (QR_JSQR = new Promise((ok, no) => {
    const s = el("script", { src: "vendor/jsqr.js" });
    s.onload = ok; s.onerror = () => { QR_JSQR = null; no(new Error("jsQR")); };
    document.head.append(s);
  }));
}

/** Texts of the QR codes in an image source (ImageBitmap, canvas or video). [] if none. */
async function qrRead(src) {
  const w = src.videoWidth || src.width, h = src.videoHeight || src.height;
  if (!w || !h) return [];
  if ("BarcodeDetector" in window) {
    try {
      const found = await new BarcodeDetector({ formats: ["qr_code"] }).detect(src);
      const texts = found.map(x => x.rawValue).filter(Boolean);
      if (texts.length) return texts;
    } catch (e) { /* fall through to jsQR */ }
  }
  await qrLoadJsqr();
  const k = Math.min(1, 1200 / Math.max(w, h)), c = el("canvas");
  c.width = Math.round(w * k); c.height = Math.round(h * k);
  const g = c.getContext("2d", { willReadFrequently: true });
  g.drawImage(src, 0, 0, c.width, c.height);
  const r = jsQR(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height, { inversionAttempts: "attemptBoth" });
  return r && r.data ? [r.data] : [];
}

// ---------------------------------------------------------------- the tool

G("qr").mount = body => {
  body.append(toolHead(G("qr")));
  let mode = "make";
  const cleanups = [];
  const seg = el("div", { class: "seg" }, [["make", { zh: "產生", en: "Make" }], ["read", { zh: "讀取", en: "Read" }]].map(([v, lab]) =>
    el("button", { class: v === mode ? "on" : "", onclick: () => setMode(v) }, L(lab))));
  const area = el("div", { class: "qr-area" });
  body.append(el("div", { class: "qr-modes" }, seg), area);
  let handlers = null;       // {file(f)}: what a dropped or pasted image does in this mode

  const setMode = v => {
    mode = v;
    $$("button", seg).forEach((b, i) => b.classList.toggle("on", ["make", "read"][i] === v));
    cleanups.splice(0).forEach(f => f());
    area.replaceChildren();
    handlers = v === "make" ? makeView(area, cleanups) : readView(area, cleanups);
  };
  setPageDrop("image/*", fs => handlers && handlers.file(fs[0]));
  setMode("make");
  return () => cleanups.splice(0).forEach(f => f());
};

/** The "make" half. Returns {file} (an image given to the page becomes the middle picture). */
function makeView(area, cleanups) {
  const opts = { text: "https://", fg: "#25221d", bg: "#ffffff", size: 512, iconSize: 22, pad: true };
  let svgOk = false;
  const text = el("textarea", { rows: 4, spellcheck: "false", placeholder: L({ zh: "文字或網址", en: "Text or a link" }), oninput: () => { opts.text = text.value; draw(); } }, opts.text);
  const canvas = el("canvas", { class: "qr-canvas" });
  const warn = el("div", { class: "qr-warn" });
  const iconRow = el("div", { class: "inp filepick" });
  const iconOpts = el("div", { class: "qr-iconopts" });
  const pickIcon = async () => { const [f] = await pickFiles("image/*", false); if (f) setIcon(f); };
  const drawIconRow = () => {
    iconRow.replaceChildren(btn("image", icon_ ? L({ zh: "換一張", en: "Change" }) : L({ zh: "選圖片…", en: "Choose…" }), pickIcon, "ghost small"),
      ...(icon_ ? [btn("trash", L({ zh: "移除", en: "Remove" }), () => { icon_ = null; drawIconRow(); draw(); }, "ghost small")] : []));
    iconOpts.style.display = icon_ ? "" : "none";
  };
  let icon_ = null;
  const setIcon = async f => {
    try { icon_ = await qrLoadIcon(f); } catch (e) { return toast(L({ zh: "讀不到這張圖片", en: "Could not read that image" })); }
    drawIconRow(); draw();
  };
  const panel = optionsPanel([
    { key: "fg", type: "color", label: { zh: "前景色", en: "Foreground" } },
    { key: "bg", type: "color", label: { zh: "背景色", en: "Background" } },
    { key: "size", type: "number", label: { zh: "大小", en: "Size" }, min: 128, max: 4096, step: 64, unit: "px" },
  ], opts, () => draw());
  const iconPanel = optionsPanel([
    { key: "iconSize", type: "spectrum", label: { zh: "圖示大小", en: "Icon size" }, min: 10, max: 35, marks: [15, 22, 30] },
    { key: "pad", type: "check", label: { zh: "圖示底墊", en: "Icon background pad" } },
  ], opts, () => draw());
  iconOpts.append(iconPanel);
  const iconBlock = el("div", { class: "opt" }, el("label", {}, L({ zh: "中間的圖示", en: "Centre icon" })), iconRow);
  const dl = (ext) => () => {
    if (!svgOk) return;
    const o = { ...opts, icon: icon_ };
    const name = "qrcode." + ext;
    if (ext === "svg") saveBlob(new Blob([qrSvg(o)], { type: "image/svg+xml" }), name);
    else canvas.toBlob(b => saveBlob(b, name), "image/png");
  };
  const out = el("div", { class: "qr-out" }, canvas, warn,
    el("div", { class: "qr-actions" }, btn("download", "PNG", dl("png")), btn("download", "SVG", dl("svg"), "ghost"),
      copyBtn(() => new Promise((ok, no) => svgOk ? canvas.toBlob(ok, "image/png") : no()), "ghost")));
  const side = el("div", { class: "qr-side" }, el("div", { class: "opt" }, el("label", {}, L({ zh: "內容", en: "Content" })), text), panel, iconBlock, iconOpts);
  area.append(el("div", { class: "qr-make" }, side, out));

  function draw() {
    const empty = !opts.text.trim();
    svgOk = false;
    warn.textContent = "";
    if (empty) { canvas.getContext("2d").clearRect(0, 0, canvas.width, canvas.height); canvas.style.visibility = "hidden"; return; }
    try {
      const px = qrDraw(canvas, { ...opts, size: Math.max(128, Math.min(4096, opts.size || 512)), icon: icon_ });
      canvas.style.visibility = "";
      canvas.title = px + " × " + px;
      svgOk = true;
    } catch (e) {
      canvas.style.visibility = "hidden";
      warn.textContent = L({ zh: "內容太長，放不進 QR code", en: "Too much text for a QR code" });
    }
  }
  drawIconRow();
  draw();
  return { file: f => { if (f.type.startsWith("image/")) setIcon(f); } };
}

/** The "read" half. Returns {file}. */
function readView(area, cleanups) {
  const results = el("div", { class: "qr-results" });
  const stage = dropStage({ accept: "image/*", multiple: false, iconName: "qr", onFiles: fs => fromImage(fs[0]),
    title: L({ zh: "拖進、貼上或選擇含 QR code 的圖片", en: "Drop, paste or pick an image with a QR code" }) });
  stage.classList.add("qr-stage");
  const cam = el("div", { class: "qr-cam" });
  const camBtn = btn("camera", L({ zh: "用鏡頭讀取", en: "Use camera" }), () => startCam());
  area.append(el("div", { class: "qr-read" }, stage, el("div", { class: "qr-readbar" }, camBtn), cam, results));

  const show = (texts, thumb) => {
    stage.classList.add("small");
    results.replaceChildren(...(texts.length ? texts.map(tx => resultCard(tx, thumb)) :
      [el("div", { class: "qr-none" }, L({ zh: "沒有找到 QR code", en: "No QR code found" }))]));
  };
  const resultCard = (tx, thumb) => {
    const url = /^https?:\/\/\S+$/i.test(tx.trim());
    return el("section", { class: "cbcard pop qr-card" },
      thumb ? el("img", { class: "qr-thumb", src: thumb, alt: "" }) : null,
      el("div", { class: "qr-text" }, el("pre", { class: "cbpre" }, tx),
        el("div", { class: "qr-actions" },
          btn("copy", L({ zh: "複製", en: "Copy" }), async () => { try { await navigator.clipboard.writeText(tx); toast(L({ zh: "已複製", en: "Copied" })); } catch (e) { toast(L({ zh: "無法複製", en: "Could not copy" })); } }),
          url ? el("a", { class: "btn ghost", href: tx.trim(), target: "_blank", rel: "noopener noreferrer" }, icon("link"), el("span", {}, L({ zh: "開啟連結", en: "Open link" }))) : null)));
  };

  async function fromImage(f) {
    stopCam();
    if (!f || !f.type.startsWith("image/")) return;
    try {
      const bmp = await createImageBitmap(f);
      const texts = await qrRead(bmp);
      show(texts, URL.createObjectURL(f));
    } catch (e) { toast(L({ zh: "讀不到這張圖片", en: "Could not read that image" })); }
  }

  // camera: starts only when asked
  let stream = null, timer = 0;
  async function startCam() {
    if (stream) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return toast(L({ zh: "這個瀏覽器不能使用鏡頭", en: "This browser cannot use the camera" }));
    try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false }); }
    catch (e) { return toast(L({ zh: "無法使用鏡頭（沒有權限或沒有鏡頭）", en: "Cannot use the camera (no permission or no camera)" }), 4000); }
    const v = el("video", { class: "qr-video", playsinline: true, muted: true, autoplay: true });
    v.srcObject = stream;
    cam.replaceChildren(v, btn("x", L({ zh: "停止", en: "Stop" }), () => stopCam(), "ghost"));
    camBtn.style.display = "none";
    v.play().catch(() => {});
    let busy = false;
    timer = setInterval(async () => {
      if (busy || !stream) return;
      busy = true;
      try {
        const texts = await qrRead(v);
        if (texts.length && stream) { stopCam(); show(texts, null); }
      } catch (e) { /* keep trying */ }
      busy = false;
    }, 250);
  }
  function stopCam() {
    clearInterval(timer);
    if (stream) stream.getTracks().forEach(t => t.stop());
    stream = null;
    cam.replaceChildren();
    camBtn.style.display = "";
  }
  cleanups.push(stopCam);
  return { file: fromImage };
}
