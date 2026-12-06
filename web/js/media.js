// Image and video tools. Resizing, collages, background removal and frame grabs run in the browser; the rest uses the
// local server (ffmpeg, ImageMagick).

const VIDEO = "video/*,.mkv,.mov,.avi,.webm,.flv,.m4v,.ts";

const IMAGE_TOOLS = [
  { id: "imgresize", icon: "resize", accept: IMG, title: { zh: "批次改尺寸", en: "Batch resize" }, brief: { zh: "一次縮放或裁切很多張圖片", en: "Resize or crop many images at once" },
    desc: { zh: "限制大小、按百分比縮放，或改成 A4、16:9、1:1 等形狀（裁切或補邊）。", en: "Limit the size, scale by percent, or change to A4, 16:9, 1:1 and more (crop or pad)." } },
  { id: "bgremove", icon: "wand", accept: "image/*", title: { zh: "去背", en: "Remove background" }, brief: { zh: "去除圖片的純色背景", en: "Remove a plain background" },
    desc: { zh: "去除純色背景，存成透明 PNG。", en: "Remove a plain background and save a transparent PNG." } },
  { id: "collage", icon: "collage", accept: IMG, title: { zh: "拼圖", en: "Collage" }, brief: { zh: "多張圖片拼成一張", en: "Several images in one" },
    desc: { zh: "直的、橫的或排成格子，拖動卡片改順序。", en: "In a column, a row or a grid; drag the cards to reorder." } },
  { id: "annotate", icon: "annotate", accept: IMG, title: { zh: "標註圖片", en: "Annotate image" }, brief: { zh: "在圖片上畫箭頭、框、文字、馬賽克", en: "Arrows, boxes, text and mosaic on an image" },
    desc: { zh: "在圖片上加箭頭、框、文字、馬賽克、圖片和貼圖。", en: "Add arrows, boxes, text, mosaic, images and stickers." } },
  { id: "gifimages", needs: ["ffmpeg"], icon: "gif", accept: IMG, title: { zh: "多張圖片轉 GIF", en: "Images to GIF" }, brief: { zh: "圖片做成 GIF", en: "Images into a GIF" },
    desc: { zh: "多張圖片做成 GIF 或 MP4。", en: "Images into a GIF or MP4." } },
];

const VIDEO_TOOLS = [
  { id: "vcompress", needs: ["ffmpeg"], icon: "compress", accept: VIDEO, title: { zh: "影片壓縮", en: "Compress video" }, brief: { zh: "讓影片變小", en: "Make a video smaller" }, desc: { zh: "壓到指定大小或畫質。", en: "Shrink to a target size or quality." } },
  { id: "vframe", icon: "camera", accept: VIDEO, title: { zh: "影片截圖", en: "Grab a frame" }, brief: { zh: "把影片的一幀存成圖片", en: "Save a video frame as an image" },
    desc: { zh: "把影片的一幀存成原尺寸圖片。", en: "Save a video frame as a full-size image." } },
  { id: "gifvideo", needs: ["ffmpeg"], icon: "gif", accept: VIDEO, title: { zh: "影片轉 GIF", en: "Video to GIF" }, brief: { zh: "影片片段做成 GIF", en: "A video clip as a GIF" }, desc: { zh: "播放影片，拖動時間軸上的兩個把手選出片段。", en: "Play the video and drag the two handles on the timeline to pick the part." } },
  { id: "vspeed", needs: ["ffmpeg"], icon: "gauge", accept: VIDEO, title: { zh: "加速・慢動作", en: "Speed" }, brief: { zh: "影片加速或慢動作", en: "Speed up or slow down a video" }, desc: { zh: "加速或慢動作，音高不變。", en: "Speed up or slow down; the pitch stays." } },
  { id: "editor", needs: ["ffmpeg"], icon: "film", accept: VIDEO + ",audio/*,image/*", group: { zh: "剪輯", en: "Editing" }, title: { zh: "影片剪輯", en: "Video editor" }, brief: { zh: "多軌剪輯影片", en: "Multi-track video editing" },
    desc: { zh: "多軌剪輯：字幕、貼圖、變速，輸出 MP4。", en: "Multi-track editing: subtitles, stickers, speed; export MP4." } },
];
// the first video tools get a group heading too, so the editor's heading does not look like the only one
VIDEO_TOOLS[0].group = { zh: "影片", en: "Video" };

const M = id => IMAGE_TOOLS.find(x => x.id === id) || VIDEO_TOOLS.find(x => x.id === id);
const toBlob = (c, mime, q) => new Promise(r => c.toBlob(r, mime, q));
const clampNum = (v, lo, hi, d) => (isFinite(+v) && v !== "" ? Math.max(lo, Math.min(hi, +v)) : d);

const isSvgFile = f => /svg/i.test(f.type || "") || /\.svg$/i.test(f.name || "");
const SVG_UNIT = { "": 1, px: 1, pt: 4 / 3, pc: 16, in: 96, cm: 96 / 2.54, mm: 96 / 25.4 };

/** An SVG file drawn at scale × its own size (browsers cannot make a bitmap straight from an SVG file).
 *  The size comes from width/height, else the viewBox, else 512; the longer side is kept to at most 8192. */
async function svgBitmap(file, scale = 1) {
  const doc = new DOMParser().parseFromString(await file.text(), "image/svg+xml"), root = doc.documentElement;
  if (root.nodeName.toLowerCase() !== "svg") throw new Error(file.name + L({ zh: "：不是有效的 SVG", en: ": not a valid SVG" }));
  const len = v => { const m = /^\s*([\d.]+)\s*(px|pt|pc|in|cm|mm)?\s*$/i.exec(v || ""); return m ? +m[1] * SVG_UNIT[(m[2] || "").toLowerCase()] : 0; };
  let w = len(root.getAttribute("width")), h = len(root.getAttribute("height"));
  const vb = (root.getAttribute("viewBox") || "").trim().split(/[\s,]+/).map(Number);
  if (vb.length === 4 && vb[2] > 0 && vb[3] > 0) {
    if (!w && !h) { w = vb[2]; h = vb[3]; } else if (!w) w = h * vb[2] / vb[3]; else if (!h) h = w * vb[3] / vb[2];
  }
  w = w || 512; h = h || 512;
  root.setAttribute("width", w); root.setAttribute("height", h); // every browser then draws it at the same size
  const k = Math.min(scale, 8192 / Math.max(w, h)), W = Math.max(1, Math.round(w * k)), H = Math.max(1, Math.round(h * k));
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(doc)], { type: "image/svg+xml" }));
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error(file.name + L({ zh: "：瀏覽器畫不出這個 SVG", en: ": the browser cannot draw this SVG" }))); i.src = url; });
    const c = el("canvas");
    c.width = W; c.height = H;
    c.getContext("2d").drawImage(img, 0, 0, W, H);
    return createImageBitmap(c);
  } finally { URL.revokeObjectURL(url); }
}

/** A decoded, upright image. SVG is drawn at its own size; images the browser cannot open (HEIC and such) go through the local server first. */
function openImage(file) {
  if (!file._bmp) {
    file._bmp = (async () => {
      if (isSvgFile(file)) return svgBitmap(file);
      try { return await createImageBitmap(file, { imageOrientation: "from-image" }); }
      catch (e) {
        if (!LOCAL || !(CAPS.ffmpeg || CAPS.magick)) throw new Error(file.name + L({ zh: "：瀏覽器打不開這種圖片（本機版可以）", en: ": the browser cannot open this image (the local version can)" }));
        const [o] = await serverTool("img.convert", [file], { format: "png", maxWidth: 0, maxHeight: 0, quality: 100 }, () => {});
        return createImageBitmap(await (await fetch(API.fileUrl(o.id))).blob());
      }
    })();
    file._bmp.catch(() => { file._bmp = null; });
  }
  return file._bmp;
}

/** Output type for an image: "same" keeps JPG / PNG / WebP (other kinds become PNG, photos such as HEIC become JPG). */
function imageOut(file, format) {
  if (format === "jpg") return { mime: "image/jpeg", ext: "jpg" };
  if (format === "png") return { mime: "image/png", ext: "png" };
  if (format === "webp") return { mime: "image/webp", ext: "webp" };
  if (/jpe?g/i.test(file.type) || /\.jpe?g$/i.test(file.name) || /hei[cf]/i.test(file.type + file.name)) return { mime: "image/jpeg", ext: "jpg" };
  if (/webp/i.test(file.type)) return { mime: "image/webp", ext: "webp" };
  return { mime: "image/png", ext: "png" };
}

/** Draws (part of) an image at a new size; JPEG gets a white background. */
function drawScaled(bmp, sx, sy, sw, sh, w, h, mime) {
  const c = el("canvas");
  c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
  const g = c.getContext("2d");
  if (mime === "image/jpeg") { g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); }
  g.imageSmoothingQuality = "high";
  g.drawImage(bmp, sx, sy, sw, sh, 0, 0, c.width, c.height);
  return c;
}

// ---------------------------------------------------------------- batch resize


const RESIZE_SHAPES = ["a4p", "a4l", "a5p", "a5l", "ltp", "ltl", "16:9", "9:16", "4:3", "3:4", "3:2", "2:3", "1:1", "in3x5", "in4x6", "in5x7", "in8x10", "id1", "id2", "us2"];
const isShapeMode = o => o.mode === "shape";

/** Where the picture goes: the canvas size (cw, ch), the part of the source used and where it is drawn. */
function resizePlan(W, H, o) {
  if (!isShapeMode(o)) {
    let k = 1, w = W, h = H;
    if (o.mode === "scale") k = clampNum(o.percent, 1, 400, 50) / 100;
    else {
      const mw = clampNum(o.width, 0, 30000, 0) || Infinity, mh = clampNum(o.height, 0, 30000, 0) || Infinity;
      k = Math.min(1, mw / W, mh / H);
    }
    return { cw: Math.max(1, Math.round(w * k)), ch: Math.max(1, Math.round(h * k)), src: [0, 0, W, H], dst: null };
  }
  const how = o.fill || "crop", pr = ratioPreset(o.ratio) || ratioPreset("1:1");
  // the shape as [width, height] (a ratio, or pixels for a pixel size / a paper size with a DPI)
  let sw0, sh0, exact = false;
  if (pr.px) { sw0 = clampNum(pr.w, 1, 16000, 1080); sh0 = clampNum(pr.h, 1, 16000, 1080); exact = true; }
  else if (pr.mm && +o.dpi > 0) { sw0 = pr.w / 25.4 * o.dpi; sh0 = pr.h / 25.4 * o.dpi; exact = true; }
  else { sw0 = pr.w; sh0 = pr.h; }
  if (o.autoRot && W !== H && (W > H) !== (sw0 > sh0)) [sw0, sh0] = [sh0, sw0];
  let cw = sw0, ch = sh0;
  if (!exact) {
    // no pixel size given: as large as the picture allows, at most `long` on the longer side
    const q = sw0 / sh0;
    if (how === "crop") { if (W / H > q) { ch = H; cw = H * q; } else { cw = W; ch = W / q; } }
    else if (W / H > q) { cw = W; ch = W / q; } else { ch = H; cw = H * q; }
    const lg = clampNum(o.long, 0, 16000, 0);
    if (lg) { const k = Math.min(1, lg / Math.max(cw, ch)); cw *= k; ch *= k; }
  }
  return finishPlan(W, H, cw, ch, how);
}
function finishPlan(W, H, cw, ch, how) {
  cw = Math.max(1, Math.round(cw)); ch = Math.max(1, Math.round(ch));
  if (how === "pad") {
    const k = Math.min(cw / W, ch / H), dw = W * k, dh = H * k;
    return { cw, ch, src: [0, 0, W, H], dst: [(cw - dw) / 2, (ch - dh) / 2, dw, dh], pad: true };
  }
  if (how === "stretch") return { cw, ch, src: [0, 0, W, H], dst: null };
  const q = cw / ch;
  let sw = W, sh = H;
  if (W / H > q) sw = H * q; else sh = W / q;
  return { cw, ch, src: [(W - sw) / 2, (H - sh) / 2, sw, sh], dst: null };
}

/** Draws the plan on a canvas; f < 1 makes a small copy for the preview. */
function resizeDraw(bmp, p, o, mime, f = 1) {
  const c = el("canvas");
  c.width = Math.max(1, Math.round(p.cw * f)); c.height = Math.max(1, Math.round(p.ch * f));
  const g = c.getContext("2d"), jpg = mime === "image/jpeg";
  const fill = o.pad === "black" ? "#000" : o.pad === "custom" ? o.padColor || "#fff" : o.pad === "clear" && !jpg ? null : "#fff";
  if (jpg) { g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); }
  if (p.pad && fill) { g.fillStyle = fill; g.fillRect(0, 0, c.width, c.height); }
  g.imageSmoothingQuality = "high";
  const [sx, sy, sw, sh] = p.src, [dx, dy, dw, dh] = p.dst || [0, 0, p.cw, p.ch];
  g.drawImage(bmp, sx, sy, sw, sh, dx * f, dy * f, dw * f, dh * f);
  return c;
}

/** The part of a picture picked with the crop frame, if it was picked for this shape (q = width / height). */
const cropOf = (f, q) => (f._crop && Math.abs(f._crop.q - q) < 1e-3 ? f._crop : null);

M("imgresize").mount = simpleTool(M("imgresize"), {
  accept: IMG, multiple: true, stageIcon: "resize", runLabel: { zh: "改尺寸", en: "Resize" },
  defaults: { mode: "fit", width: 1920, height: 0, percent: 50, ratio: "1:1", fill: "crop", pad: "white", padColor: "#ffffff", dpi: "300", long: 0, autoRot: false, format: "same", quality: 85 },
  schema: [
    { key: "mode", type: "select", label: { zh: "方式", en: "How" }, choices: [["fit", { zh: "限制大小", en: "Max size" }], ["scale", { zh: "百分比", en: "Percent" }], ["shape", { zh: "目標形狀", en: "Shape" }]] },
    { key: "ratio", type: "ratio", ids: RESIZE_SHAPES, label: { zh: "形狀", en: "Target" }, show: isShapeMode },
    { key: "dpi", type: "select", dropdown: true, label: { zh: "大小", en: "Size" }, choices: [["300", { zh: "印刷（300 dpi）", en: "Print (300 dpi)" }], ["150", { zh: "中等（150 dpi）", en: "Medium (150 dpi)" }], ["72", { zh: "最小（72 dpi）", en: "Smallest (72 dpi)" }], ["0", { zh: "依原圖", en: "From the image" }]], show: o => isShapeMode(o) && !!(ratioPreset(o.ratio) || {}).mm },
    { key: "long", type: "number", label: { zh: "最長邊", en: "Longest side" }, min: 0, unit: "px", zero: { zh: "不限", en: "No limit" }, show: o => isShapeMode(o) && !(ratioPreset(o.ratio) || {}).px && (!(ratioPreset(o.ratio) || {}).mm || +o.dpi === 0) },
    { key: "fill", type: "select", label: { zh: "對不上時", en: "If it does not fit" }, choices: [["crop", { zh: "裁切", en: "Crop" }], ["pad", { zh: "補邊", en: "Pad" }], ["stretch", { zh: "拉伸", en: "Stretch" }]], show: isShapeMode },
    { key: "pad", type: "select", label: { zh: "補邊顏色", en: "Padding" }, choices: [["white", { zh: "白", en: "White" }], ["black", { zh: "黑", en: "Black" }], ["clear", { zh: "透明", en: "Clear" }], ["custom", { zh: "自選", en: "Pick" }]], show: o => isShapeMode(o) && o.fill === "pad" },
    { key: "padColor", type: "color", label: { zh: "顏色", en: "Colour" }, show: o => isShapeMode(o) && o.fill === "pad" && o.pad === "custom" },
    { key: "autoRot", type: "check", label: { zh: "橫直跟著圖片", en: "Match each image's orientation" }, show: o => isShapeMode(o) && o.ratio !== "1:1" },
    { key: "width", type: "number", label: { zh: "最大寬度", en: "Max width" }, min: 0, unit: "px", zero: { zh: "不限", en: "No limit" }, show: o => o.mode === "fit" },
    { key: "height", type: "number", label: { zh: "最大高度", en: "Max height" }, min: 0, unit: "px", zero: { zh: "不限", en: "No limit" }, show: o => o.mode === "fit" },
    { key: "percent", type: "number", label: { zh: "縮放", en: "Scale" }, min: 1, max: 400, unit: "%", show: o => o.mode === "scale" },
    { key: "format", type: "select", label: { zh: "存成", en: "Save as" }, choices: [["same", { zh: "原格式", en: "Same" }], ["jpg", "JPG"], ["png", "PNG"], ["webp", "WebP"]] },
    { key: "quality", label: { zh: "品質", en: "Quality" }, type: "spectrum", min: 30, max: 100, marks: [50, 75, 90], ends: [{ zh: "檔案小", en: "Smaller" }, { zh: "清楚", en: "Sharper" }], reverse: true, show: o => o.format !== "png" },
  ],
  aside: (files, o) => {
    // JPG has no transparency: say so only when it matters
    if (!isShapeMode(o) || o.fill !== "pad" || o.pad !== "clear") return "";
    if (!files.some(f => imageOut(f, o.format).mime === "image/jpeg")) return "";
    return el("div", { class: "hint" }, L({ zh: "JPG 沒有透明，會補白色", en: "JPG has no transparency; it gets white" }));
  },
  preview: async (files, o) => {
    const f = files[0], bmp = await openImage(f), p = resizePlan(bmp.width, bmp.height, o), out = imageOut(f, o.format);
    const size = el("div", { class: "count" }, bmp.width + " × " + bmp.height + " → " + p.cw + " × " + p.ch + " px");
    // one picture cropped to a shape: drag the frame to pick the part to keep
    if (files.length === 1 && isShapeMode(o) && (o.fill || "crop") === "crop") {
      const q = p.cw / p.ch, kept = cropOf(f, q);
      const box = cropBox(bmp, { ratio: q, rect: kept, size: Math.min(560, innerWidth - 60), onChange: r => { f._crop = { ...r, q }; } });
      if (!kept) f._crop = { ...box.rect(), q };
      return el("div", { class: "pvwrap" }, box, size);
    }
    const c = resizeDraw(bmp, p, o, out.mime, Math.min(1, 520 / Math.max(p.cw, p.ch)));
    c.className = "rvcanvas";
    return el("div", { class: "pvwrap" }, c, size);
  },
  async run(files, o, progress) {
    const outs = [];
    for (let i = 0; i < files.length; i++) {
      const f = files[i], bmp = await openImage(f), out = imageOut(f, o.format);
      const p = resizePlan(bmp.width, bmp.height, o);
      // the part picked with the frame (one picture only)
      const kept = files.length === 1 && isShapeMode(o) && (o.fill || "crop") === "crop" && cropOf(f, p.cw / p.ch);
      if (kept) p.src = [kept.x, kept.y, kept.w, kept.h];
      const c = resizeDraw(bmp, p, o, out.mime);
      outs.push({ name: baseName(f.name) + "_" + c.width + "x" + c.height + "." + out.ext, blob: await toBlob(c, out.mime, clampNum(o.quality, 1, 100, 85) / 100) });
      progress((i + 1) / files.length);
    }
    if (outs.length <= 6) return outs;
    const items = [];
    for (const x of outs) items.push({ name: x.name, bytes: new Uint8Array(await x.blob.arrayBuffer()) });
    return [{ name: "resized.zip", blob: makeZip(items) }];
  },
});

// ---------------------------------------------------------------- collage

/** Lays the images out in a column, a row or a grid; returns a canvas (scaled so its longer side is at most `max`). */
async function buildCollage(files, o, max) {
  const bmps = [];
  for (const f of files) bmps.push(await openImage(f));
  const gap = clampNum(o.gap, 0, 400, 12), size = clampNum(o.size, 100, 20000, 1600);
  const spots = [];
  let W, H;
  if (o.layout === "h") {
    H = size;
    const h = Math.max(1, H - 2 * gap);
    let x = gap;
    for (const b of bmps) { const w = b.width * h / b.height; spots.push([b, x, gap, w, h]); x += w + gap; }
    W = x;
  } else if (o.layout === "grid") {
    W = size;
    const cols = Math.round(clampNum(o.cols, 1, 12, 2)), cw = Math.max(1, (W - gap * (cols + 1)) / cols);
    let y = gap;
    for (let i = 0; i < bmps.length; i += cols) {
      const row = bmps.slice(i, i + cols), hs = row.map(b => b.height * cw / b.width), rh = Math.max(...hs);
      row.forEach((b, j) => spots.push([b, gap + j * (cw + gap), y + (rh - hs[j]) / 2, cw, hs[j]]));
      y += rh + gap;
    }
    H = y;
  } else {
    W = size;
    const w = Math.max(1, W - 2 * gap);
    let y = gap;
    for (const b of bmps) { const h = b.height * w / b.width; spots.push([b, gap, y, w, h]); y += h + gap; }
    H = y;
  }
  // a browser canvas has a size limit: very long collages are made smaller
  let k = Math.min(1, 16000 / W, 16000 / H, Math.sqrt(120e6 / (W * H)));
  if (max) k = Math.min(k, max / Math.max(W, H));
  const c = el("canvas");
  c.width = Math.max(1, Math.round(W * k)); c.height = Math.max(1, Math.round(H * k));
  const g = c.getContext("2d");
  g.fillStyle = o.bg || "#ffffff";
  g.fillRect(0, 0, c.width, c.height);
  g.imageSmoothingQuality = "high";
  for (const [b, x, y, w, h] of spots) g.drawImage(b, x * k, y * k, w * k, h * k);
  return c;
}

M("collage").mount = simpleTool(M("collage"), {
  accept: IMG, multiple: true, ordered: true, stageIcon: "collage", runLabel: { zh: "存成圖片", en: "Save image" },
  defaults: { layout: "v", cols: 2, size: 1600, gap: 12, bg: "#ffffff", format: "png", quality: 90 },
  schema: [
    { key: "layout", type: "select", label: { zh: "排法", en: "Layout" }, choices: [["v", { zh: "直的", en: "Column" }], ["h", { zh: "橫的", en: "Row" }], ["grid", { zh: "格子", en: "Grid" }]] },
    { key: "cols", type: "number", label: { zh: "每列幾張", en: "Per row" }, min: 1, max: 12, show: o => o.layout === "grid" },
    { key: "size", type: "number", label: { zh: "寬度", en: "Width" }, min: 100, unit: "px", show: o => o.layout !== "h" },
    { key: "size", type: "number", label: { zh: "高度", en: "Height" }, min: 100, unit: "px", show: o => o.layout === "h" },
    { key: "gap", type: "number", label: { zh: "間距", en: "Gap" }, min: 0, max: 400, unit: "px" },
    { key: "bg", type: "color", label: { zh: "底色", en: "Background" } },
    { key: "format", type: "select", label: { zh: "存成", en: "Save as" }, choices: [["png", "PNG"], ["jpg", "JPG"]] },
  ],
  preview: (files, o) => buildCollage(files, o, 1000),
  async run(files, o) {
    const c = await buildCollage(files, o, 0), jpg = o.format === "jpg";
    return [{ name: "collage." + (jpg ? "jpg" : "png"), blob: await toBlob(c, jpg ? "image/jpeg" : "image/png", 0.92) }];
  },
});

// ---------------------------------------------------------------- frame grab

function frameGrabber(tool) {
  return (body, incoming) => {
    body.append(toolHead(tool));
    const work = el("div", { class: "work" });
    const results = el("div", { class: "results" });
    const opts = Prefs.get(tool.id, { format: "png" });
    let file = null, viaServer = false, url = null;
    const outs = [];
    const video = el("video", { class: "vfvideo", controls: true, preload: "auto", playsinline: true });
    const timeLbl = el("span", { class: "count" });
    video.ontimeupdate = video.onseeked = () => { timeLbl.textContent = fmtTime(video.currentTime, 2); };
    const step = d => { video.pause(); video.currentTime = Math.max(0, Math.min(video.duration || 0, video.currentTime + d)); };
    const grab = async () => {
      if (!file || !video.videoWidth) return;
      const tm = video.currentTime, jpg = opts.format === "jpg", ext = jpg ? "jpg" : "png";
      const name = baseName(file.name) + "_" + fmtTime(tm, 2).replace(/:/g, "-") + "." + ext;
      try {
        let out;
        if (viaServer) {
          const [o] = await serverTool("video.frame", [file], { time: tm, format: ext }, () => {});
          out = { ...o, name };
        } else {
          const c = el("canvas");
          c.width = video.videoWidth; c.height = video.videoHeight;
          c.getContext("2d").drawImage(video, 0, 0);
          out = { name, blob: await toBlob(c, jpg ? "image/jpeg" : "image/png", 0.92) };
        }
        outs.unshift(out);
        showResults(results, outs);
        toast(L({ zh: "已截圖 ", en: "Grabbed " }) + fmtTime(tm, 2));
      } catch (e) { toast(e.message, 4000); }
    };
    const load = async fs => {
      const f = fs.find(x => accepts(VIDEO, x));
      if (!f) return;
      file = f; viaServer = false; outs.length = 0; results.innerHTML = "";
      if (url) URL.revokeObjectURL(url);
      url = URL.createObjectURL(f);
      draw();
      video.onerror = async () => {
        video.onerror = null;
        // a kind of video the browser cannot play: the local server makes a small copy to look at and grabs frames from the original
        if (!LOCAL || !CAPS.ffmpeg) return toast(L({ zh: "瀏覽器播不了這種影片（本機版可以）", en: "The browser cannot play this video (the local version can)" }), 5000);
        toast(L({ zh: "這種影片要先轉一下才能播放…", en: "Preparing this video for playback…" }), 60000);
        try {
          const [o] = await serverTool("video.proxy", [f], {}, () => {});
          viaServer = true;
          video.src = API.fileUrl(o.id);
          toast(L({ zh: "可以播放了", en: "Ready" }));
        } catch (e) { toast(e.message, 5000); }
      };
      video.src = url;
    };
    const draw = () => {
      work.innerHTML = "";
      if (!file) { work.append(dropStage({ accept: VIDEO, multiple: false, onFiles: load, iconName: "camera" })); return; }
      work.append(el("div", { class: "split2" },
        el("div", { class: "main-col" },
          el("div", { class: "bar" }, el("span", { class: "fileline", title: file.name }, icon("film", 16), file.name), changeBtn(VIDEO, load), el("span", { class: "grow" }), timeLbl),
          video,
          el("div", { class: "vfbar" },
            btn("chevLeft", L({ zh: "上一幀", en: "Previous frame" }), () => step(-1 / 30), "ghost small"),
            btn("chevRight", L({ zh: "下一幀", en: "Next frame" }), () => step(1 / 30), "ghost small")),
          results),
        el("div", { class: "side note-paper" },
          el("div", { class: "side-title" }, icon("sliders", 16), t("options")),
          optionsPanel([{ key: "format", type: "select", label: { zh: "存成", en: "Save as" }, choices: [["png", "PNG"], ["jpg", "JPG"]] }],
            opts, () => Prefs.set(tool.id, opts)),
          btn("camera", L({ zh: "截圖", en: "Grab" }), grab, "primary big"))));
    };
    body.append(work);
    setPageDrop(VIDEO, load);
    draw();
    if (incoming) load(incoming);
    return () => { video.pause(); if (url) URL.revokeObjectURL(url); };
  };
}
M("vframe").mount = frameGrabber(M("vframe"));
// the editor has its own page; this only shows when it is locked (the web version: exporting needs ffmpeg)
M("editor").mount = body => { body.append(toolHead(M("editor")), needsNotice(M("editor").needs)); };

// ---------------------------------------------------------------- background removal

async function removeBackground(file, o) {
  let bmp;
  try { bmp = await createImageBitmap(file, { imageOrientation: "from-image" }); }
  catch (e) { throw new Error(file.name + L({ zh: "：瀏覽器打不開這張圖片", en: ": the browser cannot open this image" })); }
  const W = bmp.width, H = bmp.height, c = el("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d");
  g.drawImage(bmp, 0, 0);
  const img = g.getImageData(0, 0, W, H), d = img.data;
  // background colour: the most common colour on the border, in steps of 16
  let bg;
  if (o.mode === "pick") {
    const h = o.color.replace("#", "");
    bg = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16));
  } else {
    const count = new Map(), sum = new Map();
    const add = i => {
      if (d[i + 3] < 128) return;
      const key = (d[i] >> 4) << 8 | (d[i + 1] >> 4) << 4 | (d[i + 2] >> 4);
      count.set(key, (count.get(key) || 0) + 1);
      const s = sum.get(key) || [0, 0, 0];
      s[0] += d[i]; s[1] += d[i + 1]; s[2] += d[i + 2];
      sum.set(key, s);
    };
    for (let x = 0; x < W; x++) { add(x * 4); add(((H - 1) * W + x) * 4); }
    for (let y = 0; y < H; y++) { add(y * W * 4); add((y * W + W - 1) * 4); }
    if (!count.size) return c; // already transparent all around
    const best = [...count.entries()].sort((a, b) => b[1] - a[1])[0][0];
    bg = sum.get(best).map(v => v / count.get(best));
  }
  const tol = Math.max(0, Math.min(100, +o.tolerance || 0)), soft = Math.max(0.01, Math.min(60, +o.soft || 0.01));
  const scale = 100 / (Math.sqrt(3) * 255);
  const dist = p => Math.hypot(d[p] - bg[0], d[p + 1] - bg[1], d[p + 2] - bg[2]) * scale;
  const clear = p => {
    const k = dist(p * 4);
    if (k > tol + soft) return false;
    const a = k <= tol ? 0 : Math.round(255 * (k - tol) / soft);
    d[p * 4 + 3] = Math.min(d[p * 4 + 3], a);
    return true;
  };
  if (o.edgeOnly) {
    // flood fill from the border through background-like pixels
    const seen = new Uint8Array(W * H), stack = [];
    const push = p => { if (!seen[p]) { seen[p] = 1; stack.push(p); } };
    for (let x = 0; x < W; x++) { push(x); push((H - 1) * W + x); }
    for (let y = 0; y < H; y++) { push(y * W); push(y * W + W - 1); }
    while (stack.length) {
      const p = stack.pop();
      if (d[p * 4 + 3] !== 0 && !clear(p)) continue;
      const x = p % W, y = (p - x) / W;
      if (x > 0) push(p - 1);
      if (x < W - 1) push(p + 1);
      if (y > 0) push(p - W);
      if (y < H - 1) push(p + W);
    }
  } else {
    for (let p = 0; p < W * H; p++) clear(p);
  }
  g.putImageData(img, 0, 0);
  return c;
}

M("bgremove").mount = simpleTool(M("bgremove"), {
  accept: "image/*", multiple: true, stageIcon: "wand", runLabel: { zh: "去背", en: "Remove" },
  defaults: { mode: "auto", color: "#ffffff", tolerance: 12, soft: 8, edgeOnly: true },
  schema: [
    { key: "mode", type: "select", label: { zh: "背景顏色", en: "Background colour" }, choices: [["auto", { zh: "自動", en: "Auto" }], ["pick", { zh: "自己選", en: "Pick" }]] },
    { key: "color", type: "color", label: { zh: "顏色", en: "Colour" }, show: o => o.mode === "pick" },
    { key: "tolerance", type: "spectrum", label: { zh: "容許差異", en: "Tolerance" }, min: 0, max: 100, marks: [10, 25, 50], ends: [{ zh: "去掉較少", en: "Removes less" }, { zh: "去掉較多", en: "Removes more" }] },
    { key: "soft", type: "number", label: { zh: "邊緣柔化", en: "Soft edge" }, min: 0, max: 60 },
    { key: "edgeOnly", type: "check", label: { zh: "只去掉跟邊緣相連的背景", en: "Only background touching the edges" } },
  ],
  async run(files, o, progress) {
    const outs = [];
    for (let i = 0; i < files.length; i++) {
      const c = await removeBackground(files[i], o);
      outs.push({ name: baseName(files[i].name) + "_nobg.png", blob: await new Promise(r => c.toBlob(r, "image/png")) });
      progress((i + 1) / files.length);
    }
    return outs;
  },
});

// ---------------------------------------------------------------- server tools (ffmpeg)

M("gifimages").mount = simpleTool(M("gifimages"), {
  accept: IMG, multiple: true, ordered: true, needs: ["ffmpeg"], stageIcon: "gif", runLabel: { zh: "做動畫", en: "Animate" },
  defaults: { seconds: 0.5, width: 480, loop: true, format: "gif" },
  schema: [
    { key: "seconds", type: "number", label: { zh: "每張幾秒", en: "Seconds each" }, min: 0.02, step: 0.1, unit: "s" },
    { key: "width", type: "number", label: { zh: "寬度", en: "Width" }, min: 0, unit: "px", zero: { zh: "同第一張", en: "As the first" } },
    { key: "loop", type: "check", label: { zh: "重複播放", en: "Loop" } },
    { key: "format", type: "select", label: { zh: "輸出", en: "Output" }, choices: [["gif", "GIF"], ["mp4", "MP4"]] },
  ],
  run: (files, o, progress) => serverTool("gif.images", files, o, progress),
});

M("vcompress").mount = simpleTool(M("vcompress"), {
  accept: VIDEO, multiple: true, needs: ["ffmpeg"], stageIcon: "compress", runLabel: { zh: "壓縮", en: "Compress" },
  defaults: { mode: "size", targetMB: 25, crf: 26, height: "0" },
  schema: [
    { key: "mode", type: "select", label: { zh: "方式", en: "Mode" }, choices: [["size", { zh: "指定大小", en: "Target size" }], ["quality", { zh: "指定品質", en: "Quality" }]] },
    { key: "targetMB", type: "number", label: { zh: "目標大小", en: "Target" }, min: 1, unit: "MB", show: o => o.mode === "size" },
    { key: "crf", type: "spectrum", label: { zh: "品質（CRF）", en: "Quality (CRF)" }, min: 15, max: 40, marks: [18, 23, 28, 32], ends: [{ zh: "清楚", en: "Sharper" }, { zh: "檔案小", en: "Smaller" }], show: o => o.mode === "quality" },
    { key: "height", type: "select", label: { zh: "最高解析度", en: "Max resolution" }, choices: [["0", { zh: "不變", en: "Keep" }], ["1080", "1080p"], ["720", "720p"], ["480", "480p"]] },
  ],
  run: (files, o, progress) => serverTool("video.compress", files, { ...o, targetMB: o.mode === "size" ? o.targetMB : 0 }, progress),
});
M("vspeed").mount = simpleTool(M("vspeed"), {
  accept: VIDEO, multiple: true, needs: ["ffmpeg"], stageIcon: "gauge", runLabel: { zh: "改速度", en: "Apply" },
  defaults: { speed: 2 },
  schema: [{ key: "speed", type: "number", label: { zh: "倍速", en: "Speed" }, min: 0.1, max: 16, step: 0.25, unit: "×" }],
  run: (files, o, progress) => serverTool("video.speed", files, o, progress),
});
