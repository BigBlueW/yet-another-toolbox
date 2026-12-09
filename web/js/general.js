// Tools for any kind of file: format conversion and removing hidden information (metadata).

const GENERAL_TOOLS = [
  { id: "convert", icon: "convert", accept: "", takes: f => fileKind(f) !== "other", title: { zh: "格式轉換", en: "Convert" }, brief: { zh: "圖片、影片、聲音、PDF 互轉", en: "Images, video, audio and PDF, to any format" },
    desc: { zh: "丟進任何檔案，選要轉成什麼格式。", en: "Drop in any file and pick the format to turn it into." } },
  { id: "rename", icon: "rename", accept: "", title: { zh: "批量改名", en: "Batch rename" }, brief: { zh: "用日期、編號一次改很多檔名", en: "Rename many files by date and number" },
    desc: { zh: "把積木拖進框裡排成新檔名，改好的檔案打包下載。", en: "Drag blocks into the box to build the new names; the renamed files are downloaded." } },
  { id: "meta", icon: "shield", accept: "", takes: f => fileKind(f) !== "other", title: { zh: "查看・移除隱藏資訊", en: "Hidden info" }, brief: { zh: "看檔案藏了哪些資訊，再一鍵刪掉", en: "See what a file carries, then strip it" },
    desc: { zh: "列出檔案裡看不到的資訊（拍攝地點、相機、時間、作者），可以一鍵刪掉，畫質不變。", en: "Lists what a file carries out of sight (location, camera, time, author) and removes it; the quality stays." } },
  { id: "clipboard", icon: "copy", accept: "-", title: { zh: "剪貼簿檢視", en: "Clipboard inspector" }, brief: { zh: "看剪貼簿裡到底有什麼", en: "See what is really on the clipboard" },
    desc: { zh: "點一下、按 Ctrl+V 或拖東西進來，列出裡面每一種格式和內容。", en: "Tap, press Ctrl+V or drop something here to list every format it carries, and what is in each." } },
];

const G = id => GENERAL_TOOLS.find(x => x.id === id);

/** What a file is: pdf, gif, image, video, audio or other. */
function fileKind(f) {
  const n = f.name.toLowerCase(), ty = (f.type || "").toLowerCase();
  if (ty === "application/pdf" || n.endsWith(".pdf")) return "pdf";
  if (ty === "image/gif" || n.endsWith(".gif")) return "gif";
  if (ty.startsWith("image/") || /\.(heic|heif|avif|bmp|tiff?|ico|jxl|svg)$/.test(n)) return "image";
  if (ty.startsWith("video/") || /\.(mkv|mov|avi|webm|flv|m4v|ts|mts|wmv|3gp)$/.test(n)) return "video";
  if (ty.startsWith("audio/") || /\.(mp3|m4a|wav|ogg|oga|opus|flac|aac|wma|aiff?)$/.test(n)) return "audio";
  return "other";
}

// ---------------------------------------------------------------- convert

/** Formats each kind of file can become; browser: done in the page (also on the web version). */
const CONVERT = {
  image: { browser: ["jpg", "png", "webp", "ico", "pdf"], server: ["avif", "bmp", "tiff", "gif"] },
  gif: { browser: ["png", "jpg", "webp", "ico", "pdf"], server: ["mp4", "webm"] },
  video: { browser: [], server: ["mp4", "webm", "mov", "mkv", "gif", "mp3", "m4a", "wav", "ogg", "flac"] },
  audio: { browser: [], server: ["mp3", "m4a", "wav", "ogg", "flac", "opus"] },
  pdf: { browser: ["png", "jpg"], server: [] },
};
/** Formats each kind can be read from (for the table under the tool); local: the browser cannot open them, the local version can. */
const CONVERT_FROM = {
  image: { browser: ["JPG", "PNG", "WebP", "SVG", "AVIF", "BMP", "ICO"], local: ["HEIC", "TIFF"], localOk: () => LOCAL && (CAPS.ffmpeg || CAPS.magick) },
  gif: { browser: ["GIF"], local: [], localOk: () => true },
  video: { browser: [], local: ["MP4", "MOV", "MKV", "WebM", "AVI"], localOk: () => serverOk() },
  audio: { browser: [], local: ["MP3", "M4A", "WAV", "FLAC", "OGG"], localOk: () => serverOk() },
  pdf: { browser: ["PDF"], local: [], localOk: () => true },
};
const FORMAT_LABEL = { jpg: "JPG", png: "PNG", webp: "WebP", avif: "AVIF", bmp: "BMP", tiff: "TIFF", gif: "GIF", ico: "ICO", pdf: "PDF",
  mp4: "MP4", webm: "WebM", mov: "MOV", mkv: "MKV", mp3: "MP3", m4a: "M4A", wav: "WAV", ogg: "OGG", flac: "FLAC", opus: "Opus" };
const FORMAT_GROUP = { image: ["jpg", "png", "webp", "avif", "bmp", "tiff", "gif", "ico", "pdf"], video: ["mp4", "webm", "mov", "mkv"], audio: ["mp3", "m4a", "wav", "ogg", "flac", "opus"] };

/** Formats every one of the files can become: [{fmt, browser}] (browser: no server needed for any of them). */
function convertTargets(files) {
  let common = null;
  for (const f of files) {
    const c = CONVERT[fileKind(f)];
    if (!c) return [];
    const mine = new Map([...c.browser.map(x => [x, true]), ...c.server.map(x => [x, false])]);
    if (!common) common = mine;
    else for (const [k, v] of [...common]) { if (!mine.has(k)) common.delete(k); else common.set(k, v && mine.get(k)); }
  }
  const order = [...FORMAT_GROUP.image, ...FORMAT_GROUP.video, ...FORMAT_GROUP.audio];
  return common ? order.filter(x => common.has(x)).map(x => ({ fmt: x, browser: common.get(x) })) : [];
}
const serverOk = () => LOCAL && CAPS.ffmpeg;

const ICO_SIZES = [256, 128, 64, 48, 32, 24, 16];
/** An icon file holding the image at the given sizes (square, the picture centred on a clear background). */
async function makeIco(bmp, sizes) {
  const pngs = [];
  for (const n of sizes) {
    const c = el("canvas");
    c.width = c.height = n;
    const g = c.getContext("2d"), k = n / Math.max(bmp.width, bmp.height), w = bmp.width * k, h = bmp.height * k;
    g.imageSmoothingQuality = "high";
    g.drawImage(bmp, (n - w) / 2, (n - h) / 2, w, h);
    pngs.push(new Uint8Array(await (await toBlob(c, "image/png")).arrayBuffer()));
  }
  const head = new DataView(new ArrayBuffer(6 + 16 * sizes.length));
  head.setUint16(2, 1, true); head.setUint16(4, sizes.length, true);
  let off = head.byteLength;
  sizes.forEach((n, i) => {
    const e = 6 + 16 * i;
    head.setUint8(e, n >= 256 ? 0 : n); head.setUint8(e + 1, n >= 256 ? 0 : n);
    head.setUint16(e + 4, 1, true); head.setUint16(e + 6, 32, true);
    head.setUint32(e + 8, pngs[i].length, true); head.setUint32(e + 12, off, true);
    off += pngs[i].length;
  });
  return new Blob([head.buffer, ...pngs], { type: "image/x-icon" });
}

/** One image file -> a file in another format, in the browser. */
async function convertImage(f, fmt, q, o) {
  let bmp;
  if (isSvgFile(f)) { // vector: draw it at the chosen scale (an icon at least 256 px, so it stays sharp)
    const k = +o.svgScale || 1, one = await openImage(f);
    bmp = fmt === "ico" ? await svgBitmap(f, Math.max(k, 256 / Math.max(one.width, one.height))) : k === 1 ? one : await svgBitmap(f, k);
  } else bmp = await openImage(f);
  if (fmt === "ico") {
    const sizes = o.icoSize === "all" ? ICO_SIZES.filter(n => n <= Math.max(bmp.width, bmp.height) || n === 16) : [+o.icoSize || 256];
    return { name: baseName(f.name) + ".ico", blob: await makeIco(bmp, sizes) };
  }
  if (fmt === "pdf") {
    const out = await PDFDocument.create();
    const c = drawScaled(bmp, 0, 0, bmp.width, bmp.height, bmp.width, bmp.height, "image/png");
    const img = await out.embedPng(new Uint8Array(await (await toBlob(c, "image/png")).arrayBuffer()));
    const w = bmp.width * 0.75, h = bmp.height * 0.75; // 96 pixels per inch
    out.addPage([w, h]).drawImage(img, { x: 0, y: 0, width: w, height: h });
    return { name: baseName(f.name) + ".pdf", blob: new Blob([await out.save()], { type: "application/pdf" }) };
  }
  const mime = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" }[fmt];
  const c = drawScaled(bmp, 0, 0, bmp.width, bmp.height, bmp.width, bmp.height, mime);
  return { name: baseName(f.name) + "." + fmt, blob: await toBlob(c, mime, q / 100) };
}

/** A PDF -> its pages as images (one image, or a zip of them), in the browser. */
async function convertPdf(f, fmt, q, progress) {
  const src = await PDFJS.doc(f), mime = fmt === "jpg" ? "image/jpeg" : "image/png", pages = [];
  for (let i = 0; i < src.numPages; i++) {
    const page = await src.getPage(i + 1), vp = page.getViewport({ scale: 150 / 72 });
    const c = el("canvas");
    c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
    const g = c.getContext("2d");
    g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: g, viewport: vp, annotationMode: PDFJS.lib.AnnotationMode.ENABLE_FORMS }).promise;
    pages.push({ name: `${baseName(f.name)}_${String(i + 1).padStart(3, "0")}.${fmt}`, bytes: new Uint8Array(await (await toBlob(c, mime, q / 100)).arrayBuffer()) });
    progress && progress((i + 1) / src.numPages);
  }
  if (pages.length === 1) return { name: baseName(f.name) + "." + fmt, blob: new Blob([pages[0].bytes], { type: mime }) };
  return { name: baseName(f.name) + "_" + fmt + ".zip", blob: makeZip(pages) };
}

G("convert").mount = simpleTool(G("convert"), {
  accept: "", multiple: true, stageIcon: "convert", runLabel: { zh: "轉換", en: "Convert" },
  defaults: { format: "jpg", quality: 90, icoSize: "all", svgScale: "1" },
  schemaFor(files, o) {
    const targets = convertTargets(files);
    if (!targets.length) return [];
    const usable = targets.filter(x => x.browser || serverOk());
    if (!targets.some(x => x.fmt === o.format && (x.browser || serverOk()))) o.format = (usable[0] || targets[0]).fmt;
    const choices = [];
    let last = null;
    for (const x of targets) {
      const grp = Object.keys(FORMAT_GROUP).find(k => FORMAT_GROUP[k].includes(x.fmt));
      if (last && grp !== last) choices.push(["-"]);
      last = grp;
      const ok = x.browser || serverOk();
      const lab = L(FORMAT_LABEL[x.fmt]) + (ok ? "" : L({ zh: "（本機版）", en: " (local version)" }));
      choices.push([x.fmt, lab, !ok]);
    }
    return [
      { key: "format", type: "select", dropdown: true, label: { zh: "轉成", en: "Convert to" }, choices },
      { key: "quality", label: { zh: "品質", en: "Quality" }, type: "spectrum", min: 30, max: 100, marks: [50, 75, 90], ends: [{ zh: "檔案小", en: "Smaller" }, { zh: "清楚", en: "Sharper" }], reverse: true, show: oo => ["jpg", "webp", "avif"].includes(oo.format) },
      { key: "icoSize", type: "select", dropdown: true, label: { zh: "圖示尺寸", en: "Icon size" }, show: oo => oo.format === "ico",
        choices: [["all", { zh: "多尺寸 ICO", en: "Multi-size ICO" }], ...ICO_SIZES.map(n => [String(n), n + " × " + n])] },
      ...(files.some(isSvgFile) ? [{ key: "svgScale", type: "select", dropdown: true, label: { zh: "SVG 放大", en: "SVG scale" }, show: oo => oo.format !== "ico",
        choices: ["1", "2", "4", "8"].map(n => [n, n + "×" + (n === "1" ? L({ zh: "（原尺寸）", en: " (own size)" }) : "")]) }] : []),
    ];
  },
  below() { // what each kind of file can be read from and become; greyed: needs the local version
    const kinds = [["image", { zh: "圖片", en: "Images" }], ["gif", "GIF"], ["video", { zh: "影片", en: "Video" }], ["audio", { zh: "聲音", en: "Audio" }], ["pdf", "PDF"]];
    const order = [...FORMAT_GROUP.image, ...FORMAT_GROUP.video, ...FORMAT_GROUP.audio];
    let greyed = false;
    const tag = (text, ok) => { if (!ok) greyed = true; return el("span", { class: ok ? "" : "off" }, text); };
    const rows = kinds.map(([k, label]) => {
      const c = CONVERT[k], inp = CONVERT_FROM[k];
      const ins = [...inp.browser.map(x => tag(x, true)), ...inp.local.map(x => tag(x, inp.localOk()))];
      const outs = order.filter(x => c.browser.includes(x) || c.server.includes(x))
        .map(x => tag(L(FORMAT_LABEL[x]).replace(/[（(].*$/, "").trim(), c.browser.includes(x) || serverOk()));
      return el("tr", {}, el("th", {}, L(label)), el("td", { class: "conv-in" }, ...ins), el("td", {}, ...outs));
    });
    const head = el("tr", {}, el("th"), el("th", { class: "conv-h" }, L({ zh: "可以丟進來", en: "Reads" })), el("th", { class: "conv-h" }, L({ zh: "可以轉成", en: "Becomes" })));
    return el("div", { class: "conv-list" }, el("table", {}, head, ...rows),
      greyed ? el("p", {}, L(LOCAL ? { zh: "灰色的要裝 ffmpeg。", en: "Greyed ones need ffmpeg." } : { zh: "灰色的要用本機版。", en: "Greyed ones need the local version." })) : null);
  },
  aside(files) {
    const targets = convertTargets(files);
    if (targets.length && !targets.some(x => x.browser || serverOk()))
      return el("p", { class: "aside" }, L({ zh: "影片和聲音要用本機版（ffmpeg）才能轉。", en: "Video and audio need the local version (ffmpeg)." }));
    if (targets.length) return null;
    const kinds = new Set(files.map(fileKind));
    return el("p", { class: "aside" }, kinds.has("other") ?
      L({ zh: "有不認得的檔案，只能轉圖片、影片、聲音和 PDF。", en: "Some files are not images, video, audio or PDF." }) :
      L({ zh: "這幾種檔案沒有共同能轉的格式，請分開轉。", en: "These kinds of files have no format in common; convert them separately." }));
  },
  onChoice(key, files, o) {
    // several pictures to GIF means one animation: that is "Images to GIF" (the files go along)
    if (key !== "format" || o.format !== "gif" || files.length < 2 || !files.every(f => fileKind(f) === "image")) return false;
    o.format = "jpg";
    App.open("image", "gifimages", files);
    return true;
  },
  async run(files, o, progress) {
    const targets = convertTargets(files), want = targets.find(x => x.fmt === o.format);
    if (!want) throw new Error(L({ zh: "這些檔案不能轉成這個格式", en: "These files cannot become that format" }));
    const q = clampNum(o.quality, 1, 100, 90);
    // in the browser when every file can be done there; otherwise everything goes to the local server
    if (want.browser) {
      const outs = [];
      for (let i = 0; i < files.length; i++) {
        const f = files[i];
        outs.push(fileKind(f) === "pdf" ? await convertPdf(f, o.format, q, p => progress((i + p) / files.length)) : await convertImage(f, o.format, q, o));
        progress((i + 1) / files.length);
      }
      return outs;
    }
    if (!serverOk()) throw new Error(L({ zh: "這個格式要用本機版（ffmpeg）才能轉", en: "This format needs the local version (ffmpeg)" }));
    return serverTool("convert", files, { format: o.format, quality: q, kinds: files.map(fileKind) }, progress);
  },
});

// ---------------------------------------------------------------- remove hidden information

const FOUND_LABEL = { location: { zh: "拍攝地點", en: "location" }, device: { zh: "相機或裝置", en: "camera or device" }, time: { zh: "時間", en: "time" },
  author: { zh: "作者", en: "author" }, software: { zh: "軟體", en: "software" }, title: { zh: "標題", en: "title" }, other: { zh: "其他", en: "other" } };
const foundNote = found => (found.length ?
  L({ zh: "已移除：", en: "Removed: " }) + found.map(k => L(FOUND_LABEL[k] || FOUND_LABEL.other)).join(LANG === "zh" ? "、" : ", ") :
  L({ zh: "沒有找到隱藏資訊", en: "No hidden information found" }));

/** Reads an EXIF block (starting at the TIFF header): what kinds of information it holds, and the orientation. */
function readExif(b, found) {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let le, orient = 1;
  try {
    le = dv.getUint16(0) === 0x4949;
    const u16 = o => dv.getUint16(o, le), u32 = o => dv.getUint32(o, le);
    const ifd = (off, depth) => {
      if (depth > 3 || off < 8 || off + 2 > b.length) return;
      const n = u16(off);
      for (let i = 0; i < n; i++) {
        const e = off + 2 + i * 12;
        if (e + 12 > b.length) return;
        const tag = u16(e);
        if (tag === 0x0112) orient = u16(e + 8);
        else if (tag === 0x8825) { if (u32(e + 8) + 2 <= b.length && u16(u32(e + 8)) > 1) found.add("location"); }
        else if (tag === 0x8769) ifd(u32(e + 8), depth + 1);
        else if ([0x010f, 0x0110, 0xa431, 0xa434, 0xa433, 0x927c].includes(tag)) found.add("device");
        else if ([0x0132, 0x9003, 0x9004].includes(tag)) found.add("time");
        else if (tag === 0x0131) found.add("software");
        else if ([0x013b, 0x8298, 0x9c9d, 0xa430].includes(tag)) found.add("author");
        else if ([0x010e, 0x9c9b, 0x9c9c, 0x9286].includes(tag)) found.add("title");
      }
    };
    ifd(u32(4), 0);
  } catch (e) { found.add("other"); }
  return orient;
}

/** A JPEG without EXIF, XMP, IPTC and comments (the picture data is copied as it is; the orientation is kept). */
function stripJpeg(b, found) {
  if (b[0] !== 0xff || b[1] !== 0xd8) throw new Error("not a JPEG");
  const parts = [b.subarray(0, 2)];
  let i = 2, orient = 1;
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff) throw new Error("broken JPEG");
    const m = b[i + 1];
    if (m === 0xda || m === 0xd9) { parts.push(b.subarray(i)); break; } // the picture data: copied to the end
    if (m === 0xff) { i++; continue; }
    const len = (b[i + 2] << 8) | b[i + 3], seg = b.subarray(i, i + 2 + len);
    const head = String.fromCharCode(...seg.subarray(4, 18));
    let drop = false;
    if (m === 0xe1) {
      drop = true;
      if (head.startsWith("Exif\0")) orient = readExif(seg.subarray(10), found);
      else found.add("other");
    } else if (m === 0xfe || (m >= 0xe3 && m <= 0xed)) { drop = true; found.add("other"); } // comments, IPTC and other application blocks
    if (!drop) parts.push(seg);
    i += 2 + len;
  }
  if (orient > 1 && orient <= 8) {
    // the only EXIF kept: which way is up (otherwise turned photos would show sideways)
    const x = new Uint8Array([0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, orient, 0, 0, 0, 0, 0, 0]);
    parts.splice(1, 0, x);
  }
  return new Blob(parts, { type: "image/jpeg" });
}

/** A PNG without text chunks, EXIF and the time stamp. */
function stripPng(b, found) {
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  if (sig.some((v, i) => b[i] !== v)) throw new Error("not a PNG");
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength), parts = [b.subarray(0, 8)];
  let i = 8;
  while (i + 12 <= b.length) {
    const len = dv.getUint32(i), type = String.fromCharCode(...b.subarray(i + 4, i + 8)), end = i + 12 + len;
    if (["tEXt", "zTXt", "iTXt", "eXIf", "tIME"].includes(type)) {
      if (type === "eXIf") readExif(b.subarray(i + 8, i + 8 + len), found);
      else if (type === "tIME") found.add("time");
      else {
        const key = String.fromCharCode(...b.subarray(i + 8, Math.min(i + 8 + 80, end))).split("\0")[0].toLowerCase();
        found.add(/author|artist|copyright/.test(key) ? "author" : /software|creat/.test(key) ? "software" : /time|date/.test(key) ? "time" : /title|desc/.test(key) ? "title" : "other");
      }
    } else parts.push(b.subarray(i, end));
    i = end;
    if (type === "IEND") break;
  }
  return new Blob(parts, { type: "image/png" });
}

/** A WebP without its EXIF and XMP chunks. */
function stripWebp(b, found) {
  const tag = (o) => String.fromCharCode(...b.subarray(o, o + 4));
  if (tag(0) !== "RIFF" || tag(8) !== "WEBP") throw new Error("not a WebP");
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength), chunks = [];
  let i = 12;
  while (i + 8 <= b.length) {
    const type = tag(i), len = dv.getUint32(i + 4, true), end = i + 8 + len + (len & 1);
    if (type === "EXIF") readExif(b.subarray(i + 8 + (tag(i + 8) === "Exif" ? 6 : 0), i + 8 + len), found);
    else if (type === "XMP ") found.add("other");
    else chunks.push(b.slice(i, end));
    i = end;
  }
  const vp8x = chunks.find(c => String.fromCharCode(...c.subarray(0, 4)) === "VP8X");
  if (vp8x) vp8x[8] &= ~0x0c; // the "has EXIF" and "has XMP" flags
  const size = 4 + chunks.reduce((s, c) => s + c.length, 0), head = new Uint8Array(12);
  head.set(b.subarray(0, 12));
  new DataView(head.buffer).setUint32(4, size, true);
  return new Blob([head, ...chunks], { type: "image/webp" });
}

/** A GIF without comments and extra application blocks (the animation loop setting stays). */
function stripGif(b, found) {
  if (String.fromCharCode(...b.subarray(0, 3)) !== "GIF") throw new Error("not a GIF");
  const parts = [];
  let i = 13;
  if (b[10] & 0x80) i += 3 * (1 << ((b[10] & 7) + 1));
  parts.push(b.subarray(0, i));
  const skipBlocks = j => { while (j < b.length && b[j]) j += b[j] + 1; return j + 1; };
  while (i < b.length) {
    const start = i;
    if (b[i] === 0x3b) { parts.push(b.subarray(i, i + 1)); break; }
    if (b[i] === 0x2c) {
      let j = i + 10;
      if (b[i + 9] & 0x80) j += 3 * (1 << ((b[i + 9] & 7) + 1));
      i = skipBlocks(j + 1);
      parts.push(b.subarray(start, i));
    } else if (b[i] === 0x21) {
      const label = b[i + 1];
      i = skipBlocks(i + 2);
      const app = label === 0xff ? String.fromCharCode(...b.subarray(start + 3, start + 14)) : "";
      if (label === 0xfe || (label === 0xff && !/^(NETSCAPE2\.0|ANIMEXTS1\.0)$/.test(app))) found.add("other");
      else parts.push(b.subarray(start, i));
    } else throw new Error("broken GIF");
  }
  return new Blob(parts, { type: "image/gif" });
}

/** A PDF without its document information, XMP metadata and the names on comments. */
async function stripPdf(f, found) {
  const { PDFName, PDFDict, PDFRef } = PDFLib;
  const doc = await PDFDocument.load(await readBytes(f), { ignoreEncryption: true, updateMetadata: false });
  const ctx = doc.context;
  const infoRef = ctx.trailerInfo.Info;
  const info = infoRef && ctx.lookup(infoRef);
  if (info instanceof PDFDict) {
    for (const [k] of info.entries()) {
      const key = k.asString().slice(1);
      found.add({ Author: "author", Creator: "software", Producer: "software", CreationDate: "time", ModDate: "time", Title: "title", Subject: "title", Keywords: "title" }[key] || "other");
    }
    if (infoRef instanceof PDFRef) ctx.delete(infoRef);
  }
  ctx.trailerInfo.Info = undefined;
  const dropKey = (dict, key) => {
    const v = dict.get(PDFName.of(key));
    if (!v) return false;
    dict.delete(PDFName.of(key));
    if (v instanceof PDFRef) ctx.delete(v);
    return true;
  };
  if (dropKey(doc.catalog, "Metadata")) found.add("other");
  dropKey(doc.catalog, "PieceInfo");
  for (const page of doc.getPages()) {
    if (dropKey(page.node, "Metadata")) found.add("other");
    dropKey(page.node, "PieceInfo");
    const annots = page.node.Annots();
    if (!annots) continue;
    for (let i = 0; i < annots.size(); i++) {
      const a = annots.lookup(i);
      if (!(a instanceof PDFDict)) continue;
      if (a.get(PDFName.of("T"))) { a.delete(PDFName.of("T")); found.add("author"); } // who wrote a comment
      if (a.get(PDFName.of("M"))) { a.delete(PDFName.of("M")); found.add("time"); }
    }
  }
  return new Blob([await doc.save()], { type: "application/pdf" });
}

// ---------------------------------------------------------------- looking at the hidden information

const EXIF_TAGS = { // tag: [kind, label]
  0x010f: ["device", { zh: "相機廠牌", en: "Camera make" }], 0x0110: ["device", { zh: "相機型號", en: "Camera model" }],
  0x0131: ["software", { zh: "軟體", en: "Software" }], 0x0132: ["time", { zh: "修改時間", en: "Modified" }],
  0x013b: ["author", { zh: "作者", en: "Artist" }], 0x8298: ["author", { zh: "版權", en: "Copyright" }],
  0x010e: ["title", { zh: "說明", en: "Description" }], 0x9c9b: ["title", { zh: "標題", en: "Title" }], 0x9c9c: ["other", { zh: "註解", en: "Comment" }],
  0x9c9d: ["author", { zh: "作者", en: "Author" }], 0x9c9e: ["title", { zh: "關鍵字", en: "Keywords" }], 0x9c9f: ["title", { zh: "主旨", en: "Subject" }],
  0x9003: ["time", { zh: "拍攝時間", en: "Taken" }], 0x9004: ["time", { zh: "數位化時間", en: "Digitised" }],
  0xa431: ["device", { zh: "機身序號", en: "Serial number" }], 0xa434: ["device", { zh: "鏡頭", en: "Lens" }], 0xa433: ["device", { zh: "鏡頭廠牌", en: "Lens make" }],
  0xa430: ["author", { zh: "相機擁有者", en: "Camera owner" }], 0x9286: ["other", { zh: "使用者註解", en: "User comment" }],
  0x927c: ["device", { zh: "相機廠商資料", en: "Maker notes" }], 0xa420: ["other", { zh: "影像 ID", en: "Image ID" }],
};

/** EXIF (from the TIFF header on) -> [{kind, label, value}]. */
function exifEntries(b) {
  const out = [];
  try {
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength), le = dv.getUint16(0) === 0x4949;
    const u16 = o => dv.getUint16(o, le), u32 = o => dv.getUint32(o, le), i32 = o => dv.getInt32(o, le);
    const SIZE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 };
    const value = e => {
      const type = u16(e + 2), n = u32(e + 4), size = (SIZE[type] || 1) * n, off = size <= 4 ? e + 8 : u32(e + 8);
      if (off + size > b.length) return null;
      const bytes = b.subarray(off, off + size);
      if (type === 2) return new TextDecoder("latin1").decode(bytes).replace(/\0+$/, "").trim();
      if (type === 3) return Array.from({ length: n }, (_, i) => u16(off + 2 * i));
      if (type === 4) return Array.from({ length: n }, (_, i) => u32(off + 4 * i));
      if (type === 5 || type === 10) return Array.from({ length: n }, (_, i) => (type === 5 ? u32 : i32)(off + 8 * i) / (u32(off + 8 * i + 4) || 1));
      return bytes;
    };
    const text = (tag, v) => {
      if (typeof v === "string") return v;
      if (v instanceof Uint8Array) {
        if (tag >= 0x9c9b && tag <= 0x9c9f) return new TextDecoder("utf-16le").decode(v).replace(/\0+$/, "");
        if (tag === 0x9286) return new TextDecoder(String.fromCharCode(...v.subarray(0, 5)) === "UNICO" ? "utf-16be" : "utf-8").decode(v.subarray(8)).replace(/\0+$/, "").trim();
        return L({ zh: `${v.length} 位元組`, en: `${v.length} bytes` });
      }
      return v ? v.map(x => Math.round(x * 1000) / 1000).join(", ") : "";
    };
    const gps = off => {
      const g = {};
      for (let i = 0, n = u16(off); i < n; i++) { const e = off + 2 + i * 12; g[u16(e)] = value(e); }
      const deg = (v, ref) => v && v.length === 3 ? (v[0] + v[1] / 60 + v[2] / 3600) * (/[SW]/.test(ref || "") ? -1 : 1) : null;
      const lat = deg(g[2], g[1]), lon = deg(g[4], g[3]);
      if (lat != null && lon != null) out.push({ kind: "location", label: { zh: "經緯度", en: "Coordinates" }, value: lat.toFixed(5) + ", " + lon.toFixed(5), map: [lat, lon] });
      if (g[6]) out.push({ kind: "location", label: { zh: "海拔", en: "Altitude" }, value: Math.round(g[6][0]) + " m" });
      if (g[29]) out.push({ kind: "time", label: { zh: "GPS 日期", en: "GPS date" }, value: g[29] });
    };
    const ifd = (off, depth) => {
      if (depth > 3 || off < 8 || off + 2 > b.length) return;
      for (let i = 0, n = u16(off); i < n; i++) {
        const e = off + 2 + i * 12;
        if (e + 12 > b.length) return;
        const tag = u16(e);
        if (tag === 0x8769) ifd(u32(e + 8), depth + 1);
        else if (tag === 0x8825) gps(u32(e + 8));
        else if (EXIF_TAGS[tag]) {
          const v = text(tag, value(e));
          if (v) out.push({ kind: EXIF_TAGS[tag][0], label: EXIF_TAGS[tag][1], value: v });
        }
      }
    };
    ifd(u32(4), 0);
  } catch (e) { out.push({ kind: "other", label: "EXIF", value: L({ zh: "讀不懂的資料", en: "unreadable" }) }); }
  return out;
}

/** XMP (an XML text) -> a few readable properties. */
function xmpEntries(xml) {
  const out = [], seen = new Set();
  const add = (k, v) => {
    if (/^(xmlns|rdf|x|stEvt|stRef|xmpMM:(Document|Instance|OriginalDocument)ID)/.test(k) || seen.has(k) || !v.trim()) return;
    seen.add(k);
    const kind = /GPS|Location|City|Country/i.test(k) ? "location" : /creator$|Author|Rights|Credit/i.test(k) ? "author" : /Date/i.test(k) ? "time" : /Tool|Software|Producer/i.test(k) ? "software" : /Make|Model|Lens|Serial/i.test(k) ? "device" : "other";
    out.push({ kind, label: "XMP " + k, value: v.trim() });
  };
  for (const m of xml.matchAll(/\s([\w]+:[\w]+)="([^"]+)"/g)) add(m[1], m[2]);
  for (const m of xml.matchAll(/<([\w]+:[\w]+)>([^<]+)<\/\1>/g)) add(m[1], m[2]);
  for (const m of xml.matchAll(/<([\w]+:[\w]+)>\s*<rdf:(?:Seq|Bag|Alt)>\s*<rdf:li[^>]*>([^<]+)</g)) add(m[1], m[2]);
  if (!out.length) out.push({ kind: "other", label: "XMP", value: L({ zh: `${xml.length} 字元`, en: `${xml.length} characters` }) });
  return out;
}

const latin1 = b => new TextDecoder("latin1").decode(b);
async function inflate(b) { return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream("deflate"))).arrayBuffer()); }

/** What hidden information a file holds: [{kind, label, value, map?}]; null when the kind of file cannot be read here. */
async function inspectFile(f) {
  const kind = fileKind(f), out = [];
  if (kind === "pdf") {
    const { PDFName, PDFDict, PDFString, PDFHexString, PDFRawStream } = PDFLib;
    const doc = await PDFDocument.load(await readBytes(f), { ignoreEncryption: true, updateMetadata: false });
    const str = v => (v instanceof PDFString || v instanceof PDFHexString ? v.decodeText() : String(v));
    const info = doc.context.trailerInfo.Info && doc.context.lookup(doc.context.trailerInfo.Info);
    const PDF_KEYS = { Author: ["author", { zh: "作者", en: "Author" }], Creator: ["software", { zh: "建立的軟體", en: "Created with" }], Producer: ["software", { zh: "轉檔的軟體", en: "Produced by" }],
      CreationDate: ["time", { zh: "建立時間", en: "Created" }], ModDate: ["time", { zh: "修改時間", en: "Modified" }], Title: ["title", { zh: "標題", en: "Title" }], Subject: ["title", { zh: "主旨", en: "Subject" }], Keywords: ["title", { zh: "關鍵字", en: "Keywords" }] };
    if (info instanceof PDFDict) for (const [k, v] of info.entries()) {
      const key = k.asString().slice(1), d = PDF_KEYS[key] || ["other", key];
      let val = str(v);
      const m = val.match(/^D:(\d{4})(\d\d)(\d\d)(\d\d)?(\d\d)?/);
      if (m) val = `${m[1]}-${m[2]}-${m[3]}` + (m[4] ? ` ${m[4]}:${m[5] || "00"}` : "");
      if (val.trim()) out.push({ kind: d[0], label: d[1], value: val });
    }
    const meta = doc.catalog.lookup(PDFName.of("Metadata"));
    if (meta instanceof PDFRawStream) {
      let bytes = meta.contents;
      try { if (String(meta.dict.get(PDFName.of("Filter"))) === "/FlateDecode") bytes = await inflate(bytes); } catch (e) { /* show what there is */ }
      out.push(...xmpEntries(new TextDecoder().decode(bytes)));
    }
    const names = new Set();
    for (const page of doc.getPages()) {
      const annots = page.node.Annots();
      for (let i = 0; annots && i < annots.size(); i++) { const a = annots.lookup(i); const tt = a instanceof PDFDict && a.get(PDFName.of("T")); if (tt) names.add(str(tt)); }
    }
    if (names.size) out.push({ kind: "author", label: { zh: "註解的作者", en: "Comment authors" }, value: [...names].join("、") });
    return out;
  }
  if (kind === "video" || kind === "audio") {
    if (!serverOk()) return null;
    if (!f._srv) f._srv = await API.upload(f);
    const { tags } = await API.post("/api/tags", { id: f._srv.id });
    const KINDS = [["location", "location"], ["iso6709", "location"], ["gps", "location"], ["make", "device"], ["model", "device"], ["creation_time", "time"], ["date", "time"],
      ["artist", "author"], ["author", "author"], ["encoder", "software"], ["software", "software"], ["title", "title"]];
    for (const [where, k, v] of tags) {
      if (/^(language|handler_name|vendor_id|major_brand|minor_version|compatible_brands)$/i.test(k)) continue;
      const kk = KINDS.find(([pat]) => k.toLowerCase().includes(pat));
      out.push({ kind: kk ? kk[1] : "other", label: (where === "file" ? "" : where + " · ") + k, value: v });
    }
    return out;
  }
  if (kind !== "image" && kind !== "gif") return null;
  const b = await readBytes(f);
  if (b[0] === 0xff && b[1] === 0xd8) {
    for (let i = 2; i + 4 <= b.length;) {
      if (b[i] !== 0xff) break;
      const m = b[i + 1];
      if (m === 0xda || m === 0xd9) break;
      if (m === 0xff) { i++; continue; }
      const len = (b[i + 2] << 8) | b[i + 3], seg = b.subarray(i + 4, i + 2 + len), head = latin1(seg.subarray(0, 30));
      if (m === 0xe1 && head.startsWith("Exif\0")) out.push(...exifEntries(seg.subarray(6)));
      else if (m === 0xe1 && head.startsWith("http://ns.adobe.com/xap/1.0/")) out.push(...xmpEntries(new TextDecoder().decode(seg.subarray(29))));
      else if (m === 0xed) out.push({ kind: "other", label: "IPTC", value: L({ zh: `${seg.length} 位元組`, en: `${seg.length} bytes` }) });
      else if (m === 0xfe) out.push({ kind: "other", label: { zh: "註解", en: "Comment" }, value: new TextDecoder().decode(seg).trim() });
      i += 2 + len;
    }
  } else if (b[0] === 0x89 && b[1] === 0x50) {
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    for (let i = 8; i + 12 <= b.length;) {
      const len = dv.getUint32(i), type = latin1(b.subarray(i + 4, i + 8)), data = b.subarray(i + 8, i + 8 + len);
      if (type === "eXIf") out.push(...exifEntries(data));
      else if (type === "tIME") out.push({ kind: "time", label: { zh: "修改時間", en: "Modified" }, value: `${dv.getUint16(i + 8)}-${data[2]}-${data[3]} ${data[4]}:${String(data[5]).padStart(2, "0")}` });
      else if (type === "tEXt" || type === "zTXt" || type === "iTXt") {
        const z = data.indexOf(0), key = latin1(data.subarray(0, z));
        let val = "";
        try {
          if (type === "tEXt") val = latin1(data.subarray(z + 1));
          else if (type === "zTXt") val = latin1(await inflate(data.subarray(z + 2)));
          else {
            const comp = data[z + 1];
            let p2 = data.indexOf(0, z + 3); p2 = data.indexOf(0, p2 + 1);
            const body = data.subarray(p2 + 1);
            val = new TextDecoder().decode(comp ? await inflate(body) : body);
          }
        } catch (e) { val = "…"; }
        if (/xmp/i.test(key)) out.push(...xmpEntries(val));
        else {
          const k = key.toLowerCase();
          out.push({ kind: /author|artist|copyright/.test(k) ? "author" : /software|creat/.test(k) ? "software" : /time|date/.test(k) ? "time" : /title|desc/.test(k) ? "title" : "other", label: key, value: val });
        }
      }
      i += 12 + len;
      if (type === "IEND") break;
    }
  } else if (latin1(b.subarray(0, 4)) === "RIFF" && latin1(b.subarray(8, 12)) === "WEBP") {
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    for (let i = 12; i + 8 <= b.length;) {
      const type = latin1(b.subarray(i, i + 4)), len = dv.getUint32(i + 4, true), data = b.subarray(i + 8, i + 8 + len);
      if (type === "EXIF") out.push(...exifEntries(latin1(data.subarray(0, 4)) === "Exif" ? data.subarray(6) : data));
      else if (type === "XMP ") out.push(...xmpEntries(new TextDecoder().decode(data)));
      i += 8 + len + (len & 1);
    }
  } else if (latin1(b.subarray(0, 3)) === "GIF") {
    let i = 13;
    if (b[10] & 0x80) i += 3 * (1 << ((b[10] & 7) + 1));
    const blocks = j => { const parts = []; while (j < b.length && b[j]) { parts.push(b.subarray(j + 1, j + 1 + b[j])); j += b[j] + 1; } return [parts, j + 1]; };
    while (i < b.length && b[i] !== 0x3b) {
      if (b[i] === 0x2c) { let j = i + 10; if (b[i + 9] & 0x80) j += 3 * (1 << ((b[i + 9] & 7) + 1)); i = blocks(j + 1)[1]; }
      else if (b[i] === 0x21) {
        const label = b[i + 1], [parts, next] = blocks(i + 2);
        if (label === 0xfe) out.push({ kind: "other", label: { zh: "註解", en: "Comment" }, value: latin1(new Uint8Array(parts.flatMap(x => [...x]))).trim() });
        else if (label === 0xff && parts[0] && !/^(NETSCAPE2\.0|ANIMEXTS1\.0)$/.test(latin1(parts[0]))) {
          const id = latin1(parts[0]);
          if (/XMP/.test(id)) out.push(...xmpEntries(latin1(new Uint8Array(parts.slice(1).flatMap(x => [...x])))));
          else out.push({ kind: "other", label: { zh: "附加資料", en: "Extra data" }, value: id });
        }
        i = next;
      } else break;
    }
  } else return null;
  return out;
}

/** The hidden information of the files, as a list per file. */
async function inspectView(files) {
  const box = el("div", { class: "metaview" });
  for (const f of files) {
    let entries;
    try { entries = await inspectFile(f); } catch (e) { entries = [{ kind: "other", label: L({ zh: "讀取失敗", en: "Could not read" }), value: e.message }]; }
    const rows = !entries ? [el("p", { class: "aside" }, fileKind(f) === "video" || fileKind(f) === "audio" ?
        L({ zh: "網頁版看不到影片和聲音裡的資訊（本機版可以）", en: "The web version cannot read video and audio (the local version can)" }) :
        L({ zh: "這種檔案還看不了", en: "This kind of file cannot be read yet" }))] :
      !entries.length ? [el("p", { class: "aside" }, L({ zh: "沒有找到隱藏資訊", en: "No hidden information found" }))] :
      entries.map(x => el("div", { class: "metarow" },
        el("span", { class: "metakind k-" + x.kind }, L(FOUND_LABEL[x.kind] || FOUND_LABEL.other)),
        el("span", { class: "metaname" }, L(x.label)),
        el("span", { class: "metaval" }, x.value, x.map ? el("a", { href: `https://www.openstreetmap.org/?mlat=${x.map[0]}&mlon=${x.map[1]}#map=15/${x.map[0]}/${x.map[1]}`, target: "_blank", rel: "noopener" }, L({ zh: " 地圖 ↗", en: " map ↗" })) : null)));
    box.append(el("section", { class: "metafile" }, el("h4", { title: f.name }, icon("file", 15), f.name, entries && entries.length ? el("span", { class: "count" }, L({ zh: ` ${entries.length} 項`, en: ` ${entries.length} items` })) : null), ...rows));
  }
  return box;
}

G("meta").mount = simpleTool(G("meta"), {
  accept: "", multiple: true, stageIcon: "shield", runLabel: { zh: "全部移除", en: "Remove all" },
  preview: inspectView, previewClass: "plain",
  async run(files, o, progress) {
    const outs = [], toServer = [];
    for (let i = 0; i < files.length; i++) {
      const f = files[i], kind = fileKind(f), found = new Set();
      const ext = (f.name.match(/\.[^.]+$/) || [""])[0];
      const name = baseName(f.name) + "_clean" + ext;
      let blob = null;
      if (kind === "pdf") blob = await stripPdf(f, found);
      else if (kind === "image" || kind === "gif") {
        const b = await readBytes(f);
        if (b[0] === 0xff && b[1] === 0xd8) blob = stripJpeg(b, found);
        else if (b[0] === 0x89 && b[1] === 0x50) blob = stripPng(b, found);
        else if (b[0] === 0x52 && b[8] === 0x57) blob = stripWebp(b, found);
        else if (b[0] === 0x47 && b[1] === 0x49) blob = stripGif(b, found);
      }
      if (blob) outs.push({ name, blob, note: foundNote([...found]) });
      else if (kind === "video" || kind === "audio") toServer.push(f);
      else throw new Error(f.name + L({ zh: "：這種檔案還不能處理（可以用 JPG、PNG、WebP、GIF、PDF、影片、聲音）", en: ": this kind of file is not supported yet (JPG, PNG, WebP, GIF, PDF, video and audio are)" }));
      progress((i + 1) / files.length);
    }
    if (toServer.length) {
      if (!serverOk()) throw new Error(L({ zh: "影片和聲音要用本機版（ffmpeg）處理", en: "Video and audio need the local version (ffmpeg)" }));
      const res = await serverTool("meta.strip", toServer, {}, progress);
      for (const r of res) outs.push({ ...r, note: foundNote(r.note || []) });
    }
    return outs;
  },
});

// ---------------------------------------------------------------- clipboard inspector

/** One card per format in a paste or a drop: plain text, HTML (shown and as source), links, images and other files. */
function inspectTransfer(dt, how) {
  const cards = [];
  const sizeOf = n => L({ zh: `${n.toLocaleString()} 字元`, en: `${n.toLocaleString()} characters` });
  const card = (type, meta, body, save, copy) => el("section", { class: "cbcard pop" },
    el("div", { class: "cbhead" }, el("code", {}, type), el("span", { class: "count" }, meta), el("span", { class: "grow" }), copy || null, save || null),
    body);
  const saveBtn = (blob, name) => btn("download", t("download"), () => saveBlob(blob, name), "ghost small");
  for (const type of dt.types) {
    if (type === "Files") continue;
    const v = dt.getData(type);
    if (type === "text/html") {
      // shown in a frame that may not run scripts
      const frame = el("iframe", { class: "cbframe", sandbox: "", srcdoc: v });
      const src = el("pre", { class: "cbpre" }, v);
      src.style.display = "none";
      const seg = el("div", { class: "seg" }, [[0, { zh: "顯示", en: "Rendered" }], [1, { zh: "原始碼", en: "Source" }]].map(([i, lab]) =>
        el("button", { class: i ? "" : "on", onclick: e => {
          frame.style.display = i ? "none" : ""; src.style.display = i ? "" : "none";
          $$("button", seg).forEach(b => b.classList.toggle("on", b === e.currentTarget));
        } }, L(lab))));
      cards.push(card(type, sizeOf(v.length), el("div", {}, seg, frame, src), saveBtn(new Blob([v], { type }), "clipboard.html"), copyBtn(() => new Blob([v], { type: "text/html" }))));
    } else if (type === "text/uri-list") {
      const links = v.split(/\r?\n/).filter(x => x && !x.startsWith("#"));
      cards.push(card(type, L({ zh: `${links.length} 個連結`, en: `${links.length} links` }),
        el("ul", { class: "cblinks" }, links.map(u => el("li", {}, el("a", { href: u, target: "_blank", rel: "noopener noreferrer" }, u)))),
        saveBtn(new Blob([links.join("\n")], { type: "text/plain" }), "links.txt"), copyBtn(() => links.join("\n"))));
    } else {
      cards.push(card(type, sizeOf(v.length), el("pre", { class: "cbpre" }, v.length > 200000 ? v.slice(0, 200000) + "\n…" : v),
        saveBtn(new Blob([v], { type: "text/plain" }), "clipboard.txt"), copyBtn(() => v)));
    }
  }
  for (const f of dt.files) {
    const meta = [f.type || L({ zh: "不明類型", en: "unknown type" }), fmtSize(f.size), f.lastModified ? new Date(f.lastModified).toLocaleString() : null].filter(Boolean).join(" · ");
    let body;
    if (f.type.startsWith("image/")) {
      const img = el("img", { class: "cbimg", src: URL.createObjectURL(f), alt: "" });
      const dims = el("span", { class: "count" });
      img.onload = () => { dims.textContent = img.naturalWidth + " × " + img.naturalHeight; };
      body = el("div", {}, img, dims);
    } else body = el("div", { class: "cbfile" }, fileThumb(f, 90));
    cards.push(card("File · " + f.name, meta, body, saveBtn(f, f.name), f.type.startsWith("image/") ? copyBtn(() => f) : null));
  }
  const summary = el("div", { class: "cbsum" }, el("b", {}, how),
    dt.types.length ? dt.types.map(x => el("code", {}, x)) : L({ zh: "（是空的）", en: "(empty)" }));
  return [summary, ...cards];
}

G("clipboard").mount = (body) => {
  body.append(toolHead(G("clipboard")));
  const out = el("div", { class: "cbout" });
  const stage = el("div", { class: "stage cbstage", tabindex: 0 },
    el("div", { class: "stage-inner" }, el("div", { class: "stage-icon" }, icon("copy", 54)),
      el("div", { class: "stage-title" }, L({ zh: "點一下或按 Ctrl+V 貼上", en: "Tap, or press Ctrl+V" })),
      el("div", { class: "stage-sub" }, L({ zh: "或把東西拖進來", en: "or drop something here" }))));
  const show = (dt, how) => { out.replaceChildren(...inspectTransfer(dt, how)); stage.classList.add("small"); };
  // this tool reads pastes and drops itself (no tool takes them while it is open); a paste into a text box (the search) stays there
  const onPaste = e => {
    if (!body.isConnected || !e.clipboardData) return;
    const tg = e.target;
    if (tg && (tg.isContentEditable || tg.tagName === "TEXTAREA" || tg.tagName === "INPUT")) return;
    e.preventDefault();
    show(e.clipboardData, L({ zh: "貼上的格式：", en: "Pasted formats:" }));
  };
  // a tap reads the clipboard (phones have no Ctrl+V); the browser may ask first
  stage.onclick = async () => {
    if (!navigator.clipboard || !navigator.clipboard.read) return toast(L({ zh: "這個瀏覽器不能直接讀剪貼簿，請用 Ctrl+V", en: "This browser cannot read the clipboard directly; use Ctrl+V" }), 4000);
    let items;
    try { items = await navigator.clipboard.read(); }
    catch (e) { return toast(L({ zh: "瀏覽器不讓我讀剪貼簿，請用 Ctrl+V", en: "The browser did not allow reading the clipboard; use Ctrl+V" }), 4000); }
    // the same shape as a paste: text formats by type, everything else as files
    const texts = {}, files = [];
    for (const it of items) for (const type of it.types) {
      const b = await it.getType(type);
      if (type.startsWith("text/")) texts[type] = await b.text();
      else files.push(new File([b], "clipboard." + (type === "image/jpeg" ? "jpg" : (type.split("/")[1] || "bin").split(/[+;]/)[0]), { type }));
    }
    const types = [...Object.keys(texts), ...(files.length ? ["Files"] : [])];
    show({ types, getData: k => texts[k] || "", files }, L({ zh: "剪貼簿的格式：", en: "Clipboard formats:" }));
  };
  stage.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); stage.onclick(); } };
  const onDrop = e => { if (!body.isConnected || !e.dataTransfer) return; show(e.dataTransfer, L({ zh: "拖進來的格式：", en: "Dropped formats:" })); };
  window.addEventListener("paste", onPaste);
  window.addEventListener("drop", onDrop);
  body.append(stage, out);
  stage.focus({ preventScroll: true });
  return () => { window.removeEventListener("paste", onPaste); window.removeEventListener("drop", onDrop); };
};

// ---------------------------------------------------------------- batch rename

/** When a photo or video was taken: EXIF (photos) or the movie header (MP4, MOV); null if the file does not say. */
async function shotTime(f) {
  const head = new Uint8Array(await f.slice(0, 512 * 1024).arrayBuffer());
  const find = (b, sig, from = 0) => { outer: for (let i = from; i <= b.length - sig.length; i++) { for (let j = 0; j < sig.length; j++) if (b[i + j] !== sig[j]) continue outer; return i; } return -1; };
  // EXIF: after "Exif\0\0" (JPEG, HEIC, WebP), or the file itself (TIFF and camera raw files)
  let t = -1;
  const ex = find(head, [0x45, 0x78, 0x69, 0x66, 0, 0]);
  if (ex >= 0) t = ex + 6;
  else if ((head[0] === 0x49 && head[1] === 0x49 && head[2] === 42) || (head[0] === 0x4d && head[1] === 0x4d && head[3] === 42)) t = 0;
  if (t >= 0) {
    try {
      const b = head.subarray(t), dv = new DataView(b.buffer, b.byteOffset, b.byteLength), le = dv.getUint16(0) === 0x4949;
      const u16 = o => dv.getUint16(o, le), u32 = o => dv.getUint32(o, le);
      const tags = (off) => { const m = new Map(), n = u16(off); for (let i = 0; i < n; i++) { const e = off + 2 + i * 12; m.set(u16(e), e); } return m; };
      const text = e => new TextDecoder().decode(b.subarray(u32(e + 8), u32(e + 8) + 19));
      const ifd0 = tags(u32(4));
      let s = null;
      if (ifd0.has(0x8769)) { const sub = tags(u32(ifd0.get(0x8769) + 8)); const e = sub.get(0x9003) || sub.get(0x9004); if (e) s = text(e); }
      if (!s && ifd0.has(0x0132)) s = text(ifd0.get(0x0132));
      const m = s && s.match(/^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)/);
      if (m && +m[1] > 1900) return new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
    } catch (e) { /* not readable: fall through */ }
  }
  // MP4 / MOV: the "mvhd" box, at the start or (often) the end of the file
  if (/\.(mp4|m4v|mov|3gp)$/i.test(f.name) || /^video\/(mp4|quicktime|3gpp)/.test(f.type)) {
    const tail = f.size > head.length ? new Uint8Array(await f.slice(Math.max(head.length, f.size - 4 * 1024 * 1024)).arrayBuffer()) : new Uint8Array(0);
    for (const b of [head, tail]) {
      const i = find(b, [0x6d, 0x76, 0x68, 0x64]);
      if (i < 0 || i + 16 > b.length) continue;
      const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
      const secs = b[i + 4] === 1 ? Number(dv.getBigUint64(i + 8)) : dv.getUint32(i + 8);
      if (secs > 2082844800) return new Date((secs - 2082844800) * 1000); // counted from 1904, in UTC
    }
  }
  return null;
}

/**
 * A small sum inside { }: numbers, the block's names (yyyy, num…) and + - * / ( ). Read by hand (nothing is run).
 * Returns a whole number; throws on anything else.
 */
function renameCalc(expr, vars) {
  const toks = expr.match(/\d+(?:\.\d+)?|[a-z]+|[-+*/()]|\S/gi) || [];
  let i = 0;
  const peek = () => toks[i], take = () => toks[i++];
  const atom = () => {
    const x = take();
    if (x === undefined) throw new Error("end");
    if (x === "(") { const v = sum(); if (take() !== ")") throw new Error(")"); return v; }
    if (x === "-") return -atom();
    if (/^\d/.test(x)) return +x;
    if (/^[a-z]+$/i.test(x) && x.toLowerCase() in vars) return vars[x.toLowerCase()];
    throw new Error(x);
  };
  const prod = () => { let v = atom(); while (peek() === "*" || peek() === "/") v = take() === "*" ? v * atom() : v / atom(); return v; };
  const sum = () => { let v = prod(); while (peek() === "+" || peek() === "-") v = take() === "+" ? v + prod() : v - prod(); return v; };
  const v = sum();
  if (i < toks.length || !isFinite(v)) throw new Error("rest");
  return Math.floor(v);
}

/** A block's pattern filled in: {sums} (":3" pads to 3 digits) and the names (longest first) outside them. */
function renameFill(pattern, vars, names) {
  const pad = (n, w) => (n < 0 ? "-" : "") + String(Math.abs(n)).padStart(w, "0");
  const re = new RegExp(names.join("|"), "g");
  return pattern.split(/(\{[^{}]*\})/).map(part => {
    if (part.startsWith("{") && part.endsWith("}")) {
      const [, expr, w] = part.match(/^\{([^:]*)(?::(\d+))?\}$/) || [];
      if (expr === undefined) throw new Error(part);
      return pad(renameCalc(expr, vars), +(w || 0));
    }
    return part.replace(re, m => vars["$" + m]);
  }).join("");
}

/** The blocks a name is built from. Date, time and number are typed patterns; "?" says what can be typed. */
const RENAME_BLOCKS = [
  { id: "name", cat: "name", label: { zh: "原檔名", en: "Old name" } },
  { id: "text", cat: "text", label: { zh: "文字", en: "Text" }, value: "" },
  { id: "date", cat: "date", label: { zh: "日期", en: "Date" }, value: "yyyymmdd",
    help: { zh: "yyyy 年、yy 年後兩位、mm 月、dd 日，其他字照打。\n{ } 裡可以算：{yyyy-1911} 是民國年；{dd+1:2} 的 :2 是補到兩位。",
      en: "yyyy year, yy two-digit year, mm month, dd day; anything else stays.\nSums go in { }: {yyyy-1911} gives the Taiwan (ROC) year; :2 in {dd+1:2} pads to two digits." } },
  { id: "time", cat: "date", label: { zh: "時間", en: "Time" }, value: "hhmmss",
    help: { zh: "hh 時、mm 分、ss 秒，其他字照打。\n{ } 裡可以算，例如 {hh+8:2}。",
      en: "hh hours, mm minutes, ss seconds; anything else stays.\nSums go in { }, e.g. {hh+8:2}." } },
  { id: "num", cat: "num", label: { zh: "編號", en: "Number" }, value: "001",
    help: { zh: "打第一個號碼，幾位數就補到幾位：001 → 001、002…；100 → 100、101…\n{ } 裡可以算，num 是第幾個檔（從 1 開始）：{num*5} → 5、10…；{num*5:3} → 005、010…",
      en: "Type the first number; its digits set the padding: 001 → 001, 002…; 100 → 100, 101…\nSums go in { }, num is the file's place (from 1): {num*5} → 5, 10…; {num*5:3} → 005, 010…" } },
];

/** What a block gives for one file: x = {file, when: Date}, i = its place (0 = first). Throws on a pattern that cannot be read. */
function renamePart(def, text, x, i) {
  const p2 = n => String(n).padStart(2, "0");
  const d = x.when;
  if (def.id === "name") return baseName(x.file.name);
  if (def.id === "text") return text;
  if (def.id === "date") {
    const v = { yyyy: d.getFullYear(), yy: d.getFullYear() % 100, mm: d.getMonth() + 1, dd: d.getDate() };
    return renameFill(text, { ...v, $yyyy: v.yyyy, $yy: p2(v.yy), $mm: p2(v.mm), $dd: p2(v.dd) }, ["yyyy", "yy", "mm", "dd"]);
  }
  if (def.id === "time") {
    const v = { hh: d.getHours(), mm: d.getMinutes(), ss: d.getSeconds() };
    return renameFill(text, { ...v, $hh: p2(v.hh), $mm: p2(v.mm), $ss: p2(v.ss) }, ["hh", "mm", "ss"]);
  }
  // number: with { } the sums give it; otherwise the last run of digits counts up from itself
  if (/\{/.test(text)) return renameFill(text, { num: i + 1 }, ["(?!)"]);
  const m = text.match(/^(.*?)(\d+)(\D*)$/);
  if (!m) throw new Error("no digits");
  return m[1] + String(+m[2] + i).padStart(m[2].length, "0") + m[3];
}

G("rename").mount = (body, incoming) => {
  body.append(toolHead(G("rename")));
  const opts = Prefs.get("rename", { order: "name", when: "shot" });
  const files = [];          // {file, shot: Date|null}
  const blocks = new Map();  // key -> {def, text, palette, node}
  const whenOf = x => (opts.when === "shot" && x.shot) || new Date(x.file.lastModified || Date.now());
  const ext = name => (/\.[^.]+$/.exec(name) || [""])[0];
  const sample = () => { const x = sorted()[0] || { file: { name: "IMG_0001.jpg", lastModified: Date.now() }, shot: null }; return { file: x.file, when: whenOf(x) }; };
  const give = (b, x, i) => { try { return renamePart(b.def, b.text, x, i); } catch (e) { return null; } };

  // a block: what kind it is, a "?" for what can be typed, and the pattern (typed in the row; in the palette, what it gives)
  const node = k => {
    const b = blocks.get(k);
    if (b.node) return b.node;
    const def = b.def, inRow = !b.palette;
    const help = def.help ? el("span", { class: "rn-help nodrag", title: L(def.help), onclick: e => { e.stopPropagation(); toast(L(def.help), 9000); } }, "?") : null;
    let val;
    if (inRow && def.id !== "name") {
      val = el("input", { class: "rn-input", value: b.text, size: Math.max(2, b.text.length), spellcheck: "false", autocomplete: "off",
        oninput: e => { b.text = e.target.value; e.target.size = Math.max(2, b.text.length); preview(); } });
    } else val = el("span", { class: "rn-val" });
    b.node = el("div", { class: "rnblock rn-" + def.cat },
      el("small", {}, L(def.label), help), val,
      inRow ? el("button", { class: "rn-x nodrag", title: t("remove"), onclick: () => { row.set(row.keys.filter(x => x !== k)); preview(); } }, icon("x", 12)) : null);
    if (!inRow) b.node.onclick = () => { // a tap adds it at the end (phones, or without dragging)
      if (performance.now() - (SortList.lastDrop || 0) < 300) return;
      row.set([...row.keys, clone(k)]); preview();
    };
    return b.node;
  };
  const make = (def, palette) => { const k = uid(); blocks.set(k, { def, text: def.value ?? "", palette }); return k; };
  const clone = k => make(blocks.get(k).def, false);
  const paletteBox = el("div", { class: "rn-palette" }), rowBox = el("div", { class: "rn-row" });
  const palette = new SortList(paletteBox, { group: "rename", copyOut: true, node, cloneKey: clone, keys: RENAME_BLOCKS.map(def => make(def, true)) });
  const byId = id => RENAME_BLOCKS.find(d => d.id === id);
  const row = new SortList(rowBox, { group: "rename", node, cloneKey: clone, keys: [make(byId("date")), make({ ...byId("text"), value: "_" }), make(byId("num"))], onChange: () => preview() });
  // the text block made for the row above keeps the real definition
  for (const k of row.keys) { const b = blocks.get(k); b.def = byId(b.def.id); }

  function sorted() {
    const l = files.slice();
    if (opts.order === "name") l.sort((a, b) => a.file.name.localeCompare(b.file.name, undefined, { numeric: true }));
    if (opts.order === "time") l.sort((a, b) => whenOf(a) - whenOf(b));
    return l;
  }
  /** [old file, new name] in order; a name that is already taken gets " (2)", " (3)"…; bad: blocks whose pattern cannot be read */
  const plan = () => {
    const seen = new Map(), bad = new Set();
    const list = sorted().map((x0, i) => {
      const x = { file: x0.file, when: whenOf(x0) };
      let name = row.keys.map(k => { const v = give(blocks.get(k), x, i); if (v === null) { bad.add(k); return ""; } return v; })
        .join("").replace(/[\\/:*?"<>|\x00-\x1f]/g, "_").trim() || baseName(x.file.name);
      const key = (name + ext(x.file.name)).toLowerCase();
      const n = (seen.get(key) || 0) + 1;
      seen.set(key, n);
      if (n > 1) name += ` (${n})`;
      return { x: x0, name: name + ext(x.file.name), dup: n > 1 };
    });
    return { list, bad };
  };
  const table = el("div", { class: "rn-table" });
  const preview = () => {
    const smp = sample();
    for (const [, b] of blocks) { const v = b.node && b.node.querySelector(".rn-val"); if (v) v.textContent = b.def.id === "text" ? "abc" : give(b, smp, 0) ?? ""; }
    const { list, bad } = plan(), shown = list.slice(0, 300);
    for (const k of row.keys) blocks.get(k).node.classList.toggle("bad", bad.has(k));
    table.replaceChildren(...shown.map(({ x, name, dup }) => el("div", { class: "rn-line" + (dup ? " dup" : "") },
      el("span", { class: "rn-old", title: x.file.name }, x.file.name), icon("arrowRight", 14),
      el("span", { class: "rn-new", title: name }, name),
      opts.when === "shot" && !x.shot && row.keys.some(k => blocks.get(k).def.cat === "date") ? el("span", { class: "rn-note", title: L({ zh: "沒有拍攝時間，用修改時間", en: "No capture time: the modified time is used" }) }, "*") : null)),
      list.length > shown.length ? el("div", { class: "count" }, L({ zh: `還有 ${list.length - shown.length} 個`, en: `${list.length - shown.length} more` })) : "");
  };

  // "last time": the row and the choices of the last rename, kept in the browser; used only when asked
  const LAST = "yatb.rename.last";
  const remember = () => {
    try { localStorage.setItem(LAST, JSON.stringify({ row: row.keys.map(k => [blocks.get(k).def.id, blocks.get(k).text]), order: opts.order, when: opts.when })); } catch (e) { /* storage full or off */ }
  };
  const lastTime = () => { try { return JSON.parse(localStorage.getItem(LAST)); } catch (e) { return null; } };
  const restore = () => {
    const l = lastTime();
    if (!l || !Array.isArray(l.row)) return;
    row.set(l.row.filter(([id]) => byId(id)).map(([id, text]) => { const k = make(byId(id), false); blocks.get(k).text = String(text ?? ""); return k; }));
    if (l.order) opts.order = l.order;
    if (l.when) opts.when = l.when;
    Prefs.set("rename", opts);
    draw();
  };

  const prog = progressBar(), results = el("div", { class: "results" });
  const run = async () => {
    const { list: p, bad } = plan();
    if (!p.length) return;
    if (bad.size) return toast(L({ zh: "紅框的積木看不懂，按旁邊的 ? 看可以打什麼", en: "The blocks in red cannot be read; see their ? for what can be typed" }), 5000);
    results.innerHTML = "";
    remember();
    if (p.length === 1) return showResults(results, [{ name: p[0].name, blob: p[0].x.file }]);
    prog.set(0, t("running"));
    try {
      const parts = [];
      for (let i = 0; i < p.length; i++) { parts.push({ name: p[i].name, bytes: new Uint8Array(await p[i].x.file.arrayBuffer()) }); prog.set((i + 1) / p.length); }
      showResults(results, [{ name: L({ zh: "改名", en: "renamed" }) + ".zip", blob: makeZip(parts) }]);
      prog.set(1, t("done")); setTimeout(() => prog.hide(), 900);
    } catch (e) { prog.hide(); results.append(el("div", { class: "error" }, String(e.message || e))); }
  };

  const schema = [
    { key: "order", type: "select", label: { zh: "編號順序", en: "Number in order of" }, choices: [["name", { zh: "檔名", en: "Name" }], ["time", { zh: "時間", en: "Time" }], ["added", { zh: "放進來的順序", en: "As added" }]] },
    { key: "when", type: "select", label: { zh: "日期、時間用", en: "Date and time from" }, choices: [["shot", { zh: "拍攝時間", en: "When taken" }], ["modified", { zh: "修改時間", en: "Modified" }]] },
  ];
  const work = el("div", { class: "work" });
  const stage = dropStage({ accept: "", multiple: true, onFiles: fs => add(fs), iconName: "rename" });
  const draw = () => {
    work.innerHTML = "";
    if (!files.length) return work.append(stage);
    const clearBtn = btn("x", t("clear"), () => { files.length = 0; results.innerHTML = ""; draw(); }, "ghost small");
    const lastBtn = lastTime() ? btn("undo", L({ zh: "用上次的", en: "Use last time's" }), restore, "ghost small") : null;
    const addBtn = btn("plus", t("add"), async () => add(await pickFiles("", true)), "ghost small");
    // on a narrow screen the blocks sit right under the row (the side panel would be far below)
    const narrow = NARROW.matches;
    work.append(el("div", { class: "split2" },
      el("div", { class: "main-col" },
        rowBox, narrow ? paletteBox : null,
        el("div", { class: "bar" }, el("span", { class: "count" }, files.length + " " + L({ zh: "個檔案", en: "files" })), el("span", { class: "grow" }), lastBtn, addBtn, clearBtn),
        table, results),
      el("div", { class: "side note-paper" },
        narrow ? null : el("div", { class: "side-title" }, icon("rename", 16), L({ zh: "積木", en: "Blocks" })), narrow ? null : paletteBox,
        el("div", { class: "side-title" }, icon("sliders", 16), t("options")),
        optionsPanel(schema, opts, () => { Prefs.set("rename", opts); preview(); }),
        btn("download", L({ zh: "改名並下載", en: "Rename and download" }), run, "primary big"), prog)));
    preview();
  };
  const add = async fs => {
    if (!fs.length) return;
    const got = await Promise.all(fs.map(async file => ({ file, shot: await shotTime(file).catch(() => null) })));
    files.push(...got);
    draw();
  };
  const NARROW = matchMedia("(max-width: 1000px)");
  const relayout = () => { if (files.length) draw(); };
  NARROW.addEventListener("change", relayout);
  body.append(work);
  setPageDrop("", fs => add(fs));
  draw();
  if (incoming) add(incoming);
  return () => NARROW.removeEventListener("change", relayout);
};
