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
