// PDF tools. Most run in the browser with pdf-lib; compressing, page images and passwords use the local server.

const { PDFDocument, StandardFonts, rgb, degrees } = PDFLib;
const PDF = ".pdf,application/pdf";
const IMG = "image/*,.heic,.heif";
const PT_PER_MM = 72 / 25.4;
const PAPER = { A4: [595.28, 841.89], A3: [841.89, 1190.55], Letter: [612, 792], A5: [419.53, 595.28] };

async function loadPdf(file) {
  return PDFDocument.load(await readBytes(file), { ignoreEncryption: true, updateMetadata: false });
}

async function savePdf(doc, name) {
  return { name, bytes: await doc.save() };
}

const rotOf = page => ((page.getRotation().angle % 360) + 360) % 360;

/** Size of a page as it is shown (after its /Rotate). */
function shownSize(page) {
  const { width, height } = page.getSize();
  return rotOf(page) % 180 ? [height, width] : [width, height];
}

/**
 * A point given in shown-page coordinates -> real page coordinates, plus the rotation to draw things with so they
 * look upright on screen.
 */
function toReal(page, dx, dy) {
  const box = page.getMediaBox(), W = box.width, H = box.height, r = rotOf(page);
  let x = dx, y = dy;
  if (r === 90) { x = W - dy; y = dx; }
  else if (r === 180) { x = W - dx; y = H - dy; }
  else if (r === 270) { x = dy; y = H - dx; }
  return { x: x + box.x, y: y + box.y, rotate: r };
}

/** Draws an object of shown size w x h centred at shown point (cx, cy): returns the drawing x, y, rotate. */
function centredAt(page, cx, cy, w, h) {
  const p = toReal(page, cx, cy), a = p.rotate * Math.PI / 180;
  return { x: p.x - (w / 2 * Math.cos(a) - h / 2 * Math.sin(a)), y: p.y - (w / 2 * Math.sin(a) + h / 2 * Math.cos(a)), rotate: degrees(p.rotate) };
}

/** Draws an embedded page (whose original page had rotation rot) to fit inside a box, centred. */
function drawFitted(out, emb, rot, x, y, w, h) {
  const dw = rot % 180 ? emb.height : emb.width, dh = rot % 180 ? emb.width : emb.height;
  const s = Math.min(w / dw, h / dh);
  const left = x + (w - dw * s) / 2, bottom = y + (h - dh * s) / 2;
  const o = { xScale: s, yScale: s };
  if (rot === 0) Object.assign(o, { x: left, y: bottom });
  else if (rot === 90) Object.assign(o, { x: left, y: bottom + emb.width * s, rotate: degrees(-90) });
  else if (rot === 180) Object.assign(o, { x: left + emb.width * s, y: bottom + emb.height * s, rotate: degrees(180) });
  else Object.assign(o, { x: left + emb.height * s, y: bottom, rotate: degrees(90) });
  out.drawPage(emb, o);
}

const pageChoices = [["all", { zh: "全部", en: "All" }], ["odd", { zh: "奇數頁", en: "Odd pages" }],
  ["even", { zh: "偶數頁", en: "Even pages" }], ["custom", { zh: "自訂", en: "Custom" }]];
const pageOptions = [
  { key: "which", type: "select", label: { zh: "哪些頁", en: "Pages" }, def: "all", choices: pageChoices, rerender: true },
  { key: "custom", type: "text", label: { zh: "頁碼", en: "Page numbers" }, def: "1-3, 5", show: o => o.which === "custom",
    hint: { zh: "例如 1-3, 5, 8-（8 到最後）", en: "e.g. 1-3, 5, 8- (8 to the end)" } },
];

async function eachPdf(files, fn) {
  const outs = [];
  for (const f of files) {
    const doc = await loadPdf(f);
    const name = await fn(doc, f);
    outs.push(await savePdf(doc, name));
  }
  return outs;
}

const PDF_TOOLS = [
  // ------------------------------------------------ organise
  { group: "group.organize", id: "merge", title: { zh: "合併 PDF", en: "Merge PDFs" },
    desc: { zh: "把多個 PDF 照順序接成一個。可以用 ↑↓ 調整順序。", en: "Join several PDFs into one, in the order shown (use ↑↓ to reorder)." },
    accept: PDF, multiple: true, ordered: true,
    async run(files) {
      const out = await PDFDocument.create();
      for (const f of files) {
        const src = await loadPdf(f);
        (await out.copyPages(src, src.getPageIndices())).forEach(p => out.addPage(p));
      }
      return bundle([await savePdf(out, baseName(files[0].name) + "_merged.pdf")], "", "application/pdf");
    } },

  { id: "split", title: { zh: "拆分 PDF", en: "Split PDF" },
    desc: { zh: "把一個 PDF 拆成好幾個檔案，多個檔案會打包成 zip。", en: "Split one PDF into several files (several files come as a zip)." },
    accept: PDF, multiple: false,
    options: [
      { key: "mode", type: "select", label: { zh: "怎麼拆", en: "How" }, def: "ranges", rerender: true, choices: [
        ["ranges", { zh: "照頁碼範圍（每段一個檔）", en: "By ranges (one file per range)" }],
        ["every", { zh: "每 N 頁一個檔", en: "Every N pages" }],
        ["each", { zh: "每頁一個檔", en: "One file per page" }]] },
      { key: "ranges", type: "text", label: { zh: "範圍", en: "Ranges" }, def: "1-3, 4-6", show: o => o.mode === "ranges",
        hint: { zh: "逗號分開，每段變一個檔。例如 1-3, 4-6, 7-", en: "Comma separated; each range becomes a file. e.g. 1-3, 4-6, 7-" } },
      { key: "n", type: "number", label: { zh: "每幾頁", en: "Pages per file" }, def: 2, min: 1, show: o => o.mode === "every" },
    ],
    async run(files, o) {
      const src = await loadPdf(files[0]), n = src.getPageCount(), stem = baseName(files[0].name);
      let groups;
      if (o.mode === "ranges") groups = parseRanges(o.ranges, n);
      else {
        const k = o.mode === "each" ? 1 : Math.max(1, Math.round(o.n));
        groups = [];
        for (let i = 0; i < n; i += k) groups.push([...Array(Math.min(k, n - i)).keys()].map(j => i + j));
      }
      const outs = [];
      for (const g of groups) {
        const out = await PDFDocument.create();
        (await out.copyPages(src, g)).forEach(p => out.addPage(p));
        const label = g.length === 1 ? g[0] + 1 : (g[0] + 1) + "-" + (g[g.length - 1] + 1);
        outs.push(await savePdf(out, stem + "_" + label + ".pdf"));
      }
      return bundle(outs, stem + "_split.zip", "application/pdf");
    } },

  { id: "extract", title: { zh: "取出頁面", en: "Extract pages" },
    desc: { zh: "把選的頁面照你寫的順序存成一個新 PDF（同一頁可以寫兩次）。", en: "Save the chosen pages, in the order written, as a new PDF (a page may repeat)." },
    accept: PDF, multiple: false,
    options: [{ key: "ranges", type: "text", label: { zh: "頁碼", en: "Pages" }, def: "1, 3-5", hint: { zh: "例如 1, 3-5, 2", en: "e.g. 1, 3-5, 2" } }],
    async run(files, o) {
      const src = await loadPdf(files[0]);
      const out = await PDFDocument.create();
      (await out.copyPages(src, parseRanges(o.ranges, src.getPageCount()).flat())).forEach(p => out.addPage(p));
      return bundle([await savePdf(out, baseName(files[0].name) + "_pages.pdf")], "", "application/pdf");
    } },

  { id: "delete", title: { zh: "刪除頁面", en: "Delete pages" },
    desc: { zh: "刪掉指定的頁面。", en: "Remove the given pages." },
    accept: PDF, multiple: false,
    options: [{ key: "ranges", type: "text", label: { zh: "要刪的頁", en: "Pages to delete" }, def: "1", hint: { zh: "例如 1, 4-6", en: "e.g. 1, 4-6" } }],
    async run(files, o) {
      const doc = await loadPdf(files[0]);
      const del = [...new Set(parseRanges(o.ranges, doc.getPageCount()).flat())].sort((a, b) => b - a);
      if (del.length >= doc.getPageCount()) throw new Error(LANG === "zh" ? "不能刪掉全部的頁" : "Cannot delete every page");
      del.forEach(i => doc.removePage(i));
      return bundle([await savePdf(doc, baseName(files[0].name) + "_deleted.pdf")], "", "application/pdf");
    } },

  { id: "organize", title: { zh: "整理頁面（拖拉排序）", en: "Organize pages (drag)" }, needs: ["gs"],
    desc: { zh: "看縮圖，拖拉換順序、轉向、刪頁。可以一次放好幾個 PDF 一起排。", en: "See thumbnails; drag to reorder, rotate or delete pages. Several PDFs can be arranged together." },
    custom: body => organizer(body) },

  { id: "rotate", title: { zh: "旋轉頁面", en: "Rotate pages" },
    desc: { zh: "把選的頁面轉 90、180 或 270 度（順時針）。", en: "Turn the chosen pages by 90, 180 or 270 degrees (clockwise)." },
    accept: PDF, multiple: true,
    options: [
      { key: "angle", type: "select", label: { zh: "角度", en: "Angle" }, def: "90",
        choices: [["90", "90°"], ["180", "180°"], ["270", "270° (−90°)"]] }, ...pageOptions],
    run: async (files, o) => bundle(await eachPdf(files, (doc, f) => {
      const pages = doc.getPages();
      for (const i of pickPages(o.which, o.custom, pages.length)) pages[i].setRotation(degrees(rotOf(pages[i]) + +o.angle));
      return baseName(f.name) + "_rotated.pdf";
    }), "rotated.zip", "application/pdf") },

  { id: "flipEven", title: { zh: "偶數頁轉 180°", en: "Turn even pages 180°" },
    desc: { zh: "雙面列印時，如果背面印出來是上下顛倒的，先用這個處理再印。", en: "For duplex printers that print the back side upside down: run this first, then print." },
    accept: PDF, multiple: true,
    run: files => eachPdf(files, (doc, f) => {
      doc.getPages().forEach((p, i) => { if (i % 2 === 1) p.setRotation(degrees(rotOf(p) + 180)); });
      return baseName(f.name) + "_flipped.pdf";
    }).then(outs => bundle(outs, "flipped.zip", "application/pdf")) },

  // ------------------------------------------------ edit / print layout
  { group: "group.edit", id: "booklet", title: { zh: "小冊子", en: "Booklet" },
    desc: { zh: "排成可以對折裝訂的小冊子：每張紙正反面各放兩頁。雙面列印選「短邊翻頁」，印完對折。頁數不是 4 的倍數會補空白頁。",
      en: "Lay pages out for a folded booklet: two pages per side of each sheet. Print duplex with \"flip on short edge\", then fold. Blank pages are added to reach a multiple of 4." },
    accept: PDF, multiple: false,
    options: [
      { key: "paper", type: "select", label: { zh: "紙張", en: "Sheet" }, def: "A4", choices: [["A4", "A4"], ["A3", "A3"], ["Letter", "Letter"], ["auto", { zh: "自動（原頁面寬度 ×2）", en: "Auto (2 × page width)" }]] },
      { key: "rtl", type: "check", label: { zh: "右翻（直排書）", en: "Right-to-left binding" }, def: false },
    ],
    async run(files, o) {
      const src = await loadPdf(files[0]), n = src.getPageCount(), N = Math.ceil(n / 4) * 4;
      const out = await PDFDocument.create();
      const embs = await out.embedPdf(await readBytes(files[0]), src.getPageIndices());
      const srcPages = src.getPages();
      let W, H;
      if (o.paper === "auto") { const [w, h] = shownSize(srcPages[0]); W = 2 * w; H = h; }
      else [H, W] = PAPER[o.paper];
      const put = (page, idx, left) => {
        if (idx >= n) return;
        drawFitted(page, embs[idx], rotOf(srcPages[idx]), left ? 0 : W / 2, 0, W / 2, H);
      };
      for (let k = 0; k < N / 4; k++) {
        const sides = [[N - 1 - 2 * k, 2 * k], [2 * k + 1, N - 2 - 2 * k]];
        for (let [l, r] of sides) {
          if (o.rtl) [l, r] = [r, l];
          const page = out.addPage([W, H]);
          put(page, l, true);
          put(page, r, false);
        }
      }
      return bundle([await savePdf(out, baseName(files[0].name) + "_booklet.pdf")], "", "application/pdf");
    } },

  { id: "nup", title: { zh: "一張印多頁", en: "Pages per sheet" },
    desc: { zh: "把 2、4、6、8 或 9 頁縮小排在同一張紙上，省紙。", en: "Shrink 2, 4, 6, 8 or 9 pages onto one sheet to save paper." },
    accept: PDF, multiple: false,
    options: [
      { key: "per", type: "select", label: { zh: "每張幾頁", en: "Pages per sheet" }, def: "2", choices: [["2", "2"], ["4", "4"], ["6", "6"], ["8", "8"], ["9", "9"]] },
      { key: "paper", type: "select", label: { zh: "紙張", en: "Sheet" }, def: "A4", choices: [["A4", "A4"], ["A3", "A3"], ["Letter", "Letter"]] },
      { key: "border", type: "check", label: { zh: "畫邊框", en: "Draw borders" }, def: false },
    ],
    async run(files, o) {
      const src = await loadPdf(files[0]), n = src.getPageCount(), srcPages = src.getPages();
      const out = await PDFDocument.create();
      const embs = await out.embedPdf(await readBytes(files[0]), src.getPageIndices());
      const per = +o.per;
      const [sw, sh] = shownSize(srcPages[0]);
      const grid = { 2: [2, 1], 4: [2, 2], 6: [2, 3], 8: [2, 4], 9: [3, 3] }[per];
      let [pw, ph] = PAPER[o.paper];
      let [cols, rows] = grid;
      // portrait pages: 2-up on a landscape sheet, the rest portrait; landscape pages: everything turned
      if (per === 2) [pw, ph] = [ph, pw];
      if (sw > sh) { [cols, rows] = [rows, cols]; [pw, ph] = [ph, pw]; }
      const m = 14, cw = (pw - 2 * m) / cols, ch = (ph - 2 * m) / rows;
      for (let i = 0; i < n; i += per) {
        const page = out.addPage([pw, ph]);
        for (let j = 0; j < per && i + j < n; j++) {
          const c = j % cols, r = Math.floor(j / cols);
          const x = m + c * cw, y = ph - m - (r + 1) * ch;
          drawFitted(page, embs[i + j], rotOf(srcPages[i + j]), x + 3, y + 3, cw - 6, ch - 6);
          if (o.border) page.drawRectangle({ x: x + 1, y: y + 1, width: cw - 2, height: ch - 2, borderColor: rgb(.6, .6, .6), borderWidth: .5 });
        }
      }
      return bundle([await savePdf(out, baseName(files[0].name) + "_" + per + "up.pdf")], "", "application/pdf");
    } },

  { id: "pagenum", title: { zh: "加頁碼", en: "Add page numbers" },
    desc: { zh: "在每頁加上頁碼。", en: "Put page numbers on the pages." },
    accept: PDF, multiple: true,
    options: [
      { key: "pos", type: "select", label: { zh: "位置", en: "Position" }, def: "bc", choices: [
        ["bc", { zh: "下方置中", en: "Bottom centre" }], ["br", { zh: "右下", en: "Bottom right" }], ["bl", { zh: "左下", en: "Bottom left" }],
        ["tc", { zh: "上方置中", en: "Top centre" }], ["tr", { zh: "右上", en: "Top right" }], ["tl", { zh: "左上", en: "Top left" }],
        ["out", { zh: "外側（奇數頁右、偶數頁左）", en: "Outside (odd right, even left)" }]] },
      { key: "format", type: "select", label: { zh: "格式", en: "Format" }, def: "{n}", choices: [
        ["{n}", "1"], ["- {n} -", "- 1 -"], ["{n} / {total}", "1 / 10"], ["Page {n}", "Page 1"], ["Page {n} of {total}", "Page 1 of 10"]] },
      { key: "first", type: "number", label: { zh: "從第幾頁開始標", en: "First page to number" }, def: 1, min: 1 },
      { key: "start", type: "number", label: { zh: "第一個號碼", en: "First number" }, def: 1 },
      { key: "size", type: "number", label: { zh: "字體大小", en: "Font size" }, def: 11, min: 4, max: 72, unit: "pt" },
      { key: "margin", type: "number", label: { zh: "離邊緣", en: "Distance from edge" }, def: 10, min: 0, max: 100, unit: "mm" },
    ],
    run: async (files, o) => bundle(await eachPdf(files, async (doc, f) => {
      const font = await doc.embedFont(StandardFonts.Helvetica);
      const pages = doc.getPages(), first = Math.max(1, Math.round(o.first)) - 1;
      const total = pages.length - first + (Math.round(o.start) - 1);
      const m = o.margin * PT_PER_MM;
      pages.forEach((page, i) => {
        if (i < first) return;
        const text = o.format.replace("{n}", i - first + Math.round(o.start)).replace("{total}", total);
        const w = font.widthOfTextAtSize(text, o.size), h = font.heightAtSize(o.size, { descender: false });
        const [W, H] = shownSize(page);
        let pos = o.pos;
        if (pos === "out") pos = (i % 2 === 0) ? "br" : "bl";
        const cx = pos[1] === "c" ? W / 2 : pos[1] === "r" ? W - m - w / 2 : m + w / 2;
        const cy = pos[0] === "b" ? m + h / 2 : H - m - h / 2;
        const p = centredAt(page, cx, cy, w, h);
        page.drawText(text, { x: p.x, y: p.y, size: o.size, font, rotate: p.rotate, color: rgb(0, 0, 0) });
      });
      return baseName(f.name) + "_numbered.pdf";
    }), "numbered.zip", "application/pdf") },

  { id: "watermark", title: { zh: "加浮水印", en: "Add watermark" },
    desc: { zh: "在每頁加上半透明文字（中文可以）。", en: "Put semi-transparent text on every page (any language)." },
    accept: PDF, multiple: true,
    options: [
      { key: "text", type: "text", label: { zh: "文字", en: "Text" }, def: "CONFIDENTIAL" },
      { key: "size", type: "number", label: { zh: "字體大小", en: "Font size" }, def: 60, min: 6, max: 400, unit: "pt" },
      { key: "angle", type: "number", label: { zh: "角度", en: "Angle" }, def: 45, min: -180, max: 180, unit: "°" },
      { key: "opacity", type: "number", label: { zh: "不透明度", en: "Opacity" }, def: 0.15, min: 0.02, max: 1, step: 0.05 },
      { key: "color", type: "color", label: { zh: "顏色", en: "Colour" }, def: "#c00000" },
      { key: "tile", type: "check", label: { zh: "鋪滿整頁", en: "Tile over the page" }, def: false },
    ],
    async run(files, o) {
      if (!String(o.text).trim()) throw new Error(LANG === "zh" ? "請輸入文字" : "Enter some text");
      const png = await textImage(o.text, o.size, o.angle, o.color);
      return bundle(await eachPdf(files, async (doc, f) => {
        const img = await doc.embedPng(png.bytes);
        for (const page of doc.getPages()) {
          const [W, H] = shownSize(page);
          const spots = [];
          if (o.tile) {
            const sx = png.w * 1.3 + 20, sy = png.h * 1.3 + 20;
            for (let y = sy / 2; y < H + sy / 2; y += sy) for (let x = sx / 2; x < W + sx / 2; x += sx) spots.push([x, y]);
          } else spots.push([W / 2, H / 2]);
          for (const [cx, cy] of spots) {
            const p = centredAt(page, cx, cy, png.w, png.h);
            page.drawImage(img, { x: p.x, y: p.y, width: png.w, height: png.h, rotate: p.rotate, opacity: o.opacity });
          }
        }
        return baseName(f.name) + "_watermark.pdf";
      }), "watermarked.zip", "application/pdf");
    } },

  { id: "crop", title: { zh: "裁切邊界", en: "Crop margins" },
    desc: { zh: "把每頁的四邊各切掉一些（以畫面上看到的方向為準）。", en: "Cut some margin off each side of the pages (as the page is shown)." },
    accept: PDF, multiple: true,
    options: [
      { key: "top", type: "number", label: { zh: "上", en: "Top" }, def: 10, min: 0, unit: "mm" },
      { key: "right", type: "number", label: { zh: "右", en: "Right" }, def: 10, min: 0, unit: "mm" },
      { key: "bottom", type: "number", label: { zh: "下", en: "Bottom" }, def: 10, min: 0, unit: "mm" },
      { key: "left", type: "number", label: { zh: "左", en: "Left" }, def: 10, min: 0, unit: "mm" }, ...pageOptions],
    run: async (files, o) => bundle(await eachPdf(files, (doc, f) => {
      const pages = doc.getPages();
      for (const i of pickPages(o.which, o.custom, pages.length)) {
        const page = pages[i], box = page.getMediaBox(), k = rotOf(page) / 90;
        const shown = [o.top, o.right, o.bottom, o.left].map(v => (v || 0) * PT_PER_MM);
        const [T, R, B, Lf] = [0, 1, 2, 3].map(j => shown[(j + k) % 4]);
        if (Lf + R >= box.width || T + B >= box.height) throw new Error(LANG === "zh" ? "切太多了" : "Margins larger than the page");
        page.setMediaBox(box.x + Lf, box.y + B, box.width - Lf - R, box.height - T - B);
        page.setCropBox(box.x + Lf, box.y + B, box.width - Lf - R, box.height - T - B);
      }
      return baseName(f.name) + "_cropped.pdf";
    }), "cropped.zip", "application/pdf") },

  // ------------------------------------------------ convert
  { group: "group.convert", id: "img2pdf", title: { zh: "圖片轉 PDF", en: "Images to PDF" },
    desc: { zh: "把多張圖片照順序做成一個 PDF，一張一頁。手機照片的方向會自動轉正。", en: "Make one PDF from images, one per page, in order. Phone photo orientation is respected." },
    accept: IMG, multiple: true, ordered: true,
    options: [
      { key: "size", type: "select", label: { zh: "頁面大小", en: "Page size" }, def: "A4", choices: [["A4", { zh: "A4（自動直橫）", en: "A4 (auto orientation)" }], ["fit", { zh: "跟圖片一樣大", en: "Same as the image" }]] },
      { key: "margin", type: "number", label: { zh: "邊界", en: "Margin" }, def: 10, min: 0, max: 50, unit: "mm" },
      { key: "quality", type: "number", label: { zh: "JPEG 品質", en: "JPEG quality" }, def: 90, min: 30, max: 100 },
    ],
    async run(files, o, ctx) {
      const out = await PDFDocument.create();
      for (let i = 0; i < files.length; i++) {
        const f = files[i];
        let bmp;
        try { bmp = await createImageBitmap(f, { imageOrientation: "from-image" }); }
        catch (e) { throw new Error(f.name + (LANG === "zh" ? "：瀏覽器打不開這種圖片，請先用「圖片轉檔」轉成 JPG" : ": the browser cannot open this image; convert it to JPG first")); }
        const c = el("canvas"); c.width = bmp.width; c.height = bmp.height;
        const g = c.getContext("2d");
        const png = /png|gif|webp/i.test(f.type);
        if (!png) { g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); }
        g.drawImage(bmp, 0, 0);
        const blob = await new Promise(r => c.toBlob(r, png ? "image/png" : "image/jpeg", o.quality / 100));
        const bytes = new Uint8Array(await blob.arrayBuffer());
        const img = png ? await out.embedPng(bytes) : await out.embedJpg(bytes);
        const m = o.margin * PT_PER_MM;
        if (o.size === "fit") {
          const w = bmp.width * 0.75, h = bmp.height * 0.75;
          out.addPage([w + 2 * m, h + 2 * m]).drawImage(img, { x: m, y: m, width: w, height: h });
        } else {
          let [W, H] = PAPER.A4;
          if (bmp.width > bmp.height) [W, H] = [H, W];
          const s = Math.min((W - 2 * m) / bmp.width, (H - 2 * m) / bmp.height);
          const w = bmp.width * s, h = bmp.height * s;
          out.addPage([W, H]).drawImage(img, { x: (W - w) / 2, y: (H - h) / 2, width: w, height: h });
        }
        ctx.progress((i + 1) / files.length);
      }
      return bundle([await savePdf(out, baseName(files[0].name) + ".pdf")], "", "application/pdf");
    } },

  { id: "pdf2img", title: { zh: "PDF 轉圖片", en: "PDF to images" }, needs: ["gs"],
    desc: { zh: "每頁轉成一張圖片（多頁會打包成 zip）。", en: "Turn every page into an image (several pages come as a zip)." },
    accept: PDF, multiple: true,
    options: [
      { key: "format", type: "select", label: { zh: "格式", en: "Format" }, def: "png", choices: [["png", "PNG"], ["jpg", "JPG"]] },
      { key: "dpi", type: "number", label: { zh: "解析度", en: "Resolution" }, def: 150, min: 30, max: 600, unit: "dpi",
        hint: { zh: "150 適合看螢幕，300 適合印刷", en: "150 for screens, 300 for printing" } },
    ],
    run: (files, o, ctx) => serverTool("pdf.images", files, o, ctx) },

  { id: "compress", title: { zh: "壓縮 PDF", en: "Compress PDF" }, needs: ["gs"],
    desc: { zh: "把 PDF 變小（主要是把圖片降解析度）。如果壓不下來會保留原檔。", en: "Make a PDF smaller (mostly by lowering image resolution). Keeps the original if it cannot be made smaller." },
    accept: PDF, multiple: true,
    options: [{ key: "level", type: "select", label: { zh: "程度", en: "Level" }, def: "ebook", choices: [
      ["screen", { zh: "最小（72 dpi，螢幕看）", en: "Smallest (72 dpi, screen)" }],
      ["ebook", { zh: "中等（150 dpi，推薦）", en: "Medium (150 dpi, recommended)" }],
      ["printer", { zh: "印刷（300 dpi）", en: "Print (300 dpi)" }]] }],
    run: (files, o, ctx) => serverTool("pdf.compress", files, o, ctx) },

  // ------------------------------------------------ security
  { group: "group.security", id: "protect", title: { zh: "加密碼", en: "Add password" }, needs: ["gs"],
    desc: { zh: "打開 PDF 時要輸入密碼。", en: "Require a password to open the PDF." },
    accept: PDF, multiple: true,
    options: [{ key: "password", type: "password", label: { zh: "密碼", en: "Password" }, def: "" }],
    run: (files, o, ctx) => serverTool("pdf.protect", files, o, ctx) },

  { id: "unlock", title: { zh: "移除密碼", en: "Remove password" }, needs: ["gs"],
    desc: { zh: "輸入密碼，存成不用密碼的 PDF。", en: "Enter the password; save a copy without it." },
    accept: PDF, multiple: true,
    options: [{ key: "password", type: "password", label: { zh: "密碼", en: "Password" }, def: "" }],
    run: (files, o, ctx) => serverTool("pdf.unlock", files, o, ctx) },
];

/** Text drawn on a canvas (so any script works), rotated; returns PNG bytes and its size in points. */
async function textImage(text, size, angle, color) {
  const k = 4, font = `bold ${size * k}px system-ui, "Noto Sans CJK TC", "Microsoft JhengHei", sans-serif`;
  const probe = el("canvas").getContext("2d");
  probe.font = font;
  const tw = probe.measureText(text).width, th = size * k * 1.25;
  const a = angle * Math.PI / 180;
  const W = Math.ceil(Math.abs(tw * Math.cos(a)) + Math.abs(th * Math.sin(a))) + 4;
  const H = Math.ceil(Math.abs(tw * Math.sin(a)) + Math.abs(th * Math.cos(a))) + 4;
  const c = el("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d");
  g.translate(W / 2, H / 2);
  g.rotate(-a);
  g.font = font; g.fillStyle = color; g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText(text, 0, 0);
  const blob = await new Promise(r => c.toBlob(r, "image/png"));
  return { bytes: new Uint8Array(await blob.arrayBuffer()), w: W / k, h: H / k };
}

// ---------------------------------------------------------------- page organiser

function organizer(body) {
  const st = organizer.state || (organizer.state = { files: [], pages: [] });
  body.append(el("h2", {}, L(PDF_TOOLS.find(x => x.id === "organize").title)),
    el("p", { class: "desc" }, L(PDF_TOOLS.find(x => x.id === "organize").desc)));
  const grid = el("div", { class: "pages" });
  const status = el("span", { class: "note" });
  const results = el("div", { class: "results" });
  const add = async fs => {
    fs = fs.filter(f => accepts(PDF, f));
    for (const f of fs) {
      status.textContent = t("uploading");
      const fi = st.files.length;
      st.files.push(f);
      try {
        f._srv = f._srv || await API.upload(f);
        status.textContent = t("running");
        const { pages } = await API.post("/api/thumbs", { id: f._srv.id, dpi: 30 });
        pages.forEach((id, i) => st.pages.push({ file: fi, page: i, rot: 0, del: false, thumb: API.fileUrl(id) }));
      } catch (e) {
        const doc = await loadPdf(f);
        for (let i = 0; i < doc.getPageCount(); i++) st.pages.push({ file: fi, page: i, rot: 0, del: false, thumb: null });
      }
      status.textContent = "";
      draw();
    }
  };
  let dragFrom = -1;
  const draw = () => {
    grid.innerHTML = "";
    st.pages.forEach((p, i) => {
      const card = el("div", { class: "page" + (p.del ? " deleted" : ""), draggable: "true" },
        el("div", { class: "thumb" }, p.thumb ? el("img", { src: p.thumb, style: `transform: rotate(${p.rot}deg)` }) : el("span", { class: "note" }, "p." + (p.page + 1))),
        el("div", { class: "bar" },
          el("button", { class: "small ghost", title: "↺", onclick: () => { p.rot = (p.rot + 270) % 360; draw(); } }, "↺"),
          el("span", {}, (st.files.length > 1 ? String.fromCharCode(65 + p.file) + "·" : "") + (p.page + 1)),
          el("button", { class: "small ghost", title: "↻", onclick: () => { p.rot = (p.rot + 90) % 360; draw(); } }, "↻"),
          el("button", { class: "small ghost", title: t("remove"), onclick: () => { p.del = !p.del; draw(); } }, p.del ? "↩" : "✕")));
      card.ondragstart = () => { dragFrom = i; card.classList.add("dragging"); };
      card.ondragend = () => card.classList.remove("dragging");
      card.ondragover = e => e.preventDefault();
      card.ondrop = e => {
        e.preventDefault();
        if (dragFrom < 0 || dragFrom === i) return;
        const [m] = st.pages.splice(dragFrom, 1);
        st.pages.splice(i, 0, m);
        dragFrom = -1;
        draw();
      };
      grid.append(card);
    });
  };
  const save = async () => {
    const keep = st.pages.filter(p => !p.del);
    if (!keep.length) return toast(t("need.files"));
    const out = await PDFDocument.create();
    const docs = await Promise.all(st.files.map(loadPdf));
    for (const p of keep) {
      const [pg] = await out.copyPages(docs[p.file], [p.page]);
      pg.setRotation(degrees(rotOf(pg) + p.rot));
      out.addPage(pg);
    }
    results.innerHTML = "";
    showResults(results, bundle([await savePdf(out, baseName(st.files[0].name) + "_organized.pdf")], "", "application/pdf"), st.files);
  };
  body.append(dropZone(PDF, true, add),
    el("div", { class: "actions" },
      el("button", { onclick: () => save().catch(e => results.append(el("p", { class: "error" }, e.message))) }, LANG === "zh" ? "存成 PDF" : "Save as PDF"),
      el("button", { class: "ghost", onclick: () => { st.pages.forEach(p => p.del = false); st.pages.sort((a, b) => a.file - b.file || a.page - b.page); st.pages.forEach(p => p.rot = 0); draw(); } }, LANG === "zh" ? "復原" : "Reset"),
      el("button", { class: "ghost", onclick: () => { st.files = []; st.pages = []; draw(); results.innerHTML = ""; } }, t("clear")),
      status),
    results, grid, el("p", { class: "note" }, t("local.note")));
  draw();
}
