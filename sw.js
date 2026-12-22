// 自动工程实作课 · service worker
// 网页：优先拿最新版，没网络时用缓存。Supabase 的资料不缓存。
const CACHE = "iotclass-v136";
const CORE = ["./", "index.html", "ui-refresh.css", "ui-refresh.css?v=110", "config.js", "student-workspace.js", "pet.js", "pet-room.js", "pet3d.js", "games.js", "quiz.js", "chal.js", "social.js", "parts.js", "inv.js", "course.js", "promote.js", "report.js", "uikit.js", "jump.js", "codecheck.js", "practice.js", "bulk.js", "gsearch.js", "sync.js", "petplus.js", "finplan.js", "sched.js", "takeround.js", "ical.js", "report.html", "boss3d.js", "manifest.webmanifest", "icons/icon.svg", "icons/icon-192.png", "icons/icon-512.png", "assets/isometric/aquarium.webp", "assets/isometric/beanbag.webp", "assets/isometric/bed.webp", "assets/isometric/bookshelf.webp", "assets/isometric/cat.webp", "assets/isometric/cottage-day.webp", "assets/isometric/cottage-night.webp", "assets/isometric/desk.webp", "assets/isometric/dock.webp", "assets/isometric/dog.webp", "assets/isometric/drone.webp", "assets/isometric/lab-day.webp", "assets/isometric/lab-night.webp", "assets/isometric/lamp.webp", "assets/isometric/mecha.webp", "assets/isometric/mechdog.webp", "assets/isometric/plant.webp", "assets/isometric/printer3d.webp", "assets/isometric/rabbit.webp", "assets/isometric/robot.webp", "assets/isometric/rug-flower.webp", "assets/isometric/rug-tech.webp", "assets/isometric/tank.webp", "assets/isometric/tent.webp", "assets/isometric/motion/cat.webp", "assets/isometric/motion/dog.webp", "assets/isometric/motion/rabbit.webp", "assets/isometric/motion/robot.webp", "assets/isometric/motion/mechdog.webp", "assets/isometric/motion/tank.webp", "assets/isometric/motion/drone.webp", "assets/isometric/motion/mecha.webp", "assets/isometric/equipment/arm.webp", "assets/isometric/equipment/cap.webp", "assets/isometric/equipment/helmet.webp", "assets/isometric/equipment/jetpack.webp", "assets/isometric/equipment/plasma.webp", "assets/isometric/equipment/radar.webp", "assets/isometric/equipment/siren.webp", "assets/isometric/equipment/solar.webp", "assets/isometric/equipment/toolbelt.webp"];
// Stage 2 reuses the original approved assets already listed above.
for(const stage of [0,1,3,4])for(const id of ['cat','dog','rabbit','robot','mechdog','tank','drone','mecha']){
  CORE.push('assets/isometric/evolution/s'+stage+'/'+id+'.webp','assets/isometric/evolution/s'+stage+'/motion/'+id+'.webp');
}
// V8.3 decorative learning art: use the existing optional background asset caching path.
CORE.push("assets/student-v83/mission-mascot.webp","assets/student-v83/task-motifs.webp");
CORE.push("assets/student-v831/logo-mascots.webp");
CORE.push("assets/student-v832/logo-mascots.webp");
CORE.push("assets/isometric/v84/lab-day.webp","assets/isometric/v84/lab-night.webp");
CORE.push("assets/isometric/v844/angpow.svg","assets/isometric/v844/antlers.svg","assets/isometric/v844/arduino.svg","assets/isometric/v844/armor.svg","assets/isometric/v844/b_calendar.svg","assets/isometric/v844/b_diamond.svg","assets/isometric/v844/b_flame.svg","assets/isometric/v844/b_photo.svg","assets/isometric/v844/b_podium.svg","assets/isometric/v844/b_rug_star.svg","assets/isometric/v844/b_sword.svg","assets/isometric/v844/ball.svg","assets/isometric/v844/balloon.svg","assets/isometric/v844/bell.svg","assets/isometric/v844/bone.svg","assets/isometric/v844/bow.svg","assets/isometric/v844/cabin.svg","assets/isometric/v844/cannon.svg","assets/isometric/v844/cape.svg","assets/isometric/v844/cert.svg","assets/isometric/v844/chef.svg","assets/isometric/v844/chip.svg","assets/isometric/v844/clock.svg","assets/isometric/v844/core.svg","assets/isometric/v844/cork.svg","assets/isometric/v844/crown.svg","assets/isometric/v844/diya.svg","assets/isometric/v844/duck.svg","assets/isometric/v844/eyepatch.svg","assets/isometric/v844/fairy_bulb.svg","assets/isometric/v844/flower.svg","assets/isometric/v844/food_apple.svg","assets/isometric/v844/food_battery.svg","assets/isometric/v844/food_biscuit.svg","assets/isometric/v844/food_can.svg","assets/isometric/v844/food_carrot.svg","assets/isometric/v844/food_chip.svg","assets/isometric/v844/food_fish.svg","assets/isometric/v844/food_kibble.svg","assets/isometric/v844/food_meat.svg","assets/isometric/v844/food_milk.svg","assets/isometric/v844/food_oil.svg","assets/isometric/v844/food_power.svg","assets/isometric/v844/garland.svg","assets/isometric/v844/gear.svg","assets/isometric/v844/gift.svg","assets/isometric/v844/goldgrad.svg","assets/isometric/v844/grad.svg","assets/isometric/v844/headlamp.svg","assets/isometric/v844/jetwing.svg","assets/isometric/v844/ketupat.svg","assets/isometric/v844/kolam.svg","assets/isometric/v844/lantern.svg","assets/isometric/v844/ledbar.svg","assets/isometric/v844/lion.svg","assets/isometric/v844/mandarin.svg","assets/isometric/v844/medal.svg","assets/isometric/v844/mentor.svg","assets/isometric/v844/mustache.svg","assets/isometric/v844/neon.svg","assets/isometric/v844/painting.svg","assets/isometric/v844/party.svg","assets/isometric/v844/pearls.svg","assets/isometric/v844/pelita.svg","assets/isometric/v844/pirate.svg","assets/isometric/v844/poster.svg","assets/isometric/v844/rainbow.svg","assets/isometric/v844/remote.svg","assets/isometric/v844/rug_rainbow.svg","assets/isometric/v844/rug_soccer.svg","assets/isometric/v844/santa.svg","assets/isometric/v844/sat.svg","assets/isometric/v844/scarf.svg","assets/isometric/v844/screwdriver.svg","assets/isometric/v844/tech_basket.svg","assets/isometric/v844/tech_beanbag.svg","assets/isometric/v844/tech_cabin.svg","assets/isometric/v844/tech_tent.svg","assets/isometric/v844/tie.svg","assets/isometric/v844/trophy.svg","assets/isometric/v844/vfin.svg","assets/isometric/v844/wau.svg","assets/isometric/v844/wings.svg","assets/isometric/v844/wizard.svg","assets/isometric/v844/wrench.svg","assets/isometric/v844/xmastree.svg","assets/isometric/v844/yarn.svg");
CORE.push("assets/student-v85/detective.svg","assets/student-v85/game.svg","assets/student-v85/medal-bronze.svg","assets/student-v85/medal-gold.svg","assets/student-v85/medal-locked.svg","assets/student-v85/medal-silver.svg","assets/student-v85/wiring.svg");
const CDN = ["cdn.jsdelivr.net", "cdn.sheetjs.com"];

// V5.5：安装时先把「打开课堂一定要的」程序抓好（等它们）；宠物 / 房间图片在背景慢慢抓，
//       不会因为几十张图片拖慢或卡住新版本；某张图失败也不影响打开 app（用到时再从网络拿）。
const isAsset = (u) => u.startsWith("assets/");
self.addEventListener("install", (e) => {
  const req = (u) => new Request(new URL(u, self.registration.scope), {cache: "reload"});
  e.waitUntil(caches.open(CACHE).then((c) => {
    const shell = Promise.all(CORE.filter((u) => !isAsset(u)).map((u) => c.add(req(u)).catch(() => null)));
    const assets = Promise.all(CORE.filter(isAsset).map((u) => c.add(req(u)).catch(() => null)));
    return shell.then(() => { assets.catch(() => null); });
  }).then(() => self.skipWaiting()));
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
    // V5.5：自己网站的网页 / JS / CSS / JSON 每次都跟服务器核对一下（没改只回 304，很快），
    //       避免浏览器自己的快取拿到旧的 games.js 配新的 index.html（新旧混用）。图片照旧用快取。
    fetch(req, same && (req.mode === "navigate" || /\.(js|css|json|html|webmanifest)$/.test(url.pathname)) ? {cache: "no-cache"} : undefined).then((res) => {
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
