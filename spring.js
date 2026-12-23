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
})();
