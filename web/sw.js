// Offline support for the web version (GitHub Pages copy only; app.js never registers this under yatb.py).
// Network first: when online you always get the newest deploy, and every file that loads is also kept,
// so a tool you have opened once still works with no connection.
const CACHE = "yatb-v1";

// The page shell and the PDF engine, kept at install so the toolbox opens offline after one visit.
// A missing file is skipped, so this list may lag behind without breaking anything.
const SHELL = [
  "./", "index.html", "favicon.svg", "manifest.webmanifest",
  "css/style.css", "css/edit.css",
  "vendor/pdf-lib.min.js", "vendor/turndown.min.js", "vendor/turndown-plugin-gfm.js", "vendor/readability.js",
  "vendor/trystero.min.js", "vendor/qrcode.js", "vendor/pdfjs/pdf.min.mjs", "vendor/pdfjs/pdf.worker.min.mjs",
  "js/i18n.js", "js/icons.js", "js/core.js", "js/fonts.js", "js/pdf-tools.js", "js/stickers.js", "js/edit-core.js",
  "js/pdf-edit.js", "js/media.js", "js/annotate.js", "js/gifclip.js", "js/photo.js", "js/general.js", "js/markdown.js",
  "js/markdown-extra.js", "js/transfer.js", "js/qrtool.js", "js/ai.js", "js/settings.js", "js/editor.js", "js/app.js",
];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => Promise.allSettled(SHELL.map(u => c.add(new Request(u, { cache: "reload" }))))));
  self.skipWaiting();
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("yatb-") && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", e => {
  const req = e.request;
  const url = new URL(req.url);
  // only this site's own files: never the local server's /api, other sites, or anything that isn't a plain GET
  if (req.method !== "GET" || url.origin !== self.location.origin || url.pathname.includes("/api/")) return;
  e.respondWith(
    fetch(req).then(res => {
      if (res.ok && res.type === "basic") {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put(req, copy));
      }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true })
      .then(hit => hit || (req.mode === "navigate" ? caches.match("index.html") : undefined))
      .then(hit => hit || Response.error()))
  );
});
