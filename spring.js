/* V8.9.2 弹弹的手感：拉过头有橡皮筋阻力，放手用弹簧弹回去（会晃一两下再停） */
(function () {
  var reduced = function () { return !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches); };
  // 橡皮筋：超出范围越多越拉不动（c = 最多大概再拉多远）
  function rubber(over, c) { if (!over) return 0; var a = Math.abs(over); return Math.sign(over) * (c * a / (c + a)); }
  // 弹簧：值从 from 弹到 to；每一帧叫 step(值, 速度)，停了叫 done()
  function animate(from, to, step, done, opt) {
    opt = opt || {};
    if (reduced()) { step(to, 0); if (done) done(); return { stop: function () {} }; }
    var k = opt.k || 220, c = opt.c || 14, x = from, v = opt.v || 0, last = performance.now(), dead = false, id;
    function f(now) {
      if (dead) return;
      var dt = Math.min(0.032, (now - last) / 1000); last = now;
      for (var i = 0; i < 4; i++) { var a = -k * (x - to) - c * v; v += a * dt / 4; x += v * dt / 4; }
      if (Math.abs(x - to) < 0.02 && Math.abs(v) < 0.05) { step(to, 0); if (done) done(); return; }
      step(x, v); id = requestAnimationFrame(f);
    }
    id = requestAnimationFrame(f);
    return { stop: function () { dead = true; cancelAnimationFrame(id); } };
  }
  // 两个方向一起弹（x、y 用同一个弹簧参数）
  function animate2(fx, fy, tx, ty, step, done, opt) {
    var nx = fx, ny = fy, left = 2, fin = function () { if (--left === 0 && done) done(); };
    var a = animate(fx, tx, function (v, s) { nx = v; step(nx, ny, s); }, fin, opt);
    var b = animate(fy, ty, function (v) { ny = v; step(nx, ny); }, fin, opt);
    return { stop: function () { a.stop(); b.stop(); } };
  }
  // 压扁再弹起来（落地、被点到时）：el 的 --sq 会在 1 附近晃
  function squash(el, amount) {
    if (!el || reduced()) return;
    if (el._sq) el._sq.stop();
    el._sq = animate(1 - (amount || 0.18), 1, function (v) { el.style.setProperty("--sqy", v.toFixed(3)); el.style.setProperty("--sqx", (2 - v).toFixed(3)); },
      function () { el.style.removeProperty("--sqy"); el.style.removeProperty("--sqx"); el._sq = null; }, { k: 320, c: 9 });
  }
  window.SPRING = { rubber: rubber, animate: animate, animate2: animate2, squash: squash, reduced: reduced };

  /* =========================================================================
     V8.9.3 整个 app 的弹弹手感（用 CSS 的 scale / translate 属性，不会跟原本的 transform 打架）
     1. 按钮、卡片：按下去缩一点，放手弹回来（会稍微弹过头再回来）
     2. 弹出面板：打开时弹出来；手机上往下拉可以关（拉不够就弹回去）
     3. 页面最上面往下拉：橡皮筋 + 放开刷新；最下面往上推：橡皮筋弹回
     4. 提示（toast）、宠物说话框：弹出来
     ========================================================================= */
  if (typeof document === "undefined") return;
  var coarse = function () { return !!(window.matchMedia && matchMedia("(pointer:coarse)").matches); };
  var PRESS = 'button:not([disabled]),.btn,[role="button"],a.lrow,.lrow,.clrow,.inv-card,.mv-card,.nav a,.tabs>*,.seg>*,.chip,label.chip,.pill[onclick],.card[onclick],.tile,[onclick].row-card';
  var NOPRESS = ".inv-place,#petEl,.p4b-room,.rmi,input,textarea,select,.cm-editor,.x,[data-nobounce]";
  function bounceTo(el, to, opt) {
    if (el._bs) el._bs.stop();
    var from = parseFloat(el.style.scale) || 1;
    el._bs = animate(from, to, function (v) { el.style.scale = v.toFixed(4); }, function () { el._bs = null; if (to === 1) el.style.scale = ""; }, opt);
  }
  var pressed = null;
  document.addEventListener("pointerdown", function (e) {
    if (reduced() || e.button) return;
    var el = e.target.closest && e.target.closest(PRESS); if (!el || el.closest(NOPRESS) || el.matches(NOPRESS)) return;
    var r = el.getBoundingClientRect(); if (!r.width) return;
    var big = r.width * r.height > 120000;      // 很大的卡片只缩一点点
    pressed = el; bounceTo(el, big ? 0.985 : 0.93, { k: 600, c: 30 });
  }, true);
  function release() { if (!pressed) return; var el = pressed; pressed = null; bounceTo(el, 1, { k: 420, c: 13 }); }
  document.addEventListener("pointerup", release, true);
  document.addEventListener("pointercancel", release, true);
  document.addEventListener("dragstart", release, true);
  window.addEventListener("scroll", function () { if (pressed && coarse()) release(); }, { passive: true, capture: true });

  // 新出现的东西弹出来：面板、提示、宠物说话框
  function popIn(el, from) {
    if (!el || reduced()) return;
    el.style.scale = String(from); bounceTo(el, 1, { k: 300, c: 15 });
  }
  var mo = new MutationObserver(function (list) {
    list.forEach(function (m) {
      m.addedNodes.forEach(function (n) {
        if (n.nodeType !== 1) return;
        if (n.classList.contains("toast")) popIn(n, 0.7);
        else if (n.classList.contains("back") && m.target.id === "modals") { var sh = n.querySelector(".sheet"); if (sh) { popIn(sh, 0.94); sheetDrag(n, sh); } }
        else if (n.classList.contains("v91-pop")) { var c = n.firstElementChild || n; popIn(c, 0.6); }
      });
    });
  });
  function watch() { mo.observe(document.body, { childList: true, subtree: false }); var m = document.getElementById("modals"); if (m) mo.observe(m, { childList: true }); }
  if (document.body) watch(); else document.addEventListener("DOMContentLoaded", watch);

  // ---------- 弹出面板：往下拉关掉（手机） ----------
  function sheetDrag(back, sh) {
    var on = false, sy = 0, dy = 0, t0 = 0, sp = null;
    sh.addEventListener("touchstart", function (e) {
      if (e.touches.length !== 1 || reduced()) return;
      var t = e.target; if (t.closest("input,textarea,select,.cm-editor,[data-nobounce]")) return;
      // 只有面板已经捲到最上面才拉得动（不然是在捲面板里面的内容）
      var sc = t.closest(".sheet") === sh ? sh : null; if (!sc) return;
      var inner = t; while (inner && inner !== sh) { if (inner.scrollHeight > inner.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(inner).overflowY) && inner.scrollTop > 0) return; inner = inner.parentElement; }
      if (sh.scrollTop > 0) return;
      on = true; sy = e.touches[0].clientY; dy = 0; t0 = Date.now(); if (sp) { sp.stop(); sp = null; }
    }, { passive: true });
    sh.addEventListener("touchmove", function (e) {
      if (!on) return; var d = e.touches[0].clientY - sy;
      if (d < 0 && dy === 0 && sh.scrollTop > 0) { on = false; return; }
      dy = d > 0 ? d * 0.85 : rubber(d, 40);
      if (Math.abs(d) > 4 && e.cancelable) e.preventDefault();
      sh.style.translate = "0 " + dy.toFixed(1) + "px";
      back.style.backgroundColor = d > 0 ? "rgba(2,6,16," + Math.max(0.15, 0.55 - d / 900).toFixed(3) + ")" : "";
    }, { passive: false });
    function end() {
      if (!on) return; on = false;
      var v = dy / Math.max(1, Date.now() - t0);
      if (dy > Math.min(160, sh.offsetHeight * 0.3) || (dy > 40 && v > 0.6)) {
        var x = back.querySelector(".x"); back.style.backgroundColor = "";
        sp = animate(dy, sh.offsetHeight, function (y) { sh.style.translate = "0 " + y.toFixed(1) + "px"; }, null, { k: 160, c: 22 });
        setTimeout(function () { if (x) x.click(); setTimeout(function () { if (back.isConnected) { sh.style.translate = ""; bounceBack(); } }, 120); }, 140);
        return;
      }
      bounceBack();
    }
    function bounceBack() { back.style.backgroundColor = ""; var from = dy; dy = 0; sp = animate(from, 0, function (y) { sh.style.translate = Math.abs(y) > 0.4 ? "0 " + y.toFixed(1) + "px" : ""; }, function () { sh.style.translate = ""; sp = null; }, { k: 320, c: 16 }); }
    sh.addEventListener("touchend", end); sh.addEventListener("touchcancel", end);
  }

  // ---------- 页面：最上面往下拉（放开刷新），最下面往上推（橡皮筋） ----------
  var pull = { on: false, sy: 0, d: 0, el: null, ind: null, sp: null, mode: "" };
  function app() { return document.getElementById("app"); }
  function atTop() { return (window.scrollY || document.documentElement.scrollTop) <= 0; }
  function atBottom() { var h = document.documentElement; return Math.ceil(window.scrollY + window.innerHeight) >= h.scrollHeight - 1; }
  function blocked(t) {
    if (!t || !t.closest) return true;
    if (document.querySelector("#modals .back,.v91-pop,#projector")) return true;
    if (t.closest("input,textarea,select,.cm-editor,.p4b-room,.inv-place,canvas,iframe,[data-nobounce],.nav,#modals")) return true;
    var n = t; while (n && n !== document.body) { if (n.scrollHeight > n.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(n).overflowY)) return true; n = n.parentElement; }
    return false;
  }
  function indicator() {
    if (pull.ind && pull.ind.isConnected) return pull.ind;
    var d = document.createElement("div"); d.className = "spr-pull"; d.innerHTML = '<span class="spr-arrow">↓</span><span class="spr-txt"></span>'; document.body.appendChild(d); pull.ind = d; return d;
  }
  document.addEventListener("touchstart", function (e) {
    if (reduced() || e.touches.length !== 1 || blocked(e.target)) return;
    var top = atTop(), bottom = atBottom(); if (!top && !bottom) return;
    pull.on = true; pull.sy = e.touches[0].clientY; pull.d = 0; pull.mode = ""; pull.top = top; pull.bottom = bottom; pull.el = app();
    if (pull.sp) { pull.sp.stop(); pull.sp = null; }
  }, { passive: true });
  document.addEventListener("touchmove", function (e) {
    if (!pull.on || !pull.el) return;
    var raw = e.touches[0].clientY - pull.sy;
    if (!pull.mode) { if (raw > 6 && pull.top && atTop()) pull.mode = "down"; else if (raw < -6 && pull.bottom && atBottom()) pull.mode = "up"; else if (Math.abs(raw) > 6) { pull.on = false; return; } else return; }
    if (pull.mode === "down" && raw < 0) raw = 0; if (pull.mode === "up" && raw > 0) raw = 0;
    pull.d = rubber(raw, pull.mode === "down" ? 140 : 70);
    if (e.cancelable) e.preventDefault();
    pull.el.style.translate = "0 " + pull.d.toFixed(1) + "px";
    if (pull.mode === "down") {
      var ind = indicator(), ready = pull.d > 62;
      ind.style.opacity = String(Math.min(1, pull.d / 40)); ind.style.translate = "-50% " + Math.max(0, pull.d - 34).toFixed(1) + "px";
      ind.classList.toggle("ready", ready);
      ind.querySelector(".spr-txt").textContent = ready ? (typeof LANG !== "undefined" && LANG === "en" ? "Release to refresh" : "放开刷新") : (typeof LANG !== "undefined" && LANG === "en" ? "Pull to refresh" : "往下拉刷新");
    }
  }, { passive: false });
  function pullEnd() {
    if (!pull.on) return; pull.on = false;
    var el = pull.el, d = pull.d, refresh = pull.mode === "down" && d > 62, ind = pull.ind;
    if (!el || !pull.mode) return;
    if (refresh && ind) { ind.classList.add("busy"); ind.querySelector(".spr-txt").textContent = typeof LANG !== "undefined" && LANG === "en" ? "Refreshing…" : "刷新中…"; }
    var hold = refresh ? 48 : 0;
    pull.sp = animate(d, hold, function (y) { el.style.translate = y > 0.3 || y < -0.3 ? "0 " + y.toFixed(1) + "px" : ""; if (ind && pull.mode === "down") { ind.style.translate = "-50% " + Math.max(0, y - 34).toFixed(1) + "px"; if (!refresh) ind.style.opacity = String(Math.max(0, Math.min(1, y / 40))); } }, function () {
      if (!refresh) { el.style.translate = ""; if (ind) ind.remove(); pull.ind = null; return; }
      Promise.resolve().then(function () { if (typeof window.sprRefresh === "function") return window.sprRefresh(); if (typeof route === "function") return route(); }).catch(function () {}).then(function () {
        setTimeout(function () { pull.sp = animate(hold, 0, function (y) { el.style.translate = y > 0.3 ? "0 " + y.toFixed(1) + "px" : ""; if (ind) { ind.style.translate = "-50% " + Math.max(0, y - 34).toFixed(1) + "px"; ind.style.opacity = String(Math.max(0, y / 48)); } }, function () { el.style.translate = ""; if (ind) ind.remove(); pull.ind = null; }, { k: 260, c: 18 }); }, 350);
      });
    }, { k: 280, c: 15 });
  }
  document.addEventListener("touchend", pullEnd, true);
  document.addEventListener("touchcancel", pullEnd, true);

  var st = document.createElement("style");
  st.textContent = [
    "html,body{overscroll-behavior-y:none}",   // 用我们自己的橡皮筋，不要浏览器原本的（安卓会直接整页重新整理）
    ".spr-pull{position:fixed;left:50%;top:calc(env(safe-area-inset-top) + 64px);translate:-50% 0;z-index:70;display:flex;align-items:center;gap:6px;padding:7px 14px;border-radius:999px;background:var(--panel,#fff);color:var(--ink,#333);border:1px solid var(--line,#e6e1f2);box-shadow:0 6px 18px rgba(30,20,70,.12);font-size:13px;font-weight:700;opacity:0;pointer-events:none}",
    ".spr-pull .spr-arrow{display:inline-block;transition:transform .2s}.spr-pull.ready .spr-arrow{transform:rotate(180deg)}",
    "@keyframes sprSpin{to{transform:rotate(360deg)}}.spr-pull.busy .spr-arrow{animation:sprSpin .8s linear infinite}.spr-pull.busy .spr-arrow::before{content:''}",
    "@media (prefers-reduced-motion:reduce){.spr-pull{display:none}}"
  ].join("\n");
  (document.head || document.documentElement).appendChild(st);
  /* ---------- V8.9.4 更多弹弹：答题、能量、徽章、导航、列表 ---------- */
  // 答对：弹一下 + 闪光；答错：左右抖
  function judge(el, ok, delay) {
    if (!el || reduced() || el.dataset.sprJudged) return; el.dataset.sprJudged = "1";
    setTimeout(function () {
      if (ok) {
        el.style.scale = "0.9"; bounceTo(el, 1, { k: 380, c: 10 });
        var sp = document.createElement("i"); sp.className = "spr-spark"; sp.textContent = "✨"; el.style.position = el.style.position || (getComputedStyle(el).position === "static" ? "relative" : ""); el.appendChild(sp);
        setTimeout(function () { sp.remove(); }, 900);
      } else {
        animate(14, 0, function (x, v) { el.style.translate = Math.abs(x) > 0.3 ? (Math.sin(Date.now() / 22) * x).toFixed(1) + "px 0" : ""; }, function () { el.style.translate = ""; }, { k: 140, c: 9 });
      }
    }, delay || 0);
  }
  function judgeAll(root) {
    var i = 0;
    root.querySelectorAll(".q.ok,.q.bad,.bt-res.ok,.bt-res.bad").forEach(function (el) { judge(el, el.classList.contains("ok"), (i++) * 110); });
  }
  // 能量：数字弹一下，「+N ⚡」往上飘
  function gain(n, anchor) {
    if (!n || n <= 0 || reduced()) return;
    var r = anchor && anchor.getBoundingClientRect ? anchor.getBoundingClientRect() : null;
    var d = document.createElement("div"); d.className = "spr-gain"; d.textContent = "+" + n + " ⚡";
    if (r && r.width) { d.style.left = (r.left + r.width / 2) + "px"; d.style.top = (r.top) + "px"; } else { d.style.left = "50%"; d.style.top = "40%"; }
    document.body.appendChild(d); setTimeout(function () { d.remove(); }, 1300);
    if (anchor) { anchor.style.scale = "1.35"; bounceTo(anchor, 1, { k: 300, c: 9 }); }
  }
  function uidKey() { try { return "iot-energy:" + ((window.ME && ME.id) || ""); } catch (e) { return "iot-energy:"; } }
  function scanEnergy(root) {
    var el = root.querySelector && root.querySelector(".v84-energy"); if (!el) return;
    var n = parseInt(String(el.textContent).replace(/\D/g, ""), 10); if (isNaN(n)) return;
    var k = uidKey(), old = null; try { old = localStorage.getItem(k); } catch (e) {}
    try { localStorage.setItem(k, String(n)); } catch (e) {}
    if (old !== null && n > +old) setTimeout(function () { gain(n - (+old), el); }, 350);
  }
  function scanWins(root) {
    root.querySelectorAll(".score span,.win b").forEach(function (el) {
      if (el.dataset.sprGain) return; var m = String(el.textContent).match(/\+\s?(\d+)\s?⚡/); if (!m) return;
      el.dataset.sprGain = "1"; setTimeout(function () { gain(+m[1], el); }, 500);
    });
  }
  // 徽章：一个一个从小弹到大
  function scanBadges(root) {
    var i = 0; root.querySelectorAll(".bdg-new .bdg").forEach(function (el) { el.style.scale = "0.3"; el.style.opacity = "0"; setTimeout(function () { el.style.opacity = ""; bounceTo(el, 1, { k: 260, c: 9 }); }, 200 + (i++) * 180); });
  }
  // 换页：选中的导航图标跳一下；列表一张一张弹进来
  var lastRoute = 0, cascaded = "";
  window.addEventListener("hashchange", function () {
    lastRoute = Date.now(); cascaded = "";
    setTimeout(function () { var a = document.querySelector("#nav a.on"); if (!a || reduced()) return; var ic = a.querySelector("i,svg,.ic") || a; ic.style.scale = "0.6"; bounceTo(ic, 1, { k: 340, c: 9 }); }, 30);
  });
  function cascade(app) {
    if (reduced() || Date.now() - lastRoute > 1500 || cascaded === location.hash) return;
    var items = Array.prototype.filter.call(app.querySelectorAll(".card,.lrow,.ccard,.inv-card,.mv-card,.g4-hero,.v84-hub"), function (el) {
      if (el.closest("#modals") || el.parentElement.closest(".card,.lrow,.ccard")) return false;
      var r = el.getBoundingClientRect(); return r.height > 0 && r.top < window.innerHeight;
    }).slice(0, 12);
    if (!items.length) return; cascaded = location.hash;
    items.forEach(function (el, i) {
      el.style.opacity = "0"; el.style.translate = "0 18px";
      setTimeout(function () {
        el.style.opacity = "";
        animate(18, 0, function (y) { el.style.translate = Math.abs(y) > 0.3 ? "0 " + y.toFixed(1) + "px" : ""; }, function () { el.style.translate = ""; }, { k: 260, c: 16 });
      }, 40 + i * 45);
    });
  }
  var mo2 = new MutationObserver(function (list) {
    var app = document.getElementById("app"); if (!app) return;
    var hit = false;
    list.forEach(function (m) { m.addedNodes.forEach(function (n) { if (n.nodeType === 1) { hit = true; judgeAll(n.parentElement || n); scanWins(n.parentElement || n); } }); });
    if (hit) { scanEnergy(app); cascade(app); }
  });
  function watch2() { var app = document.getElementById("app"); if (app) mo2.observe(app, { childList: true, subtree: true }); }
  if (document.getElementById("app")) watch2(); else document.addEventListener("DOMContentLoaded", watch2);
  var oldPop = popIn;
  popIn = function (el, from) { oldPop(el, from); if (el && el.querySelector) scanBadges(el); };

  st.textContent += [
    "",
    "@keyframes sprSpark{0%{opacity:0;transform:translate(-50%,-30%) scale(.4)}30%{opacity:1}100%{opacity:0;transform:translate(-50%,-140%) scale(1.3)}}",
    ".spr-spark{position:absolute;right:10px;top:6px;font-style:normal;font-size:20px;pointer-events:none;animation:sprSpark .9s ease-out both}",
    "@keyframes sprGain{0%{opacity:0;transform:translate(-50%,0) scale(.6)}20%{opacity:1;transform:translate(-50%,-8px) scale(1.15)}100%{opacity:0;transform:translate(-50%,-64px) scale(1)}}",
    ".spr-gain{position:fixed;z-index:90;pointer-events:none;font-weight:900;font-size:20px;color:#f0a400;text-shadow:0 2px 0 #fff,0 0 10px rgba(255,200,60,.7);animation:sprGain 1.3s ease-out both}"
  ].join("\n");
  window.SPRING.press = bounceTo; window.SPRING.popIn = function (e, f) { popIn(e, f); }; window.SPRING.judge = judge; window.SPRING.gain = gain;
})();
