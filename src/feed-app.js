'use strict';
/* ---------- داده ---------- */
const CATS = /*__CATS__*/[];
const RAW = /*__DATA__*/[];          // [نام، لینک، توضیح، هشدار، منبع(۰=همان لینک)، تاریخ تایید، دسته، وضعیت(۰ تایید،۱ نامطمئن،۲ رد)، دلیل، پروفایل منبع(-۱=رسمی)، لینک غیرفعال(۱=فقط هشدار، بدون لینک)]
const PROFILES = /*__PROFILES__*/[]; // [شناسه، نوع، نام، کاربر، دامنه، لینک، درباره]
const NOTE = /*__NOTE__*/"";
const EXPIRED = CATS.indexOf('منقضی‌شده');
const CAT_GROUPS = [
  {t:'هوش مصنوعی', cats:['API و مدل AI', 'اخبار هوش مصنوعی', 'هارنس‌های AI', 'هوش مصنوعی بی‌سانسور']},
  {t:'هاست و دامنه', cats:['VPS و هاستینگ', 'دامین']},
  {t:'ابزار و آموزش', cats:['ابزار اوپن‌سورس', 'دوره و گواهی']},
  {t:'شبکه', cats:['VPN و پروکسی']},
  {t:'رسانه', cats:['موزیک', 'عکس', 'ویدیو', 'سه‌بعدی و طراحی']},
  {t:'جامعه', cats:['کانال‌های تلگرام', 'اکانت‌های شکارچی', 'ردیاب‌ها']},
  {t:'بایگانی', cats:['منقضی‌شده']},
].map(g => ({t:g.t, cats:g.cats.map(c => CATS.indexOf(c)).filter(i => i >= 0)}));
const ST_KEYS = ['ok', 'uns', 'rej'];
const ST_LABEL = {ok:'تاییدشده', uns:'مطمئن نیستیم', rej:'رد شده', new:'بررسی‌نشده'};
const KIND_LABEL = {site:'سایت', telegram:'کانال تلگرام', x:'حساب X'};

const SYSTEM = {id:'sys', name:'Everything for Free', handle:'eff', system:true, joined:'2026-12-05', bio:NOTE};
const SOURCES = PROFILES.map(r => ({id:'src_' + r[0], handle:r[0], kind:r[1], name:r[2], user:r[3], host:r[4], link:r[5], bio:r[6], source:true, joined:'2026-12-05'}));
const SOURCE_BY_ID = new Map(SOURCES.map(s => [s.id, s]));

/* زمان پست‌های اولیه همان تاریخ تایید است؛ داخل یک روز، دسته‌ها یکی‌درمیان می‌آیند.
   rk رتبهٔ آیتم در دسته‌اش است (ترتیب فایل خام = بهترین اول)؛ مرتب‌سازی «بهترین» با آن کار می‌کند. */
const SEED = (() => {
  const k = {}, kc = {};
  return RAW.map((r, i) => {
    const g = r[5] + '|' + r[6], rank = k[g] = (k[g] ?? -1) + 1;
    const crk = kc[r[6]] = (kc[r[6]] ?? -1) + 1;
    return {id:'s' + (i + 1), author: r[9] >= 0 ? SOURCES[r[9]].id : 'sys', name:r[0], url:r[1], desc:r[2], warn:r[3] || '',
      src: r[4] === 0 ? r[1] : r[4], verified:r[5], cat:r[6], st:ST_KEYS[r[7]], why:r[8] || '', blocked:r[10] === 1, rk:crk,
      ts: Date.parse(r[5] + 'T12:00:00Z') - (rank * CATS.length + r[6]) * 1000};
  });
})();
const SEED_BY_ID = new Map(SEED.map(p => [p.id, p]));
SOURCES.forEach(s => { s.n = SEED.filter(p => p.author === s.id).length; });

/* ---------- ذخیره‌سازی ---------- */
const KEY = 'eff:v1', IMGK = 'eff:img:', LOGO_KEY = 'eff:logos', THEME_KEY = 'eff:theme';
let storageOK = true;
function uid(p){ return p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
function blank(){ return {v:1, accounts:[], current:null, posts:[], likes:{}, saves:{}, comments:{}, reports:{}, views:{}, follows:{}, topics:{}}; }
function lsGet(k){ try { return localStorage.getItem(k); } catch (e) { storageOK = false; return null; } }
function load(){
  let raw = lsGet(KEY);
  if (!raw) { // انتقال داده نسخه قبلی (شکارگاه)
    const old = lsGet('shekargah:v1');
    if (old) { raw = old; try { JSON.parse(old).posts.forEach(p => { const d = localStorage.getItem('shekargah:img:' + p.id); if (d) localStorage.setItem(IMGK + p.id, d); }); } catch (e) {} }
  }
  try {
    const s = JSON.parse(raw);
    if (s && s.v === 1 && Array.isArray(s.accounts) && s.accounts.length) {
      for (const k of ['likes', 'saves', 'comments', 'reports', 'views', 'follows', 'topics']) s[k] = s[k] || {};
      // فقط کاربرها دنبال می‌شوند، نه سایت‌ها و منبع‌ها
      const ids = new Set(s.accounts.map(a => a.id));
      for (const a in s.follows) { s.follows[a] = s.follows[a].filter(x => ids.has(x) && x !== a); if (!s.follows[a].length) delete s.follows[a]; }
      s.posts = Array.isArray(s.posts) ? s.posts : [];
      if (!s.accounts.some(a => a.id === s.current)) s.current = s.accounts[0].id;
      return s;
    }
  } catch (e) {}
  return blank();
}
let S = load();
function save(){
  try { localStorage.setItem(KEY, JSON.stringify(S)); return true; }
  catch (e) { toast('ذخیره نشد؛ حافظه مرورگر پر است.'); return false; }
}
function getImg(id){ return lsGet(IMGK + id); }

/* ---------- کمکی‌ها ---------- */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
function esc(s){ return String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c])); }
const fa = n => Number(n).toLocaleString('fa-IR');
const dFmt = new Intl.DateTimeFormat('fa-IR-u-ca-gregory', {day:'numeric', month:'long'});
const dFmtY = new Intl.DateTimeFormat('fa-IR-u-ca-gregory', {day:'numeric', month:'long', year:'numeric'});
function fmtDay(iso){ const d = new Date(iso + 'T12:00:00Z'); return d.getUTCFullYear() === new Date().getFullYear() ? dFmt.format(d) : dFmtY.format(d); }
function fmtDayFull(iso){ return dFmtY.format(new Date(iso + 'T12:00:00Z')); }
function rel(ts){
  const s = (Date.now() - ts) / 1000;
  if (s < 60) return 'همین حالا';
  if (s < 3600) return fa(Math.floor(s / 60)) + ' دقیقه پیش';
  if (s < 86400) return fa(Math.floor(s / 3600)) + ' ساعت پیش';
  return dFmt.format(new Date(ts));
}
function hostOf(u){ try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return u; } }
function norm(s){
  return String(s).toLowerCase()
    .replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/ؤ/g, 'و').replace(/[إأآ]/g, 'ا').replace(/ة/g, 'ه')
    .replace(/[\u064B-\u065F\u0670\u200c\u200d\u200e\u200f]/g, '')
    .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
}
function has(arr, v){ return !!arr && arr.includes(v); }
function toggleIn(map, key, val){
  const a = map[key] || (map[key] = []);
  const i = a.indexOf(val);
  if (i >= 0) a.splice(i, 1); else a.unshift(val);
  if (!a.length) delete map[key];
  return i < 0;
}
const HUES = [18, 32, 45, 88, 140, 165, 188, 205, 352];
function hueOf(s){ let h = 0; for (const c of String(s)) h = (h * 31 + c.codePointAt(0)) >>> 0; return HUES[h % HUES.length]; }
function letterOf(s){ const m = String(s || '').replace(/^@/, '').match(/[\p{L}\p{N}]/u); return m ? m[0].toUpperCase() : '?'; }

/* ---------- آیکون‌ها و لوگو ---------- */
const IC = {
  home:'<path d="M3.5 10.5 12 3.5l8.5 7V20a.8.8 0 0 1-.8.8H15v-6.3H9v6.3H4.3a.8.8 0 0 1-.8-.8z"/>',
  users:'<circle cx="9" cy="8.5" r="3.5"/><path d="M2.5 20c.5-3.4 3.1-5.6 6.5-5.6s6 2.2 6.5 5.6M16 4.6a3.5 3.5 0 0 1 0 7.8M18.2 14.6c1.9.8 3 2.6 3.3 5.4"/>',
  bookmark:'<path d="M6.5 3.5h11v17l-5.5-4.2-5.5 4.2z"/>',
  user:'<circle cx="12" cy="8" r="4"/><path d="M4.5 20.5c.6-3.9 3.7-6.5 7.5-6.5s6.9 2.6 7.5 6.5"/>',
  grid:'<rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="3.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="3.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  search:'<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
  heart:'<path d="M12 20s-7.2-4.5-9-9.4C1.8 7.4 3.9 4.5 7.1 4.5c2 0 3.4 1.1 4.9 3 1.5-1.9 2.9-3 4.9-3 3.2 0 5.3 2.9 4.1 6.1C19.2 15.5 12 20 12 20z"/>',
  comment:'<path d="M4 5.5h16v10.5H9.5L4.5 20z"/>',
  share:'<path d="M12 3.5v11M7.5 8 12 3.5 16.5 8M5 13.5v6.5h14v-6.5"/>',
  flag:'<path d="M5.5 21V4M5.5 4.5h11l-2.2 4 2.2 4h-11"/>',
  ext:'<path d="M14 4h6v6M20 4l-8.5 8.5M18 14v6H4V6h6"/>',
  alert:'<path d="M12 3.5 2.8 19.5h18.4z"/><path d="M12 10v4.2M12 17v.1"/>',
  check:'<path d="m5 12.5 4.2 4L19 7"/>',
  question:'<circle cx="12" cy="12" r="9"/><path d="M9.6 9.4a2.5 2.5 0 1 1 3.4 2.3c-.7.3-1 .8-1 1.5v.5M12 16.8v.1"/>',
  back:'<path d="M5 12h14M13 6l6 6-6 6"/>',
  fwd:'<path d="M19 12H5M11 6l-6 6 6 6"/>',
  eye:'<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
  image:'<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><circle cx="9" cy="10" r="1.8"/><path d="m20.5 16-5-5-9.5 8.5"/>',
  x:'<path d="M6 6l12 12M18 6 6 18"/>',
  trash:'<path d="M4 7h16M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13"/>',
  edit:'<path d="M4 20h4L19 9l-4-4L4 16z"/>',
  globe:'<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z"/>',
  hash:'<path d="M9.5 3.5 7.5 20.5M16.5 3.5l-2 17M4 8.5h16.5M3.5 15.5H20"/>',
  trophy:'<path d="M7.5 4h9v5a4.5 4.5 0 0 1-9 0zM7.5 6H4.5a3 3 0 0 0 3 4M16.5 6h3a3 3 0 0 1-3 4M12 13.5V17M8.5 20.5h7M9.5 17h5v3.5h-5z"/>',
  shield:'<path d="M12 3.2 19.5 6v5.6c0 4.4-3.1 8-7.5 9.2-4.4-1.2-7.5-4.8-7.5-9.2V6z"/><path d="M9.5 12h5"/>',
  moon:'<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
  sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>'
};
function icon(n, fill){ return `<svg class="i${fill ? ' fill' : ''}" viewBox="0 0 24 24" aria-hidden="true">${IC[n]}</svg>`; }
/* لوگوی EFF — رنگ‌ها از تم می‌آیند */
const MARK = '<svg viewBox="0 0 48 48" aria-hidden="true" style="display:block;width:100%;height:100%"><rect x="2" y="2" width="44" height="44" rx="13" style="fill:var(--accent)"/><path d="M17.2 15.2h-5.45v17.6h5.45M11.75 24h4.4M27.7 15.2h-5.45v17.6M22.25 24h4.4M38.2 15.2h-5.45v17.6M32.75 24h4.4" style="fill:none;stroke:var(--on-accent);stroke-width:3.5;stroke-linejoin:miter"/></svg>';
function hydrateIcons(root = document){
  $$('svg[data-ic]', root).forEach(s => { s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); s.innerHTML = IC[s.dataset.ic]; s.removeAttribute('data-ic'); });
  $$('[data-mark]', root).forEach(s => { s.innerHTML = MARK; s.removeAttribute('data-mark'); });
}

/* ---------- لوگوی خود سایت‌ها ----------
   به ترتیب امتحان می‌شود: فاوآیکون گوگل (۱۲۸px)، apple-touch-icon خود سایت، آیکون داک‌داک‌گو.
   آیکون پیش‌فرض گوگل (کره ۱۶ پیکسلی) قبول نمی‌شود. نتیجه هر دامنه در مرورگر به خاطر سپرده می‌شود. */
let LOGOS = {}; try { LOGOS = JSON.parse(lsGet(LOGO_KEY)) || {}; } catch (e) {}
let logoT;
function memoLogo(k, v){
  if (LOGOS[k] === v) return;
  if (v === -1 && navigator.onLine === false) return;
  LOGOS[k] = v; clearTimeout(logoT);
  logoT = setTimeout(() => { try { localStorage.setItem(LOGO_KEY, JSON.stringify(LOGOS)); } catch (e) {} }, 800);
}
function siteCands(host){ const h = encodeURIComponent(host); return ['https://www.google.com/s2/favicons?domain=' + h + '&sz=128', 'https://' + host + '/apple-touch-icon.png', 'https://icons.duckduckgo.com/ip3/' + h + '.ico']; }
function logoHTML(k, cands, label, cls = ''){
  const m = LOGOS[k]; let img = '';
  if (m !== -1 && cands.length) {
    const i = Number.isInteger(m) && m >= 0 && m < cands.length ? m : 0;
    img = `<img class="lg-img" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" data-k="${esc(k)}" data-i="${i}" data-c="${esc(cands.join(' '))}" src="${esc(cands[i])}">`;
  }
  return `<span class="logo ${cls}" style="--h:${hueOf(k)}"><span class="mono" aria-hidden="true">${esc(letterOf(label))}</span>${img}</span>`;
}
function siteLogo(url, name, cls = ''){ const host = hostOf(url); return logoHTML('h:' + host, siteCands(host), name, cls); }
function nextLogo(im){
  const c = im.dataset.c.split(' '), i = Number(im.dataset.i) + 1;
  if (i < c.length) { im.dataset.i = i; im.src = c[i]; } else { memoLogo(im.dataset.k, -1); im.remove(); }
}
document.addEventListener('load', e => {
  const im = e.target; if (!im.classList || !im.classList.contains('lg-img')) return;
  const min = im.src.includes('google.com/s2/') ? 32 : 16;
  if (im.naturalWidth >= min) { im.classList.add('ok'); memoLogo(im.dataset.k, Number(im.dataset.i)); } else nextLogo(im);
}, true);
document.addEventListener('error', e => { const im = e.target; if (im.classList && im.classList.contains('lg-img')) nextLogo(im); }, true);

/* ---------- حساب‌ها ---------- */
function me(){ return S.accounts.find(a => a.id === S.current); }

/* ---------- اکانت سرور (بک‌اند واقعی) ---------- */
let serverUser = null, authChecked = false, authDown = false;
async function api(path, opts){
  const r = await fetch('/api' + path, Object.assign({credentials:'include', headers:{'Content-Type':'application/json'}}, opts || {}));
  let d = null; try { d = await r.json(); } catch (e) {}
  return {ok:r.ok, status:r.status, data:d};
}
async function checkAuth(){
  try {
    const r = await api('/auth/me');
    if (r.ok && r.data && r.data.user) { serverUser = r.data.user; syncLocalAccount(serverUser); }
    else if (r.status === 401) serverUser = null;
    else authDown = true;
  } catch (e) { authDown = true; }
  authChecked = true;
  return !!serverUser;
}
function syncLocalAccount(u){
  let a = S.accounts.find(x => x.srv === u.id)
    || S.accounts.find(x => !x.srv && String(x.handle || '').toLowerCase() === String(u.handle).toLowerCase());
  if (!a) {
    a = {id:uid('a'), srv:u.id, name:u.name, handle:u.handle, bio:u.bio || '',
         joined:(u.created_at || '').slice(0, 10) || new Date().toISOString().slice(0, 10)};
    S.accounts.push(a);
  }
  Object.assign(a, {srv:u.id, name:u.name, handle:u.handle, bio:u.bio || ''});
  S.current = a.id;
  save();
}
function showAuthErr(id, msg){ const el = document.getElementById(id); if (el) { el.textContent = msg; el.classList.add('show'); } }
function hideAuthErr(id){ const el = document.getElementById(id); if (el) el.classList.remove('show'); }
function account(id){ return id === 'sys' ? SYSTEM : (SOURCE_BY_ID.get(id) || S.accounts.find(a => a.id === id) || {id, name:'حساب حذف‌شده', handle:'deleted', joined:'2026-12-05'}); }
function byHandle(h){ h = String(h).toLowerCase(); if (h === SYSTEM.handle) return SYSTEM; return SOURCES.find(s => s.handle.toLowerCase() === h) || S.accounts.find(a => a.handle.toLowerCase() === h); }
function avatar(a, size = ''){
  if (a.system) return `<span class="logo eff ${size}">${MARK}</span>`;
  if (a.source) {
    if (a.kind === 'site') return logoHTML('h:' + a.host, siteCands(a.host), a.name, size);
    return logoHTML('u:' + a.kind + ':' + a.user.toLowerCase(), ['https://unavatar.io/' + (a.kind === 'x' ? 'x' : 'telegram') + '/' + encodeURIComponent(a.user) + '?fallback=false'], a.name, size + ' round');
  }
  return `<span class="ava ${size}" style="--h:${hueOf(a.id)}">${esc([...(a.name || '?').trim()][0] || '?')}</span>`;
}
function allPosts(){ return S.posts.concat(SEED); }
function postById(id){ return SEED_BY_ID.get(id) || S.posts.find(p => p.id === id); }
function views(id){ return S.views[id] || 0; }
function followersOf(id){ return S.accounts.filter(a => has(S.follows[a.id], id)).map(a => a.id); }
function isUser(a){ return a && !a.system && !a.source && a.handle !== 'deleted'; }
const TOPICS = CATS.map((c, i) => i).filter(i => i !== EXPIRED);
function myTopics(){ return S.topics[S.current] || []; }
function followsTopic(i){ return myTopics().includes(i); }
function topicBtn(i, small){
  const f = followsTopic(i);
  return `<button class="btn ${f ? 'btn-line' : 'btn-ink'}${small ? ' btn-sm' : ''}" data-act="topic" data-cat="${i}" aria-pressed="${f}">${f ? 'دنبال می‌کنی' : 'دنبال کردن'}</button>`;
}
/* امتیاز کاربر فقط از کارهای واقعی روی همین مرورگر؛ لایک و کامنت خودش روی پست خودش حساب نمی‌شود */
function userStats(id){
  const posts = S.posts.filter(p => p.author === id);
  let likes = 0, comments = 0, saves = 0;
  posts.forEach(p => {
    likes += (S.likes[p.id] || []).filter(x => x !== id).length;
    comments += (S.comments[p.id] || []).filter(c => c.author !== id).length;
    for (const a in S.saves) if (a !== id && S.saves[a].includes(p.id)) saves++;
  });
  const followers = followersOf(id).length;
  return {posts:posts.length, likes, comments, saves, followers, score:posts.length * 3 + likes * 2 + comments * 2 + saves + followers * 2};
}
function ranking(){ return S.accounts.map(a => ({a, st:userStats(a.id)})).filter(x => x.st.score > 0).sort((x, y) => (y.st.score - x.st.score) || (y.st.posts - x.st.posts)); }
function rankRow(x, i, small){
  const st = x.st, a = x.a;
  const parts = [fa(st.posts) + ' پست'];
  if (st.likes) parts.push(fa(st.likes) + ' لایک');
  if (st.comments) parts.push(fa(st.comments) + ' کامنت');
  if (st.followers) parts.push(fa(st.followers) + ' دنبال‌کننده');
  return `<div class="person"><span class="rank${i === 0 ? ' r1' : ''}">${fa(i + 1)}</span>${avatar(a, 'sm')}<div class="t"><a href="#/u/${esc(a.handle)}"><bdi>${esc(a.name)}</bdi></a><span>${esc(parts.join(' · '))}</span></div>${small ? `<span class="score"><b>${fa(st.score)}</b>امتیاز</span>` : (a.id === S.current ? `<span class="score"><b>${fa(st.score)}</b>امتیاز</span>` : followBtn(a.id, true))}</div>`;
}
function postCount(id){ return id === 'sys' ? SEED.filter(p => p.author === 'sys').length : SOURCE_BY_ID.has(id) ? SOURCE_BY_ID.get(id).n : S.posts.filter(p => p.author === id).length; }

/* ---------- وضعیت پست ---------- */
function status(p){
  const n = (S.reports[p.id] || []).length;
  let k = p.st || (p.verified ? 'ok' : 'new'), why = p.why || '';
  const rep = fa(n) + ' گزارش «دیگر رایگان نیست» از کاربران';
  if (k !== 'rej' && n >= 3) { k = 'rej'; why = rep; }
  else if ((k === 'ok' || k === 'new') && n >= 1) { k = 'uns'; why = rep; }
  else if (n >= 1) why = why ? why + ' · ' + rep : rep;
  return {k, why, n};
}
function stampHTML(p, s){
  const txt = s.k === 'ok' ? icon('check') + 'تایید ' + fmtDay(p.verified)
    : s.k === 'uns' ? icon('question') + 'مطمئن نیستیم'
    : s.k === 'rej' ? icon('x') + 'رد شده' : 'بررسی‌نشده';
  const title = s.k === 'ok' ? 'تاییدشده در ' + fmtDayFull(p.verified) : (s.why || 'هنوز بررسی نشده');
  return `<span class="stamp ${s.k}" title="${esc(title)}">${txt}</span>`;
}
function reasonHTML(s){ return s.why && (s.k === 'uns' || s.k === 'rej') ? `<p class="reason ${s.k}">${icon(s.k === 'rej' ? 'x' : 'question')}<span>${esc(s.why)}</span></p>` : ''; }

/* ---------- قالب پست ---------- */
function warnHTML(p){ return p.warn ? `<p class="warn">${icon('alert')}<span>${esc(p.warn)}</span></p>` : ''; }
function imgHTML(p){
  if (!p.hasImg) return '';
  const d = getImg(p.id);
  return d && /^data:image\//.test(d) ? `<img class="shot" src="${d}" alt="تصویر پست ${esc(p.name)}" loading="lazy">` : '';
}
function srcHTML(p){
  if (!p.src) return '';
  if (p.src === p.url) return '<span class="src">منبع: خود سایت</span>';
  return `<span class="src">منبع: <a href="${esc(p.src)}" target="_blank" rel="noopener noreferrer nofollow" dir="ltr" title="${esc(p.src)}">${esc(hostOf(p.src))}</a></span>`;
}
function byHTML(p){
  const a = account(p.author), src = srcHTML(p);
  return `<div class="p-by"><a class="who" href="#/u/${esc(a.handle)}">${avatar(a, 'xs')}<bdi>${esc(a.name)}</bdi></a>${p.verified ? '' : `<span>· ${rel(p.ts)}</span>`}${src ? '<span aria-hidden="true">·</span>' + src : ''}</div>`;
}
/* لینک اصلی بعضی پست‌ها صفحهٔ خود سرویس نیست (سرچ گیت‌هاب، صفحهٔ اول انجمن linux.do، پست X)؛
   برچسب دکمه همین را صادقانه می‌گوید. پست‌های «نرو سراغش» (اکانت کرک‌شده/دزدی) اصلاً لینک ندارند. */
function visitLabel(url){
  let u; try { u = new URL(url); } catch (e) { return 'رفتن به سایت'; }
  const h = u.hostname.replace(/^www\./, '');
  if (h === 'github.com' && u.pathname.startsWith('/search')) return 'جستجو در گیت‌هاب';
  if (h === 'linux.do' && (u.pathname === '' || u.pathname === '/')) return 'انجمن linux.do';
  if ((h === 'x.com' || h === 'twitter.com') && u.pathname.includes('/status/')) return 'پست در X';
  return 'رفتن به سایت';
}
const BLOCKED_TITLE = 'لینک عمداً غیرفعال است: طبق قوانین سایت به کانال اکانت کرک‌شده یا دزدی لینک نمی‌دهیم. این پست فقط هشدار است.';
function visitHTML(p){
  if (p.blocked) return `<span class="visit off" title="${esc(BLOCKED_TITLE)}">${icon('x')}<span>لینک غیرفعال</span></span>`;
  return `<a class="visit" href="${esc(p.url)}" target="_blank" rel="noopener noreferrer nofollow" data-act="visit" data-id="${p.id}" title="${esc(p.url)}"><span>${visitLabel(p.url)}</span>${icon('ext')}</a>`;
}
function actionsHTML(p, withVisit = true){
  const c = (S.comments[p.id] || []).length, l = (S.likes[p.id] || []).length;
  const liked = has(S.likes[p.id], S.current), saved = has(S.saves[S.current], p.id), rep = has(S.reports[p.id], S.current), v = views(p.id);
  return `<div class="actions">
    <button class="act" data-act="comment" data-id="${p.id}" aria-label="کامنت">${icon('comment')}<span>${c ? fa(c) : ''}</span></button>
    <button class="act${liked ? ' on' : ''}" data-act="like" data-id="${p.id}" aria-pressed="${liked}" aria-label="لایک">${icon('heart', liked)}<span>${l ? fa(l) : ''}</span></button>
    <button class="act${saved ? ' on' : ''}" data-act="save" data-id="${p.id}" aria-pressed="${saved}" aria-label="ذخیره">${icon('bookmark', saved)}</button>
    <button class="act" data-act="share" data-id="${p.id}" aria-label="اشتراک‌گذاری">${icon('share')}</button>
    <button class="act act-dead${rep ? ' on' : ''}" data-act="report" data-id="${p.id}" aria-pressed="${rep}" title="${rep ? 'پس گرفتن گزارش' : 'گزارش مرده بودن: دیگر رایگان نیست'}">${icon('flag', rep)}<span class="lbl">${rep ? 'گزارش دادی' : 'گزارش مرده'}</span></button>
    ${v ? `<span class="views" title="بازدید روی همین مرورگر">${icon('eye')}${fa(v)}</span>` : ''}
    ${withVisit ? visitHTML(p) : ''}
  </div>`;
}
function cardHTML(p){
  const s = status(p), showWhy = s.why && (s.k === 'rej' || !(p.desc + ' ' + p.warn).includes(s.why));
  return `<article class="post st-${s.k}" data-id="${p.id}" data-open="${p.id}">
  <a class="p-logo" href="#/post/${p.id}" tabindex="-1" aria-hidden="true">${siteLogo(p.url, p.name)}</a>
  <div class="p-main">
    <div class="p-head"><div class="p-title"><h2 class="site"><a href="#/post/${p.id}"><bdi>${esc(p.name)}</bdi></a></h2>
      <div class="p-sub"><span class="host">${esc(hostOf(p.url))}</span><span aria-hidden="true">·</span><button class="cat-link" data-act="cat" data-cat="${p.cat}">${esc(CATS[p.cat])}</button></div></div>
      ${stampHTML(p, s)}</div>
    <p class="desc">${esc(p.desc)}</p>
    ${warnHTML(p)}
    ${showWhy ? reasonHTML(s) : ''}
    ${imgHTML(p)}
    ${byHTML(p)}
    ${actionsHTML(p)}
  </div>
</article>`;
}

/* ---------- لیست صفحه‌بندی‌شده ----------
   هر لیست (فید، پروفایل، ذخیره‌ها، منبع‌ها، رتبه‌ها) در صفحه‌های ۲۰تایی نشان داده می‌شود.
   صفحهٔ فید در آدرس می‌ماند (#/?p=3) تا با برگشت، تازه‌سازی یا اشتراک لینک همان صفحه باز شود. */
const PAGE = 20;
function mountList(el, list, emptyHTML, render = cardHTML, page = 1, href = null){
  el._pg = {list, render, emptyHTML, href, page:1};
  return showPage(el, page);
}
function pageCount(n){ return Math.max(1, Math.ceil(n / PAGE)); }
function showPage(el, page){
  const pg = el && el._pg; if (!pg) return 1;
  const pages = pageCount(pg.list.length);
  page = Math.min(Math.max(1, Math.floor(Number(page)) || 1), pages);
  pg.page = page;
  if (!pg.list.length) { el.innerHTML = pg.emptyHTML; return 1; }
  const from = (page - 1) * PAGE, items = pg.list.slice(from, from + PAGE);
  el.innerHTML = items.map(pg.render).join('') + pagerHTML(page, pages, pg.list.length, from, items.length, pg.href);
  return page;
}
function pagerHTML(page, pages, total, from, count, href){
  if (pages <= 1) return '';
  const seq = [];
  for (let n = 1; n <= pages; n++) {
    if (n === 1 || n === pages || Math.abs(n - page) <= 1) seq.push(n);
    else if (seq[seq.length - 1] !== 0) seq.push(0);
  }
  const btn = (n, inner, cls, label) => {
    const off = n < 1 || n > pages, cur = !label && n === page;
    const c = `pg${cls ? ' ' + cls : ''}${!label && !cur && n !== 1 && n !== pages ? ' nb' : ''}`;
    const aria = label ? ` aria-label="${label}"` : ` aria-label="صفحهٔ ${fa(n)}"`;
    if (off) return `<span class="${c}" aria-disabled="true"${aria}>${inner}</span>`;
    if (cur) return `<span class="${c}" aria-current="page"${aria}>${inner}</span>`;
    return href ? `<a class="${c}" href="${href(n)}"${aria}>${inner}</a>` : `<button type="button" class="${c}" data-act="pg" data-n="${n}"${aria}>${inner}</button>`;
  };
  const nums = seq.map(n => n ? btn(n, fa(n)) : '<span class="pg-gap" aria-hidden="true">…</span>').join('');
  return `<div class="pager">
    <span class="rng">${fa(from + 1)} تا ${fa(from + count)} از ${fa(total)}</span>
    <nav aria-label="صفحه‌ها، صفحهٔ ${fa(page)} از ${fa(pages)}">${btn(page - 1, icon('back'), 'pv', 'صفحهٔ قبل')}${nums}${btn(page + 1, icon('fwd'), 'nx', 'صفحهٔ بعد')}</nav>
  </div>`;
}

/* ---------- فید ---------- */
const F = {src:'all', sort:'best', st:'all', cat:-1, q:'', page:1};
let feedKeyLast = null;
const feedKey = () => [F.src, F.sort, F.st, F.cat, F.q].join('|');
const feedHref = n => (F.src === 'following' ? '#/following' : '#/') + (n > 1 ? '?p=' + n : '');
/* وقتی فیلتر یا جستجو عوض شود، به صفحهٔ اول برمی‌گردیم */
function syncFeedHash(){ if (curRoute.name !== 'feed') return; const h = feedHref(F.page); if (location.hash !== h) { try { history.replaceState(null, '', location.href.split('#')[0] + h); } catch (e) {} } }
let feedScroll = 0, justPosted = null;
const hayCache = new Map();
function hay(p){ let h = hayCache.get(p.id); if (h === undefined) { h = norm(p.name + ' ' + p.desc); hayCache.set(p.id, h); } return h; }
function byTime(a, b){ return ((b.author.startsWith('a') ? 1 : 0) - (a.author.startsWith('a') ? 1 : 0)) || (b.ts - a.ts); } // پست کاربر همیشه بعد از گردآوری بایگانی است
function byRank(a, b){ return ((b.author.startsWith('a') ? 1 : 0) - (a.author.startsWith('a') ? 1 : 0)) || ((a.rk ?? 1e9) - (b.rk ?? 1e9)) || byTime(a, b); } // بهترین اول: رتبهٔ آیتم در دسته‌اش (ترتیب فایل خام)
function computeFeed(){
  let list = allPosts();
  if (F.src === 'following') { const fl = new Set(S.follows[S.current] || []), ft = new Set(myTopics()); list = list.filter(p => fl.has(p.author) || ft.has(p.cat)); }
  if (F.cat >= 0) list = list.filter(p => p.cat === F.cat);
  if (F.st !== 'all') list = list.filter(p => status(p).k === F.st);
  const toks = norm(F.q).trim().split(/\s+/).filter(Boolean);
  if (toks.length) list = list.filter(p => { const h = hay(p); return toks.every(t => h.includes(t)); });
  list.sort(F.sort === 'top' ? (a, b) => (views(b.id) - views(a.id)) || byTime(a, b) : F.sort === 'best' ? byRank : byTime);
  return list;
}
function personHTML(id){
  const a = account(id), n = postCount(a.id);
  const sub = a.system ? 'حساب رسمی · ' + fa(n) + ' پست' : a.source ? KIND_LABEL[a.kind] + ' · ' + fa(n) + ' پست' : '@' + a.handle;
  return `<div class="person">${avatar(a, 'sm')}<div class="t"><a href="#/u/${esc(a.handle)}"><bdi>${esc(a.name)}</bdi></a><span>${esc(sub)}</span></div>${isUser(a) && id !== S.current ? followBtn(a.id, true) : ''}</div>`;
}
function followBtn(uid, small){
  const f = has(S.follows[S.current], uid);
  return `<button class="btn ${f ? 'btn-line' : 'btn-ink'}${small ? ' btn-sm' : ''}" data-act="follow" data-uid="${uid}" aria-pressed="${f}">${f ? 'دنبال می‌کنی' : 'دنبال کردن'}</button>`;
}
function renderChrome(){
  const posts = allPosts();
  const counts = CATS.map(() => 0), stc = {ok:0, uns:0, rej:0, new:0};
  posts.forEach(p => { counts[p.cat]++; stc[status(p).k]++; });
  $('#chips').innerHTML = [`<button class="chip" data-act="cat" data-cat="-1" aria-pressed="${F.cat < 0}">همه</button>`]
    .concat(CATS.map((c, i) => `<button class="chip" data-act="cat" data-cat="${i}" aria-pressed="${F.cat === i}">${esc(c)}</button>`)).join('');
  const catLi = i => `<li><button class="cf" data-act="cat" data-cat="${i}" aria-pressed="${F.cat === i}">${esc(CATS[i])} <span>${fa(counts[i])}</span></button>${i === EXPIRED ? '<span style="width:28px"></span>' : `<button class="tf${followsTopic(i) ? ' on' : ''}" data-act="topic" data-cat="${i}" aria-pressed="${followsTopic(i)}" title="${followsTopic(i) ? 'دنبال می‌کنی؛ برای لغو بزن' : 'دنبال کردن این موضوع'}" aria-label="دنبال کردن ${esc(CATS[i])}">${icon(followsTopic(i) ? 'check' : 'plus')}</button>`}</li>`;
  $('#catList').innerHTML = `<li><button class="cf" data-act="cat" data-cat="-1" aria-pressed="${F.cat < 0}">همه <span>${fa(posts.length)}</span></button><span style="width:28px"></span></li>`
    + CAT_GROUPS.map(g => `<li class="cat-sec"><span>${esc(g.t)}</span></li>` + g.cats.map(catLi).join('')).join('');
  $('#legend').innerHTML = ['ok', 'uns', 'rej', 'new'].filter(k => k !== 'new' || stc.new).map(k =>
    `<button data-act="st" data-v="${k}" aria-pressed="${F.st === k}"><span class="stamp ${k}" style="transform:none">${k === 'ok' ? icon('check') + 'تایید' : k === 'uns' ? icon('question') + 'مطمئن نیستیم' : k === 'rej' ? icon('x') + 'رد شده' : 'بررسی‌نشده'}</span><span class="n">${fa(stc[k])}</span></button>`).join('');
  const rk = ranking();
  centerActiveChip();
  $('#railTop').innerHTML = rk.length ? rk.slice(0, 5).map((x, i) => rankRow(x, i, true)).join('') : '<p class="empty-sm">هنوز کسی پست نگذاشته. اولین پست، اولین رتبه است.</p>';
  $$('.seg button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === F.sort)));
  $('#stSel').value = F.st;
  $('#searchBox').classList.toggle('has', !!F.q);
  if ($('#q').value.trim() !== F.q) $('#q').value = F.q;
  $('#q').placeholder = 'جستجو در ' + fa(posts.length) + ' پست، مثلاً هاست یا VPN';
  const nf = (S.follows[S.current] || []).length + myTopics().length, ns = (S.saves[S.current] || []).length;
  $('#nFollow').textContent = nf ? fa(nf) : ''; $('#nSaved').textContent = ns ? fa(ns) : '';
}
/* موبایل: اگر دسته از جای دیگری (موضوع‌ها، برچسب کارت) انتخاب شد، چیپ فعالش در ردیف افقی دیده شود.
   فقط وقتی دسته عوض شده و ردیف واقعاً دیده می‌شود؛ با لایک و ذخیره اسکرول ردیف به هم نمی‌خورد. */
let chipCat = null;
function centerActiveChip(){
  const c = $('#chips');
  if (F.cat === chipCat || !c.offsetParent) return;
  const on = c.querySelector('[aria-pressed="true"]');
  if (on) { const a = on.getBoundingClientRect(), b = c.getBoundingClientRect(); c.scrollLeft += (a.left + a.width / 2) - (b.left + b.width / 2); }
  chipCat = F.cat;
}
function renderFeed(){
  renderChrome();
  const k = feedKey();
  if (feedKeyLast !== null && k !== feedKeyLast) F.page = 1;
  feedKeyLast = k;
  const list = computeFeed();
  $('#feedTitle').textContent = F.src === 'following' ? 'دنبال‌شده‌ها' : 'همه پست‌ها';
  const pills = [];
  if (F.cat >= 0) pills.push(`<button class="pill" data-act="cat" data-cat="-1">${esc(CATS[F.cat])}${icon('x')}</button>` + (F.cat !== EXPIRED ? topicBtn(F.cat, true) : ''));
  if (F.st !== 'all') pills.push(`<button class="pill" data-act="st" data-v="all">${ST_LABEL[F.st]}${icon('x')}</button>`);
  if (F.q) pills.push(`<button class="pill" data-act="clear-search">«${esc(F.q)}»${icon('x')}</button>`);
  let top = pills.length ? `<div class="filters"><span>${fa(list.length)} پست</span>${pills.join('')}</div>` : '';
  if (F.src === 'following' && (myTopics().length || (S.follows[S.current] || []).length)) {
    const t = myTopics().map(i => esc(CATS[i])).join('، '), u = (S.follows[S.current] || []).length;
    top = `<p class="note-line">${t ? 'موضوع‌ها: ' + t : ''}${t && u ? ' · ' : ''}${u ? fa(u) + ' کاربر' : ''} · <a href="#/topics">تغییر</a></p>` + top;
  }
  if (F.sort === 'top' && list.length && !list.some(p => views(p.id))) top += '<p class="note-line">هنوز بازدیدی ثبت نشده؛ ترتیب فعلاً مثل «تازه‌ترین» است.</p>';
  $('#filters').innerHTML = top;
  let empty;
  if (F.src === 'following' && !(S.follows[S.current] || []).length && !myTopics().length)
    empty = '<div class="empty"><p>هنوز موضوع یا کاربری را دنبال نکرده‌ای.</p><a class="btn btn-primary" href="#/topics">انتخاب موضوع</a> <a class="btn btn-line" href="#/top">برترین کاربرها</a></div>';
  else if (pills.length) empty = '<div class="empty"><p>نتیجه‌ای پیدا نشد.</p><button class="btn btn-line" data-act="reset">پاک کردن فیلترها</button></div>';
  else empty = '<div class="empty"><p>پستی نیست.</p></div>';
  F.page = mountList($('#feedList'), list, empty, cardHTML, F.page, feedHref);
  syncFeedHash();
  document.title = (F.page > 1 ? 'صفحهٔ ' + fa(F.page) + ' — ' : '') + 'Everything for Free — سرویس‌های رایگان';
  if (justPosted) { const el = $(`#feedList .post[data-id="${justPosted}"]`); if (el) el.classList.add('just-posted'); justPosted = null; }
}

/* ---------- صفحه پست ---------- */
function barHTML(t, sub, extra = ''){ return `<div class="bar"><button class="icon-btn" data-act="back" aria-label="برگشت">${icon('back')}</button><h1 style="flex:1">${esc(t)}${sub ? `<small>${esc(sub)}</small>` : ''}</h1>${extra}</div>`; }
function detailHTML(p){
  const s = status(p), a = account(p.author), mine = p.author === S.current;
  return barHTML('پست', CATS[p.cat], mine ? `<button class="icon-btn" data-act="del" data-id="${p.id}" aria-label="حذف پست" title="حذف پست">${icon('trash')}</button>` : '') +
  `<article class="detail st-${s.k}" data-detail="${p.id}">
    <div class="d-top">${siteLogo(p.url, p.name, 'lg')}<div class="t"><h1 class="site"><bdi>${esc(p.name)}</bdi></h1><div class="p-sub"><span class="host">${esc(hostOf(p.url))}</span></div></div>${stampHTML(p, s)}</div>
    <p class="desc">${esc(p.desc)}</p>
    ${warnHTML(p)}
    ${reasonHTML(s)}
    ${imgHTML(p)}
    <dl class="facts">
      <dt>لینک</dt><dd>${p.blocked ? `<span dir="ltr">${esc(p.url)}</span> <span class="small">(${esc(BLOCKED_TITLE)})</span>` : `<a href="${esc(p.url)}" target="_blank" rel="noopener noreferrer nofollow" data-act="visit" data-id="${p.id}" dir="ltr">${esc(p.url)}</a>`}</dd>
      ${p.src ? `<dt>منبع</dt><dd>${p.blocked && p.src === p.url ? 'خود همین کانال' : `<a href="${esc(p.src)}" target="_blank" rel="noopener noreferrer nofollow" dir="ltr">${esc(p.src)}</a>`}</dd>` : ''}
      <dt>وضعیت</dt><dd>${ST_LABEL[s.k]}${p.verified ? ' · بررسی ' + fmtDayFull(p.verified) : ''}</dd>
      <dt>دسته</dt><dd><button class="cat-link" data-act="cat" data-cat="${p.cat}">${esc(CATS[p.cat])}</button></dd>
      <dt>ارسال</dt><dd><a href="#/u/${esc(a.handle)}"><bdi>${esc(a.name)}</bdi></a>${p.verified ? '' : ' · ' + dFmtY.format(new Date(p.ts))}</dd>
      <dt>بازدید</dt><dd>${fa(views(p.id))}</dd>
    </dl>
    ${actionsHTML(p)}
  </article>
  <form class="c-form" id="cForm" data-id="${p.id}">
    ${avatar(me(), 'sm')}
    <div class="f"><label class="sr" for="cText">کامنت</label><textarea id="cText" maxlength="500" placeholder="هنوز کار می‌کند؟ بنویس"></textarea>
    <div class="row"><span>به اسم <bdi>${esc(me().name)}</bdi></span><button class="btn btn-primary btn-sm" type="submit">ارسال</button></div></div>
  </form>
  <div id="cList">${commentsHTML(p)}</div>`;
}
function commentsHTML(p){
  const cs = S.comments[p.id] || [];
  if (!cs.length) return '<div class="empty"><p>کامنتی نیست.</p></div>';
  return cs.map(c => {
    const a = account(c.author);
    return `<div class="comment">${avatar(a, 'sm')}<div class="t"><div class="m"><a href="#/u/${esc(a.handle)}"><bdi>${esc(a.name)}</bdi></a><span>${rel(c.ts)}</span>${c.author === S.current ? `<button class="cat-link" data-act="delc" data-id="${p.id}" data-cid="${c.id}">حذف</button>` : ''}</div><p>${esc(c.text)}</p></div></div>`;
  }).join('');
}

/* ---------- پروفایل ---------- */
function renderProfile(view, a, tab){
  const own = a.id === S.current;
  const posts = allPosts().filter(p => p.author === a.id).sort(byTime);
  const followers = followersOf(a.id);
  const following = isUser(a) ? (S.follows[a.id] || []) : [];
  const topics = isUser(a) ? (S.topics[a.id] || []) : [];
  const savedIds = own ? (S.saves[a.id] || []).filter(id => postById(id)) : [];
  const tabs = [['posts', 'پست‌ها'], ...(own ? [['saved', 'ذخیره‌شده‌ها']] : []), ...(isUser(a) ? [['followers', 'دنبال‌کننده‌ها'], ['following', 'دنبال‌شونده‌ها']] : [])];
  if (!tabs.some(t => t[0] === tab)) tab = 'posts';
  const badge = a.system ? '<span class="badge off">رسمی</span>' : a.source ? `<span class="badge">${KIND_LABEL[a.kind]}</span>` : '';
  view.innerHTML = barHTML(a.name, fa(posts.length) + ' پست') + `
  <section class="profile">
    <div class="top">${avatar(a, 'xl')}
      ${own ? `<button class="btn btn-line" data-act="edit-profile">${icon('edit')}ویرایش</button>` : isUser(a) ? followBtn(a.id) : ''}
    </div>
    <h2><bdi>${esc(a.name)}</bdi>${badge}</h2>
    <div class="handle">@${esc(a.handle)}</div>
    ${a.bio ? `<p class="bio">${esc(a.bio)}</p>` : a.source ? `<p class="bio">${KIND_LABEL[a.kind]}؛ منبع ${fa(a.n)} پست بایگانی.</p>` : ''}
    ${a.source ? `<p class="sub">لینک: <a href="${esc(a.link)}" target="_blank" rel="noopener noreferrer nofollow" dir="ltr">${esc(a.link)}</a></p><p class="sub">این پروفایل از روی منبع پست‌های بایگانی ساخته شده و مال خود ${esc(a.name)} نیست.</p>` : ''}
    ${!a.source && !a.system ? `<p class="sub">عضو از ${fmtDayFull(a.joined)}${own && S.accounts.length > 1 ? ' · <button class="cat-link" data-act="accounts">تعویض حساب</button>' : ''}</p>` : ''}
    <div class="stats">
      <button data-act="ptab" data-tab="posts"><b>${fa(posts.length)}</b> پست</button>
      ${isUser(a) ? `<button data-act="ptab" data-tab="followers"><b>${fa(followers.length)}</b> دنبال‌کننده</button><button data-act="ptab" data-tab="following"><b>${fa(following.length + topics.length)}</b> دنبال‌شونده</button><span><b>${fa(userStats(a.id).score)}</b> امتیاز</span>` : ''}
      ${own ? `<button data-act="ptab" data-tab="saved"><b>${fa(savedIds.length)}</b> ذخیره</button>` : ''}
    </div>
    <div class="tabs" role="tablist">${tabs.map(t => `<button class="tab" role="tab" data-act="ptab" data-tab="${t[0]}" aria-selected="${t[0] === tab}">${t[1]}</button>`).join('')}</div>
  </section>
  <div id="pList" data-list></div>`;
  view.dataset.handle = a.handle;
  const el = $('#pList', view);
  if (tab === 'posts') mountList(el, posts, `<div class="empty"><p>هنوز پستی نیست.</p>${own ? '<button class="btn btn-primary" data-act="compose">پست جدید</button>' : ''}</div>`);
  if (tab === 'saved') mountList(el, savedIds.map(postById), '<div class="empty"><p>چیزی ذخیره نکرده‌ای.</p></div>');
  if (tab === 'followers') mountList(el, followers, '<div class="empty"><p>دنبال‌کننده‌ای نیست.</p></div>', personHTML);
  if (tab === 'following') { mountList(el, following, topics.length ? '' : '<div class="empty"><p>کسی را دنبال نمی‌کند.</p></div>', personHTML); if (topics.length) el.insertAdjacentHTML('afterbegin', topics.map(topicRow).join('')); }
}
function renderSources(view){
  const ids = ['sys', ...[...SOURCES].sort((a, b) => b.n - a.n).map(s => s.id)];
  view.innerHTML = barHTML('پروفایل‌ها', fa(ids.length) + ' پروفایل') +
    '<p class="note-line">حساب رسمی و منبع‌هایی که حداقل ۴ مورد از بایگانی را آورده‌اند. منبع‌ها دنبال نمی‌شوند؛ موضوع یا کاربر را دنبال کن.</p><div id="sList" data-list></div>';
  mountList($('#sList', view), ids, '', personHTML);
}

function topicRow(i){
  const n = allPosts().filter(p => p.cat === i).length;
  return `<div class="topic"><span class="ti" style="--h:${hueOf('t' + i)}">${icon('hash')}</span><div class="t"><button data-act="cat" data-cat="${i}">${esc(CATS[i])}</button><span>${fa(n)} پست</span></div>${TOPICS.includes(i) ? topicBtn(i, true) : ''}</div>`;
}
function renderTopics(view){
  view.innerHTML = barHTML('موضوع‌ها', fa(myTopics().length) + ' دنبال‌شده') +
    '<p class="note-line">پست‌های موضوع‌هایی که دنبال کنی در «دنبال‌شده‌ها» می‌آیند.</p>' +
    /* در موبایل سایدبار پنهان است؛ این سه مسیر جز از اینجا ورودی دیگری در ناوبری پایین ندارند */
    `<nav class="m-links" aria-label="بخش‌های دیگر"><a href="#/following">${icon('users')}دنبال‌شده‌ها</a><a href="#/top">${icon('trophy')}برترین کاربرها</a><a href="#/sources">${icon('grid')}منبع‌ها</a><a href="/rules.html">${icon('shield')}قوانین</a></nav>` +
    CAT_GROUPS.map(g => `<h3 class="topic-sec">${esc(g.t)}</h3>` + g.cats.map(topicRow).join('')).join('');
}
function renderTop(view){
  const rk = ranking();
  view.innerHTML = barHTML('برترین کاربرها', fa(rk.length) + ' کاربر') +
    '<p class="note-line">امتیاز: هر پست ۳، هر لایک یا کامنت دیگران روی پست‌ها ۲، هر ذخیره ۱، هر دنبال‌کننده ۲.</p><div id="rList" data-list></div>';
  mountList($('#rList', view), rk, '<div class="empty"><p>هنوز کسی پست نگذاشته.</p><button class="btn btn-primary" data-act="compose">اولین پست</button></div>', (x) => rankRow(x, rk.indexOf(x), false));
}

/* ---------- مسیریابی ---------- */
let curRoute = {name:'feed'};
function parseRoute(){
  let h = location.hash.replace(/^#\/?/, ''), qs = '';
  const qi = h.indexOf('?'); if (qi >= 0) { qs = h.slice(qi + 1); h = h.slice(0, qi); }
  const page = Math.max(1, parseInt(new URLSearchParams(qs).get('p'), 10) || 1);
  try { h = decodeURIComponent(h); } catch (e) {}
  const p = h.split('/').filter(Boolean);
  if (p[0] === 'post' && p[1]) return {name:'post', id:p[1]};
  if (p[0] === 'u' && p[1]) return {name:'user', handle:p[1], tab:p[2] || 'posts'};
  if (p[0] === 'me') return {name:'user', handle:me().handle, tab:'posts', nav:'me'};
  if (p[0] === 'saved') return {name:'user', handle:me().handle, tab:'saved', nav:'saved'};
  if (p[0] === 'sources') return {name:'sources'};
  if (p[0] === 'topics') return {name:'topics'};
  if (p[0] === 'top') return {name:'top'};
  if (p[0] === 'following') return {name:'feed', src:'following', page};
  if (p[0] === 'compose') return {name:'feed', src:'all', compose:true};
  if (p[0] === 'c' && /^\d+$/.test(p[1] || '') && CATS[Number(p[1])] !== undefined) return {name:'feed', src:'all', cat:Number(p[1])};
  return {name:'feed', src:'all', page};
}
function setNav(n){ $$('[data-nav]').forEach(a => a.dataset.nav === n ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')); }
function render(){
  if (!authChecked) return; // هنوز وضعیت ورود مشخص نشده
  renderMe();
  if (authDown) { showAuthDown(); return; }
  if (!serverUser) { showSignup(); return; }
  const r = parseRoute(), feed = $('#viewFeed'), other = $('#viewOther');
  const wasFeed = curRoute.name === 'feed' && !feed.hidden;
  if (wasFeed && r.name !== 'feed') feedScroll = window.scrollY;
  curRoute = r;
  if (r.name === 'feed') {
    other.hidden = true; other.innerHTML = ''; feed.hidden = false;
    setNav(r.src === 'following' ? 'following' : 'feed');
    if (r.compose || r.cat !== undefined) { // لینک‌های لندینگ: ثبت پست و دسته
      if (r.cat !== undefined) { F.cat = r.cat; F.q = ''; F.st = 'all'; }
      F.src = 'all'; F.page = 1; curRoute = {name:'feed', src:'all', page:1};
      try { history.replaceState(null, '', location.href.split('#')[0] + '#/'); } catch (e) {}
      renderFeed(); window.scrollTo(0, 0);
      if (r.compose) setTimeout(openCompose, 0);
      return;
    }
    if (F.src !== r.src || F.page !== r.page) { F.src = r.src; F.page = r.page; feedKeyLast = feedKey(); renderFeed(); window.scrollTo(0, 0); return; }
    document.title = (F.page > 1 ? 'صفحهٔ ' + fa(F.page) + ' — ' : '') + 'Everything for Free — سرویس‌های رایگان';
    if (!wasFeed) { renderFeed(); window.scrollTo(0, feedScroll); } // دنبال‌کردن یا ذخیره در صفحه‌های دیگر ممکن است لیست را عوض کرده باشد
    return;
  }
  feed.hidden = true; other.hidden = false;
  if (r.name === 'post') {
    setNav('');
    const p = postById(r.id);
    if (!p) other.innerHTML = barHTML('پست') + '<div class="empty"><p>این پست پیدا نشد.</p><a class="btn btn-line" href="#/">برگشت به فید</a></div>';
    else {
      S.views[p.id] = views(p.id) + 1; save();
      other.innerHTML = detailHTML(p);
      document.title = p.name + ' — Everything for Free';
      refreshCards(p.id);
    }
  } else if (r.name === 'user') {
    const a = byHandle(r.handle);
    setNav(r.nav || (a && a.id === S.current ? 'me' : ''));
    if (!a) other.innerHTML = barHTML('پروفایل') + '<div class="empty"><p>این حساب پیدا نشد.</p></div>';
    else { renderProfile(other, a, r.tab); document.title = a.name + ' — Everything for Free'; }
  } else if (r.name === 'topics') { setNav('topics'); renderTopics(other); document.title = 'موضوع‌ها — Everything for Free'; }
  else if (r.name === 'top') { setNav('top'); renderTop(other); document.title = 'برترین کاربرها — Everything for Free'; }
  else if (r.name === 'sources') { setNav('sources'); renderSources(other); document.title = 'پروفایل‌ها — Everything for Free'; }
  window.scrollTo(0, 0);
}
function renderMe(){
  const btn = $('#meBtn');
  if (!serverUser) {
    btn.innerHTML = icon('user');
    btn.setAttribute('aria-label', 'ورود به حساب'); btn.title = 'ورود به حساب';
    return;
  }
  btn.innerHTML = avatar(serverUser, 'sm');
  btn.setAttribute('aria-label', 'حساب: ' + serverUser.name);
  btn.title = serverUser.name + ' @' + serverUser.handle;
}
function refreshCards(id){
  const p = postById(id); if (!p) return;
  $$(`.post[data-id="${id}"]`).forEach(el => { el.outerHTML = cardHTML(p); });
  const d = $(`[data-detail="${id}"]`);
  if (d) {
    const s = status(p);
    d.className = 'detail st-' + s.k;
    $('.actions', d).outerHTML = actionsHTML(p);
    $('.stamp', d).outerHTML = stampHTML(p, s);
    const r = $('.reason', d), html = reasonHTML(s);
    if (r) r.outerHTML = html; else if (html) $('.desc', d).insertAdjacentHTML('afterend', html);
    const dd = $$('.facts dd', d); const st = $$('.facts dt', d).findIndex(x => x.textContent === 'وضعیت');
    if (st >= 0) dd[st].textContent = ST_LABEL[s.k] + (p.verified ? ' · بررسی ' + fmtDayFull(p.verified) : '');
  }
}

/* ---------- تم ---------- */
function applyTheme(t){
  document.documentElement.dataset.theme = t;
  const b = $('#themeBtn'), dark = t === 'dark';
  b.innerHTML = icon(dark ? 'sun' : 'moon');
  b.setAttribute('aria-label', dark ? 'حالت روشن' : 'حالت تیره'); b.title = b.getAttribute('aria-label');
}

/* ---------- اکشن‌ها ---------- */
async function share(p){
  const url = location.href.split('#')[0] + '#/post/' + p.id;
  if (navigator.share) {
    try { await navigator.share({title:p.name, text:p.name + ': ' + p.desc + (p.blocked ? '' : '\n' + p.url), url}); return; }
    catch (e) { if (e && e.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(url); toast('لینک کپی شد'); }
  catch (e) { window.prompt('لینک پست:', url); }
}
function goFeed(){ if (curRoute.name !== 'feed') { feedScroll = 0; location.hash = F.src === 'following' ? '#/following' : '#/'; } else window.scrollTo(0, 0); }
let navInside = false;

document.addEventListener('click', async e => {
  const c = e.target.closest('[data-close]');
  if (c) { c.closest('dialog').close(); return; }
  const t = e.target.closest('[data-act]');
  if (!t) {
    const card = e.target.closest('[data-open]');
    if (card && !e.target.closest('a,button,input,textarea,img.shot') && !String(window.getSelection ? window.getSelection() : '')) location.hash = '#/post/' + card.dataset.open;
    return;
  }
  const act = t.dataset.act, id = t.dataset.id, p = id ? postById(id) : null;
  switch (act) {
    case 'visit': if (p) { S.views[id] = views(id) + 1; save(); } return;
    case 'like': if (p) { toggleIn(S.likes, id, S.current); save(); refreshCards(id); renderChrome(); } break;
    case 'save': if (p) { const on = toggleIn(S.saves, S.current, id); save(); refreshCards(id); renderChrome(); toast(on ? 'ذخیره شد' : 'از ذخیره‌ها حذف شد'); } break;
    case 'report': if (p) { const on = toggleIn(S.reports, id, S.current); save(); refreshCards(id); renderChrome(); toast(on ? 'گزارش ثبت شد' : 'گزارش پس گرفته شد'); } break;
    case 'share': if (p) share(p); break;
    case 'comment':
      if (curRoute.name === 'post' && curRoute.id === id) { const ta = $('#cText'); if (ta) ta.focus(); }
      else { location.hash = '#/post/' + id; setTimeout(() => { const ta = $('#cText'); if (ta) ta.focus(); }, 80); }
      break;
    case 'pg': { const el = t.closest('[data-list]'); showPage(el, Number(t.dataset.n)); const y = el.getBoundingClientRect().top + window.scrollY - 90; if (window.scrollY > y) window.scrollTo(0, Math.max(0, y)); break; }
    case 'sort': F.sort = t.dataset.v; renderFeed(); goFeed(); break;
    case 'st': F.st = F.st === t.dataset.v ? 'all' : t.dataset.v; renderFeed(); goFeed(); break;
    case 'cat': F.cat = Number(t.dataset.cat); renderFeed(); goFeed(); break;
    case 'reset': F.q = ''; F.cat = -1; F.st = 'all'; renderFeed(); break;
    case 'clear-search': F.q = ''; $('#q').value = ''; renderFeed(); break;
    case 'theme': { const n = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; applyTheme(n); try { localStorage.setItem(THEME_KEY, n); } catch (x) {} break; }
    case 'compose': openCompose(); break;
    case 'pick-img': $('#fImg').click(); break;
    case 'rm-img': setImg(null); break;
    case 'follow': {
      const target = t.dataset.uid; if (target === S.current || !isUser(account(target))) break;
      const on = toggleIn(S.follows, S.current, target); save();
      toast(on ? 'دنبال شد' : 'دیگر دنبال نمی‌کنی');
      $$(`[data-act="follow"][data-uid="${target}"]`).forEach(b => { b.outerHTML = followBtn(target, b.classList.contains('btn-sm')); });
      renderChrome();
      if (F.src === 'following') renderFeed();
      if (curRoute.name === 'user') { const st = $('.profile .stats', $('#viewOther')); if (st) { const y = window.scrollY; render(); window.scrollTo(0, y); } }
      break;
    }
    case 'topic': {
      const i = Number(t.dataset.cat); if (!TOPICS.includes(i)) break;
      const on = toggleIn(S.topics, S.current, i); save();
      toast(on ? '«' + CATS[i] + '» دنبال شد' : 'دیگر «' + CATS[i] + '» را دنبال نمی‌کنی');
      $$(`button.btn[data-act="topic"][data-cat="${i}"]`).forEach(b => { b.outerHTML = topicBtn(i, b.classList.contains('btn-sm')); });
      renderChrome();
      if (curRoute.name === 'feed') renderFeed(); else if (curRoute.name === 'topics') renderTopics($('#viewOther'));
      break;
    }
    case 'ptab': location.hash = '#/u/' + $('#viewOther').dataset.handle + '/' + t.dataset.tab; break;
    case 'back': if (navInside) history.back(); else location.hash = '#/'; break;
    case 'del': if (p && p.author === S.current && confirm('این پست حذف شود؟')) deletePost(id); break;
    case 'delc': {
      const cs = S.comments[id] || [], i = cs.findIndex(x => x.id === t.dataset.cid && x.author === S.current);
      if (i >= 0) { cs.splice(i, 1); if (!cs.length) delete S.comments[id]; save(); $('#cList').innerHTML = commentsHTML(p); refreshCards(id); }
      break;
    }
    case 'accounts': openAccounts(); break;
    case 'logout': {
      serverUser = null;
      if ($('#dlgAccounts').open) $('#dlgAccounts').close();
      render(); toast('خارج شدی');
      try {
        const r = await api('/auth/logout', {method:'POST', keepalive:true});
        if (!r.ok) throw new Error('logout');
      } catch (e) {
        await checkAuth(); render();
        toast('خروج انجام نشد؛ دوباره تلاش کن.');
      }
      break;
    }
    case 'edit-profile': if ($('#dlgAccounts').open) $('#dlgAccounts').close(); openProfileEdit(); break;
  }
});
$$('dialog').forEach(d => d.addEventListener('click', e => { if (e.target === d) d.close(); }));
$('#stSel').addEventListener('change', e => { F.st = e.target.value; renderFeed(); goFeed(); });

function deletePost(id){
  S.posts = S.posts.filter(p => p.id !== id);
  for (const k of ['likes', 'comments', 'reports', 'views']) delete S[k][id];
  for (const a in S.saves) { S.saves[a] = S.saves[a].filter(x => x !== id); if (!S.saves[a].length) delete S.saves[a]; }
  try { localStorage.removeItem(IMGK + id); } catch (e) {}
  hayCache.delete(id); save(); toast('پست حذف شد');
  renderFeed(); feedScroll = 0; location.hash = '#/';
}

/* جستجو */
let qT;
$('#q').addEventListener('input', e => {
  clearTimeout(qT); const v = e.target.value;
  $('#searchBox').classList.toggle('has', !!v);
  qT = setTimeout(() => { F.q = v.trim(); renderFeed(); goFeed(); }, 200);
});
$('#q').addEventListener('keydown', e => { if (e.key === 'Enter') { clearTimeout(qT); F.q = e.target.value.trim(); renderFeed(); goFeed(); e.target.blur(); } });

/* کامنت */
document.addEventListener('submit', e => {
  if (e.target.id !== 'cForm') return;
  e.preventDefault();
  const id = e.target.dataset.id, ta = $('#cText'), text = ta.value.trim();
  if (!text) { ta.focus(); return; }
  (S.comments[id] || (S.comments[id] = [])).push({id:uid('c'), author:S.current, text, ts:Date.now()});
  if (!save()) { S.comments[id].pop(); return; }
  ta.value = ''; $('#cList').innerHTML = commentsHTML(postById(id)); refreshCards(id);
});

/* ---------- ساخت پست ---------- */
let pendingImg = null, pvHost = null;
const POST_CATS = CATS.map((c, i) => i).filter(i => i !== EXPIRED);
$('#fCat').innerHTML = '<option value="">انتخاب کن</option>' + CAT_GROUPS.map(g => { const opts = g.cats.filter(i => POST_CATS.includes(i)); return opts.length ? `<optgroup label="${esc(g.t)}">` + opts.map(i => `<option value="${i}">${esc(CATS[i])}</option>`).join('') + '</optgroup>' : ''; }).join('');
function normalizeUrl(raw){
  let s = String(raw || '').trim();
  if (!s || /\s/.test(s)) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = 'https://' + s.replace(/^\/+/, '');
  let u; try { u = new URL(s); } catch (e) { return null; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  const labels = u.hostname.split('.');
  if (labels.length < 2 || labels.some(l => !l || l.startsWith('-') || l.endsWith('-'))) return null;
  if (!/^([a-z]{2,63}|xn--[a-z0-9-]{2,59})$/i.test(labels[labels.length - 1])) return null;
  return s;
}
function guessName(host){
  const l = host.split('.'); let w = l.length > 1 ? l[l.length - 2] : l[0];
  if (['co', 'com', 'ac', 'org', 'gov'].includes(w) && l.length > 2) w = l[l.length - 3];
  return w.charAt(0).toUpperCase() + w.slice(1);
}
function renderPv(){
  const raw = $('#fUrl').value.trim(), url = normalizeUrl(raw), pv = $('#pv');
  if (!url) {
    pvHost = null; pv.className = 'pv';
    pv.innerHTML = `<span class="logo lg" style="--h:30">${icon('globe')}</span><span class="ph">${raw ? 'لینک هنوز کامل نیست' : 'لینک را بگذار تا لوگوی سایت اینجا بیاید'}</span>`;
    return;
  }
  const host = hostOf(url), nameEl = $('#fName');
  if (nameEl.dataset.auto !== '0') { nameEl.value = guessName(host); nameEl.dataset.auto = '1'; }
  const name = nameEl.value.trim() || guessName(host);
  if (pvHost !== host) {
    pvHost = host; pv.className = 'pv live';
    pv.innerHTML = siteLogo(url, name, 'lg') + `<div class="t"><b><bdi id="pvName"></bdi></b><span>${esc(host)}</span></div><span class="stamp new">بررسی‌نشده</span>`;
  }
  $('#pvName').textContent = name;
}
let pvT;
$('#fUrl').addEventListener('input', () => { clearTimeout(pvT); pvT = setTimeout(renderPv, 300); });
$('#fName').addEventListener('input', e => { e.target.dataset.auto = e.target.value ? '0' : ''; const n = $('#pvName'); if (n) n.textContent = e.target.value.trim() || (pvHost ? guessName(pvHost) : ''); });
function openCompose(){
  if (!serverUser) { showSignup(); return; }
  $('#cmpForm').reset(); setImg(null); clearErrs($('#cmpForm'));
  $('#fName').dataset.auto = '';
  if (F.cat >= 0 && F.cat !== EXPIRED) $('#fCat').value = String(F.cat);
  $('#descCount').textContent = '0/280';
  $('#cmpAs').innerHTML = `به اسم <bdi>${esc(me().name)}</bdi>`;
  renderPv();
  $('#dlgCompose').showModal(); $('#fUrl').focus();
}
function clearErrs(form){ $$('.field', form).forEach(f => f.classList.remove('bad')); }
function fieldErr(form, key, msg){ const f = $(`[data-f="${key}"]`, form); f.classList.add('bad'); $('.err', f).textContent = msg; }
$('#fDesc').addEventListener('input', e => { $('#descCount').textContent = e.target.value.length + '/280'; });
$('#fImg').addEventListener('change', e => { const f = e.target.files[0]; if (f) takeImage(f); e.target.value = ''; });
const drop = $('#drop');
['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
drop.addEventListener('drop', e => { const f = [...((e.dataTransfer && e.dataTransfer.files) || [])].find(x => x.type.startsWith('image/')); if (f) takeImage(f); });
$('#dlgCompose').addEventListener('paste', e => {
  const it = [...((e.clipboardData && e.clipboardData.items) || [])].find(x => x.type.startsWith('image/'));
  if (it) { e.preventDefault(); takeImage(it.getAsFile()); }
});
function setImg(d){
  pendingImg = d; const pv = $('#preview'), im = $('img', pv);
  pv.hidden = !d; drop.hidden = !!d;
  if (d) im.src = d; else im.removeAttribute('src');
}
async function takeImage(file){
  const form = $('#cmpForm'); $('[data-f="img"]', form).classList.remove('bad');
  if (!file || !file.type.startsWith('image/')) return fieldErr(form, 'img', 'این فایل عکس نیست.');
  if (file.size > 25e6) return fieldErr(form, 'img', 'عکس بزرگ‌تر از ۲۵ مگابایت است.');
  try { setImg(await compress(file)); } catch (e) { fieldErr(form, 'img', 'این عکس خوانده نشد.'); }
}
function compress(file){
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file), im = new Image();
    im.onload = () => {
      const r = Math.min(1, 1400 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(im.naturalWidth * r)); c.height = Math.max(1, Math.round(im.naturalHeight * r));
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      let q = 0.85, d = c.toDataURL('image/jpeg', q);
      while (d.length > 700000 && q > 0.4) { q -= 0.15; d = c.toDataURL('image/jpeg', q); }
      res(d);
    };
    im.onerror = () => { URL.revokeObjectURL(url); rej(new Error('img')); };
    im.src = url;
  });
}
$('#cmpForm').addEventListener('submit', e => {
  e.preventDefault();
  const form = e.target; clearErrs(form);
  const name = $('#fName').value.trim(), rawUrl = $('#fUrl').value.trim(), url = normalizeUrl(rawUrl), catV = $('#fCat').value, desc = $('#fDesc').value.trim();
  let ok = true;
  if (!rawUrl) { fieldErr(form, 'url', 'بدون لینک نمی‌شود پست گذاشت.'); ok = false; }
  else if (!url) { fieldErr(form, 'url', 'لینک معتبر نیست. مثل: https://example.com'); ok = false; }
  if (!name) { fieldErr(form, 'name', 'نام سایت را بنویس.'); ok = false; }
  if (catV === '') { fieldErr(form, 'cat', 'یک دسته انتخاب کن.'); ok = false; }
  if (!desc) { fieldErr(form, 'desc', 'توضیح کوتاه لازم است.'); ok = false; }
  if (!ok) { const b = $('.field.bad input, .field.bad select, .field.bad textarea', form); if (b) b.focus(); return; }
  const post = {id:uid('u'), author:S.current, name, url, cat:Number(catV), desc, ts:Date.now(), hasImg:!!pendingImg};
  if (pendingImg) {
    try { localStorage.setItem(IMGK + post.id, pendingImg); }
    catch (err) { fieldErr(form, 'img', 'حافظه مرورگر برای این عکس جا ندارد.'); return; }
  }
  S.posts.unshift(post);
  if (!save()) { S.posts.shift(); try { localStorage.removeItem(IMGK + post.id); } catch (x) {} return; }
  $('#dlgCompose').close();
  F.src = 'all'; F.sort = 'best'; F.cat = -1; F.q = ''; F.st = 'all'; F.page = 1; justPosted = post.id;
  renderFeed();
  if (curRoute.name !== 'feed' || curRoute.src !== 'all') { feedScroll = 0; location.hash = '#/'; } else window.scrollTo(0, 0);
  toast('در همین مرورگر ذخیره شد؛ فعلاً فقط خودت آن را می‌بینی');
});

/* ---------- حساب‌ها ---------- */
function openAccounts(){
  if (!serverUser) { if (authDown) showAuthDown(); else showSignup(); return; }
  $('#accList').innerHTML = `<li>${avatar(serverUser, 'sm')}<div class="t"><bdi>${esc(serverUser.name)}</bdi><span>@${esc(serverUser.handle)}</span></div><button class="btn btn-line btn-sm" data-act="logout">خروج</button></li>`;
  $('#dlgAccounts').showModal();
}
function openProfileEdit(){
  const m = me(); if (!m) return; clearErrs($('#prfForm'));
  $('#pName').value = m.name; $('#pHandle').value = m.handle; $('#pBio').value = m.bio || '';
  $('#pHandle').disabled = !!serverUser;
  $('#pHandle').title = serverUser ? 'نام کاربری سرور فعلاً قابل تغییر نیست' : '';
  $('#dlgProfile').showModal(); $('#pName').focus();
}
$('#prfForm').addEventListener('submit', async e => {
  e.preventDefault();
  const form = e.target; clearErrs(form);
  const m = me(), name = $('#pName').value.trim(), handle = $('#pHandle').value.trim().replace(/^@/, ''), bio = $('#pBio').value.trim();
  let ok = true;
  if (!name) { fieldErr(form, 'pname', 'نام خالی نباشد.'); ok = false; }
  if (!/^[A-Za-z0-9_]{3,15}$/.test(handle)) { fieldErr(form, 'phandle', 'فقط حرف انگلیسی، عدد یا _، بین ۳ تا ۱۵ نویسه.'); ok = false; }
  else { const o = byHandle(handle); if ((o && o.id !== m.id) || handle.toLowerCase() === 'deleted') { fieldErr(form, 'phandle', 'این شناسه گرفته شده.'); ok = false; } }
  if (!ok) return;
  if (serverUser) {
    const r = await api('/auth/me', {method:'PATCH', body:JSON.stringify({name, bio})});
    if (!r.ok) { toast('تغییرات روی سرور ذخیره نشد؛ دوباره تلاش کن.'); return; }
    serverUser = r.data.user;
  }
  const old = {name:m.name, handle:m.handle, bio:m.bio};
  Object.assign(m, {name, handle, bio});
  if (!save()) { Object.assign(m, old); return; }
  $('#dlgProfile').close(); renderFeed();
  if (curRoute.name === 'user') location.hash = '#/u/' + handle; else render();
  toast('ذخیره شد');
});

/* ---------- ساخت اکانت اجباری (سرور) ---------- */
function showAuthDown(){
  const feed = $('#viewFeed'), other = $('#viewOther');
  feed.hidden = true; other.hidden = false;
  setNav('');
  other.innerHTML = `<section class="panel signup"><div class="bar"><h1 style="flex:1">ارتباط برقرار نشد</h1></div><div class="sgn-body">`
    + `<p class="note-line">ارتباط با سرور اکانت برقرار نشد. اینترنتت را چک کن و دوباره تلاش کن.</p>`
    + `<button class="btn btn-primary" id="authRetry">تلاش دوباره</button></div></section>`;
  document.title = 'ارتباط برقرار نشد — Everything for Free';
  window.scrollTo(0, 0);
  $('#authRetry').addEventListener('click', async () => {
    const b = $('#authRetry'); b.disabled = true; b.textContent = 'در حال بررسی…';
    authDown = false; authChecked = false;
    await checkAuth(); render();
  });
}
function showSignup(){
  const feed = $('#viewFeed'), other = $('#viewOther');
  feed.hidden = true; other.hidden = false;
  setNav('');
  other.innerHTML = `<section class="panel signup"><div class="bar"><h1 style="flex:1">ساخت اکانت<small>برای ورود به فید</small></h1></div><div class="sgn-body">`
    + `<p class="note-line">برای دیدن پست‌ها و انتشار در فید، اول یک اکانت بساز. نام و شناسه‌ات زیر پست‌ها و کامنت‌هایت دیده می‌شود.</p>`
    + `<p class="auth-err" id="sgnErr"></p>`
    + `<form id="sgnForm" novalidate>`
    + `<div class="field" data-f="name"><label for="sgnName">نام نمایشی <span class="req">*</span></label><input id="sgnName" type="text" maxlength="40" autocomplete="off" placeholder="مثلاً: علی"><p class="err"></p></div>`
    + `<div class="field" data-f="handle"><label for="sgnHandle">نام کاربری <span class="req">*</span></label><input id="sgnHandle" type="text" maxlength="15" dir="ltr" autocomplete="off" placeholder="username"><p class="help"><span>فقط حرف انگلیسی، عدد یا _، بین ۳ تا ۱۵ نویسه</span></p><p class="err"></p></div>`
    + `<div class="field" data-f="password"><label for="sgnPass">گذرواژه <span class="req">*</span></label><input id="sgnPass" type="password" minlength="8" maxlength="128" autocomplete="new-password" placeholder="حداقل ۸ نویسه"><p class="help"><span>گذرواژه‌ات را جایی امن نگه دار؛ فراموشش کنی راه برگشت ندارد</span></p><p class="err"></p></div>`
    + `<div class="field" data-f="bio"><label for="sgnBio">درباره (اختیاری)</label><input id="sgnBio" type="text" maxlength="160" autocomplete="off" placeholder="یک جمله درباره خودت"></div>`
    + `<button class="btn btn-primary" type="submit" id="sgnBtn">ساخت اکانت و ورود به فید</button></form>`
    + `<p class="alt">قبلاً اکانت ساختی؟ <a href="#" id="goLogin">ورود</a></p>`
    + `<p class="small">اکانت روی سرور سایت ذخیره می‌شود و با همان نام کاربری و گذرواژه از هر دستگاهی می‌توانی وارد شوی.</p>`
    + `</div></section>`;
  document.title = 'ساخت اکانت — Everything for Free';
  window.scrollTo(0, 0);
  $('#sgnName').focus();
  $('#goLogin').addEventListener('click', e => { e.preventDefault(); showLogin(); });
  $('#sgnForm').addEventListener('submit', async e => {
    e.preventDefault();
    const form = e.target; clearErrs(form); hideAuthErr('sgnErr');
    const name = $('#sgnName').value.trim(), handle = $('#sgnHandle').value.trim().replace(/^@/, ''), pass = $('#sgnPass').value, bio = $('#sgnBio').value.trim();
    let ok = true;
    if (!name) { fieldErr(form, 'name', 'نام خالی نباشد.'); ok = false; }
    if (!/^[A-Za-z0-9_]{3,15}$/.test(handle)) { fieldErr(form, 'handle', 'فقط حرف انگلیسی، عدد یا _، بین ۳ تا ۱۵ نویسه.'); ok = false; }
    if (!pass || pass.length < 8) { fieldErr(form, 'password', 'گذرواژه باید حداقل ۸ نویسه باشد.'); ok = false; }
    if (!ok) return;
    const btn = $('#sgnBtn'); btn.disabled = true; btn.textContent = 'در حال ساخت…';
    let r;
    try { r = await api('/auth/signup', {method:'POST', body:JSON.stringify({name, handle, password:pass, bio})}); }
    catch (err) { showAuthErr('sgnErr', 'ارتباط با سرور برقرار نشد؛ دوباره تلاش کن.'); btn.disabled = false; btn.textContent = 'ساخت اکانت و ورود به فید'; return; }
    if (!r.ok) {
      btn.disabled = false; btn.textContent = 'ساخت اکانت و ورود به فید';
      if (r.status === 409 || (r.data && r.data.field === 'handle')) { fieldErr(form, 'handle', 'این نام کاربری گرفته شده است.'); return; }
      if (r.data && r.data.field) { fieldErr(form, r.data.field, r.data.message || 'مقدار درست نیست.'); return; }
      if (r.status === 429) { showAuthErr('sgnErr', 'تعداد تلاش‌ها زیاد شد؛ یک دقیقه صبر کن.'); return; }
      showAuthErr('sgnErr', 'خطایی پیش آمد؛ دوباره تلاش کن.'); return;
    }
    serverUser = r.data.user; syncLocalAccount(serverUser);
    toast('خوش آمدی ' + serverUser.name);
    render();
  });
}
function showLogin(){
  const feed = $('#viewFeed'), other = $('#viewOther');
  feed.hidden = true; other.hidden = false;
  setNav('');
  other.innerHTML = `<section class="panel signup"><div class="bar"><h1 style="flex:1">ورود<small>به اکانتت</small></h1></div><div class="sgn-body">`
    + `<p class="note-line">با نام کاربری و گذرواژه‌ای که موقع ساخت اکانت دادی وارد شو.</p>`
    + `<p class="auth-err" id="lgnErr"></p>`
    + `<form id="lgnForm" novalidate>`
    + `<div class="field" data-f="handle"><label for="lgnHandle">نام کاربری <span class="req">*</span></label><input id="lgnHandle" type="text" maxlength="15" dir="ltr" autocomplete="username" placeholder="username"><p class="err"></p></div>`
    + `<div class="field" data-f="password"><label for="lgnPass">گذرواژه <span class="req">*</span></label><input id="lgnPass" type="password" autocomplete="current-password" placeholder="گذرواژه"><p class="err"></p></div>`
    + `<button class="btn btn-primary" type="submit" id="lgnBtn">ورود</button></form>`
    + `<p class="alt">حساب نداری؟ <a href="#" id="goSignup">ساخت اکانت</a></p>`
    + `</div></section>`;
  document.title = 'ورود — Everything for Free';
  window.scrollTo(0, 0);
  $('#lgnHandle').focus();
  $('#goSignup').addEventListener('click', e => { e.preventDefault(); showSignup(); });
  $('#lgnForm').addEventListener('submit', async e => {
    e.preventDefault();
    const form = e.target; clearErrs(form); hideAuthErr('lgnErr');
    const handle = $('#lgnHandle').value.trim().replace(/^@/, ''), pass = $('#lgnPass').value;
    let ok = true;
    if (!handle) { fieldErr(form, 'handle', 'نام کاربری را بنویس.'); ok = false; }
    if (!pass) { fieldErr(form, 'password', 'گذرواژه را بنویس.'); ok = false; }
    if (!ok) return;
    const btn = $('#lgnBtn'); btn.disabled = true; btn.textContent = 'در حال ورود…';
    let r;
    try { r = await api('/auth/login', {method:'POST', body:JSON.stringify({handle, password:pass})}); }
    catch (err) { showAuthErr('lgnErr', 'ارتباط با سرور برقرار نشد؛ دوباره تلاش کن.'); btn.disabled = false; btn.textContent = 'ورود'; return; }
    if (!r.ok) {
      btn.disabled = false; btn.textContent = 'ورود';
      if (r.status === 401) { showAuthErr('lgnErr', 'نام کاربری یا گذرواژه اشتباه است.'); return; }
      if (r.status === 429) { showAuthErr('lgnErr', 'تعداد تلاش‌ها زیاد شد؛ یک دقیقه صبر کن.'); return; }
      showAuthErr('lgnErr', 'خطایی پیش آمد؛ دوباره تلاش کن.'); return;
    }
    serverUser = r.data.user; syncLocalAccount(serverUser);
    toast('خوش آمدی ' + serverUser.name);
    render();
  });
}

/* ---------- پیام کوتاه ---------- */
let tT;
function toast(msg){ const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(tT); tT = setTimeout(() => t.classList.remove('show'), 2400); }

window.addEventListener('storage', e => {
  if (e.key === KEY) { S = load(); hayCache.clear(); renderFeed(); render(); }
  if (e.key === THEME_KEY && (e.newValue === 'dark' || e.newValue === 'light')) applyTheme(e.newValue);
});
try { matchMedia('(prefers-color-scheme: dark)').addEventListener('change', ev => { if (!lsGet(THEME_KEY)) applyTheme(ev.matches ? 'dark' : 'light'); }); } catch (e) {}

/* ---------- شروع ---------- */
const LOCAL_NOTE = 'اکانت روی سرور سایت ذخیره می‌شود؛ پست‌ها، لایک‌ها، کامنت‌ها، ذخیره‌ها، گزارش‌ها، دنبال‌کردن‌ها و بازدیدها فعلاً فقط روی همین مرورگر می‌مانند.';
hydrateIcons();
applyTheme(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
{ // تاریخ‌ها از خود داده خوانده می‌شود، نه عدد ثابت
  const ds = SEED.map(p => p.verified).filter(Boolean).sort(), last = ds[ds.length - 1] || '';
  const prev = last ? new Date(Date.parse(last + 'T00:00:00Z') - 86400000).toISOString().slice(0, 10) : '';
  const older = ds.filter(d => d < prev).length;
  $('#foot').innerHTML = 'آخرین بررسی داده‌ها: ' + (last ? fmtDayFull(last) : '—') + (older ? '؛ ' + fa(older) + ' مورد تاریخ بررسی قدیمی‌تری دارند' : '') + '. ' + LOCAL_NOTE +
    ' <a href="index.html">درباره Everything for Free</a> · <a href="/rules.html">قوانین و حریم خصوصی</a>';
  $('#mFoot').innerHTML = $('#foot').innerHTML; // زیر ۱۲۰۰px ستون کناری پنهان است
}
if (!storageOK) toast('حافظه مرورگر در دسترس نیست؛ تغییرها ذخیره نمی‌شوند.');
save();
{ const r0 = parseRoute(); F.src = r0.src || 'all'; F.page = r0.page || 1; }
window.addEventListener('hashchange', () => { navInside = true; render(); });
checkAuth().then(() => { renderFeed(); render(); });
