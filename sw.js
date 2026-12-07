// 自动工程实作课 · service worker
// 网页：优先拿最新版，没网络时用缓存。Supabase 的资料不缓存。
const CACHE = "iotclass-v62";
const CORE = ["./", "index.html", "ui-refresh.css", "ui-refresh.css?v=62", "config.js", "pet.js", "pet-room.js", "pet3d.js", "games.js", "quiz.js", "chal.js", "social.js", "parts.js", "inv.js", "promote.js", "report.js", "report.html", "boss3d.js", "manifest.webmanifest", "icons/icon.svg", "icons/icon-192.png", "icons/icon-512.png", "assets/isometric/aquarium.webp", "assets/isometric/beanbag.webp", "assets/isometric/bed.webp", "assets/isometric/bookshelf.webp", "assets/isometric/cat.webp", "assets/isometric/cottage-day.webp", "assets/isometric/cottage-night.webp", "assets/isometric/desk.webp", "assets/isometric/dock.webp", "assets/isometric/dog.webp", "assets/isometric/drone.webp", "assets/isometric/lab-day.webp", "assets/isometric/lab-night.webp", "assets/isometric/lamp.webp", "assets/isometric/mecha.webp", "assets/isometric/mechdog.webp", "assets/isometric/plant.webp", "assets/isometric/printer3d.webp", "assets/isometric/rabbit.webp", "assets/isometric/robot.webp", "assets/isometric/rug-flower.webp", "assets/isometric/rug-tech.webp", "assets/isometric/tank.webp", "assets/isometric/tent.webp", "assets/isometric/motion/cat.webp", "assets/isometric/motion/dog.webp", "assets/isometric/motion/rabbit.webp", "assets/isometric/motion/robot.webp", "assets/isometric/motion/mechdog.webp", "assets/isometric/motion/tank.webp", "assets/isometric/motion/drone.webp", "assets/isometric/motion/mecha.webp"];
// Stage 2 reuses the original approved assets already listed above.
for(const stage of [0,1,3,4])for(const id of ['cat','dog','rabbit','robot','mechdog','tank','drone','mecha']){
  CORE.push('assets/isometric/evolution/s'+stage+'/'+id+'.webp','assets/isometric/evolution/s'+stage+'/motion/'+id+'.webp');
}
const CDN = ["cdn.jsdelivr.net", "cdn.sheetjs.com"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(CORE.map((u) => c.add(new Request(new URL(u, self.registration.scope), {cache: "reload"})).catch(() => null)))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith("iotclass-") && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  const same = url.origin === self.location.origin;
  if (!same && !CDN.includes(url.hostname)) return;   // Supabase、Google：直接走网络
  e.respondWith(
    fetch(req, same && (req.mode === "navigate" || url.pathname.endsWith("/ui-refresh.css")) ? {cache: "no-cache"} : undefined).then((res) => {
      if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req).then((hit) => hit || (req.mode === "navigate" ? caches.match("index.html") : Response.error())))
  );
});

// 6 天没登入的提醒
self.addEventListener("push", (e) => {
  let data = {};
  try { data = e.data ? e.data.json() : {}; } catch (_) { data = { body: e.data ? e.data.text() : "" }; }
  e.waitUntil(self.registration.showNotification(data.title || "自动工程实作课", {
    body: data.body || "",
    icon: "icons/icon-192.png",
    badge: "icons/icon-192.png",
    data: { url: data.url || "./" }
  }));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || "./";
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
    for (const c of list) { if ("focus" in c) { c.navigate(url); return c.focus(); } }
    return self.clients.openWindow(url);
  }));
});
