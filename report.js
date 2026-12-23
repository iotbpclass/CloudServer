/* 自动工程实作课 · 📨 家长月报 + 📷 作品照片（setup3o.sql）
   这个文件两个地方用：
   1) report.html：家长点链接看的月报（不用登入）—— 只用到最上面「共用」那一段
   2) index.html：老师在「📊 追踪表 → 📨 月报」审核、发送；学生在「📊 进度」看自己的月报
   流程：月底最后一堂课上完 → 追踪表亮红点 → 一个一个审核（可以改总结、加照片、写老师的话）→ 📨 一键发送（一个一个开 WhatsApp） */

var REP_B = "report-photos";
var REP_TX = {
  zh: {
    center: "自动工程实作课", title: "学习月报", attend: "出席", of: "{P} / {T} 堂", full: "全勤 🎉", weeks: "这个月做了什么",
    learned: "学到", sk_h: "宠物技能（孩子教会宠物的）", sk_month: "这个月学会 {N} 个新技能", sk_total: "到现在一共学会 {N} 个技能", sk_best: "记得最牢的", sum: "老师的总结", nosum: "（这周没有总结）", photos: "作品照片", words: "老师的话", sign: "—— {T}",
    a_ok: "出席", a_late: "迟到", a_make: "补课", a_abs: "缺席", a_none: "没记录",
    expires: "这个链接到 {D} 失效。需要的话可以存成 PDF（浏览器的「分享 → 打印 / 存成 PDF」）。",
    e_none: "找不到这份月报。请确认链接是完整的，或联络老师。", e_off: "这份月报已经关闭了。需要的话请联络老师。",
    e_exp: "这份月报的链接已经过期了（链接 90 天有效）。需要的话请联络老师再发一次。", e_net: "网络有问题，载入不了。请稍后再试。",
    loading: "载入中…", print: "🖨️ 存成 PDF", prep: "打基础，准备做「{N}」", skill: "技能课",
    low: "这个月来了 {P}/{T} 堂，麻烦家长多鼓励孩子准时来上课。",
    wa: "您好，我是自动工程实作课的{T}。\n{N} 的{M}学习月报在这里：\n{L}\n（链接 90 天内有效）谢谢！"
  },
  en: {
    center: "自动工程实作课 · Automation Engineering Class", title: "Monthly Report", attend: "Attendance", of: "{P} of {T} classes", full: "Full attendance 🎉", weeks: "What we built this month",
    learned: "Learned", sk_h: "Pet skills (taught by your child)", sk_month: "{N} new skills learned this month", sk_total: "{N} skills learned so far", sk_best: "Remembers best", sum: "Teacher's notes", nosum: "(No notes for this week)", photos: "Project photos", words: "A word from the teacher", sign: "— {T}",
    a_ok: "Present", a_late: "Late", a_make: "Make-up", a_abs: "Absent", a_none: "Not recorded",
    expires: "This link works until {D}. You can save it as a PDF (browser Share → Print / Save as PDF).",
    e_none: "We couldn't find this report. Please check the link is complete, or contact the teacher.", e_off: "This report has been closed. Please contact the teacher if you need it.",
    e_exp: "This report link has expired (links last 90 days). Please ask the teacher to send it again.", e_net: "Network problem — couldn't load. Please try again later.",
    loading: "Loading…", print: "🖨️ Save as PDF", prep: "Building skills for: {N}", skill: "Skills class",
    low: "Attended {P} of {T} classes this month. Please encourage your child to come to class on time.",
    wa: "Hello, this is {T} from 自动工程实作课 (Automation Engineering Class).\nHere is {N}'s report for {M}:\n{L}\n(The link works for 90 days.) Thank you!"
  },
  ms: {
    center: "自动工程实作课 · Kelas Kejuruteraan Automasi", title: "Laporan Bulanan", attend: "Kehadiran", of: "{P} daripada {T} kelas", full: "Hadir penuh 🎉", weeks: "Apa yang dibina bulan ini",
    learned: "Dipelajari", sk_h: "Kemahiran haiwan peliharaan (diajar oleh anak anda)", sk_month: "{N} kemahiran baharu bulan ini", sk_total: "{N} kemahiran setakat ini", sk_best: "Paling diingati", sum: "Catatan guru", nosum: "(Tiada catatan minggu ini)", photos: "Foto projek", words: "Kata-kata guru", sign: "— {T}",
    a_ok: "Hadir", a_late: "Lewat", a_make: "Kelas ganti", a_abs: "Tidak hadir", a_none: "Tiada rekod",
    expires: "Pautan ini sah sehingga {D}. Anda boleh simpan sebagai PDF (Kongsi → Cetak / Simpan sebagai PDF).",
    e_none: "Laporan ini tidak dijumpai. Sila pastikan pautan lengkap, atau hubungi guru.", e_off: "Laporan ini telah ditutup. Sila hubungi guru jika perlu.",
    e_exp: "Pautan laporan ini telah tamat tempoh (sah 90 hari). Sila minta guru hantar semula.", e_net: "Masalah rangkaian — tidak dapat dimuatkan. Sila cuba lagi.",
    loading: "Memuatkan…", print: "🖨️ Simpan PDF", prep: "Membina kemahiran untuk: {N}", skill: "Kelas kemahiran",
    low: "Hadir {P} daripada {T} kelas bulan ini. Mohon galakkan anak datang ke kelas tepat pada masanya.",
    wa: "Selamat sejahtera, saya {T} dari 自动工程实作课 (Kelas Kejuruteraan Automasi).\nIni laporan bulanan {N} untuk {M}:\n{L}\n(Pautan sah selama 90 hari.) Terima kasih!"
  }
};
var REP_MON = {
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
  ms: ["Januari", "Februari", "Mac", "April", "Mei", "Jun", "Julai", "Ogos", "September", "Oktober", "November", "Disember"]
};
var REP_LANGS = [["zh", "中文"], ["en", "English"], ["ms", "BM"]];
function repT(lang, k) { var t = REP_TX[lang] || REP_TX.zh; return t[k] != null ? t[k] : (REP_TX.zh[k] || k); }
function repE(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
function repMonthLabel(m, lang) {   // m = "2026-11"
  var y = +m.slice(0, 4), mo = +m.slice(5, 7);
  if (lang === "en" || lang === "ms") return REP_MON[lang][mo - 1] + " " + y;
  return y + " 年 " + mo + " 月";
}
function repDateLabel(d, lang) {    // "2026-11-07" → 11/7（中文）、7 Nov
  if (!d) return "";
  var mo = +d.slice(5, 7), dd = +d.slice(8, 10);
  if (lang === "en" || lang === "ms") return dd + " " + REP_MON[lang][mo - 1].slice(0, 3);
  return mo + "/" + dd;
}
// 那一周给家长看的标题：作品周 = 作品名；技能周 = 「打基础，准备做 X」（X = 下一个作品）
function repWorkLabel(x, lang) {
  if (x.skill) return "🔧 " + (x.work ? repT(lang, "prep").replace("{N}", x.work) : repT(lang, "skill"));
  return x.work || x.topic || "";
}
function repAtt(a, lang) { return a === "✓" ? ["ok", repT(lang, "a_ok")] : a === "迟" ? ["late", repT(lang, "a_late")] : a === "补" ? ["make", repT(lang, "a_make")] : a === "缺" ? ["abs", repT(lang, "a_abs")] : ["none", repT(lang, "a_none")]; }

(function () {
  var css = ""
    + ".rp{--rp-ink:#0f172a;--rp-ink2:#475569;--rp-line:#e2e8f0;--rp-acc:#0891b2;--rp-acc2:#6366f1;color:var(--rp-ink);font-family:system-ui,-apple-system,'Segoe UI','PingFang SC','Microsoft YaHei',sans-serif;max-width:720px;margin:0 auto;line-height:1.7}"
    + ".rp *{box-sizing:border-box}"
    + ".rp-hd{position:relative;overflow:hidden;border-radius:24px;padding:28px 24px 24px;color:#e6faff;background:#0b1224;background-image:linear-gradient(rgba(34,211,238,.09) 1px,transparent 1px),linear-gradient(90deg,rgba(34,211,238,.09) 1px,transparent 1px),radial-gradient(500px 220px at 100% 0%,rgba(99,102,241,.55),transparent 70%),radial-gradient(400px 200px at 0% 100%,rgba(8,145,178,.5),transparent 70%);background-size:22px 22px,22px 22px,auto,auto}"
    + ".rp-hd small{display:block;font-size:12.5px;letter-spacing:.06em;color:#67e8f9;font-weight:700}"
    + ".rp-hd h1{margin:6px 0 2px;font-size:25px;line-height:1.25;color:#fff}"
    + ".rp-hd .rp-who{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:10px;font-size:15px}"
    + ".rp-hd .rp-who b{font-size:19px;color:#fff}.rp-hd .lv{font-size:12px;font-weight:800;border:1px solid rgba(103,232,249,.6);color:#a5f3fc;border-radius:999px;padding:1px 9px}"
    + ".rp-card{background:#fff;border:1px solid var(--rp-line);border-radius:22px;padding:20px;margin-top:14px;box-shadow:0 3px 20px rgba(15,23,42,.06)}"
    + ".rp-card h2{margin:0 0 10px;font-size:15px;color:var(--rp-ink2);letter-spacing:.03em}"
    + ".rp-att{display:flex;align-items:center;gap:14px;flex-wrap:wrap}"
    + ".rp-big{font-size:34px;font-weight:900;line-height:1;background:linear-gradient(90deg,var(--rp-acc),var(--rp-acc2));-webkit-background-clip:text;background-clip:text;color:transparent;font-variant-numeric:tabular-nums}"
    + ".rp-full{font-weight:800;color:#059669;background:#d1fae5;border-radius:999px;padding:3px 11px;font-size:13px}"
    + ".rp-dots{display:flex;gap:6px;flex-wrap:wrap;margin-top:12px}"
    + ".rp-dot{display:flex;flex-direction:column;align-items:center;gap:2px;min-width:52px;padding:6px 6px 5px;border-radius:12px;font-size:11.5px;font-weight:700;border:1px solid var(--rp-line);color:var(--rp-ink2)}"
    + ".rp-dot i{font-style:normal;font-size:15px;font-weight:900}"
    + ".rp-dot.ok,.rp-dot.late,.rp-dot.make{background:#ecfeff;border-color:#a5f3fc;color:#0e7490}.rp-dot.abs{background:#fef2f2;border-color:#fecaca;color:#b91c1c}"
    + ".rp-wk{border-top:1px dashed var(--rp-line);padding-top:12px;margin-top:12px}.rp-wk:first-of-type{border-top:0;padding-top:0;margin-top:0}"
    + ".rp-wk .h{display:flex;align-items:center;gap:8px;flex-wrap:wrap}"
    + ".rp-wk .w{font-family:ui-monospace,Menlo,Consolas,monospace;font-weight:900;color:#fff;background:linear-gradient(90deg,var(--rp-acc),var(--rp-acc2));border-radius:8px;padding:1px 8px;font-size:13px}"
    + ".rp-wk .d{color:var(--rp-ink2);font-size:13px}.rp-wk .t{font-weight:800;flex:1;min-width:140px}"
    + ".rp-tag{font-size:11.5px;font-weight:800;border-radius:999px;padding:1px 8px;background:#f1f5f9;color:var(--rp-ink2)}.rp-tag.abs{background:#fef2f2;color:#b91c1c}"
    + ".rp-learn{margin-top:6px;font-size:14.5px;background:#f0f9ff;border:1px solid #bae6fd;border-radius:10px;padding:6px 10px}.rp-learn b{color:#0369a1;margin-right:6px}"
    + ".rp-skc{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}.rp-skc span{font-size:13px;font-weight:700;border-radius:999px;padding:3px 10px;background:#ecfdf5;color:#047857;border:1px solid #a7f3d0}.rp-skn{font-size:15px;font-weight:800;margin:2px 0}.rp-skn small{font-weight:600;color:var(--rp-ink2);margin-left:8px}"
    + ".rp-sum{white-space:pre-wrap;margin-top:6px;font-size:15px}.rp-sum.no{color:#94a3b8;font-size:13.5px}"
    + ".rp-ph{display:grid;grid-template-columns:repeat(2,1fr);gap:8px;margin-top:10px}"
    + ".rp-ph a{display:block;border-radius:12px;overflow:hidden;background:#f1f5f9;aspect-ratio:4/3;border:1px solid var(--rp-line)}"
    + ".rp-ph img{width:100%;height:100%;object-fit:cover;display:block}"
    + ".rp-words{position:relative;font-size:15.5px;white-space:pre-wrap;padding-left:14px;border-left:4px solid var(--rp-acc)}"
    + ".rp-sign{text-align:right;font-weight:800;color:var(--rp-ink2);margin-top:10px}"
    + ".rp-foot{text-align:center;color:#94a3b8;font-size:12px;margin:16px 6px 6px}"
    + ".rp-btn{display:inline-flex;align-items:center;gap:6px;border:1px solid var(--rp-line);background:#fff;color:var(--rp-ink);border-radius:12px;padding:8px 14px;font-weight:800;cursor:pointer;font-size:14px;font-family:inherit}"
    + "@media print{.rp-btn,.rp-noprint{display:none!important}.rp-card{box-shadow:none;break-inside:avoid}.rp-hd{-webkit-print-color-adjust:exact;print-color-adjust:exact}}"
    // 老师页
    + ".rp-row{display:flex;align-items:center;gap:10px;padding:10px 12px;border:1px solid var(--line);border-radius:14px;background:var(--panel);margin-top:8px;cursor:pointer;position:relative;transition:border-color .15s}"
    + ".rp-row:hover{border-color:var(--accent)}.rp-row .nm{flex:1;min-width:0}.rp-row .nm b{display:block;font-size:15px}.rp-row .nm small{color:var(--ink3);font-size:12.5px}"
    + ".rp-misses{display:flex;flex-wrap:wrap;gap:4px;margin-top:4px}.rp-miss{font:inherit;font-size:11.5px;font-weight:800;padding:2px 8px;border-radius:99px;border:1px dashed #f59e0b;background:color-mix(in srgb,#f59e0b 12%,var(--panel));color:var(--ink);cursor:pointer}.rp-miss:hover{border-style:solid}"
    + ".rp-row{padding-left:18px}.rp-row .rdot{position:absolute;top:50%;margin-top:-4px;left:6px;width:8px;height:8px;border-radius:50%;background:#ef4444;box-shadow:0 0 0 2px var(--panel)}"
    + ".chip{position:relative}.chip .cdot{position:absolute;top:5px;right:6px;width:8px;height:8px;border-radius:50%;background:#ef4444;box-shadow:0 0 0 2px var(--panel)}"
    + ".rp-edw{border:1px solid var(--line);border-radius:14px;padding:10px 12px;margin-top:10px;background:var(--panel2)}"
    + ".rp-edw .h{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:14px}.rp-edw textarea{min-height:64px;margin-top:6px}"
    + ".rp-tph{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px}"
    + ".rp-tph .p{position:relative;width:84px;height:64px;border-radius:10px;overflow:hidden;background:var(--panel);border:1px solid var(--line)}"
    + ".rp-tph .p img{width:100%;height:100%;object-fit:cover;display:block}"
    + ".rp-tph .p button{position:absolute;top:2px;right:2px;width:22px;height:22px;border-radius:50%;border:0;background:rgba(0,0,0,.6);color:#fff;font-size:12px;cursor:pointer;line-height:22px;padding:0}"
    + ".rp-tph .add{width:84px;height:64px;border-radius:10px;border:1.5px dashed var(--accent);background:transparent;color:var(--accent);font-weight:800;cursor:pointer;font-size:13px;font-family:inherit}"
    + ".rp-btn-hot{position:relative}.rp-btn-hot::after{content:'';position:absolute;top:-3px;right:-3px;width:10px;height:10px;border-radius:50%;background:#ef4444;box-shadow:0 0 0 2px var(--panel)}"
    + ".rp-bat{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px;margin-top:10px}"
    + ".rp-bat .b{border:1px solid var(--line);border-radius:14px;overflow:hidden;background:var(--panel2)}.rp-bat .b.on{border-color:var(--ok)}"
    + ".rp-bat img{width:100%;aspect-ratio:4/3;object-fit:cover;display:block}.rp-bat select{border-radius:0;border:0;border-top:1px solid var(--line)}"
    + ".rp-q{display:flex;align-items:center;gap:8px;padding:8px 10px;border-radius:12px;background:var(--panel2);margin-top:6px;font-size:14px}.rp-q span{flex:1}"
    + ".rp-q.done{opacity:.6}.rp-q.cur{outline:2px solid var(--accent)}";
  var st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);
})();

/* ---------- 共用：画出一份月报（家长看到的样子） ----------
   d = { name, level, cls, month:"2026-11", total, present, weeks:[{w,date,work,skill,att,sum,ph:[path]}]（旧版有 topic）, teacher }
   照片先放 data-p，画好之后再用 repFillPhotos() 换成真的网址 */
function repRender(d, words, lang, expires) {
  lang = REP_TX[lang] ? lang : "zh";
  var T = function (k) { return repT(lang, k); };
  var h = '<div class="rp" lang="' + (lang === "zh" ? "zh" : lang) + '">';
  h += '<div class="rp-hd"><small>' + repE(T("center")) + "</small><h1>📨 " + repE(T("title")) + " · " + repE(repMonthLabel(d.month, lang)) + "</h1>"
    + '<div class="rp-who"><b>' + repE(d.name) + '</b><span class="lv">' + repE(d.level) + "</span>" + (d.cls ? '<span style="opacity:.8">' + repE(d.cls) + "</span>" : "") + "</div></div>";
  var weeks = d.weeks || [];
  h += '<div class="rp-card"><h2>🙋 ' + repE(T("attend")) + '</h2><div class="rp-att"><span class="rp-big">' + repE(T("of").replace("{P}", d.present).replace("{T}", d.total)) + "</span>"
    + (d.total && d.present >= d.total ? '<span class="rp-full">' + repE(T("full")) + "</span>" : "") + "</div>"
    + '<div class="rp-dots">' + weeks.map(function (x) { var a = repAtt(x.att, lang); return '<span class="rp-dot ' + a[0] + '"><i>' + (a[0] === "abs" ? "✕" : a[0] === "none" ? "·" : "✓") + "</i>" + repE(repDateLabel(x.date, lang) || x.w) + "</span>"; }).join("") + "</div></div>";
  h += '<div class="rp-card"><h2>🛠️ ' + repE(T("weeks")) + "</h2>";
  weeks.forEach(function (x) {
    var a = repAtt(x.att, lang);
    h += '<div class="rp-wk"><div class="h"><span class="w">' + repE(x.w) + '</span><span class="d">' + repE(repDateLabel(x.date, lang)) + '</span><span class="t">' + repE(repWorkLabel(x, lang)) + "</span>"
      + (a[0] === "abs" ? '<span class="rp-tag abs">' + repE(a[1]) + "</span>" : "") + "</div>"
      + (x.learn ? '<div class="rp-learn"><b>📘 ' + repE(T("learned")) + "</b>" + repE(x.learn) + "</div>" : "")
      + (x.sum ? '<div class="rp-sum">' + repE(x.sum) + "</div>" : '<div class="rp-sum no">' + repE(T("nosum")) + "</div>")
      + ((x.ph || []).length ? '<div class="rp-ph">' + x.ph.map(function (p) { return '<a data-p="' + repE(p) + '" target="_blank" rel="noopener"><img data-p="' + repE(p) + '" alt="' + repE(T("photos")) + '" loading="lazy"></a>'; }).join("") + "</div>" : "")
      + "</div>";
  });
  h += "</div>";
  if (words && words.trim()) h += '<div class="rp-card"><h2>💬 ' + repE(T("words")) + '</h2><div class="rp-words">' + repE(words.trim()) + "</div>"
    + (d.teacher ? '<div class="rp-sign">' + repE(T("sign").replace("{T}", d.teacher)) + "</div>" : "") + "</div>";
  if (expires) h += '<div class="rp-foot">' + repE(T("expires").replace("{D}", String(expires).slice(0, 10))) + "</div>";
  return h + "</div>";
}
// 把 data-p 的照片换成签过名的网址（家长：只有月报里的照片签得到；老师：全部）
async function repFillPhotos(root, client) {
  var els = root.querySelectorAll("[data-p]"), paths = [];
  els.forEach(function (e) { var p = e.getAttribute("data-p"); if (paths.indexOf(p) < 0) paths.push(p); });
  if (!paths.length) return;
  var map = await repSign(paths, client);
  els.forEach(function (e) { var u = map[e.getAttribute("data-p")]; if (!u) return; if (e.tagName === "IMG") e.src = u; else e.href = u; });
}
var REP_URL = {};
async function repSign(paths, client) {
  client = client || (typeof sb !== "undefined" ? sb : null);
  var map = {}, need = [], now = Date.now();
  paths.forEach(function (p) { var c = REP_URL[p]; if (c && c.t > now) map[p] = c.u; else need.push(p); });
  if (!need.length || !client) return map;
  try {
    var r = await client.storage.from(REP_B).createSignedUrls(need, 3600);
    (r.data || []).forEach(function (x) { var u = x.signedUrl || x.signedURL; if (u && x.path) { map[x.path] = u; REP_URL[x.path] = { u: u, t: now + 3000000 }; } });
  } catch (e) {}
  var miss = need.filter(function (p) { return !map[p]; });
  await Promise.all(miss.map(async function (p) {
    try { var r = await client.storage.from(REP_B).createSignedUrl(p, 3600); var u = r.data && (r.data.signedUrl || r.data.signedURL); if (u) { map[p] = u; REP_URL[p] = { u: u, t: now + 3000000 }; } } catch (e) {}
  }));
  return map;
}

/* =================================================================
   以下只有 index.html（老师 / 学生）用
   ================================================================= */
var REP = { rows: [], missing: false, at: 0, month: {}, cur: null };

async function repLoad() {
  if (typeof ME === "undefined" || !ME || ME.role !== "teacher") return;
  var r = await sb.from("monthly_reports").select("id,student_id,month,class_id,status,lang,words,token,revoked,expires_at,views,last_view,sent_at,reviewed_at,updated_at");
  if (r.error) { REP.missing = /monthly_reports/.test(r.error.message || "") || r.error.code === "42P01" || r.error.code === "PGRST205"; if (!REP.missing) toast("月报载入失败：" + friendlyDbError(r.error), true); return false; }
  REP.missing = false; REP.rows = r.data || []; REP.at = Date.now(); return true;
}
function repKey(sid, m) { return sid + "|" + m; }
function repRow(sid, m) { for (var i = 0; i < REP.rows.length; i++) { var x = REP.rows[i]; if (x.student_id === sid && String(x.month).slice(0, 7) === m) return x; } return null; }
function repPut(row) {
  if (!row || !row.id) return;
  for (var i = 0; i < REP.rows.length; i++) if (REP.rows[i].id === row.id) { REP.rows[i] = row; return; }
  REP.rows.push(row);
}
function repToday() { return typeof todayMYT === "function" ? todayMYT() : new Date().toISOString().slice(0, 10); }
function repMonthAdd(m, k) { var y = +m.slice(0, 4), mo = +m.slice(5, 7) - 1 + k; y += Math.floor(mo / 12); mo = ((mo % 12) + 12) % 12; return y + "-" + ("0" + (mo + 1)).slice(-2); }
function repMonthEnd(m) { var d = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0)); return d.toISOString().slice(0, 10); }
function repSessIn(c, m) {   // 这个班这个月上过 / 排了哪几周：[{w,date}]
  var s = c.sessions || {}, out = [];
  Object.keys(s).forEach(function (w) { if (String(s[w] || "").slice(0, 7) === m) out.push({ w: w, date: s[w] }); });
  return out.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : weekNum(a.w) - weekNum(b.w); });
}
// 一个学生这个月的周：班上这个月的课 + 他自己这个月有出席纪录的（补课等）
function repWeeks(s, c, m) {
  var list = c ? repSessIn(c, m) : [], seen = {}, P = (T.progress[s.id] || {});
  list.forEach(function (x) { seen[x.w] = 1; });
  Object.keys(P).forEach(function (w) { var p = P[w]; if (!seen[w] && p && p.attend && String(p.date || "").slice(0, 7) === m) { list.push({ w: w, date: p.date }); seen[w] = 1; } });
  var today = repToday();
  list = list.filter(function (x) { return x.date <= today; });
  return list.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
}
// 这个月可以发了吗：月份过了，或者这个月最后一个星期的课已经上了
function repMonthReady(c, m) {
  var ss = repSessIn(c, m), today = repToday();
  if (!ss.length) return false;
  if (m < today.slice(0, 7)) return true;
  if (m > today.slice(0, 7)) return false;
  var last = ss[ss.length - 1].date, end = repMonthEnd(m);
  var wk = new Date(Date.parse(end + "T00:00:00Z") - 6 * 86400000).toISOString().slice(0, 10);
  return last <= today && last >= wk;
}
function repEligible(c, m) { return studentsOf(c).filter(function (s) { return repWeeks(s, c, m).length > 0; }); }
function repDone(row) { return row && (row.status === "sent" || row.status === "skip"); }
// 要处理的月份（上个月 + 这个月）
function repDueMonths(c) {
  if (REP.missing || !c || c.archived || c.demo) return [];
  var cur = repToday().slice(0, 7), out = [];
  [repMonthAdd(cur, -1), cur].forEach(function (m) {
    if (!repMonthReady(c, m)) return;
    var n = repEligible(c, m).filter(function (s) { return !repDone(repRow(s.id, m)); }).length;
    if (n) out.push({ m: m, n: n });
  });
  return out;
}
function repDueAny() { return false &&  !!(T && !REP.missing && T.classes.some(function (c) { return repDueMonths(c).length > 0; })); }
function repRepaintNav() { if (typeof paintNav === "function" && /^#\/t\//.test(location.hash)) paintNav("t", TEACHER_NAV, navActive(), navDots()); }

/* ---------- 追踪表 → 📨 月报 ---------- */
function repMonthsOf(c) {
  var set = {}, today = repToday();
  Object.keys(c.sessions || {}).forEach(function (w) { var d = String(c.sessions[w] || ""); if (d && d <= today) set[d.slice(0, 7)] = 1; });
  return Object.keys(set).sort().reverse().slice(0, 6);
}
function repTabHTML(c) {
  if (REP.missing) return '<div class="card"><div class="err">还没跑 setup3o.sql（家长月报）。跑完重新整理就有了。</div></div>';
  var months = repMonthsOf(c), due = repDueMonths(c), dueM = due.map(function (x) { return x.m; });
  var ip = infoPair("每个月<b>最后一堂课上完</b>，这里会亮红点。<br>流程：点学生 → 看一下、改一改（总结、照片、老师的话）→ <b>✅ 审核好了</b> → 全部审核完按 <b>📨 一键发送</b>（会一个一个打开 WhatsApp，讯息和链接都写好了，你按送出就好）。<br>"
    + "家长点链接就看得到，不用登入；链接 <b>90 天</b>后失效，随时可以关掉。<br>月报内容：出席、每周的总结、作品照片（硬件）、老师的话。系统帮你翻译的是固定的字（标题、出席…），你写的总结、老师的话照你写的显示，作品名字目前只有中文。<br>作品周显示作品名字；技能周显示「打基础，准备做（下一个作品）」。");
  var h = '<div class="row" style="margin-top:10px"><b>' + esc(c.name) + "</b> 的家长月报 " + ip.btn + "</div>" + ip.box;
  if (!months.length) return h + '<div class="card"><div class="empty">这个班还没有上过课的日期。开始上课以后，每个月会在这里出月报。</div></div>';
  var m = REP.month[c.id];
  if (!m || months.indexOf(m) < 0) m = REP.month[c.id] = dueM[0] || months[0];
  h += '<div class="seg" style="margin-top:8px;flex-wrap:wrap">' + months.map(function (x) {
    return '<button class="' + (x === m ? "on" : "") + '" onclick="repSetMonth(' + jsq(c.id) + "," + jsq(x) + ')">' + esc(repMonthLabel(x, "zh").replace(/^\d+ 年 /, "")) + (dueM.indexOf(x) >= 0 ? '<span class="segdot"></span>' : "") + "</button>";
  }).join("") + "</div>";
  var list = repEligible(c, m), ready = repMonthReady(c, m);
  var nOk = 0, nSent = 0, nSkip = 0, nTodo = 0, firstTodo = null;
  list.forEach(function (s) { var r = repRow(s.id, m), st = r ? r.status : "draft"; if (st === "ok") nOk++; else if (st === "sent") nSent++; else if (st === "skip") nSkip++; else { nTodo++; if (!firstTodo) firstTodo = s; } });
  if (!list.length) return h + '<div class="card"><div class="empty">' + esc(repMonthLabel(m, "zh")) + " 还没有学生上过课。</div></div>";
  var lbl = repMonthLabel(m, "zh").replace(/^\d+ 年 /, "");
  if (nTodo) h += '<div class="nextbar t-warn"><div class="sp"><b>' + esc(lbl) + "月报：还有 " + nTodo + " 份没审核</b><div class=\"muted\">" + (ready ? "这个月的课上完了，看一下就可以发" : "这个月还有课，可以先审核已经上过的") + "（审核好了 " + nOk + " · 发了 " + nSent + "）</div></div>"
    + '<button class="btn sm rp-btn-hot" onclick="repOpen(' + jsq(firstTodo.id) + "," + jsq(m) + ')">▶ 开始审核</button></div>';
  else if (nOk) h += '<div class="nextbar"><div class="sp"><b>全部审核好了，还有 ' + nOk + " 份没发</b><div class=\"muted\">按下去会一个一个打开 WhatsApp</div></div>"
    + '<button class="btn sm wa rp-btn-hot" onclick="repSendAll(' + jsq(c.id) + "," + jsq(m) + ')">📨 一键发送（' + nOk + "）</button></div>";
  else h += '<div class="nextbar t-ok"><div class="sp"><b>✅ ' + esc(lbl) + "月报都处理好了</b><div class=\"muted\">发了 " + nSent + (nSkip ? " · 不发 " + nSkip : "") + "</div></div></div>";
  h += '<div class="row" style="margin-top:6px"><span class="muted">共 ' + list.length + " 位</span><span class=\"sp\"></span>"
    + (nTodo && nOk ? '<button class="btn ghost sm" onclick="repSendAll(' + jsq(c.id) + "," + jsq(m) + ')">📨 先发审核好的（' + nOk + "）</button>" : "") + "</div>";
  // C07：按真正的状态筛（资料库的 status）。「已发」= 你回来按过「✓ 已发送」；只打开过 WhatsApp、没确认的，还是「审核好·未发」
  REP.filt = REP.filt || {};
  var fk = REP.filt[c.id] || "all", FCNT = { all: list.length, draft: nTodo, ok: nOk, sent: nSent, skip: nSkip };
  if (!FCNT[fk]) fk = "all";
  h += '<div class="rp-filt" role="group" aria-label="按状态筛">' + [["all", "全部"], ["draft", "未审核"], ["ok", "审核好 · 未发"], ["sent", "已发"], ["skip", "不发"]].map(function (x) {
    return '<button type="button" class="' + (fk === x[0] ? "on" : "") + '" aria-pressed="' + (fk === x[0]) + '"' + (FCNT[x[0]] || x[0] === "all" ? "" : " disabled") + ' onclick="repSetFilt(' + jsq(c.id) + ",'" + x[0] + "')\">" + x[1] + " " + FCNT[x[0]] + "</button>";
  }).join("") + "</div>";
  if (fk === "ok") h += '<div class="muted" style="font-size:12.5px;margin-bottom:6px">只打开过 WhatsApp、还没回来按「✓ 已发送」的，也算在这里。</div>';
  list.forEach(function (s) {
    var r = repRow(s.id, m), st = r ? r.status : "draft", wk = repWeeks(s, c, m);
    if (fk !== "all" && (st === "draft" || st === "ok" || st === "sent" || st === "skip" ? st : "draft") !== fk) return;
    var pres = wk.filter(function (x) { return isPresent(cellOf(s.id, x.w).attend); }).length;
    var nph = 0; wk.forEach(function (x) { nph += (cellOf(s.id, x.w).hw_photos || []).length; });
    var nsum = wk.filter(function (x) { return (cellOf(s.id, x.w).ai_summary || "").trim(); }).length;
    var pill = st === "ok" ? '<span class="pill acc">✅ 审核好了</span>' : st === "sent" ? '<span class="pill ok">📨 发了</span>' : st === "skip" ? '<span class="pill">⏭ 不发</span>' : '<span class="pill warn">未审核</span>';
    var lang = (r && r.lang) || s.report_lang || "zh";
    var sub = "出席 " + pres + "/" + wk.length + " · 总结 " + nsum + "/" + wk.length + " · 📷 " + nph + (st === "sent" && r ? " · 👀 " + (r.views || 0) : "") + (r && r.revoked ? " · 🔒 已关" : "") + (!s.phone ? " · ⚠ 没电话" : "") + (repPct(s, wk).low ? " · ⚠ 出席偏低" : "");
    // A07：缺总结 / 缺照片 → 点一下直接打开那一周那一格
    var miss = "";
    if (st === "draft" || st === "ok") {
      wk.forEach(function (x) {
        var p = cellOf(s.id, x.w);
        if (!(p.ai_summary || "").trim()) miss += '<button type="button" class="rp-miss" onclick="event.stopPropagation();repOpen(' + jsq(s.id) + "," + jsq(m) + ",{w:" + jsq(x.w) + ",what:'sum'})\">缺总结 " + esc(x.w) + "</button>";
        if (!(p.hw_photos || []).length) miss += '<button type="button" class="rp-miss" onclick="event.stopPropagation();repOpen(' + jsq(s.id) + "," + jsq(m) + ",{w:" + jsq(x.w) + ",what:'photo'})\">缺照片 " + esc(x.w) + "</button>";
      });
    }
    h += '<div class="rp-row" onclick="repOpen(' + jsq(s.id) + "," + jsq(m) + ')">' + (st === "draft" || st === "ok" ? '<span class="rdot"></span>' : "")
      + '<div class="nm"><b>' + esc(s.name) + "</b><small>" + esc(sub) + "</small>" + (miss ? '<div class="rp-misses">' + miss + "</div>" : "") + '</div><span class="pill">' + esc(REP_LANGS.filter(function (x) { return x[0] === lang; })[0][1]) + "</span>" + pill + '<span class="chev">›</span></div>';
  });
  return h;
}
function repSetMonth(cid, m) { REP.month[cid] = m; pageTracker(); }
function repSetFilt(cid, k) { REP.filt = REP.filt || {}; REP.filt[cid] = k; pageTracker(); }
function repRefreshPage() { repRepaintNav(); if (location.hash === "#/t/tracker" && UI.trackerTab === "report") pageTracker(); }

/* ---------- 作品名字（course.json 的 works / kinds） ---------- */
function repWorkOf(level, w) {
  var c = CURR[level], i = WEEKS.indexOf(w);
  if (!c || i < 0) return { work: "", skill: false };
  if (!c.hasWorks) return { work: c.topics[i] || "", skill: false };   // 旧的 course.json：先用主题
  if (c.kinds[i] !== "技能" && c.works[i]) return { work: c.works[i], skill: false };
  for (var j = i + 1; j < 36; j++) if (c.kinds[j] === "作品" && c.works[j]) return { work: c.works[j], skill: true };
  return { work: "", skill: true };
}
function repPct(s, wk) { var p = wk.filter(function (x) { return isPresent(cellOf(s.id, x.w).attend); }).length; return { p: p, t: wk.length, low: wk.length > 0 && p / wk.length < 0.75 }; }

/* ---------- 审核一份 ---------- */
// 老师的话默认空白；这个月出席不到 75% 才先放一句
function repAutoWords(s, wk, lang) {
  return "";   // V8.9.9：不要自动放「出席不到 75%」那句
  var a = repPct(s, wk);
  return a.low ? repT(lang, "low").replace("{N}", s.name).replace("{P}", a.p).replace("{T}", a.t) : "";
}
function repOpen(sid, m, focus) {
  var s = findStudent(sid); if (!s) return;
  var c = findClass(s.class_id), r = repRow(sid, m);
  var lang = (r && r.lang) || s.report_lang || "zh";
  var wk = repWeeks(s, c, m);
  var auto = repAutoWords(s, wk, lang);
  closeSheets();
  REP.cur = { sid: sid, m: m, cid: c ? c.id : null, lang: lang, auto: auto, words: r && (r.words || (r.status !== "draft" && r.reviewed_at)) ? (r.words || "") : auto, dirty: false };
  var b = openSheet('<div id="repEd"></div>', function () { repFlushDraft(); repRefreshPage(); });
  b.querySelector(".sheet").style.maxWidth = "640px";
  repEdDraw();
  if (focus && focus.w) setTimeout(function () {   // A07：直接到那一周那一格（等面板自己的 focus 跑完）
    var ph = document.querySelector('#repEd .rp-tph[data-w="' + focus.w + '"]'), box = ph && ph.closest(".rp-edw");
    if (!box) return;
    box.scrollIntoView({ behavior: "smooth", block: "center" });
    box.classList.add("nav-flash"); setTimeout(function () { box.classList.remove("nav-flash"); }, 1800);
    if (focus.what === "sum") { var ta = box.querySelector("textarea"); if (ta) ta.focus({ preventScroll: true }); }
    else { var add = box.querySelector(".rp-tph .add"); if (add) { add.classList.add("nav-flash"); setTimeout(function () { add.classList.remove("nav-flash"); }, 1800); } }
  }, 320);
}
function repEdDraw() {
  var C = REP.cur, s = findStudent(C.sid), c = findClass(s.class_id), r = repRow(C.sid, C.m), st = r ? r.status : "draft";
  var wk = repWeeks(s, c, C.m), el = $("repEd"); if (!el) return;
  var pres = wk.filter(function (x) { return isPresent(cellOf(s.id, x.w).attend); }).length;
  var pill = st === "ok" ? '<span class="pill acc">✅ 审核好了</span>' : st === "sent" ? '<span class="pill ok">📨 发了</span>' : st === "skip" ? '<span class="pill">⏭ 这个月不发</span>' : '<span class="pill warn">未审核</span>';
  var h = "<h2>📨 " + esc(s.name) + " · " + esc(repMonthLabel(C.m, "zh")) + " " + pill + "</h2>";
  h += '<div class="row" style="gap:8px;margin-top:4px"><span class="muted">家长看的语言</span><div class="seg">' + REP_LANGS.map(function (x) { return '<button class="' + (x[0] === C.lang ? "on" : "") + '" onclick="repSetLang(' + jsq(x[0]) + ')">' + x[1] + "</button>"; }).join("") + "</div>"
    + tipI("每个家长记住自己的语言。翻译的是固定的字（标题、出席、日期）；你写的总结、老师的话和作品名字照原文显示。") + "</div>";
  h += '<div class="rp-edw"><div class="h"><b>🙋 出席 ' + pres + " / " + wk.length + " 堂</b>" + tipI("照追踪表的出席自动算（✓、迟、补都算有来）。要改就去「📊 完成度 + 出席」改。") + "</div></div>";
  var pc = repPct(s, wk);
  if (pc.low) h += '<div class="nextbar t-warn" style="margin-top:10px"><div class="sp"><b>⚠ 这个月出席只有 ' + Math.round(pc.p * 100 / pc.t) + "%（" + pc.p + "/" + pc.t + " 堂）</b><div class=\"muted\">「老师的话」已经先放了一句请家长多鼓励，看一下要不要改</div></div></div>";
  wk.forEach(function (x) {
    var p = cellOf(s.id, x.w), a = repAtt(p.attend, "zh"), ph = p.hw_photos || [];
    h += '<div class="rp-edw"><div class="h"><span class="mono" style="color:var(--accent);font-weight:900">' + esc(x.w) + '</span><span class="muted">' + esc(repDateLabel(x.date, "zh")) + "</span><b style=\"flex:1;min-width:120px\">" + esc(repWorkLabel(repWorkOf(s.level, x.w), "zh")) + '</b><span class="pill ' + (a[0] === "abs" ? "bad" : a[0] === "none" ? "" : "acc") + '">' + esc(a[1]) + "</span></div>"
      + '<textarea placeholder="这周的总结（给家长看的）" onchange="repSaveSum(' + jsq(s.id) + "," + jsq(x.w) + ',this.value)">' + esc(p.ai_summary || "") + "</textarea>"
      + '<div class="rp-tph" data-sid="' + esc(s.id) + '" data-w="' + esc(x.w) + '">' + ph.map(function (u) { return '<div class="p"><img data-p="' + esc(u) + '" alt="照片"><button type="button" title="拿掉" onclick="repPhotoDel(' + jsq(s.id) + "," + jsq(x.w) + "," + jsq(u) + ')">✕</button></div>'; }).join("")
      + '<button type="button" class="add" onclick="repPhotoAdd(' + jsq(s.id) + "," + jsq(x.w) + ',repEdDraw)">＋ 📷 照片</button></div></div>';
  });
  h += '<div class="rp-edw"><div class="h"><b>💬 老师的话</b>' + tipI("默认空白（空白就不显示这一段）。这个月出席不到 75% 的，会先放一句请家长多鼓励孩子来上课。") + '<span class="sp" style="flex:1"></span><button class="btn ghost sm" onclick="repResetWords()">↻ 恢复默认</button></div>'
    + '<textarea id="repWords" style="min-height:90px" placeholder="（可以不写）例如：这个月进步很多，回家可以叫他讲给您听他做了什么。" oninput="REP.cur.words=this.value;REP.cur.dirty=true">' + esc(C.words) + "</textarea></div>";
  var acts = [];
  if (st === "draft" || st === "skip") acts.push('<button class="btn rp-btn-hot" onclick="repApprove()">✅ 审核好了</button>');
  else acts.push('<button class="btn ghost" onclick="repApprove()">💾 更新月报</button>');
  acts.push('<button class="btn ghost" onclick="repPreview()">👁 家长看到的样子</button>');
  if (st === "ok") acts.push('<button class="btn wa rp-btn-hot" onclick="repSendOne(' + jsq(r.id) + ')">💬 发给家长</button>');
  if (st === "sent") acts.push('<button class="btn wa" onclick="repSendOne(' + jsq(r.id) + ')">💬 再发一次</button>');
  var more = [];
  if (r && r.token && (st === "ok" || st === "sent")) {
    more.push(["🔗 复制链接", function () { repCopy(r); }, "", "贴到别的地方发（例如家长没有 WhatsApp）"]);
    more.push(["🌐 打开链接看看", function () { window.open(repLink(r.token), "_blank", "noopener"); }]);
    more.push(r.revoked ? ["🔓 打开链接", function () { repLinkAct(r.id, "on"); }, "", "再给 90 天"] : ["🔒 关掉链接", function () { repLinkAct(r.id, "off"); }, "red", "家长马上就打不开"]);
    more.push(["⏳ 再给 90 天", function () { repLinkAct(r.id, "extend"); }]);
    more.push(["🔁 换一条新链接", function () { repLinkAct(r.id, "new"); }, "red", "旧链接马上失效（发错人的时候用）"]);
  }
  if (st === "ok") more.push(["✓ 标记已发", function () { repConfirmSent(r.id); }, "", "用别的方式发了"]);
  if (st === "sent") more.push(["↩ 其实还没发", function () { repMark([r.id], "ok"); }]);
  if (st !== "skip") more.push(["⏭ 这个月不发", function () { repSkip(true); }, "", "例如这个月只来一次、家长说不用"]);
  else more.push(["↩ 还是要发", function () { repSkip(false); }]);
  if (st === "ok") more.push(["↩ 退回未审核", function () { repMark([r.id], "draft"); }]);
  h += '<div class="acts" style="flex-wrap:wrap">' + acts.join("") + dots(s.name + " · " + repMonthLabel(C.m, "zh"), more) + "</div>";
  if (r && st === "sent") h += '<div class="muted" style="margin-top:8px;font-size:12.5px">发出：' + esc(String(r.sent_at || "").slice(0, 10)) + " · 家长打开 " + (r.views || 0) + " 次" + (r.last_view ? "（最后 " + esc(String(r.last_view).slice(0, 10)) + "）" : "") + " · 链接" + (r.revoked ? "已关" : "到 " + esc(String(r.expires_at || "").slice(0, 10))) + "</div>";
  el.innerHTML = h;
  repFillPhotos(el);
}
function repSetLang(l) {
  var C = REP.cur, s = findStudent(C.sid), c = findClass(s.class_id);
  var na = repAutoWords(s, repWeeks(s, c, C.m), l);
  if (!C.dirty || (C.words || "").trim() === (C.auto || "").trim()) { C.words = na; C.dirty = false; }
  C.auto = na; C.lang = l;
  s.report_lang = l; sb.from("students").update({ report_lang: l }).eq("id", s.id).then(function () {});
  repEdDraw();
}
function repResetWords() { var C = REP.cur, s = findStudent(C.sid); C.words = C.auto = repAutoWords(s, repWeeks(s, findClass(s.class_id), C.m), C.lang); C.dirty = true; repEdDraw(); }
async function repSaveSum(sid, w, v) { if (await saveCell(sid, "ai_summary", v, w)) toast("✅ 总结存好了"); }
// 还没审核就关掉：老师的话先存成草稿
function repFlushDraft() {
  var C = REP.cur; if (!C || !C.dirty) return;
  var r = repRow(C.sid, C.m); C.dirty = false;
  if (r && r.status !== "draft") return;   // 审核过的要按「更新月报」才算
  sb.rpc("report_save", { p_student: C.sid, p_month: C.m + "-01", p_status: "draft", p_data: {}, p_words: C.words || "", p_lang: C.lang, p_photos: [], p_class: C.cid })
    .then(function (x) { if (!x.error) repPut(x.data); });
}
function repSnapshot() {
  var C = REP.cur, s = findStudent(C.sid), c = findClass(s.class_id), wk = repWeeks(s, c, C.m), photos = [];
  var weeks = wk.map(function (x) {
    var p = cellOf(s.id, x.w), ph = (p.hw_photos || []).slice(0, 8);
    ph.forEach(function (u) { photos.push(u); });
    return { w: x.w, date: x.date, work: repWorkOf(s.level, x.w).work, skill: repWorkOf(s.level, x.w).skill, att: p.attend || "", sum: (p.ai_summary || "").trim(), ph: ph };
  });
  var d = { v: 1, name: s.name, level: s.level, cls: c ? c.name : "", month: C.m, total: wk.length, present: wk.filter(function (x) { return isPresent(cellOf(s.id, x.w).attend); }).length, weeks: weeks, teacher: CFG.TEACHER_NAME || "" };
  return { d: d, photos: photos };
}
async function repApprove() {
  var C = REP.cur, x = repSnapshot();
  var r = await sb.rpc("report_save", { p_student: C.sid, p_month: C.m + "-01", p_status: "ok", p_data: x.d, p_words: (C.words || "").trim(), p_lang: C.lang, p_photos: x.photos, p_class: C.cid });
  if (r.error) { alertBox(friendlyDbError(r.error)); return; }
  repPut(r.data); C.dirty = false;
  toast(r.data.status === "sent" ? "💾 月报更新了（家长打开会看到新的）" : "✅ 审核好了");
  repRepaintNav();
  if (r.data.status === "sent") { repEdDraw(); return; }
  // 下一个还没审核的
  var s = findStudent(C.sid), c = findClass(s.class_id), next = c ? repEligible(c, C.m).filter(function (y) { var q = repRow(y.id, C.m); return !q || q.status === "draft"; })[0] : null;
  if (next) { toast("✅ 审核好了 → 下一个：" + next.name); repOpen(next.id, C.m); }
  else { closeSheets(); toast("🎉 全部审核好了，可以一键发送"); }
}
async function repPreview() {
  var C = REP.cur, x = repSnapshot();
  var b = openSheet('<div style="background:#f1f5f9;margin:-6px;padding:12px;border-radius:18px">' + repRender(x.d, C.words, C.lang, "") + "</div>");
  b.querySelector(".sheet").style.maxWidth = "680px";
  repFillPhotos(b);
}
var REP_MARK_BUSY = false, REP_SEND_BUSY = false;
async function repMark(ids, st) {
  if (REP_MARK_BUSY) return false;
  REP_MARK_BUSY = true;
  try {
    var r = await sb.rpc("report_mark", { p_ids: ids, p_status: st });
    if (r.error || r.data === false || (r.data && r.data.ok === false)) throw r.error || new Error((r.data || {}).error || "状态未保存");
    // RPC confirmed; keep local status accurate even if the following list refresh fails.
    REP.rows.forEach(function (row) { if (ids.indexOf(row.id) >= 0) row.status = st; });
    try { await repLoad(); } catch (e) { toast("状态已保存，列表刷新失败", true); }
    repRepaintNav();
    if ($("repEd")) repEdDraw();
    return true;
  } catch (e) { alertBox("状态未确认，请刷新检查后再操作：" + friendlyDbError(e)); return false; }
  finally { REP_MARK_BUSY = false; }
}
async function repConfirmSent(id) {
  if (REP_MARK_BUSY || REP_SEND_BUSY) return false;
  REP_SEND_BUSY = true;
  try {
    if (!await ask({title:"确认已发送？", text:"只有当你已经把这份月报发送给家长时，才标记为已发。", yes:"✓ 确认已发送", no:"还没发送"})) return false;
    return await repMark([id], "sent");
  } finally { REP_SEND_BUSY = false; }
}
async function repSkip(on) {
  var C = REP.cur;
  var r = await sb.rpc("report_skip", { p_student: C.sid, p_month: C.m + "-01", p_class: C.cid, p_on: on });
  if (r.error) { alertBox(friendlyDbError(r.error)); return; }
  if (r.data) repPut(r.data); repRepaintNav(); repEdDraw();
}
async function repLinkAct(id, act) {
  if (act === "new" && !await ask({ title: "换新链接？", text: "旧链接马上打不开。要再把新链接发给家长。", yes: "🔁 换", danger: true })) return;
  var r = await sb.rpc("report_link", { p_id: id, p_action: act });
  if (r.error) { alertBox(friendlyDbError(r.error)); return; }
  repPut(r.data); toast(act === "off" ? "🔒 关掉了" : act === "new" ? "🔁 换好了，记得重新发" : "✅ 再给 90 天");
  if ($("repEd")) repEdDraw();
}
function repLink(token) { return new URL("report.html#" + token, location.href).href; }
function repCopy(r) {
  var u = repLink(r.token);
  if (navigator.clipboard) navigator.clipboard.writeText(u).then(function () { toast("🔗 复制好了"); }, function () { ask({ title: "链接", text: u, alert: true }); });
  else ask({ title: "链接", text: u, alert: true });
}
function repWaText(r) {
  var s = findStudent(r.student_id), lang = r.lang || "zh", m = String(r.month).slice(0, 7);
  return repT(lang, "wa").replace("{T}", CFG.TEACHER_NAME || (lang === "zh" ? "老师" : "the teacher")).replace("{N}", s ? s.name : "").replace("{M}", repMonthLabel(m, lang).replace(/^(\d+) 年 /, lang === "zh" ? "" : "$1 ")).replace("{L}", repLink(r.token));
}
// WhatsApp is external: opening a link never proves the message was sent.
async function repSendOne(id) {
  if (REP_SEND_BUSY || REP_MARK_BUSY) return false;
  var r = REP.rows.filter(function (x) { return x.id === id; })[0]; if (!r || (r.status !== "ok" && r.status !== "sent")) return false;
  var s = findStudent(r.student_id), num = s && waNumber(s.phone);
  if (!num) { alertBox("这个学生没有家长电话。先去「👥 名单」填，或按 ⋯ →「🔗 复制链接」用别的方式发。"); return false; }
  REP_SEND_BUSY = true;
  try {
    try { window.open("https://wa.me/" + num + "?text=" + encodeURIComponent(repWaText(r)), "_blank", "noopener"); }
    catch (e) { alertBox("打不开 WhatsApp，请检查浏览器设置，或复制链接发送。"); return false; }
    if (r.status === "sent") return true;
    // noopener may return null even when the tab opens; let the teacher explicitly confirm.
    var confirmed = await ask({title:"月报发送确认", text:"请在 WhatsApp 里按发送，再回到这里确认。若没有打开或还没发送，请选「还没发送」，月报仍为待发送。", yes:"✓ 已发送", no:"还没发送"});
    if (!confirmed) return false;
    return await repMark([id], "sent");
  } finally { REP_SEND_BUSY = false; }
}

/* ---------- 📨 一键发送：一个一个开 WhatsApp（WhatsApp 不给网页一次发很多个） ---------- */
function repSendAll(cid, m) {
  var c = findClass(cid);
  var q = repEligible(c, m).map(function (s) { return repRow(s.id, m); }).filter(function (r) { return r && r.status === "ok"; });
  if (!q.length) { toast("没有审核好、还没发的月报"); return; }
  // B12：先选这次要发给谁（默认全选），确认月份，再开始一个一个发
  REP.q = { cid: cid, m: m, ids: q.map(function (r) { return r.id; }), done: {}, pick: true, sel: {} };
  REP.q.ids.forEach(function (id) { REP.q.sel[id] = true; });
  var b = openSheet('<div id="repQ"></div>', function () { REP.q = null; repRefreshPage(); });
  b.querySelector(".sheet").style.maxWidth = "520px";
  repQDraw();
}
function repQPickHTML(Q) {
  var c = findClass(Q.cid), rows = Q.ids.map(function (id) { return REP.rows.filter(function (x) { return x.id === id; })[0]; }).filter(Boolean);
  var n = rows.filter(function (r) { return Q.sel[r.id]; }).length;
  return "<h2>📨 选要发的月报</h2>"
    + '<div class="nextbar"><div class="sp"><b>' + esc(c ? c.name : "") + " · " + esc(repMonthLabel(Q.m, "zh")) + '</b><div class="muted">只列出<b>已审核、还没发</b>的。已经发过的不会出现在这里，不会重发。</div></div></div>'
    + '<div class="row" style="margin:10px 0 6px"><b>已选 ' + n + " / " + rows.length + '</b><span class="sp"></span><button class="btn ghost sm" type="button" onclick="repQPickAll(true)">全选</button><button class="btn ghost sm" type="button" onclick="repQPickAll(false)">全不选</button></div>'
    + rows.map(function (r) {
      var s = findStudent(r.student_id), ph = s && waNumber(s.phone);
      return '<label class="rp-q"><input type="checkbox"' + (Q.sel[r.id] ? " checked" : "") + ' onchange="repQPick(' + jsq(r.id) + ',this.checked)"><span class="sp">' + esc(s ? s.name : "?") + ' <small class="muted">' + esc((s && s.parent) || "") + " " + (ph ? esc(s.phone) : "⚠ 没有家长电话") + "</small></span></label>";
    }).join("")
    + '<div class="acts"><button class="btn wa" type="button"' + (n ? "" : " disabled") + ' onclick="repQStart()">开始发送（' + n + " 位）</button></div>";
}
function repQPick(id, on) { var Q = REP.q; if (!Q) return; Q.sel[id] = !!on; repQDraw(); }
function repQPickAll(on) { var Q = REP.q; if (!Q) return; Q.ids.forEach(function (id) { Q.sel[id] = !!on; }); repQDraw(); }
function repQStart() {
  var Q = REP.q; if (!Q) return;
  var ids = Q.ids.filter(function (id) { return Q.sel[id]; });
  if (!ids.length) return;
  Q.ids = ids; Q.pick = false; repQDraw();
}
function repQDraw() {
  var Q = REP.q, el = $("repQ"); if (!Q || !el) return;
  if (Q.pick) { el.innerHTML = repQPickHTML(Q); return; }
  var rows = Q.ids.map(function (id) { return REP.rows.filter(function (x) { return x.id === id; })[0]; }).filter(Boolean);
  var withPh = rows.filter(function (r) { var s = findStudent(r.student_id); return s && waNumber(s.phone); });
  var noPh = rows.filter(function (r) { return withPh.indexOf(r) < 0; });
  var left = withPh.filter(function (r) { return r.status !== "sent"; }), next = left[0];
  var ndone = withPh.length - left.length;
  var h = "<h2>📨 一键发送 · " + esc(repMonthLabel(Q.m, "zh")) + " " + tipI("WhatsApp 不让网页一次自动发很多个（要的话得接付费的官方 API）。所以这里排好队：按一下就打开下一个家长的 WhatsApp，讯息和链接都写好了，你按送出，回来确认已发送，才会进入下一个。") + "</h2>";
  h += '<div class="muted">' + ndone + " / " + withPh.length + " 发了</div>";
  if (next) {
    var s = findStudent(next.student_id);
    h += '<div class="nextbar" style="margin-top:10px"><div class="sp"><b>下一个：' + esc(s.name) + ' 的家长</b><div class="muted">' + esc(s.parent || "") + " " + esc(s.phone || "") + " · " + esc(REP_LANGS.filter(function (x) { return x[0] === (next.lang || "zh"); })[0][1]) + "</div></div>"
      + '<button class="btn wa rp-btn-hot" onclick="repQSend(' + jsq(next.id) + ')">💬 打开 WhatsApp（' + (ndone + 1) + "/" + withPh.length + "）</button></div>";
  } else if (withPh.length) h += '<div class="nextbar t-ok" style="margin-top:10px"><div class="sp"><b>🎉 全部确认已发送</b><div class="muted">已记录你的发送确认</div></div><button class="btn sm" onclick="closeSheets()">完成</button></div>';
  h += withPh.map(function (r) { var s = findStudent(r.student_id), d = r.status === "sent"; return '<div class="rp-q' + (d ? " done" : "") + (next && r.id === next.id ? " cur" : "") + '"><span>' + (d ? "✅ " : "⏳ ") + esc(s.name) + "</span>" + (d ? '<button class="btn ghost sm" onclick="repQSend(' + jsq(r.id) + ')">再开一次</button>' : "") + "</div>"; }).join("");
  if (noPh.length) h += '<div class="sec" style="margin-top:12px">⚠ 没有家长电话（' + noPh.length + "）</div>" + noPh.map(function (r) {
    var s = findStudent(r.student_id);
    return '<div class="rp-q"><span>' + esc(s.name) + '</span><button class="btn ghost sm" onclick="repCopy(REP.rows.filter(function(x){return x.id===' + jsq(r.id) + '})[0])">🔗 复制链接</button>' + (r.status !== "sent" ? '<button class="btn ghost sm" onclick="repQMark(' + jsq(r.id) + ')">✓ 标记已发</button>' : "<span>✅</span>") + "</div>";
  }).join("");
  el.innerHTML = h;
}
async function repQSend(id) { await repSendOne(id); repQDraw(); }
async function repQMark(id) { await repConfirmSent(id); repQDraw(); }

/* ---------- 📷 作品照片（硬件）：老师上课拍，存在 progress.hw_photos ---------- */
async function repUploadPhoto(sid, w, file) {
  var blob = await clCompress(file);
  var path = sid + "/" + w + "/" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 8) + ".jpg";
  var r = await sb.storage.from(REP_B).upload(path, blob, { contentType: "image/jpeg", upsert: false });
  if (r.error) throw r.error;
  return path;
}
async function repAppendPhotos(sid, w, paths) {
  var cur = (cellOf(sid, w).hw_photos || []).slice();
  paths.forEach(function (p) { if (cur.indexOf(p) < 0) cur.push(p); });
  return saveCell(sid, "hw_photos", cur, w);
}
function repPhotoAdd(sid, w, after) {
  clPickFile("image/*", async function (files) {
    toast("📷 上传中…");
    var ok = [];
    for (var i = 0; i < files.length; i++) { try { ok.push(await repUploadPhoto(sid, w, files[i])); } catch (e) { alertBox("有一张没上传到：" + (e.message || e)); } }
    if (ok.length && await repAppendPhotos(sid, w, ok)) toast("✅ 上传了 " + ok.length + " 张");
    if (after) after();
  }, true);
}
async function repPhotoDel(sid, w, path) {
  if (!await ask({ title: "拿掉这张照片？", text: "已经发出去的月报不受影响（那一份还看得到）。", yes: "拿掉", danger: true })) return;
  var cur = (cellOf(sid, w).hw_photos || []).filter(function (p) { return p !== path; });
  if (!await saveCell(sid, "hw_photos", cur, w)) return;
  var u = await sb.rpc("report_photo_used", { p_path: path });
  if (!u.error && u.data === false) sb.storage.from(REP_B).remove([path]).then(function () {});
  if ($("repEd")) repEdDraw();
  if ($("cellPh")) repCellPhotos(sid, w);
}
// 追踪表点格子的小窗：这一周这个学生的照片
function repCellPhotos(sid, w) {
  var el = $("cellPh"); if (!el) return;
  if (REP.missing) { el.innerHTML = '<div class="muted">还没跑 setup3o.sql。</div>'; return; }
  var ph = cellOf(sid, w).hw_photos || [];
  el.innerHTML = '<div class="rp-tph">' + ph.map(function (u) { return '<div class="p"><img data-p="' + esc(u) + '" alt="照片"><button type="button" onclick="repPhotoDel(' + jsq(sid) + "," + jsq(w) + "," + jsq(u) + ')">✕</button></div>'; }).join("")
    + '<button type="button" class="add" onclick="repPhotoAdd(' + jsq(sid) + "," + jsq(w) + ',function(){repCellPhotos(' + jsq(sid) + "," + jsq(w) + ')})">＋ 📷 照片</button></div>';
  repFillPhotos(el);
}
// 今天的状况：一次选很多张，再分给学生
function repBatchPhotos(cid, w) {
  if (REP.missing) { alertBox("还没跑 setup3o.sql。"); return; }
  var c = findClass(cid);
  clPickFile("image/*", function (files) {
    REP.bat = { cid: cid, w: w, items: files.map(function (f) { return { f: f, u: URL.createObjectURL(f), sid: "" }; }) };
    var b = openSheet('<div id="repBat"></div>', function () { (REP.bat ? REP.bat.items : []).forEach(function (x) { URL.revokeObjectURL(x.u); }); REP.bat = null; });
    b.querySelector(".sheet").style.maxWidth = "720px";
    repBatDraw();
  }, true);
}
function repBatDraw() {
  var B = REP.bat, el = $("repBat"); if (!B || !el) return;
  var c = findClass(B.cid), list = studentsOf(c), n = B.items.filter(function (x) { return x.sid && x.sid !== "__x"; }).length;
  var opts = function (sel) { return '<option value="">— 这是谁的？—</option>' + list.map(function (s) { return '<option value="' + esc(s.id) + '"' + (s.id === sel ? " selected" : "") + ">" + esc(s.name) + "</option>"; }).join("") + '<option value="__x"' + (sel === "__x" ? " selected" : "") + ">✕ 不要这张</option>"; };
  el.innerHTML = "<h2>📷 作品照片 · " + esc(c.name) + ' <span class="mono">' + esc(B.w) + "</span> " + tipI("每张照片选是谁的作品（一个学生可以几张）。会放进那个学生这一周，月报会用到。照片会自动缩小。") + "</h2>"
    + '<div class="rp-bat">' + B.items.map(function (x, i) { return '<div class="b' + (x.sid && x.sid !== "__x" ? " on" : "") + '"><img src="' + esc(x.u) + '" alt=""><select onchange="REP.bat.items[' + i + '].sid=this.value;repBatDraw()">' + opts(x.sid) + "</select></div>"; }).join("") + "</div>"
    + '<div class="acts"><button class="btn" onclick="repBatSave()"' + (n ? "" : " disabled") + ">⬆ 上传（" + n + " 张）</button></div>";
}
async function repBatSave() {
  var B = REP.bat; if (!B) return;
  var todo = B.items.filter(function (x) { return x.sid && x.sid !== "__x"; }), by = {}, fail = 0;
  var btn = document.querySelector("#repBat .acts .btn"); if (btn) { btn.disabled = true; btn.textContent = "上传中…"; }
  for (var i = 0; i < todo.length; i++) {
    try { var p = await repUploadPhoto(todo[i].sid, B.w, todo[i].f); (by[todo[i].sid] = by[todo[i].sid] || []).push(p); } catch (e) { fail++; }
    if (btn) btn.textContent = "上传中… " + (i + 1) + "/" + todo.length;
  }
  for (var sid in by) await repAppendPhotos(sid, B.w, by[sid]);
  var ok = todo.length - fail;
  if (ok && typeof saveNote === "function") await saveNote(B.cid, B.w, "photo", "已拍");
  closeSheets();
  toast(fail ? "⚠ 上传了 " + ok + " 张，" + fail + " 张失败" : "✅ 上传了 " + ok + " 张");
  if (location.hash === "#/t/tracker") pageTracker();
}

/* ---------- 学生：📊 进度 → 我的月报 ---------- */
async function repStuFill() {
  var el = $("repStu"); if (!el) return;
  var r = await sb.rpc("my_reports");
  if (r.error || !r.data || !r.data.length) { el.innerHTML = ""; return; }
  var en = LANG === "en";
  el.innerHTML = foldHTML("sp:rep", true, "<b>📨 " + (en ? "Monthly reports to parents" : "给家长的月报") + '</b><span class="pill">' + r.data.length + "</span>",
    '<div class="llist">' + r.data.map(function (x) {
      return '<button type="button" class="lrow clrow" onclick="repStuOpen(' + jsq(x.token) + ')"><span class="fi">📨</span><span class="sp"><b>' + esc(repMonthLabel(String(x.month).slice(0, 7), en ? "en" : "zh")) + '</b></span><span class="chev">›</span></button>';
    }).join("") + "</div>", "", false);
}
async function repStuOpen(token) {
  var b = openSheet('<div id="repStuV"><div class="loading"><i></i><i></i><i></i></div></div>');
  b.querySelector(".sheet").style.maxWidth = "680px";
  var r = await sb.rpc("report_public", { p_token: token, p_view: false });
  var el = $("repStuV"); if (!el) return;
  if (r.error || !r.data || !r.data.ok) { el.innerHTML = '<div class="err">' + esc(repT(r.data && r.data.lang, r.data && r.data.error === "expired" ? "e_exp" : "e_none")) + "</div>"; return; }
  el.innerHTML = '<div style="background:#f1f5f9;margin:-6px;padding:12px;border-radius:18px">' + repRender(r.data.data, r.data.words, r.data.lang, r.data.expires_at) + "</div>";
  repFillPhotos(el);
}

/* 红点：资料一变就重画底部导航（月报这边存完都会叫 repRepaintNav） */


/* ---------- V8.9.9 学生：👨‍👩‍👧 给家长看（学生开 app 给家长，不用电话、不用链接） ---------- */
var PV = { d: null, m: "", lang: "" };
async function stuParent() {
  var app = $("app"), en = LANG === "en";
  app.innerHTML = whoHTML() + '<div class="loading"><i></i><i></i><i></i></div>';
  var r = await sb.rpc("my_parent_view");
  if (location.hash !== "#/s/parent") return;
  if (r.error || !r.data || !r.data.ok) {
    app.innerHTML = whoHTML() + '<div class="card">' + emptyState("error", en ? "Couldn't load" : "载入不了", esc(r.error && /my_parent_view/.test(r.error.message || "") ? (en ? "Ask your teacher to run setup_v899_parent_view.sql." : "请老师跑 setup_v899_parent_view.sql。") : (r.data && r.data.error) || friendlyDbError(r.error || {}))) + "</div>";
    return;
  }
  PV.d = r.data; if (!PV.lang) PV.lang = en ? "en" : "zh";
  var ms = pvMonths(); if (!PV.m || ms.indexOf(PV.m) < 0) PV.m = ms[0] || repToday().slice(0, 7);
  pvDraw();
}
function pvWeeks(m) {
  var D = PV.d, out = [], seen = {}, P = {}, today = repToday();
  (D.progress || []).forEach(function (p) { P[p.w] = p; });
  Object.keys(D.sessions || {}).forEach(function (w) { var d = String(D.sessions[w] || ""); if (d.slice(0, 7) === m && d <= today) { out.push({ w: w, date: d }); seen[w] = 1; } });
  (D.progress || []).forEach(function (p) { if (!seen[p.w] && p.att && String(p.date || "").slice(0, 7) === m) { out.push({ w: p.w, date: p.date }); seen[p.w] = 1; } });
  out.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
  return out.map(function (x) { var p = P[x.w] || {}, wo = repWorkOf(D.level, x.w); return { w: x.w, date: x.date, work: wo.work, skill: wo.skill, att: p.att || "", sum: (p.sum || "").trim(), ph: (p.ph || []).slice(0, 8), learn: (D.learn || {})[x.w] || "" }; });
}
function pvMonths() {
  var set = {}, D = PV.d, today = repToday();
  Object.keys(D.sessions || {}).forEach(function (w) { var d = String(D.sessions[w] || ""); if (d && d <= today) set[d.slice(0, 7)] = 1; });
  (D.progress || []).forEach(function (p) { if (p.att && p.date) set[String(p.date).slice(0, 7)] = 1; });
  return Object.keys(set).sort().reverse();
}
function pvDraw() {
  var D = PV.d, wk = pvWeeks(PV.m), en = LANG === "en";
  var d = { name: D.name, level: D.level, cls: D.cls, month: PV.m, total: wk.length, present: wk.filter(function (x) { return isPresent(x.att); }).length, weeks: wk, teacher: CFG.TEACHER_NAME || "" };
  var ms = pvMonths();
  var bar = '<div class="pv-bar"><select aria-label="' + (en ? "Month" : "月份") + '" onchange="PV.m=this.value;pvDraw()">' + (ms.length ? ms : [PV.m]).map(function (m) { return '<option value="' + m + '"' + (m === PV.m ? " selected" : "") + ">" + esc(repMonthLabel(m, PV.lang)) + "</option>"; }).join("") + "</select>"
    + '<div class="seg">' + REP_LANGS.map(function (l) { return '<button type="button" class="' + (PV.lang === l[0] ? "on" : "") + '" onclick="PV.lang=\'' + l[0] + '\';pvDraw()">' + l[1] + "</button>"; }).join("") + "</div></div>";
  var body = wk.length ? pvWithSkills(repRender(d, "", PV.lang), (D.words || {})[PV.m] || "", d) : '<div class="card">' + emptyState("none", en ? "No classes this month yet" : "这个月还没有上课", en ? "Pick another month above." : "可以在上面换别的月份。") + "</div>";
  $("app").innerHTML = '<div class="pv">' + bar + body + "</div>";
  var root = $("app").querySelector(".pv"); if (root && wk.length) repFillPhotos(root);
}
(function () { var st = document.createElement("style"); st.textContent = ".pv .rp-sum.no{display:none}.pv-bar{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:4px 0 12px}.pv-bar select{width:auto;flex:1;min-width:150px;margin:0}.pv-bar .seg{margin:0}"; document.head.appendChild(st); })();

// 宠物技能：只放「学会了什么」，不放答错、快忘了
function pvSkillName(level, w) { return String(topicOf(level, w) || w).replace(/[（(]前段[）)]/, "").replace(/【[^】]*】/g, "").trim(); }
function pvWithSkills(html, words, d) {
  var D = PV.d, L = PV.lang, sk = D.skills || [], T = function (k) { return repT(L, k); };
  var mon = sk.filter(function (k) { return String(k.at || "").slice(0, 7) === PV.m; });
  var best = sk.filter(function (k) { return k.box >= 3; }).sort(function (a, b) { return b.box - a.box; }).slice(0, 5);
  var card = "";
  if (sk.length) card = '<div class="rp-card"><h2>🧠 ' + repE(T("sk_h")) + "</h2>"
    + '<div class="rp-skn">' + repE(T("sk_month").replace("{N}", mon.length)) + "<small>" + repE(T("sk_total").replace("{N}", sk.length)) + "</small></div>"
    + (mon.length ? '<div class="rp-skc">' + mon.map(function (k) { return "<span>✅ " + repE(pvSkillName(D.level, k.w)) + "</span>"; }).join("") + "</div>" : "")
    + (best.length ? '<div style="margin-top:10px;font-size:13px;font-weight:800;color:#475569">⭐ ' + repE(T("sk_best")) + '</div><div class="rp-skc">' + best.map(function (k) { return "<span>" + repE(pvSkillName(D.level, k.w)) + "</span>"; }).join("") + "</div>" : "")
    + "</div>";
  var wc = words && words.trim() ? '<div class="rp-card"><h2>💬 ' + repE(T("words")) + '</h2><div class="rp-words">' + repE(words.trim()) + "</div>" + (d.teacher ? '<div class="rp-sign">' + repE(T("sign").replace("{T}", d.teacher)) + "</div>" : "") + "</div>" : "";
  return html.replace(/<\/div>$/, "") + card + wc + "</div>";
}
