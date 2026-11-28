// Demo build: the whole server lives in this file and runs in the browser.
// Ratings are test values computed from the photo bytes, not from the neural network.
// Photos and cards stay in this browser (IndexedDB) and are never uploaded.
import { clean, score, rejectReason } from './shared/scoring.js';

const T = window.Telegram && window.Telegram.WebApp;
const inTelegram = !!(T && T.platform && T.platform !== 'unknown');
const FREE = 2, PACK_STARS = 100, PACK = 10, MIN_AGE = 13;

// ---------- storage: IndexedDB, or memory when it is not available ----------
const mem = new Map();
const dbp = new Promise(ok => {
  try {
    const r = indexedDB.open('mainchar-demo', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ok(null);
  } catch { ok(null); }
});
async function req(mode, fn) {
  const db = await dbp;
  return new Promise((ok, no) => {
    const t = db.transaction('kv', mode), r = fn(t.objectStore('kv'));
    t.oncomplete = () => ok(r.result); t.onerror = () => no(t.error);
  });
}
const get = async k => (await dbp) ? req('readonly', s => s.get(k)) : mem.get(k);
const put = async (k, v) => { if (await dbp) await req('readwrite', s => s.put(v, k)); else mem.set(k, v); };
const del = async k => { if (await dbp) await req('readwrite', s => s.delete(k)); else mem.delete(k); };

// ---------- helpers ----------
class E { constructor(status, code) { this.status = status; this.code = code; } }
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const b64bytes = b64 => Uint8Array.from(atob(b64), c => c.charCodeAt(0));
function hashStr(s) { // cyrb53
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
}

// Same test judge as the server's MOCK_AI mode.
function judge(b64, mode) {
  if (mode === 'error') throw new E(503, 'ai_failed');
  if (mode === 'refusal') return null;
  let h = 0;
  for (let i = 0; i < b64.length; i += 97) h = (h * 31 + b64.charCodeAt(i)) >>> 0;
  const v = n => Math.round((4 + ((h >>> n) % 50) / 10) * 10) / 10;
  return clean({
    checks: { face_visible: true, one_main_person: true, close_selfie: false, messy_place: false, beauty_filter: false, mask_filter: false, revealing: mode === 'reject', not_real_photo: false },
    visible: { looks: 'enough', aura: 'enough', swag: 'enough', rizz: 'enough' },
    reject_reason: mode === 'reject' ? 'Откровенный кадр' : null,
    scores: {
      looks: { why: 'Тестовая оценка: в демо нейросеть не подключена', harmony: v(1), eyes: v(2), skin: v(3), hair: v(4), bonuses: { sharp_jawline: (h & 1) === 1, hunter_eyes: false, cat_eyes: false, high_cheekbones: false, full_lips: false } },
      aura: { why: 'Тестовая оценка', pose: v(5), place: v(6), vibe: v(7) },
      swag: { why: 'Тестовая оценка', clothes: v(8), colors: v(9), bonuses: { drip: false, kicks: false } },
      rizz: { why: 'Тестовая оценка', gaze: v(10), expr: v(11), conf: v(12) },
    },
    headline: 'Демо-карточка: настоящую оценку даст нейросеть после запуска',
    stylist_tip: 'В настоящей версии здесь будет совет стилиста именно по твоему фото',
    face_box: [0.38, 0.12, 0.62, 0.36], person_box: [0.15, 0.05, 0.85, 0.98],
  });
}

// ---------- users ----------
const users = new Map();
let lastUser = null;
async function userFrom(headers) {
  const auth = (headers && (headers.authorization || headers.Authorization)) || '';
  const tu = JSON.parse(new URLSearchParams(auth.replace(/^tma /, '')).get('user') || '{"id":1,"first_name":"Гость"}');
  if (!users.has(tu.id)) {
    const saved = await get('u:' + tu.id);
    users.set(tu.id, saved || { id: tu.id, firstName: tu.first_name || '', username: tu.username || '', cardName: tu.first_name || 'Игрок', birthYear: null, attempts: FREE, cardNo: null, mainAttempt: null, nextId: 1, atts: [] });
  }
  return (lastUser = users.get(tu.id));
}
const save = u => put('u:' + u.id, u);
const ageOf = u => u.birthYear ? new Date().getUTCFullYear() - u.birthYear : null;
function me(u) {
  const age = ageOf(u), main = u.atts.find(a => a.id === u.mainAttempt && a.status === 'ok');
  return {
    user: {
      id: u.id, firstName: u.firstName, username: u.username, cardName: u.cardName, birthYear: u.birthYear,
      needsOnboarding: !u.birthYear, tooYoung: age != null && age < MIN_AGE, minor: age != null && age < 18,
      attempts: u.attempts, cardNo: u.cardNo, mainAttempt: u.mainAttempt, main: main ? { overall: main.overall, rarity: main.rarity } : null,
    },
    invite: { link: location.origin + location.pathname, invited: 0, credited: 0, bonus: 1 },
    shop: { stars: PACK_STARS, attempts: PACK, buyStarsUrl: '' },
    support: 'mainchart_support', minAge: MIN_AGE, botUsername: '',
  };
}
const view = (a, u) => ({ id: a.id, createdAt: a.createdAt, res: a.result, score: score(a.result), name: u.cardName, cardNo: u.cardNo, main: u.mainAttempt === a.id });
const okAtt = (u, id) => { const a = u.atts.find(x => x.id === id && x.status === 'ok'); if (!a) throw new E(404, 'not_found'); return a; };

async function scorePhoto(u, body) {
  if (!u.birthYear) throw new E(403, 'onboarding');
  if (ageOf(u) < MIN_AGE) throw new E(403, 'too_young');
  const hash = hashStr(body.image);
  const prev = [...u.atts].reverse().find(a => a.hash === hash && (a.status === 'ok' || a.status === 'rejected'));
  if (prev && prev.status === 'rejected') return { rejected: prev.reason, repeat: true, me: me(u) };
  if (prev) return { attempt: view(prev, u), repeat: true, me: me(u) };
  if (u.attempts <= 0) throw new E(402, 'no_attempts');
  u.attempts--; const id = u.nextId++; await save(u);
  await sleep(2500 + Math.random() * 1500);
  let res;
  try { res = judge(body.image, body.mock); } catch (e) { u.attempts++; await save(u); throw e; }
  const reason = res ? rejectReason(res) : 'Это фото не получилось оценить. Попробуй другое: только ты, лицо хорошо видно, ты в одежде.';
  if (reason) { u.atts.push({ id, status: 'rejected', hash, reason }); await save(u); return { rejected: reason, spent: true, me: me(u) }; }
  const sc = score(res), a = { id, createdAt: Date.now(), status: 'ok', hash, result: res, overall: sc.ovr, rarity: sc.r, stats: sc.s };
  await put(`p:${u.id}:${id}`, new Blob([b64bytes(body.image)], { type: 'image/jpeg' }));
  u.atts.push(a);
  if (!u.cardNo) u.cardNo = 1;
  if (!u.mainAttempt) u.mainAttempt = id;
  await save(u);
  return { attempt: view(a, u), me: me(u) };
}

async function handle(method, p, body, headers) {
  const u = await userFrom(headers);
  let m;
  if (method === 'GET' && p === '/api/me') return me(u);
  if (method === 'POST' && p === '/api/profile') {
    if (body.birthYear !== undefined) {
      const y = Number(body.birthYear), cy = new Date().getUTCFullYear();
      if (!Number.isInteger(y) || y < cy - 100 || y > cy) throw new E(400, 'bad_year');
      if (u.birthYear) throw new E(409, 'year_set');
      if (body.agree !== true) throw new E(400, 'need_agree');
      u.birthYear = y;
    }
    if (body.cardName !== undefined) {
      const n = String(body.cardName).replace(/[\u0000-\u001f]/g, '').trim().slice(0, 24);
      if (!n) throw new E(400, 'bad_name');
      u.cardName = n;
    }
    await save(u); return me(u);
  }
  if (method === 'POST' && p === '/api/score') return scorePhoto(u, body);
  if (method === 'GET' && p === '/api/attempts') return { attempts: u.atts.filter(a => a.status === 'ok').reverse().map(a => ({ id: a.id, created_at: a.createdAt, overall: a.overall, rarity: a.rarity, stats: a.stats })) };
  if (method === 'GET' && (m = /^\/api\/attempts\/(\d+)$/.exec(p))) return view(okAtt(u, Number(m[1])), u);
  if (method === 'GET' && (m = /^\/api\/photo\/(\d+)$/.exec(p))) {
    okAtt(u, Number(m[1]));
    const blob = await get(`p:${u.id}:${m[1]}`);
    if (!blob) throw new E(404, 'not_found');
    return new Response(blob, { headers: { 'content-type': 'image/jpeg' } });
  }
  if (method === 'POST' && p === '/api/main') { u.mainAttempt = okAtt(u, Number(body.id)).id; await save(u); return me(u); }
  if (method === 'POST' && p === '/api/invoice') return { link: 'demo' };
  if (method === 'POST' && p === '/api/story') return { url: URL.createObjectURL(new Blob([b64bytes(body.image)], { type: 'image/png' })) };
  if (method === 'GET' && p === '/api/avatar') throw new E(404, 'no_avatar');
  if (method === 'POST' && p === '/api/delete') {
    for (const a of u.atts) await del(`p:${u.id}:${a.id}`);
    await del('u:' + u.id); users.delete(u.id);
    return { ok: true };
  }
  throw new E(404, 'not_found');
}

const realFetch = window.fetch.bind(window);
window.fetch = async (input, init = {}) => {
  const url = new URL(typeof input === 'string' ? input : input.url, location.href);
  if (url.origin !== location.origin || !url.pathname.startsWith('/api/')) return realFetch(input, init);
  try {
    const out = await handle(init.method || 'GET', url.pathname, init.body ? JSON.parse(init.body) : undefined, init.headers);
    return out instanceof Response ? out : json(200, out);
  } catch (e) {
    if (e instanceof E) return json(e.status, { error: e.code });
    console.error(e); return json(500, { error: 'server' });
  }
};

// ---------- Telegram features the demo cannot use ----------
// Pictures are shown full screen to save by long press: blob links cannot be downloaded or posted to stories.
function showPicture(url) {
  const d = document.createElement('div');
  d.className = 'demoShot';
  d.innerHTML = `<img alt="Картинка Mainchar"><p>Зажми картинку, чтобы сохранить. В настоящей версии она сразу скачается или уйдёт в сторис.</p><button type="button">Закрыть</button>`;
  d.querySelector('img').src = url;
  d.querySelector('button').onclick = () => d.remove();
  document.body.append(d);
}
if (T) {
  T.downloadFile = ({ url }) => showPicture(url);
  T.shareToStory = url => showPicture(url);
  // Purchase is free in the demo.
  T.openInvoice = async (link, cb) => {
    if (lastUser) { lastUser.attempts += PACK; await save(lastUser); }
    cb && cb('paid');
  };
  if (!inTelegram) {
    T.openLink = url => (url.startsWith('blob:') ? showPicture(url) : window.open(url, '_blank'));
    T.openTelegramLink = url => window.open(url, '_blank');
    T.close = () => location.reload();
  } else {
    const open = T.openLink.bind(T);
    T.openLink = (url, o) => (url.startsWith('blob:') ? showPicture(url) : open(url, o));
  }
}
