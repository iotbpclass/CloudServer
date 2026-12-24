// 自动工程实作课 · 后台工作
// Supabase → Edge Functions → 名字：tasks
// 要关掉「Verify JWT」（每分钟的定时工作没有 JWT；里面自己会检查）
//
// action:
//   cron          每分钟一次（pg_cron 叫）：资料有变就备份到 Google Drive；Storage 文件补备份；6 天没登入就推播提醒
//   connect       老师在「设定」按「连接 Google Drive」后，拿 Google 给的 code 换成长期的连线
//   disconnect    老师断开 Google Drive
//   backup-now    老师按「马上备份」
//   test-push     老师按「测试推播」
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function reply(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
}

const URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
// Secrets 贴的时候常常多了空格、引号、反引号 → 自动去掉
function secret(name: string, base64 = false) {
  let v = (Deno.env.get(name) ?? "").trim().replace(/^[`"'\s]+|[`"'\s]+$/g, "");
  if (base64) v = v.replace(/\s+/g, "").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return v;
}
const GOOGLE_ID = secret("GOOGLE_CLIENT_ID");
const GOOGLE_SECRET = secret("GOOGLE_CLIENT_SECRET");
const VAPID_PUBLIC = secret("VAPID_PUBLIC_KEY", true);
const VAPID_PRIVATE = secret("VAPID_PRIVATE_KEY", true);
const APP_URL = "https://iotbpclass.github.io/CloudServer/";
const FOLDER_NAME = "自动工程实作课_云端备份";
const KEEP_DAILY = 60;
const STORAGE_FOLDER = "storage";      // 备份资料夹里放 Storage 文件（照片、作品、老师的文件）的子资料夹
const STORAGE_BATCH = 20;              // 每次最多补几个文件
const STORAGE_SECONDS = 60;            // 每次最多花几秒补文件（Edge Function 有时间上限）

const noSession = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(URL, SERVICE, noSession);

async function rpc(name: string, args: Record<string, unknown> = {}) {
  const r = await admin.rpc(name, args);
  if (r.error) throw new Error(name + "：" + r.error.message);
  return r.data;
}

function todayMYT() {
  return new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
}

// ---------------------------------------------------------------- Google Drive
async function googleToken(body: Record<string, string>) {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: GOOGLE_ID, client_secret: GOOGLE_SECRET, ...body }),
  });
  const j = await res.json();
  if (!res.ok) {
    if (j.error === "invalid_grant") throw new Error("Google 连线失效了，去「设定」重新连接 Google Drive");
    throw new Error("Google 登入失败：" + (j.error_description || j.error || res.status));
  }
  return j;
}

async function drive(token: string, path: string, init: RequestInit = {}, upload = false) {
  const base = upload ? "https://www.googleapis.com/upload/drive/v3/" : "https://www.googleapis.com/drive/v3/";
  const res = await fetch(base + path, {
    ...init,
    headers: { Authorization: "Bearer " + token, ...(init.headers || {}) },
  });
  if (res.status === 204) return null;
  const text = await res.text();
  const j = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const err = new Error("Google Drive：" + (j?.error?.message || res.status)) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return j;
}

async function ensureFolder(token: string, folderId: string | null) {
  if (folderId) {
    try {
      const f = await drive(token, "files/" + folderId + "?fields=id,trashed");
      if (f && !f.trashed) return folderId;
    } catch (e) {
      if ((e as { status?: number }).status !== 404) throw e;
    }
  }
  const created = await drive(token, "files?fields=id", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: FOLDER_NAME, mimeType: "application/vnd.google-apps.folder" }),
  });
  return created.id as string;
}

async function listFolder(token: string, folderId: string) {
  const q = encodeURIComponent("'" + folderId + "' in parents and trashed = false");
  const j = await drive(token, "files?q=" + q + "&fields=files(id,name,modifiedTime)&pageSize=1000");
  return (j?.files ?? []) as { id: string; name: string; modifiedTime?: string }[];
}

async function putFile(token: string, folderId: string, name: string, content: string, existingId?: string) {
  if (existingId) {
    await drive(token, "files/" + existingId + "?uploadType=media", {
      method: "PATCH",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: content,
    }, true);
    return;
  }
  const boundary = "iotclass" + crypto.randomUUID().replace(/-/g, "");
  const body =
    "--" + boundary + "\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n" +
    JSON.stringify({ name, parents: [folderId], mimeType: "application/json" }) + "\r\n" +
    "--" + boundary + "\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n" +
    content + "\r\n--" + boundary + "--";
  await drive(token, "files?uploadType=multipart&fields=id", {
    method: "POST",
    headers: { "Content-Type": "multipart/related; boundary=" + boundary },
    body,
  }, true);
}

// ---------------------------------------------------------------- Storage 文件 → Drive（V7，2026-12-21）
async function ensureSubfolder(token: string, parentId: string, name: string) {
  const q = encodeURIComponent("'" + parentId + "' in parents and name = '" + name + "' and mimeType = 'application/vnd.google-apps.folder' and trashed = false");
  const j = await drive(token, "files?q=" + q + "&fields=files(id)&pageSize=1");
  if (j?.files?.length) return j.files[0].id as string;
  const created = await drive(token, "files?fields=id", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, parents: [parentId], mimeType: "application/vnd.google-apps.folder" }),
  });
  return created.id as string;
}

async function putBinary(token: string, parentId: string, name: string, mime: string, bytes: Uint8Array, existingId?: string | null) {
  if (existingId) {
    try {
      await drive(token, "files/" + existingId + "?uploadType=media&fields=id", {
        method: "PATCH",
        headers: { "Content-Type": mime },
        body: bytes,
      }, true);
      return existingId;
    } catch (e) {
      if ((e as { status?: number }).status !== 404) throw e;   // Drive 里被删了 → 重新上传
    }
  }
  const boundary = "iotfile" + crypto.randomUUID().replace(/-/g, "");
  const enc = new TextEncoder();
  const head = enc.encode(
    "--" + boundary + "\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n" +
    JSON.stringify({ name, parents: [parentId] }) + "\r\n" +
    "--" + boundary + "\r\nContent-Type: " + mime + "\r\n\r\n");
  const tail = enc.encode("\r\n--" + boundary + "--");
  const body = new Uint8Array(head.length + bytes.length + tail.length);
  body.set(head, 0); body.set(bytes, head.length); body.set(tail, head.length + bytes.length);
  const created = await drive(token, "files?uploadType=multipart&fields=id", {
    method: "POST",
    headers: { "Content-Type": "multipart/related; boundary=" + boundary },
    body,
  }, true);
  return created.id as string;
}

// 还没备份、或备份后又改过的文件，一次补一批；Supabase 删掉的文件，Drive 里不删
async function runStorageBackup(token: string, folderId: string) {
  const p = await rpc("svc_storage_pending", { p_limit: STORAGE_BATCH });
  const files = (p?.files ?? []) as { bucket: string; name: string; updated: string; size: number | null; mime: string | null; drive_id: string | null }[];
  if (!files.length) return { total: p?.total ?? 0, pending: 0, done: 0 };
  const sub = await ensureSubfolder(token, folderId, STORAGE_FOLDER);
  const t0 = Date.now();
  let done = 0;
  const errors: string[] = [];
  for (const f of files) {
    if (Date.now() - t0 > STORAGE_SECONDS * 1000) break;
    try {
      const dl = await admin.storage.from(f.bucket).download(f.name);
      if (dl.error || !dl.data) throw new Error(dl.error?.message ?? "下载不到");
      const bytes = new Uint8Array(await dl.data.arrayBuffer());
      const id = await putBinary(token, sub, f.bucket + "/" + f.name, f.mime || "application/octet-stream", bytes, f.drive_id);
      await rpc("svc_storage_mark", { p_bucket: f.bucket, p_name: f.name, p_updated: f.updated, p_drive: id, p_size: f.size ?? bytes.length });
      done++;
    } catch (e) {
      errors.push(f.bucket + "/" + f.name + "：" + String((e as Error)?.message ?? e));
    }
  }
  return { total: p.total, pending: p.pending - done, done, errors: errors.slice(0, 3) };
}

// 资料库没变的时候，也看一下有没有新文件要补
async function runStorageOnly(info: { refresh_token: string; folder_id: string | null }) {
  if (!info.folder_id) return null;
  const pend = await rpc("svc_storage_pending", { p_limit: 1 });
  if (!pend?.pending) return null;
  const tok = await googleToken({ refresh_token: info.refresh_token, grant_type: "refresh_token" });
  const folderId = await ensureFolder(tok.access_token, info.folder_id);
  return await runStorageBackup(tok.access_token, folderId);
}

// latest.json：资料一变就更新（不放 Code 本身，免得每分钟搬很大的档）
// daily_日期.json：每天一份「完整」的（有 Code），晚上 10 点后再更新一次，留 60 天
async function runBackup(force: boolean) {
  const info = await rpc("svc_backup_info");
  if (!info.refresh_token) return { skipped: "not-connected" };
  const hourMYT = new Date(Date.now() + 8 * 3600 * 1000).getUTCHours();
  const changed = info.stamp !== info.last_stamp;
  if (!force && !changed && hourMYT !== 22) {
    try { return { skipped: "no-change", files: await runStorageOnly(info) }; }
    catch (e) { return { skipped: "no-change", files_error: String((e as Error)?.message ?? e) }; }
  }
  try {
    const tok = await googleToken({ refresh_token: info.refresh_token, grant_type: "refresh_token" });
    const folderId = await ensureFolder(tok.access_token, info.folder_id);
    const files = await listFolder(tok.access_token, folderId);
    const byName = new Map(files.map((f) => [f.name, f]));
    const dailyName = "daily_" + todayMYT() + ".json";
    const daily = byName.get(dailyName);
    const tonight = todayMYT() + "T14:00:00.000Z";   // 马来西亚晚上 10 点
    const fullDue = force || !daily || (hourMYT >= 22 && String(daily.modifiedTime ?? "") < tonight);
    if (!changed && !force && !fullDue) {
      let stored: unknown = null;
      try { stored = await runStorageBackup(tok.access_token, folderId); } catch (e) { stored = { error: String((e as Error)?.message ?? e) }; }
      return { skipped: "done-tonight", files: stored };
    }
    if (changed || force) {
      const light = JSON.stringify(await rpc("svc_backup_export"), null, 1);
      await putFile(tok.access_token, folderId, "latest.json", light, byName.get("latest.json")?.id);
    }
    if (fullDue) {
      const full = JSON.stringify(await rpc("svc_backup_export_with", { p_code: true }));
      await putFile(tok.access_token, folderId, dailyName, full, daily?.id);
    }
    // 每天一份，留最近 60 天
    const names = files.map((f) => f.name).filter((n) => /^daily_\d{4}-\d{2}-\d{2}\.json$/.test(n));
    if (!names.includes(dailyName)) names.push(dailyName);
    names.sort();
    for (const old of names.slice(0, Math.max(0, names.length - KEEP_DAILY))) {
      const f = byName.get(old);
      if (f) await drive(tok.access_token, "files/" + f.id, { method: "DELETE" }).catch(() => null);
    }
    if (changed || force) await rpc("svc_backup_done", { p_stamp: info.stamp, p_folder: folderId, p_error: null });
    else if (folderId !== info.folder_id) await rpc("svc_backup_done", { p_stamp: info.last_stamp, p_folder: folderId, p_error: null });
    let stored: unknown = null;
    try { stored = await runStorageBackup(tok.access_token, folderId); } catch (e) { stored = { error: String((e as Error)?.message ?? e) }; }
    return { ok: true, at: new Date().toISOString(), full: fullDue, files: stored };
  } catch (e) {
    const msg = String((e as Error)?.message ?? e);
    await rpc("svc_backup_done", { p_stamp: null, p_folder: null, p_error: msg }).catch(() => null);
    return { ok: false, error: msg };
  }
}

// ---------------------------------------------------------------- 推播
async function sendPush(subs: unknown[], payload: Record<string, unknown>) {
  if (!VAPID_PUBLIC || !VAPID_PRIVATE) throw new Error("还没设定 VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY");
  webpush.setVapidDetails(APP_URL, VAPID_PUBLIC, VAPID_PRIVATE);
  let sent = 0;
  for (const sub of subs as { endpoint: string }[]) {
    try {
      await webpush.sendNotification(sub, JSON.stringify(payload), { TTL: 24 * 3600 });
      sent++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) await rpc("svc_push_remove", { p_endpoint: sub.endpoint }).catch(() => null);
    }
  }
  return sent;
}

// 💬 问老师：学生传了讯息 → 推播给老师（setup_v9_chat.sql）
async function runChatPush() {
  const due = await rpc("svc_chat_push_due");
  if (!due || !due.n || !due.subs || !due.subs.length) return 0;
  return await sendPush(due.subs, {
    title: "💬 学生讯息",
    body: (due.names || "学生") + " 传了 " + due.n + " 则讯息",
    url: APP_URL + "#/t/chat",
  });
}

// ⏰ 下课前 15 分钟：推播给老师，谁还没交 Code / 成品照片（setup_v9_photo_task.sql）
async function runEndRemind() {
  const due = await rpc("svc_end_remind_due");
  if (!due || !due.items || !due.items.length || !due.subs || !due.subs.length) return 0;
  let sent = 0;
  for (const it of due.items as { name: string; end: string; nocode: string[]; nophoto: number; n: number }[]) {
    const nc = it.nocode || [];
    const body = (nc.length ? "还没交 Code：" + nc.slice(0, 6).join("、") + (nc.length > 6 ? " 等 " + nc.length + " 人" : "") : "Code 全部交了 ✅")
      + " · " + (it.nophoto ? "还没交照片 " + it.nophoto + " 人" : "照片全部交了 ✅");
    sent += await sendPush(due.subs, { title: "⏰ " + it.name + " " + it.end + " 下课，还有 15 分钟", body, url: APP_URL + "#/t/classes" });
  }
  return sent;
}

async function runReminder() {
  const subs = await rpc("svc_reminder_due");
  if (!subs || !subs.length) return 0;
  return await sendPush(subs, {
    title: "自动工程实作课",
    body: "已经 6 天没有登入老师页了。点一下进去，Supabase 才不会被暂停。",
    url: APP_URL + "#/t/classes",
  });
}

// ---------------------------------------------------------------- 入口
async function isTeacher(req: Request) {
  const auth = req.headers.get("Authorization") ?? "";
  if (!auth.startsWith("Bearer ")) return false;
  const user = createClient(URL, ANON, { ...noSession, global: { headers: { Authorization: auth } } });
  const r = await user.rpc("is_teacher");
  return !r.error && r.data === true;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return reply({ ok: false }, 405);
  try {
    const body = await req.json().catch(() => ({}));
    const action = String(body.action ?? "");

    if (action === "cron") {
      const ok = await rpc("svc_cron_ok", { p_secret: req.headers.get("x-cron-secret") ?? "" });
      if (!ok) return reply({ ok: false, error: "secret" }, 403);
      const out: Record<string, unknown> = {};
      try { out.reminder = await runReminder(); } catch (e) { out.reminder_error = String((e as Error).message); }
      try { out.chat = await runChatPush(); } catch (e) { out.chat_error = String((e as Error).message); }
      try { out.end_remind = await runEndRemind(); } catch (e) { out.end_remind_error = String((e as Error).message); }
      out.backup = await runBackup(false);
      return reply({ ok: true, ...out });
    }

    if (!(await isTeacher(req))) return reply({ ok: false, error: "要先登入老师账号" }, 403);

    if (action === "connect") {
      if (!GOOGLE_ID || !GOOGLE_SECRET) return reply({ ok: false, error: "Edge Function 还没设定 GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET" });
      const tok = await googleToken({ code: String(body.code ?? ""), redirect_uri: "postmessage", grant_type: "authorization_code" });
      if (!tok.refresh_token) {
        return reply({ ok: false, error: "Google 没给长期连线。去 myaccount.google.com/permissions 移除这个 app，再连接一次。" });
      }
      let email = "";
      try {
        const about = await drive(tok.access_token, "about?fields=user(emailAddress)");
        email = about?.user?.emailAddress ?? "";
      } catch (_e) { /* 拿不到 email 没关系 */ }
      await rpc("svc_google_save", { p_refresh: tok.refresh_token, p_email: email });
      const backup = await runBackup(true);
      return reply({ ok: true, email, backup });
    }

    if (action === "disconnect") {
      await rpc("svc_google_save", { p_refresh: null, p_email: null });
      return reply({ ok: true });
    }

    if (action === "backup-now") {
      return reply({ ok: true, backup: await runBackup(true) });
    }

    if (action === "test-push") {
      const subs = await rpc("svc_push_all");
      if (!subs || !subs.length) return reply({ ok: false, error: "还没有装置开推播" });
      const sent = await sendPush(subs, { title: "自动工程实作课", body: "✅ 推播测试成功！6 天没登入时会这样提醒你。", url: APP_URL + "#/t/settings" });
      return reply({ ok: true, sent });
    }

    return reply({ ok: false, error: "不知道要做什么" }, 400);
  } catch (e) {
    console.error(e);
    return reply({ ok: false, error: String((e as Error)?.message ?? e) }, 500);
  }
});
