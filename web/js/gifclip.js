// Video to GIF: a player with a timeline; drag the two handles to choose the part, play loops it.
// The GIF itself is made by the local server (ffmpeg, job "gif.video").

const GIF_MAX_LEN = 600;   // seconds, the server's limit
const GIF_MIN_LEN = 0.1;

function gifClipper(tool) {
  return (body, incoming) => {
    body.append(toolHead(tool));
    const notice = needsNotice(tool.needs);
    if (notice) { body.append(notice); return; }
    const opts = Prefs.get(tool.id, { fps: 12, width: 480 });
    const st = { file: null, dur: 0, start: 0, end: 5, vw: 0, vh: 0 };
    let url = null, viaServer = false, frameDt = null, lastMT = null, lastPF = 0, thumbGen = 0, raf = 0;
    const work = el("div", { class: "work" });
    const results = el("div", { class: "results" });
    const prog = progressBar();

    const video = el("video", { class: "vfvideo", preload: "auto", playsinline: true, muted: true });
    video.muted = true;
    const thumbs = el("canvas", { class: "gtl-thumbs" });
    const shadeL = el("div", { class: "gtl-shade" }), shadeR = el("div", { class: "gtl-shade" });
    const hStart = el("div", { class: "gtl-h", tabindex: 0, role: "slider", title: L({ zh: "開始（I）", en: "Start (I)" }) }, el("i"));
    const hEnd = el("div", { class: "gtl-h", tabindex: 0, role: "slider", title: L({ zh: "結束（O）", en: "End (O)" }) }, el("i"));
    const range = el("div", { class: "gtl-range" });
    const head = el("div", { class: "gtl-head" }, el("i"));
    const tl = el("div", { class: "gtl" }, thumbs, shadeL, shadeR, range, head, hStart, hEnd);
    const timeLbl = el("span", { class: "count gtl-time" });
    const playBtn = btn("play", null, () => toggle(), "icon");
    playBtn.title = L({ zh: "播放／暫停（空白鍵）", en: "Play / pause (Space)" });

    const mk = (cls, extra) => el("input", { type: "text", class: cls, inputmode: "decimal", autocomplete: "off", ...extra });
    const inStart = mk("gtl-in"), inLen = mk("gtl-in"), inEnd = mk("gtl-in");
    const info = el("div", { class: "gtl-info" });

    // ---------------------------------------------------------------- range

    const clampT = v => Math.max(0, Math.min(st.dur, v));
    /** Sets the range; the part that is not given keeps its place. Returns nothing, redraws everything. */
    const setRange = (s, e) => {
      s = Math.max(0, Math.min(st.dur - GIF_MIN_LEN, s));
      e = Math.max(s + GIF_MIN_LEN, Math.min(st.dur, e));
      if (e - s > GIF_MAX_LEN) e = s + GIF_MAX_LEN;
      st.start = s; st.end = e;
      render();
    };
    const len = () => st.end - st.start;
    const pct = v => (st.dur ? v / st.dur * 100 : 0) + "%";

    const render = () => {
      range.style.left = hStart.style.left = pct(st.start);
      range.style.width = pct(len());
      hEnd.style.left = pct(st.end);
      shadeL.style.width = pct(st.start);
      shadeR.style.left = pct(st.end); shadeR.style.right = "0";
      for (const [h, v] of [[hStart, st.start], [hEnd, st.end]]) { h.setAttribute("aria-valuemin", 0); h.setAttribute("aria-valuemax", st.dur.toFixed(2)); h.setAttribute("aria-valuenow", v.toFixed(2)); }
      const put = (i, v) => { if (document.activeElement !== i) i.value = v; };
      put(inStart, fmtTime(st.start, 2)); put(inEnd, fmtTime(st.end, 2)); put(inLen, +len().toFixed(2));
      updateHead(); updateInfo();
    };
    const updateHead = () => {
      head.style.left = pct(video.currentTime || 0);
      timeLbl.textContent = fmtTime(video.currentTime || 0, 2) + " / " + fmtTime(st.dur, 2);
    };
    const outSize = () => {
      const w = Math.round(clampNum(opts.width, 16, 4000, 480)), h = st.vw ? Math.max(2, 2 * Math.round(w * st.vh / st.vw / 2)) : 0;
      return [w, h];
    };
    const updateInfo = () => {
      const [w, h] = outSize(), frames = Math.max(1, Math.round(len() * clampNum(opts.fps, 1, 50, 12)));
      // a rough guess: a GIF takes about 0.1 byte per pixel per frame; plain screens come out smaller, busy video bigger
      info.replaceChildren(
        el("div", {}, h ? w + " × " + h + " px" : w + " px"),
        el("div", {}, frames + L({ zh: " 幀", en: " frames" }) + (h ? "  ≈ " + fmtSize(w * h * frames * 0.1) : "")));
    };

    const seek = t => { video.currentTime = clampT(t); updateHead(); };
    const toggle = () => {
      if (!st.file) return;
      if (video.paused) {
        if (video.currentTime < st.start || video.currentTime >= st.end - 0.02) video.currentTime = st.start;
        video.play().catch(() => {});
      } else video.pause();
    };
    const step = d => { video.pause(); seek(video.currentTime + d); };
    const setStart = () => {
      const t = video.currentTime, l = len();
      setRange(t, t >= st.end - GIF_MIN_LEN ? t + l : st.end);
    };
    const setEnd = () => {
      const t = video.currentTime, l = len();
      if (t - st.start < GIF_MIN_LEN) setRange(t - l, t); else setRange(t - st.start > GIF_MAX_LEN ? t - GIF_MAX_LEN : st.start, t);
    };

    // loop the chosen part while playing
    const tick = () => {
      raf = 0;
      if (!video.paused && !video.ended) {
        if (video.currentTime >= st.end - 0.01) video.currentTime = st.start;
        raf = requestAnimationFrame(tick);
      }
      updateHead();
    };
    video.onplay = () => { playBtn.replaceChildren(icon("pause")); if (!raf) raf = requestAnimationFrame(tick); };
    video.onpause = () => { playBtn.replaceChildren(icon("play")); updateHead(); };
    video.onended = () => { video.currentTime = st.start; video.play().catch(() => {}); };
    video.onseeked = video.ontimeupdate = updateHead;
    video.onclick = () => toggle();
    video.onseeking = () => { lastMT = null; };
    const trackFrames = () => {  // the video's frame length, measured from frames shown one after the other while playing
      if (!video.requestVideoFrameCallback) return;
      const cb = (now, md) => {
        if (!video.paused && lastMT != null && md.presentedFrames === lastPF + 1) { const d = md.mediaTime - lastMT; if (d > 0.004 && d < 0.2) frameDt = frameDt == null ? d : Math.min(frameDt, d); }
        lastMT = md.mediaTime; lastPF = md.presentedFrames;
        video.requestVideoFrameCallback(cb);
      };
      video.requestVideoFrameCallback(cb);
    };
    trackFrames();

    // ---------------------------------------------------------------- dragging

    const timeAt = e => { const r = tl.getBoundingClientRect(); return clampT((e.clientX - r.left) / r.width * st.dur); };
    const drag = (target, onMove, onDown) => {
      target.addEventListener("pointerdown", e => {
        if (!st.file || (e.button != null && e.button > 0)) return;
        e.preventDefault(); e.stopPropagation();
        target.setPointerCapture(e.pointerId);
        const was = !video.paused;
        video.pause();
        onDown && onDown(e);
        onMove(e);
        const move = ev => onMove(ev);
        const up = () => { target.removeEventListener("pointermove", move); target.removeEventListener("pointerup", up); target.removeEventListener("pointercancel", up); if (was) toggle(); };
        target.addEventListener("pointermove", move); target.addEventListener("pointerup", up); target.addEventListener("pointercancel", up);
      });
    };
    drag(tl, e => seek(timeAt(e)));
    drag(hStart, e => {
      const t = Math.min(timeAt(e), st.end - GIF_MIN_LEN);
      st.start = Math.max(t, st.end - GIF_MAX_LEN); setRange(st.start, st.end); seek(st.start);
    });
    drag(hEnd, e => {
      const t = Math.max(timeAt(e), st.start + GIF_MIN_LEN);
      st.end = Math.min(t, st.start + GIF_MAX_LEN); setRange(st.start, st.end); seek(st.end);
    });
    // the handles also work from the keyboard
    for (const [h, which] of [[hStart, "s"], [hEnd, "e"]]) h.addEventListener("keydown", e => {
      const d = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
      if (!d) return;
      e.preventDefault(); e.stopPropagation();
      const k = d * (e.shiftKey ? 1 : 1 / 30);
      if (which === "s") { setRange(st.start + k, st.end); seek(st.start); } else { setRange(st.start, st.end + k); seek(st.end); }
    });

    // ---------------------------------------------------------------- inputs

    const bind = (i, apply) => {
      i.addEventListener("input", () => { const v = apply(i.value); if (v) { v(); } });
      i.addEventListener("keydown", e => { if (e.key === "Enter") i.blur(); e.stopPropagation(); });
      i.addEventListener("blur", render);
    };
    bind(inStart, v => { const s = parseTime(v); return isFinite(s) && v.trim() ? () => setRange(s, s + len()) : null; });
    bind(inLen, v => { const l = parseFloat(String(v).replace(",", ".")); return isFinite(l) && l > 0 ? () => setRange(st.start, st.start + l) : null; });
    bind(inEnd, v => { const e = parseTime(v); return isFinite(e) && v.trim() ? () => setRange(st.start, e) : null; });

    // ---------------------------------------------------------------- thumbnails

    const makeThumbs = async () => {
      const my = ++thumbGen, W = Math.max(200, Math.round(tl.clientWidth || 600)), H = 56;
      thumbs.width = W; thumbs.height = H;
      const g = thumbs.getContext("2d");
      g.fillStyle = "#1d1b18"; g.fillRect(0, 0, W, H);
      if (!st.vw) return;
      const tv = el("video", { preload: "auto", muted: true, playsinline: true });
      tv.muted = true;
      const n = Math.max(4, Math.round(W / (H * st.vw / st.vh))), sw = W / n;
      await new Promise(r => { tv.onloadeddata = r; tv.onerror = r; tv.src = video.currentSrc || video.src; });
      for (let i = 0; i < n && my === thumbGen; i++) {
        await new Promise(r => { tv.onseeked = r; tv.onerror = r; tv.currentTime = Math.min(st.dur - 0.05, (i + 0.5) * st.dur / n); setTimeout(r, 4000); });
        if (my !== thumbGen || !tv.videoWidth) break;
        const k = Math.max(sw / tv.videoWidth, H / tv.videoHeight), dw = tv.videoWidth * k, dh = tv.videoHeight * k;
        g.save(); g.beginPath(); g.rect(i * sw, 0, sw, H); g.clip();
        g.drawImage(tv, i * sw + (sw - dw) / 2, (H - dh) / 2, dw, dh);
        g.restore();
      }
      tv.removeAttribute("src"); tv.load();
    };

    // ---------------------------------------------------------------- loading

    const onMeta = () => {
      st.dur = video.duration || 0; st.vw = video.videoWidth; st.vh = video.videoHeight;
      const l = Math.min(5, st.dur);
      setRange(0, l);
      seek(0);
      makeThumbs();
    };
    const load = async fs => {
      const f = fs.find(x => accepts(VIDEO, x));
      if (!f) return;
      st.file = f; viaServer = false; frameDt = null; lastMT = null; results.innerHTML = "";
      if (url) URL.revokeObjectURL(url);
      url = URL.createObjectURL(f);
      video.pause();
      draw();
      video.onerror = async () => {
        video.onerror = null;
        // a kind of video the browser cannot play: the local server makes a small copy to look at; the GIF comes from the original
        if (!LOCAL || !CAPS.ffmpeg) return toast(L({ zh: "瀏覽器播不了這種影片（本機版可以）", en: "The browser cannot play this video (the local version can)" }), 5000);
        toast(L({ zh: "這種影片要先轉一下才能播放…", en: "Preparing this video for playback…" }), 60000);
        try {
          const [o] = await serverTool("video.proxy", [f], {}, () => {});
          viaServer = true;
          video.src = API.fileUrl(o.id);
          toast(L({ zh: "可以播放了", en: "Ready" }));
        } catch (e) { toast(e.message, 5000); }
      };
      video.onloadedmetadata = onMeta;
      video.src = url;
    };

    const make = async () => {
      if (!st.file) return;
      makeBtn.disabled = true;
      results.innerHTML = "";
      prog.set(0, t("running"));
      try {
        const outs = await serverTool("gif.video", [st.file], { start: +st.start.toFixed(3), duration: +len().toFixed(3), fps: opts.fps, width: opts.width }, (p, label) => prog.set(p, label));
        showResults(results, outs, 0);
        results.scrollIntoView({ behavior: REDUCED ? "auto" : "smooth", block: "nearest" });
        prog.set(1, t("done"));
        setTimeout(() => prog.hide(), 900);
      } catch (e) {
        prog.hide();
        results.append(el("div", { class: "error" }, String(e.message || e)));
      }
      makeBtn.disabled = false;
    };
    const makeBtn = btn("sparkle", L({ zh: "做 GIF", en: "Make GIF" }), make, "primary big");

    const field = (label, input, unit) => el("div", { class: "opt" }, el("label", {}, label), el("div", { class: "inp" }, input, unit ? el("span", { class: "unit" }, unit) : null));
    const draw = () => {
      work.innerHTML = "";
      if (!st.file) { work.append(dropStage({ accept: VIDEO, multiple: false, onFiles: load, iconName: "film" })); return; }
      work.append(el("div", { class: "split2" },
        el("div", { class: "main-col" },
          el("div", { class: "bar" }, el("span", { class: "fileline", title: st.file.name }, icon("film", 16), st.file.name), el("span", { class: "grow" }), timeLbl),
          video,
          el("div", { class: "gtl-wrap" }, tl),
          el("div", { class: "gtl-bar" },
            playBtn,
            btn("chevLeft", L({ zh: "上一幀", en: "Previous frame" }), () => step(-(frameDt || 1 / 30)), "ghost small"),
            btn("chevRight", L({ zh: "下一幀", en: "Next frame" }), () => step(frameDt || 1 / 30), "ghost small"),
            el("span", { class: "grow" }),
            el("button", { class: "btn ghost small", onclick: setStart, title: L({ zh: "把開始設在目前位置", en: "Start at the playhead" }) }, el("kbd", {}, "I"), el("span", {}, L({ zh: "設為開始", en: "Set start" }))),
            el("button", { class: "btn ghost small", onclick: setEnd, title: L({ zh: "把結束設在目前位置", en: "End at the playhead" }) }, el("kbd", {}, "O"), el("span", {}, L({ zh: "設為結束", en: "Set end" })))),
          el("div", { class: "gtl-fields" },
            field(L({ zh: "開始", en: "Start" }), inStart),
            field(L({ zh: "長度", en: "Length" }), inLen, "s"),
            field(L({ zh: "結束", en: "End" }), inEnd)),
          results),
        el("div", { class: "side note-paper" },
          el("div", { class: "side-title" }, icon("sliders", 16), t("options")),
          optionsPanel([
            { key: "fps", type: "number", label: { zh: "幀率", en: "Frame rate" }, min: 1, max: 50, unit: "fps" },
            { key: "width", type: "number", label: { zh: "寬度", en: "Width" }, min: 16, max: 4000, unit: "px" },
          ], opts, () => { Prefs.set(tool.id, opts); updateInfo(); }),
          info,
          btn("folder", t("change"), async () => load(await pickFiles(VIDEO, false)), "ghost"),
          makeBtn, prog)));
      render();
    };

    const onKey = e => {
      if (!body.isConnected || !st.file || e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = e.target.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      const k = e.key.toLowerCase();
      if (k === "i") setStart();
      else if (k === "o") setEnd();
      else if (k === " " && tag !== "BUTTON") toggle();
      else if (e.key === "ArrowLeft") step(e.shiftKey ? -1 : -(frameDt || 1 / 30));
      else if (e.key === "ArrowRight") step(e.shiftKey ? 1 : frameDt || 1 / 30);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    const onResize = () => { if (st.file && body.isConnected && st.vw) makeThumbs(); };
    window.addEventListener("resize", onResize);

    body.append(work);
    setPageDrop(VIDEO, load);
    draw();
    if (incoming) load(incoming);
    return () => {
      video.pause(); thumbGen++; cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKey); window.removeEventListener("resize", onResize);
      if (url) URL.revokeObjectURL(url);
    };
  };
}
M("gifvideo").mount = gifClipper(M("gifvideo"));
