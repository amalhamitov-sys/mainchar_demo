// Mainchar scoring. Shared by the server (which decides) and the Mini App (which only displays).
// Ported 1:1 from the card generator; keep both in sync.

export const KEYS = ['looks', 'aura', 'swag', 'rizz'];
export const LBL = ['LOOKS', 'AURA', 'SWAG', 'RIZZ'];
export const RU = { looks: 'Looks', aura: 'Aura', swag: 'Swag', rizz: 'Rizz' };

export const TIERS = [
  { id: 'common', min: 0, ru: 'Обычная', en: 'COMMON', c: '#c3c9cf', g: '#8d969f', foil: ['#8d969f', '#5d656d'] },
  { id: 'uncommon', min: 47, ru: 'Необычная', en: 'UNCOMMON', c: '#8ff0ae', g: '#3fbf6a', foil: ['#7be29a', '#2f9e56', '#a8f0bd'] },
  { id: 'rare', min: 57, ru: 'Редкая', en: 'RARE', c: '#a9cdff', g: '#3d8bff', foil: ['#9cc7ff', '#2f6fd6', '#bcd8ff'] },
  { id: 'epic', min: 65, ru: 'Эпическая', en: 'EPIC', c: '#d9c2ff', g: '#9b5cff', foil: ['#d2b6ff', '#7a3fd1', '#c9a6ff'] },
  { id: 'elite', min: 72, ru: 'Элитная', en: 'ELITE', c: '#ffbfdd', g: '#ff4fa3', foil: ['#ffb3d6', '#d6337a', '#ff9cc8'], holo: 1 },
  { id: 'heroic', min: 79, gate: 50, ru: 'Героическая', en: 'HEROIC', c: '#ffcf9e', g: '#ff8a2a', foil: ['#ffc58a', '#d9661f', '#ffb070'], holo: 1 },
  { id: 'legend', min: 85, gate: 60, ru: 'Легендарная', en: 'LEGENDARY', c: '#ffe27a', g: '#ffcf40', foil: ['#ffe08a', '#b8860b', '#ffd36b'], holo: 1 },
  { id: 'myth', min: 90, gate: 70, ru: 'Мифическая', en: 'MYTHIC', c: '#ff9a9a', g: '#ff3b3b', foil: ['#ff9a9a', '#c41e1e', '#ff7a7a'], holo: 1 },
  { id: 'cosmic', min: 95, gate: 80, ru: 'Космическая', en: 'COSMIC', c: '#c8f4ff', g: '#7c5cff', foil: 'rainbow', holo: 1 },
  { id: 'icon', min: 98, gate: 90, ru: 'Икона', en: 'ICON', c: '#ffffff', g: '#e8f6ff', foil: 'black', holo: 1 },
];
export const RAR = Object.fromEntries(TIERS.map(t => [t.id, t]));

export const PARTS = {
  looks: [['harmony', 'Гармония', .35], ['eyes', 'Глаза', .3], ['skin', 'Кожа', .2], ['hair', 'Волосы', .15]],
  aura: [['pose', 'Поза', .35], ['place', 'Место', .3], ['vibe', 'Герой', .35]],
  swag: [['clothes', 'Вещи', .7], ['colors', 'Сочетание', .3]],
  rizz: [['gaze', 'Взгляд', .45], ['expr', 'Мимика', .35], ['conf', 'Уверенность', .2]],
};
export const BONUS = {
  looks: { sharp_jawline: 'Sharp jawline', hunter_eyes: 'Hunter eyes', cat_eyes: 'Cat eyes', high_cheekbones: 'High cheekbones', full_lips: 'Full lips' },
  swag: { drip: 'Drip', kicks: 'Fresh kicks' },
};
export const BCOL = { looks: '#ffd54a', swag: '#7fe3ff' };
export const BONUS_PTS = 3, BONUS_MAX = 3;
// [check, category, cap on the 1-10 scale, reason]
export const CAPS = [['close_selfie', 'aura', 5, 'селфи вплотную'], ['messy_place', 'aura', 4, 'туалет или бардак на фоне'], ['mask_filter', 'aura', 3, 'маска-фильтр']];
export const FLAGS = { close_selfie: 'Селфи вплотную', messy_place: 'Бардак или туалет', beauty_filter: 'Бьюти-фильтр', mask_filter: 'Маска-фильтр' };
export const MINSEEN = .5, SKIN_FILTER = 5;
export const SET = { k: 1, wl: .37 };
export const AURA_W = .25;

const num = (v, d) => { v = Number(v); return Number.isFinite(v) ? v : d; };
const BALIAS = { jawline: 'sharp_jawline', sharp_jaw: 'sharp_jawline', hunter: 'hunter_eyes', hunter_eye: 'hunter_eyes', fox_eyes: 'cat_eyes', cat_eye: 'cat_eyes', cheekbones: 'high_cheekbones', lips: 'full_lips', accessories: 'drip', shoes: 'kicks', fresh_kicks: 'kicks', sneakers: 'kicks' };
const bonusList = v => Array.isArray(v) ? v : v && typeof v === 'object' ? Object.keys(v).filter(x => v[x] === true || v[x] === 'true') : typeof v === 'string' ? v.split(/[,;]/) : [];
const normB = v => [...new Set(bonusList(v).map(b => { const x = String(b).toLowerCase().trim().replace(/[\s\-]+/g, '_'); return BALIAS[x] || x; }))];

// Model JSON -> normalised result: per-category weighted raw score (1-10) or null when too little is visible.
export function clean(r) {
  if (!r || typeof r !== 'object' || !r.scores) throw Object.assign(new Error('invalid_json'), { code: 'invalid_json' });
  const out = { checks: r.checks || {}, reject_reason: r.reject_reason ? String(r.reject_reason) : null, scores: {}, headline: String(r.headline || ''), stylist_tip: String(r.stylist_tip || ''), face_box: r.face_box, person_box: r.person_box };
  const cl = v => Math.min(10, Math.max(1, v)), val = v => v == null || v === '' ? NaN : num(v, NaN), vis = r.visible && typeof r.visible === 'object' ? r.visible : {};
  out.visible = vis;
  for (const k of KEYS) {
    const o = r.scores[k] || {}, use = PARTS[k].map(([p, , w]) => ({ p, w, v: val(o[p]) })).filter(g => Number.isFinite(g.v)), seen = use.reduce((t, g) => t + g.w, 0);
    const sc = { why: String(o.why || ''), parts: Object.fromEntries(use.map(g => [g.p, cl(g.v)])), seen: Math.round(seen * 100) / 100, raw: null };
    if (use.length && seen > MINSEEN + 1e-9) sc.raw = Math.round(use.reduce((t, g) => t + g.w * sc.parts[g.p], 0) / seen * 10) / 10;
    else if (!use.length && Number.isFinite(val(o.raw))) { sc.raw = cl(val(o.raw)); sc.seen = 1; delete sc.parts; }
    if (BONUS[k]) sc.bonuses = normB(o.bonuses ?? (k === 'looks' ? r.bonuses : null)).filter(b => b in BONUS[k]).sort((x, y) => Object.keys(BONUS[k]).indexOf(x) - Object.keys(BONUS[k]).indexOf(y)).slice(0, BONUS_MAX);
    const vk = String(vis[k] || '').toLowerCase();
    if (vk === 'little' || vk === 'none') { sc.raw = null; sc.vis = vk; }
    out.scores[k] = sc;
  }
  return out;
}

// Applies the beauty-filter skin cap, bonuses and frame caps.
export function eff(res) {
  const ck = res.checks || {}, raw = {}, note = {};
  for (const k of KEYS) { raw[k] = res.scores[k].raw; note[k] = []; }
  const lp = res.scores.looks.parts;
  if (ck.beauty_filter === true && raw.looks != null && lp && lp.skin > SKIN_FILTER) {
    const ps = PARTS.looks.filter(([p]) => p in lp), sn = ps.reduce((t, [, , w]) => t + w, 0);
    raw.looks = Math.round(ps.reduce((t, [p, , w]) => t + w * (p === 'skin' ? SKIN_FILTER : lp[p]), 0) / sn * 10) / 10;
    note.looks.push(`кожа ${lp.skin.toFixed(1)} → ${SKIN_FILTER.toFixed(1)}: под фильтром её не оценить`);
  }
  const bon = {};
  for (const k in BONUS) {
    bon[k] = raw[k] != null ? (res.scores[k].bonuses || []) : [];
    if (bon[k].length) raw[k] = Math.min(10, Math.round((raw[k] + bon[k].length * BONUS_PTS / 10) * 10) / 10);
  }
  for (const [f, k, c, t] of CAPS) if (ck[f] === true && raw[k] != null && raw[k] > c) { raw[k] = c; note[k].push(`потолок ${c * 10}: ${t}`); }
  return { raw, note, bon };
}

export const weights = () => { const o = (1 - SET.wl - AURA_W) / 2; return { looks: SET.wl, aura: AURA_W, swag: o, rizz: o }; };
export const stat = raw => raw == null ? 0 : Math.round(Math.min(99, Math.max(1, 100 * (Math.min(10, Math.max(1, raw)) / 10) ** SET.k)));
export const rarOf = o => { let id = 'common'; for (const t of TIERS) if (o >= t.min) id = t.id; return id; };

// Final numbers for a card: four stats 0-99, overall, rarity (with minimum-stat gates).
export function score(res) {
  const s = {}, { raw } = eff(res);
  for (const k of KEYS) s[k] = stat(raw[k]);
  const w = weights(), weighted = KEYS.reduce((t, k) => t + w[k] * s[k], 0), sum = KEYS.reduce((t, k) => t + s[k], 0), avg = sum / KEYS.length;
  const o = Math.round(weighted), min = Math.min(...KEYS.map(k => s[k])), weak = KEYS.find(k => s[k] === min);
  let i = TIERS.findIndex(t => t.id === rarOf(o)), blocked = null;
  while (TIERS[i].gate && min < TIERS[i].gate) { if (!blocked) blocked = { tier: TIERS[i].id, need: TIERS[i].gate }; i--; }
  return { s, ovr: o, r: TIERS[i].id, sum, avg, weighted, min, weak, blocked };
}

// Why a photo cannot become a card, or null.
export function rejectReason(res) {
  const ck = res.checks || {};
  if (ck.not_real_photo === true) return 'Похоже, это не настоящее фото: скриншот, рисунок или сильная обработка.';
  if (ck.revealing === true) return 'Откровенные фото не принимаем. Выбери фото в одежде.';
  if (ck.face_visible === false) return 'Лицо видно плохо. Нужно фото, где хорошо видно лицо.';
  if (ck.one_main_person === false) return 'В кадре несколько людей, и непонятно, кто главный. Выбери фото, где ты один или явно в центре.';
  if (res.reject_reason) return String(res.reject_reason).replace(/[.\s]+$/, '') + '.';
  if (KEYS.every(k => res.scores[k].raw == null)) return 'На фото почти ничего не видно для оценки.';
  return null;
}
