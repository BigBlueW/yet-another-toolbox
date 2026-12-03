// Settings panel (local version): optional components such as speech recognition. Each one is installed into
// its own environment by yatb.py, or taken from a Python the user already has.

function openSettings() {
  if (!LOCAL || document.querySelector("dialog.settings")) return;
  const rows = new Map();   // component id -> {box, parts...}
  const list = el("div", { class: "setlist" });
  const toolsBox = el("div", { class: "settools" });
  let alive = true, changed = false, timer = 0;
  const comp = el("div");
  const d = modal(el("h3", {}, icon("sliders", 22), el("span", {}, L({ zh: "設定", en: "Settings" }))), list, toolsBox, comp);
  d.classList.add("settings");
  const close = () => {
    alive = false; clearTimeout(timer);
    if (changed) afterSettings();
  };
  d.addEventListener("close", close);

  const post = async (path, body) => { try { await API.post(path, body); changed = true; } catch (e) { toast(e.message, 5000); } tick(); };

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
    if (!alive) return;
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
          changed = true;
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

document.addEventListener("DOMContentLoaded", () => {
  const b = $("#settings");
  if (!b) return;
  if (!LOCAL) { b.style.display = "none"; return; }
  b.append(icon("gear", 19));
  b.onclick = () => openSettings();
});
