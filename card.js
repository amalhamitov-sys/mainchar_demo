// Card and story drawing, ported from the card generator. card = { img, res, name, no }.
import { score, eff, RAR, KEYS, LBL, BONUS, BCOL } from './shared/scoring.js';

const FONT = 'Oswald, Impact, "Arial Narrow", sans-serif';
const vb = b => Array.isArray(b) && b.length === 4 && b.every(v => Number.isFinite(+v) && v >= 0 && v <= 1) && b[2] > b[0] && b[3] > b[1];

function crop(a) {
  const iw = a.img.naturalWidth || a.img.width, ih = a.img.naturalHeight || a.img.height, A = 944 / 1000;
  const pb = vb(a.res.person_box) ? a.res.person_box.map(Number) : [0, 0, 1, 1], fb = vb(a.res.face_box) ? a.res.face_box.map(Number) : null;
  let ch = Math.max(ih * .25, Math.min(ih, (pb[3] - pb[1]) * ih / .88)), cw = ch * A;
  if (cw > iw) { cw = iw; ch = cw / A; }
  if (ch > ih) { ch = ih; cw = ch * A; }
  const cx = (fb ? (fb[0] + fb[2]) / 2 : (pb[0] + pb[2]) / 2) * iw, top = fb ? fb[1] * ih - ch * .12 : pb[1] * ih - ch * .06;
  return [Math.max(0, Math.min(iw - cw, cx - cw / 2)), Math.max(0, Math.min(ih - ch, top)), cw, ch];
}
function rr(x, X, Y, W, H, R) { x.beginPath(); x.moveTo(X + R, Y); x.arcTo(X + W, Y, X + W, Y + H, R); x.arcTo(X + W, Y + H, X, Y + H, R); x.arcTo(X, Y + H, X, Y, R); x.arcTo(X, Y, X + W, Y, R); x.closePath(); }
function rainbow(x, W, H) { const g = x.createConicGradient ? x.createConicGradient(-1, W / 2, H / 2) : x.createLinearGradient(0, 0, W, H); [['#ff6b6b', 0], ['#ffd36b', .2], ['#5be38a', .4], ['#4fc3ff', .6], ['#b48cff', .8], ['#ff6b6b', 1]].forEach(([c, o]) => g.addColorStop(o, c)); return g; }
function lin(x, W, H, st) { const g = x.createLinearGradient(0, 0, W * .7, H); st.forEach((c, i) => g.addColorStop(i / (st.length - 1), c)); return g; }
function fit(x, t, max, size, wt) { let s = size; do { x.font = `${wt} ${s}px ${FONT}`; s -= 4; } while (x.measureText(t).width > max && s > 30); }

export function drawCard(cv, a) {
  cv.width = 1000; cv.height = 1400;
  const x = cv.getContext('2d'), W = 1000, H = 1400, { s, ovr, r } = score(a.res), R = RAR[r];
  x.clearRect(0, 0, W, H);
  if (R.foil === 'black') { rr(x, 0, 0, W, H, 56); x.fillStyle = rainbow(x, W, H); x.fill(); rr(x, 14, 14, W - 28, H - 28, 44); x.fillStyle = '#0b0b0c'; x.fill(); }
  else { rr(x, 0, 0, W, H, 56); x.fillStyle = R.foil === 'rainbow' ? rainbow(x, W, H) : lin(x, W, H, R.foil); x.fill(); }
  rr(x, 28, 28, 944, 1344, 36); x.fillStyle = '#101316'; x.fill();
  x.save(); rr(x, 28, 28, 944, 1344, 36); x.clip();
  if (a.img) { const [sx, sy, sw, sh] = crop(a); x.drawImage(a.img, sx, sy, sw, sh, 28, 28, 944, 1000); }
  let g = x.createLinearGradient(0, 28, 0, 330); g.addColorStop(0, 'rgba(0,0,0,.55)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(28, 28, 944, 302);
  g = x.createLinearGradient(0, 700, 0, 1030); g.addColorStop(0, 'rgba(16,19,22,0)'); g.addColorStop(1, '#101316'); x.fillStyle = g; x.fillRect(28, 700, 944, 330);
  if (R.holo) { g = x.createLinearGradient(100, 0, 900, 1000); g.addColorStop(.35, 'rgba(255,255,255,0)'); g.addColorStop(.5, 'rgba(255,255,255,.13)'); g.addColorStop(.65, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(28, 28, 944, 1000); }
  x.restore();
  rr(x, 40, 40, 920, 1320, 28); x.strokeStyle = R.c + '40'; x.lineWidth = 2; x.stroke();
  x.textBaseline = 'alphabetic'; x.textAlign = 'left'; x.shadowColor = 'rgba(0,0,0,.6)'; x.shadowBlur = 18;
  x.fillStyle = '#fff'; x.font = `700 200px ${FONT}`; x.fillText(String(ovr), 70, 230);
  x.fillStyle = R.c; x.font = `600 48px ${FONT}`; x.fillText(R.en, 76, 290);
  x.shadowBlur = 0; x.font = `600 40px ${FONT}`;
  if (a.no) { const no = '#' + String(a.no).padStart(4, '0'), nw = x.measureText(no).width; rr(x, 930 - nw - 36, 62, nw + 36, 62, 14); x.fillStyle = 'rgba(0,0,0,.55)'; x.fill(); x.fillStyle = '#e9ecef'; x.fillText(no, 930 - nw - 18, 107); }
  const EB = eff(a.res).bon, bl = ['looks'].flatMap(k => EB[k].map(b => [k, b]));
  x.font = `600 34px ${FONT}`;
  bl.forEach(([k, b], i) => { const t = '✦ ' + BONUS[k][b].toUpperCase(), bw = x.measureText(t).width, by = 146 + i * 66; rr(x, 930 - bw - 36, by, bw + 36, 54, 14); x.fillStyle = 'rgba(0,0,0,.6)'; x.fill(); x.strokeStyle = BCOL[k]; x.lineWidth = 2; x.stroke(); x.fillStyle = BCOL[k]; x.fillText(t, 930 - bw - 18, by + 39); });
  const nm = String(a.name || 'Игрок').toUpperCase(); x.fillStyle = '#fff'; fit(x, nm, 860, 96, 700); x.fillText(nm, 70, 1112);
  x.fillStyle = R.c; x.font = `600 40px ${FONT}`; x.fillText(R.ru.toUpperCase(), 72, 1166);
  x.fillStyle = 'rgba(255,255,255,.35)'; x.font = `600 30px ${FONT}`; x.textAlign = 'right'; x.fillText('MAINCHAR', 930, 1166);
  x.fillStyle = 'rgba(255,255,255,.1)'; x.fillRect(28, 1196, 944, 2);
  KEYS.forEach((k, i) => { const cx = 28 + 944 / 8 * (2 * i + 1); x.textAlign = 'center'; x.fillStyle = s[k] >= 90 ? '#ffd54a' : '#fff'; x.font = `700 88px ${FONT}`; x.fillText(String(s[k]), cx, 1298); x.fillStyle = '#a9b3ad'; x.font = '500 32px Inter, sans-serif'; x.fillText(LBL[i], cx, 1346); });
  x.textAlign = 'left';
  return cv;
}

export function drawStory(a) {
  const c = document.createElement('canvas'); c.width = 1080; c.height = 1920;
  const x = c.getContext('2d'), { r } = score(a.res), glow = RAR[r].g;
  x.fillStyle = '#0d0f11'; x.fillRect(0, 0, 1080, 1920);
  const g = x.createRadialGradient(540, 840, 80, 540, 840, 900); g.addColorStop(0, glow + '66'); g.addColorStop(1, 'rgba(13,15,17,0)'); x.fillStyle = g; x.fillRect(0, 0, 1080, 1920);
  x.fillStyle = '#eef0f2'; x.textAlign = 'center'; x.font = `600 52px ${FONT}`; x.fillText('МОЯ ОЦЕНКА В MAINCHAR', 540, 170);
  x.drawImage(drawCard(document.createElement('canvas'), a), 100, 230, 880, 1232);
  x.font = '600 46px Inter, sans-serif'; x.fillStyle = '#fff';
  const lines = []; let ln = '';
  for (const w of (a.res.headline || '').split(/\s+/)) { const tt = ln ? ln + ' ' + w : w; if (x.measureText(tt).width > 900 && ln) { lines.push(ln); ln = w; } else ln = tt; }
  if (ln) lines.push(ln);
  lines.slice(0, 3).forEach((l, i) => x.fillText(l, 540, 1570 + i * 62));
  x.fillStyle = '#9aa1a8'; x.font = '500 38px Inter, sans-serif'; x.fillText('Узнай свою оценку в Mainchar', 540, 1830);
  return c;
}

// Square picture for a Telegram avatar: the card on a glow in its rarity colour, sized to survive the round crop.
export function drawAvatar(a) {
  const c = document.createElement('canvas'); c.width = 1080; c.height = 1080;
  const x = c.getContext('2d'), R = RAR[score(a.res).r];
  x.fillStyle = '#0d0f11'; x.fillRect(0, 0, 1080, 1080);
  const g = x.createRadialGradient(540, 540, 60, 540, 540, 620); g.addColorStop(0, R.g + 'aa'); g.addColorStop(1, 'rgba(13,15,17,0)');
  x.fillStyle = g; x.fillRect(0, 0, 1080, 1080);
  const h = 820, w = h * 1000 / 1400;
  x.drawImage(drawCard(document.createElement('canvas'), a), 540 - w / 2, 540 - h / 2, w, h);
  return c;
}

// Small copy of the card for grids, without keeping a full-size canvas around.
const big = document.createElement('canvas');
export function drawThumb(cv, a, width = 320) {
  drawCard(big, a);
  cv.width = width; cv.height = Math.round(width * 1.4);
  const x = cv.getContext('2d'); x.imageSmoothingQuality = 'high';
  x.drawImage(big, 0, 0, cv.width, cv.height);
  return cv;
}
