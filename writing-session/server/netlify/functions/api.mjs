// Saves what people add on the writing session page and notifies subscribed phones.
// Reading is open. Adding, removing and subscribing need the session code (env WRITER_CODE).
import { getStore } from "@netlify/blobs";
import webpush from "web-push";
import { randomUUID, timingSafeEqual, createHash } from "node:crypto";

const PAGE = "https://vennord.github.io/venno-rd-A-R/writing-session/";
const ORIGINS = ["https://vennord.github.io"];
const CHUNK = 4 * 1024 * 1024, MAX_CHUNKS = 15; // 60 MB per file
const PUSH_HOSTS = /(^|\.)(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/;
const ID = /^[0-9a-f-]{36}$/, EID = /^\d{13}-[0-9a-f-]{36}$/;
const store = (n) => getStore({ name: n, consistency: "strong" });
const env = (k) => (globalThis.Netlify ? Netlify.env.get(k) : process.env[k]);
const h = (s) => createHash("sha256").update(s).digest();
const clean = (s) => String(s || "").trim().toLowerCase().replace(/\s+/g, "");
const allowed = (req) => { const c = clean(env("WRITER_CODE")); return !!c && timingSafeEqual(h(clean(req.headers.get("x-code"))), h(c)); };
const text = (v, n) => String(v ?? "").replace(/\r\n?/g, "\n").trim().slice(0, n);

async function vapid() {
  const s = store("push");
  let k = await s.get("vapid", { type: "json" });
  if (!k) { await s.setJSON("vapid", webpush.generateVAPIDKeys(), { onlyIfNew: true }); k = await s.get("vapid", { type: "json" }); }
  return k;
}
async function notify(title, body) {
  const s = store("push"), k = await vapid();
  webpush.setVapidDetails(PAGE, k.publicKey, k.privateKey);
  const { blobs } = await s.list({ prefix: "sub/" });
  await Promise.all(blobs.map(async (b) => {
    const sub = await s.get(b.key, { type: "json" });
    if (!sub) return;
    try { await webpush.sendNotification(sub, JSON.stringify({ title, body, url: PAGE }), { TTL: 86400, timeout: 8000 }); }
    catch (e) { if (e.statusCode === 404 || e.statusCode === 410) await s.delete(b.key); else console.log("push failed", e.statusCode || e.message); }
  }));
}
async function entries() {
  const s = store("entries"), { blobs } = await s.list();
  const all = await Promise.all(blobs.map((b) => s.get(b.key, { type: "json" })));
  return all.filter(Boolean).sort((a, b) => a.at - b.at);
}

async function route(req, context) {
  const p = new URL(req.url).pathname.replace(/^\/api\/?/, "").split("/"), m = req.method;
  const json = (d, status = 200) => Response.json(d, { status, headers: { "cache-control": "no-store" } });
  const no = () => json({ error: "code" }, 401);

  if (m === "GET" && p[0] === "entries") return json({ entries: await entries() });
  if (m === "GET" && p[0] === "push-key") return json({ key: (await vapid()).publicKey });
  if (m === "GET" && p[0] === "audio" && ID.test(p[1]) && /^\d{1,2}$/.test(p[2] || "")) {
    const d = await store("audio").get(`${p[1]}/${+p[2]}`, { type: "stream" });
    return d ? new Response(d, { headers: { "content-type": "application/octet-stream", "cache-control": "public, max-age=31536000, immutable" } }) : json({ error: "missing" }, 404);
  }
  if (!allowed(req)) return no();
  if (m === "POST" && p[0] === "check") return json({ ok: true });

  if (m === "PUT" && p[0] === "audio" && ID.test(p[1]) && /^\d{1,2}$/.test(p[2] || "") && +p[2] < MAX_CHUNKS) {
    const buf = await req.arrayBuffer();
    if (!buf.byteLength || buf.byteLength > CHUNK) return json({ error: "size" }, 413);
    const r = await store("audio").set(`${p[1]}/${+p[2]}`, buf, { onlyIfNew: true });
    return json({ ok: r.modified !== false });
  }
  if (m === "POST" && p[0] === "entries") {
    const b = await req.json(), title = text(b.title, 80), lyrics = text(b.lyrics, 12000), note = text(b.note, 1000), by = text(b.by, 40);
    const refs = [];
    for (const r of (Array.isArray(b.refs) ? b.refs : []).slice(0, 6)) {
      if (r.kind === "link") { try { const u = new URL(r.url); if (u.protocol === "https:" || u.protocol === "http:") refs.push({ kind: "link", url: u.href.slice(0, 600) }); } catch {} }
      if (r.kind === "audio" && ID.test(r.id) && r.chunks > 0 && r.chunks <= MAX_CHUNKS)
        refs.push({ kind: "audio", id: r.id, chunks: Math.floor(r.chunks), name: text(r.name, 120), type: /^audio\/[\w.+-]+$/.test(r.type) ? r.type : "audio/mpeg" });
    }
    if (!title) return json({ error: "title" }, 400);
    if (!lyrics && !note && !refs.length) return json({ error: "empty" }, 400);
    const at = Date.now(), e = { id: `${at}-${randomUUID()}`, at, song: text(b.song, 60) || null, title, lyrics, note, by, refs };
    await store("entries").setJSON(e.id, e);
    const what = [lyrics && "lyrics", refs.length && (refs.length > 1 ? "references" : "a reference"), !lyrics && !refs.length && "a note"].filter(Boolean).join(" and ");
    const job = notify(e.song ? title : `New song: ${title}`, `${by || "Someone"} added ${what}`).catch((x) => console.log("notify", x.message));
    context?.waitUntil ? context.waitUntil(job) : await job;
    return json({ entry: e });
  }
  if (m === "DELETE" && p[0] === "entries" && EID.test(p[1] || "")) {
    const s = store("entries"), e = await s.get(p[1], { type: "json" });
    if (e) for (const r of e.refs) if (r.kind === "audio") for (let i = 0; i < r.chunks; i++) await store("audio").delete(`${r.id}/${i}`);
    await s.delete(p[1]);
    return json({ ok: true });
  }
  if (m === "POST" && p[0] === "subscribe") {
    const sub = await req.json();
    let host = ""; try { const u = new URL(sub.endpoint); if (u.protocol === "https:") host = u.hostname; } catch {}
    if (!PUSH_HOSTS.test(host) || !sub.keys?.p256dh || !sub.keys?.auth) return json({ error: "subscription" }, 400);
    await store("push").setJSON("sub/" + h(sub.endpoint).toString("hex"), { endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } });
    return json({ ok: true });
  }
  return json({ error: "not found" }, 404);
}

export default async (req, context) => {
  const o = req.headers.get("origin"), cors = { vary: "Origin", "access-control-allow-origin": ORIGINS.includes(o) || (env("DEV_ORIGIN") && o === env("DEV_ORIGIN")) ? o : ORIGINS[0], "access-control-allow-methods": "GET,POST,PUT,DELETE", "access-control-allow-headers": "content-type,x-code", "access-control-max-age": "86400" };
  let res;
  if (req.method === "OPTIONS") res = new Response(null, { status: 204 });
  else try { res = await route(req, context); } catch (e) { console.error(e); res = Response.json({ error: "server" }, { status: 500 }); }
  for (const [k, v] of Object.entries(cors)) res.headers.set(k, v);
  return res;
};
export const config = { path: "/api/*", rateLimit: { windowLimit: 150, windowSize: 60, aggregateBy: ["ip", "domain"] } };
