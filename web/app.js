// Page setup: tabs, tool lists, language switch.

const PAGES = { pdf: PDF_TOOLS, media: MEDIA_TOOLS };
const current = { pdf: PDF_TOOLS[0].id, media: MEDIA_TOOLS[0].id };
let editorReady = false;

function showTab(tab) {
  localStorage.setItem("yatb.tab", tab);
  document.querySelectorAll("#tabs button").forEach(b => b.classList.toggle("active", b.dataset.tab === tab));
  document.querySelectorAll(".tab").forEach(s => s.classList.toggle("active", s.id === "tab-" + tab));
  if (tab === "editor" && !editorReady) { editorInit($("#tab-editor")); applyI18n($("#tab-editor")); editorReady = true; }
  if (tab === "editor") ED.dirty = true;
  else renderPage(tab);
}

function renderPage(tab) {
  const sec = $("#tab-" + tab), list = sec.querySelector(".toollist"), body = sec.querySelector(".toolbody");
  list.innerHTML = "";
  for (const tool of PAGES[tab]) {
    if (tool.group) list.append(el("h4", {}, t(tool.group)));
    list.append(el("button", { class: tool.id === current[tab] ? "active" : "", onclick: () => { current[tab] = tool.id; renderPage(tab); } }, L(tool.title)));
  }
  renderTool(PAGES[tab].find(x => x.id === current[tab]), body);
}

function setLang(lang) {
  LANG = lang;
  localStorage.setItem("yatb.lang", lang);
  document.documentElement.lang = lang === "zh" ? "zh-Hant" : "en";
  $("#lang").textContent = lang === "zh" ? "English" : "中文";
  applyI18n();
  const tab = localStorage.getItem("yatb.tab") || "pdf";
  if (tab !== "editor") renderPage(tab);
  if (editorReady) edRenderSide();
}

document.querySelectorAll("#tabs button").forEach(b => b.onclick = () => showTab(b.dataset.tab));
$("#lang").onclick = () => setLang(LANG === "zh" ? "en" : "zh");
$("#quit").onclick = async () => {
  try { await API.post("/api/quit"); } catch (e) { /* already gone */ }
  document.body.innerHTML = "";
  document.body.append(el("p", { style: "padding: 40px; text-align: center" }, t("quit.done")));
};
window.addEventListener("dragover", e => e.preventDefault());
window.addEventListener("drop", e => e.preventDefault());

API.get("/api/caps").then(c => { CAPS = c; const tab = localStorage.getItem("yatb.tab") || "pdf"; if (tab !== "editor") renderPage(tab); }).catch(() => {});
setLang(LANG);
showTab(localStorage.getItem("yatb.tab") || "pdf");
