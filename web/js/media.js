// Image and video tools. Most run on the local server (ffmpeg, ImageMagick); background removal runs in the browser.

const VIDEO = "video/*,.mkv,.mov,.avi,.webm,.flv,.m4v,.ts";

const MEDIA_TOOLS = [
  { id: "imgconvert", needs: ["ffmpeg"], icon: "image", group: { zh: "圖片", en: "Images" }, title: { zh: "圖片轉檔・縮小", en: "Convert & resize" }, brief: { zh: "批次轉檔、縮小圖片", en: "Batch convert and resize images" },
    desc: { zh: "批次轉成 JPG、PNG、WebP 並縮小，可讀 HEIC。", en: "Batch convert to JPG, PNG or WebP and resize; reads HEIC." } },
  { id: "bgremove", icon: "wand", title: { zh: "去背", en: "Remove background" }, brief: { zh: "去除圖片的純色背景", en: "Remove a plain background" },
    desc: { zh: "去除純色背景，存成透明 PNG。適合商標、截圖、白底照片。", en: "Remove a plain background and save a transparent PNG. Suits logos, screenshots and white-background photos." } },
  { id: "gifimages", needs: ["ffmpeg"], icon: "gif", title: { zh: "多張圖片轉 GIF", en: "Images to GIF" }, brief: { zh: "圖片做成 GIF", en: "Images into a GIF" },
    desc: { zh: "多張圖片做成 GIF 或 MP4。", en: "Images into a GIF or MP4." } },
  { id: "gifvideo", needs: ["ffmpeg"], icon: "film", group: { zh: "影片", en: "Video" }, title: { zh: "影片轉 GIF", en: "Video to GIF" }, brief: { zh: "影片片段做成 GIF", en: "A video clip as a GIF" }, desc: { zh: "影片的一段做成 GIF。", en: "Part of a video as a GIF." } },
  { id: "vcompress", needs: ["ffmpeg"], icon: "compress", title: { zh: "影片壓縮", en: "Compress video" }, brief: { zh: "讓影片變小", en: "Make a video smaller" }, desc: { zh: "壓到指定大小或畫質。", en: "Shrink to a target size or quality." } },
  { id: "vaudio", needs: ["ffmpeg"], icon: "music", title: { zh: "影片轉音訊", en: "Video to audio" }, brief: { zh: "取出影片的聲音", en: "Extract a video's sound" }, desc: { zh: "取出影片的聲音。", en: "Extract the sound." } },
  { id: "vspeed", needs: ["ffmpeg"], icon: "gauge", title: { zh: "加速・慢動作", en: "Speed" }, brief: { zh: "影片加速或慢動作", en: "Speed up or slow down a video" }, desc: { zh: "加速或慢動作，音高不變。", en: "Speed up or slow down; the pitch stays." } },
];

const M = id => MEDIA_TOOLS.find(x => x.id === id);

M("imgconvert").mount = simpleTool(M("imgconvert"), {
  accept: IMG, multiple: true, needs: ["ffmpeg"], stageIcon: "image", runLabel: { zh: "轉檔", en: "Convert" },
  defaults: { format: "jpg", maxWidth: 1920, maxHeight: 0, quality: 85 },
  schema: [
    { key: "format", type: "select", label: { zh: "轉成", en: "Format" }, choices: [["jpg", "JPG"], ["png", "PNG"], ["webp", "WebP"]] },
    { key: "maxWidth", type: "number", label: { zh: "最大寬度", en: "Max width" }, min: 0, unit: "px", hint: { zh: "0 = 不限；小圖不會放大", en: "0 = no limit; small images are not enlarged" } },
    { key: "maxHeight", type: "number", label: { zh: "最大高度", en: "Max height" }, min: 0, unit: "px" },
    { key: "quality", type: "number", label: { zh: "品質", en: "Quality" }, min: 1, max: 100 },
  ],
  run: (files, o, progress) => serverTool("img.convert", files, o, progress),
});

/**
 * Makes the background of an image transparent: the background colour is the most common colour on the border
 * (or the given one); pixels within `tol` of it become clear, up to `tol + soft` partly clear.
 * edgeOnly: only background connected to the border (white inside a logo stays).
 */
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

M("vaudio").mount = simpleTool(M("vaudio"), {
  accept: VIDEO + ",audio/*", multiple: true, needs: ["ffmpeg"], stageIcon: "music", runLabel: { zh: "轉音訊", en: "Extract" },
  defaults: { format: "mp3" },
  schema: [{ key: "format", type: "select", label: { zh: "格式", en: "Format" }, choices: [["mp3", "MP3"], ["m4a", "M4A"], ["wav", "WAV"]] }],
  run: (files, o, progress) => serverTool("video.audio", files, o, progress),
});

M("vspeed").mount = simpleTool(M("vspeed"), {
  accept: VIDEO, multiple: true, needs: ["ffmpeg"], stageIcon: "gauge", runLabel: { zh: "改速度", en: "Apply" },
  defaults: { speed: 2 },
  schema: [{ key: "speed", type: "number", label: { zh: "倍速", en: "Speed" }, min: 0.1, max: 16, step: 0.25, unit: "×" }],
  run: (files, o, progress) => serverTool("video.speed", files, o, progress),
});
