// Send files between two devices: one side gets a 6-digit code, the other types it (or scans the QR code),
// then the files go straight from one browser to the other (WebRTC). There is no server of ours in between:
// the two pages only find each other through public relays (Trystero), and that talk is encrypted with a key made from the code.

const XF_APP = "yatb-transfer-v1";
/** Two ways to find each other; both are tried at once and the one that answers first is kept. */
const XF_STRATEGIES = ["nostr", "torrent"];
/** Public STUN servers only (they just tell a browser its own address); no relay server for the data. */
const XF_ICE = [{ urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] }, { urls: "stun:stun.cloudflare.com:3478" }];
const XF_TTL = 10 * 60 * 1000;          // a code works for 10 minutes, and for one device only
const XF_JOIN_WAIT = 45000;             // how long the receiving side looks for the code
const XF_MAX_FILE = 2 * 1024 ** 3;      // the receiver keeps a file in memory
const XF_ASK_HOST = true;               // the code's owner must allow the device that typed it
const XF_PAGES = "https://bigbluew.github.io/yet-another-toolbox/";
const XF_MAX_TEXT = 200000;             // characters in one text message (longer: send it as a file)

const XF_TOOL = ({ id: "transfer", icon: "send", accept: "", title: { zh: "裝置互傳", en: "Send to device" },
  brief: { zh: "用 6 位數代碼，把檔案或文字傳到另一台裝置", en: "Send files or text to another device with a 6-digit code" },
  desc: { zh: "跨裝置連線傳輸。", en: "Send files between devices." } });
// sits with the other "any file" tools, before the Documents group (markdown.js loads first)
{ const i = GENERAL_TOOLS.findIndex((t, k) => k > 0 && t.group); GENERAL_TOOLS.splice(i < 0 ? GENERAL_TOOLS.length : i, 0, XF_TOOL); }

// ---------------------------------------------------------------- small helpers

const xfT = (zh, en) => L({ zh, en });

const xfSha = async s => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, "0")).join("");

/** The room and the key both come from the code (different salts), so the code itself never goes out. */
async function xfKeys(code) {
  return { roomId: "r" + (await xfSha("yatb-transfer/room/v1/" + code)).slice(0, 40), password: await xfSha("yatb-transfer/key/v1/" + code) };
}

function xfNewCode() {
  const a = new Uint32Array(1);
  do crypto.getRandomValues(a); while (a[0] >= 4294000000);   // no bias
  return String(a[0] % 1000000).padStart(6, "0");
}

/** "Chrome · Windows" from a user-agent string. */
function xfDevice(ua) {
  ua = String(ua || "");
  const br = /Edg\//.test(ua) ? "Edge" : /OPR\/|Opera/.test(ua) ? "Opera" : /Firefox\/|FxiOS/.test(ua) ? "Firefox" : /SamsungBrowser/.test(ua) ? "Samsung Internet"
    : /Chrome\/|CriOS/.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : xfT("瀏覽器", "Browser");
  const os = /Windows/.test(ua) ? "Windows" : /Android/.test(ua) ? "Android" : /iPhone|iPad|iPod/.test(ua) ? "iOS" : /CrOS/.test(ua) ? "ChromeOS"
    : /Mac OS X|Macintosh/.test(ua) ? "macOS" : /Linux|X11/.test(ua) ? "Linux" : "";
  return os ? br + " · " + os : br;
}

const xfSafeName = n => String(n || "file").replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").replace(/^\.+/, "_").slice(0, 200) || "file";

/** The address the other device should open (the local version is only reachable from this computer, so it points at the web version). */
function xfLink(code) {
  const base = LOCAL ? XF_PAGES : location.origin + location.pathname;
  return base + "#general/transfer?c=" + code;
}

function xfQr(text) {
  const q = qrcode(0, "M");
  q.addData(text);
  q.make();
  const n = q.getModuleCount(), m = 3;
  let d = "";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x + m} ${y + m}h1v1h-1z`;
  const s = n + 2 * m;
  const span = el("span", { class: "xf-qr", role: "img", "aria-label": "QR code" });
  span.innerHTML = `<svg viewBox="0 0 ${s} ${s}" shape-rendering="crispEdges"><rect width="${s}" height="${s}" fill="#fffdf7"/><path d="${d}" fill="#25221d"/></svg>`;
  return span;
}

// ---------------------------------------------------------------- the connection (one at a time; it stays while you look at other tools)

/**
 * S: null (nothing yet) or
 * {role: "host"|"join", code, phase: waiting|joining|pending|live|ended|failed|expired, error, peer: {R, id}, peerUA,
 *  out: [{id, file, batch, idx, state, p}], inb: [{id, state, files: [{idx, name, size, type, state, p, blob, open}]}],
 *  outText: [{id, text, state: queued|sent}], inText: [{id, text}], rooms: {name: R}}
 * A file may carry open: "markdown" (sent from the Markdown editor): the receiver opens it there when it arrives.
 */
let XF = null;
let XF_BOOT = null;      // a code from the address (QR code), waiting for the tool to open
let XF_UI = null;        // the open tool's page, if any

const xfChanged = () => XF_UI && XF_UI.draw();

function xfPhaseSet(s, phase, error) {
  if (s !== XF) return;
  s.phase = phase;
  s.error = error || null;
  if (phase === "failed" || phase === "expired" || phase === "ended") xfClose(s, false);
  xfChanged();
}

/** Leaves the relays and the connection; the files already received stay. */
function xfClose(s, tellPeer) {
  clearTimeout(s.timer); clearTimeout(s.joinTimer);
  if (tellPeer && s.peer) { try { s.peer.R.ctl.send({ t: "bye" }, { target: s.peer.id }); } catch (e) { /* gone already */ } }
  s.ac.abort();
  const rooms = Object.values(s.rooms);
  s.rooms = {};
  setTimeout(() => rooms.forEach(R => R.room.leave().catch(() => {})), tellPeer ? 400 : 0);
}

function xfStart(role, code, files, text) {
  if (XF) xfClose(XF, true);
  const s = XF = { role, code, phase: role === "host" ? "waiting" : "joining", error: null, peer: null, peerUA: "", out: [], inb: [], outText: [], inText: [], rooms: {}, ac: new AbortController(), chain: Promise.resolve(), expires: Date.now() + XF_TTL };
  if (files) xfAdd(files);
  if (text) xfAddText(text);
  if (role === "host") s.timer = setTimeout(() => { if (s.phase === "waiting" || s.phase === "pending") xfPhaseSet(s, "expired"); }, XF_TTL);
  else s.joinTimer = setTimeout(() => { if (s.phase === "joining") xfPhaseSet(s, "failed", xfT("找不到這個代碼，或代碼已過期", "Code not found, or it has expired")); }, XF_JOIN_WAIT);
  xfChanged();
  xfOpenRooms(s).catch(e => xfPhaseSet(s, "failed", xfT("無法開始連線：", "Cannot start: ") + (e.message || e)));
  return s;
}

async function xfOpenRooms(s) {
  if (!window.Trystero || !crypto.subtle) throw new Error(xfT("這個瀏覽器不支援", "Not supported by this browser"));
  const { roomId, password } = await xfKeys(s.code);
  if (s !== XF) return;
  for (const name of XF_STRATEGIES) {
    try {
      const room = Trystero[name]({ appId: XF_APP, password, maxUsers: 2, maxReceiveBytes: XF_MAX_FILE + 1024 * 1024, rtcConfig: { iceServers: XF_ICE } }, roomId);
      xfWire(s, { name, room, ctl: room.makeAction("ctl"), data: room.makeAction("file") });
    } catch (e) { console.warn("transfer:", name, e); }
  }
  if (!Object.keys(s.rooms).length) throw new Error(xfT("連不上中介伺服器", "Cannot reach the relays"));
}

function xfWire(s, R) {
  s.rooms[R.name] = R;
  const { room, ctl, data } = R;
  const mine = id => s.peer && s.peer.R === R && s.peer.id === id;
  room.onPeerJoin(({ peerId }) => { if (s.role === "join" && !s.peer) ctl.send({ t: "hello", ua: navigator.userAgent.slice(0, 300) }, { target: peerId }).catch(() => {}); });
  room.onPeerLeave(({ peerId }) => {
    if (mine(peerId) && s === XF && s.phase !== "ended" && s.phase !== "failed") {
      const open = s.out.some(i => i.state === "sending" || i.state === "offered") || s.inb.some(b => b.files.some(f => f.state === "receiving"));
      xfPhaseSet(s, open ? "failed" : "ended", open ? xfT("對方中斷了連線", "The other device disconnected") : xfT("對方已離開", "The other device left"));
    }
  });
  room.onError(err => {
    if (s !== XF) return;
    if (err.code === "peer-connect-failed" && (s.role === "join" ? !s.peer : mine(err.peerId))) {
      xfPhaseSet(s, "failed", xfT("連不上，可能是網路擋住了直接連線", "Cannot connect; the network may be blocking direct connections"));
    } else if (err.code === "room-full" && s.role === "join" && !s.peer) {
      xfPhaseSet(s, "failed", xfT("這個代碼已經有裝置在用了", "Another device is already using this code"));
    }
  });
  ctl.onMessage((m, ctx) => xfHandle(s, R, m, ctx.peerId));
  // the file bytes: only from the connected device, only for a batch that was accepted
  data.onReceive(ctx => mine(ctx.peerId) && s.phase === "live" && !!xfInFile(s, ctx.metadata, true));
  data.onReceiveProgress((p, ctx) => { const f = xfInFile(s, ctx.metadata); if (f && mine(ctx.peerId)) { const was = f.state; f.state = "receiving"; f.p = p; if (was !== f.state) xfChanged(); else f.refresh && f.refresh(); } });
  data.onMessage((bytes, ctx) => {
    const f = mine(ctx.peerId) && xfInFile(s, ctx.metadata, true);
    if (f) xfGot(s, f, new Blob([bytes], { type: f.type }));
  });
}

function xfInFile(s, meta, mustBeAccepted) {
  const b = meta && s.inb.find(x => x.id === meta.b);
  if (!b || (mustBeAccepted && b.state !== "accepted")) return null;
  const f = b.files[meta.i];
  return f && f.state !== "done" ? f : null;
}

function xfGot(s, f, blob) {
  if (blob.size !== f.size) { f.state = "failed"; }
  else { f.state = "done"; f.p = 1; f.blob = blob; }
  xfChanged();
  if (f.state === "done" && f.open === "markdown") blob.text().then(text => MarkdownEditor.openText(f.name, text));
}

function xfHandle(s, R, m, peerId) {
  if (s !== XF || !m || typeof m.t !== "string") return;
  const send = (msg, id) => R.ctl.send(msg, { target: id || peerId }).catch(() => {});
  const mine = s.peer && s.peer.R === R && s.peer.id === peerId;
  const keep = () => { for (const [n, o] of Object.entries(s.rooms)) if (o !== R) { o.room.leave().catch(() => {}); delete s.rooms[n]; } };
  switch (m.t) {
    case "hello":   // host: the first device to answer gets the code; later ones are told it is taken
      if (s.role !== "host") return;
      if (s.peer || s.phase !== "waiting") return send({ t: "busy" });
      s.peer = { R, id: peerId }; s.peerUA = String(m.ua || "").slice(0, 300);
      keep(); clearTimeout(s.timer);
      send({ t: "welcome", ua: navigator.userAgent.slice(0, 300) });
      if (XF_ASK_HOST) { s.phase = "pending"; xfChanged(); } else xfAllow(s);
      return;
    case "welcome":
      if (s.role !== "join" || s.peer || s.phase !== "joining") return;
      s.peer = { R, id: peerId }; s.peerUA = String(m.ua || "").slice(0, 300);
      keep(); clearTimeout(s.joinTimer);
      s.phase = "pending"; xfChanged();
      return;
    case "busy":
      if (s.role === "join" && !s.peer) xfPhaseSet(s, "failed", xfT("這個代碼已經有裝置在用了", "Another device is already using this code"));
      return;
    case "allow":
      if (s.role === "join" && mine && s.phase === "pending") { s.phase = "live"; xfChanged(); xfFlush(s); }
      return;
    case "deny":
      if (s.role === "join" && mine) xfPhaseSet(s, "failed", xfT("對方沒有允許連線", "The other device did not allow the connection"));
      return;
    case "bye":
      if (mine && s.phase !== "ended" && s.phase !== "failed") xfPhaseSet(s, "ended", xfT("對方已離開", "The other device left"));
      return;
  }
  if (!mine || s.phase !== "live") return;
  switch (m.t) {
    case "offer": {
      const files = (Array.isArray(m.files) ? m.files : []).slice(0, 500).map((f, idx) => ({ idx, name: xfSafeName(f.name), size: Math.max(0, +f.size || 0), type: String(f.type || "").slice(0, 100), state: "offered", p: 0,
        open: f.open === "markdown" && /\.(md|markdown)$/i.test(f.name || "") ? "markdown" : null }));
      if (files.some(f => f.size > XF_MAX_FILE)) return send({ t: "reject", b: m.b });
      s.inb.push({ id: String(m.b), state: "offered", files });
      return xfChanged();
    }
    case "accept": case "reject": {
      const items = s.out.filter(i => i.batch === m.b);
      if (m.t === "reject") { items.forEach(i => { i.state = "rejected"; }); return xfChanged(); }
      s.chain = s.chain.then(() => xfSendBatch(s, m.b));
      return;
    }
    case "text": {    // text goes as a message: no question asked, it is shown with a copy button
      if (typeof m.text !== "string" || !m.text || m.text.length > XF_MAX_TEXT || s.inText.some(x => x.id === m.id)) return;
      s.inText.push({ id: String(m.id).slice(0, 40), text: m.text });
      send({ t: "gotText", id: m.id });
      return xfChanged();
    }
    case "gotText": {
      const x = s.outText.find(i => i.id === m.id);
      if (x) { x.state = "sent"; xfChanged(); }
      return;
    }
    case "empty": {   // a file with nothing in it travels as a message
      const f = xfInFile(s, { b: m.b, i: m.i }, true);
      if (f && f.size === 0) xfGot(s, f, new Blob([], { type: f.type }));
      return;
    }
  }
}

/** The code's owner lets the device in. */
function xfAllow(s) {
  if (s !== XF || !s.peer) return;
  s.peer.R.ctl.send({ t: "allow" }, { target: s.peer.id }).catch(() => {});
  s.phase = "live"; xfChanged(); xfFlush(s);
}

function xfDeny(s) {
  if (s.peer) s.peer.R.ctl.send({ t: "deny" }, { target: s.peer.id }).catch(() => {});
  xfClose(s, false);
  XF = null; xfChanged();
}

/** Puts files in the "to send" list; the first time, this also creates the code. */
function xfAdd(files) {
  if (!XF || ["ended", "failed", "expired"].includes(XF.phase)) { if (XF) XF = null; return xfStart("host", xfNewCode(), files); }
  for (const f of files) XF.out.push({ id: uid(), file: f, batch: null, idx: 0, state: "queued", p: 0 });
  xfFlush(XF);
  xfChanged();
}

/** Puts text in the "to send" list (the first time, this also creates the code). */
function xfAddText(text) {
  text = String(text || "");
  if (!text.trim()) return;
  if (text.length > XF_MAX_TEXT) return toast(xfT("文字過長，請存成檔案再傳", "The text is too long; send it as a file"), 5000);
  if (!XF || ["ended", "failed", "expired"].includes(XF.phase)) { if (XF) XF = null; return xfStart("host", xfNewCode(), null, text); }
  XF.outText.push({ id: uid() + Date.now().toString(36), text, state: "queued" });
  xfFlush(XF);
  xfChanged();
}

/** Offers every file that has not been offered yet, and sends the waiting text. */
function xfFlush(s) {
  if (s !== XF || s.phase !== "live") return;
  for (const x of s.outText.filter(i => i.state === "queued")) {
    x.state = "sending";
    s.peer.R.ctl.send({ t: "text", id: x.id, text: x.text }, { target: s.peer.id }).catch(() => { x.state = "queued"; xfChanged(); });
  }
  const items = s.out.filter(i => i.batch === null);
  if (!items.length) return;
  const b = uid() + Date.now().toString(36);
  items.forEach((i, k) => { i.batch = b; i.idx = k; i.state = "offered"; });
  s.peer.R.ctl.send({ t: "offer", b, files: items.map(i => ({ name: i.file.name, size: i.file.size, type: i.file.type, ...(i.file.xfOpen ? { open: i.file.xfOpen } : {}) })) }, { target: s.peer.id }).catch(() => {});
  xfChanged();
}

/** The other side said yes: send the files of one batch, one after the other. */
async function xfSendBatch(s, b) {
  for (const it of s.out.filter(i => i.batch === b && i.state === "offered")) {
    if (s !== XF || s.phase !== "live") return;
    it.state = "sending"; it.p = 0; xfChanged();
    try {
      if (it.file.size === 0) await s.peer.R.ctl.send({ t: "empty", b, i: it.idx }, { target: s.peer.id });
      else await s.peer.R.data.send(it.file, { target: s.peer.id, metadata: { b, i: it.idx }, signal: s.ac.signal, onProgress: p => { it.p = p; it.refresh && it.refresh(); } });
      it.state = "done"; it.p = 1;
    } catch (e) {
      if (s !== XF) return;
      console.warn("transfer:", e);
      it.state = "failed";
      s.out.filter(i => i.batch === b && i.state === "offered").forEach(i => { i.state = "failed"; });
    }
    xfChanged();
  }
}

function xfAnswer(s, batch, yes) {
  s.peer.R.ctl.send({ t: yes ? "accept" : "reject", b: batch.id }, { target: s.peer.id }).catch(() => {});
  batch.state = yes ? "accepted" : "rejected";
  xfChanged();
}

function xfStatus(s) {
  const busy = s.out.some(i => i.state === "sending") || s.outText.some(i => i.state === "sending") || s.inb.some(b => b.files.some(f => f.state === "receiving" || (b.state === "accepted" && f.state === "offered")));
  const bad = s.out.some(i => i.state === "failed") || s.inb.some(b => b.files.some(f => f.state === "failed"));
  const done = (s.out.length || s.inb.length || s.outText.length || s.inText.length) && s.outText.every(i => i.state === "sent") && s.out.every(i => i.state === "done" || i.state === "rejected") && s.inb.every(b => b.state === "rejected" || b.files.every(f => f.state === "done"));
  const who = s.peerUA ? xfDevice(s.peerUA) : "";
  switch (s.phase) {
    case "waiting": return ["wait", xfT("等待另一台裝置輸入代碼", "Waiting for the other device to enter the code")];
    case "joining": return ["wait", xfT("連線中…", "Connecting…")];
    case "pending": return ["wait", s.role === "host" ? xfT("有裝置連上了：" + who, "A device connected: " + who) : xfT("等對方允許連線", "Waiting for the other device to allow it")];
    case "expired": return ["fail", xfT("代碼已過期", "The code has expired")];
    case "failed": return ["fail", s.error];
    case "ended": return ["end", s.error];
    default:
      if (bad) return ["fail", xfT("有檔案傳送失敗", "Some files failed")];
      if (busy) return ["go", xfT("傳送中", "Transferring")];
      if (done) return ["ok", xfT("完成", "Done")];
      return ["on", xfT("已連線：", "Connected: ") + who];
  }
}

// ---------------------------------------------------------------- the page

G("transfer").mount = (body, incoming) => {
  body.append(toolHead(G("transfer")));
  const root = el("div", { class: "xf" });
  body.append(root);
  const itemNodes = new Map();   // one row per file, kept while the page redraws, so a click is never lost

  // ---- rows
  const row = (f, side, parent) => {
    let n = itemNodes.get(f);
    if (n) return n;
    const sub = el("div", { class: "res-size" }), fill = el("div", { class: "xf-fill" }), bar = el("div", { class: "xf-bar" }, fill);
    const act = el("div", { class: "res-actions" });
    n = el("div", { class: "xf-row" }, icon("file", 22), el("div", { class: "res-info" }, el("div", { class: "res-name", title: side === "out" ? f.file.name : f.name }, side === "out" ? f.file.name : f.name), sub, bar), act);
    const size = side === "out" ? f.file.size : f.size;
    f.refresh = () => {
      const st = f.state, pct = Math.round((f.p || 0) * 100);
      const txt = side === "out"
        ? { queued: xfT("等待連線", "Waiting for a connection"), offered: xfT("等對方接受", "Waiting for the other side"), sending: pct + "%", done: xfT("已傳送", "Sent"), rejected: xfT("對方沒有接受", "Declined"), failed: xfT("失敗", "Failed") }[st]
        : { offered: parent && parent.state === "accepted" ? xfT("等待傳送", "Waiting") : "", receiving: pct + "%", done: xfT("已收到", "Received"), failed: xfT("失敗", "Failed") }[st];
      sub.textContent = [fmtSize(size), txt].filter(Boolean).join(" · ");
      bar.classList.toggle("show", st === "sending" || st === "receiving");
      fill.style.width = pct + "%";
      sub.classList.toggle("bad", st === "failed" || st === "rejected");
      act.replaceChildren();
      if (side === "out" && st === "queued") act.append(btn("x", null, () => { XF.out = XF.out.filter(x => x !== f); itemNodes.delete(f); xfChanged(); }, "icon"));
      if (side === "in" && st === "done" && /\.(md|markdown)$/i.test(f.name)) act.append(btn("markdown", xfT("編輯", "Edit"), async () => MarkdownEditor.openText(f.name, await f.blob.text()), "ghost small"));
      if (side === "in" && st === "done") act.append(btn("download", t("download"), () => saveBlob(f.blob, f.name), "primary small"));
    };
    f.refresh();
    itemNodes.set(f, n);
    return n;
  };

  // ---- text: what goes out (with its state) and what came in (with copy)
  const textOut = x => el("div", { class: "xf-text" }, el("div", { class: "xf-ttext" }, x.text),
    el("div", { class: "res-size" }, { queued: xfT("等待連線", "Waiting for a connection"), sending: xfT("傳送中…", "Sending…"), sent: xfT("已傳送", "Sent") }[x.state]));
  const textIn = x => {
    const one = x.text.trim(), link = /^https?:\/\/\S+$/i.test(one);
    return el("div", { class: "xf-text" }, el("div", { class: "xf-ttext" }, x.text),
      el("div", { class: "xf-tacts" },
        link ? el("a", { class: "btn ghost small", href: one, target: "_blank", rel: "noopener noreferrer" }, icon("external"), el("span", {}, xfT("開啟", "Open"))) : null,
        btn("copy", xfT("複製", "Copy"), () => navigator.clipboard.writeText(x.text).then(() => toast(xfT("已複製", "Copied")), () => toast(xfT("無法複製", "Cannot copy"))), "primary small")));
  };
  /** A box to type or paste text into; send() gets what is in it. */
  const textBox = (send, rows) => {
    const ta = el("textarea", { class: "xf-ta", rows: rows || 3, "aria-label": xfT("文字", "Text"),
      onkeydown: e => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); go(); } } });
    const go = () => { if (!ta.value.trim()) return ta.focus(); send(ta.value); ta.value = ""; };
    return el("div", { class: "xf-textbox" }, ta, el("div", { class: "xf-tacts" }, btn("send", xfT("傳送", "Send"), go, "primary small")));
  };

  const batchCard = b => {
    const total = b.files.reduce((a, f) => a + f.size, 0);
    const head = el("div", { class: "xf-bhead" }, el("span", { class: "count" }, b.files.length + xfT(" 個檔案 · ", b.files.length === 1 ? " file · " : " files · ") + fmtSize(total)), el("span", { class: "grow" }));
    if (b.state === "offered") head.append(btn("x", xfT("拒絕", "Decline"), () => xfAnswer(XF, b, false), "ghost small"), btn("download", xfT("接受", "Accept"), () => xfAnswer(XF, b, true), "primary small"));
    else if (b.state === "rejected") head.append(el("span", { class: "count" }, xfT("已拒絕", "Declined")));
    else if (b.files.length > 1 && b.files.every(f => f.state === "done") && total <= 500 * 1048576) head.append(btn("layers", xfT("打包下載 zip", "Download as zip"), async () => {
      const seen = new Map(), items = [];
      for (const f of b.files) {
        const k = (seen.get(f.name) || 0) + 1;
        seen.set(f.name, k);
        items.push({ name: k > 1 ? f.name.replace(/(\.[^.]*)?$/, " (" + k + ")$1") : f.name, bytes: await readBytes(f.blob) });
      }
      saveBlob(makeZip(items), "files.zip");
    }, "ghost small"));
    return el("div", { class: "xf-batch" }, head, b.files.map(f => row(f, "in", b)));
  };

  // ---- views
  const startView = () => {
    const stage = el("div", { class: "stage xf-stage", tabindex: 0, onclick: async () => { const fs = await pickFiles("", true); if (fs.length) xfAdd(fs); },
      onkeydown: e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.currentTarget.click(); } } },
      el("div", { class: "stage-inner" }, el("div", { class: "stage-icon" }, icon("upload", 44)),
        el("div", { class: "stage-title" }, xfT("傳檔案", "Send files")), el("div", { class: "stage-sub" }, t("drop.sub"))));
    const input = el("input", { type: "text", class: "xf-input", inputmode: "numeric", autocomplete: "off", maxlength: 7, placeholder: "000000", "aria-label": xfT("代碼", "Code"),
      oninput: () => { input.value = input.value.replace(/\D/g, "").slice(0, 6); if (input.value.length === 6) go(); },
      onkeydown: e => { if (e.key === "Enter") go(); } });
    const go = () => { if (/^\d{6}$/.test(input.value)) xfStart("join", input.value); else toast(xfT("代碼是 6 位數字", "The code is 6 digits")); };
    const box = el("div", { class: "xf-box xf-enter" }, el("div", { class: "xf-title" }, icon("download", 20), xfT("接收", "Receive")), input, btn(null, xfT("連線", "Connect"), go, "primary big"));
    return el("div", { class: "xf-start" }, stage, box);
  };

  const statusBar = s => {
    const [kind, text] = xfStatus(s);
    const dead = ["ended", "failed", "expired"].includes(s.phase);
    return el("div", { class: "xf-status " + kind }, el("span", { class: "xf-dot" }), el("span", { class: "xf-stext" }, text), el("span", { class: "grow" }),
      s.phase === "expired" && s.out.length ? btn("rotateCw", xfT("重新產生代碼", "New code"), () => xfStart("host", xfNewCode(), s.out.map(i => i.file)), "ghost small") : null,
      btn(dead ? "rotateCw" : "x", dead ? xfT("重新開始", "Start over") : s.phase === "live" ? xfT("中斷", "Disconnect") : xfT("取消", "Cancel"),
        () => { xfClose(s, true); XF = null; xfChanged(); }, "ghost small"));
  };

  let tick = null;
  const codePanel = s => {
    const left = el("span", { class: "count" });
    const upd = () => { const r = Math.max(0, Math.ceil((s.expires - Date.now()) / 1000)); left.textContent = Math.floor(r / 60) + ":" + String(r % 60).padStart(2, "0"); };
    upd();
    clearInterval(tick); tick = setInterval(() => { if (!root.isConnected || s !== XF || s.phase !== "waiting") return clearInterval(tick); upd(); }, 1000);
    const link = xfLink(s.code);
    return el("div", { class: "xf-codecard note-paper" },
      el("div", { class: "xf-codewrap" },
        el("div", {}, el("div", { class: "side-title" }, xfT("代碼", "Code")), el("div", { class: "xf-bigcode", "aria-label": s.code }, s.code.slice(0, 3) + " " + s.code.slice(3)),
          el("div", { class: "xf-codeactions" }, left, btn("copy", xfT("複製連結", "Copy link"), () => { navigator.clipboard.writeText(link).then(() => toast(xfT("已複製", "Copied")), () => toast(link, 8000)); }, "ghost small"))),
        xfQr(link)));
  };

  const allowCard = s => el("div", { class: "xf-allow" }, icon("shield", 22), el("div", { class: "grow" }, el("b", {}, xfDevice(s.peerUA)), el("div", { class: "count" }, xfT("要連上這台裝置", "wants to connect"))),
    btn(null, xfT("拒絕", "Deny"), () => xfDeny(s), "ghost"), btn(null, xfT("允許", "Allow"), () => xfAllow(s), "primary"));

  const sessionView = s => {
    const parts = [statusBar(s)];
    if (s.role === "host" && s.phase === "waiting") parts.push(codePanel(s));
    if (s.role === "host" && s.phase === "pending") parts.push(allowCard(s));
    const live = s.phase === "live", over = ["ended", "failed", "expired"].includes(s.phase);
    const outPanel = el("section", { class: "xf-panel" }, el("div", { class: "xf-ptitle" }, el("span", {}, xfT("要傳的內容", "To send")), el("span", { class: "grow" }),
      over ? null : btn("text", xfT("文字", "Text"), () => { showText = !showText; xfChanged(); }, "ghost small"),
      over ? null : btn("filePlus", t("add"), async () => { const fs = await pickFiles("", true); if (fs.length) xfAdd(fs); }, "ghost small")),
      showText && !over ? textBox(xfAddText, 3) : null,
      s.outText.map(textOut), s.out.map(i => row(i, "out")),
      s.out.length || s.outText.length ? null : el("div", { class: "xf-empty" }, "—"));
    const inPanel = el("section", { class: "xf-panel" }, el("div", { class: "xf-ptitle" }, el("span", {}, xfT("收到的內容", "Received"))),
      s.inText.map(textIn), s.inb.map(batchCard), s.inb.length || s.inText.length ? null : el("div", { class: "xf-empty" }, "—"));
    parts.push(el("div", { class: "xf-panels" }, outPanel, inPanel));
    return parts;
  };

  let pending = false, showText = false;
  const ui = XF_UI = {
    draw() {
      if (pending) return;
      pending = true;
      setTimeout(() => {
        pending = false;
        if (XF_UI !== ui || !root.isConnected) return;
        for (const f of itemNodes.keys()) f.refresh();
        root.replaceChildren(...(XF ? [].concat(sessionView(XF)) : [startView()]));
        if (!XF) clearInterval(tick);
      }, 0);
    },
    boot() {
      if (!XF_BOOT) return;
      const code = XF_BOOT;
      XF_BOOT = null;
      if (XF && XF.phase !== "ended" && XF.phase !== "failed" && XF.phase !== "expired") return toast(xfT("已經有連線了", "A connection is already open"));
      XF = null;
      xfStart("join", code);
    },
  };
  setPageDrop("", fs => xfAdd(fs));
  // Ctrl+V outside a text box: plain text and links are sent as text (not fetched as files)
  const onPaste = e => {
    const tg = e.target, typing = tg && (tg.isContentEditable || tg.tagName === "TEXTAREA" || tg.tagName === "INPUT");
    if (typing || !e.clipboardData || e.clipboardData.files.length) return;
    const text = e.clipboardData.getData("text/plain");
    if (!text || !text.trim()) return;
    e.preventDefault(); e.stopImmediatePropagation();
    xfAddText(text);
  };
  window.addEventListener("paste", onPaste, true);
  root.replaceChildren(...(XF ? [].concat(sessionView(XF)) : [startView()]));
  if (incoming && incoming.length) xfAdd(incoming);
  ui.boot();
  return () => { if (XF_UI === ui) XF_UI = null; clearInterval(tick); window.removeEventListener("paste", onPaste, true); };
};

// a code in the address (from the QR code); the tool picks it up when it opens, or right now if it is open
const xfReadHash = () => { const m = /^#general\/transfer\?(?:.*&)?c=(\d{6})(?:&|$)/.exec(location.hash); if (m) XF_BOOT = m[1]; };
xfReadHash();
window.addEventListener("hashchange", () => { xfReadHash(); if (XF_UI) XF_UI.boot(); });
