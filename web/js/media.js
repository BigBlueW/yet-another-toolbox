// Image and video tools. Resizing, collages, background removal and frame grabs run in the browser; the rest uses the
// local server (ffmpeg, ImageMagick).

const VIDEO = "video/*,.mkv,.mov,.avi,.webm,.flv,.m4v,.ts";

const IMAGE_TOOLS = [
  { id: "imgresize", icon: "resize", accept: IMG, title: { zh: "批次改尺寸", en: "Batch resize" }, brief: { zh: "一次縮放或裁切很多張圖片", en: "Resize or crop many images at once" },
    desc: { zh: "限制大小、按百分比縮放，或裁成 1:1、16:9 等比例。", en: "Fit within a size, scale by percent, or crop to 1:1, 16:9 and more." } },
  { id: "bgremove", icon: "wand", accept: "image/*", title: { zh: "去背", en: "Remove background" }, brief: { zh: "去除圖片的純色背景", en: "Remove a plain background" },
    desc: { zh: "去除純色背景，存成透明 PNG。適合商標、截圖、白底照片。", en: "Remove a plain background and save a transparent PNG. Suits logos, screenshots and white-background photos." } },
  { id: "collage", icon: "collage", accept: IMG, title: { zh: "拼圖", en: "Collage" }, brief: { zh: "多張圖片拼成一張", en: "Several images in one" },
    desc: { zh: "直的、橫的或排成格子，拖動卡片改順序。", en: "In a column, a row or a grid; drag the cards to reorder." } },
  { id: "gifimages", needs: ["ffmpeg"], icon: "gif", accept: IMG, title: { zh: "多張圖片轉 GIF", en: "Images to GIF" }, brief: { zh: "圖片做成 GIF", en: "Images into a GIF" },
    desc: { zh: "多張圖片做成 GIF 或 MP4。", en: "Images into a GIF or MP4." } },
];

const VIDEO_TOOLS = [
  { id: "vcompress", needs: ["ffmpeg"], icon: "compress", accept: VIDEO, title: { zh: "影片壓縮", en: "Compress video" }, brief: { zh: "讓影片變小", en: "Make a video smaller" }, desc: { zh: "壓到指定大小或畫質。", en: "Shrink to a target size or quality." } },
  { id: "vframe", icon: "camera", accept: VIDEO, title: { zh: "影片截圖", en: "Grab a frame" }, brief: { zh: "把影片的一格存成圖片", en: "Save a video frame as an image" },
    desc: { zh: "播到想要的地方，按「截圖」，原尺寸存成圖片。", en: "Play to the spot and press Grab: the frame is saved at full size." } },
  { id: "gifvideo", needs: ["ffmpeg"], icon: "gif", accept: VIDEO, title: { zh: "影片轉 GIF", en: "Video to GIF" }, brief: { zh: "影片片段做成 GIF", en: "A video clip as a GIF" }, desc: { zh: "影片的一段做成 GIF。", en: "Part of a video as a GIF." } },
  { id: "vspeed", needs: ["ffmpeg"], icon: "gauge", accept: VIDEO, title: { zh: "加速・慢動作", en: "Speed" }, brief: { zh: "影片加速或慢動作", en: "Speed up or slow down a video" }, desc: { zh: "加速或慢動作，音高不變。", en: "Speed up or slow down; the pitch stays." } },
  { id: "editor", needs: ["ffmpeg"], icon: "film", accept: VIDEO + ",audio/*,image/*", group: { zh: "剪輯", en: "Editing" }, title: { zh: "影片剪輯", en: "Video editor" }, brief: { zh: "多軌剪輯影片", en: "Multi-track video editing" },
    desc: { zh: "多軌剪輯：字幕、貼圖、變速，輸出 MP4。", en: "Multi-track editing: subtitles, stickers, speed; export MP4." } },
];
// the first video tools get a group heading too, so the editor's heading does not look like the only one
VIDEO_TOOLS[0].group = { zh: "影片", en: "Video" };

const M = id => IMAGE_TOOLS.find(x => x.id === id) || VIDEO_TOOLS.find(x => x.id === id);
const toBlob = (c, mime, q) => new Promise(r => c.toBlob(r, mime, q));
const clampNum = (v, lo, hi, d) => (isFinite(+v) && v !== "" ? Math.max(lo, Math.min(hi, +v)) : d);

/** A decoded, upright image. Images the browser cannot open (HEIC and such) go through the local server first. */
function openImage(file) {
  if (!file._bmp) {
    file._bmp = (async () => {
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

M("imgresize").mount = simpleTool(M("imgresize"), {
  accept: IMG, multiple: true, stageIcon: "resize", runLabel: { zh: "改尺寸", en: "Resize" },
  defaults: { mode: "fit", width: 1920, height: 0, percent: 50, ratio: "1:1", format: "same", quality: 85 },
  schema: [
    { key: "mode", type: "select", label: { zh: "方式", en: "How" }, choices: [["fit", { zh: "限制大小", en: "Fit within" }], ["scale", { zh: "百分比", en: "Percent" }], ["ratio", { zh: "裁成比例", en: "Crop to ratio" }]] },
    { key: "ratio", type: "select", dropdown: true, label: { zh: "比例", en: "Ratio" }, show: o => o.mode === "ratio",
      choices: [["1:1", "1:1"], ["4:3", "4:3"], ["3:4", "3:4"], ["3:2", "3:2"], ["2:3", "2:3"], ["16:9", "16:9"], ["9:16", "9:16"]], hint: { zh: "從中間裁", en: "Cropped from the centre" } },
    { key: "width", type: "number", label: { zh: "最大寬度", en: "Max width" }, min: 0, unit: "px", show: o => o.mode !== "scale", hint: { zh: "0 = 不限；小圖不會放大", en: "0 = no limit; small images are not enlarged" } },
    { key: "height", type: "number", label: { zh: "最大高度", en: "Max height" }, min: 0, unit: "px", show: o => o.mode === "fit" },
    { key: "percent", type: "number", label: { zh: "縮放", en: "Scale" }, min: 1, max: 400, unit: "%", show: o => o.mode === "scale" },
    { key: "format", type: "select", label: { zh: "存成", en: "Save as" }, choices: [["same", { zh: "原格式", en: "Same" }], ["jpg", "JPG"], ["png", "PNG"], ["webp", "WebP"]] },
    { key: "quality", type: "number", label: { zh: "品質", en: "Quality" }, min: 1, max: 100, show: o => o.format !== "png" },
  ],
  async run(files, o, progress) {
    const outs = [];
    for (let i = 0; i < files.length; i++) {
      const f = files[i], bmp = await openImage(f), W = bmp.width, H = bmp.height;
      let sx = 0, sy = 0, sw = W, sh = H, w = W, h = H;
      if (o.mode === "scale") { const k = clampNum(o.percent, 1, 400, 50) / 100; w = W * k; h = H * k; }
      else {
        if (o.mode === "ratio") {
          const [a, b] = String(o.ratio).split(":").map(Number), q = a / b;
          if (W / H > q) { sw = H * q; sx = (W - sw) / 2; } else { sh = W / q; sy = (H - sh) / 2; }
          w = sw; h = sh;
        }
        const mw = clampNum(o.width, 0, 30000, 0) || Infinity, mh = o.mode === "fit" ? clampNum(o.height, 0, 30000, 0) || Infinity : Infinity;
        const k = Math.min(1, mw / w, mh / h);
        w *= k; h *= k;
      }
      const out = imageOut(f, o.format);
      const c = drawScaled(bmp, sx, sy, sw, sh, w, h, out.mime);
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
          el("div", { class: "bar" }, el("span", { class: "fileline", title: file.name }, icon("film", 16), file.name), el("span", { class: "grow" }), timeLbl),
          video,
          el("div", { class: "vfbar" },
            btn("chevLeft", L({ zh: "上一格", en: "Back a frame" }), () => step(-1 / 30), "ghost small"),
            btn("chevRight", L({ zh: "下一格", en: "Next frame" }), () => step(1 / 30), "ghost small")),
          results),
        el("div", { class: "side note-paper" },
          el("div", { class: "side-title" }, icon("sliders", 16), t("options")),
          optionsPanel([{ key: "format", type: "select", label: { zh: "存成", en: "Save as" }, choices: [["png", { zh: "PNG（不失真）", en: "PNG (lossless)" }], ["jpg", { zh: "JPG（檔案小）", en: "JPG (smaller)" }]] }],
            opts, () => Prefs.set(tool.id, opts)),
          btn("folder", t("change"), async () => load(await pickFiles(VIDEO, false)), "ghost"),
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
    { key: "mode", type: "select", label: { zh: "背景顏色", en: "Background colour" }, choices: [["auto", { zh: "自動（看邊緣）", en: "Auto (from the edges)" }], ["pick", { zh: "自己選", en: "Pick" }]] },
    { key: "color", type: "color", label: { zh: "顏色", en: "Colour" }, show: o => o.mode === "pick" },
    { key: "tolerance", type: "number", label: { zh: "容許差異", en: "Tolerance" }, min: 0, max: 100, hint: { zh: "越大去掉越多顏色", en: "Higher removes more colours" } },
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
    { key: "width", type: "number", label: { zh: "寬度", en: "Width" }, min: 0, unit: "px", hint: { zh: "0 = 跟第一張一樣", en: "0 = same as the first image" } },
    { key: "loop", type: "check", label: { zh: "重複播放", en: "Loop" } },
    { key: "format", type: "select", label: { zh: "輸出", en: "Output" }, choices: [["gif", "GIF"], ["mp4", { zh: "MP4（小很多）", en: "MP4 (much smaller)" }]] },
  ],
  run: (files, o, progress) => serverTool("gif.images", files, o, progress),
});

M("gifvideo").mount = simpleTool(M("gifvideo"), {
  accept: VIDEO, multiple: false, needs: ["ffmpeg"], stageIcon: "film", runLabel: { zh: "做 GIF", en: "Make GIF" },
  defaults: { start: "0:00", duration: 5, fps: 12, width: 480 },
  schema: [
    { key: "start", type: "text", label: { zh: "從哪裡開始", en: "Start at" }, hint: { zh: "秒數或 分:秒，例如 1:23.5", en: "Seconds or m:ss, e.g. 1:23.5" } },
    { key: "duration", type: "number", label: { zh: "長度", en: "Length" }, min: 0.1, max: 600, step: 0.5, unit: "s" },
    { key: "fps", type: "number", label: { zh: "每秒幾格", en: "Frames / s" }, min: 1, max: 50 },
    { key: "width", type: "number", label: { zh: "寬度", en: "Width" }, min: 16, unit: "px" },
  ],
  run: (files, o, progress) => serverTool("gif.video", files, { ...o, start: parseTime(o.start) || 0 }, progress),
});

M("vcompress").mount = simpleTool(M("vcompress"), {
  accept: VIDEO, multiple: true, needs: ["ffmpeg"], stageIcon: "compress", runLabel: { zh: "壓縮", en: "Compress" },
  defaults: { mode: "size", targetMB: 25, crf: 26, height: "0" },
  schema: [
    { key: "mode", type: "select", label: { zh: "方式", en: "Mode" }, choices: [["size", { zh: "指定大小", en: "Target size" }], ["quality", { zh: "指定品質", en: "Quality" }]] },
    { key: "targetMB", type: "number", label: { zh: "目標大小", en: "Target" }, min: 1, unit: "MB", show: o => o.mode === "size" },
    { key: "crf", type: "number", label: { zh: "品質（CRF）", en: "Quality (CRF)" }, min: 15, max: 40, show: o => o.mode === "quality", hint: { zh: "越小越清楚。23 清楚、28 普通", en: "Lower is sharper. 23 sharp, 28 fair" } },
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
