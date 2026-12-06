// The settings page. It is a list of sections (SETTINGS_SECTIONS); other files may push their own.
// Built in: language, the font pair, and (local version only) optional components such as speech recognition,
// each installed into its own environment by yatb.py or taken from a Python the user already has.

const SETTINGS_STATE = { changed: false };

function renderComponents() {
  if (typeof CAPS !== "undefined" && CAPS && CAPS.remote)   // opened from another device: installing runs programs on the host
    return el("p", { class: "setnote" }, L({ zh: "這台裝置是透過網路連進來的；安裝或移除元件只能在執行 yatb 的那台電腦上做。", en: "This device is connected over the network; components can be installed or removed only on the computer running yatb." }));
  const rows = new Map();   // component id -> {box, parts...}
  const list = el("div", { class: "setlist" });
  const toolsBox = el("div", { class: "settools" });
  const root = el("div", {}, list, toolsBox);
  let timer = 0, tries = 0;

  const post = async (path, body) => { try { await API.post(path, body); SETTINGS_STATE.changed = true; } catch (e) { toast(e.message, 5000); } tick(); };

  const makeRow = c => {
    const status = el("div", { class: "setstatus" });
    const act = el("div", { class: "setact" });
    const prog = progressBar(), log = el("pre", { class: "setlog" });
    const path = el("input", { type: "text", spellcheck: "false", placeholder: L({ zh: "自己的 Python，例如 ~/.venvs/whisper/bin/python", en: "Your own Python, e.g. ~/.venvs/whisper/bin/python" }) });
    const useBtn = btn("check", L({ zh: "使用", en: "Use" }), () => post("/api/ai/python", { id: c.id, path: path.value }), "ghost small");
    const box = el("div", { class: "setrow" },
      el("div", { class: "sethead" }, el("b", {}, L(c.title)), el("span", { class: "setnote" }, L(c.note))),
      status, act, prog, log,
      el("div", { class: "setpy" }, path, useBtn));
    const r = { box, status, act, prog, log, path, job: null, c };
    rows.set(c.id, r);
    list.append(box);
    return r;
  };

  const paint = (c, jobState) => {
    const r = rows.get(c.id) || makeRow(c);
    if (document.activeElement !== r.path) r.path.value = c.customPath || "";
    const busy = !!c.job;
    const sz = c.installed && !c.custom ? " · " + fmtSize(c.size) + (c.modelSize ? L({ zh: "（模型 ", en: " (models " }) + fmtSize(c.modelSize) + "）" : "") : "";
    r.status.textContent = busy ? L({ zh: "安裝中…", en: "Installing…" })
      : c.installed ? (c.custom ? L({ zh: "已設定：使用自己的 Python", en: "Ready: using your own Python" }) : L({ zh: "已安裝", en: "Installed" }) + sz)
        : L({ zh: "未安裝", en: "Not installed" });
    r.status.className = "setstatus " + (c.installed && !busy ? "ok" : "");
    r.act.replaceChildren();
    if (busy) r.act.append(btn("x", L({ zh: "取消", en: "Cancel" }), () => post("/api/cancel", { job: c.job }), "ghost small"));
    else if (c.installed && !c.custom) r.act.append(btn("trash", L({ zh: "移除", en: "Remove" }), () => { if (confirm(L({ zh: "移除這個元件和它的模型？", en: "Remove this component and its models?" }))) post("/api/ai/remove", { id: c.id }); }, "ghost small"));
    else if (!c.installed) r.act.append(btn("download", L({ zh: "安裝", en: "Install" }), () => post("/api/ai/install", { id: c.id }), "primary small"));
    if (c.custom) r.act.append(btn("x", L({ zh: "不用自己的 Python", en: "Stop using it" }), () => post("/api/ai/python", { id: c.id, path: "" }), "ghost small"));
    r.path.parentElement.style.display = busy || (c.installed && !c.custom) ? "none" : "";
    if (busy && jobState) {
      r.prog.set(jobState.progress || 0, "");
      r.log.style.display = "";
      r.log.textContent = (jobState.log || []).slice(-8).join("\n");
    } else { r.prog.hide(); r.log.style.display = "none"; }
    if (jobState && jobState.state !== "running") r.log.style.display = "none";
  };

  const tick = async () => {
    clearTimeout(timer);
    if (!root.isConnected) { if (++tries < 40) timer = setTimeout(tick, 50); return; }   // not on the page yet (or left it): stop
    try {
      const s = await API.get("/api/ai/status");
      for (const c of s.components) {
        let js = null;
        if (c.job) { try { js = await API.get("/api/job/" + c.job); } catch (e) { /* gone */ } }
        const was = rows.get(c.id);
        if (was && was.c.job && !c.job) {   // an install just ended: say how it went
          try {
            const j = await API.get("/api/job/" + was.c.job);
            if (j.state === "error") toast(j.error, 8000);
          } catch (e) { /* ignore */ }
          SETTINGS_STATE.changed = true;
        }
        paint(c, js);
        rows.get(c.id).c = c;
      }
      toolsBox.replaceChildren(el("span", { class: "setnote" }, L({ zh: "系統程式：", en: "System programs: " })),
        ...Object.entries(s.tools).map(([k, v]) => el("span", { class: "settool " + (v ? "ok" : ""), title: v || "" }, icon(v ? "check" : "x", 13), k)));
    } catch (e) { /* server gone */ }
    timer = setTimeout(tick, rows.size && [...rows.values()].some(r => r.c.job) ? 1000 : 2500);
  };
  tick();
  return root;
}

/** After something was installed or removed: refresh what the page knows and redraw. */
async function afterSettings() {
  try { CAPS = await API.get("/api/caps"); } catch (e) { return; }
  if (SECTIONS[App.tab]) {
    App.drawToc();
    const tool = findTool(App.tab, App.tool[App.tab]);
    if (tool && (tool.needs || []).some(n => INSTALLABLE.includes(n))) App.open(App.tab);
  }
  else if (App.tab === "home") App.open("home");
}

// ---------------------------------------------------------------- language

function renderLanguage() {
  const seg = el("div", { class: "seg" }, [["zh", "中文"], ["en", "English"]].map(([v, lab]) =>
    el("button", { class: LANG === v ? "on" : "", onclick: () => { if (LANG !== v) { setLang(v); App.open("settings"); } } }, lab)));
  return el("div", {}, seg);
}

// ---------------------------------------------------------------- fonts

const FONT_SAMPLE = "The quick brown fox 0123456789 \u2014 \u5feb\u901f\u7684\u68d5\u8272\u72d0\u7406\u8df3\u904e\u61f6\u72d7\uff0c\u6c38\u5b57\u516b\u6cd5\u3002";

function renderFonts() {
  const sample = el("div", { class: "fontsample" }, FONT_SAMPLE);
  const slots = [
    { slot: "latin", label: { zh: "英文字型", en: "Latin font" }, def: { zh: "預設", en: "Default" } },
    { slot: "cjk", label: { zh: "中文字型", en: "Chinese font" }, def: { zh: "預設", en: "Default" } },
  ];
  const refresh = [];
  const paintSample = () => { sample.style.fontFamily = fontStack(); };

  const row = ({ slot, label, def }) => {
    const st = () => FontPair.state[slot];
    const input = el("input", { type: "text", spellcheck: "false", placeholder: L(def), "data-slot": slot });
    const note = el("span", { class: "fontnote" });
    const tag = el("span", { class: "tag" }, L({ zh: "上傳", en: "file" }));
    const acts = el("div", { class: "setact" });
    let timer = 0;
    const paint = () => {
      const s = st();
      if (document.activeElement !== input) input.value = s.name;
      input.disabled = s.file;
      tag.style.display = s.file ? "" : "none";
      const bad = s.name && !s.file && !fontAvailable(s.name, slot);
      note.textContent = bad ? L({ zh: "這台裝置找不到這個字型", en: "Not found on this device" }) : "";
      acts.replaceChildren(...[
        window.queryLocalFonts ? btn("folder", L({ zh: "這台電腦的字型…", en: "Fonts on this computer…" }), () => pickLocal(slot, () => paintAll()), "ghost small") : null,
        btn("upload", L({ zh: "上傳字型檔…", en: "Upload a font file…" }), async () => {
          const [f] = await pickFiles(".ttf,.otf,.ttc,.woff,.woff2", false);
          if (!f) return;
          try { await FontPair.setFile(slot, f); } catch (e) { toast(L({ zh: "這個字型檔打不開", en: "Cannot read this font file" }), 4000); }
          paintAll();
        }, "ghost small"),
        s.name ? btn("x", L({ zh: "改回預設", en: "Reset" }), async () => { await FontPair.setName(slot, ""); paintAll(); }, "ghost small") : null].filter(Boolean));
    };
    input.oninput = () => {
      clearTimeout(timer);
      timer = setTimeout(async () => { await FontPair.setName(slot, input.value); paint(); paintSample(); }, 250);
    };
    input.onchange = () => { clearTimeout(timer); FontPair.setName(slot, input.value).then(() => { paint(); paintSample(); }); };
    refresh.push(paint);
    paint();
    return el("div", { class: "fontslot" },
      el("label", {}, L(label)),
      el("div", { class: "fontline" }, input, tag),
      note, acts);
  };
  const paintAll = () => { refresh.forEach(f => f()); paintSample(); };
  paintSample();
  fontsReady().then(paintAll);
  return el("div", { class: "fontset" }, slots.map(row), sample);
}

/** A list of the fonts installed on this computer (the browser asks permission first). */
async function pickLocal(slot, done) {
  let fams;
  try { fams = await localFontFamilies(); }
  catch (e) { return toast(L({ zh: "沒有取得權限，可以直接輸入字型名稱", en: "Permission was not given. You can type the font name instead." }), 5000); }
  const filter = el("input", { type: "text", spellcheck: "false", placeholder: L({ zh: "搜尋…", en: "Search…" }) });
  const list = el("div", { class: "fontpick" });
  const d = modal(el("h3", {}, L(slot === "cjk" ? { zh: "中文字型", en: "Chinese font" } : { zh: "英文字型", en: "Latin font" })), filter, list);
  d.classList.add("fontdlg");
  const draw = () => {
    const q = filter.value.trim().toLowerCase();
    const shown = fams.filter(f => f.toLowerCase().includes(q));
    list.replaceChildren(...shown.slice(0, 200).map(f => el("button", { style: { fontFamily: '"' + f.replace(/"/g, "") + '", sans-serif' }, onclick: async () => {
      await FontPair.setName(slot, f); d.close(); done();
    } }, f)));
    if (!shown.length) list.append(el("div", { class: "setnote" }, L({ zh: "沒有符合的字型", en: "No match" })));
  };
  filter.oninput = draw;
  draw();
  filter.focus();
}

// ---------------------------------------------------------------- the page

const SETTINGS_SECTIONS = [
  { id: "language", title: { zh: "語言", en: "Language" }, web: true, render: renderLanguage },
  { id: "fonts", title: { zh: "字型", en: "Fonts" }, web: true, render: renderFonts },
  { id: "stickers", title: { zh: "我的貼圖", en: "My stickers" }, web: true, render: () => stickerSettingsSection() },
  { id: "components", title: { zh: "元件", en: "Components" }, web: false, render: renderComponents },
];

function settingsPage() {
  const root = $("#tab-settings");
  document.title = L({ zh: "設定", en: "Settings" }) + " \u00b7 Yet Another Toolbox";
  const secs = SETTINGS_SECTIONS.filter(x => x.web || LOCAL).map(x => {
    let body;
    try { body = x.render(); } catch (e) { body = el("div", { class: "error" }, String(e.message || e)); }
    return el("section", { class: "setsec", id: "set-" + x.id }, el("h3", {}, L(x.title)), body);
  });
  root.replaceChildren(el("div", { class: "setpage" },
    el("h2", { class: "setpage-title" }, icon("sliders", 26), el("span", {}, L({ zh: "設定", en: "Settings" }))),
    secs));
  return () => {
    if (SETTINGS_STATE.changed) { SETTINGS_STATE.changed = false; afterSettings(); }
  };
}

document.addEventListener("DOMContentLoaded", () => {
  const b = $("#settings");
  if (!b) return;
  b.append(icon("gear", 19));
  // the gear opens the page; pressed again (or Esc) it goes back to where we were
  const leave = () => App.open(App.before && App.before !== "settings" ? App.before : "home");
  b.onclick = () => { if (App.tab === "settings") leave(); else App.open("settings"); };
  document.addEventListener("keydown", e => {
    if (e.key !== "Escape" || App.tab !== "settings" || document.querySelector("dialog[open]")) return;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    leave();
  });
});
