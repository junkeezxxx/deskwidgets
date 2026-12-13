/* DeskWidgets — настройщик (вход, список виджетов, редактор, глобальные стили) и подключение ПК.
   Программа на ПК открывает /?link=КОД — после входа здесь подтверждается, что это ваш ПК. */
'use strict';
const $ = s => document.querySelector(s);
const K = DW.KINDS;
let cfg = null, sel = null, desk = null, saveJob = null, preview = null, skinPreviews = [];
const linkCode = (new URLSearchParams(location.search).get('link') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);

// ------------------------------------------------------------------ ASCII-логотип с «глитчем»
const LETTERS = {
  D: ['####.', '#...#', '#...#', '#...#', '####.'], E: ['#####', '#....', '####.', '#....', '#####'],
  S: ['.####', '#....', '.###.', '....#', '####.'], K: ['#...#', '#..#.', '###..', '#..#.', '#...#']};
const RAMP = '#@%&8$', SCR = '@#%&8$*+=x:;-/\\|<>01';
function logoText(scramble) {
  const rows = ['', '', '', '', ''];
  for (const ch of 'DESK') for (let r = 0; r < 5; r++)
    rows[r] += (rows[r] ? ' ' : '') + [...LETTERS[ch][r]].map((c, i) => c === '#' ?
      (scramble && Math.random() < 0.35 ? SCR[Math.random() * SCR.length | 0] : RAMP[(r + i) % RAMP.length]) : ' ').join('');
  return rows.join('\n');
}
function logo() {
  for (const id of ['logo-a']) $('#' + id).textContent = logoText(false);
  const glitch = () => {
    let n = 0;
    const it = setInterval(() => {
      $('#logo-a').textContent = logoText(++n < 6);
      if (n >= 6) clearInterval(it);
    }, 60);
    setTimeout(glitch, 3500 + Math.random() * 4000);
  };
  setTimeout(glitch, 1500);
}

// ------------------------------------------------------------------ сервер
async function api(path, opts = {}) {
  const r = await fetch(path, Object.assign({headers: {'Content-Type': 'application/json'}}, opts,
                        opts.body ? {body: JSON.stringify(opts.body)} : {}));
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(d.error || r.statusText); e.status = r.status; throw e; }
  return d;
}
function toast(text, bad) {
  const t = $('#toast');
  t.className = '';
  void t.offsetWidth;                                   // заново запустить анимацию появления
  t.className = 'on' + (bad ? ' bad' : '');
  typeIn(t, (bad ? '! ' : '> ') + text, 9);
  clearTimeout(t._j);
  t._j = setTimeout(() => t.className = '', 2200 + text.length * 9);
}
// ------------------------------------------------------------------ анимации в духе консоли
const calm = matchMedia('(prefers-reduced-motion: reduce)');
/** Печатает текст в элемент посимвольно, с курсором в конце, пока печатает. */
function typeIn(el, text, ms = 22, caret = true) {
  clearInterval(el._ty);
  if (calm.matches || !text) { el.textContent = text; return; }
  let n = 0;
  el.textContent = '';
  const cur = document.createElement('span');
  cur.className = 'cur';
  cur.textContent = '█';
  el._ty = setInterval(() => {
    n = Math.min(text.length, n + Math.max(1, text.length / 40 | 0));
    el.textContent = text.slice(0, n);
    if (n < text.length) { if (caret) el.append(cur); } else clearInterval(el._ty);
  }, ms);
}
/** Раздел «выводится» построчно: карточки и строки списка появляются по очереди, заголовок печатается. */
function bootPage(pg) {
  if (!pg) return;
  pg.querySelectorAll('.card').forEach((c, i) => c.style.setProperty('--i', i * 2));
  pg.classList.remove('boot');
  void pg.offsetWidth;
  pg.classList.add('boot');
  clearTimeout(pg._boot);
  pg._boot = setTimeout(() => pg.classList.remove('boot'), 1200);
  const h = pg.querySelector('h1');
  if (h && h.firstChild && h.firstChild.nodeType === 3) {
    const node = h.firstChild, full = node._full || (node._full = node.textContent);
    let n = 0;
    clearInterval(h._ty);
    if (calm.matches) return;
    h._ty = setInterval(() => { node.textContent = full.slice(0, ++n); if (n >= full.length) clearInterval(h._ty); }, 24);
  }
}
function bootBrand() {
  const el = $('#brand-tt');
  if (el) typeIn(el, el._full || (el._full = el.textContent), 45, false);
}
function save(now) {
  clearTimeout(saveJob);
  saveJob = setTimeout(async () => {
    saveJob = null;
    try { await api('/api/config', {method: 'PUT', body: {cfg}}); }
    catch (e) { toast('не сохранилось: ' + e.message, true); }
  }, now ? 0 : 350);
  return new Promise(res => setTimeout(res, now ? 60 : 400));
}

// ------------------------------------------------------------------ окно настроек в программе на ПК
// Страница открыта внутри программы (WebView2): программа сообщает свой вход ({t:'state', token, login}) —
// страница входит им же (/api/adopt ставит cookie). Если ПК ещё не подключён, вход на странице выдаёт программе
// отдельный вход (/api/apptoken). Программа может попросить: {t:'logout'} — выйти, {t:'go', page:'edit'} — редактор.
const shell = window.chrome && window.chrome.webview;
const goPage = new URLSearchParams(location.search).get('go');
let shellState = null, local = false;   // local — сайт поднят самой программой на ПК (без хостинга и входа)
// тема и акцентный цвет Windows: присылает программа ({t:'state'|'look', look}); в браузере — только светлая/тёмная
let sysLook = {light: matchMedia('(prefers-color-scheme: light)').matches, accent: null};
function applyLook() { if (cfg) DW.setLook(DW.lookOf(cfg, sysLook)); }
function shellHello() {
  return new Promise(res => {
    const on = e => {
      if (e.data && e.data.t === 'state') { shell.removeEventListener('message', on); res(e.data); }
    };
    shell.addEventListener('message', on);
    shell.postMessage({t: 'hello'});
    setTimeout(() => res(null), 2500);
  });
}
if (shell) {
  document.documentElement.classList.add('in-app');
  addEventListener('error', e => shell.postMessage({t: 'err', msg: e.message + ' @' + String(e.filename || '').split('/').pop() + ':' + e.lineno}));
  shell.addEventListener('message', async e => {
    const m = e.data || {};
    if (m.t === 'logout') {
      await api('/api/logout', {method: 'POST'}).catch(() => {});
      location.replace('/');
    } else if (m.t === 'go' && m.page === 'edit' && cfg) editMode();
    else if (m.t === 'config') load();             // поменяли в режиме редактирования на рабочем столе
    else if (m.t === 'select' && cfg) {            // «Настроить этот виджет» в меню виджета на столе
      if (cfg.widgets.some(w => w.id === m.id)) { sel = m.id; closeDlg(); showTab('widgets'); render(); }
      else load().then(() => { sel = m.id; showTab('widgets'); render(); });
    } else if (m.t === 'state') {
      shellState = Object.assign(shellState || {}, m);
      if (m.look) { sysLook = m.look; applyLook(); }
      renderGeneral(); showUpdate(m.update, m.version);
    } else if (m.t === 'look' && m.look) { sysLook = m.look; applyLook(); if (cfg) render(); }
    else if (m.t === 'update') showUpdate(m.update);
    else if (m.t === 'upd') updProgress(m);
    else if (m.t === 'upd_check') updChecked(m);
    else if (m.t === 'log') showLog(m.text);
    else if (m.t === 'saved') m.path ? toast('сохранено: ' + m.path.split(/[\\/]/).pop()) : m.error && toast('не сохранилось: ' + m.error, true);
    else if (m.t === 'gaming') { (shellState || {}).gaming = m.on; gameState(); }
    else if (m.t === 'intro' && typeof DWIntro !== 'undefined') m.arm ? DWIntro.arm() : DWIntro.play();   // окно из трея
  });
}
/** Программа без входа, а здесь вход есть — выдать ей свой (виджеты появятся на рабочем столе). */
async function linkShell() {
  if (!shell || (shellState && shellState.token)) return;
  try {
    const t = await api('/api/apptoken', {method: 'POST'});
    shellState = {token: t.token, login: t.login};
    shell.postMessage({t: 'token', token: t.token, login: t.login});
    toast('ПК подключён — виджеты появятся на рабочем столе');
  } catch (e) { toast('не удалось подключить ПК: ' + e.message, true); }
}

// ------------------------------------------------------------------ вход
async function boot() {
  logo();
  if (linkCode) {
    $('#a-link').classList.remove('hidden');
    $('#a-link b').textContent = linkCode;
  }
  if (shell) {
    shellState = await shellHello();
    if (shellState && shellState.token) {
      const r = await fetch('/api/adopt', {method: 'POST', headers: {Authorization: 'Bearer ' + shellState.token}})
        .catch(() => null);
      if (!r || !r.ok) shellState.token = null;     // вход программы отозван — войти заново здесь
    }
  }
  try { start(await api('/api/me')); }
  catch (e) { showAuth(); }
}
function showAuth() {
  $('#main').classList.add('hidden');
  $('#auth').classList.remove('hidden');
  const go = async reg => {
    $('#a-err').textContent = '';
    try {
      const me = await api(reg ? '/api/register' : '/api/login', {method: 'POST',
        body: {login: $('#a-login').value, password: $('#a-pass').value}});
      start(me);
    } catch (e) { $('#a-err').textContent = e.message; }
  };
  $('#a-in').onclick = () => go(false);
  $('#a-reg').onclick = () => go(true);
  $('#a-pass').onkeydown = e => { if (e.key === 'Enter') go(false); };
}
async function start(me) {
  $('#auth').classList.add('hidden');
  $('#main').classList.remove('hidden');
  bootBrand();
  setTimeout(() => bootPage($('#p-widgets')), 0);
  $('#who').textContent = '@' + me.login;
  local = !!me.local;
  document.documentElement.classList.toggle('local', local);
  const linking = shell && !local && !(shellState && shellState.token);
  await load(!!linkCode || linking);
  if (linkCode) askLink();
  if (linking) { await linkShell(); setTimeout(() => load(), 5000); }
  if (goPage === 'edit') editMode();
}
/** Подключение ПК: код из окна программы. Подтверждать вручную — чужая ссылка не должна получить вход. */
function askLink() {
  const b = $('#link-box');
  b.querySelector('b').textContent = linkCode.slice(0, 3) + '-' + linkCode.slice(3);
  b.classList.remove('hidden');
  const close = () => { b.classList.add('hidden'); history.replaceState(null, '', '/'); };
  $('#link-no').onclick = close;
  $('#link-yes').onclick = async () => {
    try {
      await api('/api/link/confirm', {method: 'POST', body: {code: linkCode}});
      close();
      toast('ПК подключён — виджеты появятся на рабочем столе');
      // программа сама перенесёт старые настройки с ПК (если были); ждём её, потом при нужде — стандартный набор
      setTimeout(() => load(), 5000);
    } catch (e) { toast(e.message, true); }
  };
}
async function load(waitPc) {
  const [r, d] = await Promise.all([api('/api/config'), api('/api/desk').catch(() => ({}))]);
  desk = d.info || null;
  if (!r.cfg) {
    cfg = DW.migrate(null);
    if (!waitPc) await save(true);    // при подключении ПК конфиг может прийти с него (перенос со старой программы)
  } else {
    cfg = DW.migrate(r.cfg);
    if (desk && DW.fixCells(cfg, grid())) save();
  }
  if (cfg.app_theme && THEMES[cfg.app_theme] && cfg.app_theme !== document.documentElement.dataset.theme) setTheme(cfg.app_theme);
  else if (shell && !load.themed) setTheme(document.documentElement.dataset.theme);
  load.themed = true;
  if (!sel || !cfg.widgets.some(w => w.id === sel)) sel = cfg.widgets[0] && cfg.widgets[0].id;
  applyLook();
  render();
}
$('#logout').onclick = async () => {
  await api('/api/logout', {method: 'POST'}).catch(() => {});
  if (shell) shell.postMessage({t: 'logout'});      // в программе «Выйти» = отключить ПК от аккаунта
  location.replace('/');
};
/** Сетка значков ПК в логических px (или пример, если ПК ещё не подключали). */
function grid() {
  const D = desk || {scale: 1, grid: {cw: 76, ch: 100, ox: 0, oy: 0}, screen: [1920, 1080], work: [0, 0, 1920, 1032]};
  const s = D.scale || 1, g = DW.gridOf(D, cfg && cfg.unit, !!(cfg && cfg.grid_snap));     // своя сетка на весь экран
  const G = {cw: g.cw / s, ch: g.ch / s, ox: g.ox / s, oy: g.oy / s, u: Math.min(g.cw, g.ch) / s, gap: DW.gapOf(Math.min(g.cw, g.ch)) / s,
             cols: g.cols, rows: g.rows};
  return G;
}

// ------------------------------------------------------------------ навигация
document.querySelectorAll('.tab').forEach(b => b.onclick = () => {
  document.querySelectorAll('.tab').forEach(x => x.classList.toggle('on', x === b));
  document.querySelectorAll('.page').forEach(p => p.classList.toggle('hidden', p.id !== 'p-' + b.dataset.p));
  if (b.dataset.p !== 'widgets') renderGeneral();
  if (b.dataset.p === 'cfgs') renderConfigs();
  else if (cfg) renderEditor();      // предпросмотр, перерисованный на скрытой вкладке, был без размеров
  bootPage($('#p-' + b.dataset.p));
});
function render() { renderList(); renderEditor(); renderGeneral(); }
function showTab(p) { document.querySelector(`.tab[data-p="${p}"]`).click(); }
/** Режим редактирования: в программе на ПК — прямо на рабочем столе (её окно-слой), на сайте — отдельная страница. */
function editMode() {
  save(true).then(() => {
    if (shell && local) shell.postMessage({t: 'edit'});
    else location.href = '/edit.html';
  });
}
$('#edit1').onclick = editMode;
$('#edit2').onclick = editMode;

// ------------------------------------------------------------------ список
/** Имя виджета: своё (переименовали в списке) или название вида. */
const wname = w => w.name || K[w.kind].title;
/** Параметр вида, который выбирается плитками с предпросмотром (вид цифр, полос…) — для этого стиля. */
const TILE_OPTS = {'clock.digits': 1, 'system.bars': 1, 'progress.bars': 1};
const isTiles = (kind, o) => o[0] === 'choice' && (o[5] === 'tiles' || TILE_OPTS[kind + '.' + o[1]]);
const tileOpt = (kind, skin) => DW.optionsFor(kind, skin || cfg.skin).find(o => isTiles(kind, o)) || null;
function widgetSub(w) {
  const p = DW.PRESETS[w.style.preset] || DW.PRESETS.vibe;
  let s = p.name + (Object.keys(w.style.colors || {}).length ? ' · свои цвета' : '');
  if (w.kind === 'weather') s = (w.opt.city || 'Киев') + ' · ' + s;
  if (w.kind === 'photo') s = w.style.radius ? 'скругление ' + w.style.radius + ' px' : 'прямые углы';
  const o = tileOpt(w.kind, DW.skinOf(w, cfg.skin)), c = o && o[4].find(x => String(x[0]) === String(DW.opt(w, o[1], cfg.skin)));
  if (c) s = c[1] + ' · ' + s;
  if (w.skin && DW.SKINS[w.skin]) s = DW.SKINS[w.skin].name + ' · ' + s;
  if (w.name) s = K[w.kind].title.toLowerCase() + ' · ' + s;
  return s;
}
/** Пиксельные значки видов виджетов (16×16, строка = 4 hex-цифры, старший бит слева) — в списке, в шапке
 *  настроек и в окне добавления. Рисуются SVG на скруглённой плитке. */
const PIX_IC = {
  clock: '0000 0ff0 1818 2004 6106 4102 4102 4102 41e2 4002 4002 6006 2004 1818 0ff0 0000',
  weather: '0231 0122 0078 0084 0085 0f85 1084 2078 200a 2009 2004 4002 4002 4002 3ffc 0000',
  system: '05a0 05a0 05a0 1ff8 1008 f00f 13c8 f3cf f3cf 13c8 f00f 1008 1ff8 05a0 05a0 05a0',
  calendar: '0810 0810 7ffe 4812 4002 7ffe 4002 4002 4db2 4db2 4002 4db2 4db2 4002 7ffe 0000',
  notes: '3fe0 2030 2028 203c 2004 2004 27e4 2004 2004 27e4 2004 2004 27e4 2004 2004 3ffc',
  web: '0000 ffff aa01 aa01 ffff 8001 8041 8461 8891 9089 8891 8521 8101 8001 ffff 0000',
  countdown: '3ffc 1008 0810 0ff0 07e0 0420 0240 03c0 03c0 0240 0520 0420 0810 0bd0 1ff8 3ffc',
  world: '0000 0ff0 1e78 2424 6426 4422 4812 7ffe 7ffe 4812 4422 6426 2424 1e78 0ff0 0000',
  moon: '0000 0f00 1a00 2400 6400 4400 4400 4400 4200 4300 4182 607e 2004 1818 0ff0 0000',
  progress: '0000 0000 ffff 8001 bfe1 8001 ffff 0000 0000 ffff 8001 be01 8001 ffff 0000 0000',
  timer: '03c0 0180 0184 07e2 1818 1108 2104 2124 4142 4182 4002 2004 2004 1008 1818 07e0',
  wround: '0180 0180 2184 1008 03c0 0420 0810 e817 e817 0810 0420 03c0 1008 2184 0180 0180',
  bigdate: '0810 0810 7ffe 7ffe 7ffe 4002 4002 4e22 4262 4622 4222 4e72 4002 4002 4002 7ffe',
  uptime: '0000 ffff 8001 8001 8081 8081 8081 8581 8761 fb7f 8061 8041 8041 8001 ffff 0000',
  battery: '0000 0000 0000 0000 fffc 8004 bb87 bb87 bb87 bb87 8004 fffc 0000 0000 0000 0000',
  rates: '0000 0180 07e0 0db0 0d80 0d80 07e0 01b0 01b0 0db0 07e0 0180 0000 6db6 0000 0000',
  alarm: '0000 6006 c003 87e1 0810 1108 2104 2104 21e4 2004 2004 1008 0810 07e0 0810 1008',
  ambient: '0000 4108 490a 480a 0942 4148 494a 484a 0942 4948 410a 494a 0948 4842 414a 0000',
  devices: '0000 07e0 0990 0990 0ff0 0810 0810 0810 07e0 0000 3ff8 2e0c 2e0c 3ff8 0000 0000',
  ai: '0000 0180 0180 0240 0420 381c 4002 381c 0420 0240 0180 0180 0000 776e 0000 0000',
  games: '0000 0000 0000 3ff0 4008 8824 9c54 8824 8004 8784 8844 7038 0000 0000 0000 0000',
  mixer: '0000 30cc 30cc 30cc 33fc 33f6 30c6 78c6 78c6 30cf 30cf 30c6 30c6 30c6 0000 0000',
  toggles: '0000 7e7e 427e 427e 427e 7e7e 0000 0000 7e7e 7e42 7e42 7e42 7e7e 0000 0000 0000',
  net: '0000 0180 03c0 07e0 0180 0180 0180 0000 0000 0180 0180 0180 07e0 03c0 0180 0000',
  gpu: '0000 0000 7ffe 4002 5e7a 524a 524a 5e7a 4002 7ffe 2aa8 2aa8 0000 0000 0000 0000',
  player: '0000 003e 03fe 03e2 0202 0202 0202 0202 023a 027e 1e7e 3e3c 3e00 1c00 0000 0000',
  folder: '0000 0000 7c00 4200 41fe 4002 7ffe 4002 4002 4002 4002 4002 4002 7ffe 0000 0000',
  photo: '0000 ffff 8001 8001 8031 8031 8001 8401 8a21 9151 a089 c005 8003 8001 ffff 0000',
};
const _pixCache = {};
function kindIcon(kind) {
  if (_pixCache[kind]) return _pixCache[kind];
  const s = PIX_IC[kind];
  if (!s) return DW.esc((K[kind] || {}).icon || '?');
  let d = '';
  s.split(' ').forEach((h, y) => {
    const v = parseInt(h, 16);
    for (let x = 0; x < 16; x++) {
      if (!(v & (0x8000 >> x))) continue;
      let n = 1;
      while (x + n < 16 && (v & (0x8000 >> (x + n)))) n++;
      d += `M${x + 4} ${y + 4}h${n}v1h-${n}z`;
      x += n - 1;
    }
  });
  return (_pixCache[kind] = `<svg class="pi" viewBox="0 0 24 24" shape-rendering="crispEdges">` +
    `<rect class="pi-bg" x=".5" y=".5" width="23" height="23" rx="5.5" shape-rendering="geometricPrecision"/>` +
    `<path class="pi-fg" d="${d}"/></svg>`);
}
let pickId = null;   // выбранный щелчком — мигнёт один раз (а не при каждой правке)
// порядок в списке — как в cfg.widgets, меняется перетаскиванием строк
let dragId = null;
function renderList() {
  const L = $('#list');
  L.innerHTML = '';
  L.classList.add('own');
  for (const w of cfg.widgets) {
    const d = document.createElement('div');
    d.className = 'li' + (w.id === sel ? ' on' : '') + (w.id === pickId ? ' pick' : '');
    d.style.setProperty('--i', L.children.length);
    d.innerHTML = `<div class="g">${kindIcon(w.kind)}</div><div class="tt"><b title="двойной щелчок — переименовать">${DW.esc(wname(w))}</b>` +
      `<span>${DW.esc(widgetSub(w))}</span></div><button class="rn-b" title="Переименовать">✎</button><div class="sz">${w.size[0]}×${w.size[1]}</div>`;
    d.dataset.id = w.id;
    d.onclick = () => { sel = pickId = w.id; renderList(); renderEditor(); };
    d.querySelector('.tt b').ondblclick = e => { e.stopPropagation(); renameInline(d, w); };
    d.querySelector('.rn-b').onclick = e => { e.stopPropagation(); renameInline(d, w); };
    {                                 // порядок — перетаскиванием строк
      d.draggable = true;
      d.ondragstart = e => { dragId = w.id; d.classList.add('drag'); e.dataTransfer.effectAllowed = 'move'; };
      d.ondragend = () => { dragId = null; L.querySelectorAll('.li').forEach(x => x.classList.remove('drag', 'over-t', 'over-b')); };
      d.ondragover = e => {
        if (!dragId || dragId === w.id) return;
        e.preventDefault();
        const low = e.offsetY > d.clientHeight / 2;
        d.classList.toggle('over-b', low);
        d.classList.toggle('over-t', !low);
      };
      d.ondragleave = () => d.classList.remove('over-t', 'over-b');
      d.ondrop = e => {
        e.preventDefault();
        const a = cfg.widgets.find(x => x.id === dragId);
        if (!a || a === w) return;
        cfg.widgets.splice(cfg.widgets.indexOf(a), 1);
        cfg.widgets.splice(cfg.widgets.indexOf(w) + (d.classList.contains('over-b') ? 1 : 0), 0, a);
        dragId = null;
        save();
        renderList();
      };
    }
    L.append(d);
  }
  pickId = null;
  $('#count').textContent = cfg.widgets.length;
}
/** Переименование прямо в строке списка: Enter — сохранить, Esc — отмена, пусто — снова название вида. */
function renameInline(d, w) {
  const b = d.querySelector('.tt b'), inp = document.createElement('input');
  inp.className = 'rn';
  inp.value = wname(w);
  inp.maxLength = 40;
  b.replaceWith(inp);
  d.draggable = false;
  inp.focus();
  inp.select();
  let done = false;
  const fin = ok => {
    if (done) return;
    done = true;
    const v = inp.value.trim();
    if (ok && v !== wname(w)) {
      if (v && v !== K[w.kind].title) w.name = v; else delete w.name;
      save();
      toast('название: ' + wname(w));
    }
    renderList();
    renderEditor();
  };
  inp.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') fin(true); else if (e.key === 'Escape') fin(false); };
  inp.onblur = () => fin(true);
  inp.onclick = e => e.stopPropagation();
}
// ------------------------------------------------------------------ добавление: вид → стиль (для часов и полос)
const KIND_DESC = {clock: 'время и дата, десятки стилей цифр и циферблатов', weather: 'погода и прогноз по городу',
  system: 'процессор, память, диск, батарея', calendar: 'месяц, сегодняшний день', notes: 'заметки прямо на столе',
  web: 'любой сайт в карточке', countdown: 'дни до события', world: 'время в других городах', moon: 'фаза луны',
  progress: 'сколько прошло дня, недели, года', timer: 'таймер и секундомер', wround: 'погода в круглой карточке',
  bigdate: 'крупная дата', uptime: 'сколько работает ПК', battery: 'заряд батареи', photo: 'фото любого размера до 9×9',
  player: 'что играет на ПК: обложка, трек, кнопки ⏮ ⏯ ⏭',
  rates: 'курсы валют и крипты, изменение за сутки, график',
  mixer: 'громкость каждой программы отдельно', toggles: 'звук, тема, питание, значки, блокировка — в одно нажатие',
  net: 'скорость интернета ↓↑, пинг и график', gpu: 'загрузка видеокарты, видеопамять, график',
  folder: 'приложения ПК значками, как на телефоне', alarm: 'будильники по дням недели — звонит программа на ПК',
  ambient: 'живая анимация: матрица, дождь, звёзды, огонь из символов', ai: 'сколько осталось лимитов Claude и Codex',
  devices: 'заряд беспроводных мыши, наушников, геймпада; что подключено проводом',
  games: 'игры Steam: обложки, наиграно, запуск одним нажатием'};
const dlg = $('#dlg'), dlgBox = $('#dlg-box');
function closeDlg() { killTiles(); dlg.classList.add('hidden'); dlgBox.innerHTML = ''; if (cfg) renderEditor(); }
dlg.addEventListener('pointerdown', e => { if (e.target === dlg) closeDlg(); });
addEventListener('keydown', e => { if (e.key === 'Escape' && !dlg.classList.contains('hidden')) closeDlg(); });
function dlgHead(title, back) {
  const h = document.createElement('div');
  h.className = 'dlg-head';
  if (back) { const b = document.createElement('button'); b.className = 'btn small'; b.textContent = '← Назад'; b.onclick = back; h.append(b); }
  h.insertAdjacentHTML('beforeend', `<h2>${DW.esc(title)}</h2>`);
  const x = document.createElement('button');
  x.className = 'btn small'; x.textContent = '✕'; x.title = 'Закрыть (Esc)'; x.onclick = closeDlg;
  h.append(x);
  return h;
}
/** Виды, появившиеся недавно: метка «новое», пока такой виджет ни разу не открыли в окне добавления. */
const NEW_KINDS = ['devices', 'alarm', 'ambient', 'ai', 'games'];
const seenKinds = () => { try { return JSON.parse(localStorage.getItem('dw_seen_kinds') || '[]'); } catch (e) { return []; } };
function markSeen(k) {
  const s = seenKinds();
  if (!s.includes(k)) { s.push(k); localStorage.setItem('dw_seen_kinds', JSON.stringify(s)); }
}
function openAdd() {
  killTiles();
  dlgBox.innerHTML = '';
  dlgBox.append(dlgHead('> Новый виджет'));
  const q = document.createElement('input');
  q.className = 'ksearch';
  q.placeholder = 'поиск: погода, игры, громкость…';
  q.spellcheck = false;
  // категории: чипы-фильтр сверху, ниже — разделы с видами
  const cats = DW.kindCats();
  const bar = document.createElement('div');
  bar.className = 'chips kcats';
  const body = document.createElement('div');
  let n = 0;
  let cur = 'all';
  const show = id => {
    cur = id;
    const t = q.value.trim().toLowerCase();
    for (const c of bar.children) c.classList.toggle('on', c.dataset.c === id);
    for (const s of body.children) {
      let n = 0;
      for (const d of s.querySelectorAll('.kind')) { const hit = !t || d.dataset.q.includes(t); d.style.display = hit ? '' : 'none'; n += hit; }
      s.style.display = (id === 'all' || s.dataset.c === id) && n ? '' : 'none';
    }
    empty.style.display = [...body.children].some(s => s.style.display !== 'none') ? 'none' : '';
  };
  const empty = document.createElement('div');
  empty.className = 'muted kempty';
  empty.textContent = 'ничего не нашлось';
  q.oninput = () => show(q.value.trim() ? 'all' : cur);
  q.onkeydown = e => {
    if (e.key !== 'Enter') return;
    const vis = [...body.querySelectorAll('.kind')].filter(d => d.style.display !== 'none' && d.parentElement.parentElement.style.display !== 'none');
    if (vis.length) vis[0].click();
  };
  for (const [id, title] of [['all', 'Все']].concat(cats.map(c => [c.id, c.title]))) {
    const b = document.createElement('span');
    b.className = 'chip';
    b.dataset.c = id;
    b.textContent = title;
    b.onclick = () => show(id);
    bar.append(b);
  }
  for (const c of cats) {
    const sec = document.createElement('div');
    sec.className = 'kcat';
    sec.dataset.c = c.id;
    sec.innerHTML = `<div class="kcap">// ${DW.esc(c.title.toLowerCase())} <i>${c.kinds.length}</i></div>`;
    const g = document.createElement('div');
    g.className = 'kinds';
    for (const k of c.kinds) {
      const kk = K[k], d = document.createElement('div');
      d.className = 'kind';
      d.style.setProperty('--i', n++);
      const nw = NEW_KINDS.includes(k) && !seenKinds().includes(k);
      d.dataset.q = (kk.title + ' ' + (KIND_DESC[k] || '') + ' ' + k + ' ' + c.title).toLowerCase();
      d.innerHTML = `<div class="g">${kindIcon(k)}</div><div><b>${DW.esc(kk.title)}${nw ? ' <em class="knew">новое</em>' : ''}</b>` +
        `<span>${DW.esc(KIND_DESC[k] || '')}</span></div>`;
      d.onclick = () => { markSeen(k); configNew(k); };
      g.append(d);
    }
    sec.append(g);
    body.append(sec);
  }
  dlgBox.append(q, bar, body, empty);
  show('all');
  dlg.classList.remove('hidden');
  setTimeout(() => q.focus(), 50);
}
/** Шаг 2: новый виджет до добавления — стиль, расцветка, размер и все параметры, с живым предпросмотром. */
function configNew(kind) {
  const w = newWidget(kind);
  fixSize(w);
  const draw = () => {
    killTiles();
    const top = dlgBox.scrollTop;
    dlgBox.innerHTML = '';
    dlgBox.append(dlgHead('> ' + K[kind].title + ': настройка', openAdd));
    const E = document.createElement('div');
    E.className = 'add-ed';
    const foot = document.createElement('div');
    foot.className = 'add-foot';
    const ok = document.createElement('button');
    ok.className = 'btn blue';
    ok.textContent = '+ Добавить на стол';
    ok.onclick = () => { closeDlg(); placeWidget(w); };
    const back = document.createElement('button');
    back.className = 'btn';
    back.textContent = 'Отмена';
    back.onclick = closeDlg;
    foot.append(back, ok);
    dlgBox.append(E, foot);
    buildEditor(E, w, {draft: true, rerender: draw, save: () => {}});
    dlgBox.scrollTop = top;
  };
  draw();
}
$('#add').onclick = openAdd;
function freeSpot(c, r) {
  const {cols, rows} = grid();
  const fits = (gx, gy) => !cfg.widgets.some(w => gx < w.gx + w.size[0] && w.gx < gx + c && gy < w.gy + w.size[1] && w.gy < gy + r);
  for (let gx = cols - c; gx >= 0; gx--) for (let gy = 0; gy + r <= rows; gy++) if (fits(gx, gy)) return [gx, gy];
  return [0, 0];
}
function newWidget(kind, opt) {
  const st = Object.assign({}, cfg.default_style);
  const sk = DW.SKINS[cfg.skin];
  if (sk.kind_preset[kind]) st.preset = sk.kind_preset[kind];
  return {id: Math.random().toString(16).slice(2, 10), kind, gx: 0, gy: 0, size: K[kind].def.slice(), style: st,
          opt: Object.assign({}, opt)};
}
function addWidget(kind, opt) {
  const w = newWidget(kind, opt);
  fixSize(w);
  placeWidget(w);
}
function placeWidget(w) {
  [w.gx, w.gy] = freeSpot(...w.size);
  cfg.widgets.push(w);
  sel = w.id;
  save();
  render();
  toast('добавлено: ' + wname(w).toLowerCase() + ' — переставить можно в «Расставить на столе»');
}

// ------------------------------------------------------------------ редактор
function cellPx() { return grid().u; }
function sw(on, cb) {
  const s = document.createElement('span');
  s.className = 'sw' + (on ? ' on' : '');
  s.onclick = () => { s.classList.toggle('on'); cb(s.classList.contains('on')); };
  return s;
}
let tilePreviews = [];
function killTiles() { for (const p of tilePreviews) p.destroy(); tilePreviews = []; }
/** Обои под «жидким стеклом» в предпросмотре — там, где виджет стоит на рабочем столе. */
function glassCtx(w) {
  if (!desk || !desk.wall || !desk.wall.has || !desk.shot) return null;
  const G = grid(), p = DW.layout(cfg.widgets, G)[w.id] || {x: 0, y: 0};
  return {src: `/api/desk/wall?t=${desk.wall.sig || desk.shot}`, style: desk.wall.style,
          screen: [desk.screen[0] / (desk.scale || 1), desk.screen[1] / (desk.scale || 1)], x: p.x, y: p.y};
}
/** Плитка-предпросмотр: виджет w (копия) в настоящем размере, уменьшенный до ширины tw. */
function previewTile(w, tw, th, demo) {
  const u = cellPx(), W = w.size[0] * u, H = w.size[1] * u;
  const k = Math.min(tw / W, th / H);
  const box = document.createElement('div');
  box.className = 'tp';
  box.style.cssText = `width:${tw}px;height:${th}px`;
  const host = document.createElement('div');
  host.style.cssText = `position:relative;width:${W}px;height:${H}px;transform:scale(${k});transform-origin:0 0;` +
    `left:${(tw - W * k) / 2}px;top:${(th - H * k) / 2}px`;
  box.append(host);
  tilePreviews.push(DW.mount(host, w, {skin: cfg.skin, gap: grid().gap, width: W, height: H, demo, glass: glassCtx(w)}));
  return box;
}
/** Перетаскивание фото мышкой по предпросмотру и масштаб колёсиком; сохраняется в w.opt.px/py/zoom. */
function photoDrag(host, w, getPreview, onZoom) {
  host.classList.add('ph-drag');
  host.title = 'Тяни фото мышкой, колёсико — масштаб';
  const ph = () => { const p = getPreview(); return p && p.card.dwPhoto; };
  const k = () => host.getBoundingClientRect().width / host.offsetWidth || 1;   // предпросмотр уменьшен transform
  const store = () => { const P = ph(); if (!P) return; w.opt.px = +P.pos.px.toFixed(4); w.opt.py = +P.pos.py.toFixed(4);
    w.opt.zoom = +P.pos.zoom.toFixed(3); save(); };
  let drag = null;
  host.addEventListener('pointerdown', e => {
    const P = ph();
    if (!P || e.button !== 0 || e.target.closest('.pv-play')) return;
    e.preventDefault();
    host.setPointerCapture(e.pointerId);
    drag = {x: e.clientX, y: e.clientY, px: P.pos.px, py: P.pos.py};
    host.classList.add('on');
  });
  host.addEventListener('pointermove', e => {
    const P = ph();
    if (!drag || !P) return;
    const g = P.geo(), s = k();
    const fx = g.Wc - g.dw, fy = g.Hc - g.dh;          // «лишнее» фото по краям (отрицательное — фото больше карточки)
    if (Math.abs(fx) > 0.5) P.pos.px = Math.min(1, Math.max(0, drag.px + (e.clientX - drag.x) / s / fx));
    if (Math.abs(fy) > 0.5) P.pos.py = Math.min(1, Math.max(0, drag.py + (e.clientY - drag.y) / s / fy));
    P.place();
  });
  const end = () => { if (drag) { drag = null; host.classList.remove('on'); store(); } };
  host.addEventListener('pointerup', end);
  host.addEventListener('pointercancel', end);
  host.addEventListener('wheel', e => {
    const P = ph();
    if (!P) return;
    e.preventDefault();
    P.pos.zoom = Math.min(5, Math.max(1, P.pos.zoom * Math.pow(1.1, -e.deltaY / 100)));
    P.place();
    onZoom(P.pos.zoom);
    clearTimeout(host._zj);
    host._zj = setTimeout(store, 250);
  }, {passive: false});
}
/** Фото меньше по размеру перед загрузкой: длинная сторона до 2048 px, WEBP (прозрачность сохраняется). GIF — как есть. */
function shrinkImage(file) {
  return new Promise((res, rej) => {
    if (file.type === 'image/gif' && file.size <= 8 * 1024 * 1024) return res(file);
    const url = URL.createObjectURL(file), im = new Image();
    im.onload = () => {
      const k = Math.min(1, 2048 / Math.max(im.naturalWidth, im.naturalHeight));
      const cv = document.createElement('canvas');
      cv.width = Math.max(1, Math.round(im.naturalWidth * k));
      cv.height = Math.max(1, Math.round(im.naturalHeight * k));
      cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
      URL.revokeObjectURL(url);
      cv.toBlob(b => b ? res(b) : rej(new Error('не удалось сжать')), 'image/webp', 0.9);
    };
    im.onerror = () => { URL.revokeObjectURL(url); rej(new Error('это не картинка')); };
    im.src = url;
  });
}
/** Выбор фото (файл или перетаскивание файла), масштаб, «по центру», «убрать». */
/** Выбор приложений для «Папки»: список присылает программа на ПК (/api/desk/apps). Сверху — выбранные (тянуть,
    чтобы поменять порядок; × — убрать), ниже — поиск и все приложения ПК. */
function appsPicker(w, done) {
  const wrap = document.createElement('div');
  wrap.className = 'apps-pick';
  const sel = () => (Array.isArray(w.opt.apps) ? w.opt.apps : (w.opt.apps = []));
  const icon = a => a.ic ? `<img src="/api/appicon/${DW.esc(a.ic)}.png" alt="" draggable="false">`
    : `<i>${DW.esc((a.name || '?').slice(0, 1).toUpperCase())}</i>`;
  const chosen = document.createElement('div');
  chosen.className = 'ap-chosen';
  const bar = document.createElement('div');
  bar.className = 'ap-bar';
  const q = document.createElement('input');
  q.placeholder = 'поиск приложения…';
  const refresh = document.createElement('button');
  refresh.className = 'btn small';
  refresh.textContent = 'Обновить с ПК';
  const note = document.createElement('span');
  note.className = 'ap-note';
  bar.append(q, refresh, note);
  const list = document.createElement('div');
  list.className = 'ap-list';
  wrap.append(chosen, bar, list);
  let all = [], at = 0, drag = -1;

  const drawChosen = () => {
    chosen.innerHTML = '';
    const s = sel();
    if (!s.length) chosen.innerHTML = '<span class="ap-hint">папка пуста — нажми на приложения ниже</span>';
    s.forEach((a, i) => {
      const c = document.createElement('div');
      c.className = 'ap-chip';
      c.draggable = true;
      c.title = 'тяни, чтобы поменять порядок';
      c.innerHTML = icon(a) + `<span>${DW.esc(a.name)}</span><b title="убрать">×</b>`;
      c.querySelector('b').onclick = () => { s.splice(i, 1); upd(); };
      c.ondragstart = e => { drag = i; c.classList.add('drag'); e.dataTransfer.effectAllowed = 'move'; };
      c.ondragend = () => { drag = -1; c.classList.remove('drag'); };
      c.ondragover = e => { if (drag >= 0) { e.preventDefault(); c.classList.add('over'); } };
      c.ondragleave = () => c.classList.remove('over');
      c.ondrop = e => {
        e.preventDefault();
        if (drag < 0 || drag === i) return;
        const [m] = s.splice(drag, 1);
        s.splice(i, 0, m);
        drag = -1;
        upd();
      };
      chosen.append(c);
    });
  };
  const drawList = () => {
    list.innerHTML = '';
    if (!all.length) {
      list.innerHTML = '<div class="ap-empty">Список приложений ещё не пришёл с ПК. Запусти программу DeskWidgets на ' +
        'компьютере — она пришлёт его сама (≈20 секунд).</div>';
      return;
    }
    const words = q.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const ids = new Set(sel().map(a => a.id));
    let n = 0;
    for (const a of all) {
      const low = a.name.toLowerCase();
      if (words.some(x => !low.includes(x))) continue;
      const t = document.createElement('div');
      t.className = 'ap-app' + (ids.has(a.id) ? ' on' : '');
      t.title = a.name;
      t.innerHTML = icon(a) + `<span>${DW.esc(a.name)}</span>`;
      t.onclick = () => {
        const s = sel(), i = s.findIndex(x => x.id === a.id);
        if (i >= 0) s.splice(i, 1);
        else s.push({id: a.id, name: a.name, ic: a.ic});
        upd();
      };
      list.append(t);
      n++;
    }
    if (!n) list.innerHTML = '<div class="ap-empty">ничего не нашлось</div>';
  };
  const upd = () => { drawChosen(); drawList(); done(); };
  const ago = () => {
    if (!at) return 'список ещё не приходил';
    const m = Math.round((Date.now() / 1000 - at) / 60);
    return 'с ПК: ' + all.length + ' прил. · ' + (m < 1 ? 'только что' : m < 60 ? m + ' мин назад' : Math.round(m / 60) + ' ч назад');
  };
  const load = async () => {
    try {
      const d = await api('/api/desk/apps');
      all = (d.apps || []).slice().sort((a, b) => a.name.localeCompare(b.name, 'ru'));
      at = d.at || 0;
      // иконки и названия выбранных — свежие с ПК (значок мог обновиться)
      const by = new Map(all.map(a => [a.id, a]));
      let fresh = false;
      for (const a of sel()) {
        const b = by.get(a.id);
        if (b && (b.ic !== a.ic || b.name !== a.name)) { a.ic = b.ic; a.name = b.name; fresh = true; }
      }
      note.textContent = ago();
      drawChosen();
      drawList();
      if (fresh) done();
    } catch (e) { note.textContent = 'не загрузилось: ' + e.message; }
  };
  // попросить программу прислать список заново и подождать его (программа спрашивает сайт раз в 2 с)
  let asking = false;
  const ask = async manual => {
    if (asking) return;
    asking = true;
    refresh.disabled = true;
    const was = at;
    note.textContent = 'жду список с ПК…';
    try {
      await api('/api/desk/request', {method: 'POST'});
      for (let i = 0; i < 20 && at === was; i++) {
        await new Promise(r => setTimeout(r, 2500));
        await load();
      }
      if (at === was) {
        note.textContent = ago();
        if (manual) toast(was ? 'список с ПК и так свежий (обновляется не чаще раза в 10 минут)' : 'ПК не ответил — программа запущена?', !was);
      } else if (manual) toast('список приложений обновлён');
    } catch (e) { toast('не получилось: ' + e.message, true); }
    asking = false;
    refresh.disabled = false;
  };
  refresh.onclick = () => ask(true);
  q.oninput = drawList;
  drawChosen();
  load().then(() => { if (Date.now() / 1000 - at > 600) ask(false); });
  return wrap;
}

/** Картинки устройств для виджета «Устройства»: по имени устройства — ссылка из интернета или загруженный файл.
    Список устройств — /api/devices (пишет программа, пока их опрашивает; {t:'devices'} просит опросить сейчас). */
let realDevs = [];          // устройства ПК (последний опрос программы) — для предпросмотра «Устройств»
fetch('/api/devices').then(r => r.json()).then(j => { realDevs = j.devs || []; }).catch(() => {});
function devImgsPicker(w, done) {
  const box = document.createElement('div');
  box.className = 'dvp';
  const set = (name, v) => {
    const m = Object.assign({}, w.opt.imgs || {});
    if (v) m[name] = v; else delete m[name];
    w.opt.imgs = m;
    done();
    draw(last);
  };
  let last = [];
  const draw = devs => {
    last = devs;
    box.innerHTML = '';
    if (!devs.length) {
      box.innerHTML = '<span class="muted">ищу устройства… (их видит программа, пока виджет стоит на столе)</span>';
      return;
    }
    for (const d of devs) {
      const own = (w.opt.imgs || {})[d.name] || '', src = own || (d.img ? `/api/devimg/${d.img}.png` : '');
      const r = document.createElement('div');
      r.className = 'dvp-r';
      r.innerHTML = `<span class="dvp-i">${src ? `<img src="${DW.esc(src)}" alt="">` : '·'}</span>` +
        `<b title="${DW.esc(d.name)}">${DW.esc(d.name)}</b>`;
      const url = document.createElement('input');
      url.placeholder = own ? '' : d.img ? 'картинка из G HUB · ссылка — заменить' : 'ссылка на картинку https://…';
      url.value = own.startsWith('/api/pic/') ? '' : own;
      if (own.startsWith('/api/pic/')) url.placeholder = 'загружен файл';
      url.spellcheck = false;
      url.onchange = () => {
        const v = url.value.trim();
        if (v && !/^https?:\/\/\S+$/i.test(v)) return toast('нужна ссылка https://…', true);
        set(d.name, v);
      };
      const find = document.createElement('button');
      find.className = 'btn small';
      find.textContent = 'найти';
      find.title = 'Открыть поиск картинок в браузере: правый щелчок по картинке → «Копировать адрес изображения» → вставь сюда';
      find.onclick = () => {
        if (shell) shell.postMessage({t: 'imgsearch', q: d.name});
        else window.open('https://www.google.com/search?tbm=isch&q=' + encodeURIComponent(d.name + ' png'), '_blank');
        toast('скопируй адрес картинки и вставь в поле');
      };
      const file = document.createElement('input');
      Object.assign(file, {type: 'file', accept: 'image/*', hidden: true});
      const up = document.createElement('button');
      up.className = 'btn small';
      up.textContent = 'файл…';
      up.onclick = () => file.click();
      file.onchange = async () => {
        const f = file.files[0];
        if (!f || !/^image\//.test(f.type)) return toast('нужна картинка', true);
        try {
          const blob = await shrinkImage(f);
          const res = await fetch('/api/pic', {method: 'POST', body: blob});
          const j = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(j.error || res.statusText);
          set(d.name, '/api/pic/' + j.key);
        } catch (e) { toast('не загрузилось: ' + e.message, true); }
      };
      r.append(url, find, up, file);
      if (own) {
        const x = document.createElement('button');
        x.className = 'btn small';
        x.textContent = '×';
        x.title = d.img ? 'Вернуть картинку из G HUB' : 'Убрать картинку';
        x.onclick = () => set(d.name, '');
        r.append(x);
      }
      box.append(r);
    }
  };
  const load = async () => {
    const j = await fetch('/api/devices').then(r => r.json()).catch(() => ({devs: []}));
    const fresh = (j.devs || []).length && !realDevs.length;
    realDevs = j.devs || realDevs;
    draw(j.devs || []);
    if (fresh) done();          // предпросмотр — уже с настоящими устройствами
    return j;
  };
  load().then(j => {
    if (Date.now() / 1000 - (j.t || 0) > 60 && shell) {      // список старый — попросить программу опросить сейчас
      shell.postMessage({t: 'devices'});
      setTimeout(load, 2500); setTimeout(load, 7000);
    }
  });
  return box;
}
function photoPicker(w, done, getPreview) {
  const wrap = document.createElement('div');
  wrap.className = 'photo-pick';
  const file = document.createElement('input');
  Object.assign(file, {type: 'file', accept: 'image/*', hidden: true});
  const pick = document.createElement('button');
  pick.className = 'btn small blue';
  pick.textContent = w.opt.pic ? 'Заменить фото…' : 'Выбрать фото…';
  pick.onclick = () => file.click();
  const upload = async f => {
    if (!f || !/^image\//.test(f.type)) return toast('нужна картинка', true);
    pick.disabled = true;
    pick.textContent = 'загрузка…';
    try {
      const blob = await shrinkImage(f);
      const r = await fetch('/api/pic', {method: 'POST', body: blob});
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || r.statusText);
      Object.assign(w.opt, {pic: d.key, px: 0.5, py: 0.5, zoom: 1});
      toast('фото загружено — тяни его мышкой на предпросмотре');
      done();
    } catch (e) {
      toast('не загрузилось: ' + e.message, true);
      pick.disabled = false;
      pick.textContent = 'Выбрать фото…';
    }
  };
  file.onchange = () => upload(file.files[0]);
  wrap.addEventListener('dragover', e => { e.preventDefault(); wrap.classList.add('over'); });
  wrap.addEventListener('dragleave', () => wrap.classList.remove('over'));
  wrap.addEventListener('drop', e => { e.preventDefault(); wrap.classList.remove('over'); upload(e.dataTransfer.files[0]); });
  wrap.append(file, pick);
  let setZoom = () => {};
  if (w.opt.pic) {
    const z = document.createElement('div');
    z.className = 'rangev';
    const i = document.createElement('input');
    Object.assign(i, {type: 'range', min: 100, max: 500, value: Math.round((w.opt.zoom || 1) * 100)});
    const b = document.createElement('b');
    const show = () => { b.textContent = '×' + (i.value / 100).toFixed(1); };
    show();
    i.oninput = () => {
      show();
      const P = getPreview() && getPreview().card.dwPhoto;
      if (P) { P.pos.zoom = i.value / 100; P.place(); }
    };
    i.onchange = () => { w.opt.zoom = i.value / 100; save(); };
    z.append(i, b);
    setZoom = v => { i.value = Math.round(v * 100); show(); };
    const center = document.createElement('button');
    center.className = 'btn small';
    center.textContent = 'По центру';
    center.onclick = () => { Object.assign(w.opt, {px: 0.5, py: 0.5, zoom: 1}); done(); };
    const del = document.createElement('button');
    del.className = 'btn small';
    del.textContent = 'Убрать';
    del.onclick = () => { delete w.opt.pic; done(); };
    wrap.append(center, del, z);
    wrap.insertAdjacentHTML('beforeend', '<small class="muted full-row">тяни фото мышкой на предпросмотре, колёсико — масштаб; можно перетащить файл сюда</small>');
  } else wrap.insertAdjacentHTML('beforeend', '<small class="muted full-row">или перетащи файл сюда · JPG, PNG, WEBP, GIF</small>');
  return {el: wrap, setZoom};
}
function fixSize(w) {
  const sizes = DW.sizesFor(w, cfg.skin);
  if (!sizes.some(s => s[0] === w.size[0] && s[1] === w.size[1])) w.size = DW.nearestSize(sizes, w.size).slice();
}
function renderEditor() {
  const E = $('#editor');
  if (preview) { preview.destroy(); preview = null; }
  killTiles();
  E.innerHTML = '';
  const w = cfg.widgets.find(x => x.id === sel);
  const head = $('#ed-head'), acts = $('#ed-actions');
  head.innerHTML = ''; acts.innerHTML = '';
  if (w) {
    head.innerHTML = `<div class="g">${kindIcon(w.kind)}</div><div class="tt"><b>${DW.esc(wname(w))}</b>` +
      `<span>${DW.esc(widgetSub(w))}</span></div><span class="pill">${w.size[0]}×${w.size[1]}</span>`;
  }
  if (!w) {
    E.innerHTML = '<div class="empty"><p class="muted">На столе пока нет виджетов.</p><button class="btn blue">+ Добавить виджет</button></div>';
    E.querySelector('button').onclick = openAdd;
    return;
  }
  buildEditor(E, w, {acts, rerender: renderEditor, save: () => { save(); renderList(); }});
}
/** Настройки виджета w в контейнере E: предпросмотр, стиль, размер, параметры, оформление.
 *  ed.draft — новый виджет в окне добавления (его ещё нет на столе): без «всем виджетам» и «Удалить». */
function buildEditor(E, w, ed) {
  const changed = (full) => { ed.save(); if (full) ed.rerender(); else drawPreview(); };

  // предпросмотр в настоящем размере (уменьшается, если не влезает) + проигрывание анимаций
  const pv = document.createElement('div');
  pv.className = 'pv';
  const host = document.createElement('div');
  host.className = 'pv-host';
  const play = document.createElement('button');
  play.className = 'btn small pv-play';
  play.innerHTML = '&#9654; Анимации';
  play.title = 'Проиграть все движения виджета: ход времени, смена данных, переходы';
  let demo = false, demoJob = 0;
  play.onclick = () => {
    demo = !demo;
    clearTimeout(demoJob);
    play.innerHTML = demo ? '&#9632; Стоп' : '&#9654; Анимации';
    play.classList.toggle('blue', demo);
    drawPreview();
    if (demo) demoJob = setTimeout(() => demo && play.click(), 24000);
  };
  pv.append(host, play);
  E.append(pv);
  let zoomCtl = null;
  if (w.kind === 'photo') photoDrag(host, w, () => preview, k => { if (zoomCtl) zoomCtl(k); });
  function drawPreview() {
    if (preview) preview.destroy();
    const c = cellPx(), W = w.size[0] * c, H = w.size[1] * c;
    const k = Math.min(1.6, (pv.clientWidth - 44) / W, 320 / H);
    Object.assign(host.style, {width: W + 'px', height: H + 'px', transform: `scale(${k})`,
                               margin: `${-(H - H * k) / 2}px ${-(W - W * k) / 2}px`});
    host.innerHTML = '';
    preview = DW.mount(host, w, {skin: cfg.skin, gap: grid().gap, width: W, height: H, demo, glass: glassCtx(w),
      devs: w.kind === 'devices' && realDevs.length ? realDevs : undefined,
      onText: (id, v) => { w.text = v; ed.save(); }});
  }

  if (!ed.draft) {                // на столе: «не скрывать» (режим «Скрыть виджеты» в трее) и замок для редактора стола
    const cd = card('// на столе');
    const f = document.createElement('div');
    f.className = 'form';
    addRow(f, 'Не скрывать', sw(!!w.nohide, on => { if (on) w.nohide = true; else delete w.nohide; changed(); }));
    addRow(f, 'Закрепить', sw(!!w.lock, on => { if (on) w.lock = true; else delete w.lock; changed(); }));
    cd.append(f);
    cd.insertAdjacentHTML('beforeend', '<small class="muted">«Не скрывать» — виджет остаётся на столе, даже когда в трее ' +
      'выбрано «Скрыть виджеты». «Закрепить» — в режиме расстановки его нельзя сдвинуть или удалить случайно.</small>');
    E.append(cd);
  }

  const mons = (shellState && shellState.mons) || [];
  if (mons.length > 1) {          // несколько мониторов: на каком стоит виджет
    const cm = card('// монитор');
    const tl = document.createElement('div');
    tl.className = 'monsel';
    const cur = mons.some(m => m.id === w.mon) ? w.mon : (mons.find(m => m.primary) || mons[0]).id;
    for (const m of mons) {
      const b = document.createElement('button');
      b.className = 'btn small' + (m.id === cur ? ' on' : '');
      b.textContent = '▣ ' + m.n + (m.primary ? ' · основной' : '');
      b.onclick = () => {
        if (m.id === cur) return;
        const pm = (mons.find(x => x.primary) || mons[0]).id, on = x => (mons.some(y => y.id === x.mon) ? x.mon : pm) === m.id;
        const others = cfg.widgets.filter(x => x.id !== w.id && on(x));
        const free = (gx, gy) => gx + w.size[0] <= m.cols && gy + w.size[1] <= m.rows &&
          !others.some(x => gx < x.gx + x.size[0] && x.gx < gx + w.size[0] && gy < x.gy + x.size[1] && x.gy < gy + w.size[1]);
        let spot = null;
        for (let gx = m.cols - w.size[0]; gx >= 0 && !spot; gx--) for (let gy = 0; gy + w.size[1] <= m.rows; gy++) if (free(gx, gy)) { spot = [gx, gy]; break; }
        [w.gx, w.gy] = spot || [0, 0];
        w.mon = m.id;
        changed(true);
      };
      tl.append(b);
    }
    cm.append(tl);
    E.append(cm);
  }

  if (w.kind !== 'photo') {      // у фото стилей нет — только скругление
    // стиль этого виджета: общий или свой (у стиля может быть свой набор виджетов)
    const cs = card('// стиль этого виджета');
    const stiles = document.createElement('div');
    stiles.className = 'tiles';
    const own = w.skin && DW.SKINS[w.skin] ? w.skin : '';
    for (const k of [''].concat(Object.keys(DW.SKINS))) {
      const t = document.createElement('div');
      t.className = 'tile' + (k === own ? ' on' : '');
      const tw = JSON.parse(JSON.stringify(w));
      tw.id = w.id + '_s' + (k || 'all');
      DW.setWidgetSkin(tw, k, cfg);
      t.append(previewTile(tw, 150, 84));
      const nm = k ? DW.SKINS[k].name : 'как у всех · ' + (DW.SKINS[cfg.skin] || {name: ''}).name;
      t.insertAdjacentHTML('beforeend', `<span>${DW.esc(nm)}</span>`);
      t.title = k ? DW.SKINS[k].hint : 'общий стиль из «Оформления» — меняется вместе со всеми';
      t.onclick = () => {
        if (k === own) return;
        const before = w.size.join();
        DW.setWidgetSkin(w, k, cfg);
        toast('стиль виджета: ' + nm + (w.size.join() !== before ? ' · размер ' + w.size.join('×') : ''));
        changed(true);
      };
      stiles.append(t);
    }
    cs.append(stiles);
    E.append(cs);
  }

  // размер
  const c1 = card('// ' + wname(w).toLowerCase() + ' · размер');
  const chips = document.createElement('div');
  chips.className = 'chips';
  const sizes = DW.sizesFor(w, cfg.skin);
  if (sizes.length > 30) {      // «Фото» — любой размер до 9×9: выбор по сетке, как таблица в редакторе текста
    const N = Math.max(...sizes.map(z => z[0])), M = Math.max(...sizes.map(z => z[1]));
    const gp = document.createElement('div'), lab = document.createElement('b');
    gp.className = 'szgrid';
    gp.style.gridTemplateColumns = `repeat(${N}, 22px)`;
    const mark = (c, r) => gp.querySelectorAll('i').forEach(x => x.classList.toggle('on', +x.dataset.c <= c && +x.dataset.r <= r));
    for (let r = 1; r <= M; r++) for (let c = 1; c <= N; c++) {
      const x = document.createElement('i');
      x.dataset.c = c; x.dataset.r = r;
      x.onmouseenter = () => { mark(c, r); lab.textContent = c + '×' + r; };
      x.onclick = () => { w.size = [c, r]; changed(true); };
      gp.append(x);
    }
    gp.onmouseleave = () => { mark(...w.size); lab.textContent = w.size[0] + '×' + w.size[1]; };
    gp.onmouseleave();
    chips.append(gp, lab);
  } else for (const sz of sizes) {
    const b = document.createElement('span');
    b.className = 'chip' + (sz[0] === w.size[0] && sz[1] === w.size[1] ? ' on' : '');
    b.textContent = sz[0] + '×' + sz[1];
    b.onclick = () => { w.size = sz.slice(); changed(true); };
    chips.append(b);
  }
  c1.append(chips);
  E.append(c1);

  // параметры вида; «визуальные» — плитками с предпросмотром

  const opts = DW.optionsFor(w.kind, DW.skinOf(w, cfg.skin));
  if (opts.length) {
    const c2 = card('// параметры');
    const f = document.createElement('div');
    f.className = 'form';
    for (const o of opts) {
      const [type, key, label, , choices] = o, val = DW.opt(w, key, cfg.skin);
      if (isTiles(w.kind, o)) {
        const l = document.createElement('label');
        l.className = 'full';
        l.textContent = label;
        const tiles = document.createElement('div');
        tiles.className = 'tiles';
        for (const [v, n] of choices) {
          const t = document.createElement('div');
          t.className = 'tile' + (String(v) === String(val) ? ' on' : '');
          const tw = Object.assign({}, w, {id: w.id + '_t' + v, opt: Object.assign({}, w.opt, {[key]: v}), text: w.text});
          fixSize(tw);
          t.append(previewTile(tw, 150, 84));
          t.insertAdjacentHTML('beforeend', `<span>${DW.esc(n)}</span>`);
          t.onclick = () => {
            w.opt[key] = v;
            const before = w.size.join();
            fixSize(w);
            if (w.size.join() !== before) toast('размер подогнан: ' + w.size.join('×'));
            changed(true);
          };
          tiles.append(t);
        }
        f.append(l);
        tiles.classList.add('full');
        f.append(tiles);
        continue;
      }
      const l = document.createElement('label');
      l.textContent = label;
      let ctl;
      if (type === 'check') ctl = sw(!!val, v => { w.opt[key] = v; changed(); });
      else if (type === 'choice') {
        ctl = document.createElement('select');
        for (const [v, n] of choices) ctl.add(new Option(n, v, false, String(v) === String(val)));
        ctl.onchange = () => { w.opt[key] = ctl.value; fixSize(w); changed(true); };
      } else if (type === 'place') ctl = placePicker(w, () => changed(true));
      else if (type === 'apps') ctl = appsPicker(w, () => changed());
      else if (type === 'alarms') ctl = alarmsPicker(w, () => changed());
      else if (type === 'games') ctl = gamesPicker(w, () => changed());
      else if (type === 'devimgs') ctl = devImgsPicker(w, () => changed());
      else if (type === 'photo') {
        const P = photoPicker(w, () => changed(true), () => preview);
        ctl = P.el;
        zoomCtl = P.setZoom;
      }
      else {
        ctl = document.createElement('input');
        ctl.value = val == null ? '' : val;
        const apply = () => { if (w.opt[key] !== ctl.value) { w.opt[key] = ctl.value; changed(); } };
        ctl.onchange = apply;
        ctl.onkeydown = e => { if (e.key === 'Enter') apply(); };
      }
      const box = document.createElement('div');
      box.append(ctl);
      if (['photo', 'apps', 'alarms', 'games', 'devimgs'].includes(type)) { l.classList.add('full'); box.classList.add('full'); }
      f.append(l, box);
    }
    c2.append(f);
    E.append(c2);
  }

  if (!ed.draft) {
    const del = document.createElement('button');
    del.className = 'btn danger';
    del.onclick = () => delWidget(w);
    del.textContent = '✕  Удалить';
    ed.acts.append(del);
  }
  if (w.kind === 'photo') {         // у фото нет стилей и расцветок — только скругление углов
    const cr = card('// скругление');
    const f = document.createElement('div');
    f.className = 'form';
    addRow(f, 'Скругление углов', range(0, 100, w.style.radius, v => v ? v + ' px' : 'прямые', v => { w.style.radius = v; changed(); }));
    cr.append(f);
    E.append(cr);
    requestAnimationFrame(drawPreview);
    return;
  }

  // оформление: темы — плитками с этим же виджетом
  const st = w.style;
  const c3 = card('// оформление');
  const themes = document.createElement('div');
  themes.className = 'tiles';
  const pbar = sortBar('presets', [['all', 'все'], ['dark', 'тёмные'], ['light', 'светлые']],
    [['def', 'как есть'], ['name', 'по названию'], ['lum', 'по яркости']], () => ed.rerender());
  c3.append(pbar.el);
  const pl = Object.entries(DW.PRESETS).filter(([, p]) => !p.hidden &&
    (pbar.f === 'all' || (pbar.f === 'light') === (DW.lum(p.card) > 0.5)));
  if (pbar.s === 'name') pl.sort((a, b) => a[1].name.localeCompare(b[1].name, 'ru'));
  if (pbar.s === 'lum') pl.sort((a, b) => DW.lum(a[1].card) - DW.lum(b[1].card));
  for (const [k, p] of pl) {
    const t = document.createElement('div');
    t.className = 'tile' + (st.preset === k ? ' on' : '');
    const tw = Object.assign({}, w, {id: w.id + '_p' + k, style: Object.assign({}, st, {preset: k, colors: {}})});
    t.append(previewTile(tw, 150, 84));
    t.insertAdjacentHTML('beforeend', `<span>${DW.esc(p.name)}</span>`);
    t.onclick = () => { st.preset = k; st.colors = {}; changed(true); };
    themes.append(t);
  }
  c3.append(themes);
  const f3 = document.createElement('div');
  f3.className = 'form';
  f3.style.marginTop = '16px';
  const colors = document.createElement('div');
  colors.className = 'colors';
  const base = DW.PRESETS[st.preset] || DW.PRESETS.vibe;
  for (const [k, n] of DW.COLOR_KEYS) {
    const l = document.createElement('label');
    const i = document.createElement('input');
    i.type = 'color';
    i.value = (st.colors || {})[k] || base[k];
    i.oninput = () => { st.colors = Object.assign({}, st.colors, {[k]: i.value}); changed(); };
    l.append(i, n);
    colors.append(l);
  }
  const rst = document.createElement('button');
  rst.className = 'btn small';
  rst.textContent = 'Сбросить';
  rst.onclick = () => { st.colors = {}; changed(true); };
  colors.append(rst);
  addRow(f3, 'Свои цвета', colors);
  const font = document.createElement('select');
  for (const fnt of DW.FONT_CHOICES) font.add(new Option(fnt, fnt, false, fnt === st.font));
  font.onchange = () => { st.font = font.value; changed(); };
  addRow(f3, 'Шрифт', font);
  addRow(f3, 'Скругление', range(0, 40, st.radius, v => v + ' px', v => { st.radius = v; changed(); }));
  addRow(f3, 'Непрозрачность', range(30, 100, Math.round(st.opacity * 100), v => v + ' %', v => { st.opacity = v / 100; changed(); }));
  addRow(f3, 'Жидкое стекло', sw(!!st.glass || st.preset === 'glass', v => { st.glass = v; if (!v && st.preset === 'glass') st.preset = 'nothing'; changed(true); }));
  addRow(f3, 'Рамка и уголки', sw(st.frame !== false, v => { st.frame = v; changed(); }));
  addRow(f3, 'Прозрачный фон', sw(!!st.transparent, v => { st.transparent = v; changed(); }));
  c3.append(f3);
  const r3 = document.createElement('div');
  r3.className = 'row';
  r3.style.marginTop = '14px';
  const all = document.createElement('button');
  all.className = 'btn';
  all.textContent = 'Оформление — всем виджетам';
  all.onclick = () => {
    for (const x of cfg.widgets) if (x.kind !== 'photo') x.style = Object.assign({}, st, {colors: Object.assign({}, st.colors)});
    cfg.default_style = Object.assign({}, st);
    changed(true);
    toast('оформление применено ко всем');
  };
  r3.append(all);
  if (!ed.draft) c3.append(r3);
  E.append(c3);
  requestAnimationFrame(drawPreview);
}
/** Место для прогноза погоды: поиск городов (Open-Meteo) и «моё местоположение». */
/** Будильники: время, дни недели (ничего не выбрано — каждый день), подпись, вкл/выкл. Звонит программа на ПК. */
function alarmsPicker(w, done) {
  const wrap = document.createElement('div');
  wrap.className = 'al-pick';
  const list = () => (Array.isArray(w.opt.alarms) ? w.opt.alarms : (w.opt.alarms = []));
  const DN = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
  const draw = () => {
    wrap.innerHTML = '';
    list().forEach((a, i) => {
      const r = document.createElement('div');
      r.className = 'alp-r' + (a.on === false ? ' off' : '');
      const t = document.createElement('input');
      t.type = 'time'; t.value = a.t || '07:00';
      t.onchange = () => { a.t = t.value || '07:00'; done(); };
      const days = document.createElement('div');
      days.className = 'alp-d';
      DN.forEach((n, d) => {
        const b = document.createElement('button');
        const on = Array.isArray(a.days) && a.days.includes(d);
        b.className = 'alp-day' + (on ? ' on' : '') + (d > 4 ? ' we' : '');
        b.textContent = n;
        b.title = 'ничего не выбрано — каждый день';
        b.onclick = () => {
          const s = new Set(a.days || []);
          s.has(d) ? s.delete(d) : s.add(d);
          a.days = [...s].sort();
          draw(); done();
        };
        days.append(b);
      });
      const lab = document.createElement('input');
      lab.placeholder = 'подпись (по желанию)'; lab.value = a.label || ''; lab.maxLength = 40;
      lab.onchange = () => { a.label = lab.value.trim(); done(); };
      const x = document.createElement('button');
      x.className = 'btn small'; x.textContent = '×'; x.title = 'удалить будильник';
      x.onclick = () => { list().splice(i, 1); draw(); done(); };
      r.append(sw(a.on !== false, v => { a.on = v; r.classList.toggle('off', !v); done(); }), t, days, lab, x);
      wrap.append(r);
    });
    const add = document.createElement('button');
    add.className = 'btn small';
    add.textContent = '+ Будильник';
    add.onclick = () => {
      list().push({id: Math.random().toString(16).slice(2, 8), t: '07:00', days: [0, 1, 2, 3, 4], on: true, label: ''});
      draw(); done();
    };
    const hint = document.createElement('span');
    hint.className = 'muted small';
    hint.textContent = list().length ? 'дни не выбраны — звонит каждый день; звонит программа, даже когда виджеты спят в игре' : 'будильников пока нет';
    const foot = document.createElement('div');
    foot.className = 'alp-f';
    foot.append(add, hint);
    wrap.append(foot);
  };
  draw();
  return wrap;
}
/** Игры для «Игр Steam»: выбранные сверху (тянуть — порядок), ниже все установленные. Ничего не выбрано — последние запущенные. */
function gamesPicker(w, done) {
  const wrap = document.createElement('div');
  wrap.className = 'apps-pick';
  const sel = () => (Array.isArray(w.opt.games) ? w.opt.games : (w.opt.games = []));
  const icon = id => `<img src="/api/gameimg/${encodeURIComponent(id)}/icon" alt="" draggable="false" onerror="this.replaceWith(Object.assign(document.createElement('i'),{textContent:'▶'}))">`;
  const chosen = document.createElement('div');
  chosen.className = 'ap-chosen';
  const q = document.createElement('input');
  q.placeholder = 'поиск игры…';
  const bar = document.createElement('div');
  bar.className = 'ap-bar';
  bar.append(q);
  const list = document.createElement('div');
  list.className = 'ap-list';
  wrap.append(chosen, bar, list);
  let all = [], drag = -1;
  const name = id => (all.find(g => g.id === id) || {}).name || 'игра ' + id;
  const drawChosen = () => {
    chosen.innerHTML = '';
    const s = sel();
    if (!s.length) chosen.innerHTML = '<span class="ap-hint">ничего не выбрано — показываются последние запущенные игры</span>';
    s.forEach((id, i) => {
      const c = document.createElement('div');
      c.className = 'ap-chip';
      c.draggable = true;
      c.innerHTML = icon(id) + `<span>${DW.esc(name(id))}</span><b title="убрать">×</b>`;
      c.querySelector('b').onclick = () => { s.splice(i, 1); upd(); };
      c.ondragstart = e => { drag = i; e.dataTransfer.effectAllowed = 'move'; };
      c.ondragend = () => { drag = -1; };
      c.ondragover = e => { if (drag >= 0) { e.preventDefault(); c.classList.add('over'); } };
      c.ondragleave = () => c.classList.remove('over');
      c.ondrop = e => { e.preventDefault(); if (drag < 0 || drag === i) return; const [m] = s.splice(drag, 1); s.splice(i, 0, m); drag = -1; upd(); };
      chosen.append(c);
    });
  };
  const drawList = () => {
    list.innerHTML = '';
    if (!all.length) { list.innerHTML = '<div class="ap-empty">Steam не найден или в нём нет установленных игр</div>'; return; }
    const words = q.value.trim().toLowerCase().split(/\s+/).filter(Boolean), ids = new Set(sel());
    for (const g of all) {
      if (words.some(x => !g.name.toLowerCase().includes(x))) continue;
      const t = document.createElement('div');
      t.className = 'ap-app' + (ids.has(g.id) ? ' on' : '');
      t.title = g.name;
      t.innerHTML = icon(g.id) + `<span>${DW.esc(g.name)}</span>`;
      t.onclick = () => { const s = sel(), i = s.indexOf(g.id); i >= 0 ? s.splice(i, 1) : s.push(g.id); upd(); };
      list.append(t);
    }
  };
  const upd = () => { drawChosen(); drawList(); done(); };
  q.oninput = drawList;
  drawChosen();
  list.innerHTML = '<div class="ap-empty">читаю библиотеку Steam…</div>';
  fetch('/api/games').then(r => r.ok ? r.json() : {games: []}).catch(() => ({games: []})).then(d => {
    all = (d.games || []).slice().sort((a, b) => a.name.localeCompare(b.name, 'ru'));
    drawChosen(); drawList();
  });
  return wrap;
}
function placePicker(w, done) {
  const wrap = document.createElement('div');
  wrap.className = 'place';
  const inp = document.createElement('input');
  inp.placeholder = 'город, посёлок, район…';
  inp.value = w.opt.place || w.opt.city || 'Киев';
  const geo = document.createElement('button');
  geo.className = 'btn small';
  geo.textContent = '⌖ Моё место';
  geo.title = 'Определить по геолокации браузера';
  const list = document.createElement('div');
  list.className = 'menu place-list';
  wrap.append(inp, geo, list);
  const pick = p => {
    Object.assign(w.opt, {city: p.name, place: p.label, lat: p.lat, lon: p.lon});
    list.classList.remove('on');
    toast('прогноз: ' + p.label);
    done();
  };
  let job, seq = 0;
  inp.oninput = () => {
    clearTimeout(job);
    job = setTimeout(async () => {
      const my = ++seq;
      const res = await DW.searchPlaces(inp.value).catch(() => []);
      if (my !== seq) return;
      list.innerHTML = '';
      for (const p of res) {
        const d = document.createElement('div');
        d.innerHTML = `${DW.esc(p.label)} <small class="muted">${p.lat.toFixed(2)}, ${p.lon.toFixed(2)}</small>`;
        d.onmousedown = e => { e.preventDefault(); pick(p); };
        list.append(d);
      }
      if (!res.length && inp.value.trim().length >= 2) list.innerHTML = '<div class="muted">ничего не найдено</div>';
      list.classList.toggle('on', !!list.children.length);
    }, 280);
  };
  inp.onblur = () => setTimeout(() => list.classList.remove('on'), 150);
  inp.onkeydown = e => { if (e.key === 'Enter' && list.firstChild && list.firstChild.onmousedown) list.firstChild.onmousedown(e); };
  geo.onclick = () => {
    if (!navigator.geolocation) return toast('браузер не даёт геолокацию', true);
    geo.textContent = '…';
    navigator.geolocation.getCurrentPosition(async pos => {
      const lat = +pos.coords.latitude.toFixed(4), lon = +pos.coords.longitude.toFixed(4);
      let name = 'Моё место';
      try {
        const r = await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=ru`).then(r => r.json());
        name = r.city || r.locality || name;
      } catch (e) {}
      geo.textContent = '⌖ Моё место';
      pick({name, label: name + ' (моё место)', lat, lon});
    }, () => { geo.textContent = '⌖ Моё место'; toast('нет доступа к геолокации', true); }, {timeout: 10000});
  };
  return wrap;
}
/** Полоска «фильтр-чипы + сортировка» над плитками; выбор запоминается (localStorage dw_sb_<key>). */
function sortBar(key, filters, sorts, onChange) {
  let st = {};
  try { st = JSON.parse(localStorage.getItem('dw_sb_' + key)) || {}; } catch (e) {}
  const f = filters.some(x => x[0] === st.f) ? st.f : filters[0][0], s = sorts.some(x => x[0] === st.s) ? st.s : sorts[0][0];
  const bar = document.createElement('div');
  bar.className = 'sbar2';
  const set = patch => { localStorage.setItem('dw_sb_' + key, JSON.stringify(Object.assign({f, s}, patch))); onChange(); };
  for (const [k, n] of filters) {
    const c = document.createElement('span');
    c.className = 'chip' + (k === f ? ' on' : '');
    c.textContent = n;
    c.onclick = () => set({f: k});
    bar.append(c);
  }
  const sel = document.createElement('select');
  for (const [k, n] of sorts) sel.add(new Option('↕ ' + n, k, false, k === s));
  sel.onchange = () => set({s: sel.value});
  bar.append(sel);
  return {el: bar, f, s};
}
function card(title) {
  const c = document.createElement('div');
  c.className = 'card';
  c.innerHTML = `<div class="cap">${DW.esc(title)}</div>`;
  return c;
}
function addRow(form, label, ctl) {
  const l = document.createElement('label');
  l.textContent = label;
  const box = document.createElement('div');
  box.append(ctl);
  form.append(l, box);
}
function range(min, max, val, fmt, cb) {
  const d = document.createElement('div');
  d.className = 'rangev';
  const i = document.createElement('input');
  Object.assign(i, {type: 'range', min, max, value: val});
  const b = document.createElement('b');
  b.textContent = fmt(val);
  i.oninput = () => { b.textContent = fmt(+i.value); };
  i.onchange = () => cb(+i.value);
  d.append(i, b);
  return d;
}

// ------------------------------------------------------------------ общие
const THEMES = {midnight: ['CMD', '#0c0c0c', '#151515', '#cccccc'], graphite: ['Графит', '#121214', '#1b1b1e', '#e0a458'],
  oled: ['OLED', '#000000', '#0c0c0c', '#ee6d75'], forest: ['Лес', '#0b100e', '#121a16', '#4fc48d'],
  light: ['Светлая', '#f3f4f7', '#ffffff', '#3b6fd8'], sand: ['Песок', '#f4efe7', '#fffaf3', '#c26a3a'],
  departure: ['Departure', '#000000', '#0a0a0a', '#ffffff', 'Departure Mono']};   // 5-й — свой шрифт темы
/** Тема окна: переменные CSS (data-theme), шапка окна программы перекрашивается под неё. */
function setTheme(k, store) {
  document.documentElement.dataset.theme = k;
  localStorage.setItem('dw_theme', k);
  if (store && cfg) { cfg.app_theme = k; save(); }
  if (shell) {
    const v = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
    shell.postMessage({t: 'theme', key: k, bar: v('--side'), fg: v('--text'), accent: v('--accent'), border: v('--border-2'),
                       hover: v('--pill-h'), bg: v('--bg')});
  }
}
/** Общий акцент для всех виджетов и «как в Windows» (светлая/тёмная тема и акцент системы). */
const ACCENTS = ['#d71921', '#ff6a00', '#ffb800', '#30d158', '#00c7be', '#0a84ff', '#5a86e0', '#bf5af2', '#ff2d55', '#f2f2f2'];
function renderAccent() {
  const A = $('#accents');
  if (!A) return;
  A.innerHTML = '';
  const cur = cfg.accent || '';
  const pick = v => { if (v) cfg.accent = v; else delete cfg.accent; save(); applyLook(); renderGeneral(); renderList(); renderEditor(); };
  const chip = (v, label, color) => {
    const c = document.createElement('span');
    c.className = 'acc' + (cur === v ? ' on' : '');
    c.title = label;
    c.innerHTML = color ? `<i style="background:${color}"></i>` : `<i class="none"></i>`;
    if (label && !color || v === 'system') c.insertAdjacentHTML('beforeend', `<b>${DW.esc(label)}</b>`);
    c.onclick = () => pick(v);
    A.append(c);
  };
  chip('', 'как у стиля');
  chip('system', 'как в Windows', sysLook.accent || '#5a86e0');
  for (const c of ACCENTS) chip(c, c, c);
  const own = document.createElement('label');
  own.className = 'acc' + (cur && cur !== 'system' && !ACCENTS.includes(cur) ? ' on' : '');
  own.title = 'свой цвет';
  const inp = document.createElement('input');
  inp.type = 'color';
  inp.value = /^#[0-9a-f]{6}$/i.test(cur) ? cur : '#d71921';
  inp.onchange = () => pick(inp.value);
  own.append(inp, Object.assign(document.createElement('b'), {textContent: 'свой'}));
  A.append(own);
  const F = $('#follow-sw');
  F.innerHTML = '';
  F.append(sw(!!cfg.follow_system, on => { cfg.follow_system = on; save(); applyLook(); renderGeneral(); renderEditor(); }));
  $('#follow-info').textContent = shell ? 'сейчас в Windows: ' + (sysLook.light ? 'светлая' : 'тёмная') + ' тема' +
    (sysLook.accent ? ', акцент ' + sysLook.accent : '') : 'в браузере — по системной теме браузера';
}
function renderGeneral() {
  if (!cfg) return;
  const TH = $('#themes');
  TH.innerHTML = '';
  const cur = document.documentElement.dataset.theme;
  for (const [k, [name, bg, card, acc, font]] of Object.entries(THEMES)) {
    const d = document.createElement('div');
    d.className = 'theme' + (cur === k ? ' on' : '');
    d.innerHTML = `<div class="tv" style="background:${bg}"><i style="background:${card};width:34%"></i>` +
      `<i style="flex:1;background:${card};border-top:4px solid ${acc}"></i></div><span${font ? ` style="font-family:'${font}'"` : ''}>${name}</span>`;
    d.onclick = () => { setTheme(k, true); renderGeneral(); };
    TH.append(d);
  }
  const st = shellState || {};
  if (st.data) $('#data-path').textContent = st.data;
  const asw = $('#auto-sw');
  asw.innerHTML = '';
  asw.append(sw(!!st.autostart, on => { shell.postMessage({t: 'autostart', on}); st.autostart = on; }));
  const gsw = $('#game-sw');
  gsw.innerHTML = '';
  gsw.append(sw(cfg.game_mode !== false, on => { cfg.game_mode = on; save(); gameState(); }));
  gameState();
  const un = $('#unit');
  un.value = cfg.unit || DW.UNIT;
  $('#unit-v').textContent = un.value + ' px';
  un.oninput = () => { cfg.unit = +un.value; $('#unit-v').textContent = un.value + ' px'; save(); };
  un.onchange = () => { renderList(); renderEditor(); };
  const fsw = $('#snap-sw');
  fsw.innerHTML = '';
  fsw.append(sw(!!cfg.grid_snap, on => { cfg.grid_snap = on; save(); renderList(); renderEditor(); }));
  renderAccent();
  for (const p of skinPreviews) p.destroy();
  skinPreviews = [];
  const S = $('#skins');
  S.innerHTML = '';
  const sb = sortBar('skins', [['all', 'все'], ['set', 'свой набор виджетов'], ['mono', 'консольные'], ['dots', 'точечные'],
    ['round', 'скруглённые']], [['def', 'как есть'], ['name', 'по названию'], ['cur', 'выбранный первым']],
    () => renderGeneral());
  $('#skins-bar').innerHTML = '';
  $('#skins-bar').append(sb.el);
  let sl = Object.entries(DW.SKINS).filter(([k, sk]) => sb.f === 'all' || (sb.f === 'set' ? !!DW.SETS[k] : (sk.tags || []).includes(sb.f)));
  if (sb.s === 'name') sl.sort((a, b) => a[1].name.localeCompare(b[1].name, 'ru'));
  if (sb.s === 'cur') sl.sort((a, b) => (b[0] === cfg.skin) - (a[0] === cfg.skin));
  if (!sl.length) S.innerHTML = '<p class="muted">нет стилей с таким признаком</p>';
  for (const [k, sk] of sl) {
    const d = document.createElement('div');
    d.className = 'skin' + (cfg.skin === k ? ' on' : '');
    d.innerHTML = `<div class="sp"><div style="width:200px;height:100px"></div></div><div class="st"><b>${DW.esc(sk.name)}` +
      `${DW.SETS[k] ? ' <i class="set">[набор]</i>' : ''}</b><span>${DW.esc(sk.hint)}</span></div>`;
    d.onclick = () => {
      if (cfg.skin === k) return;
      DW.setSkin(cfg, k);
      save();
      render();
      toast('стиль: ' + sk.name);
    };
    S.append(d);
    const st = DW.applySkinStyle(k);
    const w = {id: 'pv' + k, kind: 'clock', size: [4, 2], style: st, opt: {seconds: false}};
    skinPreviews.push(DW.mount(d.querySelector('.sp > div'), w, {skin: k, gap: 3, width: 200, height: 100, glass: glassCtx(w)}));
  }
  if (desk && local) {
    $('#desk-info').textContent = `Экран ${desk.screen[0]}×${desk.screen[1]}, сетка ${grid().cols}×${grid().rows} ячеек, ` +
      `масштаб ${Math.round((desk.scale || 1) * 100)} %. Интернет нужен только для погоды.`;
  } else if (desk) {
    const ago = Math.round((Date.now() / 1000 - (desk.seen || 0)) / 60);
    $('#desk-info').textContent = `ПК подключён: экран ${desk.screen[0]}×${desk.screen[1]}, сетка значков ` +
      `${desk.grid.cw}×${desk.grid.ch} px, масштаб ${Math.round((desk.scale || 1) * 100)} %. ` +
      `Последняя связь: ${ago < 1 ? 'только что' : ago < 120 ? ago + ' мин назад' : Math.round(ago / 60) + ' ч назад'}.`;
  }
}
if (shell) {
  $('#rebuild').onclick = () => { shell.postMessage({t: 'rebuild'}); toast('виджеты перезапускаются'); };
  $('#quit').onclick = () => { if (confirm('Закрыть программу? Виджеты пропадут со стола до следующего запуска.')) shell.postMessage({t: 'quit'}); };
  $('#open-data').onclick = () => shell.postMessage({t: 'open_data'});
}
$('#pw-btn').onclick = async () => {
  try {
    await api('/api/password', {method: 'POST', body: {old: $('#pw-old').value, new: $('#pw-new').value}});
    $('#pw-old').value = $('#pw-new').value = '';
    toast('пароль изменён');
  } catch (e) { toast(e.message, true); }
};
addEventListener('resize', () => { if (cfg) renderEditor(); });

boot();

// ------------------------------------------------------------------ своё меню по правой кнопке
// Вместо меню браузера (Назад/Обновить/Проверить): то, что про виджет под курсором, переходы и программа.
// В полях ввода остаётся обычное меню (вырезать/вставить).
const cmenu = document.createElement('div');
cmenu.id = 'cmenu';
cmenu.className = 'hidden';
document.body.append(cmenu);
function closeMenu() { cmenu.classList.add('hidden'); cmenu.innerHTML = ''; }
function delWidget(w) {
  if (cfg.widgets.length <= 1) return toast('это последний виджет', true);
  if (!confirm('Удалить «' + wname(w) + '»?')) return;
  cfg.widgets = cfg.widgets.filter(x => x !== w);
  if (sel === w.id) sel = cfg.widgets[0].id;
  save(); render();
}
function dupWidget(w) {
  const c = JSON.parse(JSON.stringify(w));
  c.id = Math.random().toString(16).slice(2, 10);
  [c.gx, c.gy] = freeSpot(...c.size);
  cfg.widgets.splice(cfg.widgets.indexOf(w) + 1, 0, c);
  sel = c.id;
  save(); render();
  toast('копия: ' + wname(w).toLowerCase());
}
function openMenu(x, y, items) {
  cmenu.innerHTML = '';
  for (const it of items) {
    if (!it) { cmenu.append(Object.assign(document.createElement('hr'))); continue; }
    if (it.title) {
      const t = document.createElement('div');
      t.className = 'cm-t';
      t.innerHTML = '<i>&gt;</i> ' + DW.esc(it.title);
      cmenu.append(t);
      continue;
    }
    const b = document.createElement('button');
    b.className = 'cm-i' + (it.danger ? ' danger' : '') + (it.on ? ' on' : '');
    b.innerHTML = `<span class="g">${DW.esc(it.g || '')}</span><span class="tx">${DW.esc(it.text)}</span>` +
      (it.key ? `<span class="k">${DW.esc(it.key)}</span>` : '');
    b.onclick = () => { closeMenu(); it.fn(); };
    cmenu.append(b);
  }
  cmenu.classList.remove('hidden');
  const r = cmenu.getBoundingClientRect();
  cmenu.style.left = Math.max(4, Math.min(x, innerWidth - r.width - 6)) + 'px';
  cmenu.style.top = Math.max(4, Math.min(y, innerHeight - r.height - 6)) + 'px';
}
addEventListener('contextmenu', e => {
  const t = e.target;
  if (t.closest('input, textarea, select, [contenteditable]')) return;
  e.preventDefault();
  if (!cfg || $('#main').classList.contains('hidden')) return;
  const items = [];
  const text = String(getSelection() || '').trim();
  if (text) items.push({g: '[c]', text: 'Копировать', key: 'Ctrl+C', fn: () => navigator.clipboard.writeText(text)}, null);
  const li = t.closest('.li[data-id]');
  const w = li ? cfg.widgets.find(x => x.id === li.dataset.id)
    : (t.closest('#p-widgets .ed-col') && cfg.widgets.find(x => x.id === sel));
  if (w) {
    items.push({title: 'Виджет: ' + wname(w).toLowerCase()});
    items.push({g: '✎', text: 'Переименовать', fn: () => { showTab('widgets'); sel = w.id; render();
      const d = $(`#list .li[data-id="${w.id}"]`); if (d) renameInline(d, w); }});
    if (w.id !== sel) items.push({g: '~/', text: 'Настроить', fn: () => { showTab('widgets'); sel = w.id; render(); }});
    items.push({g: '++', text: 'Дублировать', fn: () => dupWidget(w)},
               {g: 'x', text: 'Удалить', danger: true, fn: () => delWidget(w)}, null);
  }
  items.push({g: '+', text: 'Добавить виджет', fn: () => { showTab('widgets'); openAdd(); }},
             {g: '<->', text: 'Расставить на столе', fn: editMode}, null,
             {g: '[::]', text: 'Виджеты', on: !$('#p-widgets').classList.contains('hidden'), fn: () => showTab('widgets')},
             {g: '~/', text: 'Оформление', on: !$('#p-look').classList.contains('hidden'), fn: () => showTab('look')},
             {g: '>_', text: 'Настройки', on: !$('#p-app').classList.contains('hidden'), fn: () => showTab('app')}, null);
  if (shell && local) {
    items.push({g: '(@)', text: 'Перезапустить виджеты', fn: () => { shell.postMessage({t: 'rebuild'}); toast('виджеты перезапускаются'); }},
               {g: '_', text: 'Свернуть в трей', fn: () => shell.postMessage({t: 'hide'})},
               {g: '[x]', text: 'Выход', danger: true,
                fn: () => { if (confirm('Закрыть программу? Виджеты пропадут со стола до следующего запуска.')) shell.postMessage({t: 'quit'}); }});
  } else items.push({g: '(@)', text: 'Обновить страницу', key: 'F5', fn: () => location.reload()});
  openMenu(e.clientX, e.clientY, items);
});
addEventListener('mousedown', e => { if (!cmenu.contains(e.target)) closeMenu(); }, true);
addEventListener('keydown', e => { if (e.key === 'Escape') closeMenu(); });
addEventListener('blur', closeMenu);
addEventListener('resize', closeMenu);
addEventListener('scroll', closeMenu, true);

// ------------------------------------------------------------------ обновление (программа проверяет релизы на GitHub)
let updInfo = null;
function showUpdate(info, version) {
  if (version) $('#ver').textContent = 'v' + version + ' · работает на этом ПК';
  updInfo = info || null;
  const b = $('#upd');
  b.classList.toggle('hidden', !updInfo);
  if (updInfo) b.querySelector('span').textContent = 'обновить до v' + updInfo.version;
}
$('#upd').onclick = () => {
  if (!updInfo) return;
  killTiles();
  dlgBox.innerHTML = '';
  dlgBox.append(dlgHead('> Обновление до v' + updInfo.version));
  const body = document.createElement('div');
  body.className = 'upd-box';
  const cur = (shellState && shellState.version) ? 'v' + shellState.version : 'текущая';
  body.innerHTML = `<p class="muted">C:\\&gt; deskwidgets --update   ${DW.esc(cur)} → v${DW.esc(updInfo.version)}</p>` +
    `<pre class="notes">${DW.esc(updInfo.notes || 'Что нового — без описания.')}</pre>` +
    `<pre class="bar hidden"></pre>` +
    `<p class="muted small">Скачается установщик (${(updInfo.size / 1048576).toFixed(1)} МБ), программа закроется, обновится ` +
    `и откроется снова. Виджеты и настройки сохранятся.</p>`;
  const row = document.createElement('div');
  row.className = 'upd-act';
  const go = document.createElement('button');
  go.className = 'btn blue'; go.textContent = 'Обновить сейчас';
  go.onclick = () => { go.disabled = true; later.disabled = true; updProgress({p: 0}); shell && shell.postMessage({t: 'update'}); };
  const later = document.createElement('button');
  later.className = 'btn'; later.textContent = 'Позже';
  later.onclick = closeDlg;
  row.append(later, go);
  body.append(row);
  dlgBox.append(body);
  dlg.classList.remove('hidden');
};
function updProgress(m) {
  const bar = dlgBox.querySelector('.upd-box .bar');
  if (m.err) {
    toast(m.err, true);
    dlgBox.querySelectorAll('.upd-act button').forEach(b => b.disabled = false);
    if (bar) bar.classList.add('hidden');
    return;
  }
  if (!bar) return;
  bar.classList.remove('hidden');
  const n = 32, k = Math.round((m.p || 0) * n);
  bar.textContent = `[${'#'.repeat(k)}${'.'.repeat(n - k)}] ${String(Math.round((m.p || 0) * 100)).padStart(3)}%` +
    (m.run ? '\n> запускаю установщик — программа перезапустится сама…' : '');
}
// ------------------------------------------------------------------ конфиги: несколько своих наборов виджетов, код и файл
// Конфиг — виджеты с настройками и местами + стиль, сетка, акцент (сервер: /api/profiles). На столе — один (cfg.profile).
// Поделиться: код «DW1-…» (сжатый JSON без фото и текста заметок) или файл (всё: фото, заметки, состояние таймеров).
const CFG_FMT = 'deskwidgets-config', LAYOUT_FMT = 'deskwidgets-layout', CODE_PFX = 'DW1-';
const PROFILE_KEYS = ['skin', 'default_style', 'unit', 'grid_snap', 'accent', 'follow_system', 'version'];
const blobToData = b => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(b); });
const b64u = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
async function zip(text, back) {
  const st = new Blob([back ? text : new TextEncoder().encode(text)]).stream().pipeThrough(back ? new DecompressionStream('deflate-raw') : new CompressionStream('deflate-raw'));
  const buf = new Uint8Array(await new Response(st).arrayBuffer());
  return back ? new TextDecoder().decode(buf) : buf;
}
function layoutOf(c) {
  const out = {};
  for (const k of PROFILE_KEYS) if (k in c) out[k] = c[k];
  out.widgets = JSON.parse(JSON.stringify(c.widgets || []));
  return out;
}
/** Код конфига: только виджеты, их настройки и места — без фото и текста заметок. */
async function configCode(c) {
  const l = layoutOf(c);
  for (const w of l.widgets) {
    delete w.text;
    if (w.kind === 'photo' && w.opt) { w.opt.pic = ''; }
  }
  return CODE_PFX + b64u(await zip(JSON.stringify({v: 1, cfg: l})));
}
async function parseCode(code) {
  const s = String(code || '').trim().replace(/\s+/g, '');
  if (!s.startsWith(CODE_PFX)) throw new Error('код начинается с ' + CODE_PFX);
  const d = JSON.parse(await zip(unb64u(s.slice(CODE_PFX.length)), true));
  if (!d || !d.cfg || !Array.isArray(d.cfg.widgets)) throw new Error('в коде нет виджетов');
  return {cfg: d.cfg, pics: {}, store: {}, how: 'код'};
}
/** Файл конфига: всё целиком — фото (data URL), заметки, состояние таймеров и других виджетов (localStorage). */
async function configFile(name, c) {
  const l = layoutOf(c), pics = {}, store = {};
  for (const w of l.widgets) {
    const k = w.kind === 'photo' && w.opt && w.opt.pic;
    if (k && !pics[k]) {
      try { const r = await fetch('/api/pic/' + encodeURIComponent(k)); if (r.ok) pics[k] = await blobToData(await r.blob()); } catch (e) {}
    }
    const mine = {};
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.includes(w.id)) mine[key] = localStorage.getItem(key);
    }
    if (Object.keys(mine).length) store[w.id] = mine;
  }
  return JSON.stringify({format: CFG_FMT, v: 2, name, saved: new Date().toISOString(), cfg: l, pics, store});
}
function parseFile(text) {
  let d;
  try { d = JSON.parse(text); } catch (e) { throw new Error('это не файл конфига'); }
  if (!d || ![CFG_FMT, LAYOUT_FMT].includes(d.format) || !d.cfg || !Array.isArray(d.cfg.widgets)) throw new Error('это не файл конфига DeskWidgets');
  return {cfg: d.cfg, pics: d.pics || {}, store: d.store || {}, name: d.name, saved: d.saved, how: 'файл'};
}
/** Привезённый конфиг → на этот ПК: фото загружаются заново, у виджетов новые id (и их данные в localStorage). */
async function adopt(data) {
  const c = DW.migrate(JSON.parse(JSON.stringify(data.cfg)));
  const keys = {};
  for (const [k, src] of Object.entries(data.pics || {})) {
    try {
      const blob = await (await fetch(src)).blob();
      const r = await fetch('/api/pic', {method: 'POST', body: blob});
      const d = await r.json();
      if (r.ok && d.key) keys[k] = d.key;
    } catch (e) {}
  }
  for (const w of c.widgets) {
    const old = w.id;
    w.id = Math.random().toString(16).slice(2, 10);
    if (w.kind === 'photo' && w.opt.pic) w.opt.pic = keys[w.opt.pic] || '';
    for (const [k, v] of Object.entries((data.store || {})[old] || {})) {
      try { localStorage.setItem(k.split(old).join(w.id), v); } catch (e) {}
    }
  }
  const out = layoutOf(c);
  for (const k of PROFILE_KEYS) if (!(k in data.cfg)) delete out[k];
  return out;
}

let profiles = {list: [], active: null};
/** Своё окно вместо prompt/confirm (те — системные, не в стиле программы). value != null — поле ввода.
    → Promise: введённый текст или true; отмена — null / false. */
function ask(title, text, value, okText = 'OK', danger = false) {
  return new Promise(res => {
    killTiles();
    dlgBox.innerHTML = '';
    dlgBox.append(dlgHead(title));
    if (text) dlgBox.insertAdjacentHTML('beforeend', `<p class="muted">${DW.esc(text)}</p>`);
    let inp = null;
    if (value != null) {
      inp = document.createElement('input');
      inp.value = value; inp.maxLength = 60; inp.style.width = '100%';
      dlgBox.append(inp);
    }
    const row = document.createElement('div');
    row.className = 'row';
    row.style.marginTop = '16px';
    let done = false;
    const fin = v => { if (done) return; done = true; obs.disconnect(); dlg.classList.add('hidden'); dlgBox.innerHTML = ''; res(v); };
    const ok = document.createElement('button');
    ok.className = 'btn ' + (danger ? 'danger' : 'blue'); ok.textContent = okText;
    ok.onclick = () => fin(inp ? inp.value.trim() || null : true);
    const no = document.createElement('button');
    no.className = 'btn'; no.textContent = 'Отмена';
    no.onclick = () => fin(inp ? null : false);
    row.append(ok, no);
    dlgBox.append(row);
    // закрыли окно мимо кнопок (Esc, щелчок по фону) — это отмена
    const obs = new MutationObserver(() => { if (dlg.classList.contains('hidden')) fin(inp ? null : false); });
    dlg.classList.remove('hidden');
    obs.observe(dlg, {attributes: true, attributeFilter: ['class']});
    if (inp) { inp.focus(); inp.select(); inp.onkeydown = e => { if (e.key === 'Enter') ok.click(); }; } else ok.focus();
  });
}
const fmtWhen = t => { const d = new Date(t * 1000); return d.toLocaleDateString('ru', {day: 'numeric', month: 'short'}) + ' ' + d.toTimeString().slice(0, 5); };
/** Мини-карта конфига: где стоят виджеты (по сетке), в стиле окна. */
function cfgMap(boxes) {
  if (!boxes || !boxes.length) return '<svg class="cfg-map" viewBox="0 0 24 14"><text x="12" y="8.5" text-anchor="middle">пусто</text></svg>';
  let W = 1, H = 1;
  for (const [x, y, w, h] of boxes) { W = Math.max(W, x + w); H = Math.max(H, y + h); }
  W = Math.max(W, 16); H = Math.max(H, 9);
  return `<svg class="cfg-map" viewBox="-.5 -.5 ${W + 1} ${H + 1}" preserveAspectRatio="xMidYMid meet">` +
    boxes.map(([x, y, w, h]) => `<rect x="${x + .12}" y="${y + .12}" width="${w - .24}" height="${h - .24}"/>`).join('') + '</svg>';
}
async function renderConfigs() {
  const box = $('#cfg-list');
  if (!box) return;
  try { profiles = await api('/api/profiles'); } catch (e) { box.innerHTML = `<p class="muted">! ${DW.esc(e.message)}</p>`; return; }
  box.innerHTML = '';
  if (!profiles.list.length) {
    box.innerHTML = '<p class="muted">Своих конфигов пока нет. Сохрани то, что сейчас на столе, — и собирай другие: «Работа», «Игры», «Минимум».</p>';
  }
  for (const p of profiles.list) {
    const on = p.id === profiles.active;
    const row = document.createElement('div');
    row.className = 'cfg-r' + (on ? ' on' : '');
    const skin = (DW.SKINS[p.skin] || {}).name || p.skin || '—';
    row.innerHTML = cfgMap(p.boxes) + `<div class="cfg-i"><b>${on ? '<i>●</i> ' : ''}${DW.esc(p.name)}</b>` +
      `<span class="muted">${p.n} ${ruN(p.n, 'виджет', 'виджета', 'виджетов')} · ${DW.esc(skin)} · ${on ? 'на столе сейчас' : 'изменён ' + fmtWhen(p.updated)}</span></div>`;
    const acts = document.createElement('div');
    acts.className = 'cfg-a';
    const mk = (txt, title, fn, cls = '') => { const b = document.createElement('button'); b.className = 'btn small ' + cls; b.textContent = txt; b.title = title; b.onclick = fn; acts.append(b); };
    if (!on) mk('▶ На стол', 'поставить этот конфиг на рабочий стол (текущий сохранится сам)', () => applyProfile(p.id), 'blue');
    else mk('⟳ Сохранить', 'записать в него то, что сейчас на столе', async () => { await save(true); await api(`/api/profiles/${p.id}/save`, {method: 'POST'}); toast('конфиг сохранён'); renderConfigs(); });
    mk('Код', 'код для друга: виджеты, настройки и места (без фото)', () => shareCode(p));
    mk('⇩ Файл', 'файл: всё целиком, с фото и данными', () => shareFile(p));
    mk('✎', 'переименовать', () => renameProfile(p));
    mk('×', 'удалить конфиг', () => deleteProfile(p), 'danger');
    row.append(acts);
    row.ondblclick = e => { if (!on && !e.target.closest('button')) applyProfile(p.id); };
    box.append(row);
  }
  bootPage($('#p-cfgs'));
}
const ruN = (n, a, b, c) => { n %= 100; if (n > 10 && n < 20) return c; n %= 10; return n === 1 ? a : n > 1 && n < 5 ? b : c; };
async function applyProfile(id) {
  await save(true);
  try {
    await api(`/api/profiles/${id}/apply`, {method: 'POST'});
    await load();
    toast('конфиг на столе');
  } catch (e) { toast('не вышло: ' + e.message, true); }
  renderConfigs();
}
async function profileCfg(p) { return (await api('/api/profiles/' + p.id)).cfg; }
async function shareCode(p) {
  if (p.id === profiles.active) await save(true);
  const code = await configCode(await profileCfg(p));
  killTiles();
  dlgBox.innerHTML = '';
  dlgBox.append(dlgHead('> Код конфига «' + p.name + '»'));
  dlgBox.insertAdjacentHTML('beforeend', `<p class="muted">Отправь код другу: у него в «Конфигах» → «Импорт по коду» появятся те же виджеты ` +
    `с настройками и местами. Фото и текст заметок в код не входят — для них есть файл.</p>` +
    `<textarea class="cfg-code" readonly spellcheck="false"></textarea><p class="muted small">${code.length} символов</p>`);
  const ta = dlgBox.querySelector('textarea');
  ta.value = code;
  const row = document.createElement('div');
  row.className = 'row';
  const cp = document.createElement('button');
  cp.className = 'btn blue'; cp.textContent = 'Копировать';
  cp.onclick = () => navigator.clipboard.writeText(code).then(() => toast('код скопирован'), () => { ta.select(); toast('выдели и скопируй вручную', true); });
  const cl = document.createElement('button');
  cl.className = 'btn'; cl.textContent = 'Закрыть'; cl.onclick = closeDlg;
  row.append(cp, cl);
  dlgBox.append(row);
  dlg.classList.remove('hidden');
  ta.focus(); ta.select();
}
async function shareFile(p) {
  if (p.id === profiles.active) await save(true);
  toast('собираю файл…');
  const text = await configFile(p.name, await profileCfg(p));
  const name = (p.name.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'конфиг') + '.deskwidgets.json';
  if (shell) { shell.postMessage({t: 'save_file', name, text}); return; }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], {type: 'application/json'}));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  toast('файл сохранён');
}
async function renameProfile(p) {
  const n = await ask('> Переименовать конфиг', '', p.name, 'Сохранить');
  if (!n) return;
  api('/api/profiles/' + p.id, {method: 'PUT', body: {name: n}}).then(renderConfigs, e => toast(e.message, true));
}
async function deleteProfile(p) {
  if (!await ask('> Удалить конфиг «' + p.name + '»?', p.id === profiles.active ?
    'Он сейчас на столе: виджеты останутся, но больше не будут записываться в этот конфиг.' :
    'Его виджеты, настройки и фото удалятся. Отменить нельзя.', null, 'Удалить', true)) return;
  await api('/api/profiles/' + p.id, {method: 'DELETE'}).catch(e => toast(e.message, true));
  if (p.id === profiles.active) await load();
  renderConfigs();
}
async function newProfile(from) {
  const n = await ask(from === 'empty' ? '> Новый пустой конфиг' : '> Сохранить стол как конфиг',
    from === 'empty' ? 'Стол очистится, а то, что на нём сейчас, сохранится в свой конфиг — вернёшь одним нажатием.' :
      'Все виджеты, что сейчас на столе, — с настройками, местами и стилем.', from === 'empty' ? 'Новый конфиг' : 'Мой стол', 'Создать');
  if (n == null) return;
  await save(true);
  try {
    const r = await api('/api/profiles', {method: 'POST', body: {name: n || 'Конфиг', from}});
    if (from === 'empty') { await applyProfile(r.id); return; }
    await load();
    toast('конфиг сохранён');
  } catch (e) { toast('не вышло: ' + e.message, true); }
  renderConfigs();
}
/** Окно импорта: название, что внутри, и что сделать — поставить на стол / только сохранить / добавить к столу. */
function importDialog(data, nameHint) {
  const list = DW.migrate(JSON.parse(JSON.stringify(data.cfg))).widgets;
  if (!list.length) return toast('в конфиге нет виджетов', true);
  killTiles();
  dlgBox.innerHTML = '';
  dlgBox.append(dlgHead('> Импорт конфига'));
  const kinds = {};
  for (const w of list) kinds[w.kind] = (kinds[w.kind] || 0) + 1;
  const what = Object.entries(kinds).map(([k, n]) => (DW.KINDS[k] || {title: k}).title + (n > 1 ? ' ×' + n : '')).join(', ');
  const nPics = Object.keys(data.pics || {}).length;
  dlgBox.insertAdjacentHTML('beforeend', `<p class="muted">Через ${data.how}: <b>${list.length}</b> ${ruN(list.length, 'виджет', 'виджета', 'виджетов')}` +
    (nPics ? `, фото: <b>${nPics}</b>` : '') + (data.saved ? ` · сохранён ${DW.esc(new Date(data.saved).toLocaleString('ru'))}` : '') +
    `.</p><p class="muted small">${DW.esc(what)}</p>`);
  const line = document.createElement('div');
  line.className = 'line';
  const nm = document.createElement('input');
  nm.value = data.name || nameHint || 'Импорт';
  nm.maxLength = 60;
  line.append(Object.assign(document.createElement('span'), {textContent: 'Название'}), nm);
  dlgBox.append(line);
  const row = document.createElement('div');
  row.className = 'row';
  row.style.marginTop = '16px';
  const mk = (txt, cls, fn) => { const b = document.createElement('button'); b.className = 'btn ' + cls; b.textContent = txt; b.onclick = fn; row.append(b); };
  const go = async how => {
    closeDlg();
    toast('импорт…');
    try {
      const c = await adopt(data);
      if (how === 'add') {
        for (const w of c.widgets) { [w.gx, w.gy] = freeSpot(...w.size); cfg.widgets.push(w); }
        sel = c.widgets[0].id;
        await save(true);
        render();
        toast('добавлено виджетов: ' + c.widgets.length);
        return;
      }
      await save(true);
      const r = await api('/api/profiles', {method: 'POST', body: {name: nm.value.trim() || 'Импорт', cfg: c}});
      if (how === 'apply') await applyProfile(r.id);
      else { toast('конфиг сохранён в список'); renderConfigs(); }
    } catch (e) { toast('не вышло: ' + e.message, true); }
  };
  mk('▶ Поставить на стол', 'blue', () => go('apply'));
  mk('Сохранить в список', '', () => go('save'));
  mk('+ Добавить к столу', '', () => go('add'));
  mk('Отмена', '', closeDlg);
  dlgBox.append(row);
  dlg.classList.remove('hidden');
  nm.focus();
}
$('#cfg-new').onclick = () => newProfile('current');
$('#cfg-empty').onclick = () => newProfile('empty');
$('#cfg-code-go').onclick = async () => {
  const v = $('#cfg-code').value;
  if (!v.trim()) return toast('вставь код в поле', true);
  try { importDialog(await parseCode(v), 'Конфиг по коду'); $('#cfg-code').value = ''; }
  catch (e) { toast('код не подошёл: ' + e.message, true); }
};
$('#cfg-code').onkeydown = e => { if (e.key === 'Enter') $('#cfg-code-go').click(); };
$('#cfg-file-go').onclick = () => $('#cfg-file').click();
$('#cfg-file').onchange = async e => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  try { importDialog(parseFile(await f.text()), f.name.replace(/\.deskwidgets\.json$|\.json$/i, '')); }
  catch (er) { toast(er.message, true); }
};

function gameState() {
  const el = $('#game-st');
  if (!el || !cfg) return;
  el.textContent = cfg.game_mode === false ? '' : (shellState || {}).gaming ? '● сейчас: виджеты спят' : '○ сейчас: виджеты работают';
}
// ------------------------------------------------------------------ журнал и отчёт о проблеме
function showLog(text) {
  const v = $('#log-view');
  const lines = String(text || '').split('\n');
  v.innerHTML = lines.map(l => {
    const bad = /ОШИБКА|Error|Traceback|ошибка|не удалось/.test(l);
    return `<div${bad ? ' class="bad"' : ''}>${DW.esc(l) || '&nbsp;'}</div>`;
  }).join('') || '<div class="muted">журнал пуст</div>';
  v.scrollTop = v.scrollHeight;
  const errs = lines.filter(l => /ОШИБКА/.test(l)).length;
  $('#log-sum').textContent = lines.length + ' строк' + (errs ? ' · ошибок: ' + errs : ' · ошибок нет');
}
if (shell) {
  $('#log-load').onclick = () => shell.postMessage({t: 'log'});
  $('#log-open').onclick = () => shell.postMessage({t: 'open_log'});
  $('#log-copy').onclick = () => {
    navigator.clipboard.writeText($('#log-view').innerText).then(() => toast('журнал скопирован'), () => toast('не удалось скопировать', true));
  };
  $('#log-report').onclick = () => {
    const note = $('#log-note').value.trim();
    shell.postMessage({t: 'report', note});
    toast('открываю GitHub — проверь текст и нажми «Submit new issue»');
  };
}
$('#upd-check').onclick = () => {
  if (!shell) return;
  $('#upd-status').textContent = 'спрашиваю GitHub…';
  shell.postMessage({t: 'check_update'});
};
function updChecked(m) {
  const st = $('#upd-status');
  if (!m.ok) { st.textContent = '! не удалось проверить: ' + (m.err || 'нет связи с GitHub'); return; }
  showUpdate(m.update);
  st.textContent = m.update ? `есть версия v${m.update.version} — кнопка «обновить» слева` :
    `у вас последняя версия v${m.version}`;
}
