// Video editor: cut a video into segments, remove some, set their volume, add subtitles, export with ffmpeg.
// All times in the editor are source times (seconds in the original file); export maps them to output times.

Object.assign(STRINGS.zh, {
  "ed.open": "開啟影片", "ed.play": "播放／暫停", "ed.split": "切開", "ed.delete": "刪除", "ed.restore": "還原",
  "ed.undo": "復原", "ed.redo": "重做", "ed.addsub": "新增字幕", "ed.importsrt": "匯入字幕", "ed.exportsrt": "匯出字幕",
  "ed.saveproj": "存專案", "ed.openproj": "開專案", "ed.export": "輸出",
  "ed.empty": "把影片或音訊拖到這裡，或按「開啟影片」", "ed.tab.seg": "片段", "ed.tab.sub": "字幕", "ed.tab.keys": "快捷鍵",
  "ed.noseg": "點時間軸上的片段來選它。按 S 在播放位置切開。", "ed.segtime": "片段時間", "ed.len": "長度", "ed.volume": "音量",
  "ed.mute": "靜音", "ed.outlen": "輸出長度", "ed.nosubs": "還沒有字幕。按 N 在播放位置新增，或匯入 .srt。",
  "ed.fit": "整段", "ed.zoom": "縮放", "ed.cantplay": "瀏覽器不能播這個格式。", "ed.makeproxy": "建立預覽檔",
  "ed.proxy": "預覽用的是縮小版，輸出還是用原檔。", "ed.export.title": "輸出", "ed.format": "格式", "ed.subs": "字幕",
  "ed.subs.burn": "燒進畫面", "ed.subs.soft": "可開關的字幕軌", "ed.subs.none": "不要", "ed.fontsize": "字體大小",
  "ed.quality": "畫質", "ed.q.high": "高", "ed.q.normal": "一般", "ed.q.small": "檔案小", "ed.start": "開始輸出", "ed.close": "關閉",
  "ed.loading": "讀取中…", "ed.projmismatch": "專案是別的影片做的（長度不同），還是套用了。", "ed.srt.note": "時間對應輸出後的影片（刪掉的段落會跳過）。",
  "ed.peaks": "分析聲音中…", "ed.volnote": "超過 100% 只在輸出時有效，預覽聽不出來。",
});
Object.assign(STRINGS.en, {
  "ed.open": "Open video", "ed.play": "Play / pause", "ed.split": "Split", "ed.delete": "Delete", "ed.restore": "Restore",
  "ed.undo": "Undo", "ed.redo": "Redo", "ed.addsub": "Add subtitle", "ed.importsrt": "Import subtitles", "ed.exportsrt": "Export subtitles",
  "ed.saveproj": "Save project", "ed.openproj": "Open project", "ed.export": "Export",
  "ed.empty": "Drop a video or audio file here, or press \"Open video\"", "ed.tab.seg": "Segment", "ed.tab.sub": "Subtitles", "ed.tab.keys": "Keys",
  "ed.noseg": "Click a segment on the timeline to select it. Press S to split at the playhead.", "ed.segtime": "Segment", "ed.len": "Length", "ed.volume": "Volume",
  "ed.mute": "Mute", "ed.outlen": "Output length", "ed.nosubs": "No subtitles yet. Press N to add one at the playhead, or import an .srt file.",
  "ed.fit": "Fit", "ed.zoom": "Zoom", "ed.cantplay": "The browser cannot play this format.", "ed.makeproxy": "Make a preview copy",
  "ed.proxy": "Previewing a smaller copy; the export uses the original.", "ed.export.title": "Export", "ed.format": "Format", "ed.subs": "Subtitles",
  "ed.subs.burn": "Burn into the picture", "ed.subs.soft": "Switchable subtitle track", "ed.subs.none": "None", "ed.fontsize": "Font size",
  "ed.quality": "Quality", "ed.q.high": "High", "ed.q.normal": "Normal", "ed.q.small": "Small file", "ed.start": "Export", "ed.close": "Close",
  "ed.loading": "Loading…", "ed.projmismatch": "The project was made for another video (different length); applied anyway.", "ed.srt.note": "Times match the exported video (deleted parts are skipped).",
  "ed.peaks": "Analysing the sound…", "ed.volnote": "Above 100% only applies to the export; the preview cannot play it louder.",
});

const ED = {
  src: null,            // {file, id, name, duration, info, peaks, fps}
  segs: [], subs: [],   // segs: [{start, end, removed, volume}] covering the whole file; subs: [{start, end, text}]
  sel: null,            // {type: "seg"|"sub", i}
  pps: 50, scroll: 0,   // timeline: pixels per second, seconds at the left edge
  undo: [], redo: [],
  dirty: true, side: "seg",
};

const ROW = { ruler: [0, 18], media: [22, 64], subs: [92, 40] };
const SNAP_PX = 6, EDGE_PX = 6, MIN_SUB = 0.2;

function edToolbar() {
  const lab = k => t(k);
  return el("div", { class: "ed-toolbar" },
    btn("folder", lab("ed.open"), () => pickFiles("video/*,audio/*,.mkv,.mov", false).then(f => f[0] && edLoad(f[0])), "ghost"),
    el("span", { class: "tsep" }),
    el("button", { class: "btn icon", id: "ed-playbtn", title: lab("ed.play") + " (Space)", onclick: edToggle }, icon("play")),
    el("span", { class: "time", id: "ed-time" }, "0:00.0 / 0:00.0"),
    btn("scissors", lab("ed.split"), edSplit, "ghost"), btn("trash", lab("ed.delete"), edDelete, "ghost"),
    btn("undo", null, () => edHistory(-1), "icon"), btn("redo", null, () => edHistory(1), "icon"),
    el("span", { class: "tsep" }),
    btn("subtitle", lab("ed.addsub"), () => edAddSub(edVideo().currentTime), "ghost"),
    btn("filePlus", lab("ed.importsrt"), () => edImportSubs(), "ghost"), btn("download", lab("ed.exportsrt"), edExportSrt, "ghost"),
    el("span", { class: "tsep" }),
    btn("save", lab("ed.saveproj"), edSaveProject, "ghost"), btn("folder", lab("ed.openproj"), () => edOpenProject(), "ghost"),
    el("span", { class: "grow" }),
    btn("sparkle", lab("ed.export"), edExportDialog, "primary"));
}

function editorInit(root) {
  root.append(
    edToolbar(),
    el("div", { class: "ed-main" },
      el("div", { class: "ed-view", id: "ed-view" },
        el("video", { id: "ed-video", preload: "auto", style: "display:none" }),
        el("div", { class: "subline", id: "ed-subline" }),
        el("div", { class: "empty", id: "ed-empty", onclick: () => { if (!ED.src) pickFiles("video/*,audio/*,.mkv,.mov", false).then(f => f[0] && edLoad(f[0])); } },
          icon("film", 54), el("div", { "data-i18n": "ed.empty" }), el("div", { id: "ed-msg", class: "note" }))),
      el("div", { class: "ed-side" },
        el("div", { class: "seg" }, ["seg", "sub", "keys"].map(k => el("button", { "data-side": k, "data-i18n": "ed.tab." + k, onclick: () => edSide(k) }))),
        el("div", { class: "pane ed-info", id: "ed-pane-seg" }), el("div", { class: "pane sublist", id: "ed-pane-sub" }), el("div", { class: "pane kbd", id: "ed-pane-keys" }))),
    el("div", { class: "ed-timeline" },
      el("div", { class: "ed-tlbar" },
        icon("zoomIn", 14), el("input", { type: "range", id: "ed-zoom", min: 0, max: 1000, value: 0, oninput: e => edZoomTo(sliderToPps(+e.target.value)) }),
        el("button", { class: "btn small ghost", "data-i18n": "ed.fit", onclick: edFit }), el("span", { class: "grow" }), el("span", { id: "ed-status" })),
      el("div", { class: "ed-canvas-wrap" }, el("canvas", { id: "ed-canvas" })),
      el("div", { class: "ed-scroll", id: "ed-scroll" }, el("div"))));
  applyI18n(root);
  $("#ed-scroll").onscroll = e => { ED.scroll = e.target.scrollLeft / ED.pps; ED.dirty = true; };
  const v = edVideo();
  v.onplay = v.onpause = () => { ED.dirty = true; const b = $("#ed-playbtn"); b.innerHTML = ""; b.append(icon(v.paused ? "play" : "pause")); };
  v.onerror = () => { if (ED.src && !ED.src.proxy) edCantPlay(); };
  v.onloadedmetadata = () => { if (ED.src && !ED.src.duration) edSetDuration(v.duration); };
  edCanvasEvents($("#ed-canvas"));
  document.addEventListener("keydown", edKeys);
  new ResizeObserver(() => { ED.dirty = true; }).observe($("#ed-canvas"));
  requestAnimationFrame(edFrame);
  edRenderSide();
}

/** Called whenever the editor tab is shown. */
function editorActivate() {
  ED.dirty = true;
  document.title = t("tab.editor") + " · Yet Another Toolbox";
  setPageDrop("video/*,audio/*,.mkv,.mov,.avi,.webm,.srt,.vtt,.json", fs => {
    const f = fs[0];
    if (/\.(srt|vtt)$/i.test(f.name)) edImportSubs(f);
    else if (/\.json$/i.test(f.name)) edOpenProject(f);
    else edLoad(f);
  });
}

/** After a language change. */
function editorRelabel() {
  const old = $(".ed-toolbar");
  if (old) old.replaceWith(edToolbar());
  const v = edVideo(), b = $("#ed-playbtn");
  if (b && !v.paused) { b.innerHTML = ""; b.append(icon("pause")); }
  applyI18n($("#tab-editor"));
  edRenderSide();
}

const edVideo = () => $("#ed-video");
const edDur = () => (ED.src && ED.src.duration) || 0;

// ---------------------------------------------------------------- loading

async function edLoad(file) {
  const v = edVideo();
  ED.src = { file, name: file.name, duration: 0, peaks: null, info: null, fps: 30 };
  ED.segs = []; ED.subs = []; ED.sel = null; ED.undo = []; ED.redo = [];
  v.src = URL.createObjectURL(file);  // preview starts right away; the server copy is for analysis and export
  v.style.display = "";
  $("#ed-empty").style.display = "none";
  if (!LOCAL) {   // static page: everything except the export works in the browser
    v.addEventListener("loadedmetadata", () => {
      ED.src.info = { hasVideo: v.videoWidth > 0, hasAudio: true, duration: v.duration };
      if (!v.videoWidth) { v.style.display = "none"; $("#ed-empty").style.display = ""; $("#ed-msg").textContent = file.name; }
    }, { once: true });
    edStatus(t("ed.peaks"));
    try { ED.src.peaks = await browserPeaks(file); edStatus(""); } catch (e) { edStatus(""); }
    ED.dirty = true;
    return;
  }
  edStatus(t("uploading"));
  try {
    const up = await API.upload(file, p => edStatus(t("uploading") + " " + Math.round(p * 100) + "%"));
    if (ED.src.file !== file) return;
    ED.src.id = up.id;
    const info = await API.post("/api/probe", { id: up.id });
    ED.src.info = info;
    ED.src.fps = info.fps || 30;
    if (info.duration && !ED.src.duration) edSetDuration(info.duration);
    if (!info.hasVideo) v.style.display = "none", $("#ed-empty").style.display = "", $("#ed-msg").textContent = file.name;
    if (info.hasAudio) {
      edStatus(t("ed.peaks"));
      ED.src.peaks = await API.post("/api/peaks", { id: up.id });
    }
    edStatus("");
  } catch (e) { edStatus(String(e.message || e)); }
  ED.dirty = true;
}

/** Loudness envelope (50 values per second) decoded in the browser, for files under about 500 MB. */
async function browserPeaks(file) {
  if (file.size > 500 * 1048576) return null;
  const ctx = new OfflineAudioContext(1, 1, 8000);
  const buf = await ctx.decodeAudioData(await file.arrayBuffer());
  const per = 50, step = Math.floor(buf.sampleRate / per), ch = buf.getChannelData(0), out = [];
  for (let i = 0; i < ch.length; i += step) {
    let m = 0;
    for (let j = i; j < i + step && j < ch.length; j += 4) { const a = Math.abs(ch[j]); if (a > m) m = a; }
    out.push(Math.min(255, Math.round(m * 255)));
  }
  return { perSecond: buf.sampleRate / step, peaks: out };
}

function edSetDuration(d) {
  if (!isFinite(d) || d <= 0) return;
  ED.src.duration = d;
  if (!ED.segs.length) ED.segs = [{ start: 0, end: d, removed: false, volume: 1 }];
  edFit();
  edRenderSide();
}

function edCantPlay() {
  $("#ed-empty").style.display = "";
  $("#ed-msg").innerHTML = "";
  if (!LOCAL) { $("#ed-msg").textContent = t("ed.cantplay"); return; }
  $("#ed-msg").append(t("ed.cantplay") + " ", el("button", {
    class: "btn small", onclick: async e => {
      e.target.disabled = true;
      try {
        while (!ED.src.id) await new Promise(r => setTimeout(r, 300));
        const [out] = await API.job("video.proxy", [ED.src.id], {}, p => edStatus(t("running") + " " + Math.round(p * 100) + "%"));
        ED.src.proxy = out.id;
        edVideo().src = API.fileUrl(out.id);
        edVideo().style.display = "";
        $("#ed-empty").style.display = "none";
        edStatus(t("ed.proxy"));
      } catch (err) { edStatus(err.message); }
    },
  }, t("ed.makeproxy")));
}

function edStatus(s) { $("#ed-status").textContent = s; }

// ---------------------------------------------------------------- editing

function snapshot() { return JSON.stringify({ segs: ED.segs, subs: ED.subs }); }
function pushUndo() { ED.undo.push(snapshot()); if (ED.undo.length > 200) ED.undo.shift(); ED.redo = []; }
function edHistory(dir) {
  const from = dir < 0 ? ED.undo : ED.redo, to = dir < 0 ? ED.redo : ED.undo;
  if (!from.length) return;
  to.push(snapshot());
  const s = JSON.parse(from.pop());
  ED.segs = s.segs; ED.subs = s.subs; ED.sel = null;
  edChanged();
}
function edChanged() { ED.dirty = true; edRenderSide(); }

const segAt = t => ED.segs.findIndex(s => t >= s.start && t < s.end);

function edSplit() {
  const t = edVideo().currentTime, i = segAt(t);
  if (i < 0) return;
  const s = ED.segs[i];
  if (t - s.start < 0.05 || s.end - t < 0.05) return;
  pushUndo();
  ED.segs.splice(i, 1, { ...s, end: t }, { ...s, start: t });
  ED.sel = { type: "seg", i: i + 1 };
  edChanged();
}

function edDelete() {
  if (!ED.sel) return;
  pushUndo();
  if (ED.sel.type === "seg") {
    const s = ED.segs[ED.sel.i];
    if (!s.removed && ED.segs.filter(x => !x.removed).length === 1) { ED.undo.pop(); return toast(LANG === "zh" ? "至少要留一段" : "Keep at least one segment"); }
    s.removed = !s.removed;
  } else {
    ED.subs.splice(ED.sel.i, 1);
    ED.sel = null;
  }
  edChanged();
}

function sortSubs() {
  const cur = ED.sel && ED.sel.type === "sub" ? ED.subs[ED.sel.i] : null;
  ED.subs.sort((a, b) => a.start - b.start);
  if (cur) ED.sel.i = ED.subs.indexOf(cur);
}

function edAddSub(t, text) {
  if (!ED.src || !edDur()) return;
  t = Math.max(0, Math.min(edDur() - MIN_SUB, t));
  const next = ED.subs.find(s => s.start > t + 0.01);
  const inside = ED.subs.find(s => t >= s.start && t < s.end);
  if (inside) t = inside.end;
  const end = Math.min(t + 2, next ? next.start : edDur(), edDur());
  if (end - t < MIN_SUB) return toast(LANG === "zh" ? "這裡沒有空位" : "No room here");
  pushUndo();
  const s = { start: t, end, text: text || "" };
  ED.subs.push(s);
  sortSubs();
  ED.sel = { type: "sub", i: ED.subs.indexOf(s) };
  edSide("sub");
  edChanged();
  const ta = document.querySelector(`#ed-pane-sub .sub[data-i="${ED.sel.i}"] textarea`);
  if (ta) { ta.focus(); ta.scrollIntoView({ block: "nearest" }); }
}

function edSetSubEdge(edge) {
  if (!ED.sel || ED.sel.type !== "sub") return;
  const s = ED.subs[ED.sel.i], t = edVideo().currentTime;
  if (edge === "start" ? t >= s.end - MIN_SUB : t <= s.start + MIN_SUB) return;
  pushUndo();
  s[edge] = t;
  sortSubs();
  edChanged();
}

// ---------------------------------------------------------------- playback

function edToggle() {
  const v = edVideo();
  if (!ED.src) return;
  if (v.paused) {
    const i = segAt(v.currentTime);
    if (i >= 0 && ED.segs[i].removed) edSeekKept(v.currentTime);
    v.play();
  } else v.pause();
}

/** Moves to the next kept time at or after t (or stops at the end). */
function edSeekKept(t) {
  const v = edVideo();
  const next = ED.segs.find(s => !s.removed && s.end > t);
  if (!next) { v.pause(); const last = [...ED.segs].reverse().find(s => !s.removed); if (last) v.currentTime = last.end - 0.001; return; }
  if (next.start > t) v.currentTime = next.start;
}

function edFrame() {
  const v = edVideo();
  if (ED.src && edDur()) {
    const t = v.currentTime, i = segAt(t);
    if (!v.paused && i >= 0 && ED.segs[i].removed) edSeekKept(t);
    if (i >= 0) {
      const vol = ED.segs[i].volume;
      v.volume = Math.max(0, Math.min(1, vol));
      v.muted = vol === 0;
    }
    const sub = ED.subs.find(s => t >= s.start && t < s.end);
    const line = $("#ed-subline");
    if (line.textContent !== (sub ? sub.text : "")) line.textContent = sub ? sub.text : "";
    $("#ed-time").textContent = fmtTime(t) + " / " + fmtTime(edDur());
    if (!v.paused) {
      const w = $("#ed-canvas").clientWidth, x = (t - ED.scroll) * ED.pps;
      if (x > w - 40 || x < 0) setScroll(t - 40 / ED.pps);
    }
    if (!v.paused || ED.dirty || ED.lastT !== t) edDraw();
    ED.lastT = t;
  } else if (ED.dirty) edDraw();
  ED.dirty = false;
  requestAnimationFrame(edFrame);
}

// ---------------------------------------------------------------- timeline

function sliderToPps(v) {
  const w = $("#ed-canvas").clientWidth || 800, lo = Math.max(0.5, w / Math.max(edDur(), 1) * 0.98), hi = 400;
  return lo * Math.pow(hi / lo, v / 1000);
}
function ppsToSlider(p) {
  const w = $("#ed-canvas").clientWidth || 800, lo = Math.max(0.5, w / Math.max(edDur(), 1) * 0.98), hi = 400;
  return Math.round(1000 * Math.log(p / lo) / Math.log(hi / lo));
}

function edFit() { edZoomTo(sliderToPps(0)); setScroll(0); }

function edZoomTo(pps, anchorT) {
  const w = $("#ed-canvas").clientWidth || 800;
  if (anchorT == null) anchorT = edVideo().currentTime;
  const ax = (anchorT - ED.scroll) * ED.pps;
  ED.pps = Math.max(0.5, Math.min(400, pps));
  $("#ed-zoom").value = ppsToSlider(ED.pps);
  $("#ed-scroll").firstChild.style.width = Math.max(w, edDur() * ED.pps + 40) + "px";
  setScroll(anchorT - (ax >= 0 && ax <= w ? ax : w / 2) / ED.pps);
}

function setScroll(s) {
  const w = $("#ed-canvas").clientWidth || 800;
  ED.scroll = Math.max(0, Math.min(s, Math.max(0, edDur() + 40 / ED.pps - w / ED.pps)));
  $("#ed-scroll").scrollLeft = ED.scroll * ED.pps;
  ED.dirty = true;
}

const tx = t => (t - ED.scroll) * ED.pps;
const xt = x => x / ED.pps + ED.scroll;


function edDraw() {
  const c = $("#ed-canvas"), dpr = window.devicePixelRatio || 1;
  const W = c.clientWidth, H = c.clientHeight;
  if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
  const g = c.getContext("2d");
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, W, H);
  const col = { ink: "#25221d", muted: "#8b8272", line: "#d6cab3", track: "rgba(214, 202, 179, .22)", seg: "rgba(36, 80, 140, .16)", segSel: "rgba(36, 80, 140, .36)",
    removed: "rgba(214, 202, 179, .35)", sub: "#f3d97a", subSel: "#e8b93a" };
  const dur = edDur();
  g.font = "11px 'JetBrains Mono', ui-monospace, monospace";
  if (!dur) return;
  const end = tx(dur);

  // ruler
  const [ry, rh] = ROW.ruler;
  const steps = [0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1800, 3600];
  const step = steps.find(s => s * ED.pps >= 70) || 3600;
  g.fillStyle = col.muted; g.strokeStyle = col.line;
  for (let s = Math.floor(ED.scroll / step) * step; s <= Math.min(dur, xt(W)); s += step) {
    const x = Math.round(tx(s)) + .5;
    g.beginPath(); g.moveTo(x, ry + rh - 6); g.lineTo(x, ry + rh); g.stroke();
    g.fillText(fmtTime(s, step < 1 ? 1 : 0), x + 3, ry + 11);
  }

  // segments + waveform
  const [my, mh] = ROW.media;
  g.fillStyle = col.track; g.fillRect(0, my, Math.min(W, end), mh);
  ED.segs.forEach((s, i) => {
    const x0 = tx(s.start), x1 = tx(s.end);
    if (x1 < 0 || x0 > W) return;
    const sel = ED.sel && ED.sel.type === "seg" && ED.sel.i === i;
    g.fillStyle = s.removed ? col.removed : sel ? col.segSel : col.seg;
    g.fillRect(x0 + 1, my, Math.max(1, x1 - x0 - 2), mh);
    if (s.removed) {
      g.save(); g.beginPath(); g.rect(x0 + 1, my, x1 - x0 - 2, mh); g.clip();
      g.strokeStyle = col.line;
      for (let x = x0 - mh; x < x1; x += 8) { g.beginPath(); g.moveTo(x, my + mh); g.lineTo(x + mh, my); g.stroke(); }
      g.restore();
    }
    if (s.volume !== 1 && x1 - x0 > 40) { g.fillStyle = col.ink; g.fillText(s.volume === 0 ? "🔇" : Math.round(s.volume * 100) + "%", x0 + 5, my + 12); }
  });
  const pk = ED.src.peaks;
  if (pk) {
    const per = pk.perSecond, p = pk.peaks, mid = my + mh / 2;
    g.fillStyle = col.ink;
    g.globalAlpha = .55;
    for (let x = Math.max(0, Math.floor(tx(0))); x < Math.min(W, end); x++) {
      const a = Math.floor(xt(x) * per), b = Math.max(a + 1, Math.floor(xt(x + 1) * per));
      let m = 0;
      for (let k = a; k < b && k < p.length; k++) if (p[k] > m) m = p[k];
      const si = segAt(xt(x + .5));
      const vol = si >= 0 ? (ED.segs[si].removed ? .4 : Math.min(2, ED.segs[si].volume)) : 1;
      const h = Math.max(.5, m / 255 * (mh / 2 - 3) * Math.min(1.6, vol));
      g.fillRect(x, mid - h, 1, 2 * h);
    }
    g.globalAlpha = 1;
  }

  // subtitles
  const [sy, sh] = ROW.subs;
  g.fillStyle = col.track; g.fillRect(0, sy, Math.min(W, end), sh);
  ED.subs.forEach((s, i) => {
    const x0 = tx(s.start), x1 = tx(s.end);
    if (x1 < 0 || x0 > W) return;
    const sel = ED.sel && ED.sel.type === "sub" && ED.sel.i === i;
    g.fillStyle = sel ? col.subSel : col.sub;
    g.fillRect(x0, sy + 2, Math.max(2, x1 - x0 - 1), sh - 4);
    g.save(); g.beginPath(); g.rect(x0 + 3, sy, x1 - x0 - 6, sh); g.clip();
    g.fillStyle = col.ink;
    g.fillText((s.text || "…").replace(/\n/g, " "), x0 + 4, sy + sh / 2 + 4);
    g.restore();
  });

  // playhead
  const x = Math.round(tx(edVideo().currentTime)) + .5;
  g.strokeStyle = "#b23a2a"; g.lineWidth = 1.5;
  g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke();
  g.fillStyle = "#b23a2a"; g.beginPath(); g.moveTo(x - 5, 0); g.lineTo(x + 5, 0); g.lineTo(x, 7); g.fill();
  g.lineWidth = 1;
}

function hitSub(x, y) {
  const [sy, sh] = ROW.subs;
  if (y < sy || y > sy + sh) return null;
  for (let i = ED.subs.length - 1; i >= 0; i--) {
    const s = ED.subs[i], x0 = tx(s.start), x1 = tx(s.end);
    if (x < x0 - 2 || x > x1 + 2) continue;
    // short blocks can only be moved (their edges can still be set with [ and ])
    const edge = x1 - x0 <= 3 * EDGE_PX ? "move" : x - x0 < EDGE_PX ? "start" : x1 - x < EDGE_PX ? "end" : "move";
    return { i, edge };
  }
  return null;
}

function edCanvasEvents(c) {
  let drag = null;
  const pos = e => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const snap = t => {
    const cands = [edVideo().currentTime, ...ED.segs.map(s => s.start)];
    for (const k of cands) if (Math.abs(tx(k) - tx(t)) < SNAP_PX) return k;
    return t;
  };
  const seek = t => { edVideo().currentTime = Math.max(0, Math.min(edDur() - 0.001, t)); ED.dirty = true; };
  c.addEventListener("mousedown", e => {
    if (!edDur()) return;
    const [x, y] = pos(e), t = xt(x);
    const h = hitSub(x, y);
    if (h) {
      ED.sel = { type: "sub", i: h.i };
      const s = ED.subs[h.i];
      drag = { kind: "sub", edge: h.edge, s, t0: t, a: s.start, b: s.end, pushed: false };
      edSide("sub"); edRenderSide();
      return;
    }
    if (y >= ROW.media[0] && y <= ROW.media[0] + ROW.media[1]) {
      const i = segAt(t);
      if (i >= 0) { ED.sel = { type: "seg", i }; edSide("seg"); edRenderSide(); }
    } else if (y >= ROW.subs[0]) { ED.sel = null; edRenderSide(); }
    seek(t);
    drag = { kind: "seek" };
  });
  window.addEventListener("mousemove", e => {
    const [x, y] = pos(e);
    if (!drag) {
      const h = edDur() && hitSub(x, y);
      c.style.cursor = h ? (h.edge === "move" ? "grab" : "ew-resize") : "default";
      return;
    }
    const t = xt(x);
    if (drag.kind === "seek") return seek(t);
    const s = drag.s, i = ED.subs.indexOf(s), prev = ED.subs[i - 1], next = ED.subs[i + 1];
    const lo = prev ? prev.end : 0, hi = next ? next.start : edDur();
    if (!drag.pushed) {
      if (Math.abs(tx(t) - tx(drag.t0)) < 2) return;
      ED.undo.push(JSON.stringify({ segs: ED.segs, subs: ED.subs.map(z => z === s ? { ...z, start: drag.a, end: drag.b } : z) }));
      ED.redo = []; drag.pushed = true;
    }
    if (drag.edge === "move") {
      const len = drag.b - drag.a;
      let a = snap(drag.a + t - drag.t0);
      if (Math.abs(tx(a + len) - tx(snap(a + len))) < SNAP_PX && a === drag.a + t - drag.t0) a = snap(a + len) - len;
      a = Math.max(lo, Math.min(hi - len, a));
      s.start = a; s.end = a + len;
    } else if (drag.edge === "start") s.start = Math.max(lo, Math.min(s.end - MIN_SUB, snap(t)));
    else s.end = Math.min(hi, Math.max(s.start + MIN_SUB, snap(t)));
    ED.dirty = true;
  });
  window.addEventListener("mouseup", () => { if (drag && drag.kind === "sub" && drag.pushed) edRenderSide(); drag = null; });
  c.addEventListener("dblclick", e => {
    const [x, y] = pos(e);
    if (y >= ROW.subs[0] && !hitSub(x, y)) edAddSub(xt(x));
  });
  c.addEventListener("wheel", e => {
    if (!edDur()) return;
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) edZoomTo(ED.pps * Math.pow(1.0015, -e.deltaY), xt(pos(e)[0]));
    else setScroll(ED.scroll + (e.deltaX || e.deltaY) / ED.pps);
  }, { passive: false });
}

// ---------------------------------------------------------------- side panel

function edSide(k) {
  ED.side = k;
  document.querySelectorAll(".ed-side .seg button").forEach(b => b.classList.toggle("on", b.dataset.side === k));
  document.querySelectorAll(".ed-side .pane").forEach(p => p.classList.toggle("active", p.id === "ed-pane-" + k));
}

function outputLength() { return ED.segs.filter(s => !s.removed).reduce((a, s) => a + s.end - s.start, 0); }

function edRenderSide() {
  edSide(ED.side);
  // segment pane
  const sp = $("#ed-pane-seg");
  sp.innerHTML = "";
  if (ED.sel && ED.sel.type === "seg" && ED.segs[ED.sel.i]) {
    const s = ED.segs[ED.sel.i];
    const vol = el("input", { type: "range", min: 0, max: 200, value: Math.round(s.volume * 100), style: "width: 100%" });
    const lab = el("span", {}, Math.round(s.volume * 100) + "%");
    vol.onpointerdown = () => pushUndo();
    vol.oninput = () => { s.volume = vol.value / 100; lab.textContent = vol.value + "%"; ED.dirty = true; };
    sp.append(
      el("p", {}, el("b", {}, t("ed.segtime") + " "), fmtTime(s.start, 2) + " – " + fmtTime(s.end, 2)),
      el("p", {}, t("ed.len") + " " + fmtTime(s.end - s.start, 2)),
      el("p", {}, t("ed.volume") + " ", lab, vol),
      el("p", { class: "note" }, t("ed.volnote")),
      el("div", { class: "ed-pane-actions" },
        btn(s.volume === 0 ? "volume" : "mute", t("ed.mute"), () => { pushUndo(); s.volume = s.volume === 0 ? 1 : 0; edChanged(); }, "ghost"),
        btn(s.removed ? "undo" : "trash", s.removed ? t("ed.restore") : t("ed.delete"), edDelete, s.removed ? "" : "primary")));
  } else sp.append(el("p", { class: "note" }, t("ed.noseg")));
  if (edDur()) sp.append(el("p", { class: "note" }, t("ed.outlen") + " " + fmtTime(outputLength(), 1) + " / " + fmtTime(edDur(), 1)));

  // subtitle pane
  const up = $("#ed-pane-sub");
  up.innerHTML = "";
  up.append(el("div", { class: "ed-pane-actions" },
    btn("plus", t("ed.addsub"), () => edAddSub(edVideo().currentTime), "small primary"),
    btn("filePlus", t("ed.importsrt"), () => edImportSubs(), "small ghost"),
    btn("download", t("ed.exportsrt"), edExportSrt, "small ghost")));
  if (!ED.subs.length) up.append(el("p", { class: "note" }, t("ed.nosubs")));
  ED.subs.forEach((s, i) => {
    const timeIn = (edge) => {
      const inp = el("input", { type: "text", value: fmtTime(s[edge], 2) });
      inp.onchange = () => {
        const v = parseTime(inp.value);
        if (isNaN(v) || (edge === "start" ? v >= s.end : v <= s.start)) { inp.value = fmtTime(s[edge], 2); return; }
        pushUndo(); s[edge] = Math.max(0, Math.min(edDur(), v)); sortSubs(); edChanged();
      };
      return inp;
    };
    const ta = el("textarea", { rows: 2 });
    ta.value = s.text;
    ta.onfocus = () => { ED.sel = { type: "sub", i }; ED.dirty = true; up.querySelectorAll(".sub").forEach(d => d.classList.toggle("sel", +d.dataset.i === i)); if (edVideo().paused) edVideo().currentTime = s.start; ta._before = snapshot(); };
    ta.oninput = () => { s.text = ta.value; ED.dirty = true; };
    ta.onchange = () => { if (ta._before) { ED.undo.push(ta._before); ED.redo = []; ta._before = snapshot(); } };
    up.append(el("div", { class: "sub" + (ED.sel && ED.sel.type === "sub" && ED.sel.i === i ? " sel" : ""), "data-i": i },
      el("div", { class: "row2" }, String(i + 1), timeIn("start"), "→", timeIn("end"),
        el("span", { class: "spacer" }),
        btn("play", null, () => { edVideo().currentTime = s.start; edVideo().play(); }, "icon"),
        btn("x", null, () => { pushUndo(); ED.subs.splice(i, 1); ED.sel = null; edChanged(); }, "icon")),
      ta));
  });

  // keys pane
  const keys = LANG === "zh" ? [
    ["Space", "播放／暫停"], ["S", "在播放位置切開"], ["Delete", "刪除（或還原）選到的片段／字幕"], ["N", "在播放位置新增字幕"],
    ["[ ]", "把選到的字幕開頭／結尾設在播放位置"], ["← →", "前後一格（Shift：1 秒）"], ["Ctrl+Z", "復原"], ["Ctrl+Shift+Z", "重做"],
    ["Esc", "離開文字框"], ["Ctrl+滾輪", "縮放時間軸"], ["滾輪", "左右捲動"], ["雙擊字幕軌", "在那裡新增字幕"],
    ["拖字幕", "移動；拖兩邊調整長短（會貼齊播放位置）"]] : [
    ["Space", "Play / pause"], ["S", "Split at the playhead"], ["Delete", "Delete (or restore) the selected segment / subtitle"], ["N", "New subtitle at the playhead"],
    ["[ ]", "Set the selected subtitle's start / end to the playhead"], ["← →", "One frame back / forward (Shift: 1 s)"], ["Ctrl+Z", "Undo"], ["Ctrl+Shift+Z", "Redo"],
    ["Esc", "Leave a text box"], ["Ctrl+wheel", "Zoom the timeline"], ["Wheel", "Scroll left / right"], ["Double-click subtitle track", "New subtitle there"],
    ["Drag a subtitle", "Move it; drag its edges to resize (snaps to the playhead)"]];
  const kp = $("#ed-pane-keys");
  kp.innerHTML = "";
  keys.forEach(([k, d]) => kp.append(el("div", {}, el("b", {}, k), d)));
}

function edKeys(e) {
  if (!$("#tab-editor").classList.contains("active") || !ED.src) return;
  const tag = (e.target.tagName || "").toLowerCase();
  if (tag === "textarea" || tag === "input" || tag === "select") {
    if (e.key === "Escape") e.target.blur();
    return;
  }
  if (document.querySelector("dialog[open]")) return;
  const v = edVideo(), k = e.key.toLowerCase();
  const ctrl = e.ctrlKey || e.metaKey;
  if (ctrl && k === "z") { e.preventDefault(); edHistory(e.shiftKey ? 1 : -1); }
  else if (ctrl && k === "y") { e.preventDefault(); edHistory(1); }
  else if (ctrl) return;
  else if (k === " ") { e.preventDefault(); edToggle(); }
  else if (k === "s") edSplit();
  else if (k === "delete" || k === "backspace") { e.preventDefault(); edDelete(); }
  else if (k === "n") { e.preventDefault(); edAddSub(v.currentTime); }
  else if (k === "[") edSetSubEdge("start");
  else if (k === "]") edSetSubEdge("end");
  else if (k === "arrowleft" || k === "arrowright") {
    e.preventDefault();
    const d = (e.shiftKey ? 1 : 1 / (ED.src.fps || 30)) * (k === "arrowleft" ? -1 : 1);
    v.pause();
    v.currentTime = Math.max(0, Math.min(edDur() - 0.001, v.currentTime + d));
  } else if (k === "home") v.currentTime = 0;
  else if (k === "end") v.currentTime = Math.max(0, edDur() - 0.001);
  else if (k === "=" || k === "+") edZoomTo(ED.pps * 1.5);
  else if (k === "-") edZoomTo(ED.pps / 1.5);
  else return;
  ED.dirty = true;
}

// ---------------------------------------------------------------- subtitles in and out

function parseSubs(text) {
  const out = [];
  const time = s => {
    const m = s.trim().match(/^(?:(\d+):)?(\d{1,2}):(\d{1,2})[,.](\d{1,3})/);
    if (!m) return NaN;
    return (+(m[1] || 0)) * 3600 + (+m[2]) * 60 + (+m[3]) + (+m[4].padEnd(3, "0")) / 1000;
  };
  for (const block of text.replace(/\r/g, "").split(/\n\s*\n/)) {
    const lines = block.split("\n");
    const li = lines.findIndex(l => l.includes("-->"));
    if (li < 0) continue;
    const [a, b] = lines[li].split("-->");
    const start = time(a), end = time(b);
    if (isNaN(start) || isNaN(end) || end <= start) continue;
    const txt = lines.slice(li + 1).join("\n").replace(/<[^>]+>/g, "").replace(/\{\\[^}]*\}/g, "").trim();
    out.push({ start, end, text: txt });
  }
  return out.sort((a, b) => a.start - b.start);
}

async function edImportSubs(file) {
  if (!file || !file.name) file = (await pickFiles(".srt,.vtt", false))[0];
  if (!file) return;
  const subs = parseSubs(await file.text());
  if (!subs.length) return toast(LANG === "zh" ? "讀不到字幕" : "No subtitles found");
  pushUndo();
  ED.subs = subs;
  ED.sel = null;
  edSide("sub");
  edChanged();
  toast((LANG === "zh" ? "匯入 " : "Imported ") + subs.length);
}

/** Subtitles in output time (deleted parts removed, later parts moved earlier). */
function subsForOutput() {
  const kept = [];
  let acc = 0;
  for (const s of ED.segs) if (!s.removed) { kept.push({ a: s.start, b: s.end, off: acc - s.start }); acc += s.end - s.start; }
  const out = [];
  for (const sub of ED.subs) {
    let a = null, b = null;
    for (const k of kept) {
      const lo = Math.max(sub.start, k.a), hi = Math.min(sub.end, k.b);
      if (hi - lo > 0.01) { if (a === null) a = lo + k.off; b = hi + k.off; }
    }
    if (a !== null && sub.text.trim()) out.push({ start: a, end: b, text: sub.text });
  }
  return out;
}

function srtText(subs) {
  const ts = s => { const ms = Math.round(s * 1000); return [ms / 3600000 | 0, (ms / 60000 | 0) % 60, (ms / 1000 | 0) % 60].map(n => String(n).padStart(2, "0")).join(":") + "," + String(ms % 1000).padStart(3, "0"); };
  return subs.map((s, i) => `${i + 1}\n${ts(s.start)} --> ${ts(s.end)}\n${s.text.trim()}\n`).join("\n");
}

function edExportSrt() {
  if (!ED.src) return;
  const subs = subsForOutput();
  if (!subs.length) return toast(t("ed.nosubs"));
  saveBlob(new Blob([srtText(subs)], { type: "text/plain" }), baseName(ED.src.name) + ".srt");
  if (ED.segs.some(s => s.removed)) toast(t("ed.srt.note"), 3500);
}

// ---------------------------------------------------------------- project files

function edSaveProject() {
  if (!ED.src) return;
  const proj = { app: "yet-another-toolbox editor", version: 1, source: { name: ED.src.name, duration: edDur() }, segments: ED.segs, subtitles: ED.subs };
  saveBlob(new Blob([JSON.stringify(proj, null, 1)], { type: "application/json" }), baseName(ED.src.name) + ".yatb.json");
}

async function edOpenProject(file) {
  if (!file || !file.name) file = (await pickFiles(".json", false))[0];
  if (!file) return;
  if (!ED.src || !edDur()) return toast(LANG === "zh" ? "先開啟影片，再開專案" : "Open the video first, then the project");
  let p;
  try { p = JSON.parse(await file.text()); } catch (e) { return toast(e.message); }
  if (!Array.isArray(p.segments)) return toast(LANG === "zh" ? "不是專案檔" : "Not a project file");
  pushUndo();
  ED.segs = p.segments; ED.subs = p.subtitles || []; ED.sel = null;
  if (p.source && Math.abs(p.source.duration - edDur()) > 0.5) toast(t("ed.projmismatch"), 4000);
  const last = ED.segs[ED.segs.length - 1];
  if (last) last.end = edDur();
  edChanged();
}

// ---------------------------------------------------------------- export

function edExportDialog() {
  if (!ED.src || !edDur()) return;
  const hasVideo = !ED.src.info || ED.src.info.hasVideo;
  const opts = { format: hasVideo ? "mp4" : "mp3", subtitles: ED.subs.length ? "burn" : "none", fontSize: "18", crf: "20" };
  const prog = progressBar();
  const res = el("div", { class: "results" });
  const go = btn("sparkle", t("ed.start"), null, "primary");
  const notice = needsNotice(["ffmpeg"]);
  const schema = [
    { key: "format", type: "select", label: t("ed.format"), choices: hasVideo ? [["mp4", "MP4"], ["mp3", { zh: "MP3（只有聲音）", en: "MP3 (audio only)" }]] : [["mp3", "MP3"]] },
    { key: "subtitles", type: "select", label: t("ed.subs"), choices: [["burn", t("ed.subs.burn")], ["soft", t("ed.subs.soft")], ["none", t("ed.subs.none")]], show: o => o.format === "mp4" },
    { key: "fontSize", type: "select", label: t("ed.fontsize"), choices: [["14", "14"], ["18", "18"], ["24", "24"], ["32", "32"]], show: o => o.format === "mp4" && o.subtitles === "burn" },
    { key: "crf", type: "select", label: t("ed.quality"), choices: [["18", t("ed.q.high")], ["20", t("ed.q.normal")], ["26", t("ed.q.small")]], show: o => o.format === "mp4" },
  ];
  const d = el("dialog", {},
    el("h3", {}, t("ed.export.title")),
    el("p", { class: "count" }, t("ed.outlen") + " " + fmtTime(outputLength(), 1)),
    notice || optionsPanel(schema, opts),
    prog, res,
    el("div", { class: "ed-pane-actions", style: { marginTop: "16px" } }, notice ? null : go, btn(null, t("ed.close"), () => d.close(), "ghost")));
  go.onclick = async () => {
    go.disabled = true; res.innerHTML = "";
    prog.set(0, t("running"));
    try {
      while (!ED.src.id) await new Promise(r => setTimeout(r, 300));
      const segments = ED.segs.filter(s => !s.removed).map(s => ({ start: s.start, end: s.end, volume: s.volume }));
      const outs = await API.job("editor.export", [ED.src.id], { ...opts, fontSize: +opts.fontSize, crf: +opts.crf, segments, subs: subsForOutput() }, p => prog.set(p, t("running")));
      prog.set(1, t("done"));
      showResults(res, outs);
    } catch (e) { prog.hide(); res.append(el("div", { class: "error" }, e.message)); }
    go.disabled = false;
  };
  d.addEventListener("close", () => d.remove());
  document.body.append(d);
  d.showModal();
}
