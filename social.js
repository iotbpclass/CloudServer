/* 自动工程实作课 · 🐾 宠物第三阶段（setup3k.sql）
   ❤️ 亲密度（主人 ↔ 自己的宠物）、🏅 成就徽章、🤝 好友（好友码、申请 / 同意、送礼、帮喂、表情、固定短句、称呼）、🏠 参观房间
   老师：🎮 互动 → 🤝 好友（好友关系、纪录、学生徽章、整个 Level 开关、测试工具） */

function sT(zh, en) { return (typeof LANG !== "undefined" && LANG === "en") ? en : zh; }

/* ---------- 资料表 ---------- */
var BOND_NAMES = [["初次启动", "Booted Up"], ["认得你", "Knows You"], ["熟悉", "Familiar"], ["好朋友", "Good Friends"], ["好伙伴", "Great Partners"],
  ["最佳拍档", "Best Team"], ["心灵相通", "In Sync"], ["形影不离", "Inseparable"], ["并肩作战", "Battle Buddies"], ["灵魂伙伴", "Soulmates"]];
var BOND_NEED = [0, 30, 100, 220, 400, 650, 1000, 1500, 2200, 3200];
var BOND_UNLOCK = [null,
  ["你进宠物页它会挥手打招呼", "Waves hello when you open the pet page"],
  ["点它会说更多话", "Says more things when you tap it"],
  ["新动作：转圈", "New move: spin"],
  ["房间加霓虹边框", "Neon frame around the room"],
  ["新表情：得意脸", "New face: smug"],
  ["闲着时会跳舞", "Dances when idle"],
  ["名字旁边有专属图标 💠", "Special 💠 icon next to its name"],
  ["Boss 战入场有特效", "Special entrance in Boss battles"],
  ["金色光环 + 专属称号", "Golden halo + special title"]];
var FR_NAMES = [["点头之交", "Acquaintance"], ["朋友", "Friend"], ["好朋友", "Good Friend"], ["好麻吉", "Buddy"], ["铁杆", "Loyal Pal"], ["挚友", "Close Friend"], ["传说级", "Legendary"]];
var FR_NEED = [0, 20, 60, 150, 300, 500, 800];
var SOC_EMO = ["👍", "❤️", "😂", "😮", "🎉", "🔥", "💪", "👋", "😎", "🤖", "⚡", "🍖"];
var SOC_SAY = [["你好！", "Hi!"], ["早安", "Good morning"], ["晚安", "Good night"], ["加油！", "You got this!"], ["你好厉害！", "You're awesome!"],
  ["你的房间好酷", "Your room is cool"], ["你的宠物好凶 😎", "Your pet looks fierce 😎"], ["谢谢你的礼物", "Thanks for the gift"],
  ["一起打 Boss！", "Let's beat the Boss!"], ["今天交 Code 了吗？", "Submitted your code today?"], ["我卡住了，救命 😵", "I'm stuck, help 😵"],
  ["我过关了！", "I passed!"], ["下堂课见", "See you next class"], ["生日快乐 🎂", "Happy birthday 🎂"], ["新年快乐 🧧", "Happy New Year 🧧"], ["哈哈哈", "Hahaha"]];
var BADGE_GROUPS = [["code", "📤 交 Code、上课", "📤 Code & class"], ["chal", "🧩 挑战页", "🧩 Challenges"], ["boss", "⚔️ Boss 战", "⚔️ Boss battles"],
  ["pet", "🐾 宠物", "🐾 Pet"], ["friend", "🤝 好友", "🤝 Friends"]];
var TIER_NM = [null, ["铜", "Bronze"], ["银", "Silver"], ["金", "Gold"]];
var POKE_LINES = {
  pet: [["今天也要加油哦！", "Let's do great today!"], ["我好想你～", "I missed you~"], ["摸摸头！", "Head pats!"], ["交 Code 了吗？", "Did you submit your code?"], ["我们是最强的！", "We're the strongest!"], ["再陪我玩一下", "Play with me a bit more"]],
  bot: [["系统正常，主人好！", "All systems go, boss!"], ["电量充足 ⚡", "Battery full ⚡"], ["扫描到好心情", "Scanning… good mood detected"], ["指令收到！", "Command received!"], ["一起写 Code 吧", "Let's write some code"], ["升级中……嘿嘿", "Upgrading… hehe"]]
};

function bondName(lv) { var n = BOND_NAMES[Math.max(1, Math.min(10, lv)) - 1]; return sT(n[0], n[1]); }
function frName(lv) { var n = FR_NAMES[Math.max(1, Math.min(7, lv)) - 1]; return sT(n[0], n[1]); }
function frTitle(titles, key) { var t = titles && titles[key]; return t ? sT(t[0], t[2] || t[0]) : ""; }
function socAgo(iso) { return typeof agoText === "function" ? agoText(iso) : String(iso || "").slice(5, 16).replace("T", " "); }

/* ---------- 样式 ---------- */
(function () {
  var css = ""
    + ".socseg{margin:2px 0 8px}.socseg .sdot{display:inline-block;min-width:18px;height:18px;line-height:18px;border-radius:9px;background:#ef4444;color:#fff;font-size:11px;font-weight:900;padding:0 5px;margin-left:4px;vertical-align:1px}"
    + ".petpg .bondbar{margin-top:10px;background:#fff5f7;border:2px solid #f8d3dc;border-radius:14px;padding:10px 12px}"
    + ".petpg .bondbar .bb-top{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.petpg .bondbar b{color:#9d174d;font-size:16px}"
    + ".petpg .bondbar small{display:block;color:#9a5a6e;font-weight:700;font-size:12px;margin-top:4px}.petpg .bondbar .bb-today{margin-left:auto;font-size:12px;font-weight:800;color:#be185d;background:#fde4ec;border-radius:999px;padding:2px 9px}"
    + ".petpg .bondbar .xpbar i{background:linear-gradient(90deg,#f472b6,#ec4899)}"
    + ".petpg .bondico{margin-left:4px;font-size:16px;filter:drop-shadow(0 0 4px #67e8f9)}"
    + ".petpg .room.neon{box-shadow:0 0 0 3px #22d3ee,0 0 18px rgba(34,211,238,.65),inset 0 0 0 1px rgba(255,255,255,.4)}"
    + ".petpg .bondtitle{display:inline-block;margin-top:4px;font-size:12px;font-weight:900;color:#7c5a00;background:linear-gradient(90deg,#fde68a,#fbbf24);border-radius:999px;padding:1px 9px}"
    + ".qp.qp-vip .qp-body{animation:qpvip 1.4s ease-out 1}.qp.qp-vip::after{content:'';position:absolute;left:50%;bottom:6px;width:90px;height:90px;margin-left:-45px;border-radius:50%;border:3px solid #fbbf24;box-shadow:0 0 22px #fbbf24;opacity:0;animation:qpring 1.4s ease-out 1;pointer-events:none}"
    + "@keyframes qpvip{0%{transform:translateY(-60px) scale(1.4);filter:drop-shadow(0 0 18px #fbbf24)}60%{transform:translateY(0) scale(1);filter:drop-shadow(0 0 12px #fbbf24)}100%{filter:none}}"
    + "@keyframes qpring{0%{opacity:1;transform:scale(.3)}100%{opacity:0;transform:scale(1.8)}}"
    // 徽章
    + ".bdg-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px;margin-top:8px}"
    + ".bdg{position:relative;border:1px solid var(--line);background:var(--panel2);border-radius:18px;padding:12px 10px;text-align:center;cursor:default;font-family:inherit;color:var(--ink)}"
    + ".bdg .ic{font-size:34px;display:block;line-height:1.2}.bdg b{display:block;font-size:14px;margin-top:4px}.bdg small{display:block;color:var(--ink3);font-size:11.5px;margin-top:3px;line-height:1.35}"
    + ".bdg.on{cursor:pointer;background:var(--panel)}.bdg.on.t1{border:2px solid #cd7f32;box-shadow:0 0 10px rgba(205,127,50,.25)}.bdg.on.t2{border:2px solid #9aa6b8;box-shadow:0 0 10px rgba(154,166,184,.35)}.bdg.on.t3{border:2px solid #f5b700;box-shadow:0 0 14px rgba(245,183,0,.45)}"
    + ".bdg.off{opacity:.55}.bdg.off .ic{filter:grayscale(1)}.bdg .tier{position:absolute;top:6px;left:8px;font-size:10.5px;font-weight:900;color:var(--ink3)}"
    + ".bdg .pick{position:absolute;top:5px;right:7px;font-size:15px}.bdg .gift{display:inline-block;margin-top:5px;font-size:11px;font-weight:800;color:var(--accent)}"
    + ".bdg-show{display:flex;gap:8px;flex-wrap:wrap;margin:6px 0 2px}.bdg-chip{display:inline-flex;align-items:center;gap:5px;border:1px solid var(--line);background:var(--panel2);border-radius:999px;padding:4px 11px;font-weight:800;font-size:13px}"
    + ".bdg-new{display:flex;flex-direction:column;gap:10px;margin:12px 0}.bdg-new .bdg{display:flex;align-items:center;gap:12px;text-align:left}.bdg-new .bdg .ic{font-size:40px}"
    // 好友
    + ".fcode{font-family:var(--mono);font-size:30px;font-weight:900;letter-spacing:4px;color:var(--accent);text-shadow:0 0 14px var(--glow)}"
    + ".fcard{border:1px solid var(--line);background:var(--panel);border-radius:20px;padding:12px;margin-top:10px}"
    + ".fcard .ftop{display:flex;gap:10px;align-items:center}.fcard .fpet{width:72px;height:72px;flex:none;border-radius:16px;background:var(--panel2);display:flex;align-items:center;justify-content:center;overflow:hidden}"
    + ".fcard .fmain{flex:1;min-width:0}.fcard .fmain b{font-size:16px}.fcard .fmain small{display:block;color:var(--ink3);font-size:12.5px;margin-top:2px}"
    + ".fcard .bar{height:7px;margin-top:6px}.fquick{display:flex;gap:6px;flex-wrap:wrap;margin-top:10px}"
    + ".fquick button{border:1px solid var(--line);background:var(--panel2);color:var(--ink);border-radius:12px;padding:7px 11px;font-weight:800;font-size:13px;cursor:pointer;font-family:inherit}"
    + ".fquick button.off{opacity:.45}.fquick button:hover{border-color:var(--accent)}"
    + ".ftitle{position:relative;display:inline-flex;align-items:center;gap:4px;margin-left:8px;font-size:14px;font-weight:900;color:#fff;letter-spacing:1px;background:linear-gradient(110deg,#f97316,#ec4899,#8b5cf6,#f97316);background-size:300% 100%;border-radius:999px;padding:3px 12px;vertical-align:2px;box-shadow:0 0 0 2px rgba(255,255,255,.7),0 0 14px rgba(236,72,153,.55);text-shadow:0 1px 2px rgba(0,0,0,.25);overflow:hidden;animation:ftflow 3s linear infinite,ftglow 1.6s ease-in-out infinite}"
    + ".ftitle::after{content:'';position:absolute;top:0;left:-60%;width:40%;height:100%;background:linear-gradient(100deg,transparent,rgba(255,255,255,.75),transparent);transform:skewX(-20deg);animation:ftshine 2.4s ease-in-out infinite}"
    + ".ftitle.big{font-size:17px;padding:5px 16px}"
    + "@keyframes ftflow{to{background-position:300% 0}}@keyframes ftglow{50%{box-shadow:0 0 0 2px rgba(255,255,255,.9),0 0 24px rgba(236,72,153,.9)}}@keyframes ftshine{0%,40%{left:-60%}80%,100%{left:130%}}"
    + ".fcard.titled{border:2px solid transparent;background:linear-gradient(var(--panel),var(--panel)) padding-box,linear-gradient(110deg,#f97316,#ec4899,#8b5cf6,#f97316) border-box;background-size:auto,300% 100%;animation:ftflow 4s linear infinite}"
    + ".fcard .ftag{position:absolute;left:-4px;top:-8px;font-size:18px;animation:fthop 1.6s ease-in-out infinite}.fcard .fpet{position:relative;overflow:visible}"
    + "@keyframes fthop{50%{transform:translateY(-4px) rotate(-8deg)}}"
    + ".fcan{display:inline-flex;align-items:center;gap:4px;margin-top:6px;border:2px dashed #f59e0b;background:rgba(245,158,11,.12);color:var(--warn);font-weight:900;font-size:12.5px;border-radius:999px;padding:3px 10px;cursor:pointer;font-family:inherit;animation:ftpulse 1.4s ease-in-out infinite}"
    + "@keyframes ftpulse{50%{transform:scale(1.06);box-shadow:0 0 12px rgba(245,158,11,.6)}}"
    + "@media (prefers-reduced-motion:reduce){.ftitle,.ftitle::after,.fcard.titled,.fcard .ftag,.fcan{animation:none!important}}"
    + ".freq{margin-top:10px;background:var(--warn-soft);border-radius:14px;padding:9px 11px;font-size:13.5px;font-weight:700;display:flex;gap:8px;align-items:center;flex-wrap:wrap}"
    + ".emo-grid{display:grid;grid-template-columns:repeat(6,1fr);gap:8px;margin:10px 0}.emo-grid button{font-size:28px;border:1px solid var(--line);background:var(--panel2);border-radius:14px;padding:8px 0;cursor:pointer}"
    + ".say-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px;margin:10px 0}.say-grid button{border:1px solid var(--line);background:var(--panel2);color:var(--ink);border-radius:14px;padding:10px;font-weight:800;font-size:14px;cursor:pointer;font-family:inherit;text-align:left}"
    + ".emo-grid button:hover,.say-grid button:hover{border-color:var(--accent)}"
    + ".gift-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:8px;margin:6px 0 12px}.gift-grid button{border:1px solid var(--line);background:var(--panel2);color:var(--ink);border-radius:14px;padding:10px 8px;cursor:pointer;font-family:inherit;text-align:center}"
    + ".gift-grid button .ic{font-size:26px;display:block}.gift-grid button b{display:block;font-size:13px;margin-top:3px}.gift-grid button small{display:block;font-size:12px;color:var(--ink3);margin-top:2px}.gift-grid button.off{opacity:.45;cursor:not-allowed}"
    + ".evlist{display:flex;flex-direction:column;gap:6px;margin-top:6px}.ev{display:flex;gap:8px;align-items:flex-start;font-size:13.5px;padding:7px 9px;border-radius:12px;background:var(--panel2)}.ev.new{background:var(--accent-soft);font-weight:700}.ev small{margin-left:auto;color:var(--ink3);white-space:nowrap;font-size:11.5px}"
    + ".mates{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}"
    + ".visit-hd{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:8px}"
    + ".petpg .vbadges{margin-top:14px;background:#fffaf0;border:2px solid #f1e3c8;border-radius:14px;padding:10px 12px}.petpg .vbadges>b{color:#5a3a10}"
    + "html.dark .petpg .bondbar,html.dark .petpg .vbadges{background:var(--panel2);border-color:var(--line)}html.dark .petpg .bondbar b,html.dark .petpg .vbadges>b{color:#f9a8d4}html.dark .petpg .bondbar small{color:var(--ink3)}html.dark .petpg .bondbar .bb-today{background:rgba(236,72,153,.18);color:#f9a8d4}"
    + "@media (prefers-reduced-motion:reduce){.qp.qp-vip .qp-body,.qp.qp-vip::after{animation:none}}"
    // 6.1：送礼 / 打招呼 / 收到礼物的飞行动画
    + ".socfly{position:fixed;inset:0;z-index:9000;pointer-events:none;overflow:hidden}"
    + ".socfly i{position:absolute;bottom:-60px;font-style:normal;font-size:40px;animation:socfly 1.7s cubic-bezier(.2,.7,.3,1) forwards}"
    + ".socfly .cap{position:absolute;left:50%;top:38%;transform:translate(-50%,-50%) scale(.6);max-width:86vw;padding:12px 20px;border-radius:22px;background:var(--panel);color:var(--ink);font-weight:900;font-size:17px;text-align:center;box-shadow:0 10px 30px rgba(0,0,0,.22);animation:socfcap 2.2s ease forwards}"
    + ".socfly .big{display:block;font-size:64px;line-height:1.1;margin-bottom:2px}"
    + "@keyframes socfly{0%{transform:translateY(0) scale(.6) rotate(0);opacity:0}15%{opacity:1}100%{transform:translateY(calc(-100vh - 80px)) scale(1.15) rotate(var(--r,20deg));opacity:0}}"
    + "@keyframes socfcap{0%{opacity:0;transform:translate(-50%,-50%) scale(.6)}15%{opacity:1;transform:translate(-50%,-50%) scale(1.08)}25%{transform:translate(-50%,-50%) scale(1)}80%{opacity:1}100%{opacity:0;transform:translate(-50%,-60%) scale(1)}}"
    + "@media (prefers-reduced-motion:reduce){.socfly i{display:none}.socfly .cap{animation:socfcapr 2.2s linear forwards}@keyframes socfcapr{0%,85%{opacity:1;transform:translate(-50%,-50%)}100%{opacity:0}}}";
  var st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);
})();

/* ---------- 徽章送的房间装饰（games.js 的 rmWall / rmFurn / rmRug 会来这里找） ---------- */
window.SOC_RM = {
  b_calendar: function () {
    var g = "", i, j;
    for (j = 0; j < 4; j++) for (i = 0; i < 7; i++) g += '<rect x="' + (12 + i * 14) + '" y="' + (38 + j * 13) + '" width="11" height="10" rx="2" fill="#E8F5E9"/><path d="M' + (14 + i * 14) + " " + (43 + j * 13) + " l3 3 l5 -6" + '" stroke="#2E7D32" stroke-width="1.8" fill="none"/>';
    return '<path d="M345 36 L400 18 L455 36" stroke="#6D4C41" stroke-width="2" fill="none"/><circle cx="400" cy="18" r="3" fill="#6D4C41"/><g transform="translate(340 36)"><rect width="120" height="98" rx="6" fill="#fff" stroke="#B0BEC5" stroke-width="3"/><rect width="120" height="28" rx="5" fill="#E53935"/><text x="60" y="20" text-anchor="middle" font-size="14" font-weight="900" fill="#fff" font-family="sans-serif">全勤 ✓</text>' + g + '<g transform="translate(104 88)"><circle r="12" fill="#FFD54F" stroke="#F9A825" stroke-width="2"/><text y="5" text-anchor="middle" font-size="13" font-weight="900" fill="#8D6E00" font-family="sans-serif">★</text></g></g>';
  },
  b_photo: function () {
    return '<path d="M345 36 L400 16 L455 36" stroke="#6D4C41" stroke-width="2" fill="none"/><circle cx="400" cy="16" r="3" fill="#6D4C41"/><g transform="translate(332 36)"><rect width="136" height="104" rx="6" fill="#F9A825"/><rect x="8" y="8" width="120" height="88" fill="#E1F5FE"/><path d="M8 80 Q60 66 128 76 V96 H8 Z" fill="#AED581"/>'
      + '<circle cx="46" cy="58" r="16" fill="#E9B872"/><circle cx="40" cy="55" r="2.5" fill="#2B1D14"/><circle cx="52" cy="55" r="2.5" fill="#2B1D14"/><path d="M41 63 q5 4 10 0" stroke="#5D4037" stroke-width="2" fill="none"/>'
      + '<rect x="76" y="42" width="34" height="32" rx="9" fill="#8FD3E8"/><rect x="81" y="48" width="24" height="16" rx="4" fill="#102A33"/><rect x="85" y="52" width="5" height="7" rx="2" fill="#7CFFB2"/><rect x="96" y="52" width="5" height="7" rx="2" fill="#7CFFB2"/>'
      + '<path d="M68 30 c-4 -8 -14 -4 -10 4 l10 9 l10 -9 c4 -8 -6 -12 -10 -4 Z" fill="#EC407A"/><rect x="34" y="96" width="68" height="14" rx="4" fill="#5D4037"/><text x="68" y="107" text-anchor="middle" font-size="9.5" font-weight="900" fill="#FFD54F" font-family="sans-serif">LEGEND DUO</text></g>';
  },
  b_podium: function () {
    return '<ellipse cx="600" cy="306" rx="70" ry="8" fill="#000" opacity=".12"/><g transform="translate(540 160)"><rect width="120" height="146" rx="6" fill="#5D4037"/><rect x="8" y="8" width="104" height="122" rx="3" fill="rgba(178,235,242,.55)" stroke="#B2EBF2" stroke-width="2"/>'
      + '<path d="M8 50 H112 M8 92 H112" stroke="#8D6E63" stroke-width="4"/>'
      + '<g transform="translate(36 46)"><path d="M-9 -20 h18 v7 q0 11 -9 13 q-9 -2 -9 -13 Z" fill="#FFD54F" stroke="#F9A825" stroke-width="1.5"/><rect x="-6" y="0" width="12" height="4" fill="#F9A825"/></g>'
      + '<g transform="translate(84 46)"><circle cy="-11" r="9" fill="#90CAF9" stroke="#1E88E5" stroke-width="2"/><text y="-7" text-anchor="middle" font-size="10" font-weight="900" fill="#0D47A1" font-family="sans-serif">1</text></g>'
      + '<g transform="translate(60 88)"><path d="M0 -26 L6 -12 L21 -11 L10 -2 L13 13 L0 5 L-13 13 L-10 -2 L-21 -11 L-6 -12 Z" fill="#FFD54F" stroke="#F9A825" stroke-width="1.5"/></g>'
      + '<rect x="30" y="102" width="60" height="20" rx="3" fill="#FFF8E1"/><text x="60" y="116" text-anchor="middle" font-size="10" font-weight="900" fill="#6D4C41" font-family="sans-serif">荣誉</text><rect x="-4" y="140" width="128" height="8" rx="3" fill="#4E342E"/></g>';
  },
  b_rug_star: function () {
    var g = "", i, a;
    for (i = 0; i < 14; i++) { a = i / 14 * Math.PI * 2; g += '<text x="' + (400 + Math.cos(a) * 200).toFixed(1) + '" y="' + (350 + Math.sin(a) * 21).toFixed(1) + '" text-anchor="middle" font-size="13" fill="#FFE082">★</text>'; }
    return '<ellipse cx="400" cy="345" rx="250" ry="30" fill="#283593"/><ellipse cx="400" cy="345" rx="236" ry="25" fill="none" stroke="#FFD54F" stroke-width="3"/>' + g + '<path d="M400 333 L405 343 L416 344 L408 350 L410 360 L400 355 L390 360 L392 350 L384 344 L395 343 Z" fill="#FFD54F"/>';
  }
};

/* =====================================================================
   学生：宠物页（亲密度条、各级解锁）
   ===================================================================== */
function socialSeg(active) {
  if (!ME || ME.role !== "student") return "";
  var it = [["pet", sT("宠物", "Pet")], ["badges", sT("徽章", "Badges")], ["parts", sT("图鉴", "Parts")], ["pals", sT("好友", "Friends")]];
  return '<div class="seg socseg">' + it.map(function (x) {
    return '<button class="' + (x[0] === active ? "on" : "") + '" onclick="go(\'#/s/' + x[0] + '\')">' + PetRoom4B.icon(x[0]) + '<span>' + x[1] + '</span>' + (x[0] === "pals" ? '<span class="sdot" id="socDot" style="display:none"></span>' : x[0] === "parts" ? '<span class="sdot" id="partDot" style="display:none"></span>' : "") + "</button>";
  }).join("") + "</div>";
}
function socSetDot(n) { var d = document.getElementById("socDot"); if (!d) return; d.textContent = n > 9 ? "9+" : String(n); d.style.display = n > 0 ? "" : "none"; }

function bondBar(p) {
  var lv = p.bond_lv || 1, b = p.bond || 0, today = (PD && PD.bond_today) || 0;
  var tip = sT("<b>❤️ 亲密度</b>：你跟自己宠物的感情，一天最多 +6：<br>· 当天第一次打开宠物页 +1<br>· 喂它（每天前 2 次）+1<br>· 每日 3 题做完 +1<br>· 交 Code、侦探 / 接线过关 +1（每天最多 +2）<br>3 天没来，之后每天 −1，但不会掉级。每升一级解锁新东西；可以按自己的节奏学习。",
    "<b>❤️ Bond</b>: up to +6 a day — open the pet page, feed it (2×), finish Daily 3, submit code or pass a challenge (2×). After 3 days away it drops 1 a day, but never below your current level.");
  var h = '<div class="bondbar"><div class="bb-top"><b>❤️ ' + sT("亲密度", "Bond") + " Lv" + lv + "「" + esc(bondName(lv)) + "」</b>" + tipI(tip) + '<span class="bb-today">' + sT("今天", "Today") + " +" + today + "/6</span></div>";
  if (lv >= 10) h += '<div class="xpbar"><i style="width:100%"></i></div><small>' + sT("满级了！你们是灵魂伙伴 ✨", "Max level! You're soulmates ✨") + "</small>";
  else {
    var cur = BOND_NEED[lv - 1], nxt = BOND_NEED[lv], u = BOND_UNLOCK[lv];
    h += '<div class="xpbar"><i style="width:' + Math.max(0, Math.min(100, Math.round((b - cur) / (nxt - cur) * 100))) + '%"></i></div><small>' + sT("再 ", "") + Math.max(0,nxt - b) + sT(" 点升到 Lv", " more to Lv") + (lv + 1) + "「" + esc(bondName(lv + 1)) + "」 · " + sT("解锁：", "Unlocks: ") + esc(sT(u[0], u[1])) + "</small>";
  }
  if (lv >= 10) h += '<span class="bondtitle">✨ ' + esc(sT("灵魂伙伴", "Soulmates")) + "</span>";
  return h + "</div>";
}

var POKE_N = 0;
function socPoke(p) {
  var lv = p.bond_lv || 1, fx = {};
  POKE_N++;
  if (lv >= 3) { var L = POKE_LINES[IOTPET.isBot(p) ? "bot" : "pet"], x = L[Math.floor(Math.random() * L.length)]; fx.say = sT(x[0], x[1]); }
  if (lv >= 4 && POKE_N % 2 === 0) fx.anim = "spin";
  if (lv >= 6 && POKE_N % 3 === 0) { fx.mood = "smug"; fx.say = sT("哼哼～我最厉害", "Heh~ I'm the best"); }
  return fx;
}

/* 6.1：飞行动画（送出 / 收到都用） */
function socFly(icon, cap, extra) {
  var old = document.querySelector(".socfly"); if (old) old.remove();
  var el = document.createElement("div"); el.className = "socfly"; el.setAttribute("aria-hidden", "true");
  var pool = [icon].concat(extra || ["✨", "💖", "⭐"]), h = "";
  for (var k = 0; k < 12; k++) h += '<i style="left:' + (8 + Math.random() * 84).toFixed(1) + "%;animation-delay:" + (k * 0.08).toFixed(2) + "s;--r:" + Math.round(Math.random() * 60 - 30) + 'deg">' + pool[k % pool.length] + "</i>";
  el.innerHTML = h + '<div class="cap"><span class="big">' + icon + "</span>" + cap + "</div>";
  document.body.appendChild(el);
  setTimeout(function () { el.remove(); }, 2400);
}
// 收到朋友的东西：飞一下 + 宠物跳一下。看过就标记已读（好友红点会跟着消失）
async function socShowReceived() {
  var r; try { r = await sb.rpc("social_home"); } catch (e) { return; }
  if (r.error || !r.data || !r.data.ok) return;
  var got = (r.data.events || []).filter(function (e) { return !e.mine && !e.seen && ["gift", "feed", "emo", "say"].indexOf(e.kind) >= 0; });
  if (!got.length) return;
  var e = got[0], it = e.item && typeof itemOf === "function" ? itemOf(e.item) : null, icon, cap;
  if (e.item && e.item.indexOf("p:") === 0) it = { ic: "🧩", nm: sT("零件碎片", "a part piece") };
  if (e.kind === "gift") { icon = it ? it.ic : "🎁"; cap = esc(e.who) + sT(" 送你 ", " gave you ") + esc(it ? it.nm : sT("礼物", "a gift")) + "！"; }
  else if (e.kind === "feed") { icon = it ? it.ic : "🍖"; cap = esc(e.who) + sT(" 帮你的宠物喂了东西！", " fed your pet!"); }
  else if (e.kind === "emo") { icon = SOC_EMO[e.n] || "👋"; cap = esc(e.who) + sT(" 跟你打招呼！", " says hi!"); }
  else { icon = "💬"; var sy = SOC_SAY[e.n] || ["", ""]; cap = esc(e.who) + "：" + esc(sT(sy[0], sy[1])); }
  if (got.length > 1) cap += '<br><small style="font-weight:700;opacity:.75">' + sT("还有 " + (got.length - 1) + " 个 → 去「好友」看", "+" + (got.length - 1) + " more in Friends") + "</small>";
  socFly(icon, cap, ["🎁", "💖", "✨"]);
  var pe = document.querySelector("#petEl svg"); if (pe) { pe.classList.remove("jump"); void pe.getBBox; pe.classList.add("jump"); }
  sb.rpc("social_seen").then(function () {}, function () {});   // 要 .then() 才会真的送出去
  socSetDot((r.data.requests || []).length);
}

function socAfterPetLoad() {
  if (!PD || !PD.ok) return;
  if (PD.social) socSetDot((PD.social.unseen || 0) + (PD.social.req || 0));
  var p = PD.pet;
  if (p && PD.first_today && (p.bond_lv || 1) >= 2 && !p.hospital && !(window.PetRoom4B&&PetRoom4B.evolving())) {
    // Keep the illustrated actor mounted: the old SVG-only jump was hidden.
    PSAY = sT("嗨！你来了 👋", "Hi! You're here 👋");
    var view = document.getElementById("petView"), room = view && view.querySelector(".room"), epoch = SESSION_EPOCH;
    if (room) {
      var bubble = room.querySelector(".say"); if (!bubble) { bubble = document.createElement("div"); bubble.className = "say"; room.appendChild(bubble); }
      bubble.textContent = PSAY;
      if (window.PetRoom4B) PetRoom4B.react("greet");
      clearTimeout(PSAYT); PSAYT = setTimeout(function () { if (!sessionAlive(epoch)) return; PSAY = null; PMOOD = null; if (location.hash === "#/s/pet" && document.getElementById("petView") === view) { var current = view.querySelector(".room .say"); if (current) current.remove(); } }, 2200);
    }
  }
  if (PD.new_badges && PD.new_badges.length) socCelebrate(PD.new_badges);
  if (typeof partsCheck === "function") partsCheck();
  if (PD.social && PD.social.unseen > 0 && location.hash === "#/s/pet") setTimeout(socShowReceived, PD.first_today ? 2400 : 500);   // 6.1：被送礼也有动画
  // Pet interaction animations remain user-triggered.
}
var SOC_DANCE = null;
function socDanceTimer() {
  if (SOC_DANCE) return;
  SOC_DANCE = setInterval(function () {
    if (location.hash !== "#/s/pet" || !PD || !PD.pet || (PD.pet.bond_lv || 1) < 7 || PEDIT || PSAY || PD.pet.hospital || document.visibilityState !== "visible") return;
    var el = document.querySelector("#petEl svg"); if (!el) return;
    el.classList.remove("dance"); void el.getBoundingClientRect(); el.classList.add("dance");
    setTimeout(function () { el.classList.remove("dance"); }, 1700);
  }, 11000);
}

function socCelebrate(list) {
  var h = "<h2>🏅 " + sT("拿到新徽章！", "New badge!") + '</h2><div class="bdg-new">' + list.map(function (d) {
    var it = d.item && typeof itemOf === "function" ? itemOf(d.item) : null;
    return '<div class="bdg on t' + d.t + '"><span class="ic">' + d.ic + "</span><div><b>" + esc(sT(d.nm, d.en)) + " · " + esc(sT(TIER_NM[d.t][0], TIER_NM[d.t][1])) + "</b><small>" + esc(sT(d.d, d.den)) + "</small>"
      + (it ? '<span class="gift">🎁 ' + sT("送你 ", "Bonus: ") + esc(it.ic + " " + it.nm) + "</span>" : "") + "</div></div>";
  }).join("") + '</div><div class="acts"><button class="btn" onclick="closeSheets();go(\'#/s/badges\')">' + sT("去看我的徽章", "See my badges") + '</button><button class="btn ghost" onclick="closeSheets()">' + sT("好", "OK") + "</button></div>";
  openSheet(h);
}

/* =====================================================================
   学生：🏅 徽章
   ===================================================================== */
var SB = null;
async function stuBadges() {
  $("app").innerHTML = socialSeg("badges") + '<div class="card" id="bdgView"><div class="loading"><i></i><i></i><i></i></div></div>';
  var epoch=SESSION_EPOCH, view=$("bdgView"), r;
  try {if (typeof loadPetItems === "function") await loadPetItems();}catch(e){}
  if(!sessionAlive(epoch) || $("bdgView")!==view) return;
  try {r=await sb.rpc("my_badges");} catch(e){r={error:e};}
  if(!sessionAlive(epoch) || $("bdgView")!==view) return;
  if (r.error || !r.data || !r.data.ok) { $("bdgView").innerHTML = '<div class="err">' + esc(r.error ? friendlyDbError(r.error) : (r.data && r.data.error) || "读不到") + '</div><button class="btn wide" onclick="stuBadges()">↻ ' + cT("重试", "Retry") + '</button>'; return; }
  SB = r.data; SB.pick = (SB.show || []).slice();
  bdgDraw();
  if (SB.new && SB.new.length) socCelebrate(SB.new);
}
function bdgDraw() {
  var el = $("bdgView"); if (!el || !SB) return;
  var defs = SB.defs, have = SB.have || {}, n = Object.keys(have).length, changed = JSON.stringify(SB.pick) !== JSON.stringify(SB.show || []);
  var h = '<div class="row" style="justify-content:space-between"><h1 style="margin:0">🏅 ' + sT("我的徽章", "My badges") + " " + tipI(sT("拿到的徽章会亮起来；金徽章有 🎁 专属装扮。<br>点一下拿到的徽章可以选 <b>⭐ 展示</b>（最多 3 个），好友来参观时会先看到。好友进你房间也看得到你全部的徽章。", "Earned badges light up; gold ones come with a 🎁 exclusive item. Tap earned badges to pick up to 3 to ⭐ show off — friends see them first when they visit.")) + '</h1><span class="pill acc">' + n + " / " + defs.length + "</span></div>";
  h += '<div class="g4-hero"><div><small>'+sT("成就档案","Achievement collection")+'</small><h2>'+n+' / '+defs.length+'</h2><div class="g4-meter"><i style="width:'+(defs.length?Math.min(100,n/defs.length*100):0)+'%"></i></div></div><div><b>'+sT("展示徽章","Featured badges")+' · '+SB.pick.length+'/3</b><small>'+sT("点击已获得的徽章选择或取消展示，记得保存。","Tap earned badges to feature or remove them, then save.")+'</small></div></div>';
  h += '<div class="bdg-show">'  + (SB.pick.length ? SB.pick.map(function (id) { var d = defs.filter(function (x) { return x.id === id; })[0]; return d ? '<span class="bdg-chip">⭐ ' + d.ic + " " + esc(sT(d.nm, d.en)) + "</span>" : ""; }).join("") : '<span class="muted">' + sT("⭐ 还没选展示的徽章", "⭐ No badges picked to show yet") + "</span>")
    + (changed ? '<button class="btn sm" onclick="bdgSave()" ' + (SB.saving?"disabled":"") + '>💾 ' + sT("存展示", "Save") + "</button>" : "") + "</div>";
  BADGE_GROUPS.forEach(function (g) {
    var list = defs.filter(function (d) { return d.g === g[0]; }); if (!list.length) return;
    var got = list.filter(function (d) { return have[d.id]; }).length;
    h += '<h3 style="margin:16px 2px 0">' + esc(sT(g[1], g[2])) + ' <span class="muted">' + got + "/" + list.length + '</span></h3><div class="bdg-grid">' + list.map(function (d) {
      var on = !!have[d.id], it = d.item && typeof itemOf === "function" ? itemOf(d.item) : null, pk = SB.pick.indexOf(d.id) >= 0;
      return '<button type="button" class="bdg t' + d.t + (on ? " on" : " off") + '" aria-pressed="'+pk+'"' + (on?"":" disabled") + (on ? ' onclick="bdgPick(' + jsq(d.id) + ')"' : "") + '><span class="tier">' + esc(sT(TIER_NM[d.t][0], TIER_NM[d.t][1])) + "</span>" + (pk ? '<span class="pick">⭐</span>' : "")
        + '<span class="ic">' + (on ? d.ic : "🔒") + "</span><b>" + esc(sT(d.nm, d.en)) + "</b><small>" + esc(sT(d.d, d.den)) + "</small>"
        + (on ? '<small style="color:var(--ok)">✓ ' + esc(String(have[d.id]).slice(0, 10)) + "</small>" : "")
        + (it ? '<span class="gift">🎁 ' + esc(it.ic + " " + it.nm) + "</span>" : "") + "</button>";
    }).join("") + "</div>";
  });
  el.innerHTML = h;
}
function bdgPick(id) {
  if(!SB || SB.saving || !(SB.have||{})[id]) return;
  var i = SB.pick.indexOf(id);
  if (i >= 0) SB.pick.splice(i, 1);
  else { if (SB.pick.length >= 3) { toast(sT("最多展示 3 个，先点掉一个", "Max 3 — remove one first"), true); return; } SB.pick.push(id); }
  bdgDraw();
}
async function bdgSave() {
  if(!SB || SB.saving) return;
  var model=SB, epoch=SESSION_EPOCH, ids=model.pick.slice();
  model.saving=true; bdgDraw();
  try {
    var r=await sb.rpc("badge_pick",{p_ids:ids});
    if(!sessionAlive(epoch) || SB!==model) return;
    if(r.error || !r.data || !r.data.ok) throw Error(r.error?friendlyDbError(r.error):r.data && r.data.error || "Failed");
    model.show=r.data.show; model.pick=model.show.slice();
    toast(sT("展示已保存","Featured badges saved"));
  } catch(e) {if(sessionAlive(epoch) && SB===model) toast(sT("保存未确认，可重新载入徽章核对。","Save unconfirmed. Reload badges to check."),true);}
  finally {if(sessionAlive(epoch) && SB===model){model.saving=false;bdgDraw();}}
}

/* =====================================================================
   学生：🤝 好友
   ===================================================================== */
var SF = null;
async function stuPals() {
  if (typeof partsDefs === "function") partsDefs();
  $("app").innerHTML = socialSeg("pals") + '<div id="palView"><div class="card"><div class="loading"><i></i><i></i><i></i></div></div></div>';
  if (typeof loadPetItems === "function") await loadPetItems();
  await palLoad(true);
}
async function palLoad(markSeen) {
  var r = await sb.rpc("social_home");
  if (r.error || !r.data || !r.data.ok) { var v = $("palView"); if (v) v.innerHTML = '<div class="card"><div class="err">' + esc(r.error ? friendlyDbError(r.error) : (r.data && r.data.error) || "读不到") + "</div></div>"; return; }
  SF = r.data; palDraw();
  socSetDot(SF.requests.length);
  if (markSeen && SF.unseen > 0) { if (!SF.events.some(function (e) { return !e.mine && !e.seen && ["gift", "feed", "emo", "say"].indexOf(e.kind) >= 0; })) sb.rpc("social_seen").then(function () {}); else socShowReceived(); }   // 要 .then() 才会真的送出去
}
function evText(e, titles) {
  var who = "<b>" + esc(e.who || "?") + "</b>", it = e.item && typeof itemOf === "function" ? itemOf(e.item) : null, itn = it ? esc(it.ic + " " + it.nm) : "";
  if (e.item && e.item.indexOf("p:") === 0) { var pd = typeof PARTS !== "undefined" && PARTS.by[e.item.slice(2)]; itn = "🧩 " + esc(pd ? pd.ic + " " + sT(pd.nm, pd.en) : e.item.slice(2)) + sT(" 碎片", " piece"); }
  var tt = e.item ? "「" + esc(frTitle(titles, e.item)) + "」" : "";
  switch (e.kind) {
    case "friend": return "🤝 " + (e.mine ? sT("你和 ", "You and ") + who + sT(" 成为好友了", " are now friends") : who + sT(" 和你成为好友了！", " is now your friend!"));
    case "gift": return "🎁 " + (e.mine ? sT("你送 ", "You gave ") + who + " " + itn : who + sT(" 送你 ", " gave you ") + itn);
    case "feed": return "🍖 " + (e.mine ? sT("你帮 ", "You fed ") + who + sT(" 的宠物喂了 ", "'s pet ") + itn : who + sT(" 帮你的宠物喂了 ", " fed your pet ") + itn);
    case "say": var s = SOC_SAY[e.n] || ["", ""]; return "💬 " + (e.mine ? sT("你对 ", "You to ") + who + "：" : who + "：") + esc(sT(s[0], s[1]));
    case "emo": return (e.mine ? sT("你给 ", "You sent ") + who + " " : who + sT(" 给你 ", " sent ")) + '<span style="font-size:18px">' + (SOC_EMO[e.n] || "") + "</span>";
    case "title_ask": return "🏷️ " + (e.mine ? sT("你申请跟 ", "You asked ") + who + sT(" 变成", " to be ") + tt : who + sT(" 想跟你变成", " wants to be ") + tt);
    case "title": return "🏷️ " + (e.mine ? sT("你和 ", "You and ") + who + sT(" 现在是", " are now ") + tt : who + sT(" 同意了！你们现在是", " said yes! You're now ") + tt);
    case "title_no": return "🏷️ " + (e.mine ? sT("你没有同意 ", "You declined ") + who + sT(" 的", "'s ") + tt : who + sT(" 没有同意", " declined ") + tt);
    case "title_drop": return "🏷️ " + (e.mine ? sT("你解除了跟 ", "You removed ") + tt + sT("（", " with ") + who + sT("）", "") : who + sT(" 解除了", " removed ") + tt);
    case "lvup": return "⬆️ " + sT("你和 ", "You and ") + who + sT(" 的友情升到 Lv", " reached friendship Lv") + e.n + "「" + esc(frName(e.n)) + "」！";
  }
  return "";
}
function palPetSVG(pet, size) { return pet && window.IOTPET ? IOTPET.svg(pet, { size: size || 72, mood: "happy" }) : '<span style="font-size:34px">🥚</span>'; }
function palFriend(fid) { return SF && SF.friends.filter(function (f) { return f.fid === fid; })[0]; }

function palDraw() {
  var v = $("palView"); if (!v || !SF) return;
  var h = "";
  if (SF.off) h += '<div class="nextbar t-warn"><div class="sp"><b>⏸ ' + sT("老师暂时关了好友功能", "Friends are paused by the teacher") + '</b><div class="muted">' + sT("好友还在，但现在不能加好友、送礼、帮喂、发讯息。", "Your friends are still here, but adding, gifts, feeding and messages are paused.") + "</div></div></div>";
  // 我的好友码 + 加好友
  h += '<div class="card"><div class="row" style="justify-content:space-between;align-items:flex-start"><div><div class="muted">' + sT("我的好友码", "My friend code") + " " + tipI(sT("把好友码给同 Level 的同学，他输入以后，你按同意就成为好友。<br><b>好友码不是 PIN！</b>PIN 是登入用的，绝对不要给别人。", "Give this code to classmates in your Level. When they enter it and you accept, you're friends.<br><b>This is NOT your PIN!</b> Never share your PIN.")) + '</div><div class="fcode">' + esc(SF.code || "—") + '</div></div><button class="btn ghost sm" onclick="palCopy()">📋 ' + sT("复制", "Copy") + "</button></div>";
  h += '<label style="margin-top:10px">' + sT("输入同学的好友码", "Enter a classmate's code") + '</label><div class="row" style="flex-wrap:nowrap"><input id="palCode" maxlength="8" placeholder="KQ4821" style="text-transform:uppercase;font-family:var(--mono);letter-spacing:2px;flex:1;min-width:0" ' + (SF.off ? "disabled" : "") + '><button class="btn" style="width:auto;margin:0;white-space:nowrap;flex:none" onclick="palAdd()" ' + (SF.off ? "disabled" : "") + ">" + sT("申请", "Send") + "</button></div>";
  if (SF.mates.length && !SF.off) h += '<div class="muted" style="margin-top:10px">' + sT("同班同学（点一下申请）", "Classmates (tap to request)") + '</div><div class="mates">' + SF.mates.map(function (m) { return '<button class="chip" onclick="palAddMate(' + jsq(m.sid) + "," + jsq(m.name) + ')">＋ ' + esc(m.name) + "</button>"; }).join("") + "</div>";
  h += "</div>";
  // 别人申请我
  if (SF.requests.length) h += '<div class="card glow"><h3 style="margin-top:0">📨 ' + sT("有人想加你", "Friend requests") + "</h3>" + SF.requests.map(function (q) {
    return '<div class="row" style="justify-content:space-between;padding:6px 0;border-top:1px solid var(--line2)"><div><b>' + esc(q.name) + '</b> <span class="muted">' + esc(q.cls) + '</span></div><div class="row"><button class="btn sm" onclick="palAnswer(' + jsq(q.fid) + ',true)">✓ ' + sT("同意", "Accept") + '</button><button class="btn ghost sm" onclick="palAnswer(' + jsq(q.fid) + ',false)">✕</button></div></div>';
  }).join("") + "</div>";
  // 我的好友
  h += '<h2 style="margin:16px 2px 0">🤝 ' + sT("我的好友", "My friends") + ' <span class="muted">' + SF.friends.length + "</span> " + tipI(sT("<b>🤝 友情值</b>：同一对好友每天最多 +5，不会掉。<br>🎁 送礼 +3（用你的 ⚡ 买装扮 / 家具送他；你每天最多送 3 次，同一个人 1 次）<br>🍖 帮喂 +2（用你的 ⚡ 买食物喂他的宠物，同一个人每天 1 次；住院的不能喂）<br>💬 表情 / 短句 +1（同一个人每天只算 2 次）<br>友情值升级可以申请<b>称呼</b>（兄弟、闺蜜…），对方同意才生效，任何一方都可以解除。", "<b>🤝 Friendship</b>: max +5 per pair per day, never drops. 🎁 Gift +3 (3 a day, 1 per friend) · 🍖 Feed +2 (1 per friend a day) · 💬 Emoji/phrase +1 (counts twice per friend a day). Level up to unlock titles — both must agree.")) + "</h2>";
  if (!SF.friends.length) h += '<div class="card"><div class="empty">' + sT("还没有好友。把你的好友码给同学，或者点上面的同班同学 👆", "No friends yet. Share your code or tap a classmate above 👆") + "</div></div>";
  h += '<div class="v85-friends-grid">';
  SF.friends.forEach(function (f) {
    var cur = FR_NEED[f.lv - 1], pct = f.next ? Math.round((f.pts - cur) / (f.next - cur) * 100) : 100, off = SF.off;
    var canT = !f.title && !f.title_req && !off && Object.keys(SF.titles).some(function (k) { return f.lv >= SF.titles[k][1]; });
    h += '<div class="fcard' + (f.title ? " titled" : "") + '"><div class="ftop"><div class="fpet">' + (f.title ? '<span class="ftag">🏷️</span>' : "") + palPetSVG(f.pet, 70) + '</div><div class="fmain"><b style="font-size:17px">' + esc(f.name) + "</b>" + (f.title ? '<span class="ftitle">' + esc(frTitle(SF.titles, f.title)) + "</span>" : "")
      + "<small>" + (f.same_cls ? "" : esc(f.cls) + " · ") + "🤝 Lv" + f.lv + (f.title ? "" : "「" + esc(frName(f.lv)) + "」") + " · " + f.pts + (f.next ? " / " + f.next : "") + " · " + sT("今天", "today") + " +" + f.today_pts + "/5</small>"
      + '<div class="bar"><i style="width:' + pct + '%"></i></div>' + (canT ? '<button class="fcan" onclick="palTitleSheet(' + jsq(f.fid) + ')">🏷️ ' + sT("可以申请称呼了！", "You can pick a title!") + "</button>" : "") + "</div>"
      + '<button class="btn sm" onclick="go(\'#/s/visit/' + f.fid + '\')">🏠 ' + sT("参观", "Visit") + "</button>"
      + dots(f.name, [["🏷️ " + sT("称呼", "Title"), function () { palTitleSheet(f.fid); }, "", f.title ? sT("现在是「", "Now: 「") + frTitle(SF.titles, f.title) + sT("」· 换一个或解除", "」· change or remove") : f.title_req ? sT("申请中，等对方同意", "Waiting for reply") : sT("友情 Lv", "Friendship Lv") + f.lv + sT("：看看可以申请什么", ": see what you can pick")],
          ["🗑️ " + sT("删除好友", "Remove friend"), function () { palRemove(f.fid); }, "red", sT("友情值和称呼会一起不见", "Friendship points and title will be lost")]]) + "</div>";
    if (f.title_req) {
      h += '<div class="freq">🏷️ ' + (f.title_mine ? sT("你申请了「", "You asked for 「") + esc(frTitle(SF.titles, f.title_req)) + sT("」，等 ", "」, waiting for ") + esc(f.name) + sT(" 同意", "")
        : esc(f.name) + sT(" 想跟你变成「", " wants to be 「") + esc(frTitle(SF.titles, f.title_req)) + "」" + '<button class="btn sm" onclick="palTitleAnswer(' + jsq(f.fid) + ',true)">✓ ' + sT("好啊", "Yes") + '</button><button class="btn ghost sm" onclick="palTitleAnswer(' + jsq(f.fid) + ',false)">' + sT("不要", "No") + "</button>") + "</div>";
    }
    h += '<div class="fquick"><button ' + (off ? 'class="off" disabled' : "") + ' onclick="palSaySheet(' + jsq(f.fid) + ')">💬 ' + sT("打招呼", "Say hi") + "</button>"
      + '<button class="' + (off || !f.gift_ok || !SF.gifts_left ? "off" : "") + '" ' + (off ? "disabled" : "") + ' onclick="palGiftSheet(' + jsq(f.fid) + ')">🎁 ' + sT("送礼", "Gift") + (f.gift_ok ? "" : " ✓") + "</button>"
      + '<button class="' + (off || !f.feed_ok ? "off" : "") + '" ' + (off ? "disabled" : "") + ' onclick="palFeedSheet(' + jsq(f.fid) + ')">🍖 ' + sT("帮喂", "Feed") + (f.feed_ok ? "" : " ✓") + "</button></div></div>";
  });
  h += "</div>";
  if (SF.sent.length) h += '<div class="card" style="margin-top:10px"><div class="muted">⏳ ' + sT("等对方同意", "Waiting for reply") + "</div>" + SF.sent.map(function (q) { return '<div class="row" style="justify-content:space-between;padding:5px 0"><b>' + esc(q.name) + '</b><button class="btn ghost sm" onclick="palRemove(' + jsq(q.fid) + ',true)">' + sT("取消", "Cancel") + "</button></div>"; }).join("") + "</div>";
  // 动态
  var evs = SF.events.filter(function (e) { return evText(e, SF.titles); });
  var unseen = evs.filter(function (e) { return !e.mine && !e.seen; }).length;
  h += foldHTML("pal_ev", unseen > 0, "📬 " + sT("动态", "Activity") + (unseen ? ' <span class="pill acc">' + unseen + " " + sT("新", "new") + "</span>" : ""),
    evs.length ? '<div class="evlist">' + evs.map(function (e) { return '<div class="ev' + (!e.mine && !e.seen ? " new" : "") + '"><span>' + evText(e, SF.titles) + (e.pts > 0 ? ' <span class="pill ok">+' + e.pts + " 🤝</span>" : "") + "</span><small>" + esc(socAgo(e.at)) + "</small></div>"; }).join("") + "</div>" : '<div class="empty">' + sT("还没有动态", "Nothing yet") + "</div>", "card", unseen > 0);
  v.innerHTML = h;
}
function palCopy() {
  var c = SF && SF.code; if (!c) return;
  try { navigator.clipboard.writeText(c).then(function () { toast("📋 " + sT("复制好了：", "Copied: ") + c); }, function () { toast(c); }); } catch (e) { toast(c); }
}
function palMsg(j, ok) { if (!j.ok) { toast(j.error || sT("不成功", "Failed"), true); return false; } if (ok) toast(ok); return true; }
async function palAdd() {
  var c = ($("palCode").value || "").trim(); if (!c) { toast(sT("先输入好友码", "Enter a code first"), true); return; }
  var j = await petApi("friend_request", { p_code: c, p_sid: null });
  if (!palMsg(j, j.friend ? "🤝 " + sT("你和 ", "You and ") + j.name + sT(" 成为好友了！", " are now friends!") : "📨 " + sT("申请送出了，等 ", "Request sent — waiting for ") + j.name + sT(" 同意", ""))) return;
  palLoad();
}
async function palAddMate(sid, name) {
  var j = await petApi("friend_request", { p_code: null, p_sid: sid });
  if (!palMsg(j, j.friend ? "🤝 " + sT("你和 ", "You and ") + name + sT(" 成为好友了！", " are now friends!") : "📨 " + sT("申请送出了，等 ", "Request sent — waiting for ") + name + sT(" 同意", ""))) return;
  palLoad();
}
async function palAnswer(fid, ok) { var j = await petApi("friend_answer", { p_fid: fid, p_ok: ok }); if (!palMsg(j, ok ? "🤝 " + sT("成为好友了！", "You're friends now!") : "")) return; palLoad(); }
async function palRemove(fid, pending) {
  var f = palFriend(fid);
  if (!pending && !(await ask({ title: sT("删除好友？", "Remove friend?"), text: sT("删除以后友情值、称呼都会不见，要重新加才能当好友。", "Friendship points and title will be gone. You'd have to add each other again."), yes: sT("删除", "Remove"), danger: true }))) return;
  var j = await petApi("friend_remove", { p_fid: fid }); if (!palMsg(j, pending ? sT("取消了", "Cancelled") : sT("删除了", "Removed") + (f ? " " + f.name : ""))) return;
  if (/^#\/s\/visit/.test(location.hash)) go("#/s/pals"); else palLoad();
}
async function palAfter() { if (/^#\/s\/visit/.test(location.hash)) { await palLoad(); visitDraw(); } else palLoad(); }

/* --- 💬 表情 / 短句 --- */
function palSaySheet(fid) {
  var f = palFriend(fid); if (!f) return;
  var b = openSheet("<h2>💬 " + sT("跟 ", "To ") + esc(f.name) + sT(" 说", "") + '</h2><div class="muted">' + sT("点一下就送出。同一个人每天前 2 次 +1 🤝", "Tap to send. First 2 per day give +1 🤝") + '</div><div class="emo-grid">'
    + SOC_EMO.map(function (e, i) { return '<button data-k="emo" data-n="' + i + '">' + e + "</button>"; }).join("") + '</div><div class="say-grid">'
    + SOC_SAY.map(function (s, i) { return '<button data-k="say" data-n="' + i + '">' + esc(sT(s[0], s[1])) + "</button>"; }).join("") + "</div>");
  b.querySelectorAll("[data-k]").forEach(function (btn) {
    btn.onclick = async function () {
      var k = btn.getAttribute("data-k"), n = +btn.getAttribute("data-n");
      var j = await petApi("friend_say", { p_fid: fid, p_kind: k, p_n: n });
      if (!j.ok) { palMsg(j); return; }
      b.close(); palAfter();
      socFly(k === "emo" ? SOC_EMO[n] : "💬", sT("送给 ", "Sent to ") + esc(f.name) + "！" + (j.pts ? " +" + j.pts + " 🤝" : ""), ["💌", "✨", "💖"]);
    };
  });
}
/* --- 🎁 送礼 --- */
function socPrice(it) { var s = SF && SF.sale; return (s && s.pct > 0 && (it.slot !== "food" || s.food)) ? Math.round(it.price * (100 - s.pct) / 100) : it.price; }
function palGiftSheet(fid) {
  var f = palFriend(fid); if (!f) return;
  if (!f.gift_ok) { toast(sT("今天已经送过他了，明天再送", "Already gave a gift today"), true); return; }
  if (!SF.gifts_left) { toast(sT("今天已经送了 3 次礼，明天再送", "3 gifts sent today — try tomorrow"), true); return; }
  var petOk = !!(f.pet && SF.my_pet);
  var fam = f.pet && IOTPET.isBot(f.pet) ? "bot" : "pet", owned = f.owned || [], seasons = SF.seasons || [], bones = SF.my_pet ? SF.my_pet.bones : 0;
  var list = !petOk ? [] : IOTPET.ITEMS.filter(function (it) {
    return it.slot !== "food" && !it.earn && !(it.stage != null && !it.price) && (!it.fam || it.fam === fam) && (!it.season || seasons.indexOf(it.season) >= 0)
      && (!it.stage || f.pet.stage >= it.stage) && owned.indexOf(it.id) < 0;
  });
  var h = "<h2>🎁 " + sT("送礼给 ", "Gift for ") + esc(f.name) + '</h2><div class="muted">' + sT("你有", "You have") + " <b>⚡ " + bones + "</b> · " + sT("今天还可以送 ", "Gifts left today: ") + SF.gifts_left + sT(" 次", "") + (petOk ? " · " + sT("只列出 ", "Only things ") + esc(f.pet.name) + sT(" 还没有的", " doesn't have yet") : "") + '</div><div id="giftParts"></div>';
  if (!petOk) h += '<div class="muted" style="margin-top:8px">' + (f.pet ? sT("你要先领养宠物，才能送装扮 / 家具", "Adopt a pet first to gift items") : sT("对方还没领养宠物，只能送碎片", "They have no pet yet — pieces only")) + "</div>";
  else if (!list.length) h += '<div class="empty">' + sT("他什么都有了 😮", "They already have everything 😮") + "</div>";
  var slots = typeof PSLOT !== "undefined" ? PSLOT : {};
  Object.keys(slots).forEach(function (sl) {
    var L = list.filter(function (it) { return it.slot === sl; }); if (!L.length) return;
    h += '<h3 style="margin:12px 2px 4px">' + esc(slots[sl]) + '</h3><div class="gift-grid">' + L.map(function (it) {
      var pr = socPrice(it), poor = bones < pr;
      return '<button class="' + (poor ? "off" : "") + '" data-id="' + esc(it.id) + '"><span class="ic">' + it.ic + "</span><b>" + esc(it.nm) + "</b><small>⚡ " + pr + "</small></button>";
    }).join("") + "</div>";
  });
  var b = openSheet(h);
  if (typeof partGiftHTML === "function") partGiftHTML(fid).then(function (ph) {
    var box = b.querySelector("#giftParts"); if (!box || !ph) return;
    box.innerHTML = ph;
    box.querySelectorAll("[data-part]").forEach(function (btn) { btn.onclick = function () { partGiftSend(fid, btn.getAttribute("data-part"), f, b); }; });
  });
  b.querySelectorAll("[data-id]").forEach(function (btn) {
    btn.onclick = async function () {
      var it = itemOf(btn.getAttribute("data-id")), pr = socPrice(it);
      if (bones < pr) { toast(sT("能量不够：要 ", "Not enough energy: need ") + pr + " ⚡", true); return; }
      if (!(await ask({ title: sT("送这个？", "Send this?"), text: sT("用 ", "Spend ") + pr + " ⚡ " + sT("买 ", "on ") + it.ic + " " + it.nm + sT(" 送给 ", " for ") + f.name + "？", yes: "🎁 " + sT("送", "Send") }))) return;
      var j = await petApi("friend_gift", { p_fid: fid, p_item: it.id });
      if (!j.ok) { palMsg(j); return; }
      b.close(); palAfter();
      socFly(it.ic, "🎁 " + sT("送给 ", "Sent to ") + esc(f.name) + "！" + (j.pts ? " +" + j.pts + " 🤝" : ""), ["🎁", "✨", "💖"]);
    };
  });
}
/* --- 🍖 帮喂 --- */
function palFeedSheet(fid) {
  var f = palFriend(fid); if (!f) return;
  if (!f.pet) { toast(sT("对方还没领养宠物", "They haven't adopted a pet yet"), true); return; }
  if (!SF.my_pet) { toast(sT("你要先领养宠物", "Adopt a pet first"), true); return; }
  if (!f.feed_ok) { toast(sT("今天已经帮他喂过了，明天再来", "Already fed today"), true); return; }
  if (f.pet.hospital) { toast(f.pet.name + sT(" 在住院，要它的主人自己做题接它回家", " is in hospital — its owner has to rescue it"), true); return; }
  if (f.pet.hp >= 100) { toast(f.pet.name + sT(" 已经饱饱的了", " is already full"), true); return; }
  var fam = IOTPET.isBot(f.pet) ? "bot" : "pet", bones = SF.my_pet.bones;
  var list = IOTPET.ITEMS.filter(function (it) { return it.slot === "food" && (!it.fam || it.fam === fam); });
  var h = "<h2>🍖 " + sT("帮 ", "Feed ") + esc(f.name) + sT(" 喂 ", "'s ") + esc(f.pet.name) + '</h2><div class="muted">' + sT("健康", "Health") + " " + f.pet.hp + "% · " + sT("你有", "You have") + " <b>⚡ " + bones + '</b></div><div class="gift-grid">'
    + list.map(function (it) { var pr = socPrice(it); return '<button class="' + (bones < pr ? "off" : "") + '" data-id="' + esc(it.id) + '"><span class="ic">' + it.ic + "</span><b>" + esc(it.nm) + "</b><small>⚡ " + pr + " · " + esc(it.tip || "") + "</small></button>"; }).join("") + "</div>";
  var b = openSheet(h);
  b.querySelectorAll("[data-id]").forEach(function (btn) {
    btn.onclick = async function () {
      var it = itemOf(btn.getAttribute("data-id")), pr = socPrice(it);
      if (bones < pr) { toast(sT("能量不够：要 ", "Not enough energy: need ") + pr + " ⚡", true); return; }
      var j = await petApi("friend_feed", { p_fid: fid, p_item: it.id });
      if (!j.ok) { palMsg(j); return; }
      b.close(); palAfter();
      socFly(it.ic, "🍖 " + sT("帮 ", "Fed ") + esc(f.name) + sT(" 喂好了！", "'s pet!") + (j.pts ? " +" + j.pts + " 🤝" : ""), ["🍖", "💖", "✨"]);
    };
  });
}
/* --- 🏷️ 称呼 --- */
function palTitleSheet(fid) {
  var f = palFriend(fid); if (!f) return;
  var keys = Object.keys(SF.titles).sort(function (a, b) { return SF.titles[a][1] - SF.titles[b][1]; });
  var h = "<h2>🏷️ " + sT("跟 ", "Title with ") + esc(f.name) + sT(" 的称呼", "") + '</h2><div class="muted">' + sT("你申请，对方同意才生效。任何一方都可以解除。现在友情 Lv", "You ask, they must agree. Either of you can remove it. Your friendship: Lv") + f.lv + '</div><div class="actlist">'
    + keys.map(function (k) {
      var t = SF.titles[k], lock = f.lv < t[1], cur = f.title === k;
      return '<button type="button" data-k="' + esc(k) + '" ' + (lock || cur ? 'disabled style="opacity:.5"' : "") + ">" + (cur ? "✓ " : lock ? "🔒 " : "") + esc(sT(t[0], t[2])) + "<small>" + (cur ? sT("现在的称呼", "Current title") : lock ? sT("友情 Lv", "Friendship Lv") + t[1] + sT(" 解锁", " unlocks") : sT("点一下申请", "Tap to ask")) + "</small></button>";
    }).join("") + "</div>" + (f.title || f.title_req ? '<div class="acts"><button class="btn ghost" id="ttDrop">' + (f.title ? sT("解除现在的称呼", "Remove current title") : sT("取消申请", "Cancel request")) + "</button></div>" : "");
  var b = openSheet(h);
  b.querySelectorAll("[data-k]").forEach(function (btn) {
    btn.onclick = async function () {
      var k = btn.getAttribute("data-k");
      var j = await petApi("friend_title_ask", { p_fid: fid, p_key: k });
      if (!palMsg(j, "🏷️ " + sT("申请送出了，等 ", "Asked! Waiting for ") + f.name + sT(" 同意", ""))) return;
      b.close(); palAfter();
    };
  });
  var d = b.querySelector("#ttDrop");
  if (d) d.onclick = async function () { var j = await petApi("friend_title_drop", { p_fid: fid }); if (!palMsg(j, sT("好了", "Done"))) return; b.close(); palAfter(); };
}
async function palTitleAnswer(fid, ok) { var j = await petApi("friend_title_answer", { p_fid: fid, p_ok: ok }); if (!palMsg(j, ok ? "🏷️ " + sT("称呼生效了！", "Title set!") : "")) return; palAfter(); }

/* =====================================================================
   学生：🏠 参观好友的房间
   ===================================================================== */
var SV = null;
async function stuVisit() {
  var fid = (location.hash.split("/")[3] || "");
  $("app").innerHTML = socialSeg("pals") + '<div class="card petpg"><div id="visitView"><div class="loading"><i></i><i></i><i></i></div></div></div>';
  if (typeof loadPetItems === "function") await loadPetItems();
  if (!SF) { var r0 = await sb.rpc("social_home"); if (!r0.error && r0.data && r0.data.ok) SF = r0.data; }
  var r = await sb.rpc("friend_visit", { p_fid: fid });
  if (r.error || !r.data || !r.data.ok) { $("visitView").innerHTML = '<div class="err">' + esc(r.error ? friendlyDbError(r.error) : (r.data && r.data.error) || "读不到") + '</div><button class="btn ghost" onclick="go(\'#/s/pals\')">← ' + sT("回好友", "Back") + "</button>"; return; }
  SV = r.data; visitDraw();
}
function visitDraw() {
  var v = $("visitView"); if (!v || !SV) return;
  var p = SV.pet, f = palFriend(SV.fid), h = '<div class="visit-hd"><button class="btn ghost sm" onclick="go(\'#/s/pals\')">←</button><h1 style="margin:0;color:#5a3a10">🏠 ' + esc(SV.name) + sT(" 的房间", "'s room") + "</h1>"
    + (SV.title ? '<span class="ftitle big">🏷️ ' + esc(frTitle(SF && SF.titles, SV.title)) + "</span>" : "") + '<span class="pill">🤝 Lv' + SV.lv + (SV.title ? "" : "「" + esc(frName(SV.lv)) + "」") + "</span></div>";
  if (!p) h += '<div class="empty">' + esc(SV.name) + sT(" 还没领养宠物 🥚", " hasn't adopted a pet yet 🥚") + "</div>";
  else {
    var hr = new Date().getHours(), keep = window.ROOM_STAGE;
    window.ROOM_STAGE = p.stage;
    var room;
    try { room = roomSVG(p.hospital, hr, p.wear, p.name, p.room, false, IOTPET.isBot(p)); } finally { window.ROOM_STAGE = keep; }
    h += '<div class="room' + (p.hospital ? " hosp" : " p4b-visit "+(IOTPET.isBot(p)?"p4b-tech":"p4b-cottage")+(hr<7||hr>=18?" p4b-night":"")) + ((p.bond_lv || 1) >= 5 ? " neon" : "") + '">' + room + '<div class="petlayer"><div class="petwalk' + (p.hospital || IOTPET.moodOf(p) === "weak" ? " still" : "") + '">' + (p.hospital?IOTPET.svg(p, { size: 300 }):PetRoom4B.character(p,false)) + "</div></div></div>";
    h += '<div class="pbar"><div><small>' + sT("宠物", "Pet") + '</small><div class="pname"><b>' + esc(p.name) + "</b>" + ((p.bond_lv || 1) >= 8 ? '<span class="bondico">💠</span>' : "") + '</div><small style="margin-top:4px">' + esc(IOTPET.spName(p.species) + " · " + IOTPET.stageName(p, p.stage)) + "</small></div>"
      + "<div><small>" + sT("健康", "Health") + '</small><div class="hp">' + hpHearts(p) + "</div>" + (p.hospital ? "<small>🏥 " + sT("住院中", "In hospital") + "</small>" : "") + "</div>"
      + "<div><small>❤️ " + sT("亲密度", "Bond") + "</small><b>Lv" + (p.bond_lv || 1) + "</b><small>" + esc(bondName(p.bond_lv || 1)) + "</small></div></div>";
  }
  // 好友互动
  if (f && SF && !SF.off) h += '<div class="fquick" style="justify-content:center"><button onclick="palSaySheet(' + jsq(f.fid) + ')">💬 ' + sT("打招呼", "Say hi") + '</button><button class="' + (!f.gift_ok || !SF.gifts_left ? "off" : "") + '" onclick="palGiftSheet(' + jsq(f.fid) + ')">🎁 ' + sT("送礼", "Gift") + (f.gift_ok ? "" : " ✓") + '</button><button class="' + (!f.feed_ok ? "off" : "") + '" onclick="palFeedSheet(' + jsq(f.fid) + ')">🍖 ' + sT("帮喂", "Feed") + (f.feed_ok ? "" : " ✓") + "</button></div>";
  // 徽章：先展示的 3 个，再全部
  var defs = SV.defs || [], have = SV.badges || {}, show = (p && p.badge_show) || [], ids = Object.keys(have);
  h += '<div class="vbadges"><b>🏅 ' + esc(SV.name) + sT(" 的徽章", "'s badges") + " " + ids.length + " / " + defs.length + "</b>";
  if (show.length) h += '<div class="bdg-show">' + show.map(function (id) { var d = defs.filter(function (x) { return x.id === id; })[0]; return d ? '<span class="bdg-chip">⭐ ' + d.ic + " " + esc(sT(d.nm, d.en)) + "</span>" : ""; }).join("") + "</div>";
  h += ids.length ? '<div class="bdg-grid">' + defs.filter(function (d) { return have[d.id]; }).map(function (d) {
    return '<div class="bdg on t' + d.t + '"><span class="tier">' + esc(sT(TIER_NM[d.t][0], TIER_NM[d.t][1])) + '</span><span class="ic">' + d.ic + "</span><b>" + esc(sT(d.nm, d.en)) + "</b><small>" + esc(sT(d.d, d.den)) + "</small></div>";
  }).join("") + "</div>" : '<div class="muted" style="margin-top:6px">' + sT("还没有徽章", "No badges yet") + "</div>";
  h += '</div><div id="visitParts"></div>';
  v.innerHTML = h;
  if (typeof partVisitHTML === "function") partVisitHTML(SV.fid).then(function (ph) { var bx = $("visitParts"); if (bx) bx.innerHTML = ph; });
}

/* =====================================================================
   老师：🎮 互动 → 🤝 好友
   ===================================================================== */
var FA = { lv: "", tab: "pairs", d: null };
var FA_LEVELS = ["L1", "L2", "L3", "L4", "L5", "快车道"];
async function pageFriends() {
  if (typeof qgSync === "function") qgSync();
  if (!FA.lv) { var lv = (T && T.classes || []).filter(function (c) { return !c.archived && !c.demo; }).map(function (c) { return c.level; }); FA.lv = FA_LEVELS.filter(function (x) { return lv.indexOf(x) >= 0; })[0] || "L1"; }
  var ip = infoPair("<b>❤️ 亲密度</b>（学生 ↔ 自己的宠物）：一天最多 +6；3 天没来每天 −1，不会掉级；10 级，Lv10 有金色光环。<br>"
    + "<b>🤝 好友</b>：同 Level 才能加（快车道自己一组），用好友码（2 个字母 + 4 个数字，跟 PIN 不一样）或同班同学列表申请，对方同意才算。不能打字，只有固定表情和短句。<br>"
    + "送礼 / 帮喂用学生自己的 ⚡；每人每天最多送 3 次礼，同一个人 1 次；帮喂同一个人每天 1 次；住院的不能帮喂。友情值同一对每天最多 +5，不会掉。<br>"
    + "称呼（兄弟、闺蜜…）要友情值够、对方同意；任何一方都可以解除。<br>"
    + "<b>关掉某个 Level</b>：好友还在，但不能加、送、喂、说、改称呼。<br>"
    + "看「🏅 学生」的 🎁 送 / 收：送很多、几乎没收到的，留意是不是被要求进贡。");
  var h = moreSeg("friends") + '<div class="row" style="margin-top:6px"><h1>🤝 好友 & 徽章</h1>' + ip.btn + "</div>" + ip.box
    + '<div class="seg" style="margin:4px 0 8px">' + FA_LEVELS.map(function (l) { return '<button class="' + (FA.lv === l ? "on" : "") + '" onclick="FA.lv=\'' + l + '\';pageFriends()">' + l + "</button>"; }).join("") + "</div>"
    + '<div id="faMain"><div class="card"><div class="loading"><i></i><i></i><i></i></div></div></div>';
  $("app").innerHTML = h;
  if (typeof partsDefs === "function") await partsDefs();
  var r = await sb.rpc("friends_admin", { p_level: FA.lv });
  if (r.error) { $("faMain").innerHTML = '<div class="card"><div class="err">' + esc(/friends_admin/.test(r.error.message || "") ? "还没跑 setup3k.sql。" : friendlyDbError(r.error)) + "</div></div>"; return; }
  FA.d = r.data; faDraw();
}
function faDraw() {
  var el = $("faMain"), d = FA.d; if (!el || !d) return;
  var off = (d.off || []).indexOf(FA.lv) >= 0, ok = d.pairs.filter(function (p) { return p.status === "ok"; }), pend = d.pairs.length - ok.length;
  var h = '<div class="nextbar ' + (off ? "t-warn" : "t-ok") + '"><div class="sp"><b>' + FA.lv + " 好友功能：" + (off ? "⏸ 关着" : "✅ 开着") + '</b><div class="muted">' + ok.length + " 对好友" + (pend ? " · " + pend + " 个申请还在等" : "") + "</div></div>"
    + '<button class="btn ' + (off ? "" : "ghost ") + 'sm" onclick="faToggle(' + (off ? "true" : "false") + ')">' + (off ? "▶ 打开" : "⏸ 关掉") + "</button></div>";
  h += '<div class="seg" style="margin:4px 0 8px">' + [["pairs", "🤝 好友关系"], ["log", "🎁 纪录"], ["stu", "🏅 学生"]].map(function (t) { return '<button class="' + (FA.tab === t[0] ? "on" : "") + '" onclick="FA.tab=\'' + t[0] + '\';faDraw()">' + t[1] + "</button>"; }).join("") + "</div>";
  if (FA.tab === "pairs") {
    h += '<div class="card">' + (d.pairs.length ? '<div style="overflow:auto"><table class="tbl" style="width:100%;font-size:14px;min-width:560px"><tr><th style="text-align:left">好友</th><th>🤝</th><th>称呼</th><th>状态</th><th></th></tr>'
      + d.pairs.map(function (p, i) {
        return '<tr><td style="text-align:left"><b>' + esc(p.a) + '</b> <span class="muted">' + esc(p.a_cls) + "</span> ⇄ <b>" + esc(p.b) + '</b> <span class="muted">' + esc(p.b_cls) + "</span></td>"
          + '<td class="mono" style="text-align:center">Lv' + p.lv + " · " + p.pts + "</td><td style=\"text-align:center\">" + (p.title ? '<span class="pill acc">' + esc(frTitleZh(d.titles, p.title)) + "</span>" : "") + (p.title_req ? ' <span class="pill warn">申请：' + esc(frTitleZh(d.titles, p.title_req)) + "</span>" : "") + "</td>"
          + '<td style="text-align:center">' + (p.status === "ok" ? '<span class="pill ok">好友</span>' : '<span class="pill warn">等同意</span>') + '</td><td style="text-align:right"><button class="btn ghost sm" onclick="faRemove(' + i + ')">拆掉</button></td></tr>';
      }).join("") + "</table></div>" : '<div class="empty">这个 Level 还没有人加好友</div>') + "</div>";
  } else if (FA.tab === "log") {
    var nm = function (id) { if (id && id.indexOf("p:") === 0) { var pd = typeof PARTS !== "undefined" && PARTS.by[id.slice(2)]; return "🧩 " + (pd ? pd.ic + " " + pd.nm : id.slice(2)) + " 碎片"; } var it = typeof itemOf === "function" ? itemOf(id) : null; return it ? it.ic + " " + it.nm : (id || ""); };
    h += '<div class="card">' + (d.events.length ? '<div class="evlist">' + d.events.map(function (e) {
      var t = e.kind === "gift" ? "🎁 送 " + esc(nm(e.item)) + '（' + e.n + " ⚡）" : e.kind === "feed" ? "🍖 帮喂 " + esc(nm(e.item)) + '（' + e.n + " ⚡）" : e.kind === "title" ? "🏷️ 同意变成「" + esc(frTitleZh(d.titles, e.item)) + "」" : e.kind === "title_drop" ? "🏷️ 解除「" + esc(frTitleZh(d.titles, e.item)) + "」" : "🤝 同意成为好友";
      return '<div class="ev"><span><b>' + esc(e.from || "?") + "</b> → <b>" + esc(e.to || "?") + "</b>　" + t + "</span><small>" + esc(socAgo(e.at)) + "</small></div>";
    }).join("") + "</div>" : '<div class="empty">还没有纪录</div>') + "</div>";
  } else {
    var defs = d.defs, by = {}; defs.forEach(function (x) { by[x.id] = x; });
    h += '<div class="card"><div style="overflow:auto"><table class="tbl" style="width:100%;font-size:14px;min-width:640px"><tr><th style="text-align:left">学生</th><th>好友码</th><th>❤️ 亲密度</th><th style="text-align:left">🏅 徽章</th><th>🤝</th><th>🎁 送 / 收</th></tr>'
      + d.students.map(function (s) {
        var warn = s.gifts >= 10 && s.gifts_got <= 1;
        return '<tr><td style="text-align:left"><b>' + esc(s.name) + '</b> <span class="muted">' + esc(s.cls) + '</span></td><td class="mono" style="text-align:center">' + esc(s.code || "") + "</td>"
          + '<td style="text-align:center">' + (s.has_pet ? "Lv" + s.bond_lv + ' <span class="muted">' + s.bond + "</span>" : '<span class="muted">没宠物</span>') + "</td>"
          + '<td style="text-align:left" title="' + esc(s.badges.map(function (b) { return by[b] ? by[b].nm : b; }).join("、")) + '">' + s.badges.length + " " + s.badges.slice(-10).map(function (b) { return by[b] ? by[b].ic : ""; }).join("") + "</td>"
          + '<td style="text-align:center">' + s.friends + '</td><td style="text-align:center">' + (warn ? '<span class="pill warn">' + s.gifts + " / " + s.gifts_got + "</span>" : s.gifts + " / " + s.gifts_got) + "</td></tr>";
      }).join("") + "</table></div></div>";
  }
  h += '<div class="muted" style="margin:10px 2px">🧪 测试工具在「⚙️ 设定 → 🧪 功能测试」</div>';
  el.innerHTML = h;
}
function frTitleZh(titles, k) { var t = titles && titles[k]; return t ? t[0] : (k || ""); }
async function faToggle(on) {
  var r = await sb.rpc("friends_level_set", { p_level: FA.lv, p_on: on });
  if (r.error) { alertBox(friendlyDbError(r.error)); return; }
  FA.d.off = r.data.off; toast(on ? "▶ " + FA.lv + " 好友功能打开了" : "⏸ " + FA.lv + " 好友功能关掉了"); faDraw();
}
async function faRemove(i) {
  var p = FA.d.pairs[i]; if (!p) return;
  if (!(await ask({ title: "拆掉这对好友？", text: p.a + " ⇄ " + p.b + "\n友情值和称呼会一起不见。他们之后还可以自己重新加。", yes: "拆掉", danger: true }))) return;
  var r = await sb.rpc("friends_admin_remove", { p_id: p.id });
  if (r.error) { alertBox(friendlyDbError(r.error)); return; }
  toast("拆掉了"); pageFriends();
}
async function faTest(a) {
  var sid = $("faStu") && $("faStu").value, fid = $("faPair") && $("faPair").value;
  if (/^bond/.test(a) && !sid) { toast("先选学生（要有宠物）", true); return; }
  if (/^fr/.test(a) && !fid) { toast("先选一对好友", true); return; }
  var r = await sb.rpc("soc_test", { p_student: sid || null, p_fid: fid || null, p_action: a });
  if (r.error || !r.data.ok) { toast(r.error ? friendlyDbError(r.error) : r.data.error, true); return; }
  var o = $("faRes"); if (o) o.innerHTML = (r.data.bond != null ? "❤️ 亲密度 " + r.data.bond + "（Lv" + r.data.lv + "）" : "🤝 友情值 " + r.data.pts + "（Lv" + r.data.lv + "）") + "　→ 用那个学生登入看看（徽章在他下次打开宠物页 / 徽章页时颁发）";
}

async function pzTest(a) {
  var sid = $("pzStu") && $("pzStu").value; if (!sid) { toast("先选学生", true); return; }
  if (a === "clear" && !(await ask({ title: "清空图鉴？", text: "这个学生的碎片、零件卡、套装纪录全部删掉（已经送的套装家具不会收回）。", yes: "清空", danger: true }))) return;
  var r = await sb.rpc("part_test", { p_student: sid, p_action: a });
  if (r.error || !r.data.ok) { toast(r.error ? friendlyDbError(r.error) : r.data.error, true); return; }
  $("pzRes").innerHTML = "🧩 " + esc(r.data.name) + "：手上碎片 " + r.data.frags + " 片 · 零件卡 " + r.data.cards + " 张"
    + (r.data.today != null ? " · 今天活动掉了 " + r.data.today + " / 8 片" + (r.data.today >= 8 ? "（<b>到上限了，今天不会再掉</b>）" : "") : "")
    + (a === "chal" ? "<br>🔄 " + esc(r.data.week || "") + " 的侦探 / 接线已重置（" + (r.data.reset || 0) + " 笔），可以再做一次" + (r.data.reset ? "" : "（本来就没做过）") : "")
    + "　→ 用这个学生登入看看";
}
/* =====================================================================
   老师：⚙️ 设定 → 🧪 功能测试（全部测试工具放这里）
   ===================================================================== */
async function pageTests() {
  var app = $("app");
  app.innerHTML = moreSeg("tests") + '<div class="row" style="margin-top:6px"><h1>🧪 功能测试</h1></div><div class="card"><div class="loading"><i></i><i></i><i></i></div></div>';
  var studs = (T && T.students || []).slice().sort(function (a, b) { return a.name.toLowerCase() < b.name.toLowerCase() ? -1 : 1; });
  var nm = {}; studs.forEach(function (x) { nm[x.id] = x.name; });
  var fr = await sb.from("friendships").select("id,a,b,pts,status").eq("status", "ok");
  var pairs = fr.error ? [] : (fr.data || []);
  if (location.hash !== "#/t/tests") return;
  var opt = function (x) { var c = findClass(x.class_id); return '<option value="' + esc(x.id) + '">' + esc(x.name) + (c ? "（" + esc(c.name) + "）" : "") + "</option>"; };
  var ip = infoPair("这里的按钮会<b>直接改学生的资料</b>。建议开一个自己的测试学生账号（例如「Testing」），只拿它来试。改完用那个学生的名字 + PIN 登入学生页看效果。");
  var h = moreSeg("tests") + '<div class="row" style="margin-top:6px"><h1>🧪 功能测试</h1>' + ip.btn + "</div>" + ip.box;
  h += '<div class="card"><h3 style="margin-top:0">🐾 宠物健康 / 能量</h3><div class="row" style="gap:8px;flex-wrap:wrap;align-items:center"><select id="ptStu">' + studs.map(opt).join("") + "</select>"
    + '<button class="btn ghost sm" onclick="ptDo(\'hosp\')">🏥 打到住院（0%）</button><button class="btn ghost sm" onclick="ptDo(\'hp30\')">30%</button><button class="btn ghost sm" onclick="ptDo(\'hp100\')">100%</button>'
    + '<button class="btn ghost sm" onclick="ptDo(\'day\')">⏩ 过一天（饿 3%）</button><button class="btn ghost sm" onclick="ptDo(\'bones\')">⚡ +500</button></div><div id="ptRes" class="muted" style="margin-top:8px"></div></div>';
  h += '<div class="card"><h3 style="margin-top:0">❤️ 亲密度 ' + tipI("看 10 级解锁效果：Lv2 挥手、Lv4 转圈、Lv5 霓虹边框、Lv6 得意脸、Lv7 跳舞、Lv8 💠、Lv9 Boss 入场特效、Lv10 金色光环。") + '</h3><div class="row" style="gap:8px;flex-wrap:wrap;align-items:center"><select id="faStu">' + studs.map(opt).join("") + "</select>"
    + '<button class="btn ghost sm" onclick="faTest(\'bond100\')">❤️ +100</button><button class="btn ghost sm" onclick="faTest(\'bond_max\')">❤️ 满级</button><button class="btn ghost sm" onclick="faTest(\'bond0\')">❤️ 归零</button></div></div>';
  h += '<div class="card"><h3 style="margin-top:0">🧩 零件碎片 ' + tipI("「集满这套」= 给他自己 Level 那一套每种刚好够合成的碎片（快车道给 L1 套），再登入学生页一张一张按合成，最后一张会送套装家具。") + '</h3><div class="row" style="gap:8px;flex-wrap:wrap;align-items:center"><select id="pzStu">' + studs.map(opt).join("") + "</select>"
    + '<button class="btn ghost sm" onclick="pzTest(\'f5\')">🧩 +5 片随机</button><button class="btn ghost sm" onclick="pzTest(\'set\')">📖 集满这套的碎片</button><button class="btn ghost sm" onclick="pzTest(\'clear\')">🗑 清空图鉴</button><button class="btn ghost sm" onclick="pzTest(\'chal\')">🔄 重置这周侦探 + 接线</button></div><div id="pzRes" class="muted" style="margin-top:8px"></div></div>';
  h += '<div class="card"><h3 style="margin-top:0">🤝 友情值 ' + tipI("要先有一对已经同意的好友。加满就可以试申请称呼。") + "</h3>" + (pairs.length ? '<div class="row" style="gap:8px;flex-wrap:wrap;align-items:center"><select id="faPair">' + pairs.map(function (p) { return '<option value="' + esc(p.id) + '">' + esc(nm[p.a] || "?") + " ⇄ " + esc(nm[p.b] || "?") + "（" + p.pts + "）</option>"; }).join("") + "</select>"
    + '<button class="btn ghost sm" onclick="faTest(\'fr50\')">🤝 +50</button><button class="btn ghost sm" onclick="faTest(\'fr_max\')">🤝 满级（800）</button></div>' : '<div class="muted">还没有好友。先用两个测试学生互加。</div>') + '<div id="faRes" class="muted" style="margin-top:8px"></div></div>';
  app.innerHTML = h;
}
