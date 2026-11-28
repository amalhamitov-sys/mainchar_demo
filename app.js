import { drawCard, drawStory, drawAvatar, drawThumb } from './card.js';
import { score, eff, RAR, KEYS, RU, BONUS, BCOL, BONUS_PTS, FLAGS } from './shared/scoring.js';

const T = window.Telegram && window.Telegram.WebApp;
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const plural = (n, one, few, many) => { const a = Math.abs(n) % 100, b = a % 10; return a > 10 && a < 20 ? many : b > 1 && b < 5 ? few : b === 1 ? one : many; };
const attWord = n => `${n} ${plural(n, 'попытка', 'попытки', 'попыток')}`;
const cardWord = n => `${n} ${plural(n, 'карточка', 'карточки', 'карточек')}`;
const ver = v => !!(T && T.isVersionAtLeast && T.isVersionAtLeast(v));
const inTelegram = !!(T && T.platform && T.platform !== 'unknown');

// initData: from Telegram, or from the URL hash when the script could not load.
const initData = (T && T.initData) || new URLSearchParams(location.hash.slice(1)).get('tgWebAppData') || '';

let me = null, cur = null, avatarUrl = null;
const data = new Map(); // attempt id -> { a, blob }

async function api(path, body) {
  const r = await fetch(path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { authorization: 'tma ' + initData, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (r.ok && r.headers.get('content-type')?.startsWith('image/')) return r.blob();
  const j = await r.json().catch(() => ({ error: 'server' }));
  if (!r.ok) throw { code: j.error || 'server', status: r.status };
  return j;
}

let toastT;
function toast(text, err) {
  const t = $('toast'); t.textContent = text; t.className = 'toast' + (err ? ' err' : ''); t.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, err ? 6000 : 3500);
}
const haptic = k => { try { T.HapticFeedback.notificationOccurred(k); } catch {} };

// ---------- navigation ----------
const VIEWS = ['load', 'error', 'onb', 'young', 'home', 'scan', 'reject', 'result', 'profile', 'friends', 'terms'];
const NO_HEADER = new Set(['load', 'error', 'onb', 'young']);
let back = null;
function show(v, backTo = null) {
  for (const x of VIEWS) $('v-' + x).hidden = x !== v;
  $('top').hidden = NO_HEADER.has(v);
  back = backTo;
  $('backBtn').hidden = !back || inTelegram;
  if (T && T.BackButton) { if (back && inTelegram) T.BackButton.show(); else T.BackButton.hide(); }
  window.scrollTo(0, 0);
}
const goBack = () => { const b = back; if (typeof b === 'function') b(); };
if (T && T.BackButton) T.BackButton.onClick(goBack);
$('backBtn').addEventListener('click', goBack);

// ---------- me, avatar ----------
function initials() { const n = (me && (me.user.firstName || me.user.username)) || '?'; return n.trim().slice(0, 1).toUpperCase(); }
function paintAva(el) {
  const img = el.querySelector('img'), txt = el.querySelector('span'), badge = el.querySelector('.avaScore'), main = me.user.main;
  if (avatarUrl) { img.src = avatarUrl; img.hidden = false; txt.textContent = ''; } else { img.hidden = true; txt.textContent = initials(); }
  el.style.setProperty('--ring', main ? RAR[main.rarity].g : '#2e343a');
  if (badge) { badge.hidden = !main; if (main) badge.textContent = main.overall; }
}
function setMe(m) {
  me = m;
  $('attN').textContent = me.user.attempts;
  $('attText').textContent = 'Осталось ' + attWord(me.user.attempts);
  $('makeBtn').textContent = me.user.attempts > 0 ? 'Сделать карточку' : 'Попытки закончились';
  $('meName').textContent = me.user.username ? '@' + me.user.username : (me.user.firstName || '');
  paintAva($('ava')); paintAva($('onbAva')); paintAva($('profAva'));
}
async function loadAvatar() {
  try { avatarUrl = URL.createObjectURL(await api('/api/avatar')); }
  catch { const u = T && T.initDataUnsafe && T.initDataUnsafe.user; avatarUrl = u && u.photo_url ? u.photo_url : null; }
  if (me) setMe(me);
}

// ---------- boot ----------
async function boot() {
  if (T) { try { T.ready(); T.expand(); T.setHeaderColor('#0e1013'); T.setBackgroundColor('#0e1013'); } catch {} }
  if (!initData) return show('error');
  try { setMe(await api('/api/me')); }
  catch (e) { $('errText').textContent = e.status === 401 ? 'Не получилось войти. Закрой приложение и открой его снова из бота.' : 'Сервер не отвечает. Попробуй чуть позже.'; return show('error'); }
  loadAvatar();
  document.querySelectorAll('.minAge').forEach(x => { x.textContent = me.minAge; });
  if (me.user.tooYoung) return show('young');
  if (me.user.needsOnboarding) return renderOnb();
  renderHome();
}

// ---------- onboarding ----------
function renderOnb() {
  $('onbName').textContent = me.user.firstName || me.user.username || 'Привет!';
  $('onbUser').textContent = me.user.username ? '@' + me.user.username : '';
  const sel = $('byear'), cy = new Date().getFullYear();
  if (sel.options.length < 2) for (let y = cy - 8; y >= cy - 90; y--) sel.add(new Option(String(y), String(y)));
  show('onb');
}
$('onbForm').addEventListener('submit', async e => {
  e.preventDefault();
  try {
    setMe(await api('/api/profile', { birthYear: Number($('byear').value), agree: $('agree').checked }));
    if (me.user.tooYoung) return show('young');
    renderHome();
  } catch { toast('Не получилось сохранить. Попробуй ещё раз.', true); }
});

// ---------- attempts and cards ----------
async function attemptData(id) {
  if (!data.has(id)) {
    const [a, blob] = await Promise.all([api('/api/attempts/' + id), api('/api/photo/' + id)]);
    data.set(id, { a, blob });
  }
  return data.get(id);
}
async function cardOf(id) {
  const { a, blob } = await attemptData(id);
  return { ...a, img: await createImageBitmap(blob), name: me.user.cardName, no: me.user.cardNo };
}
const fontsReady = () => Promise.all(['700 100px Oswald', '600 40px Oswald', '500 32px Inter', '600 46px Inter'].map(f => document.fonts.load(f))).catch(() => {});
let mainCard = null;
async function getMain() {
  if (!me.user.mainAttempt) return null;
  if (!mainCard || mainCard.id !== me.user.mainAttempt) mainCard = await cardOf(me.user.mainAttempt);
  mainCard.name = me.user.cardName; mainCard.no = me.user.cardNo;
  return mainCard;
}

// ---------- home ----------
async function renderHome() {
  show('home');
  $('homeStage').style.setProperty('--glow', '#4fd17a');
  try {
    const c = await getMain();
    if (!c) throw 0;
    await fontsReady();
    drawCard($('mainCard'), c); $('mainCard').hidden = false; $('emptyCard').hidden = true;
    $('homeStage').style.setProperty('--glow', RAR[score(c.res).r].g);
  } catch { $('mainCard').hidden = true; $('emptyCard').hidden = false; }
}
$('mainCard').addEventListener('click', async () => { const c = await getMain(); if (c) openResult(c, { from: renderHome }); });
$('meBtn').addEventListener('click', () => renderProfile());
$('attPill').addEventListener('click', () => renderProfile(true));
$('friendsBtn').addEventListener('click', () => renderFriends(renderHome));
$('shopBtn').addEventListener('click', () => renderProfile(true));

// ---------- making a card ----------
let resultFrom = renderHome;
$('makeBtn').addEventListener('click', pickPhoto);
$('againBtn').addEventListener('click', pickPhoto);
$('rejAgain').addEventListener('click', pickPhoto);
$('rejHome').addEventListener('click', () => renderHome());
function pickPhoto() {
  if (me.user.attempts <= 0) { toast('Попытки закончились. Позови друга или купи ещё.'); return renderProfile(true); }
  $('file').value = ''; $('file').click();
}
$('file').addEventListener('change', async () => {
  const f = $('file').files[0]; if (!f) return;
  let jpeg;
  try { jpeg = await shrink(f); } catch { return toast('Не получилось открыть это фото. Попробуй другое.', true); }
  $('scanImg').src = 'data:image/jpeg;base64,' + jpeg;
  show('scan');
  let t = 0; $('scanStatus').textContent = 'Сканирую фото… 0 с';
  const timer = setInterval(() => { t++; $('scanStatus').textContent = `Сканирую фото… ${t} с`; }, 1000);
  try {
    const mock = new URLSearchParams(location.search).get('mock');
    const r = await api('/api/score', { image: jpeg, ...(mock ? { mock } : {}) });
    setMe(r.me);
    if (r.rejected) {
      haptic('warning');
      $('rejReason').textContent = r.rejected;
      $('rejCost').textContent = r.repeat ? 'Это фото уже проверяли, попытка не потрачена.'
        : me.user.attempts > 0 ? `Попытка потрачена. Осталось ${attWord(me.user.attempts)}.` : 'Попытка потрачена, и попытки закончились.';
      $('rejAgain').textContent = me.user.attempts > 0 ? 'Выбрать другое фото' : 'Получить ещё попытки';
      return show('reject', renderHome);
    }
    const blob = await (await fetch('data:image/jpeg;base64,' + jpeg)).blob();
    data.set(r.attempt.id, { a: r.attempt, blob });
    const c = { ...r.attempt, img: await createImageBitmap(blob), name: me.user.cardName, no: me.user.cardNo };
    if (me.user.mainAttempt === c.id) mainCard = c;
    haptic('success');
    await fontsReady();
    openResult(c, { fresh: true, repeat: r.repeat, from: renderHome });
  } catch (e) {
    const M = {
      no_attempts: 'Попытки закончились. Позови друга или купи ещё.',
      busy: 'Предыдущее фото ещё сканируется.',
      ai_busy: 'Сейчас очень много желающих. Попробуй через минуту, попытка не потрачена.',
      ai_failed: 'Не получилось оценить фото из-за сбоя. Попытка не потрачена, попробуй ещё раз.',
      too_large: 'Фото слишком большое.', bad_image: 'Не получилось прочитать фото. Попробуй другое.',
    };
    await renderHome();
    toast(M[e.code] || 'Что-то пошло не так. Попробуй ещё раз.', true);
  } finally { clearInterval(timer); }
});

// Downscales to about 1.2 MP JPEG, like the generator.
async function shrink(file) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const k = Math.min(1, Math.sqrt(1_200_000 / (bmp.width * bmp.height)));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); bmp.close();
  const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', .9));
  const buf = new Uint8Array(await blob.arrayBuffer());
  let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(s);
}

// ---------- result ----------
function partsLine(k, sc) {
  if (sc.vis) return (sc.vis === 'none' ? 'Не видно' : 'Видно слишком мало') + ' для оценки, поэтому 0' + (k === 'swag' ? '. Сними хотя бы по грудь, и Swag начнёт считаться.' : '.');
  return '';
}
function openResult(c, { fresh = false, repeat = false, from = renderHome } = {}) {
  cur = c; c.name = me.user.cardName; c.no = me.user.cardNo; resultFrom = from;
  const S = score(c.res), E = eff(c.res), R = RAR[S.r], res = c.res, ck = res.checks || {};
  drawCard($('resCard'), c);
  $('resStage').classList.toggle('reveal', fresh);
  $('resStage').style.setProperty('--glow', R.g);
  const probs = Object.keys(FLAGS).filter(f => ck[f] === true).map(f => `<span class="chip flag">${FLAGS[f]}</span>`);
  const isMain = me.user.mainAttempt === c.id;
  $('resFacts').innerHTML = `
<div class="verdict"><b>${S.ovr}</b><div><span class="badge" style="background:${R.g}">${esc(R.ru)}</span><small>${repeat ? 'Это фото уже оценивали, оценка та же' : isMain ? 'Главная карточка' : 'Карточка'}</small></div></div>
${S.blocked ? `<p class="gate">До редкости «${esc(RAR[S.blocked.tier].ru)}» не хватило: нужно не меньше ${S.blocked.need} по каждому баллу, а ${RU[S.weak]} ${S.min}.</p>` : ''}
${res.headline ? `<p class="head">${esc(res.headline)}</p>` : ''}
${KEYS.map(k => `<div class="st"><span class="k">${RU[k]}</span><div class="bar"><i class="${S.s[k] >= 90 ? 'hi' : ''}" style="width:${S.s[k]}%"></i></div><span class="v${S.s[k] >= 90 ? ' hi' : ''}">${S.s[k]}</span><p>${esc(res.scores[k].why)} ${partsLine(k, res.scores[k])}${BONUS[k] && E.bon[k].length ? `<span class="bon" style="color:${BCOL[k]}">${E.bon[k].map(b => '✦ ' + BONUS[k][b] + ' +' + BONUS_PTS).join(' · ')}</span>` : ''}${E.note[k].length ? `<span class="cap">${esc(E.note[k].join('; '))}</span>` : ''}</p></div>`).join('')}
${probs.length ? `<div class="chips">${probs.join('')}</div>` : ''}
${res.stylist_tip ? `<div class="tip"><b>Совет стилиста:</b> ${esc(res.stylist_tip)}</div>` : ''}`;
  $('mainBtn').hidden = isMain;
  show('result', from);
}
$('mainBtn').addEventListener('click', async () => {
  try {
    setMe(await api('/api/main', { id: cur.id }));
    mainCard = cur; $('mainBtn').hidden = true; haptic('success');
    toast('Теперь это твоя главная карточка: она в профиле и на твоей аватарке.');
  } catch { toast('Не получилось. Попробуй ещё раз.', true); }
});

async function upload(canvas) {
  const b64 = canvas.toDataURL('image/png').split(',')[1];
  return (await api('/api/story', { image: b64 })).url;
}
async function shareStory(c, btn) {
  btn.disabled = true;
  try {
    await fontsReady();
    const url = await upload(drawStory(c));
    if (T && ver('7.8') && T.shareToStory) {
      const premium = T.initDataUnsafe && T.initDataUnsafe.user && T.initDataUnsafe.user.is_premium;
      T.shareToStory(url, { text: 'Моя карточка в Mainchar', ...(premium ? { widget_link: { url: me.invite.link, name: 'Узнать свою оценку' } } : {}) });
    } else saveUrl(url, 'mainchar-story.png');
  } catch { toast('Не получилось подготовить сторис.', true); }
  finally { btn.disabled = false; }
}
$('storyBtn').addEventListener('click', () => shareStory(cur, $('storyBtn')));
$('saveBtn').addEventListener('click', async () => {
  const btn = $('saveBtn'); btn.disabled = true;
  try { saveUrl(await upload(drawCard(document.createElement('canvas'), cur)), `mainchar-${cur.id}.png`); }
  catch { toast('Не получилось сохранить.', true); }
  finally { btn.disabled = false; }
});
function saveUrl(url, name) {
  // downloadFile throws when a download is already open or the version is old: then just open the picture.
  try { if (T && ver('8.0') && T.downloadFile) return T.downloadFile({ url, file_name: name }); } catch {}
  if (T && T.openLink) T.openLink(url); else window.open(url, '_blank');
}

// ---------- profile ----------
let gridObs = null;
async function renderProfile(toShop) {
  show('profile', renderHome);
  $('profName').textContent = me.user.firstName || me.user.username || 'Игрок';
  $('profUser').textContent = me.user.username ? '@' + me.user.username : '';
  $('profNo').textContent = me.user.cardNo ? 'Карточка #' + String(me.user.cardNo).padStart(4, '0') : 'Пока без карточки';
  paintAva($('profAva'));
  $('cardName').value = me.user.cardName || '';
  $('packTitle').textContent = attWord(me.shop.attempts);
  $('buyBtn').textContent = `${me.shop.stars} ⭐`;
  $('buyStarsWrap').hidden = !me.shop.buyStarsUrl;
  if (toShop) setTimeout(() => $('shop').scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);

  $('profMain').hidden = !me.user.mainAttempt;
  if (me.user.mainAttempt) {
    getMain().then(async c => { await fontsReady(); drawCard($('profCard'), c); $('profStage').style.setProperty('--glow', RAR[score(c.res).r].g); }).catch(() => { $('profMain').hidden = true; });
  }
  let list = [];
  try { list = (await api('/api/attempts')).attempts; } catch {}
  $('gridTitle').textContent = list.length ? 'Мои карточки · ' + list.length : 'Мои карточки';
  $('gridEmpty').hidden = list.length > 0;
  if (gridObs) gridObs.disconnect();
  $('grid').innerHTML = list.map(a => `<button type="button" data-att="${a.id}" aria-label="Карточка ${a.overall}, ${esc(RAR[a.rarity].ru)}"><canvas width="320" height="448"></canvas>${a.id === me.user.mainAttempt ? '<span class="tag">ГЛАВНАЯ</span>' : ''}</button>`).join('');
  // Cards are drawn only when they scroll into view, one at a time.
  let chain = Promise.resolve();
  gridObs = new IntersectionObserver(entries => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      gridObs.unobserve(e.target);
      const b = e.target, id = Number(b.dataset.att);
      chain = chain.then(async () => {
        try { await fontsReady(); const c = await cardOf(id); drawThumb(b.querySelector('canvas'), c); c.img.close(); } catch {}
      });
    }
  }, { rootMargin: '200px' });
  for (const b of $('grid').children) gridObs.observe(b);
}
$('grid').addEventListener('click', async e => {
  const b = e.target.closest('[data-att]'); if (!b) return;
  try { await fontsReady(); openResult(await cardOf(Number(b.dataset.att)), { from: () => renderProfile() }); }
  catch { toast('Не получилось открыть карточку.', true); }
});
$('profCard').addEventListener('click', async () => { const c = await getMain(); if (c) openResult(c, { from: () => renderProfile() }); });
$('avaBtn').addEventListener('click', async () => {
  const btn = $('avaBtn'); btn.disabled = true;
  try {
    await fontsReady();
    saveUrl(await upload(drawAvatar(await getMain())), 'mainchar-avatar.png');
    toast('Сохрани картинку и поставь её на аватарку в настройках Telegram.');
  } catch { toast('Не получилось подготовить картинку.', true); }
  finally { btn.disabled = false; }
});
$('profStory').addEventListener('click', async () => shareStory(await getMain(), $('profStory')));
$('saveName').addEventListener('click', async () => {
  try {
    setMe(await api('/api/profile', { cardName: $('cardName').value }));
    toast('Имя сохранено.');
    renderProfile();
  } catch { toast('Введи имя.', true); }
});
$('buyBtn').addEventListener('click', async () => {
  if (!T || !T.openInvoice) return toast('Покупка работает только в Telegram.', true);
  try {
    const { link } = await api('/api/invoice', {});
    T.openInvoice(link, async status => {
      if (status !== 'paid') return;
      haptic('success');
      const before = me.user.attempts;
      // The bot credits attempts when Telegram confirms the payment; that can take a moment.
      for (let i = 0; i < 10; i++) { await new Promise(r => setTimeout(r, 1000)); setMe(await api('/api/me')); if (me.user.attempts > before) break; }
      toast(`Готово! Теперь у тебя ${attWord(me.user.attempts)}.`);
    });
  } catch { toast('Не получилось открыть оплату.', true); }
});
$('buyStars').addEventListener('click', e => {
  e.preventDefault(); const u = me.shop.buyStarsUrl;
  if (T && /^https:\/\/t\.me\//.test(u)) T.openTelegramLink(u); else if (T) T.openLink(u); else window.open(u, '_blank');
});
$('friendsLink').addEventListener('click', e => { e.preventDefault(); renderFriends(() => renderProfile()); });
$('supportLink').addEventListener('click', e => {
  e.preventDefault();
  const u = me.support ? `https://t.me/${me.support}` : `https://t.me/${me.botUsername}`;
  if (T) T.openTelegramLink(u); else window.open(u, '_blank');
});
$('deleteLink').addEventListener('click', e => {
  e.preventDefault();
  const doIt = async ok => {
    if (!ok) return;
    try { await api('/api/delete', {}); toast('Все твои данные удалены.'); setTimeout(() => (T && inTelegram ? T.close() : location.reload()), 1500); }
    catch { toast('Не получилось удалить. Напиши в поддержку.', true); }
  };
  const q = 'Удалить все твои карточки и фото? Купленные попытки тоже пропадут. Это нельзя отменить.';
  if (T && inTelegram && ver('6.2')) T.showConfirm(q, doIt); else doIt(confirm(q));
});
for (const id of ['termsLink', 'termsLink2']) $(id).addEventListener('click', e => {
  e.preventDefault();
  show('terms', me.user.needsOnboarding ? () => show('onb') : () => renderProfile());
  if (me.user.needsOnboarding) $('top').hidden = true;
});

// ---------- friends ----------
function renderFriends(from) {
  $('refLink').textContent = me.invite.link;
  $('refBonus').textContent = me.invite.bonus;
  $('invited').textContent = me.invite.invited; $('credited').textContent = me.invite.credited;
  show('friends', from);
}
$('shareRef').addEventListener('click', () => {
  const text = 'Нейросеть оценила мою внешность, ауру, стиль и rizz. Проверь, какая карточка выпадет тебе';
  const u = `https://t.me/share/url?url=${encodeURIComponent(me.invite.link)}&text=${encodeURIComponent(text)}`;
  if (T && inTelegram) T.openTelegramLink(u); else window.open(u, '_blank');
});
$('copyRef').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(me.invite.link); toast('Ссылка скопирована.'); } catch { toast('Скопируй ссылку вручную.'); }
});

boot();
