/* Заставка (≈1,6 с): как будто в консоли набрали команду запуска — бегут строки процессов, полоса загрузки,
   экран очищается, и открывается окно программы. При загрузке страницы — раз за сессию окна; программа на ПК
   повторяет её при открытии окна из трея: прячет окно → {t:'intro', arm:true} (пустая консоль, пока окна не видно),
   показывает → {t:'intro'} (app.js → DWIntro.play). Щелчок/клавиша — пропустить; при prefers-reduced-motion — нет. */
'use strict';
const DWIntro = (() => {
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const CMD = 'deskwidgets --start';
  const lines = () => [
    // [текст, пауза после, мс]; null — строка с командой (печатается посимвольно), '%' — полоса загрузки
    ['DeskWidgets [версия 2]', 0],
    ['', 40],
    [null, 0],
    [`  [ ok ] сервер            http://${location.host || '127.0.0.1'}`, 70],
    ['  [ ok ] конфиг            загружен', 60],
    ['  [ ok ] WebView2          готов', 60],
    ['  [ ok ] виджеты           на рабочем столе', 70],
    ['%', 0],
    ['  > открываю окно программы...', 120],
  ];
  const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const cur = '<span class="cur">█</span>';
  let box = null, run = 0, timer = null;

  function arm() {                       // экран-консоль без анимации (окно ещё не видно)
    if (calm()) return;
    run++;
    clearTimeout(timer);
    box = document.getElementById('intro');
    if (!box) {
      box = document.createElement('div');
      box.id = 'intro';
      box.innerHTML = '<pre></pre>';
      document.body.prepend(box);
    }
    box.classList.remove('off');
    box.querySelector('pre').innerHTML = cur;
    box.onpointerdown = finish;
  }
  async function play() {
    if (calm()) { if (box) box.remove(); box = null; return; }
    arm();
    const me = run, out = box.querySelector('pre');
    const live = () => me === run && box;
    let html = '';
    const show = (tail = '') => { out.innerHTML = html + tail; };
    const wait = ms => new Promise(r => { timer = setTimeout(r, ms); });
    addEventListener('keydown', finish);
    const guard = setTimeout(() => { if (live()) finish(); }, 4000);   // заставка не должна висеть
    for (const [line, pause] of lines()) {
      if (!live()) return;
      if (line === null) {                                   // набор команды
        const pr = '<span class="pr">C:\\DeskWidgets&gt;</span>';
        show(pr + cur);
        await wait(140);
        for (let i = 1; i <= CMD.length; i++) {
          if (!live()) return;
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
          if (!live()) return;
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
    clearTimeout(guard);
    if (live()) finish();
  }
  function finish() {
    removeEventListener('keydown', finish);
    if (!box) return;
    run++;
    clearTimeout(timer);
    const b = box;
    box = null;
    b.classList.add('off');                                   // «cls» — экран гаснет ступеньками
    setTimeout(() => { if (box !== b) b.remove(); }, 220);
  }

  // при загрузке страницы — раз за сессию окна (перезагрузка страницы заставку не повторяет)
  let seen = false;
  try { seen = sessionStorage.getItem('dw_intro') === '1'; sessionStorage.setItem('dw_intro', '1'); } catch (e) {}
  const first = document.getElementById('intro');
  if (seen || calm()) { if (first) first.remove(); }
  else play();
  return {arm, play, finish};
})();
