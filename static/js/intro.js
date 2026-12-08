/* Заставка при входе (≈1,6 с): как будто в консоли набрали команду запуска — бегут строки процессов, полоса загрузки,
   экран очищается, и открывается окно программы. Раз за сессию окна, щелчок/клавиша — пропустить,
   при prefers-reduced-motion — не показывается. */
'use strict';
(() => {
  const box = document.getElementById('intro');
  if (!box) return;
  let seen = false;
  try { seen = sessionStorage.getItem('dw_intro') === '1'; sessionStorage.setItem('dw_intro', '1'); } catch (e) {}
  if (seen || matchMedia('(prefers-reduced-motion: reduce)').matches) { box.remove(); return; }

  const out = box.querySelector('pre');
  const host = location.host || '127.0.0.1';
  const CMD = 'deskwidgets --start';
  // [текст, пауза после, мс]; null — строка с командой (печатается посимвольно), '%' — полоса загрузки
  const LINES = [
    ['DeskWidgets [версия 2]', 0],
    ['', 40],
    [null, 0],
    [`  [ ok ] сервер            http://${host}`, 70],
    ['  [ ok ] конфиг            загружен', 60],
    ['  [ ok ] WebView2          готов', 60],
    ['  [ ok ] виджеты           на рабочем столе', 70],
    ['%', 0],
    ['  > открываю окно программы...', 120],
  ];
  const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  let html = '', timer = null, stopped = false;
  const cur = '<span class="cur">█</span>';
  const show = (tail = '') => { out.innerHTML = html + tail; };
  const wait = ms => new Promise(r => { timer = setTimeout(r, ms); });

  async function run() {
    for (const [line, pause] of LINES) {
      if (stopped) return;
      if (line === null) {                                   // набор команды
        const pr = '<span class="pr">C:\\DeskWidgets&gt;</span>';
        show(pr + cur);
        await wait(140);
        for (let i = 1; i <= CMD.length; i++) {
          if (stopped) return;
          show(pr + esc(CMD.slice(0, i)) + cur);
          await wait(18 + Math.random() * 22);
        }
        await wait(90);
        html += pr + esc(CMD) + '\n';
        show(cur);
        await wait(110);
        continue;
      }
      if (line === '%') {                                     // полоса загрузки
        const N = 28;
        for (let k = 0; k <= N; k += 2) {
          if (stopped) return;
          show(`  [${'#'.repeat(k)}${'.'.repeat(N - k)}] ${String(Math.round(k / N * 100)).padStart(3)}%` + cur);
          await wait(16);
        }
        html += `  [${'#'.repeat(N)}] 100%\n`;
        continue;
      }
      html += (line.startsWith('  [ ok ]') ? '  [<b> ok </b>]' + esc(line.slice(8)) : esc(line)) + '\n';
      show(cur);
      if (pause) await wait(pause);
    }
    await wait(80);
    finish();
  }
  function finish() {
    if (stopped) return;
    stopped = true;
    clearTimeout(timer);
    box.classList.add('off');                                 // «cls» — экран гаснет ступеньками
    setTimeout(() => box.remove(), 220);
  }
  box.addEventListener('pointerdown', finish);
  addEventListener('keydown', finish, {once: true});
  setTimeout(finish, 4000);                                   // на всякий случай — заставка не должна висеть
  run();
})();
