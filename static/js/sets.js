/* DeskWidgets — свои наборы виджетов у стилей (не перекраска, а другие виджеты):
   Nothing OS — точечные цифры, графики и полосы из точек, моно-подписи капсом, красная (акцентная) точка;
   CMD — каждый виджет выглядит как вывод команды в окне консоли.
   DW.SETS[skin][kind] = {render(W), options?, sizes?}. Чего нет в наборе — рисуется общим виджетом (core.js). */
'use strict';
(() => {
const {R, el, esc, p2, clamp, mix, dotSvg, wxDot, fetchWeather, tzOffsetMin, ART, WEATHER, DAYS, DAYS_SHORT, MONTHS,
       MONTHS_GEN, MONTHS_SHORT, DOT, SYNODIC, NEW_MOON, PHASES, sky} = DW._;
const K = DW.KINDS;
Object.assign(DOT, {
  A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  P: ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'],
  '.': ['.', '.', '.', '.', '.', '.', '#']});

// ------------------------------------------------------------------ общее
const wd = n => DAYS[(n.getDay() + 6) % 7];
const pct = v => Math.round(v * 100);
const hm = (n, h12) => { let h = n.getHours(); if (h12) h = h % 12 || 12; return p2(h) + ':' + p2(n.getMinutes()); };
const GREET = h => h < 5 ? 'доброй ночи' : h < 12 ? 'доброе утро' : h < 18 ? 'добрый день' : h < 23 ? 'добрый вечер' : 'доброй ночи';
const NAMES = {cpu: 'ЦП', ram: 'ОЗУ', disk: 'Диск', bat: 'Бат'};
const MOON = p => {
  const ill = Math.round((1 - Math.cos(2 * Math.PI * p)) / 2 * 100), toFull = Math.round(((0.5 - p + 1) % 1) * SYNODIC);
  return {ill, toFull, name: PHASES[Math.round(p * 8) % 8]};
};
const moonPhase = n => ((((n.getTime() - NEW_MOON) / 864e5) % SYNODIC + SYNODIC) % SYNODIC) / SYNODIC;
/** Дата события у «обратного отсчёта» (по умолчанию — Новый год). */
function cdTarget(W) {
  const t = new Date(String(W.opt('date') || '').trim().replace(' ', 'T'));
  if (!isNaN(t)) return t;
  const n = new Date();
  return new Date(n.getFullYear() + 1, 0, 1);
}
/** Погода: живая (раз в минуту) или для предпросмотра анимации — по кругу. Возвращает destroy. */
function weatherFeed(W, show, fail) {
  const city = (W.opt('city') || 'Киев').trim();
  if (W.ctx.demo) {
    const ks = [['sun', 0, 1], ['part', 2, 1], ['cloud', 3, 1], ['rain', 63, 1], ['storm', 95, 1], ['snow', 73, 1],
                ['fog', 45, 1], ['moon', 0, 0]];
    let i = 0;
    const step = () => {
      const [kind, code, day] = ks[i++ % ks.length], t = Math.round(12 * Math.sin(i * 1.3));
      show({city, t, feels: t - 3, wind: 2 + i % 5, max: t + 3, min: t - 4, text: WEATHER[code], kind, day: !!day,
            sky: sky(kind, !!day), hours: Array.from({length: 13}, (_, k) => ({h: p2((9 + k) % 24),
            t: t + Math.round(4 * Math.sin((k + i) / 2)), kind: ks[(i + k) % ks.length][0]}))});
    };
    step();
    const it = setInterval(step, 1300);
    return () => clearInterval(it);
  }
  const load = () => fetchWeather(city, W.opt('lat'), W.opt('lon')).then(w => w && show(w)).catch(e => fail && fail(e));
  load();
  const it = setInterval(load, 60e3);
  return () => clearInterval(it);
}
/** История значений для графиков (ЦП): одно значение раз в step мс. */
function history(len, step) {
  const a = [];
  let at = 0;
  return {push(v, now = performance.now()) { if (now - at < step && a.length) { a[a.length - 1] = v; return; } at = now; a.push(v); while (a.length > len) a.shift(); }, a};
}

// ================================================================== Nothing OS
const NS = {};
const nl = (t, cls = '') => `<span class="nl ${cls}">${esc(String(t).toUpperCase())}</span>`;
/** Ряд точек: lit — сколько горят (с начала); hot — индекс точки акцентом. */
function dotRow(n, lit, W_, H_, hot = -1) {
  const step = W_ / n, r = Math.max(0.8, Math.min(step * 0.34, H_ / 2));
  let s = '';
  for (let i = 0; i < n; i++)
    s += `<circle cx="${(step * (i + 0.5)).toFixed(2)}" cy="${(H_ / 2).toFixed(2)}" r="${r.toFixed(2)}" fill="${i === hot ? 'var(--red)' : i < lit ? 'var(--fg)' : 'var(--off)'}"/>`;
  return `<svg class="drow" width="${W_}" height="${H_}" viewBox="0 0 ${W_} ${H_}">${s}</svg>`;
}
/** Сетка точек cols×rows, горят lit штук снизу вверх (для батареи) или слева направо по рядам. */
function dotGrid(cols, rows, lit, W_, H_, fromBottom) {
  const sx = W_ / cols, sy = H_ / rows, r = Math.min(sx, sy) * 0.34;
  let s = '';
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const i = fromBottom ? (rows - 1 - y) * cols + x : y * cols + x;
    s += `<circle cx="${(sx * (x + 0.5)).toFixed(2)}" cy="${(sy * (y + 0.5)).toFixed(2)}" r="${r.toFixed(2)}" fill="${i < lit ? 'var(--fg)' : 'var(--off)'}"/>`;
  }
  return `<svg width="${W_}" height="${H_}" viewBox="0 0 ${W_} ${H_}">${s}</svg>`;
}
const lab = W => Math.max(7, 14 * W.f * 0.6);       // px — моно-подпись

NS.clock = {
  options: [
    ['choice', 'face', 'Вид', 'dots', [['dots', 'точечные цифры'], ['thin', 'тонкие + день точками'], ['stack', 'столбиком'],
      ['hands', 'стрелки из точек']], 'tiles'],
    ['check', 'date', 'Дата', true], ['check', 'greet', 'Приветствие («доброе утро»)', true],
    ['check', 'h12', '12-часовой формат (AM/PM)', false], ['check', 'seconds', 'Секунды', false]],
  sizes: [[2, 2], [3, 2], [4, 2], [5, 2], [6, 2], [4, 1], [5, 1], [6, 1], [3, 3], [4, 3], [6, 3], [1, 2], [2, 3]],
  render(W) {
    const face = W.opt('face') || 'dots', h12 = !!W.opt('h12'), sec = !!W.opt('seconds');
    const showDate = W.opt('date') !== false, greet = W.opt('greet') !== false;
    const b = W.body, iw = W.iw, ih = W.ih, L = lab(W), lh = L * 1.5;
    b.classList.add('n-clk', 'n-' + face);
    const timeOf = n => hm(n, h12) + (sec ? ':' + p2(n.getSeconds()) : '');
    let last = '';

    if (face === 'hands') {
      const S = Math.floor(Math.min(iw, ih));
      if (W.cols === W.rows) W.card.style.borderRadius = '50%';
      const row = el('div', 'n-hrow'), dial = el('div', 'n-dial'), side = iw - S > L * 7 ? el('div', 'n-side') : null;
      row.append(dial);
      if (side) row.append(side);
      b.append(row);
      return {tick(n) {
        const c = S / 2, R0 = c * 0.92, m = n.getMinutes() + n.getSeconds() / 60, h = n.getHours() % 12 + m / 60;
        const pt = (a, r) => [c + Math.sin(a * Math.PI / 180) * r, c - Math.cos(a * Math.PI / 180) * r];
        let s = '';
        for (let i = 0; i < 12; i++) { const [x, y] = pt(i * 30, R0); s += `<circle cx="${x}" cy="${y}" r="${S * 0.008}" fill="var(--off)"/>`; }
        const [mx, my] = pt(m * 6, R0 * 0.86);
        s += `<line x1="${c}" y1="${c}" x2="${mx}" y2="${my}" stroke="var(--sub)" stroke-width="${Math.max(1, S * 0.012)}" stroke-linecap="round"/>`;
        for (let i = 1; i <= 7; i++) { const [x, y] = pt(h * 30, R0 * 0.08 * i); s += `<circle cx="${x}" cy="${y}" r="${S * (0.018 + i * 0.0035)}" fill="var(--fg)"/>`; }
        if (sec || W.ctx.demo) {
          const [sx, sy] = pt(n.getSeconds() * 6, R0 * 0.8);
          s += `<line x1="${c}" y1="${c}" x2="${sx}" y2="${sy}" stroke="var(--red)" stroke-width="${Math.max(1, S * 0.006)}"/>` +
               `<circle cx="${sx}" cy="${sy}" r="${S * 0.018}" fill="var(--red)"/>`;
        }
        s += `<circle cx="${c}" cy="${c}" r="${S * 0.022}" fill="var(--solid)" stroke="var(--fg)" stroke-width="${Math.max(1, S * 0.008)}"/>`;
        dial.innerHTML = `<svg width="${S}" height="${S}" viewBox="0 0 ${S} ${S}">${s}</svg>`;
        if (side) {
          const k = hm(n, h12) + n.toDateString();
          if (k !== last) {
            last = k;
            side.innerHTML = nl(wd(n), 'r') + `<b class="n-thin">${hm(n, h12)}</b>` + nl(n.getDate() + ' ' + MONTHS_GEN[n.getMonth()]);
            side.style.fontSize = Math.min((iw - S) / 8, ih / 5.2) + 'px';
          }
        }
      }, smooth: false};
    }

    if (face === 'stack') {
      const col = el('div', 'n-stack', '<b></b><i><u></u><u></u></i><b></b><span></span>');
      col.style.fontSize = Math.min(ih / 3.3, iw / 1.3) + 'px';
      b.append(col);
      const [hh, , mm, sp] = col.children;
      return {tick(n) {
        const t = hm(n, h12);
        hh.textContent = t.slice(0, 2);
        mm.textContent = t.slice(3, 5);
        sp.textContent = h12 ? (n.getHours() < 12 ? 'AM' : 'PM') : DAYS_SHORT[(n.getDay() + 6) % 7].toUpperCase();
      }, smooth: false};
    }

    if (face === 'thin') {
      const flat = W.rows === 1;
      const top = el('div', 'n-top', `<b class="n-thin"></b><span class="n-day"></span>`);
      b.append(top);
      const tm = top.firstChild, day = top.lastChild;
      const fsT = Math.min(ih * (flat ? 0.85 : 0.5), iw * 0.6 / (sec ? 4.1 : 2.7));
      tm.style.fontSize = fsT + 'px';
      day.style.fontSize = Math.max(L * 1.2, fsT * 0.28) + 'px';
      let bar = null, info = null;
      if (!flat) { bar = el('div', 'n-bar'); info = el('div', 'n-info'); b.append(bar, info); }
      const N = clamp(Math.round(iw / (L * 1.25)), 12, 48);
      return {tick(n) {
        tm.innerHTML = esc(timeOf(n)) + (h12 ? `<small>${n.getHours() < 12 ? 'AM' : 'PM'}</small>` : '');
        if (showDate) day.textContent = wd(n)[0].toUpperCase() + wd(n).slice(1) + ' ' + n.getDate();
        if (bar) {
          const fr = (n.getHours() * 60 + n.getMinutes()) / 1440, lit = Math.floor(fr * N);
          bar.innerHTML = dotRow(N, lit, iw, L * 1.1, lit);
          info.innerHTML = nl('00:00') + nl(greet ? GREET(n.getHours()) : '') + nl(pct(fr) + '% дня');
        }
      }, smooth: false};
    }

    // точечные цифры (по умолчанию)
    const flat = ih * 2.6 < iw;
    if (flat) {
      const row = el('div', 'n-frow'), tm = el('div', 'n-tm'), dt = showDate ? el('div', 'n-fdt') : null;
      row.append(tm);
      if (dt) row.append(dt);
      b.append(row);
      return {tick(n) {
        const t = timeOf(n);
        if (t !== last) { last = t; tm.innerHTML = dotSvg(t, dt ? iw * 0.66 : iw, ih * 0.86, false); }
        if (dt) dt.innerHTML = nl(wd(n)) + nl(n.getDate() + ' ' + MONTHS_SHORT[n.getMonth()]);
      }, smooth: false};
    }
    const dateOn = showDate && ih > lh * 5, greetOn = greet && ih > lh * 6.5;
    const dt = dateOn ? el('div', 'n-dt') : null, mid = el('div', 'n-mid'), gr = greetOn ? el('div', 'n-gr') : null;
    if (dt) b.append(dt);
    b.append(mid);
    if (gr) b.append(gr);
    const midH = ih - (dateOn ? lh * 2 + L * 0.8 : 0) - (greetOn ? lh + L * 0.8 : 0);
    return {tick(n) {
      const t = timeOf(n) + (h12 ? (n.getHours() < 12 ? 'A' : 'P') : '');
      if (t !== last) { last = t; mid.innerHTML = dotSvg(t, iw, midH * 0.94, false); }
      if (dt) dt.innerHTML = nl(wd(n)) + nl(n.getDate() + ' ' + MONTHS_GEN[n.getMonth()] + ' ' + n.getFullYear());
      if (gr) gr.innerHTML = nl(GREET(n.getHours()), 'wide') + '<i class="rdot"></i>';
    }, smooth: false};
  },
};

NS.weather = {
  options: [['place', 'city', 'Место для прогноза', 'Киев'], ['check', 'graph', 'График по часам', true]],
  sizes: [[2, 2], [3, 2], [4, 2], [5, 2], [6, 2], [3, 3], [4, 3], [5, 3], [4, 4]],
  render(W) {
    const b = W.body, iw = W.iw, ih = W.ih, L = lab(W);
    if (W.cols <= 2 && W.rows <= 2) {           // как «Prague»: температура, значок точками, город
      const box = el('div', 'n-wsm', '<b class="n-thin">--°</b><div class="ic"></div><span class="ct"></span>');
      b.append(box);
      const [t, ic, ct] = box.children;
      t.style.fontSize = ih * 0.2 + 'px';
      ct.style.fontSize = ih * 0.13 + 'px';
      return {destroy: weatherFeed(W, w => {
        t.textContent = w.t + '°';
        ic.innerHTML = wxDot(w.kind, Math.min(iw * 0.42, ih * 0.38));
        ct.textContent = w.city;
      }, () => { ct.textContent = 'нет сети'; })};
    }
    const graph = W.opt('graph') !== false && ih >= iw * 0.5;
    const top = el('div', 'n-wtop', '<div class="ic"></div><div class="tx"><div class="tv"></div><div class="ds"></div></div>');
    b.append(top);
    const gr = graph ? el('div', 'n-graph') : null;
    if (gr) b.append(gr);
    const topH = graph ? ih * 0.52 : ih, S = Math.min(topH * 0.86, iw * 0.34);
    const [ic, tx] = top.children, tv = tx.firstChild, ds = tx.lastChild;
    top.style.height = topH + 'px';
    return {destroy: weatherFeed(W, w => {
      ic.innerHTML = wxDot(w.kind, S);
      tv.innerHTML = dotSvg(w.t + '°', iw - S - L * 2, topH * 0.38, false);
      ds.innerHTML = nl(w.text) + nl(w.city, 'sub') + (graph ? '' : nl('макс ' + w.max + '° · мин ' + w.min + '°', 'sub'));
      if (gr) {
        const hs = w.hours.slice(0, 13), gh = ih - topH - L * 2.2, gw = iw;
        if (hs.length < 2 || gh < 10) { gr.innerHTML = ''; return; }
        const lo = Math.min(...hs.map(x => x.t)), hi = Math.max(...hs.map(x => x.t)), span = Math.max(4, hi - lo);
        const P = hs.map((x, i) => [i / (hs.length - 1) * (gw - 6) + 3, 3 + (1 - (x.t - lo) / span) * (gh - 6)]);
        let s = '';
        const step = Math.max(3, L * 0.45);
        for (let i = 1; i < P.length; i++) {
          const [x0, y0] = P[i - 1], [x1, y1] = P[i], len = Math.hypot(x1 - x0, y1 - y0), k = Math.max(1, Math.round(len / step));
          for (let j = 0; j < k; j++) s += `<circle cx="${(x0 + (x1 - x0) * j / k).toFixed(1)}" cy="${(y0 + (y1 - y0) * j / k).toFixed(1)}" r="${(L * 0.13).toFixed(2)}" fill="var(--fg)"/>`;
        }
        s += `<circle cx="${P[0][0]}" cy="${P[0][1]}" r="${L * 0.32}" fill="var(--red)"/>`;
        let lbl = '';
        hs.forEach((x, i) => { if (i % 3 === 0) lbl += `<span style="left:${(i / (hs.length - 1) * 100).toFixed(1)}%">${i ? esc(x.h) + ':00' : 'СЕЙЧАС'}</span>`; });
        gr.innerHTML = `<svg width="${gw}" height="${gh}" viewBox="0 0 ${gw} ${gh}">${s}</svg><div class="hl">${lbl}</div>`;
      }
    }, () => { ds.innerHTML = nl('нет данных'); })};
  },
};

NS.system = {
  options: [['check', 'cpu', 'Процессор', true], ['check', 'ram', 'Память', true], ['check', 'disk', 'Диск C:', true],
    ['check', 'bat', 'Батарея (если есть)', true],
    ['choice', 'view', 'Вид', 'sliders', [['sliders', 'ползунки из точек'], ['chart', 'график ЦП'], ['dots', 'ряды точек']], 'tiles']],
  sizes: [[2, 2], [3, 2], [4, 2], [5, 2], [2, 3], [3, 3], [4, 3], [2, 4]],
  render(W) {
    const b = W.body, iw = W.iw, ih = W.ih, L = lab(W), view = W.opt('view') || 'sliders';
    const box = el('div', 'n-sys n-' + view);
    b.append(box);
    const hist = history(40, W.ctx.demo ? 300 : 2000);
    return {sys(d) {
      if (!d) return;
      const list = d.sys.filter(x => W.opt(x.k) !== false);
      if (view === 'chart') {
        const cpu = (d.sys.find(x => x.k === 'cpu') || {v: 0}).v;
        hist.push(cpu);
        const N = clamp(Math.round(iw / (L * 1.6)), 5, 24), a = hist.a.slice(-N), bh = ih * 0.5, bw = iw / N;
        let s = '';
        a.forEach((v, i) => {
          const hgt = Math.max(2, v * bh), x = (N - a.length + i) * bw + bw * 0.18;
          s += `<rect x="${x.toFixed(1)}" y="${(bh - hgt).toFixed(1)}" width="${(bw * 0.64).toFixed(1)}" height="${hgt.toFixed(1)}" rx="${Math.min(3, bw * 0.15)}" fill="${i === a.length - 1 ? 'var(--fg)' : 'var(--off)'}"/>`;
        });
        const rest = list.filter(x => x.k !== 'cpu').map(x => NAMES[x.k] + ' ' + pct(x.v) + '%').join(' · ');
        box.innerHTML = `<div class="hd2">${nl('загрузка ЦП')}${nl(rest, 'sub')}</div>` +
          `<div class="big">${dotSvg(pct(cpu) + '%', iw, ih * 0.22, false)}</div>` +
          `<svg width="${iw}" height="${bh}" viewBox="0 0 ${iw} ${bh}">${s}</svg>`;
        return;
      }
      if (view === 'dots') {
        const N = clamp(Math.round(iw / (L * 0.95)), 8, 40);
        box.innerHTML = list.map(x => `<div class="r${x.w ? ' warn' : ''}"><div class="rl">${nl(NAMES[x.k])}${nl(pct(x.v) + '%')}</div>` +
          dotRow(N, Math.round(x.v * N), iw, L * 0.95) + '</div>').join('');
        return;
      }
      const n = Math.max(1, list.length), cw = iw / n, tw = Math.min(cw * 0.46, L * 3.2), th = ih - L * 3.4;
      box.innerHTML = list.map(x => {
        const fh = Math.max(tw, x.v * th), dots = Math.max(0, Math.floor((th - fh) / (tw * 0.62)));
        let s = `<rect x="0" y="0" width="${tw}" height="${th}" rx="${tw / 2}" fill="var(--track)"/>`;
        for (let i = 0; i < dots; i++) s += `<circle cx="${tw / 2}" cy="${(tw * 0.5 + i * tw * 0.62).toFixed(1)}" r="${(tw * 0.13).toFixed(2)}" fill="var(--off)"/>`;
        s += `<rect x="0" y="${(th - fh).toFixed(1)}" width="${tw}" height="${fh.toFixed(1)}" rx="${tw / 2}" fill="${x.w ? 'var(--red)' : 'var(--fg)'}"/>`;
        return `<div class="c"><svg width="${tw}" height="${th}" viewBox="0 0 ${tw} ${th}">${s}</svg>${nl(NAMES[x.k])}<b>${pct(x.v)}</b></div>`;
      }).join('');
    }};
  },
};

NS.calendar = {
  render(W) {
    const b = W.body, iw = W.iw, ih = W.ih, L = lab(W);
    let lastDay = '';
    const draw = () => {
      const d = W.now(), Y = d.getFullYear(), M = d.getMonth(), D = d.getDate();
      if (d.toDateString() === lastDay) return;
      lastDay = d.toDateString();
      b.innerHTML = '';
      if (W.rows < 3 || W.compact) {
        b.append(el('div', 'n-cbig', nl(wd(d)) + `<div class="n">${dotSvg(String(D), iw, ih * 0.52, false)}</div>` +
          nl(MONTHS_GEN[M] + ' ' + Y, 'sub')));
        return;
      }
      const first = +(W.opt('first') || 0), past = W.opt('past') !== false, weekends = W.opt('weekends') !== false;
      b.append(el('div', 'n-chd', nl(MONTHS[M] + ' ' + Y, 'wide') + '<i class="rdot"></i>'));
      const order = [0, 1, 2, 3, 4, 5, 6].map(i => (i + (first === 6 ? 6 : 0)) % 7);
      let s = order.map(i => `<span class="w">${DAYS_SHORT[i][0]}</span>`).join('');
      const start = (new Date(Y, M, 1).getDay() + 6) % 7, shift = (start - (first === 6 ? 6 : 0) + 7) % 7;
      for (let i = 0; i < shift; i++) s += '<span></span>';
      const n = new Date(Y, M + 1, 0).getDate();
      for (let x = 1; x <= n; x++) {
        const real = order[(shift + x - 1) % 7];
        s += `<span class="d${x === D ? ' today' : past && x < D ? ' past' : weekends && real >= 5 ? ' we' : ''}">${x}</span>`;
      }
      b.append(el('div', 'n-cal', s));
    };
    draw();
    const it = setInterval(draw, W.ctx.demo ? 100 : 30e3);
    return {destroy: () => clearInterval(it)};
  },
};

NS.notes = {
  render(W) {
    const title = String(W.opt('title') || 'заметки');
    W.body.append(el('div', 'n-nhd', `<b>${esc(title.toUpperCase())}</b>`), el('div', 'n-rule'));
    const tx = el('textarea', 'tx n-tx');
    tx.spellcheck = false;
    tx.value = W.w.text != null ? W.w.text : 'Маленькие шаги\nкаждый день.';
    tx.style.fontSize = ({9: 0.75, 11: 0.9, 14: 1.12}[W.opt('fontsize')] || 0.9) + 'em';
    tx.readOnly = !W.ctx.onText || !!W.ctx.editing;
    W.body.append(tx);
    if (W.rows >= 2) {
      const n = new Date(), L = lab(W);
      let arrow = '';
      [[0, 0], [1, 1], [2, 2], [1, 3], [0, 4], [0, 2], [1, 2]].forEach(([x, y]) => { arrow += `<circle cx="${x * 6 + 3}" cy="${y * 6 + 3}" r="2.1" fill="var(--fg)"/>`; });
      W.body.append(el('div', 'n-nft', nl(DAYS_SHORT[(n.getDay() + 6) % 7] + ', ' + n.getDate() + ' ' + MONTHS_SHORT[n.getMonth()]) +
        `<svg width="${L * 1.6}" height="${L * 2.6}" viewBox="0 0 18 30">${arrow}</svg>`));
    }
    let job;
    tx.addEventListener('input', () => { clearTimeout(job); job = setTimeout(() => W.ctx.onText && W.ctx.onText(W.w.id, tx.value), 600); });
    return {destroy: () => { if (job) { clearTimeout(job); W.ctx.onText && W.ctx.onText(W.w.id, tx.value); } }};
  },
};

NS.countdown = {
  render(W) {
    const b = W.body, iw = W.iw, ih = W.ih, L = lab(W), target = cdTarget(W), title = W.opt('title') || 'событие';
    const one = W.rows < 2;
    const box = el('div', 'n-cd' + (one ? ' one' : ''), one ? '<div class="v"></div>' + nl(title) :
      `<div class="dr"></div><div class="bt"><div class="v"></div><div class="tt">${nl(title)}<span class="s"></span></div></div>`);
    b.append(box);
    const v = box.querySelector('.v'), dr = box.querySelector('.dr'), sm = box.querySelector('.s');
    let last = '';
    return {tick(n) {
      let d = Math.max(0, Math.floor((target - n) / 1000));
      const days = Math.floor(d / 86400), hh = Math.floor(d % 86400 / 3600), mm = Math.floor(d % 3600 / 60);
      const txt = !d ? '0' : days ? days + 'D' + (days < 100 ? p2(hh) + 'H' : '') : hh + 'H' + p2(mm) + 'M';
      if (txt !== last) { last = txt; v.innerHTML = dotSvg(txt, one ? iw * 0.6 : iw * 0.7, one ? ih * 0.8 : ih * 0.34, false); }
      if (dr) {
        const N = clamp(Math.round(iw / (L * 1.3)), 10, 30), lit = days ? Math.min(N, days) : Math.ceil(hh / 24 * N);
        dr.innerHTML = dotRow(N, lit, iw, L * 1.3);
      }
      if (sm) sm.textContent = (target.getDate() + ' ' + MONTHS_GEN[target.getMonth()] + ' ' + target.getFullYear()).toUpperCase();
    }, smooth: false};
  },
};

NS.uptime = {
  render(W) {
    const b = W.body, iw = W.iw, ih = W.ih, L = lab(W), one = W.rows < 2;
    const box = el('div', 'n-up' + (one ? ' one' : ''), '<div class="g"></div><div class="v"></div>');
    b.append(box);
    const [g, v] = box.children;
    let last = '';
    return {sys(d) {
      if (!d) return;
      const sec = d.secs || 0, dd = Math.floor(sec / 86400), h = Math.floor(sec % 86400 / 3600), m = Math.floor(sec % 3600 / 60);
      const txt = dd ? dd + 'D' + p2(h) + 'H' : h + 'H' + p2(m) + 'M';
      if (txt === last) return;
      last = txt;
      const hours = Math.min(24, sec / 3600);
      if (one) {
        v.innerHTML = dotSvg(txt, iw * 0.45, ih * 0.8, false);
        g.innerHTML = dotRow(12, Math.round(hours / 2), iw * 0.5, Math.min(ih * 0.4, L * 1.6));
      } else {
        const rowsN = ih > iw * 0.7 ? 3 : 2, cols = 24 / rowsN;
        g.innerHTML = dotGrid(cols, rowsN, Math.ceil(hours), iw, Math.min(ih * 0.42, iw / cols * rowsN));
        v.innerHTML = dotSvg(txt, iw * 0.8, ih * 0.3, false);
      }
    }};
  },
};

NS.battery = {
  render(W) {
    const b = W.body, iw = W.iw, ih = W.ih, L = lab(W);
    const mode = W.rows < 2 ? 'one' : W.cols <= 2 ? 'sm' : 'wide';
    const box = el('div', 'n-bat ' + mode);
    b.append(box);
    let last = '';
    return {sys(d) {
      if (!d) return;
      const bt = (d.sys || []).find(x => x.k === 'bat'), p = bt ? pct(bt.v) : null, ac = !!d.ac;
      const key = p + '/' + ac;
      if (key === last) return;
      last = key;
      const txt = p == null ? '--' : p + '%', st = p == null ? 'нет батареи' : ac ? (p >= 100 ? 'заряжена' : 'заряжается') : 'от батареи';
      box.classList.toggle('low', p != null && p <= 20 && !ac);
      if (mode === 'one') {
        box.innerHTML = `<div class="v">${dotSvg(txt, iw * 0.42, ih * 0.75, false)}</div>` + dotRow(10, Math.round((p || 0) / 10), iw * 0.5, Math.min(ih * 0.4, L * 1.6));
      } else if (mode === 'sm') {
        const bw = iw * 0.5, bh = bw * 0.42;
        box.innerHTML = `<div class="cell"><svg width="${bw}" height="${bh}" viewBox="0 0 50 21"><rect x="1" y="1" width="44" height="19" rx="5" fill="none" stroke="var(--fg)" stroke-width="1.6"/><rect x="46.5" y="7" width="2.5" height="7" rx="1" fill="var(--fg)"/>` +
          Array.from({length: 5}, (_, i) => `<rect x="${4.5 + i * 8}" y="4.5" width="6" height="12" rx="1.6" fill="${i < Math.round((p || 0) / 20) ? 'var(--fg)' : 'var(--off)'}"/>`).join('') +
          `</svg></div><b class="n-thin" style="font-size:${ih * 0.26}px">${esc(txt)}</b>` + dotRow(10, Math.round((p || 0) / 10), iw, L * 1.2);
      } else {
        const bw = Math.min(iw * 0.26, ih * 0.5), bh = ih * 0.94;
        box.innerHTML = `<div class="tx">${nl('батарея')}<div class="v">${dotSvg(txt, iw * 0.55, ih * 0.32, false)}</div>${nl(st, 'sub')}</div>` +
          `<div class="cell" style="width:${bw}px;height:${bh}px"><i class="cap"></i><div class="in2">${dotGrid(4, 9, Math.round((p || 0) / 100 * 36), bw * 0.78, bh * 0.84, true)}</div></div>`;
      }
    }};
  },
};

NS.progress = {
  options: [['check', 'day', 'День', true], ['check', 'week', 'Неделя', true], ['check', 'month', 'Месяц', true],
    ['check', 'year', 'Год', true]],
  render(W) {
    const b = W.body, iw = W.iw, L = lab(W);
    const box = el('div', 'n-prog');
    b.append(box);
    const names = {day: 'день', week: 'неделя', month: 'месяц', year: 'год'};
    const N = clamp(Math.round(iw / (L * 0.95)), 8, 40);
    let last = '';
    return {tick(n) {
      const Y = n.getFullYear(), M = n.getMonth(), D = n.getDate(), wdI = (n.getDay() + 6) % 7;
      const part = (a, z) => clamp((n - a) / (z - a), 0, 1);
      const all = {day: part(new Date(Y, M, D), new Date(Y, M, D + 1)), week: part(new Date(Y, M, D - wdI), new Date(Y, M, D - wdI + 7)),
                   month: part(new Date(Y, M, 1), new Date(Y, M + 1, 1)), year: part(new Date(Y, 0, 1), new Date(Y + 1, 0, 1))};
      const html = Object.keys(all).filter(k => W.opt(k) !== false).map(k => `<div class="r"><div class="rl">${nl(names[k])}${nl((Math.floor(all[k] * 1000) / 10).toFixed(1) + '%')}</div>` +
        dotRow(N, Math.round(all[k] * N), iw, L * 0.95, Math.min(N - 1, Math.round(all[k] * N))) + '</div>').join('');
      if (html !== last) { last = html; box.innerHTML = html; }
    }, smooth: false};
  },
};

NS.world = {
  render(W) {
    const zones = String(W.opt('zones') || '').split(',').map(x => x.split('=').map(y => y.trim())).filter(x => x[0])
      .map(([name, tz]) => ({name, tz: tz || name}));
    const list = el('div', 'n-world');
    W.body.append(list);
    const max = Math.max(1, Math.floor(W.ih / (W.f * 26)));
    const rows = zones.slice(0, max).map(z => {
      const e = el('div', 'r', `<i class="sun"></i>${nl(z.name)}<span class="df"></span><b class="n-thin"></b>`);
      list.append(e);
      return [z, e];
    });
    if (!rows.length) list.append(el('div', 'empty', 'укажи города в настройках'));
    return {tick(n) {
      const here = -n.getTimezoneOffset();
      for (const [z, e] of rows) {
        const off = tzOffsetMin(z.tz, n);
        if (off == null) { e.lastChild.textContent = '??'; continue; }
        const t = new Date(n.getTime() + off * 60000);
        let h = t.getUTCHours();
        if (W.opt('h12')) h = h % 12 || 12;
        e.lastChild.textContent = p2(h) + ':' + p2(t.getUTCMinutes());
        const dh = (off - here) / 60;
        e.querySelector('.df').textContent = W.compact ? '' : (dh === 0 ? '±0' : (dh > 0 ? '+' : '') + (Math.round(dh * 10) / 10)) + 'Ч';
        e.classList.toggle('night', t.getUTCHours() < 6 || t.getUTCHours() >= 21);
      }
    }, smooth: false};
  },
};

NS.moon = {
  render(W) {
    const b = W.body, iw = W.iw, ih = W.ih;
    const box = el('div', 'n-moon', '<div class="mi"></div><div class="mt"></div>');
    b.append(box);
    const S = Math.min(ih, W.compact ? ih * 0.62 : iw * 0.45), N = 13;
    let last = '';
    return {tick(n) {
      const p = moonPhase(n), key = (p * 400 | 0) + '';
      if (key === last) return;
      last = key;
      const k = Math.cos(2 * Math.PI * p), st = S / N;
      let s = '';
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const u = (x + 0.5) / N * 2 - 1, v = (y + 0.5) / N * 2 - 1;
        if (u * u + v * v > 1) continue;
        const edge = Math.sqrt(1 - v * v), lit = p < 0.5 ? u > k * edge : u < -k * edge;
        s += `<circle cx="${((x + 0.5) * st).toFixed(1)}" cy="${((y + 0.5) * st).toFixed(1)}" r="${(st * 0.36).toFixed(2)}" fill="${lit ? 'var(--fg)' : 'var(--off)'}"/>`;
      }
      box.firstChild.innerHTML = `<svg width="${S}" height="${S}" viewBox="0 0 ${S} ${S}">${s}</svg>`;
      const m = MOON(p);
      box.lastChild.innerHTML = nl(m.name) + nl('освещено ' + m.ill + '%', 'sub') + (W.compact ? '' : nl(m.toFull ? 'до полнолуния ' + m.toFull + ' дн' : 'полнолуние сегодня', 'sub'));
    }, smooth: false};
  },
};

DW.SETS.nothing = NS;

// ================================================================== CMD
const CS = {};
const PROMPT = 'C:\\>';
function cline(W, cmd) { const d = el('div', 'c-pr', `<i>${PROMPT}</i>${esc(cmd)}`); W.body.append(d); return d; }
function cout(W, cls = '') { const d = el('div', 'c-out ' + cls); W.body.append(d); return d; }
function ccur(W) { W.body.append(el('div', 'c-pr c-last', `<i>${PROMPT}</i><u class="c-cur"></u>`)); }
/** Полоса из символов: █ — сколько занято, ░ — свободно. n — ширина в символах. */
const cbar = (v, n) => { const k = Math.round(clamp(v, 0, 1) * n); return '█'.repeat(k) + '░'.repeat(Math.max(0, n - k)); };
const chars = (W, px) => Math.max(4, Math.floor(px / (W.cw || 7)));
const pad = (s, n) => (String(s) + ' '.repeat(n)).slice(0, n);

CS.clock = {
  options: [['check', 'seconds', 'Секунды', true], ['check', 'date', 'Дата', true], ['check', 'h12', '12-часовой формат', false]],
  sizes: [[2, 1], [3, 1], [4, 1], [5, 1], [6, 1], [2, 2], [3, 2], [4, 2], [5, 2], [6, 2], [4, 3]],
  render(W) {
    const sec = W.opt('seconds') !== false, h12 = !!W.opt('h12'), date = W.opt('date') !== false, one = W.rows < 2;
    const lines = one ? 0 : 1 + (date ? 2 : 0) + 1;
    if (!one) cline(W, 'time /t');
    const big = cout(W, 'c-big');
    const dt = !one && date ? (cline(W, 'date /t'), cout(W)) : null;
    if (!one) ccur(W);
    const len = (sec ? 8 : 5) + (h12 ? 3 : 0);
    const lh = 14 * W.f * 0.68 * 1.45;
    big.style.fontSize = Math.min((W.ih - lines * lh) * 0.82, W.iw / (len * 0.6 + (one ? 1.2 : 0.2))) + 'px';
    if (one) big.classList.add('cur-after');
    return {tick(n) {
      big.textContent = hm(n, h12) + (sec ? ':' + p2(n.getSeconds()) : '') + (h12 ? (n.getHours() < 12 ? ' AM' : ' PM') : '');
      if (dt) dt.textContent = DAYS_SHORT[(n.getDay() + 6) % 7].toLowerCase() + ' ' + p2(n.getDate()) + '.' + p2(n.getMonth() + 1) + '.' + n.getFullYear();
    }, smooth: false};
  },
};

CS.weather = {
  render(W) {
    const city = (W.opt('city') || 'Киев').trim(), small = W.cols <= 2;
    cline(W, 'curl wttr.in/' + city.replace(/\s+/g, '+'));
    const out = cout(W, 'c-wx');
    out.innerHTML = `${small ? '' : '<pre class="c-art"></pre>'}<div class="c-txt">загрузка…</div>`;
    const art = out.querySelector('.c-art'), txt = out.querySelector('.c-txt');
    return {destroy: weatherFeed(W, w => {
      if (art) art.textContent = ART[w.kind].join('\n');
      const lines = [w.text, (w.t > 0 ? '+' : '') + w.t + '°C' + (small ? '' : ' (' + (w.feels > 0 ? '+' : '') + w.feels + ')')];
      if (W.opt('details') !== false && !small) lines.push('↗ ' + w.wind + ' м/с', '↓' + w.min + '° ↑' + w.max + '°');
      txt.textContent = lines.join('\n');
    }, e => { txt.textContent = 'curl: (6) ' + String(e.message || e).slice(0, 40); })};
  },
};

CS.system = {
  options: K.system.options.filter(o => o[1] !== 'bars'),
  render(W) {
    if (W.rows >= 2) cline(W, 'systeminfo');
    const out = cout(W, 'c-tbl');
    return {sys(d) {
      if (!d) return;
      const list = d.sys.filter(x => W.opt(x.k) !== false), n = chars(W, W.iw);
      const bw = Math.max(3, n - 11);
      out.innerHTML = list.map(x => `<div class="${x.w ? 'warn' : ''}">${esc(pad(NAMES[x.k], 5))}${cbar(x.v, bw)} ${esc(String(pct(x.v)).padStart(3))}%</div>`).join('') +
        (W.rows >= 2 && W.ih > (list.length + 3) * 14 * W.f * 0.68 * 1.45 ? `<div class="dim">${esc((d.up || '').replace(/^up\s*/, 'работает '))}</div>` : '');
    }};
  },
};

CS.calendar = {
  render(W) {
    let lastDay = '';
    const draw = () => {
      const d = W.now(), Y = d.getFullYear(), M = d.getMonth(), D = d.getDate();
      if (d.toDateString() === lastDay) return;
      lastDay = d.toDateString();
      W.body.innerHTML = '';
      if (W.rows < 3 || W.compact) {
        cline(W, 'date /t');
        const o = cout(W, 'c-day');
        o.innerHTML = `<b>${p2(D)}</b><span>${esc(DAYS[(d.getDay() + 6) % 7])}<br>${esc(MONTHS_GEN[M])} ${Y}</span>`;
        o.querySelector('b').style.fontSize = Math.min(W.ih * 0.5, W.iw * 0.3) + 'px';
        return;
      }
      cline(W, 'cal');
      const head = (MONTHS[M] + ' ' + Y), w = 20;
      let s = ' '.repeat(Math.max(0, Math.floor((w - head.length) / 2))) + esc(head) + '\n' + DAYS_SHORT.join(' ') + '\n';
      const start = (new Date(Y, M, 1).getDay() + 6) % 7, n = new Date(Y, M + 1, 0).getDate();
      let col = 0;
      s += '   '.repeat(start);
      col = start;
      for (let x = 1; x <= n; x++) {
        const t = String(x).padStart(2);
        s += x === D ? `<u>${t}</u>` : t;
        col++;
        s += col % 7 ? ' ' : '\n';
      }
      const o = cout(W, 'c-cal');
      o.innerHTML = s;
      o.style.fontSize = Math.min(W.iw / (w * 0.62), W.ih / 9.5) + 'px';
    };
    draw();
    const it = setInterval(draw, W.ctx.demo ? 100 : 30e3);
    return {destroy: () => clearInterval(it)};
  },
};

CS.progress = {
  options: [['check', 'day', 'День', true], ['check', 'week', 'Неделя', true], ['check', 'month', 'Месяц', true],
    ['check', 'year', 'Год', true]],
  render(W) {
    if (W.rows >= 2) cline(W, 'progress --all');
    const out = cout(W, 'c-tbl');
    const names = {day: 'день', week: 'нед', month: 'мес', year: 'год'};
    let last = '';
    return {tick(n) {
      const Y = n.getFullYear(), M = n.getMonth(), D = n.getDate(), w = (n.getDay() + 6) % 7, part = (a, z) => clamp((n - a) / (z - a), 0, 1);
      const all = {day: part(new Date(Y, M, D), new Date(Y, M, D + 1)), week: part(new Date(Y, M, D - w), new Date(Y, M, D - w + 7)),
                   month: part(new Date(Y, M, 1), new Date(Y, M + 1, 1)), year: part(new Date(Y, 0, 1), new Date(Y + 1, 0, 1))};
      const bw = Math.max(3, chars(W, W.iw) - 12);
      const html = Object.keys(all).filter(k => W.opt(k) !== false).map(k =>
        `<div>${esc(pad(names[k], 5))}${cbar(all[k], bw)} ${esc((all[k] * 100).toFixed(1).padStart(5))}%</div>`).join('');
      if (html !== last) { last = html; out.innerHTML = html; }
    }, smooth: false};
  },
};

CS.uptime = {
  render(W) {
    const one = W.rows < 2;
    if (!one) cline(W, 'net statistics workstation');
    const since = one ? null : cout(W);
    const big = cout(W, 'c-big');
    big.style.fontSize = Math.min(W.ih * (one ? 0.7 : 0.38), W.iw / 5.4) + 'px';
    return {sys(d) {
      if (!d) return;
      const s = d.secs || 0, on = new Date(Date.now() - s * 1000);
      big.textContent = (s >= 86400 ? Math.floor(s / 86400) + 'д ' : '') + p2(Math.floor(s % 86400 / 3600)) + ':' + p2(Math.floor(s % 3600 / 60));
      if (since) since.textContent = 'Статистика с ' + p2(on.getDate()) + '.' + p2(on.getMonth() + 1) + ' ' + hm(on);
    }};
  },
};

CS.battery = {
  render(W) {
    const one = W.rows < 2;
    if (!one) cline(W, 'powercfg /battery');
    const out = cout(W, 'c-tbl');
    return {sys(d) {
      if (!d) return;
      const b = (d.sys || []).find(x => x.k === 'bat'), n = chars(W, W.iw);
      if (!b) { out.textContent = 'Батарея не найдена.'; return; }
      const p = pct(b.v), low = p <= 20 && !d.ac;
      out.innerHTML = `<div class="${low ? 'warn' : ''}">${cbar(b.v, Math.max(3, n - 6))} ${String(p).padStart(3)}%</div>` +
        (one ? '' : `<div>${esc(pad('Питание', 9))}${d.ac ? 'от сети' : 'батарея'}</div><div>${esc(pad('Статус', 9))}${d.ac ? (p >= 100 ? 'заряжена' : 'заряжается') : 'разрядка'}</div>`);
    }};
  },
};

CS.countdown = {
  render(W) {
    const target = cdTarget(W), title = W.opt('title') || 'событие', one = W.rows < 2;
    if (!one) cline(W, 'timeout /t ' + Math.max(0, Math.floor((target - new Date()) / 1000)));
    const big = cout(W, 'c-big'), sub = one ? null : cout(W, 'dim');
    big.style.fontSize = Math.min(W.ih * (one ? 0.6 : 0.34), W.iw / 8) + 'px';
    if (sub) sub.textContent = 'до «' + title + '», ' + target.getDate() + ' ' + MONTHS_GEN[target.getMonth()];
    return {tick(n) {
      let d = Math.max(0, Math.floor((target - n) / 1000));
      const days = Math.floor(d / 86400);
      d %= 86400;
      big.textContent = !days && !d ? 'готово' : (days ? days + 'д ' : '') + p2(Math.floor(d / 3600)) + ':' + p2(Math.floor(d % 3600 / 60)) + ':' + p2(d % 60);
    }, smooth: false};
  },
};

CS.world = {
  render(W) {
    const zones = String(W.opt('zones') || '').split(',').map(x => x.split('=').map(y => y.trim())).filter(x => x[0])
      .map(([name, tz]) => ({name, tz: tz || name}));
    if (W.rows >= 2) cline(W, 'tzutil /l');
    const out = cout(W, 'c-tbl');
    return {tick(n) {
      const here = -n.getTimezoneOffset(), w = Math.max(4, chars(W, W.iw) - 13);
      out.innerHTML = zones.slice(0, Math.max(1, Math.floor(W.ih / (14 * W.f * 0.68 * 1.5)) - 1)).map(z => {
        const off = tzOffsetMin(z.tz, n);
        if (off == null) return `<div>${esc(pad(z.name, w))} ??</div>`;
        const t = new Date(n.getTime() + off * 60000), dh = Math.round((off - here) / 6) / 10;
        return `<div>${esc(pad(z.name, w))}${esc(((dh > 0 ? '+' : '') + dh + 'ч').padStart(6))} ${p2(t.getUTCHours())}:${p2(t.getUTCMinutes())}</div>`;
      }).join('');
    }, smooth: false};
  },
};

CS.notes = {
  render(W) {
    cline(W, 'type ' + String(W.opt('title') || 'заметки').replace(/\s+/g, '_') + '.txt');
    const tx = el('textarea', 'tx');
    tx.spellcheck = false;
    tx.value = W.w.text != null ? W.w.text : 'нажми и пиши…';
    tx.style.fontSize = ({9: 0.72, 11: 0.85, 14: 1.08}[W.opt('fontsize')] || 0.85) + 'em';
    tx.readOnly = !W.ctx.onText || !!W.ctx.editing;
    W.body.append(tx);
    let job;
    tx.addEventListener('input', () => { clearTimeout(job); job = setTimeout(() => W.ctx.onText && W.ctx.onText(W.w.id, tx.value), 600); });
    return {destroy: () => { if (job) { clearTimeout(job); W.ctx.onText && W.ctx.onText(W.w.id, tx.value); } }};
  },
};

CS.bigdate = {
  options: [['check', 'week', 'Номер недели', true]],
  render(W) {
    let last = '';
    return {tick(n) {
      if (n.toDateString() === last) return;
      last = n.toDateString();
      W.body.innerHTML = '';
      cline(W, 'date /t');
      const o = cout(W, 'c-day');
      o.innerHTML = `<b>${p2(n.getDate())}</b><span>${esc(DAYS[(n.getDay() + 6) % 7])}<br>${esc(MONTHS_GEN[n.getMonth()])}` +
        `${W.opt('week') !== false ? '<br>неделя ' + DW._.isoWeek(n) : ''}</span>`;
      o.querySelector('b').style.fontSize = Math.min(W.ih * 0.55, W.iw * 0.38) + 'px';
    }, smooth: false};
  },
};

CS.player = {
  options: [['check', 'bar', 'Полоса времени', true], ['check', 'app', 'Название плеера', true]],
  render(W) {
    const one = W.rows < 2, {playerCore, playerName, fmtT} = DW._;
    if (!one) cline(W, 'nowplaying');
    const out = cout(W, 'c-tbl c-pl');
    const btn = (a, t) => `<u data-a="${a}">${t}</u>`;
    return playerCore(W, (m, pos) => {
      const n = chars(W, W.iw);
      const ctl = btn('prev', '[|&lt;]') + ' ' + btn('play', m && m.playing ? '[||]' : '[&gt;]') + ' ' + btn('next', '[&gt;|]');
      if (!m) { out.innerHTML = `<div class="dim">Нет активного плеера.</div><div>${ctl}</div>`; return; }
      const title = m.title || playerName(m.app), who = [m.artist, W.opt('app') !== false ? playerName(m.app) : ''].filter(Boolean).join(' · ');
      if (one) { out.innerHTML = `<div>${esc(title)}</div><div>${ctl}</div>`; return; }
      let bar = '';
      if (W.opt('bar') !== false && pos != null) {
        const t = fmtT(pos) + '/' + fmtT(m.dur);
        bar = `<div class="dim">${cbar(pos / m.dur, Math.max(4, n - t.length - 1))} ${t}</div>`;
      }
      out.innerHTML = `<div><b>${esc(title)}</b></div>` + (who ? `<div class="dim">${esc(who)}</div>` : '') + bar + `<div>${ctl}</div>`;
    });
  },
};

/** Строка-график из символов ▁▂▃▄▅▆▇█ — последние n значений. */
const spark = (a, n, max) => a.slice(-n).map(v => '▁▂▃▄▅▆▇█'[Math.min(7, Math.round(clamp(v / (max || 1), 0, 1) * 7))]).join('').padStart(n, ' ');
CS.net = {
  options: [['choice', 'unit', 'Скорость в', 'bits', [['bits', 'битах (Мбит/с)'], ['bytes', 'байтах (МБ/с)']]],
    ['check', 'graph', 'График', true], ['entry', 'host', 'Пинг до', '1.1.1.1']],
  render(W) {
    const one = W.rows < 2, bits = W.opt('unit') !== 'bytes', {fmtRate, series} = DW._, dn = series(80);
    if (!one) cline(W, 'ping ' + (W.opt('host') || '1.1.1.1') + ' -t');
    const out = cout(W, 'c-tbl');
    return {sys(d) {
      const n = d && d.net;
      if (!n) { out.textContent = 'Нет данных о сети.'; return; }
      dn.push(n.down);
      const r = v => fmtRate(v, bits).join(' '), ping = n.ping == null ? 'нет ответа' : n.ping + ' мс';
      if (one) { out.innerHTML = `<div>↓ ${r(n.down)}  ↑ ${r(n.up)}</div>`; return; }
      const w = chars(W, W.iw);
      out.innerHTML = `<div>${esc(pad('Получено', 10))}${r(n.down)}</div><div>${esc(pad('Отправлено', 10))}${r(n.up)}</div>` +
        `<div class="${n.ping == null || n.ping > 120 ? 'warn' : ''}">${esc(pad('Пинг', 10))}${ping}</div>` +
        (W.opt('graph') !== false ? `<div class="dim">${spark(dn.a, Math.max(8, w), Math.max(1, ...dn.a))}</div>` : '');
    }};
  },
};
CS.gpu = {
  options: [['check', 'graph', 'График', true]],
  render(W) {
    const one = W.rows < 2, {fmtGB, series} = DW._, hist = series(80);
    if (!one) cline(W, 'nvidia-smi');
    const out = cout(W, 'c-tbl');
    return {sys(d) {
      const g = d && d.gpu;
      if (!g) { out.textContent = 'Видеокарта не найдена.'; return; }
      hist.push(g.load);
      const w = chars(W, W.iw), p = Math.round(g.load * 100);
      const mem = g.total ? fmtGB(g.used) + '/' + fmtGB(g.total) + 'G' : fmtGB(g.used) + 'G';
      const bw = Math.max(3, w - 6 - Math.max(4, mem.length));
      if (one) { out.innerHTML = `<div>GPU ${cbar(g.load, Math.max(3, w - 9))} ${String(p).padStart(3)}%</div>`; return; }
      out.innerHTML = `<div class="dim">${esc(g.name || '')}</div>` +
        `<div class="${p > 90 ? 'warn' : ''}">${pad('GPU', 5)}${cbar(g.load, bw)} ${String(p).padStart(3)}%</div>` +
        (g.total ? `<div>${pad('VRAM', 5)}${cbar(g.used / g.total, bw)} ${mem}</div>` : '') +
        (W.opt('graph') !== false && W.rows > 2 ? `<div class="dim">${spark(hist.a, Math.max(8, w), 1)}</div>` : '');
    }};
  },
};

DW.SETS.cmd = CS;
})();
