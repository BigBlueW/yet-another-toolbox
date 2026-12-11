// Video editor: a multi-track timeline (video, audio, stickers, subtitles), a media bin and a preview.
// Times are seconds on the timeline. A media clip shows its file from `in` to `out`, starting at `start`.
// Stickers and subtitles use in = 0 and out = their length.

Object.assign(STRINGS.zh, {
  "ed.add": "加素材", "ed.play": "播放／暫停", "ed.split": "切開", "ed.delete": "刪除", "ed.addsub": "字幕", "ed.importsrt": "匯入字幕",
  "ed.exportsrt": "匯出字幕", "ed.autosub": "自動字幕", "ed.saveproj": "存專案", "ed.openproj": "開專案", "ed.export": "輸出", "ed.magnet": "自動靠攏",
  "ed.bin": "素材", "ed.empty": "把影片、音樂、圖片拖進來或貼上", "ed.tab.props": "屬性", "ed.tab.subs": "字幕", "ed.tab.style": "字幕樣式",
  "ed.track.video": "影片", "ed.track.audio": "音訊", "ed.track.sticker": "貼圖", "ed.track.sub": "字幕",
  "ed.addaudio": "＋音訊軌", "ed.addsticker": "＋貼圖軌", "ed.nosel": "沒有選取。點時間軸上的片段來編輯它。",
  "ed.unlink": "分離音訊", "ed.relink": "連結影片和音訊", "ed.volume": "音量", "ed.start": "開始", "ed.len": "長度",
  "ed.source": "原檔", "ed.x": "水平位置", "ed.y": "垂直位置", "ed.scale": "大小", "ed.rot": "旋轉", "ed.opacity": "不透明度",
  "ed.nosubs": "還沒有字幕。按 N 在播放位置新增，或匯入 .srt。", "ed.size": "大小", "ed.color": "顏色", "ed.bold": "粗體",
  "ed.outline": "外框粗細", "ed.outlineColor": "外框顏色", "ed.box": "底色框", "ed.boxColor": "底色", "ed.pos": "離底部", "ed.font": "字型", "ed.addsubtrack": "＋字幕軌", "ed.align": "對齊", "ed.al.left": "靠左", "ed.al.center": "置中", "ed.al.right": "靠右",
  "ed.stylenosel": "請先選取字幕。", "ed.styleall": "套用到全部字幕", "ed.sharedpos": "共用位置", "ed.ownpos": "自訂位置", "ed.toshared": "回到共用位置",
  "ed.crop": "裁切", "ed.cropnone": "整個畫面", "ed.cropfit": "跟畫面一樣", "ed.cropfree": "自由", "ed.cropreset": "還原",
  "ed.total": "總長", "ed.canvas": "畫面", "ed.missing": "缺檔案，請再加入同名的檔案",
  "ed.export.title": "輸出", "ed.quality": "畫質",
  "ed.q.high": "高", "ed.q.normal": "一般", "ed.q.small": "檔案小", "ed.go": "開始輸出", "ed.close": "關閉", "ed.peaks": "分析聲音…",
  "ed.noroom": "這裡放不下", "ed.projmissing": "請再加入這些檔案：", "ed.volnote": "超過 100% 只在輸出時有效。",
});
Object.assign(STRINGS.en, {
  "ed.add": "Add media", "ed.play": "Play / pause", "ed.split": "Split", "ed.delete": "Delete", "ed.addsub": "Subtitle", "ed.importsrt": "Import subtitles",
  "ed.exportsrt": "Export subtitles", "ed.autosub": "Auto subtitles", "ed.saveproj": "Save project", "ed.openproj": "Open project", "ed.export": "Export", "ed.magnet": "Close gaps",
  "ed.bin": "Media", "ed.empty": "Drop or paste videos, music and images here", "ed.tab.props": "Properties", "ed.tab.subs": "Subtitles", "ed.tab.style": "Subtitle style",
  "ed.track.video": "Video", "ed.track.audio": "Audio", "ed.track.sticker": "Sticker", "ed.track.sub": "Subtitles",
  "ed.addaudio": "+ Audio track", "ed.addsticker": "+ Sticker track", "ed.nosel": "Nothing selected. Click a clip on the timeline to edit it.",
  "ed.unlink": "Detach audio", "ed.relink": "Link video and audio", "ed.volume": "Volume", "ed.start": "Start", "ed.len": "Length",
  "ed.source": "Source", "ed.x": "Horizontal", "ed.y": "Vertical", "ed.scale": "Size", "ed.rot": "Rotation", "ed.opacity": "Opacity",
  "ed.nosubs": "No subtitles yet. Press N to add one at the playhead, or import an .srt file.", "ed.size": "Size", "ed.color": "Colour", "ed.bold": "Bold",
  "ed.outline": "Outline", "ed.outlineColor": "Outline colour", "ed.box": "Background box", "ed.boxColor": "Box colour", "ed.pos": "From the bottom", "ed.font": "Font", "ed.addsubtrack": "+ Subtitle track", "ed.align": "Align", "ed.al.left": "Left", "ed.al.center": "Centre", "ed.al.right": "Right",
  "ed.stylenosel": "Select a subtitle first.", "ed.styleall": "Apply to all subtitles", "ed.sharedpos": "Shared position", "ed.ownpos": "Own position", "ed.toshared": "Back to the shared position",
  "ed.crop": "Crop", "ed.cropnone": "Whole picture", "ed.cropfit": "Same as the frame", "ed.cropfree": "Free", "ed.cropreset": "Reset",
  "ed.total": "Length", "ed.canvas": "Frame", "ed.missing": "Missing: add the file with this name again",
  "ed.export.title": "Export", "ed.quality": "Quality",
  "ed.q.high": "High", "ed.q.normal": "Normal", "ed.q.small": "Small file", "ed.go": "Export", "ed.close": "Close", "ed.peaks": "Analysing the sound…",
  "ed.noroom": "No room here", "ed.projmissing": "Please add these files again: ", "ed.volnote": "Above 100% only applies to the export.",
});

const TL = {
  media: [],
  tracks: [{ id: "T1", kind: "sub" }, { id: "S1", kind: "sticker" }, { id: "V1", kind: "video" }, { id: "A1", kind: "audio" }, { id: "A2", kind: "audio" }],
  clips: [],
  style: { size: 54, color: "#ffffff", bold: true, outline: 3, outlineColor: "#000000", box: false, boxColor: "#000000", align: "center", marginV: 60 },
  canvas: { w: 1920, h: 1080, fps: 30, auto: true },
  sel: new Set(),
  t: 0, playing: false, clock: null,
  pps: 40, scroll: 0, magnet: false,
  undo: [], redo: [], dirty: true, side: "props", snapX: null,
};
const ROWH = { ruler: 22, video: 58, audio: 46, sticker: 36, sub: 36 };
const SNAP = 7, EDGE = 7, MINLEN = 0.1;
const KIND_COL = { video: "rgba(36, 80, 140, .22)", audio: "rgba(47, 125, 79, .22)", sticker: "rgba(122, 62, 157, .2)", sub: "#f3d97a" };
const KIND_SEL = { video: "rgba(36, 80, 140, .42)", audio: "rgba(47, 125, 79, .42)", sticker: "rgba(122, 62, 157, .4)", sub: "#e8b93a" };
const KIND_ICON = { video: "film", audio: "music", sticker: "image", sub: "subtitle" };

// a media clip may play faster or slower: `speed` seconds of the file per second of the timeline
const spd = c => c.speed || 1;
const clipLen = c => (c.out - c.in) / spd(c);
const clipEnd = c => c.start + clipLen(c);
/** Time in the file that a media clip shows at timeline time t0. */
const srcAt = (c, t0) => c.in + (t0 - c.start) * spd(c);
const trackOf = c => TL.tracks.find(tr => tr.id === c.track);
const kindOf = c => (trackOf(c) || {}).kind;
const mediaOf = c => TL.media.find(m => m.id === c.media);
const total = () => TL.clips.reduce((m, c) => Math.max(m, clipEnd(c)), 0);
const byId = id => TL.clips.find(c => c.id === id);
const partner = c => (c && c.link ? TL.clips.find(x => x !== c && x.link === c.link) : null);
const isMedia = c => kindOf(c) === "video" || kindOf(c) === "audio";
const MEDIA_ACCEPT = "video/*,audio/*,image/*,.mkv,.mov";

// =====================================================================================================
// layout

function editorInit(root) {
  root.append(
    edToolbar(),
    el("div", { class: "ed-main" },
      el("div", { class: "ed-bin" },
        el("div", { class: "side-title" }, icon("folder", 15), el("span", { "data-i18n": "ed.bin" })),
        el("div", { class: "bin-list", id: "ed-bin" }),
        el("button", { class: "btn ghost small", onclick: () => pickFiles(MEDIA_ACCEPT, true).then(tlAddFiles) }, icon("plus"), el("span", { "data-i18n": "ed.add" }))),
      el("div", { class: "ed-view", id: "ed-view" },
        el("canvas", { id: "ed-pv" }),
        el("div", { id: "ed-pvui" }),
        el("div", { class: "empty", id: "ed-empty", onclick: () => pickFiles(MEDIA_ACCEPT, true).then(tlAddFiles) },
          icon("film", 54), el("div", { "data-i18n": "ed.empty" }))),
      el("div", { class: "ed-side" },
        el("div", { class: "ed-sidebar" }, el("div", { class: "seg" }, ["props", "subs", "style"].map(k => el("button", { "data-side": k, "data-i18n": "ed.tab." + k, onclick: () => edSide(k) }))), keysButton(shortcutsOf("editor"))),
        el("div", { class: "pane ed-info", id: "ed-pane-props" }), el("div", { class: "pane sublist", id: "ed-pane-subs" }),
        el("div", { class: "pane", id: "ed-pane-style" }))),
    el("div", { class: "ed-timeline" },
      el("div", { class: "ed-tlbar" },
        icon("zoomIn", 14), el("input", { type: "range", id: "ed-zoom", min: 0, max: 1000, value: 300, oninput: e => tlZoomTo(sliderToPps(+e.target.value)) }),
        el("button", { class: "btn small ghost", "data-i18n": "ed.addaudio", onclick: () => tlAddTrack("audio") }),
        el("button", { class: "btn small ghost", "data-i18n": "ed.addsticker", onclick: () => tlAddTrack("sticker") }),
        el("button", { class: "btn small ghost", "data-i18n": "ed.addsubtrack", onclick: () => tlAddTrack("sub") }),
        el("button", { class: "btn small ghost", onclick: edPickSticker }, icon("sticker", 14), L({ zh: "貼圖庫", en: "Stickers" })),
        el("span", { class: "grow" }), el("span", { id: "ed-status" })),
      el("div", { class: "tl-body", id: "tl-body" },
        el("div", { class: "tl-heads", id: "tl-heads" }),
        el("div", { class: "tl-lanes" }, el("canvas", { id: "ed-canvas" }))),
      el("div", { class: "ed-scroll", id: "ed-scroll" }, el("div"))));
  applyI18n(root);
  $("#ed-scroll").onscroll = e => { TL.scroll = e.target.scrollLeft / TL.pps; TL.dirty = true; };
  tlCanvasEvents($("#ed-canvas"));
  tlPreviewEvents();
  document.addEventListener("keydown", edKeys);
  new ResizeObserver(() => { TL.dirty = true; }).observe($("#tl-body"));
  new ResizeObserver(() => { TL.dirty = true; }).observe($("#ed-view"));
  requestAnimationFrame(edFrame);
  edRenderAll();
}

function edToolbar() {
  return el("div", { class: "ed-toolbar" },
    btn("plus", t("ed.add"), () => pickFiles(MEDIA_ACCEPT, true).then(tlAddFiles), "ghost"),
    el("span", { class: "tsep" }),
    el("button", { class: "btn icon", id: "ed-playbtn", title: t("ed.play") + " (Space)", onclick: edToggle }, icon(TL.playing ? "pause" : "play")),
    el("span", { class: "time", id: "ed-time" }, "0:00.0 / 0:00.0"),
    btn("scissors", t("ed.split"), tlSplit, "ghost"), btn("trash", t("ed.delete"), tlDelete, "ghost"),
    btn("undo", null, () => tlHistory(-1), "icon"), btn("redo", null, () => tlHistory(1), "icon"),
    el("label", { class: "magnet" }, el("span", { class: "switch" }, el("input", { type: "checkbox", checked: TL.magnet, onchange: e => { TL.magnet = e.target.checked; if (TL.magnet) { pushUndo(); compact(); edChanged(); } } }), el("span")), el("span", {}, t("ed.magnet"))),
    el("span", { class: "tsep" }),
    btn("subtitle", t("ed.addsub"), () => tlAddSub(TL.t), "ghost"),
    btn("filePlus", t("ed.importsrt"), () => edImportSubs(), "ghost"), btn("download", t("ed.exportsrt"), edExportSrt, "ghost"),
    LOCAL ? btn("mic", t("ed.autosub"), edAutoSubs, "ghost") : null,
    el("span", { class: "tsep" }),
    btn("save", t("ed.saveproj"), edSaveProject, "ghost"), btn("folder", t("ed.openproj"), () => edOpenProject(), "ghost"),
    el("span", { class: "grow" }),
    LOCAL ? btn("sparkle", t("ed.export"), edExportDialog, "primary") : btn("lock", t("ed.export"), edExportDialog, "locked-btn"));
}

function editorActivate() {
  TL.dirty = true;
  if ($("#ed-pane-style")) renderStyle();   // the font pair may have been changed on the settings page meanwhile
  document.title = t("tab.editor") + " · Yet Another Toolbox";
  setPageDrop(MEDIA_ACCEPT + ",.avi,.webm,.srt,.vtt,.json", fs => {
    const subs = fs.filter(f => /\.(srt|vtt)$/i.test(f.name)), proj = fs.find(f => /\.json$/i.test(f.name));
    if (proj) edOpenProject(proj);
    if (subs.length) edImportSubs(subs[0]);
    const media = fs.filter(f => !/\.(srt|vtt|json)$/i.test(f.name));
    if (media.length) tlAddFiles(media);
  });
}

function editorRelabel() {
  const old = $(".ed-toolbar");
  if (old) old.replaceWith(edToolbar());
  applyI18n($("#tab-editor"));
  edRenderAll();
}

function edStatus(s) { const e = $("#ed-status"); if (e) e.textContent = s; }

// =====================================================================================================
// media

function mediaKind(f) {
  if (f.type.startsWith("image/")) return "image";
  if (f.type.startsWith("audio/") || /\.(mp3|wav|m4a|aac|flac|ogg|opus)$/i.test(f.name)) return "audio";
  return "video";
}

async function tlAddFiles(files) {
  for (const f of files) {
    // a file that a loaded project is missing
    const missing = TL.media.find(m => m.missing && m.name === f.name);
    const m = missing || { id: uid(), name: f.name, kind: mediaKind(f), duration: 0, w: 0, h: 0, hasAudio: false };
    m.file = f; m.url = URL.createObjectURL(f); m.missing = false; m.srv = null; m.proxied = false; m.thumbs = null;
    if (!missing) TL.media.push(m);
    edRenderBin();
    try { await loadMedia(m); }
    catch (e) {
      // the browser cannot play it (e.g. HEVC, old formats): preview a converted copy instead
      try { if (m.kind !== "video" || !CAPS.ffmpeg) throw e; await previewCopy(m); }
      catch (e2) { edStatus(""); toast(f.name + ": " + e2.message, 4000); TL.media.splice(TL.media.indexOf(m), 1); edRenderBin(); continue; }
    }
    $("#ed-empty").style.display = "none";
    if (!missing) placeNew(m);
    edChanged();
    analyse(m);
  }
}

/** Reads size and length in the browser, and keeps the element used for the preview. */
function loadMedia(m) {
  return new Promise((resolve, reject) => {
    if (m.kind === "image") {
      const img = new Image();
      img.onload = () => { m.w = img.naturalWidth; m.h = img.naturalHeight; m.duration = Infinity; m.el = img; resolve(); };
      img.onerror = () => reject(new Error(L({ zh: "無法開啟圖片", en: "cannot open this image" })));
      img.src = m.url;
      return;
    }
    const v = el(m.kind === "audio" ? "audio" : "video", { preload: "auto", playsinline: true });
    v.muted = true;
    v.onloadedmetadata = () => { m.duration = v.duration; m.w = v.videoWidth || 0; m.h = v.videoHeight || 0; m.el = v; resolve(); };
    v.onerror = () => reject(new Error(L({ zh: "瀏覽器無法開啟此檔案，請先轉成 MP4", en: "the browser cannot open this file; convert it to MP4 first" })));
    v.addEventListener("seeked", () => { TL.dirty = true; });
    v.addEventListener("loadeddata", () => { TL.dirty = true; });
    v.src = m.url;
  });
}

/** New media goes on the timeline: videos at the end of the video track, music on a free audio track, images at the playhead. */
function placeNew(m) {
  pushUndo();
  if (m.kind === "video") {
    if (TL.canvas.auto && !TL.clips.some(c => kindOf(c) === "video") && m.w) { TL.canvas.w = m.w - (m.w % 2); TL.canvas.h = m.h - (m.h % 2); }
    const v = TL.tracks.find(tr => tr.kind === "video");
    const start = TL.clips.filter(c => c.track === v.id).reduce((e, c) => Math.max(e, clipEnd(c)), 0);
    TL.clips.push({ id: uid(), track: v.id, media: m.id, start, in: 0, out: m.duration });
  } else if (m.kind === "audio") {
    TL.clips.push({ id: uid(), track: freeTrack("audio", 0, m.duration).id, media: m.id, start: 0, in: 0, out: m.duration, volume: 1 });
  } else {
    TL.clips.push(stickerClip(m, freeTrack("sticker", TL.t, TL.t + 3).id, TL.t));
  }
}

function stickerClip(m, track, start) {
  // about a quarter of the frame's width, smaller for tall images
  const ar = (m.w / m.h) || 1, frameAr = TL.canvas.w / TL.canvas.h;
  const scale = Math.min(0.3, 0.4 * ar / frameAr);
  return { id: uid(), track, media: m.id, start, in: 0, out: 3, x: 0.5, y: 0.45, scale: Math.max(0.05, scale), rot: 0, opacity: 1 };
}

/** A track of this kind that is free between a and b (a new one if needed). */
function freeTrack(kind, a, b) {
  for (const tr of TL.tracks.filter(x => x.kind === kind)) {
    if (!TL.clips.some(c => c.track === tr.id && c.start < b - 1e-6 && clipEnd(c) > a + 1e-6)) return tr;
  }
  return tlAddTrack(kind, true);
}

function tlAddTrack(kind, quiet) {
  const p = { audio: "A", sticker: "S", sub: "T" }[kind];
  let n = 1;
  while (TL.tracks.some(x => x.id === p + n)) n++;
  const tr = { id: p + n, kind };
  if (kind === "audio") TL.tracks.push(tr);
  else if (kind === "sub") TL.tracks.splice(TL.tracks.findLastIndex(x => x.kind === "sub") + 1, 0, tr);
  else TL.tracks.splice(TL.tracks.findIndex(x => x.kind === "video"), 0, tr);
  if (!quiet) edChanged();
  return tr;
}

/** Sends the file to the local server once (the export and the conversions use it there). */
async function upload(m) {
  if (!m.srv) {
    edStatus(t("uploading") + " · " + m.name);
    m.srv = await API.upload(m.file, p => edStatus(t("uploading") + " " + Math.round(p * 100) + "% · " + m.name));
  }
  return m.srv;
}

/** The preview plays a converted copy (H.264, a keyframe every second); the export still uses the original. */
async function previewCopy(m) {
  await upload(m);
  if (!m.w) { const info = await API.post("/api/probe", { id: m.srv.id }); m.w = info.width; m.h = info.height; }
  const w = m.w, h = m.h, say = p => edStatus(L({ zh: "轉成順暢剪輯用的格式", en: "Converting for smooth editing" }) + " " + Math.round(p * 100) + "% · " + m.name);
  say(0);
  const [o] = await API.job("video.proxy", [m.srv.id], {}, p => say(p || 0));
  m.url = API.fileUrl(o.id); m.proxied = true;
  if (m.el && m.el.pause) { m.el.pause(); m.el.removeAttribute("src"); m.el.load(); }
  await loadMedia(m);
  m.w = w; m.h = h; // the copy may be smaller: the frame keeps the original's size
  m.last = null;
  TL.dirty = true;
  edStatus("");
}

/** Background work per media: send to the server (for export), sound levels for the waveform, thumbnails. */
async function analyse(m) {
  try {
    await upload(m);
    if (m.kind !== "image") {
      const info = await API.post("/api/probe", { id: m.srv.id, keyframes: m.kind === "video" && !m.proxied });
      // few keyframes (screen recordings often have one a minute, or only one): every jump would take seconds
      if (info.keyframeGap > 8) await previewCopy(m);
      m.hasAudio = info.hasAudio;
      const firstVideo = TL.clips.find(c => kindOf(c) === "video");
      if (info.fps && m.kind === "video" && TL.canvas.auto && firstVideo && firstVideo.media === m.id) TL.canvas.fps = Math.round(info.fps * 100) / 100;
      makeThumbs(m);
      if (m.hasAudio) { edStatus(t("ed.peaks")); m.peaks = await API.post("/api/peaks", { id: m.srv.id }); }
    }
  } catch (e) { console.warn(e); makeThumbs(m); }
  edStatus("");
  // a video's sound goes on an audio track, linked to the video clip
  if (m.kind === "video" && m.hasAudio) {
    for (const c of TL.clips.filter(c2 => c2.media === m.id && kindOf(c2) === "video" && !c2.link && !c2.audioDone)) {
      c.audioDone = true;
      c.link = uid();
      TL.clips.push({ id: uid(), track: freeTrack("audio", c.start, clipEnd(c)).id, media: m.id, start: c.start, in: c.in, out: c.out, volume: 1, link: c.link });
    }
  }
  edChanged();
}

/** Up to 24 small frames per video, drawn on its clips. */
function makeThumbs(m) {
  if (m.kind !== "video") return;
  const v = el("video", { preload: "auto", playsinline: true });
  v.muted = true;
  v.src = m.url;
  m.thumbs = [];
  const n = Math.max(2, Math.min(24, Math.ceil(m.duration / 2)));
  let i = 0;
  v.onloadeddata = () => { v.currentTime = 0.05; };
  v.onseeked = () => {
    const c = el("canvas");
    c.height = 40; c.width = Math.round(40 * (v.videoWidth / v.videoHeight || 16 / 9));
    c.getContext("2d").drawImage(v, 0, 0, c.width, c.height);
    m.thumbs.push({ t: v.currentTime, c });
    if (i === 0) edRenderBin();
    TL.dirty = true;
    if (++i < n) v.currentTime = Math.min(m.duration - 0.05, (i + 0.5) * m.duration / n);
    else { v.removeAttribute("src"); v.load(); }
  };
}

function edRenderBin() {
  const box = $("#ed-bin");
  if (!box) return;
  box.innerHTML = "";
  for (const m of TL.media) {
    let th;
    if (m.kind === "image" && m.url) th = el("img", { src: m.url, draggable: "false" });
    else if (m.thumbs && m.thumbs[0]) { th = el("img", { draggable: "false" }); th.src = m.thumbs[0].c.toDataURL(); }
    else th = icon(KIND_ICON[m.kind === "image" ? "sticker" : m.kind], 26);
    const card = el("div", { class: "bin-card" + (m.missing ? " missing" : ""), title: m.missing ? t("ed.missing") : m.name },
      el("div", { class: "bin-thumb" }, th),
      el("div", { class: "bin-name", title: m.name }, m.name),
      el("div", { class: "bin-meta" }, m.missing ? t("ed.missing") : m.kind === "image" ? `${m.w}×${m.h}` : fmtTime(m.duration, 1)));
    card.addEventListener("pointerdown", e => binDrag(e, m));
    card.addEventListener("contextmenu", e => {
      e.preventDefault();
      const used = TL.clips.some(c => c.media === m.id);
      contextMenu(e.clientX, e.clientY, [
        !m.missing && { icon: "plus", label: L({ zh: "加到播放位置", en: "Add at the playhead" }), fn: () => { const c = $("#ed-canvas"), r = c.getBoundingClientRect(), row = rows().find(r2 => r2.tr.kind === (m.kind === "image" ? "sticker" : m.kind)); tlDropMedia(m, tx(TL.t), row.y + 4); } },
        !used && { icon: "trash", label: L({ zh: "從素材移除", en: "Remove from media" }), fn: () => { TL.media = TL.media.filter(x => x !== m); edRenderBin(); $("#ed-empty").style.display = TL.media.length ? "none" : ""; } },
      ]);
    });
    box.append(card);
  }
}

/** Dragging media from the bin onto the timeline. */
function binDrag(e, m) {
  if (m.missing || e.button !== 0) return;
  e.preventDefault();
  const sx = e.clientX, sy = e.clientY;
  let ghost = null;
  const move = ev => {
    if (!ghost && Math.hypot(ev.clientX - sx, ev.clientY - sy) > 6) {
      ghost = el("div", { class: "drag-ghost bin-ghost" }, icon(KIND_ICON[m.kind === "image" ? "sticker" : m.kind], 16), m.name);
      document.body.append(ghost);
      document.body.classList.add("dragging");
    }
    if (ghost) ghost.style.transform = `translate(${ev.clientX + 10}px, ${ev.clientY + 10}px)`;
  };
  const up = ev => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    if (!ghost) return;
    ghost.remove();
    document.body.classList.remove("dragging");
    const c = $("#ed-canvas"), r = c.getBoundingClientRect();
    if (ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom) return;
    tlDropMedia(m, ev.clientX - r.left, ev.clientY - r.top);
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
}

/** Puts media at canvas point (x, y) of the timeline. */
function tlDropMedia(m, x, y) {
  const want = m.kind === "image" ? "sticker" : m.kind;
  let tr = rowAt(y);
  if (!tr || tr.kind !== want) tr = TL.tracks.find(t2 => t2.kind === want);
  pushUndo();
  const start = Math.max(0, xt(x));
  const clip = m.kind === "image" ? stickerClip(m, tr.id, start) : { id: uid(), track: tr.id, media: m.id, start, in: 0, out: m.duration, volume: m.kind === "audio" ? 1 : undefined };
  if (clip.volume === undefined) delete clip.volume;
  TL.clips.push(clip);
  const moved = [clip.id];
  if (m.kind === "video" && m.hasAudio) {
    clip.link = uid(); clip.audioDone = true;
    const a = { id: uid(), track: freeTrack("audio", start, clipEnd(clip)).id, media: m.id, start, in: 0, out: m.duration, volume: 1, link: clip.link };
    TL.clips.push(a);
    moved.push(a.id);
  }
  resolveOverlaps(new Set(moved));
  if (TL.magnet) compact();
  TL.sel = new Set([clip.id]);
  edChanged();
}

// =====================================================================================================
// editing

function snapshot() { return JSON.stringify({ tracks: TL.tracks, clips: TL.clips, style: TL.style, canvas: TL.canvas }); }
function pushUndo() { TL.undo.push(snapshot()); if (TL.undo.length > 200) TL.undo.shift(); TL.redo = []; }
function tlHistory(dir) {
  const from = dir < 0 ? TL.undo : TL.redo, to = dir < 0 ? TL.redo : TL.undo;
  if (!from.length) return;
  to.push(snapshot());
  Object.assign(TL, JSON.parse(from.pop()));
  TL.sel = new Set([...TL.sel].filter(byId));
  edChanged();
}
function edChanged() { TL.dirty = true; edRenderSide(); }

/** Pushes clips that overlap the fixed ones further right on their track (linked partners move with them). */
function resolveOverlaps(fixed) {
  for (let pass = 0; pass < 200; pass++) {
    let changed = false;
    for (const tr of TL.tracks) {
      const cs = TL.clips.filter(c => c.track === tr.id).sort((a, b) => a.start - b.start || (fixed.has(a.id) ? -1 : 1));
      for (let i = 0; i + 1 < cs.length; i++) {
        const a = cs[i], b = cs[i + 1], over = clipEnd(a) - b.start;
        if (over <= 1e-6) continue;
        let mover = b, d = over;
        if (fixed.has(b.id) && !fixed.has(a.id)) { mover = a; d = clipEnd(b) - a.start; }
        mover.start += d;
        const p = partner(mover);
        if (p) { p.start = mover.start; fixed.add(p.id); }
        fixed.add(mover.id);
        changed = true;
        break;
      }
    }
    if (!changed) return;
  }
}

/** "Close gaps": the video track's clips follow each other from 0, their sound with them. */
function compact() {
  const v = TL.tracks.find(tr => tr.kind === "video");
  let t0 = 0;
  const fixed = new Set();
  for (const c of TL.clips.filter(c2 => c2.track === v.id).sort((a, b) => a.start - b.start)) {
    c.start = t0;
    fixed.add(c.id);
    const p = partner(c);
    if (p) { p.start = t0; fixed.add(p.id); }
    t0 = clipEnd(c);
  }
  resolveOverlaps(fixed);
}

function tlSplit() {
  const t0 = TL.t;
  let targets = TL.clips.filter(c => TL.sel.has(c.id));
  if (!targets.length) targets = TL.clips.slice();
  const inside = c => t0 > c.start + 0.03 && t0 < clipEnd(c) - 0.03;
  targets = targets.filter(inside);
  for (const c of targets.slice()) { const p = partner(c); if (p && !targets.includes(p) && inside(p)) targets.push(p); }
  if (!targets.length) return;
  pushUndo();
  const newLink = new Map();
  for (const c of targets) {
    const right = { ...c, id: uid(), start: t0 };
    if (isMedia(c)) { const cut = srcAt(c, t0); right.in = cut; c.out = cut; }
    else { right.in = 0; right.out = clipEnd(c) - t0; c.out = t0 - c.start; }
    if (c.link) { if (!newLink.has(c.link)) newLink.set(c.link, uid()); right.link = newLink.get(c.link); }
    TL.clips.push(right);
  }
  TL.sel = new Set();
  edChanged();
}

function tlDelete() {
  const ids = new Set(TL.sel);
  for (const id of [...ids]) { const p = partner(byId(id)); if (p) ids.add(p.id); }
  if (!ids.size) return;
  pushUndo();
  TL.clips = TL.clips.filter(c => !ids.has(c.id));
  TL.sel = new Set();
  if (TL.magnet) compact();
  edChanged();
}

function subTrack() { return TL.tracks.find(x => x.kind === "sub"); }
const subTracks = () => TL.tracks.filter(x => x.kind === "sub");
// each subtitle has its own look (st); older projects and imported subtitles use the shared one (TL.style)
const SUB_KEYS = ["size", "color", "bold", "outline", "outlineColor", "box", "boxColor", "align"];
function subStyle(c) { return { align: "center", ...TL.style, ...(c.st || {}) }; }
function ownStyle(c) { const st = subStyle(c), o = {}; SUB_KEYS.forEach(k => { o[k] = st[k]; }); return o; }
const ALIGN_OFF = { left: 0, center: 0.5, right: 1 };
let STYLE_CLIP = null;   // a copied subtitle look

/** Moves a clip to the track above (dir -1) or below (+1) of the same kind, when it is free there. */
function tlMoveTrack(c, dir) {
  const same = TL.tracks.filter(x => x.kind === kindOf(c)), to = same[same.indexOf(trackOf(c)) + dir];
  if (!to) return;
  if (TL.clips.some(x => x !== c && x.track === to.id && x.start < clipEnd(c) - 1e-6 && clipEnd(x) > c.start + 1e-6)) return toast(t("ed.noroom"));
  pushUndo(); c.track = to.id; edChanged();
}

/** Selected subtitles get the look of `look` (one key, or all of them). */
function setSubLook(subs, look) { subs.forEach(c => { c.st = { ...ownStyle(c), ...look }; }); }

function subsApplyAll(from) {
  pushUndo();
  const look = ownStyle(from);
  TL.clips.filter(c => kindOf(c) === "sub").forEach(c => { c.st = { ...look }; });
  Object.assign(TL.style, look);   // subtitles imported later look the same
  edChanged();
}

/** Plays a media clip (and its linked partner) faster or slower; the clip gets shorter or longer. */
function tlSpeed(c, sp) {
  pushUndo();
  const group = [c, partner(c)].filter(Boolean);
  for (const x of group) x.speed = sp === 1 ? undefined : sp;
  group.forEach(x => { if (x.speed === undefined) delete x.speed; });
  resolveOverlaps(new Set(group.map(x => x.id)));
  if (TL.magnet) compact();
  edChanged();
}

/** A copy of the clip (and its partner) right after it. */
function tlDuplicate(c) {
  pushUndo();
  const link = c.link ? uid() : undefined;
  const copies = [c, partner(c)].filter(Boolean).map(x => ({ ...x, id: uid(), start: clipEnd(c), link }));
  copies.forEach(x => { if (!link) delete x.link; TL.clips.push(x); });
  resolveOverlaps(new Set(copies.map(x => x.id)));
  if (TL.magnet) compact();
  TL.sel = new Set([copies[0].id]);
  edChanged();
}

function tlUnlink(c) { pushUndo(); const q = partner(c); delete c.link; if (q) delete q.link; edChanged(); }

function tlRelink(c) {
  pushUndo();
  // re-use a free sound clip of the same file at the same place, or make one
  const same = TL.clips.find(a => kindOf(a) === "audio" && a.media === c.media && !a.link && Math.abs(a.start - c.start) < 0.05 && Math.abs(a.in - c.in) < 0.05);
  c.link = uid();
  if (same) { same.link = c.link; same.out = c.out; if (c.speed) same.speed = c.speed; else delete same.speed; }
  else TL.clips.push({ id: uid(), track: freeTrack("audio", c.start, clipEnd(c)).id, media: c.media, start: c.start, in: c.in, out: c.out, volume: 1, link: c.link, ...(c.speed ? { speed: c.speed } : {}) });
  edChanged();
}

function clipMenu(e, c) {
  const kind = kindOf(c), m = mediaOf(c), items = [];
  if (isMedia(c)) {
    const row = el("div", { class: "ctx-row" }, el("span", {}, icon("gauge", 16), L({ zh: "速度", en: "Speed" })),
      el("div", { class: "seg small" }, [0.25, 0.5, 1, 1.5, 2, 3].map(sp => el("button", { class: spd(c) === sp ? "on" : "", onclick: () => { closeMenu(); tlSpeed(c, sp); } }, sp + "×"))));
    items.push({ row });
  }
  if (kind === "video" && c.link) items.push({ icon: "scissors", label: t("ed.unlink"), fn: () => tlUnlink(c) });
  if (kind === "video" && !c.link && m && m.hasAudio) items.push({ icon: "layers", label: t("ed.relink"), fn: () => tlRelink(c) });
  if (kind === "audio") {
    if (c.link) items.push({ icon: "scissors", label: L({ zh: "跟影片分開", en: "Detach from the video" }), fn: () => tlUnlink(c) });
    items.push({ icon: (c.volume ?? 1) === 0 ? "volume" : "mute", label: (c.volume ?? 1) === 0 ? L({ zh: "取消靜音", en: "Unmute" }) : L({ zh: "靜音", en: "Mute" }),
      fn: () => { pushUndo(); c.volume = (c.volume ?? 1) === 0 ? 1 : 0; edChanged(); } });
  }
  if (kind === "video") {
    items.push({ icon: "crop", label: t("ed.crop") + "…", fn: () => edCropDialog(c) });
    if (c.crop) items.push({ icon: "undo", label: L({ zh: "取消裁切", en: "Remove the crop" }), fn: () => { pushUndo(); delete c.crop; edChanged(); } });
  }
  if (kind === "sticker") {
    items.push({ icon: "crop", label: L({ zh: "放到正中間", en: "Centre" }), fn: () => { pushUndo(); c.x = 0.5; c.y = 0.5; edChanged(); } });
    if (c.rot) items.push({ icon: "rotateCcw", label: L({ zh: "取消旋轉", en: "Reset rotation" }), fn: () => { pushUndo(); c.rot = 0; edChanged(); } });
    if (m && m.w) items.push({ icon: "resize", label: L({ zh: "填滿畫面", en: "Fill the frame" }), fn: () => {
      pushUndo(); c.x = 0.5; c.y = 0.5; c.rot = 0;
      c.scale = Math.max(1, (m.w / m.h) / (TL.canvas.w / TL.canvas.h)); edChanged();
    } });
  }
  if (kind === "sub") {
    items.push({ icon: "subtitle", label: L({ zh: "編輯文字", en: "Edit text" }), fn: () => {
      edSide("subs"); renderSubs();
      const ta = document.querySelector(`#ed-pane-subs .sub[data-id="${c.id}"] textarea`);
      if (ta) { ta.focus(); ta.scrollIntoView({ block: "nearest" }); }
    } });
    items.push({ icon: "text", label: t("ed.tab.style"), fn: () => edSide("style") });
    if (c.pos) items.push({ icon: "undo", label: t("ed.toshared"), fn: () => { pushUndo(); delete c.pos; edChanged(); } });
    items.push({ icon: "crop", label: L({ zh: "放到正中間", en: "Centre" }), fn: () => { pushUndo(); c.pos = { x: 0.5 + (ALIGN_OFF[subStyle(c).align] - 0.5) * ((PV.subs.find(b => b.id === c.id) || {}).wf || 0), y: 0.5 }; edChanged(); } });
    items.push("-");
    items.push({ icon: "copy", label: L({ zh: "複製樣式", en: "Copy the style" }), fn: () => { STYLE_CLIP = ownStyle(c); } });
    if (STYLE_CLIP) items.push({ icon: "wand", label: L({ zh: "貼上樣式", en: "Paste the style" }), fn: () => {
      pushUndo(); setSubLook([...TL.sel].map(byId).filter(x => x && kindOf(x) === "sub"), STYLE_CLIP); edChanged();
    } });
    items.push({ icon: "layers", label: t("ed.styleall"), fn: () => subsApplyAll(c) });
  }
  if (kind === "sticker" || kind === "sub") {
    const same = TL.tracks.filter(x => x.kind === kind), i = same.indexOf(trackOf(c));
    if (i > 0) items.push({ icon: "chevLeft", label: L({ zh: "移到上一條軌", en: "Move to the track above" }), fn: () => tlMoveTrack(c, -1) });
    if (i < same.length - 1) items.push({ icon: "chevRight", label: L({ zh: "移到下一條軌", en: "Move to the track below" }), fn: () => tlMoveTrack(c, 1) });
  }
  items.push("-");
  if (TL.t > c.start + 0.03 && TL.t < clipEnd(c) - 0.03) items.push({ icon: "scissors", label: L({ zh: "在播放位置切開", en: "Split at the playhead" }), key: "S", fn: () => { TL.sel = new Set([c.id]); tlSplit(); } });
  items.push({ icon: "copy", label: L({ zh: "複製一份", en: "Duplicate" }), fn: () => tlDuplicate(c) });
  items.push({ icon: "trash", label: t("ed.delete"), key: "Del", fn: tlDelete });
  contextMenu(e.clientX, e.clientY, items);
}

function tlAddSub(t0, tr) {
  if (!tr || tr.kind !== "sub") { const c0 = [...TL.sel].map(byId).find(c => c && kindOf(c) === "sub"); tr = c0 ? trackOf(c0) : subTrack(); }
  const subs = TL.clips.filter(c => c.track === tr.id);
  const inside = subs.find(s => t0 >= s.start && t0 < clipEnd(s));
  if (inside) t0 = clipEnd(inside);
  const next = subs.filter(s => s.start > t0 + 1e-3).sort((a, b) => a.start - b.start)[0];
  const end = Math.min(t0 + 2, next ? next.start : Infinity);
  if (end - t0 < 0.2) return toast(t("ed.noroom"));
  pushUndo();
  const s = { id: uid(), track: tr.id, start: t0, in: 0, out: end - t0, text: "" };
  const prev = TL.clips.filter(c => kindOf(c) === "sub" && c.start <= t0).sort((a, b) => b.start - a.start)[0];
  if (prev && prev.st) s.st = { ...prev.st };
  TL.clips.push(s);
  TL.sel = new Set([s.id]);
  edSide("subs");
  edChanged();
  const ta = document.querySelector(`#ed-pane-subs .sub[data-id="${s.id}"] textarea`);
  if (ta) { ta.focus(); ta.scrollIntoView({ block: "nearest" }); }
}

/** Moves the selected clip's start or end to the playhead ([ and ]). */
function tlTrimTo(edge) {
  const c = byId([...TL.sel][0]);
  if (!c) return;
  const t0 = TL.t;
  if (edge === "start" ? t0 >= clipEnd(c) - MINLEN : t0 <= c.start + MINLEN) return;
  pushUndo();
  for (const x of [c, partner(c)].filter(Boolean)) {
    if (edge === "start") {
      let d = t0 - x.start;
      if (isMedia(x)) { d = Math.max(-x.in / spd(x), d); x.in += d * spd(x); } else x.out -= d;
      x.start += d;
    } else {
      let out = isMedia(x) ? srcAt(x, t0) : t0 - x.start;
      if (isMedia(x)) out = Math.min(out, mediaOf(x).duration);
      x.out = out;
    }
  }
  resolveOverlaps(new Set([c.id]));
  edChanged();
}

// =====================================================================================================
// playback and preview

function edToggle() {
  if (!TL.clips.length && !TL.playing) return;
  TL.playing = !TL.playing;
  if (TL.playing) {
    if (TL.t >= total() - 0.02) TL.t = 0;
    TL.clock = { t0: performance.now(), T0: TL.t };
  } else stopMedia();
  const b = $("#ed-playbtn");
  if (b) { b.innerHTML = ""; b.append(icon(TL.playing ? "pause" : "play")); }
  TL.dirty = true;
}

const audioEls = new Map();
function audioEl(c) {
  const m = mediaOf(c);
  let a = audioEls.get(c.id);
  if (!a || a._url !== m.url) { if (a) a.pause(); a = new Audio(m.url); a._url = m.url; a.preload = "auto"; audioEls.set(c.id, a); }
  return a;
}

function stopMedia() {
  for (const m of TL.media) if (m.el && m.el.pause) m.el.pause();
  for (const a of audioEls.values()) a.pause();
}

function seekTo(t0) {
  TL.t = Math.max(0, Math.min(t0, total()));
  if (TL.playing) TL.clock = { t0: performance.now(), T0: TL.t };
  TL.holdAt = null;
  for (const m of TL.media) if (m.el) m.el._clip = null; // a jump: the video seeks, rather than the timeline following it
  TL.dirty = true;
}

/** Makes the video and audio elements play (or show) what the timeline has at the playhead; returns the video clip. */
function syncMedia() {
  const t0 = TL.t, vtrack = TL.tracks.find(tr => tr.kind === "video");
  const vc = TL.clips.find(c => c.track === vtrack.id && t0 >= c.start && t0 < clipEnd(c));
  const vm = vc && mediaOf(vc);
  let hold = false;
  for (const m of TL.media) {
    if (m.kind !== "video" || !m.el) continue;
    if (vm === m) {
      const want = srcAt(vc, t0);
      if (m.el.playbackRate !== spd(vc)) m.el.playbackRate = spd(vc);
      if (TL.playing) {
        if (m.el.paused || m.el._clip !== vc.id) {
          m.el._clip = vc.id;
          if (Math.abs(m.el.currentTime - want) > 0.05) m.el.currentTime = want;
          m.el.play().catch(() => {});
        }
        if (m.el.seeking) { // wait for the frame: the playhead stays where the seek goes
          hold = true;
          if (TL.holdAt == null) TL.holdAt = t0;
          TL.t = TL.holdAt; TL.clock = { t0: performance.now(), T0: TL.holdAt };
        } else {
          TL.holdAt = null;
          if (Math.abs(m.el.currentTime - want) > 0.3) {
            // fell behind: the timeline follows the video instead of seeking again,
            // since a seek in a file with few keyframes (e.g. screen recordings) can take seconds
            const t = vc.start + (m.el.currentTime - vc.in) / spd(vc);
            if (t >= vc.start && t < clipEnd(vc)) { TL.t = t; TL.clock = { t0: performance.now(), T0: t }; }
            else m.el.currentTime = want;
          }
        }
      } else {
        m.el._clip = null;
        if (!m.el.paused) m.el.pause();
        if (Math.abs(m.el.currentTime - want) > 0.02 && !m.el.seeking) m.el.currentTime = want;
      }
    } else if (!m.el.paused) m.el.pause();
  }
  const live = new Set();
  if (TL.playing && !hold) {
    for (const c of TL.clips) {
      if (kindOf(c) !== "audio" || !(t0 >= c.start && t0 < clipEnd(c))) continue;
      const m = mediaOf(c);
      if (!m || m.missing || !m.url) continue;
      const a = audioEl(c), want = srcAt(c, t0);
      if (a.playbackRate !== spd(c)) a.playbackRate = spd(c); // the browser keeps the pitch
      a.volume = Math.max(0, Math.min(1, c.volume ?? 1));
      if (a.paused) { a.currentTime = want; a.play().catch(() => {}); }
      else if (Math.abs(a.currentTime - want) > 0.25) a.currentTime = want;
      live.add(c.id);
    }
  }
  for (const [id, a] of audioEls) if (!live.has(id) && !a.paused) a.pause();
  return vc;
}

const PV = { k: 1, subBox: null, stickers: [] };

function edFrame() {
  if (TL.playing) {
    TL.t = TL.clock.T0 + (performance.now() - TL.clock.t0) / 1000;
    if (TL.t >= total()) { TL.t = total(); edToggle(); }
    const w = $("#ed-canvas").clientWidth, x = (TL.t - TL.scroll) * TL.pps;
    if (x > w - 40 || x < 0) setScroll(TL.t - 40 / TL.pps);
  }
  if ($("#tab-editor").classList.contains("active")) {
    const vc = syncMedia();
    if (TL.playing || TL.dirty) { drawPreview(vc); tlDraw(); positionUi(); }
    const tm = $("#ed-time");
    if (tm) tm.textContent = fmtTime(TL.t) + " / " + fmtTime(total());
    TL.dirty = false;
  }
  requestAnimationFrame(edFrame);
}

/** Sizes the preview canvas to the view, keeping the frame's shape. */
function fitPreview() {
  const view = $("#ed-view"), c = $("#ed-pv");
  const vw = Math.max(50, view.clientWidth - 16), vh = Math.max(50, view.clientHeight - 16), ar = TL.canvas.w / TL.canvas.h;
  let w = vw, h = vw / ar;
  if (h > vh) { h = vh; w = vh * ar; }
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const pw = Math.round(w * dpr), ph = Math.round(h * dpr);
  if (c.width !== pw || c.height !== ph) { c.width = pw; c.height = ph; }
  c.style.width = w + "px"; c.style.height = h + "px";
  PV.k = pw / TL.canvas.w;
  return c;
}

function drawPreview(vc) {
  const c = fitPreview(), g = c.getContext("2d"), k = PV.k;
  g.fillStyle = "#000"; g.fillRect(0, 0, c.width, c.height);
  const m = vc && mediaOf(vc);
  if (m && m.el && m.w) {
    const r = vc.crop || { x: 0, y: 0, w: 1, h: 1 }, sw = m.w * r.w, sh = m.h * r.h;
    const s = Math.min(c.width / sw, c.height / sh), w = sw * s, h = sh * s;
    if (m.el.readyState >= 2 && !m.el.seeking) {
      g.drawImage(m.el, m.w * r.x, m.h * r.y, sw, sh, (c.width - w) / 2, (c.height - h) / 2, w, h);
      // keep this frame: while the next seek runs, the preview shows it instead of black
      const f = m.last || (m.last = document.createElement("canvas"));
      if (f.width !== c.width || f.height !== c.height) { f.width = c.width; f.height = c.height; }
      const fg = f.getContext("2d");
      fg.clearRect(0, 0, f.width, f.height); fg.drawImage(c, 0, 0);
    } else if (m.last && m.last.width === c.width && m.last.height === c.height) g.drawImage(m.last, 0, 0);
  }
  // stickers: lower tracks first, so upper tracks are on top
  PV.stickers = [];
  for (const tr of TL.tracks.filter(x => x.kind === "sticker").reverse()) {
    for (const s of TL.clips.filter(c2 => c2.track === tr.id && TL.t >= c2.start && TL.t < clipEnd(c2))) {
      const sm = mediaOf(s);
      if (!sm || !sm.el || !sm.w) continue;
      const w = s.scale * c.width, h = w * sm.h / sm.w;
      g.save();
      g.globalAlpha = s.opacity ?? 1;
      g.translate(s.x * c.width, s.y * c.height);
      g.rotate((s.rot || 0) * Math.PI / 180);
      g.drawImage(sm.el, -w / 2, -h / 2, w, h);
      g.restore();
      PV.stickers.push({ id: s.id, cx: s.x * c.width, cy: s.y * c.height, w, h, rot: s.rot || 0 });
    }
  }
  // subtitles, laid out like the exported ones (sizes are pixels of a 1080p frame); lower tracks first
  PV.subs = [];
  for (const tr of subTracks().reverse()) {
    for (const sub of TL.clips.filter(x => x.track === tr.id && TL.t >= x.start && TL.t < clipEnd(x) && x.text && x.text.trim())) {
      const L0 = subLayout(g, sub, c, k), { st, f, size, lines, lh, widths, W, H, left, top, al, asc } = L0;
      const lineX = i => al === "left" ? left : al === "right" ? left + W - widths[i] : left + (W - widths[i]) / 2;
      if (st.box) {
        const pad = size * 0.18;
        g.fillStyle = hexA(st.boxColor, 0.6);
        lines.forEach((l, i) => g.fillRect(lineX(i) - pad, top + i * lh - pad, widths[i] + 2 * pad, lh + 2 * pad));
      }
      g.textAlign = "left"; g.textBaseline = "alphabetic";
      lines.forEach((l, i) => {
        const y = top + i * lh + asc;
        if (!st.box && st.outline > 0) { g.lineJoin = "round"; g.lineWidth = st.outline * 2 * f; g.strokeStyle = st.outlineColor; g.strokeText(l, lineX(i), y); }
        g.fillStyle = st.color;
        g.fillText(l, lineX(i), y);
      });
      PV.subs.push({ id: sub.id, x: left, y: top, w: W, h: H, ax: L0.ax, cy: top + H / 2, wf: W / c.width });
    }
  }
}

/** Where a subtitle goes on canvas c (k: canvas pixels per frame pixel). With its own position (pos: fractions of the
 * frame) the point is the middle of its left edge, centre or right edge, by its alignment; otherwise it sits at the
 * shared distance from the bottom. Sets g.font. */
function subLayout(g, sub, c, k) {
  const st = subStyle(sub), f = TL.canvas.h / 1080 * k, al = st.align in ALIGN_OFF ? st.align : "center";
  // an ASS font size is the height of a line (ascent + descent), so the letters are smaller than CSS pixels of that size
  const size = st.size * f, lines = sub.text.trim().split("\n"), fm = subMetrics(g, st.bold);
  g.font = `${st.bold ? "bold " : ""}${size * fm.em}px ${fontStack()}`;
  const lh = size, widths = lines.map(l => g.measureText(l).width), W = Math.max(...widths), H = lh * lines.length;
  let ax, top;
  if (sub.pos) { ax = sub.pos.x * c.width; top = sub.pos.y * c.height - H / 2; }
  else { const m = 40 * f; ax = al === "left" ? m : al === "right" ? c.width - m : c.width / 2; top = c.height - TL.style.marginV * f - H; }
  return { st, f, size, lines, lh, widths, W, H, ax, top, left: ax - W * ALIGN_OFF[al], al, asc: size * fm.asc };
}

/** For the font pair: CSS pixels per ASS size unit (em) and the ascent per size unit (asc). */
function subMetrics(g, bold) {
  const key = fontStack() + (bold ? "b" : "");
  if (subMetrics.key !== key) {
    g.font = `${bold ? "bold " : ""}100px ${fontStack()}`;
    const m = g.measureText("永Ag"), a = m.fontBoundingBoxAscent || 88, d = m.fontBoundingBoxDescent || 24;
    subMetrics.key = key; subMetrics.v = { em: 100 / (a + d), asc: a / (a + d) };
  }
  return subMetrics.v;
}

function hexA(hex, a) {
  const h = (hex || "#000000").replace("#", "");
  return `rgba(${parseInt(h.slice(0, 2), 16)}, ${parseInt(h.slice(2, 4), 16)}, ${parseInt(h.slice(4, 6), 16)}, ${a})`;
}

/** Handles for the selected sticker or subtitle, on top of the preview: resize, rotate (stickers), delete. */
function positionUi() {
  const ui = $("#ed-pvui"), c = $("#ed-pv");
  const id = [...TL.sel][0], s = PV.stickers.find(x => x.id === id), b = !s && PV.subs.find(x => x.id === id);
  if (!s && !b) { ui.innerHTML = ""; ui._for = null; return; }
  const cr = c.getBoundingClientRect(), vr = $("#ed-view").getBoundingClientRect(), dpr = c.width / cr.width;
  const key = id + (s ? ":s" : ":t");
  if (ui._for !== key) {
    ui.innerHTML = "";
    ui.append(el("div", { class: "st-box" + (b ? " sub" : "") },
      el("span", { class: "st-h st-scale", "data-h": "scale" }), s ? el("span", { class: "st-h st-rot", "data-h": "rot" }) : null,
      el("button", { class: "st-x", "data-h": "del", title: t("ed.delete") }, icon("x", 12))));
    ui._for = key;
  }
  const r = s ? { x: s.cx - s.w / 2, y: s.cy - s.h / 2, w: s.w, h: s.h, rot: s.rot } : { x: b.x, y: b.y, w: b.w, h: b.h, rot: 0 };
  Object.assign(ui.firstChild.style, {
    left: (cr.left - vr.left + r.x / dpr) + "px", top: (cr.top - vr.top + r.y / dpr) + "px",
    width: r.w / dpr + "px", height: r.h / dpr + "px", transform: `rotate(${r.rot}deg)`,
  });
}

/** What is under canvas point (px, py) of the preview: a subtitle (on top) or a sticker. */
function pvHit(px, py) {
  for (const b of [...PV.subs].reverse()) if (px >= b.x - 12 && px <= b.x + b.w + 12 && py >= b.y - 8 && py <= b.y + b.h + 8) return b.id;
  for (const s of [...PV.stickers].reverse()) {
    const a = -s.rot * Math.PI / 180, dx = px - s.cx, dy = py - s.cy;
    const lx = dx * Math.cos(a) - dy * Math.sin(a), ly = dx * Math.sin(a) + dy * Math.cos(a);
    if (Math.abs(lx) <= s.w / 2 && Math.abs(ly) <= s.h / 2) return s.id;
  }
  return null;
}

function tlPreviewEvents() {
  const at = e => { const c = $("#ed-pv"), cr = c.getBoundingClientRect(), dpr = c.width / cr.width; return [c, cr, dpr, (e.clientX - cr.left) * dpr, (e.clientY - cr.top) * dpr]; };
  const pick = id => {
    TL.sel = new Set([id]);
    if (kindOf(byId(id)) === "sub") { if (TL.side === "props") edSide("style"); } else edSide("props");
    edRenderSide();
    TL.dirty = true;
  };
  $("#ed-view").addEventListener("pointerdown", e => {
    if (e.target.closest("#ed-empty") || e.button !== 0) return;
    const [c, cr, dpr, px, py] = at(e);
    const hEl = e.target.closest("[data-h]"), handle = hEl && hEl.dataset.h;
    if (handle === "del") { e.preventDefault(); tlDelete(); return; }
    const selId = handle ? [...TL.sel][0] : pvHit(px, py);
    const drag = (onMove) => {
      let pushed = false;
      const move = ev => { if (!pushed) { pushUndo(); pushed = true; } onMove((ev.clientX - cr.left) * dpr, (ev.clientY - cr.top) * dpr, ev); TL.dirty = true; };
      const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); if (pushed) edRenderSide(); };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
    };
    if (!selId) {
      if ([...TL.sel].some(id => ["sticker", "sub"].includes(kindOf(byId(id) || {})))) { TL.sel = new Set(); edRenderSide(); TL.dirty = true; }
      return;
    }
    e.preventDefault();
    const clip = byId(selId);
    pick(selId);
    if (kindOf(clip) === "sub") {
      // a subtitle that is dragged gets a place of its own; the corner changes its size
      const b = PV.subs.find(x => x.id === selId);
      if (!b) return;
      const size0 = subStyle(clip).size, d0 = Math.max(1, Math.hypot(px - (b.x + b.w / 2), py - b.cy));
      const p0 = clip.pos ? { ...clip.pos } : { x: b.ax / c.width, y: b.cy / c.height };
      drag((qx, qy) => {
        if (handle === "scale") clip.st = { ...ownStyle(clip), size: Math.round(Math.max(16, Math.min(300, size0 * Math.hypot(qx - (b.x + b.w / 2), qy - b.cy) / d0))) };
        else clip.pos = { x: p0.x + (qx - px) / c.width, y: p0.y + (qy - py) / c.height };
      });
      return;
    }
    const s0 = { x: clip.x, y: clip.y, scale: clip.scale, rot: clip.rot || 0 };
    const cx = clip.x * c.width, cy = clip.y * c.height;
    const a0 = Math.atan2(py - cy, px - cx), d0 = Math.max(1, Math.hypot(px - cx, py - cy));
    drag((qx, qy, ev) => {
      if (handle === "rot") {
        let r = s0.rot + (Math.atan2(qy - cy, qx - cx) - a0) * 180 / Math.PI;
        if (ev.shiftKey) r = Math.round(r / 15) * 15;
        clip.rot = Math.round(((r + 540) % 360 - 180) * 10) / 10;
      } else if (handle === "scale") clip.scale = Math.max(0.02, Math.min(4, s0.scale * Math.hypot(qx - cx, qy - cy) / d0));
      else { clip.x = s0.x + (qx - px) / c.width; clip.y = s0.y + (qy - py) / c.height; }
    });
  });
  // right-click: the clip's menu, or (on nothing) new subtitle here, add media, stickers
  $("#ed-view").addEventListener("contextmenu", e => {
    if (e.target.closest("#ed-empty")) return;
    e.preventDefault();
    const [c, , , px, py] = at(e);
    const id = pvHit(px, py);
    if (id) { if (!TL.sel.has(id)) pick(id); return clipMenu(e, byId(id)); }
    contextMenu(e.clientX, e.clientY, [
      { icon: "subtitle", label: L({ zh: "在這裡新增字幕", en: "New subtitle here" }), fn: () => {
        tlAddSub(TL.t);
        const sub = byId([...TL.sel][0]);
        if (sub && kindOf(sub) === "sub") { sub.pos = { x: px / c.width, y: py / c.height }; sub.st = { ...ownStyle(sub), align: "center" }; TL.dirty = true; }
      } },
      { icon: "plus", label: t("ed.add"), fn: () => pickFiles(MEDIA_ACCEPT, true).then(tlAddFiles) },
      { icon: "sticker", label: L({ zh: "貼圖庫", en: "Stickers" }), fn: edPickSticker },
    ]);
  });
}

// =====================================================================================================
// timeline

function rows() {
  const out = [];
  let y = ROWH.ruler;
  for (const tr of TL.tracks) { out.push({ tr, y, h: ROWH[tr.kind] }); y += ROWH[tr.kind]; }
  return out;
}
function rowAt(y) { const r = rows().find(r2 => y >= r2.y && y < r2.y + r2.h); return r && r.tr; }
const tx = t0 => (t0 - TL.scroll) * TL.pps;
const xt = x => x / TL.pps + TL.scroll;

function zoomRange() { const w = $("#ed-canvas").clientWidth || 800; return [Math.max(0.5, w / Math.max(total() + 5, 10)), 400]; }
function sliderToPps(v) { const [lo, hi] = zoomRange(); return lo * Math.pow(hi / lo, v / 1000); }
function ppsToSlider(p) { const [lo, hi] = zoomRange(); return Math.round(1000 * Math.log(p / lo) / Math.log(hi / lo)); }

function tlZoomTo(pps, anchor) {
  const w = $("#ed-canvas").clientWidth || 800;
  if (anchor == null) anchor = TL.t;
  const ax = (anchor - TL.scroll) * TL.pps;
  TL.pps = Math.max(0.5, Math.min(400, pps));
  $("#ed-zoom").value = ppsToSlider(TL.pps);
  updateScrollWidth();
  setScroll(anchor - (ax >= 0 && ax <= w ? ax : w / 2) / TL.pps);
}
function updateScrollWidth() {
  const w = $("#ed-canvas").clientWidth || 800;
  $("#ed-scroll").firstChild.style.width = Math.max(w, (total() + 30) * TL.pps) + "px";
}
function setScroll(s) {
  TL.scroll = Math.max(0, s);
  $("#ed-scroll").scrollLeft = TL.scroll * TL.pps;
  TL.dirty = true;
}

function trackLabel(tr) {
  const same = TL.tracks.filter(x => x.kind === tr.kind);
  return t("ed.track." + tr.kind) + (same.length > 1 ? " " + (same.indexOf(tr) + 1) : "");
}

function tlDraw() {
  const c = $("#ed-canvas"), dpr = window.devicePixelRatio || 1;
  const rs = rows(), H = rs[rs.length - 1].y + rs[rs.length - 1].h + 4;
  const W = c.parentElement.clientWidth;
  if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) {
    c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); c.style.width = W + "px"; c.style.height = H + "px";
  }
  const g = c.getContext("2d");
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, W, H);
  // track names, kept in step with the rows
  const heads = $("#tl-heads"), sig = TL.tracks.map(tr => tr.id).join() + LANG;
  if (heads._sig !== sig) {
    heads._sig = sig;
    heads.innerHTML = "";
    heads.append(el("div", { class: "tl-head", style: { height: ROWH.ruler + "px" } }));
    for (const r of rs) {
      const empty = !TL.clips.some(cl => cl.track === r.tr.id);
      const removable = empty && TL.tracks.filter(x => x.kind === r.tr.kind).length > 1;
      heads.append(el("div", { class: "tl-head k-" + r.tr.kind, style: { height: r.h + "px" } }, icon(KIND_ICON[r.tr.kind], 14), el("span", {}, trackLabel(r.tr)),
        removable ? el("button", { class: "tl-x", title: t("remove"), onclick: () => { TL.tracks = TL.tracks.filter(x => x !== r.tr); edChanged(); } }, icon("x", 12)) : null));
    }
  }
  // ruler
  g.font = "11px 'JetBrains Mono', ui-monospace, monospace";
  const step = [0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1800, 3600].find(s => s * TL.pps >= 70) || 3600;
  g.fillStyle = "#8b8272"; g.strokeStyle = "#d6cab3";
  for (let s = Math.floor(TL.scroll / step) * step; s <= xt(W); s += step) {
    const x = Math.round(tx(s)) + 0.5;
    g.beginPath(); g.moveTo(x, ROWH.ruler - 6); g.lineTo(x, ROWH.ruler); g.stroke();
    g.fillText(fmtTime(s, step < 1 ? 1 : 0), x + 3, 13);
  }
  rs.forEach((r, i) => { g.fillStyle = i % 2 ? "rgba(214, 202, 179, .14)" : "rgba(214, 202, 179, .28)"; g.fillRect(0, r.y, W, r.h - 2); });
  for (const r of rs) for (const cl of TL.clips.filter(c2 => c2.track === r.tr.id)) {
    const x0 = tx(cl.start), x1 = tx(clipEnd(cl));
    if (x1 >= 0 && x0 <= W) drawClip(g, cl, r, x0, x1, W);
  }
  if (TL.snapX != null) { g.strokeStyle = "#e8b93a"; g.lineWidth = 2; g.beginPath(); g.moveTo(TL.snapX, ROWH.ruler); g.lineTo(TL.snapX, H); g.stroke(); g.lineWidth = 1; }
  const x = Math.round(tx(TL.t)) + 0.5;
  g.strokeStyle = "#b23a2a"; g.lineWidth = 1.5;
  g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke();
  g.fillStyle = "#b23a2a"; g.beginPath(); g.moveTo(x - 6, 0); g.lineTo(x + 6, 0); g.lineTo(x, 8); g.fill();
  g.lineWidth = 1;
  updateScrollWidth();
}

function drawClip(g, cl, r, x0, x1, W) {
  const kind = r.tr.kind, sel = TL.sel.has(cl.id), m = mediaOf(cl);
  const y = r.y + 2, h = r.h - 6, w = Math.max(2, x1 - x0 - 1);
  g.save();
  g.beginPath(); g.roundRect(x0, y, w, h, 5); g.clip();
  g.fillStyle = sel ? KIND_SEL[kind] : KIND_COL[kind];
  g.fillRect(x0, y, w, h);
  if (kind === "video" && m && m.thumbs && m.thumbs.length) {
    const th0 = m.thumbs[0].c, tw = th0.width * (h - 16) / th0.height;
    const first = x0 + Math.max(0, Math.floor(-x0 / tw)) * tw;
    g.globalAlpha = 0.85;
    for (let xx = first; xx < Math.min(x1, W); xx += tw) {
      const src = srcAt(cl, xt(xx + tw / 2));
      let best = m.thumbs[0];
      for (const th of m.thumbs) if (Math.abs(th.t - src) < Math.abs(best.t - src)) best = th;
      g.drawImage(best.c, xx, y + 14, tw, h - 16);
    }
    g.globalAlpha = 1;
  }
  if (kind === "audio" && m && m.peaks) {
    const per = m.peaks.perSecond, p = m.peaks.peaks, mid = y + h / 2 + 5, amp = (h - 16) / 2, vol = Math.min(2, cl.volume ?? 1);
    g.fillStyle = "rgba(37, 34, 29, .55)";
    for (let xx = Math.max(0, Math.floor(x0)); xx < Math.min(x1, W); xx++) {
      const a = Math.floor(srcAt(cl, xt(xx)) * per), b = Math.max(a + 1, Math.floor(srcAt(cl, xt(xx + 1)) * per));
      let mx = 0;
      for (let k = Math.max(0, a); k < b && k < p.length; k++) if (p[k] > mx) mx = p[k];
      const hh = Math.max(0.5, mx / 255 * amp * Math.min(1.5, vol));
      g.fillRect(xx, mid - hh, 1, 2 * hh);
    }
  }
  let tx0 = x0 + 6;
  if (kind === "sticker" && m && m.el && m.w) { const ih = h - 6, iw = ih * m.w / m.h; g.drawImage(m.el, x0 + 4, y + 3, iw, ih); tx0 = x0 + 8 + iw; }
  g.fillStyle = "#25221d";
  if (kind === "sub") { g.font = "12px 'Noto Sans CJK TC', sans-serif"; g.fillText((cl.text || "…").replace(/\n/g, " "), x0 + 6, y + h / 2 + 4); }
  else { g.font = "11px 'JetBrains Mono', ui-monospace, monospace"; g.fillText((m ? m.name : "?") + (cl.volume != null && cl.volume !== 1 ? `  ${Math.round(cl.volume * 100)}%` : ""), tx0, y + 11); }
  if (m && m.missing) { g.fillStyle = "rgba(178, 58, 42, .3)"; g.fillRect(x0, y, w, h); }
  g.restore();
  if (cl.link) { g.fillStyle = "#24508c"; g.fillRect(x0 + 3, y + h - 3, Math.max(0, w - 6), 2); }
  if (sel || TL.hover === cl.id) { // grips on both ends: drag them to make the clip shorter or longer
    g.fillStyle = "rgba(37, 34, 29, .75)";
    g.beginPath(); g.roundRect(x0 + 2, y + h / 2 - 9, 4, 18, 2); g.roundRect(x0 + w - 6, y + h / 2 - 9, 4, 18, 2); g.fill();
  }
  if (sel) { g.strokeStyle = "#25221d"; g.lineWidth = 2; g.beginPath(); g.roundRect(x0 + 1, y + 1, w - 2, h - 2, 5); g.stroke(); g.lineWidth = 1; }
}

function hitClip(x, y) {
  const tr = rowAt(y);
  if (!tr) return null;
  const cs = TL.clips.filter(c => c.track === tr.id);
  for (let i = cs.length - 1; i >= 0; i--) {
    const c = cs[i], x0 = tx(c.start), x1 = tx(clipEnd(c));
    if (x < x0 - 2 || x > x1 + 2) continue;
    // edges trim; a short clip keeps its right edge (so it can always be made longer)
    const wide = x1 - x0 > 3 * EDGE;
    return { c, edge: x1 - x < EDGE ? "right" : wide && x - x0 < EDGE ? "left" : "move" };
  }
  return null;
}

function tlCanvasEvents(c) {
  let drag = null;
  const pos = e => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  /** Snaps a time to the playhead, 0 and the edges of other clips: [time, x of the snap line or null]. */
  const snapT = (t0, skip) => {
    let best = null;
    for (const s of [TL.t, 0, ...TL.clips.filter(cl => !skip.has(cl.id)).flatMap(cl => [cl.start, clipEnd(cl)])]) {
      if (Math.abs(tx(s) - tx(t0)) < SNAP && (best == null || Math.abs(s - t0) < Math.abs(best - t0))) best = s;
    }
    return best == null ? [t0, null] : [best, tx(best)];
  };
  c.addEventListener("pointerdown", e => {
    if (e.button !== 0) return;
    const [x, y] = pos(e);
    const h = y > ROWH.ruler && hitClip(x, y);
    c.setPointerCapture(e.pointerId);
    if (!h) {
      if (!e.shiftKey) { TL.sel = new Set(); edRenderSide(); }
      seekTo(xt(x));
      drag = { kind: "seek" };
      return;
    }
    const cl = h.c;
    if (e.shiftKey || e.ctrlKey || e.metaKey) { if (TL.sel.has(cl.id)) TL.sel.delete(cl.id); else TL.sel.add(cl.id); }
    else if (!TL.sel.has(cl.id)) TL.sel = new Set([cl.id]);
    edSide(kindOf(cl) === "sub" ? (TL.side === "style" ? "style" : "subs") : "props");
    edRenderSide();
    // what moves together: the selection and the linked partners (trimming: just this clip and its partner)
    const group = new Set(h.edge === "move" ? TL.sel : [cl.id]);
    for (const id of [...group]) { const p = partner(byId(id)); if (p) group.add(p.id); }
    drag = { kind: h.edge, cl, x0: x, group, orig: new Map([...group].map(id => [id, { ...byId(id) }])), pushed: false };
    TL.dirty = true;
  });
  c.addEventListener("pointermove", e => {
    const [x, y] = pos(e);
    if (!drag) {
      const h = y > ROWH.ruler && hitClip(x, y);
      c.style.cursor = h ? (h.edge === "move" ? "grab" : "ew-resize") : "default";
      const hid = h ? h.c.id : null;
      if (TL.hover !== hid) { TL.hover = hid; TL.dirty = true; }
      return;
    }
    if (drag.kind === "seek") return seekTo(xt(x));
    if (!drag.pushed) {
      if (Math.abs(x - drag.x0) < 3 && rowAt(y) === trackOf(drag.cl)) return; // not dragging yet
      pushUndo();
      drag.pushed = true;
    }
    let dt = (x - drag.x0) / TL.pps;
    const cl = drag.cl, o = drag.orig.get(cl.id);
    TL.snapX = null;
    if (drag.kind === "move") {
      dt = Math.max(-Math.min(...[...drag.orig.values()].map(v => v.start)), dt);
      const [s1, sx1] = snapT(o.start + dt, drag.group), [s2, sx2] = snapT(clipEnd(o) + dt, drag.group);
      if (sx1 != null) { dt = s1 - o.start; TL.snapX = sx1; } else if (sx2 != null) { dt = s2 - clipEnd(o); TL.snapX = sx2; }
      for (const [id, v] of drag.orig) byId(id).start = Math.max(0, v.start + dt);
      // a clip (without a partner) can move to another track of the same kind
      const tr = rowAt(y);
      if (tr && tr.kind === kindOf(cl) && drag.group.size === 1 && (tr.kind === "audio" || tr.kind === "sticker" || tr.kind === "sub")) cl.track = tr.id;
    } else {
      for (const id of drag.group) {
        const x2 = byId(id), v = drag.orig.get(id), media = isMedia(x2), m = mediaOf(x2);
        if (drag.kind === "left") {
          let ns = v.start + dt;
          const [sn, sxn] = snapT(ns, drag.group);
          if (sxn != null) { ns = sn; TL.snapX = sxn; }
          let d = ns - v.start; // timeline seconds
          const sp = spd(v);
          if (media) d = Math.max(-v.in / sp, d);
          d = Math.max(-v.start, Math.min(d, clipLen(v) - MINLEN));
          x2.start = v.start + d;
          if (media) x2.in = v.in + d * sp; else x2.out = v.out - d;
        } else {
          let ne = clipEnd(v) + dt;
          const [sn, sxn] = snapT(ne, drag.group);
          if (sxn != null) { ne = sn; TL.snapX = sxn; }
          let out = v.in + (ne - v.start) * spd(v);
          if (media && m) out = Math.min(out, m.duration);
          x2.out = Math.max(v.in + MINLEN * spd(v), out);
        }
      }
    }
    TL.dirty = true;
  });
  const end = () => {
    if (drag && drag.kind !== "seek" && drag.pushed) {
      resolveOverlaps(new Set(drag.group));
      if (TL.magnet) compact();
      edChanged();
    }
    drag = null;
    TL.snapX = null;
    TL.dirty = true;
  };
  c.addEventListener("pointerup", end);
  c.addEventListener("pointercancel", end);
  c.addEventListener("contextmenu", e => {
    e.preventDefault();
    const [x, y] = pos(e);
    const h = y > ROWH.ruler && hitClip(x, y);
    if (h) {
      if (!TL.sel.has(h.c.id)) { TL.sel = new Set([h.c.id]); edRenderSide(); TL.dirty = true; }
      return clipMenu(e, h.c);
    }
    const tr = rowAt(y), at = Math.max(0, xt(x)), items = [];
    if (tr && tr.kind === "sub") items.push({ icon: "subtitle", label: L({ zh: "在這裡新增字幕", en: "New subtitle here" }), fn: () => tlAddSub(at, tr) });
    items.push({ icon: "scissors", label: L({ zh: "在這裡切開全部", en: "Split everything here" }), fn: () => { seekTo(at); TL.sel = new Set(); tlSplit(); } });
    if (tr && tr.kind !== "video" && TL.tracks.filter(x2 => x2.kind === tr.kind).length > 1 && !TL.clips.some(cl => cl.track === tr.id))
      items.push({ icon: "x", label: L({ zh: "移除這條軌", en: "Remove this track" }), fn: () => { TL.tracks = TL.tracks.filter(x2 => x2 !== tr); edChanged(); } });
    items.push({ icon: "music", label: t("ed.addaudio"), fn: () => tlAddTrack("audio") }, { icon: "image", label: t("ed.addsticker"), fn: () => tlAddTrack("sticker") }, { icon: "subtitle", label: t("ed.addsubtrack"), fn: () => tlAddTrack("sub") });
    contextMenu(e.clientX, e.clientY, items);
  });
  c.addEventListener("dblclick", e => {
    const [x, y] = pos(e), tr = rowAt(y);
    if (tr && tr.kind === "sub" && !hitClip(x, y)) tlAddSub(Math.max(0, xt(x)), tr);
  });
  // wheel: left / right; Shift: up / down through the tracks; Ctrl: zoom; Alt over a clip: make it longer / shorter
  let wheelUndo = 0;
  $("#tl-body").addEventListener("wheel", e => {
    e.preventDefault();
    const d = e.deltaY || e.deltaX;
    if (e.ctrlKey || e.metaKey) return tlZoomTo(TL.pps * Math.pow(1.0015, -e.deltaY), xt(pos(e)[0]));
    if (e.shiftKey) { $("#tl-body").scrollTop += d; return; }
    if (e.altKey) {
      const [x, y] = pos(e), h = y > ROWH.ruler && hitClip(x, y);
      if (!h) return;
      if (performance.now() - wheelUndo > 600) pushUndo(); // one undo step per burst of scrolling
      wheelUndo = performance.now();
      const step = Math.max(0.04, 12 / TL.pps) * (d < 0 ? 1 : -1); // about 12 px per notch
      for (const c2 of [h.c, partner(h.c)].filter(Boolean)) {
        let out = c2.out + step * spd(c2);
        if (isMedia(c2)) out = Math.min(out, mediaOf(c2).duration);
        c2.out = Math.max(c2.in + MINLEN * spd(c2), out);
      }
      resolveOverlaps(new Set([h.c.id, ...(partner(h.c) ? [partner(h.c).id] : [])]));
      if (TL.magnet) compact();
      TL.sel = new Set([h.c.id]);
      edRenderSide();
      TL.dirty = true;
      return;
    }
    setScroll(TL.scroll + d / TL.pps);
  }, { passive: false });
}

// =====================================================================================================
// side panel

function edSide(k) {
  TL.side = k;
  $$(".ed-side .seg button").forEach(b => b.classList.toggle("on", b.dataset.side === k));
  $$(".ed-side .pane").forEach(p => p.classList.toggle("active", p.id === "ed-pane-" + k));
}

function edRenderAll() { edRenderBin(); edRenderSide(); TL.dirty = true; }

/** A labelled slider with a number box; one undo step per drag. */
function slider(label, value, min, max, step, unit, onInput) {
  const num = el("input", { type: "number", value: Math.round(value * 100) / 100, min, max, step, class: "tiny" });
  const r = el("input", { type: "range", value, min, max, step });
  let pushed = false;
  const set = v => { if (!isFinite(v)) return; if (!pushed) { pushUndo(); pushed = true; } onInput(v); TL.dirty = true; };
  r.oninput = () => { num.value = r.value; set(+r.value); };
  num.oninput = () => { r.value = num.value; set(parseFloat(num.value)); };
  r.onchange = num.onchange = () => { pushed = false; };
  return el("div", { class: "opt" }, el("label", {}, label), el("div", { class: "sliderrow" }, r, num, unit ? el("span", { class: "unit" }, unit) : null));
}

function edRenderSide() {
  if (!$("#ed-pane-props")) return;
  edSide(TL.side);
  renderProps();
  renderSubs();
  renderStyle();
}

/** Crop a video clip: the part kept fills the frame as much as it can (same shape as the frame: no black bars). */
function edCropDialog(c) {
  const m = mediaOf(c);
  if (!m || !m.w) return;
  // the picture at the playhead (or whatever frame the video element shows)
  const B = document.createElement("canvas");
  B.width = m.w; B.height = m.h;
  const bg = B.getContext("2d");
  bg.fillStyle = "#000"; bg.fillRect(0, 0, B.width, B.height);
  try { if (m.el && m.el.readyState >= 2) bg.drawImage(m.el, 0, 0, B.width, B.height); } catch (e) { /* black */ }
  const frameQ = TL.canvas.w / TL.canvas.h, big = Math.max(B.width, B.height);
  const maxW = Math.min(660, innerWidth - 90), maxH = Math.max(200, innerHeight - 280);
  const size = Math.min(maxW * big / B.width, maxH * big / B.height);
  const cur = c.crop ? { x: c.crop.x * m.w, y: c.crop.y * m.h, w: c.crop.w * m.w, h: c.crop.h * m.h } : null;
  let q = cur && Math.abs(cur.w / cur.h - frameQ) > 0.01 ? null : frameQ;
  const box = cropBox(B, { ratio: q, rect: cur, size });
  const seg = el("div", { class: "seg small" });
  const drawSeg = () => seg.replaceChildren(...[[frameQ, t("ed.cropfit")], [null, t("ed.cropfree")]].map(([v, lab]) =>
    el("button", { class: q === v ? "on" : "", onclick: () => { q = v; box.setRatio(v); drawSeg(); } }, lab)));
  drawSeg();
  const done = rect => {
    pushUndo();
    const whole = !rect || (rect.w >= m.w - 1 && rect.h >= m.h - 1);
    if (whole) delete c.crop;
    else c.crop = { x: rect.x / m.w, y: rect.y / m.h, w: rect.w / m.w, h: rect.h / m.h };
    d.close(); edChanged();
  };
  const d = modal(el("h3", {}, t("ed.crop")), el("div", { class: "ps-dlgbar" }, seg), el("div", { class: "ps-cropwrap" }, box),
    el("div", { class: "ps-dlgbar" }, btn("undo", t("ed.cropreset"), () => done(null), "ghost"), el("span", { class: "grow" }),
      btn("check", L({ zh: "完成", en: "Done" }), () => done(box.rect()), "primary")));
  d.classList.add("ps-cropdlg");
}

function renderProps() {
  const p = $("#ed-pane-props");
  p.innerHTML = "";
  const sel = [...TL.sel].map(byId).filter(Boolean);
  if (sel.length !== 1) {
    p.append(el("p", { class: "note" }, sel.length ? t("selected", { n: sel.length }) : t("ed.nosel")),
      el("p", { class: "count" }, t("ed.total") + " " + fmtTime(total(), 1)));
    if (!sel.length) p.append(el("div", { class: "opt" }, el("label", {}, t("ed.canvas")), framePicker()));
    if (sel.length) p.append(el("div", { class: "ed-pane-actions" }, btn("trash", t("ed.delete"), tlDelete, "primary")));
    return;
  }
  const c = sel[0], kind = kindOf(c), m = mediaOf(c);
  p.append(el("div", { class: "prop-title" }, icon(KIND_ICON[kind], 16), el("span", {}, kind === "sub" ? t("ed.track.sub") : m ? m.name : "")));
  p.append(el("p", { class: "count" }, t("ed.start") + " " + fmtTime(c.start, 2) + " · " + t("ed.len") + " " + fmtTime(clipLen(c), 2) +
    (isMedia(c) ? " · " + t("ed.source") + " " + fmtTime(c.in, 1) + "–" + fmtTime(c.out, 1) : "")));
  if (isMedia(c)) p.append(el("div", { class: "opt" }, el("label", {}, L({ zh: "速度", en: "Speed" })),
    el("div", { class: "seg small" }, [0.25, 0.5, 1, 1.5, 2, 3].map(sp => el("button", { class: spd(c) === sp ? "on" : "", onclick: () => tlSpeed(c, sp) }, sp + "×")))));
  if (kind === "audio") p.append(slider(t("ed.volume"), Math.round((c.volume ?? 1) * 100), 0, 200, 1, "%", v => { c.volume = v / 100; }), el("p", { class: "aside" }, t("ed.volnote")));
  if (kind === "sticker") {
    p.append(slider(t("ed.x"), Math.round(c.x * 100), -20, 120, 1, "%", v => { c.x = v / 100; }),
      slider(t("ed.y"), Math.round(c.y * 100), -20, 120, 1, "%", v => { c.y = v / 100; }),
      slider(t("ed.scale"), Math.round(c.scale * 100), 2, 200, 1, "%", v => { c.scale = v / 100; }),
      slider(t("ed.rot"), c.rot || 0, -180, 180, 1, "°", v => { c.rot = v; }),
      slider(t("ed.opacity"), Math.round((c.opacity ?? 1) * 100), 0, 100, 1, "%", v => { c.opacity = v / 100; }));
  }
  if (kind === "video" && m) p.append(el("div", { class: "opt" }, el("label", {}, t("ed.crop")),
    btn("crop", c.crop ? `${Math.round(c.crop.w * m.w)} × ${Math.round(c.crop.h * m.h)}` : t("ed.cropnone"), () => edCropDialog(c), "ghost small")));
  const acts = el("div", { class: "ed-pane-actions" });
  if (isMedia(c) && c.link) acts.append(btn("scissors", t("ed.unlink"), () => { pushUndo(); const q = partner(c); delete c.link; if (q) delete q.link; edChanged(); }, "ghost"));
  if (kind === "video" && !c.link && m && m.hasAudio) {
    acts.append(btn("layers", t("ed.relink"), () => {
      pushUndo();
      // re-use a free sound clip of the same file at the same place, or make one
      const same = TL.clips.find(a => kindOf(a) === "audio" && a.media === c.media && !a.link && Math.abs(a.start - c.start) < 0.05 && Math.abs(a.in - c.in) < 0.05);
      c.link = uid();
      if (same) { same.link = c.link; same.out = c.out; }
      else TL.clips.push({ id: uid(), track: freeTrack("audio", c.start, clipEnd(c)).id, media: c.media, start: c.start, in: c.in, out: c.out, volume: 1, link: c.link });
      edChanged();
    }, "ghost"));
  }
  acts.append(btn("trash", t("ed.delete"), tlDelete, "primary"));
  p.append(acts);
}

function renderSubs() {
  const up = $("#ed-pane-subs");
  up.innerHTML = "";
  up.append(el("div", { class: "ed-pane-actions" },
    btn("plus", t("ed.addsub"), () => tlAddSub(TL.t), "small primary"),
    btn("filePlus", t("ed.importsrt"), () => edImportSubs(), "small ghost"),
    btn("download", t("ed.exportsrt"), edExportSrt, "small ghost")));
  const subs = TL.clips.filter(c => kindOf(c) === "sub").sort((a, b) => a.start - b.start), many = subTracks().length > 1;
  if (!subs.length) up.append(el("p", { class: "note" }, t("ed.nosubs")));
  subs.forEach((s, i) => {
    const timeIn = edge => {
      const inp = el("input", { type: "text", value: fmtTime(edge === "start" ? s.start : clipEnd(s), 2) });
      inp.onchange = () => {
        const v = parseTime(inp.value);
        if (isNaN(v) || (edge === "start" ? v >= clipEnd(s) : v <= s.start)) { inp.value = fmtTime(edge === "start" ? s.start : clipEnd(s), 2); return; }
        pushUndo();
        if (edge === "start") { const e2 = clipEnd(s); s.start = v; s.out = e2 - v; } else s.out = v - s.start;
        edChanged();
      };
      return inp;
    };
    const ta = el("textarea", { rows: 2 });
    ta.value = s.text;
    ta.onfocus = () => { TL.sel = new Set([s.id]); $$(".sub", up).forEach(d => d.classList.toggle("sel", d.dataset.id === s.id)); if (!TL.playing) seekTo(s.start + 0.01); ta._before = snapshot(); };
    ta.oninput = () => { s.text = ta.value; TL.dirty = true; };
    ta.onchange = () => { if (ta._before) { TL.undo.push(ta._before); TL.redo = []; ta._before = snapshot(); } };
    up.append(el("div", { class: "sub" + (TL.sel.has(s.id) ? " sel" : ""), "data-id": s.id },
      el("div", { class: "row2" }, String(i + 1), timeIn("start"), "→", timeIn("end"), el("span", { class: "grow" }),
        many ? el("span", { class: "subtrk" }, trackLabel(trackOf(s))) : null,
        btn("play", null, () => { seekTo(s.start); if (!TL.playing) edToggle(); }, "icon"),
        btn("x", null, () => { pushUndo(); TL.clips = TL.clips.filter(c => c !== s); TL.sel.delete(s.id); edChanged(); }, "icon")),
      ta));
  });
}

function renderStyle() {
  const p = $("#ed-pane-style");
  p.innerHTML = "";
  // the font pair (the same one as on the settings page) is changed in a dialog, so the edit stays on screen
  const pair = [FontPair.state.latin.name, FontPair.state.cjk.name].filter(Boolean).join(" + ") || L({ zh: "預設", en: "Default" });
  p.append(el("div", { class: "opt" }, el("label", {}, t("ed.font")),
    btn("gear", pair, () => {
      const d = modal(el("h3", {}, t("ed.font")), renderFonts());
      d.classList.add("fontmodal");
      d.addEventListener("close", () => { renderStyle(); TL.dirty = true; });
    }, "ghost small")));
  // the selected subtitles' own look
  const subs = [...TL.sel].map(byId).filter(c => c && kindOf(c) === "sub");
  if (!subs.length) p.append(el("p", { class: "note" }, t("ed.stylenosel")));
  else {
    if (subs.length > 1) p.append(el("p", { class: "count" }, t("selected", { n: subs.length })));
    const st = subStyle(subs[0]);
    const opts = { bold: st.bold, color: st.color, outlineColor: st.outlineColor, box: st.box, boxColor: st.boxColor };
    // colours show on the preview while the picker is open, and count as one undo step when it closes
    let before = null;
    const live = key => v => { if (!before) before = snapshot(); setSubLook(subs, { [key]: v }); TL.dirty = true; };
    p.append(optionsPanel([
      { key: "bold", type: "check", label: t("ed.bold") },
      { key: "color", type: "color", label: t("ed.color"), live: live("color") },
      { key: "box", type: "check", label: t("ed.box") },
      { key: "boxColor", type: "color", label: t("ed.boxColor"), show: o => o.box, live: live("boxColor") },
      { key: "outlineColor", type: "color", label: t("ed.outlineColor"), show: o => !o.box, live: live("outlineColor") },
    ], opts, key => {
      if (before) { TL.undo.push(before); TL.redo = []; before = null; } else pushUndo();
      setSubLook(subs, { [key]: opts[key] });
      TL.dirty = true;
      if (key === "box") renderStyle();
    }));
    p.append(slider(t("ed.size"), st.size, 16, 300, 1, "px", v => setSubLook(subs, { size: v })));
    if (!st.box) p.append(slider(t("ed.outline"), st.outline, 0, 10, 0.5, "px", v => setSubLook(subs, { outline: v })));
    // alignment: a subtitle with its own place keeps where it is on screen
    p.append(el("div", { class: "opt" }, el("label", {}, t("ed.align")),
      el("div", { class: "seg small" }, ["left", "center", "right"].map(a => el("button", { class: (st.align || "center") === a ? "on" : "", onclick: () => {
        pushUndo();
        for (const c of subs) {
          const old = subStyle(c).align || "center", b = PV.subs.find(x => x.id === c.id);
          if (c.pos && b) c.pos = { ...c.pos, x: c.pos.x + b.wf * (ALIGN_OFF[a] - ALIGN_OFF[old]) };
          c.st = { ...ownStyle(c), align: a };
        }
        edChanged();
      } }, t("ed.al." + a))))));
    if (subs.some(c => c.pos)) p.append(el("div", { class: "opt" }, el("label", {}, t("ed.ownpos")),
      btn("undo", t("ed.toshared"), () => { pushUndo(); subs.forEach(c => delete c.pos); edChanged(); }, "ghost small")));
    p.append(el("div", { class: "ed-pane-actions" }, btn("layers", t("ed.styleall"), () => { subsApplyAll(subs[0]); toast(t("ed.styleall")); }, "ghost small")));
  }
  // the shared place: subtitles that were not dragged somewhere of their own
  p.append(el("h4", { class: "pane-h" }, t("ed.sharedpos")));
  p.append(slider(t("ed.pos"), TL.style.marginV, 0, 900, 1, "px", v => { TL.style.marginV = v; }));
  p.append(el("p", { class: "aside" }, L({ zh: "以 1080p 計算；在預覽上拖動字幕可另外擺放。", en: "Sizes for 1080p; drag a subtitle on the preview to give it a place of its own." })));
}

function edKeys(e) {
  if (!$("#tab-editor").classList.contains("active")) return;
  // typing in a text field is not a shortcut (switches and sliders are fine)
  const tag = (e.target.tagName || "").toLowerCase();
  const typing = tag === "textarea" || tag === "select" || (tag === "input" && /^(text|number|password|search|email|url|color)$/.test(e.target.type));
  if (typing) { if (e.key === "Escape") e.target.blur(); return; }
  if (tag === "input" && (e.key === " " || e.key.startsWith("Arrow"))) e.target.blur(); // Space / arrows go to the editor, not the switch
  if (document.querySelector("dialog[open]")) return;
  const k = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey;
  if (ctrl && k === "z") { e.preventDefault(); tlHistory(e.shiftKey ? 1 : -1); }
  else if (ctrl && k === "y") { e.preventDefault(); tlHistory(1); }
  else if (ctrl) return;
  else if (k === " ") { e.preventDefault(); edToggle(); }
  else if (k === "s") tlSplit();
  else if (k === "delete" || k === "backspace") { e.preventDefault(); tlDelete(); }
  else if (k === "n") { e.preventDefault(); tlAddSub(TL.t); }
  else if (k === "[") tlTrimTo("start");
  else if (k === "]") tlTrimTo("end");
  else if (k === "arrowleft" || k === "arrowright") {
    e.preventDefault();
    if (TL.playing) edToggle();
    seekTo(TL.t + (e.shiftKey ? 1 : 1 / TL.canvas.fps) * (k === "arrowleft" ? -1 : 1));
  } else if (k === "home") seekTo(0);
  else if (k === "end") seekTo(total());
  else if (k === "=" || k === "+") tlZoomTo(TL.pps * 1.5);
  else if (k === "-") tlZoomTo(TL.pps / 1.5);
  else return;
  TL.dirty = true;
}

// =====================================================================================================
// subtitles in and out, project files

function parseSubs(text) {
  const out = [];
  const time = s => {
    const m = s.trim().match(/^(?:(\d+):)?(\d{1,2}):(\d{1,2})[,.](\d{1,3})/);
    return m ? (+(m[1] || 0)) * 3600 + (+m[2]) * 60 + (+m[3]) + (+m[4].padEnd(3, "0")) / 1000 : NaN;
  };
  for (const block of text.replace(/\r/g, "").split(/\n\s*\n/)) {
    const lines = block.split("\n"), li = lines.findIndex(l => l.includes("-->"));
    if (li < 0) continue;
    const [a, b] = lines[li].split("-->"), start = time(a), end = time(b);
    if (isNaN(start) || isNaN(end) || end <= start) continue;
    out.push({ start, end, text: lines.slice(li + 1).join("\n").replace(/<[^>]+>/g, "").replace(/\{\\[^}]*\}/g, "").trim() });
  }
  return out.sort((a, b) => a.start - b.start);
}

async function edImportSubs(file) {
  if (!file || !file.name) file = (await pickFiles(".srt,.vtt", false))[0];
  if (!file) return;
  const subs = parseSubs(await file.text());
  if (!subs.length) return toast(L({ zh: "無法讀取字幕", en: "No subtitles found" }));
  pushUndo();
  const tr = subTrack();
  TL.clips = TL.clips.filter(c => c.track !== tr.id);
  for (const s of subs) TL.clips.push({ id: uid(), track: tr.id, start: s.start, in: 0, out: s.end - s.start, text: s.text });
  edSide("subs");
  edChanged();
  toast((LANG === "zh" ? "匯入 " : "Imported ") + subs.length);
}

/** Auto subtitles: speech recognition (the "Speech to text" tool's settings) on the selected clip, or the first video / audio clip. */
async function edAutoSubs() {
  if (!CAPS.asr) return openSettings();
  const clips = TL.clips.filter(c => ["video", "audio"].includes(kindOf(c)) && c.media);
  const c = clips.find(x => TL.sel.has(x.id)) || clips.find(x => kindOf(x) === "video") || clips[0];
  const m = c && TL.media.find(x => x.id === c.media);
  if (!m || !m.file) return toast(L({ zh: "請先將影片或音樂放上時間軸", en: "Put a video or music on the timeline first" }));
  const o = { ...Prefs.get("asr", { model: "large-v3-turbo", language: "auto", traditional: true, vad: true }), srt: true, txt: false, vtt: false };
  try {
    const outs = await serverTool("asr", [m.file], o, (p, label) => toast((LANG === "zh" ? "辨識中 " : "Transcribing ") + Math.round(p * 100) + "%  " + (label || ""), 4000));
    const srt = outs.find(x => /\.srt$/i.test(x.name));
    const subs = parseSubs(await (await fetch(API.fileUrl(srt.id))).text());
    const sp = spd(c), end = clipEnd(c), tr = subTrack(), mapped = [];
    for (const x of subs) {   // file time -> timeline time, only what this clip shows
      const a = Math.max(c.start, c.start + (x.start - c.in) / sp), b = Math.min(end, c.start + (x.end - c.in) / sp);
      if (b - a > 0.05) mapped.push({ start: a, end: b, text: x.text });
    }
    if (!mapped.length) return toast(L({ zh: "未辨識到語音", en: "No speech found" }));
    pushUndo();
    TL.clips = TL.clips.filter(x => !(x.track === tr.id && x.start < end && clipEnd(x) > c.start));
    for (const x of mapped) TL.clips.push({ id: uid(), track: tr.id, start: x.start, in: 0, out: x.end - x.start, text: x.text });
    edSide("subs");
    edChanged();
    toast((LANG === "zh" ? "加入 " : "Added ") + mapped.length);
  } catch (e) { toast(e.message, 6000); }
}

/** The subtitles in time order; look: with each one's style, own place and layer (upper tracks higher). */
function subsList(look) {
  const order = subTracks();
  return TL.clips.filter(c => kindOf(c) === "sub" && c.text && c.text.trim()).sort((a, b) => a.start - b.start)
    .map(c => ({ start: c.start, end: clipEnd(c), text: c.text,
      ...(look ? { st: ownStyle(c), pos: c.pos || null, layer: order.length - 1 - order.indexOf(trackOf(c)) } : {}) }));
}

function edExportSrt() {
  const subs = subsList();
  if (!subs.length) return toast(t("ed.nosubs"));
  const ts = s => { const ms = Math.round(s * 1000); return [ms / 3600000 | 0, (ms / 60000 | 0) % 60, (ms / 1000 | 0) % 60].map(n => String(n).padStart(2, "0")).join(":") + "," + String(ms % 1000).padStart(3, "0"); };
  saveBlob(new Blob([subs.map((s, i) => `${i + 1}\n${ts(s.start)} --> ${ts(s.end)}\n${s.text.trim()}\n`).join("\n")], { type: "text/plain" }), "subtitles.srt");
}

function edSaveProject() {
  const proj = { app: "yet-another-toolbox editor", version: 2, canvas: TL.canvas, style: TL.style, tracks: TL.tracks, clips: TL.clips,
    media: TL.media.map(m => ({ id: m.id, name: m.name, kind: m.kind, duration: isFinite(m.duration) ? m.duration : null, w: m.w, h: m.h, hasAudio: m.hasAudio })) };
  saveBlob(new Blob([JSON.stringify(proj, null, 1)], { type: "application/json" }), "project.yatb.json");
}

async function edOpenProject(file) {
  if (!file || !file.name) file = (await pickFiles(".json", false))[0];
  if (!file) return;
  let p;
  try { p = JSON.parse(await file.text()); } catch (e) { return toast(e.message); }
  if (p.version !== 2 || !Array.isArray(p.clips)) return toast(L({ zh: "專案檔版本不符", en: "Not a project file of this version" }));
  pushUndo();
  Object.assign(TL, { canvas: p.canvas, style: p.style, tracks: p.tracks, clips: p.clips, sel: new Set() });
  // media already loaded with the same name is used; the rest waits for its file
  for (const pm of p.media) {
    const have = TL.media.find(m => m.name === pm.name && !m.missing);
    if (have) { TL.clips.forEach(c => { if (c.media === pm.id) c.media = have.id; }); continue; }
    if (!TL.media.some(m => m.id === pm.id)) TL.media.push({ ...pm, duration: pm.duration ?? Infinity, missing: true });
  }
  const miss = TL.media.filter(m => m.missing).map(m => m.name);
  if (miss.length) toast(t("ed.projmissing") + miss.join("、"), 6000);
  $("#ed-empty").style.display = TL.media.length ? "none" : "";
  edRenderAll();
}

// =====================================================================================================
// export

/** The frame size of the video (the preview and the export use it): the first video's own, or a fixed size. */
const FRAMES = [["1920x1080"], ["1280x720"], ["3840x2160"], "-", ["1080x1920"], ["720x1280"], "-", ["1080x1080"], ["1080x1350"]];
function framePicker() {
  const first = TL.clips.find(c => kindOf(c) === "video"), fm = first && mediaOf(first);
  const fw = fm && fm.w ? fm.w - fm.w % 2 : TL.canvas.w, fh = fm && fm.h ? fm.h - fm.h % 2 : TL.canvas.h;
  const list = [{ id: "auto", w: fw, h: fh, wide: true, label: L({ zh: "原比例", en: "Original" }) + ` · ${fw}×${fh}` }, "-",
    ...FRAMES.map(f => f === "-" ? f : (([w, h]) => ({ id: f[0], w, h, label: `${w}×${h}` }))(f[0].split("x").map(Number)))];
  return ratioPicker({ list, mine: "px", toId: s => Math.round(s.w / 2) * 2 + "x" + Math.round(s.h / 2) * 2, value: TL.canvas.auto ? "auto" : TL.canvas.w + "x" + TL.canvas.h, onChange: id => {
    pushUndo();
    if (id === "auto") { TL.canvas.auto = true; TL.canvas.w = fw; TL.canvas.h = fh; }
    else { const [w, h] = id.split("x").map(Number); TL.canvas.auto = false; TL.canvas.w = w; TL.canvas.h = h; }
    edChanged();
  } });
}

function edExportDialog() {
  if (!TL.clips.length) return;
  const opts = { crf: "20" };
  const prog = progressBar();
  const res = el("div", { class: "results" });
  const go = btn("sparkle", t("ed.go"), null, "primary");
  const notice = needsNotice(["ffmpeg"]);
  const d = el("dialog", {},
    el("h3", {}, t("ed.export.title")),
    el("p", { class: "count" }, "MP4 · " + TL.canvas.w + "×" + TL.canvas.h + " · " + fmtTime(total(), 1)),
    notice || optionsPanel([
      { key: "crf", type: "select", label: t("ed.quality"), choices: [["18", t("ed.q.high")], ["20", t("ed.q.normal")], ["26", t("ed.q.small")]] },
    ], opts),
    prog, res,
    el("div", { class: "ed-pane-actions", style: { marginTop: "16px" } }, notice ? null : go, btn(null, t("ed.close"), () => d.close(), "ghost")));
  go.onclick = async () => {
    go.disabled = true; res.innerHTML = "";
    try {
      const used = TL.media.filter(m => TL.clips.some(c => c.media === m.id));
      const missing = used.filter(m => m.missing);
      if (missing.length) throw new Error(t("ed.projmissing") + missing.map(m => m.name).join("、"));
      for (const m of used) { prog.set(0, t("uploading") + " · " + m.name); m.srv = m.srv || await API.upload(m.file, p => prog.set(p, t("uploading") + " · " + m.name)); }
      const idx = new Map(used.map((m, i) => [m.id, i]));
      // uploaded fonts go along with the job, so the subtitles can use them
      const fonts = fontNamesForExport(), fontFiles = [];
      for (const ff of await userFontFiles()) {
        if (!/\.(ttf|otf|ttc|woff)$/i.test(ff.fileName || "")) continue;
        const f = new File([ff.blob], ff.fileName, { type: ff.blob.type });
        fontFiles.push((await API.upload(f)).id);
      }
      const [w, h] = [TL.canvas.w, TL.canvas.h];
      const f = h / 1080;
      const job = {
        canvas: { w, h, fps: TL.canvas.fps }, total: total(), format: "mp4", crf: +opts.crf,
        video: TL.clips.filter(c => kindOf(c) === "video").map(c => ({ media: idx.get(c.media), in: c.in, out: c.out, start: c.start, speed: spd(c), crop: c.crop || null })),
        audio: TL.clips.filter(c => kindOf(c) === "audio").map(c => ({ media: idx.get(c.media), in: c.in, out: c.out, start: c.start, volume: c.volume ?? 1, speed: spd(c) })),
        // lower sticker tracks first, so upper ones end up on top
        stickers: TL.tracks.filter(tr => tr.kind === "sticker").reverse().flatMap(tr => TL.clips.filter(c => c.track === tr.id))
          .map(c => ({ media: idx.get(c.media), start: c.start, end: clipEnd(c), x: c.x, y: c.y, scale: c.scale, rot: c.rot || 0, opacity: c.opacity ?? 1 })),
        subs: subsList(true).map(x => ({ ...x, st: { ...x.st, size: x.st.size * f, outline: x.st.outline * f } })), fontFiles,
        style: { ...TL.style, fontLatin: fonts.latin, fontCjk: fonts.cjk, size: TL.style.size * f, outline: TL.style.outline * f, marginV: TL.style.marginV * f, marginH: 40 * f },
      };
      prog.set(0, t("running"));
      const outs = await API.job("timeline.export", used.map(m => m.srv.id), job, p => prog.set(p, t("running")));
      prog.set(1, t("done"));
      showResults(res, outs);
    } catch (e) { prog.hide(); res.append(el("div", { class: "error" }, e.message)); }
    go.disabled = false;
  };
  d.addEventListener("close", () => d.remove());
  document.body.append(d);
  d.showModal();
}
