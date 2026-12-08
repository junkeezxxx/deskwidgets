/* Заставка при входе (по мотивам VIBE STORE): надпись DESK / WIDGETS собирается из разлетевшихся ASCII-символов,
   вокруг — глитч-полосы по эллипсу; потом «гаснет», как экран ЭЛТ. Раз за сессию окна, щелчок/клавиша — пропустить,
   при prefers-reduced-motion — не показывается. */
'use strict';
(() => {
  const box = document.getElementById('intro');
  if (!box) return;
  let seen = false;
  try { seen = sessionStorage.getItem('dw_intro') === '1'; sessionStorage.setItem('dw_intro', '1'); } catch (e) {}
  if (seen || matchMedia('(prefers-reduced-motion: reduce)').matches) { box.remove(); return; }

  const cv = box.querySelector('canvas'), g = cv.getContext('2d');
  const css = getComputedStyle(document.documentElement);
  const pick = (k, d) => (css.getPropertyValue(k) || '').trim() || d;
  const BG = pick('--bg', '#0c0c0c'), C1 = pick('--accent', '#f2f2f2'), C2 = pick('--text-2', pick('--text', '#cccccc')),
        C3 = pick('--muted', '#767676');
  const RAMP = '@#%&8$WM', SCR = '!<>-_\\/[]{}=+*^?#01';
  const CELL_W = 6, CELL_H = 9, T_IN = 0.25, T_FLY = 1.5, T_HOLD = 2.6, T_OUT = 3.0;
  let W, H, cols, rows, dpr, parts = [], streaks = [], t0 = performance.now(), skipAt = null, done = false;

  function layout() {
    dpr = Math.min(2, devicePixelRatio || 1);
    W = innerWidth; H = innerHeight;
    cv.width = W * dpr; cv.height = H * dpr;
    cols = Math.floor(W / CELL_W); rows = Math.floor(H / CELL_H);
    // цели — клетки, закрашенные надписью в маленьком холсте cols × rows
    const off = document.createElement('canvas');
    off.width = cols; off.height = rows;
    const o = off.getContext('2d');
    const lines = [['DESK', 1], ['WIDGETS', 2]];
    let fs = rows * 0.36;
    o.font = `italic 900 ${fs}px 'Arial Black','Segoe UI Black',Impact,sans-serif`;
    o.letterSpacing = Math.round(fs * 0.06) + 'px';
    const wmax = Math.max(...lines.map(([s]) => o.measureText(s).width));
    if (wmax > cols * 0.78) fs *= cols * 0.78 / wmax;
    o.font = `italic 900 ${fs}px 'Arial Black','Segoe UI Black',Impact,sans-serif`;
    o.textAlign = 'center'; o.textBaseline = 'middle';
    o.letterSpacing = Math.round(fs * 0.06) + 'px';     // шрифт сменился — заново
    const map = [];
    lines.forEach(([s, n], i) => {
      o.clearRect(0, 0, cols, rows);
      o.fillText(s, cols / 2, rows / 2 + (i - 0.5) * fs * 0.9);
      const d = o.getImageData(0, 0, cols, rows).data;
      for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) if (d[(y * cols + x) * 4 + 3] > 96) map.push([x, y, n]);
    });
    parts = map.map(([x, y, n]) => {
      const a = Math.random() * Math.PI * 2, r = Math.max(cols, rows) * (0.55 + Math.random() * 0.5);
      return {tx: x, ty: y, n, sx: cols / 2 + Math.cos(a) * r, sy: rows / 2 + Math.sin(a) * r * 0.6,
              d: T_IN + Math.random() * 0.55 + (x / cols) * 0.35, ch: SCR[Math.random() * SCR.length | 0]};
    });
    streaks = Array.from({length: 90}, () => {
      const a = Math.random() * Math.PI * 2, k = 0.9 + Math.random() * 0.25;
      return {x: cols / 2 + Math.cos(a) * cols * 0.44 * k, y: rows / 2 + Math.sin(a) * rows * 0.4 * k,
              len: 2 + (Math.random() * 10 | 0), ch: '-=_~'[Math.random() * 4 | 0], d: Math.random() * 0.8,
              hot: Math.random() < 0.25, ph: Math.random() * 6};
    });
  }

  const ease = p => 1 - Math.pow(1 - p, 3);
  function frame(now) {
    if (done) return;
    let t = (now - t0) / 1000;
    if (skipAt != null) t = Math.max(t, T_HOLD + (now - skipAt) / 1000);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = BG;
    g.fillRect(0, 0, W, H);
    // выключение экрана: изображение сжимается в полоску, потом в точку
    const out = Math.max(0, (t - T_HOLD) / (T_OUT - T_HOLD));
    if (out > 0) {
      const sy = Math.max(0.006, 1 - ease(Math.min(1, out * 1.6))), sx = out > 0.62 ? Math.max(0, 1 - (out - 0.62) / 0.38) : 1;
      g.translate(W / 2, H / 2); g.scale(sx, sy); g.translate(-W / 2, -H / 2);
    }
    g.font = `700 ${CELL_H}px 'Cascadia Mono',Consolas,monospace`;
    g.textBaseline = 'top';
    // глитч-полосы по эллипсу
    for (const s of streaks) {
      if (t < s.d) continue;
      const fl = Math.sin(t * 9 + s.ph) > -0.3 ? 1 : 0.25;
      g.globalAlpha = Math.min(1, (t - s.d) * 3) * fl * (s.hot ? 0.9 : 0.35);
      g.fillStyle = s.hot ? C2 : C3;
      const jx = Math.random() < 0.02 ? (Math.random() * 6 - 3 | 0) : 0;
      g.fillText(s.ch.repeat(s.len), (s.x + jx) * CELL_W, s.y * CELL_H);
    }
    // буквы
    const glitchRow = t > T_FLY && Math.random() < 0.08 ? (Math.random() * rows | 0) : -1;
    for (const p of parts) {
      const k = Math.max(0, Math.min(1, (t - p.d) / 0.7));
      if (k <= 0) continue;
      const e = ease(k);
      let x = p.sx + (p.tx - p.sx) * e, y = p.sy + (p.ty - p.sy) * e;
      if (p.ty === glitchRow || p.ty === glitchRow + 1) x += 3;
      let ch;
      if (k < 1 || Math.random() < 0.015) ch = SCR[Math.random() * SCR.length | 0];
      else ch = RAMP[(p.tx + p.ty * 3) % RAMP.length];
      g.globalAlpha = 0.25 + 0.75 * e;
      g.fillStyle = p.n === 1 ? C1 : C3;
      g.fillText(ch, x * CELL_W, y * CELL_H);
    }
    g.globalAlpha = 1;
    if (t >= T_OUT) return finish();
    requestAnimationFrame(frame);
  }
  function finish() {
    if (done) return;
    done = true;
    box.classList.add('off');
    setTimeout(() => box.remove(), 260);
  }
  function skip() { if (skipAt == null) skipAt = performance.now(); }
  box.addEventListener('pointerdown', skip);
  addEventListener('keydown', skip, {once: true});
  addEventListener('resize', layout);
  layout();
  requestAnimationFrame(frame);
  setTimeout(finish, 6000);                 // на всякий случай — заставка не должна висеть
})();
