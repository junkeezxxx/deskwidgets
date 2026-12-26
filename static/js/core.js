/* DeskWidgets — движок виджетов: темы, глобальные стили и отрисовка каждого вида виджета.
   Используется везде: окно виджета на рабочем столе (w.html), режим редактирования (edit.html)
   и предпросмотр в настройщике (index.html).

   DW.mount(el, widget, ctx) рисует виджет внутри el (размер el = ячейки × размер ячейки) и возвращает
   {sys(data), destroy()}. ctx: {skin, gap, editing, sys, onText(id, text), onMenu()}. */
'use strict';
const DW = (() => {

// ------------------------------------------------------------------ темы и стили
/* g — группа для фильтра в настройщике: dark, light, bright (яркий фон), neon (тёмный фон, светящийся текст). */
const PRESETS = {
  nothing:       {g: 'dark', name: 'Nothing', card: '#161616', fg: '#ffffff', sub: '#8a8a8a', accent: '#d71921', note: '#ffffff', red: '#d71921'},
  nothing_light: {g: 'light', name: 'Nothing светл.', card: '#f2f2f2', fg: '#111111', sub: '#6e6e6e', accent: '#d71921', note: '#111111', red: '#d71921'},
  // тёмные
  dark:          {g: 'dark', name: 'Графит', card: '#17181b', fg: '#ececec', sub: '#8b8d93', accent: '#9aa4b5', note: '#c9ced8'},
  amoled:        {g: 'dark', name: 'AMOLED', card: '#000000', fg: '#f2f2f2', sub: '#7c7c80', accent: '#5a86e0', note: '#8fb0f0'},
  cmd:           {g: 'dark', name: 'CMD', card: '#0c0c0c', fg: '#cccccc', sub: '#7c7c7c', accent: '#f2f2f2', note: '#cccccc'},
  midnight:      {g: 'dark', name: 'Полночь', card: '#0d1626', fg: '#e1e8f5', sub: '#7f8fae', accent: '#4f7fd9', note: '#8fb0f0'},
  terminal:      {g: 'dark', name: 'Терминал', card: '#0a0f0c', fg: '#cfe8d5', sub: '#6f8a76', accent: '#5fbf7f', note: '#8fcf9c'},
  amber:         {g: 'dark', name: 'Янтарь', card: '#110d08', fg: '#f0dcb4', sub: '#978462', accent: '#e3b35a', note: '#e3b35a'},
  ocean:         {g: 'dark', name: 'Океан', card: '#06283d', fg: '#e3f4fb', sub: '#83aec2', accent: '#2ec4e6', note: '#9be3f5'},
  forest:        {g: 'dark', name: 'Лес', card: '#12291d', fg: '#e6f3e8', sub: '#8aab93', accent: '#7ed957', note: '#b9e8a5'},
  wine:          {g: 'dark', name: 'Вино', card: '#33101d', fg: '#fbe6ec', sub: '#c08f9e', accent: '#ff5c7a', note: '#ffb0bf'},
  coffee:        {g: 'dark', name: 'Кофе', card: '#2a1d15', fg: '#f6e9dc', sub: '#b3967f', accent: '#e59a55', note: '#f0c498'},
  purple:        {g: 'dark', name: 'Фиолетовый', card: '#2a1747', fg: '#f3e9ff', sub: '#b39ad6', accent: '#bf5af2', note: '#ff9ff3'},
  sunset:        {g: 'dark', name: 'Закат', card: '#3b1d1a', fg: '#fff1e6', sub: '#d5a38f', accent: '#ff9f0a', note: '#ffcc00'},
  // светлые
  light:         {g: 'light', name: 'Светлый', card: '#f1f2f4', fg: '#16181d', sub: '#646973', accent: '#3d63b8', note: '#3d63b8'},
  cmd_light:     {g: 'light', name: 'CMD светлый', card: '#f2f2f2', fg: '#0c0c0c', sub: '#6a6a6a', accent: '#0c0c0c', note: '#0c0c0c'},
  paper:         {g: 'light', name: 'Бумага', card: '#ece8df', fg: '#2a2722', sub: '#6e675d', accent: '#8a6a3a', note: '#8a6a3a'},
  mint:          {g: 'light', name: 'Мята', card: '#d8f5e9', fg: '#0d3b2e', sub: '#41705f', accent: '#008060', note: '#008060'},
  sky:           {g: 'light', name: 'Небо', card: '#d9ecff', fg: '#0c2b4a', sub: '#476a8c', accent: '#0a6cd6', note: '#0a6cd6'},
  lavender:      {g: 'light', name: 'Лаванда', card: '#e8e0ff', fg: '#2a1a55', sub: '#66588f', accent: '#7440e0', note: '#7440e0'},
  rose:          {g: 'light', name: 'Розовый', card: '#fde0ea', fg: '#4a1427', sub: '#8d5467', accent: '#d81b4f', note: '#d81b4f'},
  peach:         {g: 'light', name: 'Персик', card: '#ffe3d1', fg: '#47200c', sub: '#8a5a41', accent: '#cc4a0c', note: '#cc4a0c'},
  lemon:         {g: 'light', name: 'Лимонад', card: '#fff6bf', fg: '#3a3000', sub: '#746617', accent: '#a35c00', note: '#a35c00'},
  // яркие: сочный фон на всю карточку
  b_red:         {g: 'bright', name: 'Алый', card: '#d71921', fg: '#ffffff', sub: '#ffecec', accent: '#ffe45c', note: '#ffffff'},
  b_coral:       {g: 'bright', name: 'Коралл', card: '#ff6b57', fg: '#2b0703', sub: '#54160d', accent: '#5a0096', note: '#2b0703'},
  b_orange:      {g: 'bright', name: 'Апельсин', card: '#ff8a00', fg: '#241200', sub: '#4d2800', accent: '#a8001c', note: '#241200'},
  b_yellow:      {g: 'bright', name: 'Жёлтый', card: '#ffd400', fg: '#1a1600', sub: '#574a00', accent: '#c81400', note: '#1a1600'},
  b_lime:        {g: 'bright', name: 'Лайм', card: '#b8f000', fg: '#141c00', sub: '#435700', accent: '#6a00d6', note: '#141c00'},
  b_green:       {g: 'bright', name: 'Зелёный', card: '#00c853', fg: '#00210d', sub: '#00401a', accent: '#5200c2', note: '#00210d'},
  b_teal:        {g: 'bright', name: 'Бирюза', card: '#00c9b7', fg: '#00231f', sub: '#00453f', accent: '#8a00b8', note: '#00231f'},
  b_cyan:        {g: 'bright', name: 'Голубой', card: '#35c3ff', fg: '#00202e', sub: '#004461', accent: '#b3003c', note: '#00202e'},
  b_blue:        {g: 'bright', name: 'Синий', card: '#0a5cff', fg: '#ffffff', sub: '#e6efff', accent: '#ffe14a', note: '#ffffff'},
  b_ultra:       {g: 'bright', name: 'Ультрамарин', card: '#3a1cff', fg: '#ffffff', sub: '#dad5ff', accent: '#5dffc4', note: '#ffffff'},
  b_violet:      {g: 'bright', name: 'Фиалка', card: '#8a2be2', fg: '#ffffff', sub: '#f0dfff', accent: '#ffe14a', note: '#ffffff'},
  b_fuchsia:     {g: 'bright', name: 'Фуксия', card: '#d4009a', fg: '#ffffff', sub: '#fff0fa', accent: '#ffe95c', note: '#ffffff'},
  b_pink:        {g: 'bright', name: 'Барби', card: '#ff5fa8', fg: '#2e0016', sub: '#57042e', accent: '#5500b3', note: '#2e0016'},
  // неоновые: тёмный фон, светящиеся цифры и текст
  n_lime:        {g: 'neon', name: 'Неон лайм', card: '#0b0d08', fg: '#b6ff00', sub: '#86a63f', accent: '#ffffff', note: '#b6ff00'},
  n_green:       {g: 'neon', name: 'Неон зелёный', card: '#060d09', fg: '#00ff85', sub: '#3fa673', accent: '#ffffff', note: '#00ff85'},
  n_cyan:        {g: 'neon', name: 'Неон голубой', card: '#060c10', fg: '#00e5ff', sub: '#3f98a6', accent: '#ff2e93', note: '#00e5ff'},
  n_blue:        {g: 'neon', name: 'Неон синий', card: '#070a14', fg: '#5c93ff', sub: '#6a80b8', accent: '#00ffc8', note: '#5c93ff'},
  n_violet:      {g: 'neon', name: 'Неон фиолетовый', card: '#0c0714', fg: '#bb7bff', sub: '#8f6bb8', accent: '#ffe600', note: '#bb7bff'},
  n_pink:        {g: 'neon', name: 'Неон розовый', card: '#12060d', fg: '#ff4fa3', sub: '#b0628a', accent: '#00e5ff', note: '#ff4fa3'},
  n_orange:      {g: 'neon', name: 'Неон оранжевый', card: '#110904', fg: '#ff7a1a', sub: '#b0714a', accent: '#ffe600', note: '#ff7a1a'},
  n_yellow:      {g: 'neon', name: 'Неон жёлтый', card: '#0e0d05', fg: '#ffe600', sub: '#a3963f', accent: '#ff3b30', note: '#ffe600'},
  n_cyber:       {g: 'neon', name: 'Киберпанк', card: '#1a0b2e', fg: '#00f0ff', sub: '#7f8fd0', accent: '#ff2bd6', note: '#00f0ff'},
  n_synth:       {g: 'neon', name: 'Синтвейв', card: '#241046', fg: '#ff7af5', sub: '#b795dd', accent: '#ffd319', note: '#ff7af5'},
  glass:         {name: 'Стекло', card: '#ffffff', fg: '#ffffff', sub: '#e4e9f2', accent: '#ffffff', note: '#ffd60a', red: '#ff453a'},
};
// Тёмная тема ↔ светлая — для «как в Windows» (системная тема приложений). Яркие от неё не зависят.
const TO_LIGHT = {nothing: 'nothing_light', terminal: 'mint', midnight: 'sky', dark: 'light', amoled: 'light', amber: 'paper',
                  cmd: 'cmd_light', ocean: 'sky', forest: 'mint', wine: 'rose', coffee: 'paper', purple: 'lavender', sunset: 'peach',
                  n_lime: 'nothing_light', n_green: 'mint', n_cyan: 'sky', n_blue: 'sky', n_violet: 'lavender', n_pink: 'rose',
                  n_orange: 'peach', n_yellow: 'lemon', n_cyber: 'lavender', n_synth: 'lavender'};
const TO_DARK = {nothing_light: 'nothing', light: 'dark', paper: 'amber', cmd_light: 'cmd', mint: 'forest', sky: 'ocean',
                 lavender: 'purple', rose: 'wine', peach: 'sunset', lemon: 'coffee'};
// Глобальные стили: меняют не только цвета, но и то, КАК рисуются виджеты. tags — для фильтра в настройщике.
const SKINS = {
  nothing: {name: 'Nothing OS', hint: 'свой набор: точечные цифры, графики из точек, красная точка', tags: ['dark', 'dots'],
            style: {preset: 'nothing', font: null, radius: 26, frame: false}, kind_preset: {},
            opt: {'bigdate.font': 'dots', 'calendar.past': true}},
  cmd:     {name: 'CMD', hint: 'свой набор: каждый виджет — вывод команды в консоли', tags: ['dark', 'mono'],
            style: {preset: 'cmd', font: 'Cascadia Mono', radius: 0, frame: false}, kind_preset: {}, opt: {}},
};
/** Свои наборы виджетов у стилей: SETS[skin][kind] = {render(W), options?, sizes?} — заполняет sets.js.
    Нет своего — рисуется общий виджет (R[kind]) в цветах стиля. */
const SETS = {};
/** Стиль виджета: свой (w.skin) или общий. */
function skinOf(w, skin) { return w && w.skin && SKINS[w.skin] ? w.skin : skin; }
function setOf(kind, skin) { return (SETS[skin] || {})[kind] || null; }
/** Параметры вида для стиля: свой набор может заменить их целиком. */
function optionsFor(kind, skin) {
  const s = setOf(kind, skin);
  return s && s.options || (KINDS[kind] || {options: []}).options;
}
const MONO_FONTS = ['JetBrains Mono', 'Cascadia Mono', 'Cascadia Code', 'Departure Mono', 'Consolas', 'Lucida Console', 'Courier New'];
const FONT_CHOICES = MONO_FONTS.concat(['Segoe UI', 'Segoe UI Variable Display', 'Bahnschrift', 'Calibri', 'Arial',
                                         'Verdana', 'Trebuchet MS', 'Georgia']);
const SANS = "'SF Pro Display','Segoe UI Variable Display','Segoe UI',system-ui,sans-serif";
const THIN = "'Segoe UI Light','Segoe UI Variable Display Light','Segoe UI Semilight','Bahnschrift Light','Helvetica Neue',sans-serif";
const SERIF = "'Bodoni MT','DM Serif Display','Playfair Display',Georgia,'Times New Roman',serif";
const MONO = "'Cascadia Mono','JetBrains Mono',Consolas,'SF Mono',Menlo,monospace";
const DEFAULT_STYLE = {preset: 'nothing', colors: {}, radius: 26, opacity: 0.95, font: 'Cascadia Mono', frame: false,
                       transparent: false, glass: false};
const COLOR_KEYS = [['card', 'Фон'], ['fg', 'Текст'], ['sub', 'Подписи'], ['accent', 'Акцент']];

const FACES = [['face_date', 'циферблат: дата'], ['face_scallop', 'циферблат: волна'], ['face_dots', 'циферблат: точки'], ['face_orbit', 'циферблат: орбиты'], ['face_square', 'циферблат: квадрат'],
  ['face_combo', 'стрелки + цифры'], ['face_hybrid', 'гибрид AM/PM'], ['face_double', 'двойные стрелки'],
  ['face_wide', 'широкий циферблат'], ['face_roman', 'римские цифры'], ['face_rings', 'кольца'],
  ['face_minimal', 'минимализм'], ['face_radar', 'радар']];

const BARS = ['choice', 'bars', 'Вид полос', 'ascii', [['ascii', '#####.....'], ['block', '█████░░░░░'], ['pipe', '|||||·····'],
  ['pill', 'пилюля (Nothing)'], ['capsule', 'капсула']]];
// Виды виджетов: размеры в ячейках (колонки × ряды), «эталонный» размер карточки для масштаба шрифтов
// (ref — обычный, refc — узкий 2×N) и параметры для настройщика: [тип, ключ, подпись, по умолчанию, варианты].
const KINDS = {
  clock: {title: 'Часы', icon: 'clk', def: [4, 2], ref: [290, 130], refc: [140, 110],
    sizes: [[2, 2], [3, 2], [4, 2], [5, 2], [6, 2], [4, 1], [5, 1], [6, 1], [4, 3], [6, 3]],
    options: [
      ['choice', 'digits', 'Цифры', 'tiles', [['tiles', 'плитки'], ['serif', 'с засечками'], ['dots', 'мелкие точки'],
        ['thin', 'тонкие цифры'],
        ['sans', 'крупный шрифт'], ['analog', 'стрелочные'], ['plain', 'обычным шрифтом'],
        ['segment', 'LED-сегменты'], ['flip', 'перекидные карточки'], ['neon', 'неон'], ['outline', 'контур'],
        ['binary', 'двоичные'], ['words', 'словами']].concat(FACES)],
      ['choice', 'colon', 'Двоеточие', 'auto', [['auto', 'авто'], ['on', 'показывать'], ['off', 'скрыть']]],
      ['check', 'h12', '12-часовой формат (AM/PM)', false],
      ['check', 'seconds', 'Показывать секунды', false],
      ['check', 'date', 'Показывать дату', true],
      ['choice', 'align', 'Выравнивание', 'auto', [['auto', 'авто'], ['w', 'по левому краю'], ['center', 'по центру']]]]},
  weather: {title: 'Погода', icon: 'wth', def: [4, 2], ref: [290, 178], refc: [140, 150],
    sizes: [[2, 2], [3, 2], [4, 2], [5, 2], [6, 2], [4, 3], [5, 3]],
    options: [['place', 'city', 'Место для прогноза', 'Киев'], ['check', 'art', 'Рисунок погоды', true],
      ['check', 'details', 'Подробности (ощущается, ветер, мин/макс)', true]]},
  system: {title: 'Система', icon: 'sys', def: [4, 2], ref: [290, 170], refc: [130, 170],
    sizes: [[2, 2], [2, 3], [2, 4], [3, 2], [4, 2], [5, 2], [4, 3]],
    options: [['check', 'cpu', 'Процессор', true], ['check', 'ram', 'Память', true], ['check', 'disk', 'Диск C:', true],
      ['check', 'bat', 'Батарея (если есть)', true], BARS]},
  // countdown, world, moon, progress — ниже (Object.assign), чтобы порядок в списке «добавить» был после основных
  calendar: {title: 'Календарь', icon: 'cal', def: [4, 3], ref: [270, 250], refc: [150, 150],
    sizes: [[2, 2], [3, 3], [4, 3], [4, 4], [5, 3], [5, 4]],
    options: [['choice', 'first', 'Неделя начинается с', '0', [['0', 'понедельника'], ['6', 'воскресенья']]],
      ['check', 'weekends', 'Выделять выходные', true], ['check', 'past', 'Приглушать прошедшие дни', true]]},
  notes: {title: 'Заметки', icon: 'txt', def: [3, 2], ref: [220, 170], refc: [150, 170],
    sizes: [[2, 2], [2, 3], [2, 4], [3, 2], [3, 3], [4, 2], [4, 3], [4, 4], [5, 3]],
    options: [['entry', 'title', 'Заголовок', 'заметки'],
      ['choice', 'fontsize', 'Размер текста', '11', [['9', 'мелкий'], ['11', 'обычный'], ['14', 'крупный']]]]},
  web: {title: 'Сайт', icon: '</>', def: [4, 3], ref: [290, 200], refc: [150, 170],
    sizes: [[2, 2], [3, 2], [4, 2], [3, 3], [4, 3], [4, 4], [5, 3], [5, 4], [6, 4]],
    options: [['entry', 'src', 'Адрес страницы', 'https://'], ['check', 'header', 'Заголовок с адресом', true]]},
};
// убранные виды цифр → ближайший оставшийся
const OLD_MODES = {ndot: 'thin', ascii: 'tiles', block: 'tiles', bubbles: 'tiles', face_rays: 'face_dots'};
Object.assign(KINDS, {
  countdown: {title: 'Обратный отсчёт', icon: 'cdn', def: [4, 2], ref: [290, 130], refc: [140, 120],
    sizes: [[2, 2], [3, 2], [4, 2], [5, 2], [4, 1], [5, 1], [6, 1]],
    options: [['entry', 'title', 'Событие', 'Новый год'], ['entry', 'date', 'Когда (ГГГГ-ММ-ДД ЧЧ:ММ)', ''],
      ['check', 'seconds', 'Показывать секунды', true]]},
  world: {title: 'Мировое время', icon: 'utc', def: [4, 2], ref: [290, 150], refc: [140, 150],
    sizes: [[2, 2], [2, 3], [3, 2], [4, 2], [4, 3], [5, 2]],
    options: [['entry', 'zones', 'Города: Название=Зона, …', 'Лондон=Europe/London, Нью-Йорк=America/New_York, Токио=Asia/Tokyo'],
      ['check', 'h12', '12-часовой формат', false]]},
  moon: {title: 'Луна', icon: 'moo', def: [2, 2], ref: [240, 140], refc: [140, 140],
    sizes: [[2, 2], [3, 2], [4, 2]], options: []},
  progress: {title: 'Прогресс', icon: 'pct', def: [4, 2], ref: [290, 150], refc: [140, 160],
    sizes: [[2, 2], [2, 3], [3, 2], [4, 2], [4, 3]],
    options: [['check', 'day', 'День', true], ['check', 'week', 'Неделя', true], ['check', 'month', 'Месяц', true],
      ['check', 'year', 'Год', true], BARS]},
});
// В духе «точечных» виджетов телефона: таймер-циферблат, круглая погода, крупная дата, время работы ПК, батарея.
// round — карточка круглая (на вытянутых размерах — капсула).
Object.assign(KINDS, {
  timer: {title: 'Таймер', icon: 'tmr', def: [2, 2], ref: [270, 130], refc: [140, 140], round: true,
    sizes: [[2, 2], [3, 2], [4, 2]],
    options: [['entry', 'min', 'Минут', '25'], ['check', 'sound', 'Сигнал в конце', true]]},
  wround: {title: 'Погода · круг', icon: 'wdt', def: [2, 2], ref: [270, 130], refc: [140, 140], round: true,
    sizes: [[2, 2], [3, 2], [4, 2]], options: [['place', 'city', 'Место для прогноза', 'Киев']]},
  bigdate: {title: 'Дата', icon: 'day', def: [2, 2], ref: [270, 130], refc: [140, 140],
    sizes: [[2, 2], [3, 2], [4, 2]],
    options: [['choice', 'font', 'Цифры', 'serif', [['serif', 'с засечками'], ['dots', 'из точек'], ['thin', 'тонкие']]],
      ['check', 'week', 'Номер недели', true]]},
  uptime: {title: 'Время работы ПК', icon: 'upt', def: [2, 2], ref: [270, 130], refc: [140, 140],
    sizes: [[2, 1], [3, 1], [2, 2], [3, 2], [4, 2]], options: []},
  battery: {title: 'Батарея', icon: 'bat', def: [2, 2], ref: [270, 130], refc: [140, 140],
    sizes: [[2, 1], [3, 1], [2, 2], [3, 2], [4, 2]], options: []},
});
// Фото: картинка на всю карточку; положение (px, py — 0…1) и масштаб (zoom) настраиваются перетаскиванием в настройщике.
KINDS.photo = {title: 'Фото', icon: 'img', def: [2, 2], ref: [270, 130], refc: [140, 140], bare: true,
  sizes: Array.from({length: 81}, (_, i) => [i % 9 + 1, Math.floor(i / 9) + 1]),   // любой от 1×1 до 9×9
  options: [['photo', 'pic', 'Фото', ''], ['choice', 'fit', 'Как вписать', 'cover', [['cover', 'заполнить карточку'],
    ['contain', 'показать целиком']]], ['entry', 'caption', 'Подпись', '']]};
// Папка приложений, как на телефоне: значки приложений ПК (список и картинки присылает программа), нажатие —
// запуск на ПК. opt.apps = [{id, name, ic}] — ic = sha1 значка (/api/appicon/<ic>.png).
KINDS.folder = {title: 'Папка', icon: 'app', def: [2, 2], ref: [270, 130], refc: [140, 140],
  sizes: [[2, 1], [3, 1], [4, 1], [2, 2], [3, 2], [4, 2], [2, 3], [3, 3], [4, 3], [4, 4], [6, 2], [6, 3]],
  options: [['apps', 'apps', 'Приложения', []], ['entry', 'title', 'Название', 'Приложения'],
    ['check', 'names', 'Подписи под значками', true], ['check', 'mono', 'Значки в оттенках серого', false]]};
// Плеер: что играет на ПК (данные — в sys.media от программы, обложка — сообщением art), кнопки ⏮ ⏯ ⏭.
KINDS.player = {title: 'Плеер', icon: 'mus', def: [4, 2], ref: [270, 130], refc: [140, 140],
  sizes: [[2, 1], [3, 1], [4, 1], [5, 1], [2, 2], [3, 2], [4, 2], [5, 2], [6, 2]],
  options: [['check', 'art', 'Обложка', true], ['check', 'bar', 'Полоса времени', true], ['check', 'app', 'Название плеера', true]]};
// Сеть и видеокарта: данные — sys.net {down, up (байт/с), ping, host} и sys.gpu {load, name, used, total, eng} от программы.
const SIZES_PC = [[2, 1], [3, 1], [4, 1], [2, 2], [3, 2], [4, 2], [6, 2]];
KINDS.net = {title: 'Сеть', icon: 'net', def: [4, 2], ref: [270, 130], refc: [140, 140], sizes: SIZES_PC,
  options: [['choice', 'unit', 'Скорость в', 'bits', [['bits', 'битах (Мбит/с)'], ['bytes', 'байтах (МБ/с)']]],
    ['check', 'graph', 'График', true], ['check', 'ping', 'Пинг', true], ['entry', 'host', 'Пинг до', '1.1.1.1']]};
KINDS.gpu = {title: 'Видеокарта', icon: 'gpu', def: [4, 2], ref: [270, 130], refc: [140, 140], sizes: SIZES_PC,
  options: [['check', 'graph', 'График', true], ['check', 'vram', 'Видеопамять', true], ['check', 'name', 'Название', true]]};
// Микшер (громкость по программам) и переключатели (как шторка телефона): данные — sys.audio / sys.qs от программы.
KINDS.mixer = {title: 'Микшер', icon: 'mix', def: [4, 3], ref: [270, 130], refc: [140, 140],
  sizes: [[3, 2], [4, 2], [3, 3], [4, 3], [4, 4], [5, 3], [6, 3], [6, 4]],
  options: [['check', 'master', 'Общая громкость', true], ['check', 'idle', 'Программы без звука тоже', true]]};
// Устройства: заряд беспроводных (G HUB / HID++ / Bluetooth) и что подключено проводом — sys.devs от программы.
KINDS.devices = {title: 'Устройства', icon: 'dev', def: [4, 2], ref: [270, 130], refc: [140, 140],
  sizes: [[2, 1], [3, 1], [4, 1], [6, 1], [2, 2], [3, 2], [4, 2], [3, 3], [4, 3], [4, 4], [6, 2], [6, 3]],
  options: [['check', 'wired', 'Устройства без заряда (провод, приёмник)', true], ['check', 'bar', 'Полоса заряда', true],
    ['check', 'hours', 'Сколько часов осталось (если известно)', true], ['check', 'pics', 'Картинки устройств', true],
    ['devimgs', 'imgs', 'Картинки устройств', {}]]};
const QS = [['mute', 'Звук', true], ['theme', 'Тема', true], ['power', 'Питание', true], ['icons', 'Значки', true],
  ['lock', 'Блокировка', true], ['snip', 'Скриншот', true], ['bin', 'Корзина', false], ['taskmgr', 'Диспетчер', false],
  ['settings', 'Параметры', false]];
KINDS.toggles = {title: 'Переключатели', icon: 'qs', def: [4, 2], ref: [270, 130], refc: [140, 140],
  sizes: [[2, 1], [3, 1], [4, 1], [6, 1], [2, 2], [3, 2], [4, 2], [4, 3], [6, 2]],
  options: [['check', 'vol', 'Ползунок громкости', true]].concat(QS.map(([k, n, on]) => ['check', 'q_' + k, n, on]))};
// Курсы валют и криптовалют: open.er-api.com (обычные валюты), CoinGecko (крипта и графики) — прямо из страницы.
KINDS.rates = {title: 'Курсы', icon: 'cur', def: [4, 2], ref: [270, 130], refc: [140, 140],
  sizes: [[2, 1], [3, 1], [4, 1], [2, 2], [3, 2], [4, 2], [3, 3], [4, 3], [6, 2]],
  options: [['entry', 'pairs', 'Пары через запятую (USD/UAH, BTC/USD, ETH/EUR…)', 'USD/UAH, EUR/UAH, BTC/USD'],
    ['check', 'chart', 'График за 7 дней', true]]};
// Будильник: opt.alarms = [{id, t:'ЧЧ:ММ', days:[0..6 — пн…вс, пусто — каждый день], on, label}]; звонит программа на ПК.
KINDS.alarm = {title: 'Будильник', icon: 'alm', def: [2, 2], ref: [270, 130], refc: [140, 140],
  sizes: [[2, 1], [3, 1], [4, 1], [2, 2], [3, 2], [4, 2], [2, 3], [3, 3], [4, 3]],
  options: [['alarms', 'alarms', 'Будильники', []],
    ['choice', 'sound', 'Звук', 'beep', [['beep', 'пищалка (как в консоли)'], ['soft', 'мягкий'], ['chime', 'колокольчик'], ['siren', 'настойчивый']]],
    ['entry', 'snooze', 'Отложить на, мин', '5'], ['check', 'list', 'Показывать все будильники', true]]};
// Живой фон: анимация на всю карточку — декор для пустого места на столе.
KINDS.ambient = {title: 'Живой фон', icon: 'amb', def: [3, 3], ref: [270, 130], refc: [140, 140],
  sizes: Array.from({length: 81}, (_, i) => [i % 9 + 1, Math.floor(i / 9) + 1]),
  options: [['choice', 'fx', 'Эффект', 'matrix', [['matrix', 'матрица'], ['rain', 'дождь'], ['stars', 'звёзды'], ['snow', 'снег'],
      ['life', 'игра «Жизнь»'], ['plasma', 'плазма из символов'], ['fire', 'огонь из символов']], 'tiles'],
    ['choice', 'speed', 'Скорость', 'normal', [['slow', 'медленно'], ['normal', 'обычно'], ['fast', 'быстро']]],
    ['choice', 'density', 'Плотность', 'mid', [['low', 'редко'], ['mid', 'средне'], ['high', 'густо']]],
    ['entry', 'text', 'Надпись поверх', '']]};
// Лимиты ИИ: Claude (точно — при входе Claude Code, иначе оценка по журналам) и Codex (из его сессий) — /api/ai.
KINDS.ai = {title: 'Лимиты ИИ', icon: 'ai', def: [4, 2], ref: [270, 130], refc: [140, 140],
  sizes: [[2, 1], [3, 1], [4, 1], [2, 2], [3, 2], [4, 2], [5, 2], [6, 2], [4, 3]],
  options: [['check', 'claude', 'Claude', true], ['check', 'codex', 'Codex', true], ['check', 'week', 'Недельный лимит', true],
    ['check', 'reset', 'Когда сброс', true]]};
// Игры Steam: установленные игры (последние запущенные или выбранные), запуск одним нажатием.
KINDS.games = {title: 'Игры Steam', icon: 'gam', def: [4, 2], ref: [270, 130], refc: [140, 140],
  sizes: [[2, 1], [3, 1], [4, 1], [6, 1], [2, 2], [3, 2], [4, 2], [5, 2], [6, 2], [3, 3], [4, 3], [6, 3], [4, 4]],
  options: [['games', 'games', 'Игры', []],
    ['choice', 'look', 'Вид', 'cover', [['cover', 'обложки'], ['header', 'баннеры'], ['list', 'списком']], 'tiles'],
    ['check', 'time', 'Наиграно и когда запускал', true]]};
// «двойные стрелки» — только в одну строку (N×1), «широкий» — любой формы, кроме совсем низкой
const SIZES_DOUBLE = [[2, 1], [3, 1], [4, 1], [5, 1], [6, 1]];
const SIZES_WIDE = [[2, 2], [3, 2], [4, 2], [5, 2], [6, 2], [3, 3], [4, 3], [6, 3], [4, 4]];
/** Разрешённые размеры виджета — у часов зависят от вида цифр. */
function sizesFor(w, skin) {
  skin = skinOf(w, skin);
  const K = KINDS[w.kind] || KINDS.notes, set = setOf(w.kind, skin);
  if (set && set.sizes) return typeof set.sizes === 'function' ? set.sizes(w) : set.sizes;
  if (w.kind === 'clock') {
    const m = opt(w, 'digits', skin);
    if (m === 'face_double') return SIZES_DOUBLE;
    if (m === 'face_wide') return SIZES_WIDE;
  }
  return K.sizes;
}

const DAYS = ['понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота', 'воскресенье'];
const DAYS_SHORT = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь',
                'Ноябрь', 'Декабрь'];
const MONTHS_GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября',
                    'ноября', 'декабря'];
const MONTHS_SHORT = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];

// Цифры из клеток 5×7 (плитки, точки, точечный текст); «#» — закрашенная клетка.
const D7 = {
  0: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'], 1: ['..#..', '.##..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  2: ['.###.', '#...#', '....#', '...#.', '..#..', '.#...', '#####'], 3: ['.###.', '#...#', '....#', '..##.', '....#', '#...#', '.###.'],
  4: ['...#.', '..##.', '.#.#.', '#..#.', '#####', '...#.', '...#.'], 5: ['#####', '#....', '####.', '....#', '....#', '#...#', '.###.'],
  6: ['.###.', '#....', '#....', '####.', '#...#', '#...#', '.###.'], 7: ['#####', '....#', '...#.', '..#..', '.#...', '.#...', '.#...'],
  8: ['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '.###.'], 9: ['.###.', '#...#', '#...#', '.####', '....#', '....#', '.###.'],
  ':': ['.', '.', '#', '.', '#', '.', '.'], ' ': ['.', '.', '.', '.', '.', '.', '.']};
const CLOUD = ['     .--.     ', '  .-(    ).   ', ' (___.__)__)  '];
const ART = {
  sun: ['   \\  |  /    ', '    .---.     ', ' --(     )--  ', "    '---'     ", '   /  |  \\    '],
  moon: ['    .--.      ', "   /  .-'     ", '  |  (     *  ', "   \\  '-.    ", "    '--'      "],
  part: ['  \\  /        ', '-( )-  .--.   ', '  /  .-(    ). ', '    (___.__)_)', '              '],
  cloud: ['              '].concat(CLOUD, ['              ']),
  fog: ['              ', ' ~ ~ ~ ~ ~ ~  ', '  ~ ~ ~ ~ ~ ~ ', ' ~ ~ ~ ~ ~ ~  ', '              '],
  drizzle: CLOUD.concat(["   '  '  '  ' ", "  '  '  '  '  "]),
  rain: CLOUD.concat(['   / / / / /  ', '  / / / / /   ']),
  snow: CLOUD.concat(['   *  *  *  * ', '  *  *  *  *  ']),
  storm: CLOUD.concat(['    /_   /_   ', '     /    /   ']),
};
const WEATHER = {0: 'Ясно', 1: 'Преимущественно ясно', 2: 'Переменная облачность', 3: 'Пасмурно', 45: 'Туман',
  48: 'Изморозь', 51: 'Лёгкая морось', 53: 'Морось', 55: 'Сильная морось', 56: 'Ледяная морось', 57: 'Ледяная морось',
  61: 'Небольшой дождь', 63: 'Дождь', 65: 'Сильный дождь', 66: 'Ледяной дождь', 67: 'Ледяной дождь',
  71: 'Небольшой снег', 73: 'Снег', 75: 'Сильный снег', 77: 'Снежная крупа', 80: 'Ливень', 81: 'Ливень',
  82: 'Сильный ливень', 85: 'Снегопад', 86: 'Сильный снегопад', 95: 'Гроза', 96: 'Гроза с градом', 99: 'Гроза с градом'};
const SKY = {day: ['#4b8fe2', '#2c6bc4'], night: ['#1f2d52', '#0e1733'], cloud: ['#7a91ab', '#4e6784'],
  rain: ['#61758b', '#3a4c61'], snow: ['#90a5bc', '#5f768f'], storm: ['#4b5466', '#272e3c']};

// ------------------------------------------------------------------ помощники
const hex = c => { c = c.replace('#', ''); return [0, 2, 4].map(i => parseInt(c.substr(i, 2), 16)); };
function mix(a, b, t) {
  const A = hex(a), B = hex(b);
  return '#' + A.map((x, i) => Math.round(x + (B[i] - x) * t).toString(16).padStart(2, '0')).join('');
}
function lum(c) { const [r, g, b] = hex(c).map(x => x / 255); return 0.299 * r + 0.587 * g + 0.114 * b; }
/** Контраст двух цветов по WCAG: 1 — одинаковые, 21 — чёрный и белый. */
function contrast(a, b) {
  const L = c => { const [r, g, b_] = hex(c).map(x => (x /= 255) <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b_; };
  const x = L(a), y = L(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const p2 = n => String(n).padStart(2, '0');
const esc = s => String(s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
const isMono = f => !!f && (MONO_FONTS.includes(f) || /mono|consol|courier/i.test(f));

function resolve(style) {
  const p = Object.assign({}, PRESETS[style.preset] || PRESETS.nothing, style.colors || {});
  p.bar = mix(p.card, p.fg, 0.16);
  p.line = mix(p.card, p.fg, 0.11);
  p.dim = mix(p.card, p.fg, 0.30);
  p.art = mix(p.sub, p.note, 0.45);
  // «тревожный» и «всё хорошо» не должны теряться на ярком фоне — тогда вместо них акцент
  p.red = p.red || (contrast('#ee6d75', p.card) < 2 ? p.accent : '#ee6d75');
  p.ok = contrast('#4fc48d', p.card) < 1.8 ? p.accent : '#4fc48d';
  return p;
}
function weatherKind(code, day) {
  if (code <= 1) return day ? 'sun' : 'moon';
  if (code === 2) return 'part';
  if (code === 3) return 'cloud';
  if (code === 45 || code === 48) return 'fog';
  if (code >= 51 && code <= 57) return 'drizzle';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if (code >= 95) return 'storm';
  return 'rain';
}
function sky(kind, day) {
  if (!day) return SKY.night;
  return SKY[{sun: 'day', part: 'day', moon: 'night', cloud: 'cloud', fog: 'cloud', drizzle: 'rain', rain: 'rain',
              snow: 'snow', storm: 'storm'}[kind] || 'day'];
}
/** Значение параметра виджета: своё → умолчание глобального стиля → умолчание вида. */
function opt(w, key, skin) {
  skin = skinOf(w, skin);
  const o = w.opt || {};
  if (key in o) return o[key];
  const sk = (SKINS[skin] || SKINS.nothing).opt;
  if ((w.kind + '.' + key) in sk) return sk[w.kind + '.' + key];
  const spec = optionsFor(w.kind, skin).find(s => s[1] === key);
  return spec ? spec[3] : undefined;
}
function el(tag, cls, html) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html != null) e.innerHTML = html;
  return e;
}

// ------------------------------------------------------------------ погода: загрузка (общая для всех виджетов)
const WX = {};
function fetchWeather(city, lat, lon) {
  const key = lat != null && lon != null && lat !== '' ? (+lat).toFixed(3) + ',' + (+lon).toFixed(3) : city.toLowerCase();
  const c = WX[key];
  if (c && (c.pending || Date.now() - c.at < 15 * 60e3)) return c.pending || Promise.resolve(c.data);
  const go = (async () => {
    let geo = lat != null && lat !== '' ? {name: city, lat: +lat, lon: +lon} :
      JSON.parse(localStorage.getItem('dw_geo_' + key) || 'null');
    if (!geo) {
      const r = await fetch('https://geocoding-api.open-meteo.com/v1/search?count=1&language=ru&name=' +
                            encodeURIComponent(city)).then(r => r.json());
      if (!r.results || !r.results.length) throw new Error('Город «' + city + '» не найден');
      geo = {name: r.results[0].name, lat: r.results[0].latitude, lon: r.results[0].longitude};
      localStorage.setItem('dw_geo_' + key, JSON.stringify(geo));
    }
    const q = new URLSearchParams({latitude: geo.lat, longitude: geo.lon,
      current: 'temperature_2m,apparent_temperature,weather_code,wind_speed_10m,is_day',
      daily: 'temperature_2m_max,temperature_2m_min', hourly: 'temperature_2m,weather_code,is_day',
      wind_speed_unit: 'ms', timezone: 'auto', forecast_days: 2});
    const d = await fetch('https://api.open-meteo.com/v1/forecast?' + q).then(r => r.json());
    const cur = d.current, code = cur.weather_code || 0, day = !!cur.is_day, kind = weatherKind(code, day);
    const hr = d.hourly || {time: []}, now = (cur.time || '').slice(0, 13);
    let start = hr.time.findIndex(t => t.slice(0, 13) >= now);
    if (start < 0) start = 0;
    const hours = [];
    for (let i = start; i < Math.min(start + 13, hr.time.length); i++)
      hours.push({h: hr.time[i].slice(11, 13), t: Math.round(hr.temperature_2m[i]),
                  kind: weatherKind(hr.weather_code[i], !!hr.is_day[i])});
    const data = {city: geo.name, t: Math.round(cur.temperature_2m), feels: Math.round(cur.apparent_temperature),
      wind: Math.round(cur.wind_speed_10m), max: Math.round(d.daily.temperature_2m_max[0]),
      min: Math.round(d.daily.temperature_2m_min[0]), text: WEATHER[code] || '—', kind, day, sky: sky(kind, day), hours};
    WX[key] = {at: Date.now(), data};
    return data;
  })();
  WX[key] = {at: 0, pending: go};
  go.catch(() => { WX[key] = {at: Date.now() - 14 * 60e3, data: null}; });   // повтор через минуту
  return go;
}

/** Поиск места для прогноза (Open-Meteo, по-русски): [{name, label, lat, lon}]. */
async function searchPlaces(q) {
  if (!q || q.trim().length < 2) return [];
  const r = await fetch('https://geocoding-api.open-meteo.com/v1/search?count=8&language=ru&name=' +
                        encodeURIComponent(q.trim())).then(r => r.json());
  return (r.results || []).map(x => ({name: x.name, lat: +x.latitude.toFixed(4), lon: +x.longitude.toFixed(4),
    label: [x.name, x.admin1, x.country].filter((v, i, a) => v && a.indexOf(v) === i).join(', ')}));
}

/** Значок погоды линиями (SVG 64×64). P: цвета солнца, облака, капель; fill — залитые. */
function wxIcon(k, P) {
  const sw = 'stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"';
  const cloud = (x, y, s) => `<path transform="translate(${x} ${y}) scale(${s})" d="M18 46h28a10 10 0 0 0 1-20 15 15 0 0 0-28-4 12 12 0 0 0-1 24z" fill="${P.fill ? P.cl : 'none'}" stroke="${P.cl}" ${sw}/>`;
  const sun = (cx, cy, r) => {
    let s = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${P.fill ? P.sun : 'none'}" stroke="${P.sun}" ${sw}/>`;
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4, c = Math.cos(a), n = Math.sin(a);
      s += `<line x1="${cx + c * (r + 5)}" y1="${cy + n * (r + 5)}" x2="${cx + c * (r + 10)}" y2="${cy + n * (r + 10)}" stroke="${P.sun}" ${sw}/>`;
    }
    return s;
  };
  const drops = snow => [22, 32, 42].map(x => snow ? `<circle cx="${x}" cy="56" r="2.3" fill="${P.dr}"/>` :
    `<line x1="${x}" y1="52" x2="${x - 3}" y2="60" stroke="${P.dr}" ${sw}/>`).join('');
  const body = {
    sun: sun(32, 32, 11),
    moon: `<path d="M40 14a18 18 0 1 0 10 30 15 15 0 0 1-10-30z" fill="${P.fill ? P.cl : 'none'}" stroke="${P.cl}" ${sw}/>`,
    part: sun(24, 22, 8) + cloud(4, 8, 0.95), cloud: cloud(0, 2, 1),
    fog: [24, 34, 44].map(y => `<line x1="12" y1="${y}" x2="52" y2="${y}" stroke="${P.cl}" ${sw}/>`).join(''),
    drizzle: cloud(0, -6, 1) + drops(), rain: cloud(0, -6, 1) + drops(), snow: cloud(0, -6, 1) + drops(true),
    storm: cloud(0, -6, 1) + `<path d="M34 42l-6 10h8l-5 10" fill="none" stroke="${P.sun}" ${sw}/>`,
  }[k] || cloud(0, 2, 1);
  return `<svg viewBox="0 0 64 64">${body}</svg>`;
}

// ------------------------------------------------------------------ SVG-помощники для циферблатов
class Svg {
  constructor(W, H) { this.W = W; this.H = H; this.s = []; this.cx = W / 2; this.cy = H / 2; }
  pt(a, r, cx = this.cx, cy = this.cy) { a *= Math.PI / 180; return [cx + Math.sin(a) * r, cy - Math.cos(a) * r]; }
  line(a, r0, r1, w, c, cx, cy, cap = 'round') {
    const [x0, y0] = this.pt(a, r0, cx, cy), [x1, y1] = this.pt(a, r1, cx, cy);
    this.s.push(`<line x1="${x0}" y1="${y0}" x2="${x1}" y2="${y1}" stroke="${c}" stroke-width="${Math.max(1, w)}" stroke-linecap="${cap}"/>`);
  }
  disc(x, y, r, c) { this.s.push(`<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`); }
  ring(r, c, w = 1, cx = this.cx, cy = this.cy) {
    this.s.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${c}" stroke-width="${w}"/>`);
  }
  rect(x, y, w, h, r, c) { this.s.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${c}"/>`); }
  poly(pts, c) { this.s.push(`<polygon points="${pts.map(p => p.join(',')).join(' ')}" fill="${c}"/>`); }
  text(x, y, t, size, c, font, weight = 600) {
    this.s.push(`<text x="${x}" y="${y}" font-size="${size}" fill="${c}" font-family="${esc(font)}" font-weight="${weight}" text-anchor="middle" dominant-baseline="central">${esc(t)}</text>`);
  }
  html() { return `<svg width="${this.W}" height="${this.H}" viewBox="0 0 ${this.W} ${this.H}">${this.s.join('')}</svg>`; }
}

/** Циферблаты по скриншотам (дата-секторы, волна, лучи, точки, орбиты, квадрат, 3×3, гибрид, двойные, широкий). */
function drawFace(style, W, H, n, t) {
  const g = new Svg(W, H);
  const base = t.solid || t.card;
  const face = lum(base) < 0.15 ? mix(base, t.fg, 0.07) : mix(base, '#000000', 0.55);
  const mid = mix(face, '#ffffff', 0.09), grey = mix(face, '#ffffff', 0.42), dim = mix(face, '#ffffff', 0.22);
  const fg = lum(face) < 0.5 ? '#ffffff' : '#111111';
  const S = Math.min(W, H), R = S / 2 * 0.98, half = R;
  const h = n.getHours(), m = n.getMinutes() + n.getSeconds() / 60, sec = n.getSeconds() + n.getMilliseconds() / 1000;
  const ah = (h % 12 + m / 60) * 30, am = m * 6, as = Math.floor(sec) * 6;
  const font = SANS, mono = MONO;
  const hollow = (a, len, w, c) => { g.line(a, 0, len, w, c); g.line(a, w * 0.25, len, Math.max(1, w - 2 * Math.max(1.5, w * 0.22)), face); };
  const sector = (a, hw, r0, r1, c, k = 16) => {
    const pts = [];
    for (let i = 0; i <= k; i++) pts.push(g.pt(a - hw + 2 * hw * i / k, r1));
    if (r0 <= 0) pts.push([g.cx, g.cy]);
    else for (let i = k; i >= 0; i--) pts.push(g.pt(a - hw + 2 * hw * i / k, r0));
    g.poly(pts, c);
  };
  const sqd = (a, hl) => { const r = a * Math.PI / 180; return hl / Math.max(Math.abs(Math.sin(r)), Math.abs(Math.cos(r)), 1e-6); };
  const square = () => g.rect(g.cx - half, g.cy - half, 2 * half, 2 * half, S * 0.13, face);
  const grid = () => { square(); return [g.cx - half, g.cy - half, 2 * half / 3]; };
  const ampm = (x0, y0, c) => {
    [p2(h % 12 || 12), p2(n.getMinutes()), h < 12 ? 'AM' : 'PM'].forEach((tx, i) => {
      const cx = x0 + c * i + c / 2, cy = y0 + c * 2 + c / 2;
      g.disc(cx, cy, c * 0.5, mid);
      g.text(cx, cy, tx, S * 0.1, grey, mono, 400);
    });
  };
  const F = {
    face_date() {
      g.disc(g.cx, g.cy, R, face);
      const r1 = R * 0.56;
      g.ring(r1, dim);
      sector(ah, 15, 0, r1 * 0.98, grey);
      g.text(...g.pt(ah, r1 * 0.74), String(h % 12 || 12), S * 0.085, face, font);
      sector(am, 14, r1 + S * 0.035, R, grey);
      g.text(...g.pt(am, (r1 + R) / 2 + S * 0.015), p2(n.getMinutes()), S * 0.085, face, font);
    },
    face_scallop() {
      const pts = [];
      for (let i = 0; i < 360; i += 2) {
        const th = i * Math.PI / 180, r = R * (0.935 + 0.06 * Math.cos(12 * th));
        pts.push([g.cx + Math.sin(th) * r, g.cy - Math.cos(th) * r]);
      }
      g.poly(pts, face);
      for (let i = 0; i < 12; i++) g.disc(...g.pt(i * 30, R * 0.8), S * 0.018, dim);
      hollow(ah, R * 0.36, S * 0.07, grey);
      hollow(am, R * 0.56, S * 0.07, grey);
      g.line(as, 0, R * 0.82, S * 0.012, grey);
      g.ring(S * 0.025, grey, Math.max(1, S * 0.012));
    },
    face_dots() {
      g.disc(g.cx, g.cy, R, face);
      for (let i = 0; i < 12; i++) for (let j = 0; j < 6; j++) g.disc(...g.pt(i * 30, R * (0.62 + j * 0.06)), S * 0.009, dim);
      for (let j = 0; j < 5; j++) g.disc(...g.pt(ah, R * (0.12 + j * 0.085)), S * 0.024, fg);
      for (let j = 0; j < 13; j++) g.disc(...g.pt(am, R * (0.1 + j * 0.065)), S * 0.012, grey);
      for (let j = 0; j < 16; j++) g.disc(...g.pt(as, R * (0.06 + j * 0.056)), S * 0.006, grey);
      g.ring(S * 0.02, grey, Math.max(1, S * 0.008));
    },
    face_orbit() {
      g.disc(g.cx, g.cy, R, face);
      for (const k of [0.64, 0.79]) g.ring(R * k, mid);
      g.disc(g.cx, g.cy, R * 0.5, mid);
      g.text(g.cx, g.cy, p2(h) + ':' + p2(n.getMinutes()), S * 0.12, grey, mono, 400);
      const dr = S * 0.03;
      g.disc(...g.pt(ah, R * 0.9), dr, grey);
      g.disc(...g.pt(am, R * 0.79), dr, fg);
      g.disc(...g.pt(as, R * 0.64), dr, grey);
    },
    face_square() {
      square();
      for (let i = 0; i < 60; i++) {
        const a = i * 6, d = sqd(a, half * 0.9);
        if (i % 5 === 0) g.line(a, d * 0.8, d, S * 0.02, fg, undefined, undefined, 'butt');
        else g.line(a, d * 0.9, d, 1, grey, undefined, undefined, 'butt');
      }
      g.text(g.cx, g.cy - half * 0.42, p2(h) + ':' + p2(n.getMinutes()), S * 0.07, grey, font);
      g.text(g.cx, g.cy + half * 0.42, (DAYS_SHORT[(n.getDay() + 6) % 7] + ', ' + n.getDate() + ' ' +
             MONTHS_SHORT[n.getMonth()]).toUpperCase(), S * 0.065, grey, font);
      hollow(ah, half * 0.44, S * 0.045, fg);
      hollow(am, half * 0.68, S * 0.045, fg);
      g.line(as, -half * 0.12, half * 0.78, S * 0.01, grey);
      g.ring(S * 0.018, fg, Math.max(1, S * 0.008));
    },
    face_combo() {
      const [x0, y0, c] = grid();
      for (let r = 0; r < 2; r++) for (let col = 0; col < 3; col++)
        g.disc(x0 + c * col + c / 2, y0 + c * r + c / 2, c * 0.5, r === 1 && col === 1 ? grey : mid);
      ampm(x0, y0, c);
      const cx = x0 + c * 1.5, cy = y0 + c * 1.5;
      g.line(am, 0, c * 0.95, S * 0.022, fg, cx, cy);
      g.line(ah, 0, c * 0.36, S * 0.03, fg, cx, cy);
      g.disc(cx, cy, S * 0.014, fg);
    },
    face_hybrid() {
      const [x0, y0, c] = grid();
      for (let r = 0; r < 2; r++) g.disc(x0 + c / 2, y0 + c * r + c / 2, c * 0.5, grey);
      g.rect(x0 + c, y0, 2 * c, 2 * c, c * 0.45, mid);
      ampm(x0, y0, c);
      const cx = x0 + 2 * c, cy = y0 + c;
      g.line(am, 0, c * 0.78, S * 0.022, fg, cx, cy);
      g.line(ah, 0, c * 0.42, S * 0.022, fg, cx, cy);
    },
    face_double() {
      // в одну линию: циферблат часов, циферблат минут и время цифрами; с шириной элементы разъезжаются
      const ph = Math.min(H, W * 0.6), y0 = g.cy - ph / 2;
      g.rect(0, y0, W, ph, ph / 2, face);
      const rad = ph * 0.36, pad = ph * 0.14, ts = ph * 0.42, tw = ts * 2.75;
      const three = W - 2 * pad >= 4 * rad + tw + ph * 0.35;
      const gapx = (W - 2 * pad - 4 * rad - (three ? tw : 0)) / (three ? 2 : 1);
      [ah, am].forEach((a, i) => {
        const cx = pad + rad + i * (2 * rad + gapx);
        g.disc(cx, g.cy, rad, grey);
        for (let k = 0; k < 12; k++) g.disc(...g.pt(k * 30, rad * 0.8, cx, g.cy), Math.max(0.8, rad * 0.045), mid);
        g.line(a, 0, rad * 0.92, Math.max(2, ph * 0.06), face, cx, g.cy);
        g.disc(cx, g.cy, Math.max(1.5, ph * 0.035), face);
      });
      if (three) g.text(W - pad - tw / 2, g.cy, p2(h % 12 || 12) + ':' + p2(n.getMinutes()), ts, fg, font, 500);
    },
    face_wide() {
      // «капсула» во всю карточку: квадрат → круг, шире → вытянутая; метки и стрелки тянутся до её края
      const A = W / 2 * 0.98, B = H / 2 * 0.98, rr = Math.min(A, B);
      g.rect(g.cx - A, g.cy - B, 2 * A, 2 * B, rr, face);
      const ray = (ang, a, b) => {      // расстояние от центра до края капсулы (полуоси a, b) по направлению ang
        const r = ang * Math.PI / 180, dx = Math.sin(r), dy = -Math.cos(r), long = a >= b;
        const u = long ? dx : dy, v = long ? dy : dx, c = Math.abs(a - b), rad = Math.min(a, b);
        if (Math.abs(v) > 1e-6) { const t = rad / Math.abs(v); if (Math.abs(t * u) <= c) return t; }
        const C = Math.sign(u) * c, p = u * C;
        return p + Math.sqrt(Math.max(0, p * p - C * C + rad * rad));
      };
      const m = S * 0.05;
      for (let i = 0; i < 60; i++) {
        const a = i * 6, outer = ray(a, A - m, B - m);
        if (i % 5 === 0) g.line(a, ray(a, A - m - S * 0.09, B - m - S * 0.09), outer, S * 0.028, fg);
        else g.line(a, ray(a, A - m - S * 0.04, B - m - S * 0.04), outer, Math.max(1, S * 0.009), grey, undefined, undefined, 'butt');
      }
      if (A > B * 1.35 || B > A * 1.35) {      // вытянутый — крупные 12 3 6 9
        for (const k of [0, 3, 6, 9]) g.text(...g.pt(k * 30, ray(k * 30, A - m - S * 0.2, B - m - S * 0.2)), String(k || 12), S * 0.13, fg, font, 500);
      }
      if (A > B * 1.6) {                        // совсем широкий — дата справа
        const d = (DAYS_SHORT[(n.getDay() + 6) % 7] + ' ' + n.getDate()).toUpperCase();
        g.rect(g.cx + (A - B) * 0.45 - S * 0.17, g.cy - S * 0.07, S * 0.34, S * 0.14, S * 0.07, mid);
        g.text(g.cx + (A - B) * 0.45, g.cy, d, S * 0.075, t.accent && lum(t.accent) > 0.25 ? t.accent : fg, mono, 600);
      }
      g.line(ah, -S * 0.04, ray(ah, A, B) * 0.52, S * 0.055, fg);
      g.line(am, -S * 0.04, ray(am, A, B) * 0.8, S * 0.036, fg);
      g.line(as, -S * 0.1, ray(as, A, B) * 0.86, Math.max(1, S * 0.012), t.red || '#ee6d75');
      g.disc(g.cx, g.cy, S * 0.03, fg);
      g.disc(g.cx, g.cy, S * 0.014, t.red || '#ee6d75');
    },
    face_roman() {
      g.disc(g.cx, g.cy, R, face);
      const RN = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
      for (let i = 0; i < 60; i++) if (i % 5) g.line(i * 6, R * 0.9, R * 0.95, Math.max(1, S * 0.006), dim);
      RN.forEach((t_, i) => g.text(...g.pt(i * 30, R * 0.76), t_, S * (i % 3 ? 0.07 : 0.1), i % 3 ? grey : fg, SERIF, 500));
      g.line(ah, -R * 0.08, R * 0.45, S * 0.028, fg);
      g.line(am, -R * 0.1, R * 0.68, S * 0.016, fg);
      g.line(as, -R * 0.16, R * 0.8, Math.max(1, S * 0.008), t.red || '#ee6d75');
      g.disc(g.cx, g.cy, S * 0.025, fg);
    },
    face_rings() {
      g.disc(g.cx, g.cy, R, face);
      const arc = (r, frac, w, c) => {
        g.ring(r, mid, w);
        if (frac <= 0.001) return;
        const a = Math.min(frac, 0.9999) * 360, [x0, y0] = g.pt(0, r), [x1, y1] = g.pt(a, r);
        g.s.push(`<path d="M${x0} ${y0} A${r} ${r} 0 ${a > 180 ? 1 : 0} 1 ${x1} ${y1}" fill="none" stroke="${c}" ` +
                 `stroke-width="${w}" stroke-linecap="round"/>`);
      };
      const w = S * 0.07, acc = t.accent && lum(t.accent) > 0.12 ? t.accent : fg;
      arc(R * 0.86, (h % 12 + m / 60) / 12, w, acc);
      arc(R * 0.86 - w * 1.35, m / 60, w, fg);
      arc(R * 0.86 - w * 2.7, sec / 60, w * 0.55, grey);
      g.text(g.cx, g.cy, p2(h) + ':' + p2(n.getMinutes()), S * 0.13, fg, mono, 500);
    },
    face_minimal() {
      g.disc(g.cx, g.cy, R, face);
      for (let i = 0; i < 4; i++) g.line(i * 90, R * 0.8, R * 0.9, S * 0.02, grey);
      g.line(ah, 0, R * 0.42, S * 0.05, fg);
      g.line(am, 0, R * 0.7, S * 0.025, fg);
      g.disc(...g.pt(as, R * 0.93), S * 0.022, t.accent && lum(t.accent) > 0.12 ? t.accent : t.red || '#ee6d75');
      g.disc(g.cx, g.cy, S * 0.03, face);
      g.ring(S * 0.03, fg, Math.max(1, S * 0.012));
    },
    face_radar() {
      g.disc(g.cx, g.cy, R, face);
      for (const k of [0.33, 0.66, 0.97]) g.ring(R * k, mid, Math.max(1, S * 0.004));
      for (let i = 0; i < 4; i++) g.line(i * 90, 0, R * 0.97, Math.max(1, S * 0.003), mid, undefined, undefined, 'butt');
      const acc = t.accent && lum(t.accent) > 0.12 ? t.accent : '#4fc48d', sw = sec * 6;
      for (let i = 0; i < 10; i++) sector(sw - i * 4 - 2, 2.2, 0, R * 0.97, mix(face, acc, 0.55 * (1 - i / 10)), 3);
      g.line(sw, 0, R * 0.97, Math.max(1, S * 0.01), acc);
      g.disc(...g.pt(ah, R * 0.45), S * 0.035, fg);
      g.disc(...g.pt(am, R * 0.75), S * 0.025, grey);
      g.disc(g.cx, g.cy, S * 0.02, acc);
    },
  };
  (F[style] || F.face_dots)();
  return g.html();
}

/** Стрелочные часы: iOS — белый циферблат с цифрами и оранжевой секундной; Nothing — без цифр, красная секундная. */
function drawAnalog(S, n, t, skin, seconds) {
  const g = new Svg(S, S), r = S / 2 - 1;
  const ios = skin === 'ios', nothing = skin === 'nothing';
  const face = ios ? '#ffffff' : mix(t.solid || t.card, t.fg, 0.08);
  const ink = ios ? '#1c1c1e' : t.fg, hand2 = ios ? '#ff9f0a' : nothing ? t.red : t.accent;
  const tick = ios ? '#b4b4b8' : t.dim;
  g.disc(g.cx, g.cy, r, face);
  for (let i = 0; i < 60; i++) g.line(i * 6, r * (i % 5 ? 0.93 : 0.9), r * 0.97, i % 5 ? 1 : Math.max(1, S * 0.012), i % 5 ? tick : ink, undefined, undefined, 'butt');
  if (!nothing) for (let k = 1; k <= 12; k++) g.text(...g.pt(k * 30, r * 0.72), String(k), S * 0.13, ink, SANS);
  const m = n.getMinutes() + n.getSeconds() / 60, sec = n.getSeconds() + n.getMilliseconds() / 1000;
  g.line((n.getHours() % 12 + m / 60) * 30, 0, r * 0.5, Math.max(2, S * 0.045), ink);
  g.line(m * 6, 0, r * 0.78, Math.max(2, S * 0.035), ink);
  g.disc(g.cx, g.cy, Math.max(2, S * 0.035), ink);
  if (seconds) {
    g.line(sec * 6, -r * 0.16, r * 0.84, Math.max(1, S * 0.014), hand2);
    g.disc(g.cx, g.cy, Math.max(1.5, S * 0.02), hand2);
  }
  return g.html();
}

/** Время из клеток 5×7 (SVG): tiles — скруглённые квадраты, dots — по четыре точки в клетке. */
function matrixSvg(txt, mode, Wmax, Hmax) {
  const G = D7, rows = 7, cols = [];
  [...txt].filter(ch => G[ch]).forEach((ch, i) => {
    if (i) cols.push(null);
    for (let c = 0; c < G[ch][0].length; c++) cols.push([ch, c]);
  });
  const W = cols.length * 10, H = rows * 10;
  let s = '';
  cols.forEach((col, ci) => {
    for (let r = 0; r < rows; r++) {
      if (!col || G[col[0]][r][col[1]] !== '#') continue;
      const x = ci * 10, y = r * 10, color = col[0] === ':' ? 'var(--sub)' : 'var(--fg)';
      if (mode === 'dots') { for (const sx of [2.7, 7.3]) for (const sy of [2.7, 7.3]) s += `<circle cx="${x + sx}" cy="${y + sy}" r="1.9" fill="${color}"/>`; }
      else s += `<rect x="${x + .8}" y="${y + .8}" width="8.4" height="8.4" rx="2.2" fill="${color}"/>`;
    }
  });
  const k = Math.min(Wmax / W, Hmax / H);
  return `<svg width="${W * k}" height="${H * k}" viewBox="0 0 ${W} ${H}">${s}</svg>`;
}

// ------------------------------------------------------------------ виджеты
/** Общая основа: заголовок «// title … right» по стилю. */
function header(W, title, right = '', accent = false) {
  const row = el('div', 'hd');
  const l = el('span', 'l'), r = el('span', 'r');
  if (W.skin === 'nothing') l.innerHTML = '<i class="dot"></i>' + esc(title.toUpperCase());
  else if (W.skin === 'ios') { l.textContent = W.dtext(title); if (accent) l.classList.add('note'); }
  else if (W.skinKey === 'cmd') l.innerHTML = '<i class="dim">C:\\&gt;</i>' + esc(title) + '<i class="cur">_</i>';
  else l.innerHTML = '<i class="dim">//</i> ' + esc(title);
  r.textContent = right;
  row.append(l, r);
  W.body.append(row);
  return r;
}

const R = {};

/** Подогнать блок с текстом под w×h (px): размер шрифта так, чтобы содержимое влезло целиком.
    Блок должен иметь собственную ширину (inline-flex / max-content). false — ещё не в документе, повторить позже. */
function fitBlock(e, w, h, max = 1e4) {
  e.style.fontSize = '100px';
  const sw = e.offsetWidth, sh = e.offsetHeight;
  if (!sw || !sh || w <= 0 || h <= 0) return false;
  e.style.fontSize = Math.max(4, Math.min(max, 100 * Math.min(w / sw, h / sh))) + 'px';
  return true;
}
/** Текст рядом с циферблатом (день недели, время, дата), подогнанный под место справа от круга.
    Совсем плоская карточка (N×1) — всё в одну строку: «время | день/дата». null — места нет. */
function dialSide(W, S, showDate, h12) {
  const ih = W.ih, gap = Math.round(Math.max(6, ih * 0.14)), aw = W.iw - S - gap;
  if (aw < ih * 0.6) return null;
  const flat = aw > ih * 3.2;
  const side = el('div', 'an-side' + (flat ? ' flat' : ''), !showDate ? '<div class="tm"></div>' : flat ?
    '<div class="tm"></div><div class="cl"><div class="wd"></div><div class="dt"></div></div>' :
    '<div class="wd"></div><div class="tm"></div><div class="dt"></div>');
  const q = c => side.querySelector(c);
  let key = '', unfit = true;
  return {el: side, gap, update(n) {
    const wd = W.dtext(DAYS[(n.getDay() + 6) % 7]), tm = clockText(n, h12), dt = n.getDate() + ' ' + MONTHS_GEN[n.getMonth()];
    if (wd + tm + dt === key && !unfit) return;
    key = wd + tm + dt;
    q('.tm').textContent = tm;
    if (showDate) { q('.wd').textContent = flat ? wd : wd.toUpperCase(); q('.dt').textContent = W.dtext(dt); }
    unfit = !fitBlock(side, aw, ih * (flat ? 0.8 : 0.94));
  }};
}

/** LED-сегменты: SVG высотой 1em (подгоняется вместе со шрифтом), погасшие сегменты — бледно. */
const SEG = {0: 'abcdef', 1: 'bc', 2: 'abdeg', 3: 'abcdg', 4: 'bcfg', 5: 'acdfg', 6: 'acdefg', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg'};
function segSvg(txt, colonOn) {
  const w = 56, h = 100, t = 10, out = [];
  const hs = (x, y, L) => [[x, y + t / 2], [x + t / 2, y], [x + L - t / 2, y], [x + L, y + t / 2], [x + L - t / 2, y + t], [x + t / 2, y + t]];
  const vs = (x, y, L) => [[x + t / 2, y], [x + t, y + t / 2], [x + t, y + L - t / 2], [x + t / 2, y + L], [x, y + L - t / 2], [x, y + t / 2]];
  const P = {a: [hs, 4, 0, w - 8], g: [hs, 4, h / 2 - t / 2, w - 8], d: [hs, 4, h - t, w - 8], f: [vs, 0, 6, 42],
             b: [vs, w - t, 6, 42], e: [vs, 0, 52, 42], c: [vs, w - t, 52, 42]};
  let x = 0;
  for (const ch of txt) {
    if (ch === ':') {
      for (const y of [32, 68]) out.push(`<rect x="${x + 3}" y="${y - 5}" width="10" height="10" fill="var(--accent)" opacity="${colonOn ? 1 : 0.12}"/>`);
      x += 20; continue;
    }
    for (const k of 'abcdefg') {
      const [fn, px, py, L] = P[k];
      out.push(`<polygon points="${fn(x + px, py, L).map(p => p.join(',')).join(' ')}" fill="currentColor" opacity="${SEG[ch].includes(k) ? 1 : 0.08}"/>`);
    }
    x += w + 12;
  }
  x -= 12;
  return `<svg viewBox="-4 -2 ${x + 8} ${h + 4}" style="height:1em;width:${(x + 8) / (h + 4)}em;transform:skewX(-6deg)">${out.join('')}</svg>`;
}
/** Двоичные часы (BCD): столбики точек — десятки и единицы часов, минут (и секунд). */
function binSvg(parts) {
  const out = [], step = 24, r = 8.5;
  let x = 0;
  parts.forEach((v, gi) => {
    for (const [d, bits] of [[Math.floor(v / 10), gi === 0 ? 2 : 3], [v % 10, 4]]) {
      for (let b = 0; b < bits; b++) {
        const on = (d >> b) & 1;
        out.push(`<circle cx="${x + step / 2}" cy="${(3 - b) * step + step / 2}" r="${r}" fill="${on ? 'var(--accent)' : 'currentColor'}" opacity="${on ? 1 : 0.12}"/>`);
      }
      x += step;
    }
    x += 12;
  });
  x -= 12;
  return `<svg viewBox="0 0 ${x} ${4 * step}" style="height:1em;width:${x / (4 * step)}em">${out.join('')}</svg>`;
}
/** Время словами: «двадцать два часа / пять минут». */
const RU1 = ['ноль', 'один', 'два', 'три', 'четыре', 'пять', 'шесть', 'семь', 'восемь', 'девять', 'десять', 'одиннадцать',
  'двенадцать', 'тринадцать', 'четырнадцать', 'пятнадцать', 'шестнадцать', 'семнадцать', 'восемнадцать', 'девятнадцать'];
const RU10 = ['', '', 'двадцать', 'тридцать', 'сорок', 'пятьдесят'];
function ruNum(n, fem) {
  const one = k => fem && k === 1 ? 'одна' : fem && k === 2 ? 'две' : RU1[k];
  if (n < 20) return one(n);
  return RU10[Math.floor(n / 10)] + (n % 10 ? ' ' + one(n % 10) : '');
}
function ruPlural(n, a, b, c) { n %= 100; if (n > 10 && n < 20) return c; n %= 10; return n === 1 ? a : n > 1 && n < 5 ? b : c; }

R.clock = W => {
  let mode = OLD_MODES[W.opt('digits')] || W.opt('digits') || 'tiles';
  const sec = !!W.opt('seconds'), h12 = !!W.opt('h12'), showDate = W.opt('date') !== false;
  const b = W.body, ih = W.ih, iw = W.iw;
  // стрелочные и круглые циферблаты: круг во всю высоту, справа — текст, если есть место
  if (mode === 'analog' || (mode.startsWith('face_') && mode !== 'face_wide' && mode !== 'face_double')) {
    const S = Math.floor(Math.min(iw, ih)), analog = mode === 'analog';
    const row = el('div', 'an-row'), face = el('div', 'an-face');
    row.append(face);
    b.append(row);
    const side = iw < ih * 1.35 ? null : dialSide(W, S, showDate, h12);
    if (side) { row.append(side.el); row.style.gap = side.gap + 'px'; }
    return {tick(n) {
      face.innerHTML = analog ? drawAnalog(S, n, W.t, W.skin, sec || W.skin !== 'ascii') : drawFace(mode, S, S, n, W.t);
      if (side) side.update(n);
    }, smooth: analog};
  }
  if (mode.startsWith('face_')) {
    const box = el('div', 'face-box');
    b.append(box);
    return {tick(n) { box.innerHTML = drawFace(mode, iw, ih, n, W.t); }, smooth: false};
  }
  const MATRIX = {tiles: 1, dots: 1};
  const MODERN = {tiles: 1, serif: 1, dots: 1, thin: 1, sans: 1, segment: 1, flip: 1, neon: 1, outline: 1,
                  binary: 1, words: 1};
  const matrix = MATRIX[mode], modern = MODERN[mode];
  const colonOn = W.opt('colon') === 'on' || (W.opt('colon') === 'auto' && mode !== 'tiles');
  // плоская карточка (N×1): время и дата в ряд, иначе — столбиком
  const flat = ih * 3.2 < iw;
  let align = W.opt('align');
  if (align === 'auto') align = modern || W.compact || flat ? 'center' : 'w';
  b.classList.add('clock', 'al-' + align);
  if (flat) b.classList.add('flat');
  let dt = null;
  if (showDate && !flat && (modern || W.compact)) { dt = el('div', 'cdate top'); b.append(dt); }
  const mid = el('div', 'cmid'), tm = el('div', 'tm ' + (matrix ? 'mx' : mode));
  mid.append(tm);
  b.append(mid);
  if (showDate && (flat || !(modern || W.compact))) { dt = el('div', 'cdate'); b.append(dt); }
  // дата растёт вместе с часами: на больших карточках — крупнее
  if (dt && !flat) dt.style.fontSize = Math.max(W.f * 14 * 0.75, Math.min(ih * 0.085, iw * 0.05)) + 'px';
  if (dt && flat) dt.style.fontSize = Math.max(7, ih * 0.27) + 'px';
  let bar = null;
  if (sec && matrix && !flat) { bar = el('div', 'sbar', '<i></i>'); b.append(bar); }
  let last = '', lastDay = '', unfit = false;
  const fit = () => {
    unfit = !mid.clientWidth;  // ещё не в документе — подогнать на следующем тике
    if (unfit) return;
    tm.style.fontSize = '100px';
    const k = Math.min(mid.clientWidth * 0.97 / Math.max(1, tm.scrollWidth), mid.clientHeight * 0.95 / Math.max(1, tm.offsetHeight));
    tm.style.fontSize = (100 * k) + 'px';
  };
  const pre = () => W.skin === 'nothing' ? '<i class="dot"></i>' : W.skinKey === 'cmd' && !modern ? '<i class="dim">&gt; </i>' :
    W.skin === 'ascii' && !modern ? '<i class="dim">// </i>' : '';
  const setDate = n => {               // true — дата поменялась (место под время другое)
    if (!dt || n.toDateString() === lastDay && !unfit) return false;
    lastDay = n.toDateString();
    const wd = DAYS[(n.getDay() + 6) % 7], mo = MONTHS_GEN[n.getMonth()];
    if (flat) {
      dt.style.display = '';
      const full = [wd, n.getDate() + ' ' + mo], short = [wd.slice(0, 2), n.getDate() + ' ' + MONTHS_SHORT[n.getMonth()]];
      // полная дата → мельче (не меньше 2/3) → коротко → без даты
      const room = iw * 0.36, fs0 = Math.max(7, ih * 0.27);
      let ok = false;
      for (const v of [full, short]) {
        dt.style.fontSize = fs0 + 'px';
        dt.innerHTML = v.map(x => esc(W.dtext(x))).join('<br>');
        const w0 = dt.offsetWidth;
        if (w0 <= room) { ok = true; break; }
        if (w0 * 0.6 <= room) { dt.style.fontSize = fs0 * room / w0 + 'px'; ok = true; break; }
      }
      if (!ok) dt.style.display = 'none';
    } else {
      const s = W.compact ? wd.slice(0, 2) + ', ' + n.getDate() : wd + ', ' + n.getDate() + ' ' + mo;
      dt.innerHTML = pre() + esc(W.dtext(s));
    }
    return true;
  };
  return {tick(n) {
    let h = n.getHours(), ap = '';
    if (h12) { ap = h < 12 ? 'AM' : 'PM'; h = h % 12 || 12; }
    const dayChanged = setDate(n);   // сначала дата — потом время подгоняется под оставшееся место
    const blink = colonOn && (sec || n.getSeconds() % 2 === 0);
    const key = h + ':' + n.getMinutes() + ':' + (sec ? n.getSeconds() : '') + blink;
    if (key !== last || unfit || dayChanged) {
      last = key;
      if (matrix) {
        unfit = !mid.clientWidth;
        tm.innerHTML = matrixSvg(p2(h) + (colonOn ? ':' : ' ') + p2(n.getMinutes()), mode,
                                 mid.clientWidth || iw, mid.clientHeight || ih * 0.6);
      } else if (mode === 'segment' || mode === 'binary' || mode === 'words' || mode === 'flip') {
        const hh = p2(h), mm = p2(n.getMinutes()), ss = p2(n.getSeconds()), was = tm.dataset.v || '';
        if (mode === 'segment') tm.innerHTML = segSvg(hh + ':' + mm + (sec && !W.compact ? ':' + ss : ''), !colonOn || blink);
        else if (mode === 'binary') tm.innerHTML = binSvg([h, n.getMinutes()].concat(sec && !W.compact ? [n.getSeconds()] : []));
        else if (mode === 'words') {
          const hv = n.getHours() % (h12 ? 12 : 24) || (h12 ? 12 : 0), mv = n.getMinutes();
          tm.innerHTML = esc(W.dtext(ruNum(hv) + ' ' + ruPlural(hv, 'час', 'часа', 'часов'))) + '<br><span class="mw">' +
            esc(W.dtext(mv ? ruNum(mv, true) + ' ' + ruPlural(mv, 'минута', 'минуты', 'минут') : 'ровно')) + '</span>';
        } else {
          const v = hh + mm + (sec && !W.compact ? ss : '');
          tm.innerHTML = [...v].map((d, i) => (i === 2 || i === 4 ? '<b class="' + (blink || !colonOn ? '' : 'off') + '">:</b>' : '') +
            `<span class="fl${was && was[i] !== d ? ' go' : ''}">${d}</span>`).join('');
          tm.dataset.v = v;
        }
        fit();
      } else {
        const L = tm.textContent.length;
        tm.innerHTML = p2(h) + (colonOn ? '<b class="' + (blink ? '' : 'off') + '">:</b>' : '') + p2(n.getMinutes()) +
          (sec && !W.compact ? '<small>' + p2(n.getSeconds()) + '</small>' : '') + (ap ? '<small class="ap">' + ap + '</small>' : '');
        if (unfit || dayChanged || tm.textContent.length !== L) fit();
      }
    }
    if (bar) bar.firstChild.style.width = ((n.getSeconds() * 1000 + n.getMilliseconds()) / 600) + '%';
  }, smooth: !!bar, resize: () => { last = ''; if (!matrix) fit(); }};
};
function clockText(n, h12) {
  let h = n.getHours();
  if (h12) h = h % 12 || 12;
  return p2(h) + ':' + p2(n.getMinutes());
}

R.weather = W => {
  const city = (W.opt('city') || 'Киев').trim(), lat = W.opt('lat'), lon = W.opt('lon');
  const b = W.body, ios = W.skin === 'ios', wide = (W.cols >= 4 && W.rows <= 2) || W.rows >= 3;
  W.card.classList.toggle('wide', wide);
  let cityEl = null;
  if (!ios) cityEl = header(W, 'погода', city);
  const box = el('div', 'wx', `<div class="main">${ios ? '<div class="city"></div>' : ''}<div class="temp">--°</div>
    <div class="desc">загрузка…</div><div class="extra"></div></div><div class="ic"></div>`);
  b.append(box);
  const hours = el('div', 'hours');
  b.append(hours);
  const $ = s => box.querySelector(s);
  if (ios) $('.city').textContent = city;
  const pal = {nothing: {sun: W.t.red, cl: W.t.fg, dr: W.t.fg}, ios: {sun: '#ffd60a', cl: '#fff', dr: '#64d2ff', fill: 1},
               ascii: {sun: W.t.accent, cl: W.t.fg, dr: W.t.accent}}[W.skin];
  const show = w => {
    if (cityEl) cityEl.textContent = W.dtext(w.city);
    if (ios) $('.city').textContent = w.city;
    $('.temp').textContent = w.t + '°';
    $('.desc').textContent = W.dtext(ios ? w.text : w.text.toLowerCase());
    $('.extra').textContent = W.opt('details') !== false && !(ios && wide) ?
      W.dtext('ощущ ' + w.feels + '° · ' + w.wind + ' м/с\nмакс ' + w.max + '° · мин ' + w.min + '°') :
      ios && !wide ? 'Макс.: ' + w.max + '°, мин.: ' + w.min + '°' : '';
    const ic = $('.ic');
    if (W.opt('art') === false) ic.innerHTML = '';
    else if (W.skin === 'ascii') ic.innerHTML = '<pre>' + esc(ART[w.kind].join('\n')) + '</pre>';
    else ic.innerHTML = wxIcon(w.kind, pal);
    if (ios && !W.transparent) { W.card.style.setProperty('--sky1', w.sky[0]); W.card.style.setProperty('--sky2', w.sky[1]); }
    hours.innerHTML = ios && wide ? w.hours.slice(0, Math.max(4, W.cols + 2)).map((h, i) =>
      `<div><span>${i ? h.h : 'Сейчас'}</span>${wxIcon(h.kind, pal)}<b>${h.t}°</b></div>`).join('') : '';
  };
  if (W.ctx.demo) {          // предпросмотр анимации: погода меняется по кругу
    const kinds = [['sun', 0, 1], ['part', 2, 1], ['cloud', 3, 1], ['rain', 63, 1], ['storm', 95, 1], ['snow', 73, 1],
                   ['fog', 45, 1], ['moon', 0, 0]];
    let i = 0;
    const step = () => {
      const [kind, code, day] = kinds[i++ % kinds.length], t = Math.round(12 * Math.sin(i * 1.3));
      show({city, t, feels: t - 3, wind: 2 + i % 5, max: t + 3, min: t - 4, text: WEATHER[code], kind, day: !!day,
            sky: sky(kind, !!day), hours: Array.from({length: 8}, (_, k) => ({h: p2((9 + k) % 24), t: t + k % 3 - 1,
            kind: kinds[(i + k) % kinds.length][0]}))});
    };
    step();
    const it = setInterval(step, 1300);
    return {destroy: () => clearInterval(it)};
  }
  const load = () => fetchWeather(city, lat, lon).then(w => w && show(w)).catch(e => {
    $('.desc').textContent = W.dtext('нет данных');
    $('.extra').textContent = String(e.message || e).slice(0, 60);
  });
  load();
  const it = setInterval(load, 60e3);
  return {destroy: () => clearInterval(it)};
};

R.system = W => {
  const b = W.body, ios = W.skin === 'ios';
  const up = W.compact ? null : header(W, 'система', '');
  const smid = el('div', 'smid');
  b.append(smid);
  const names = W.skin === 'ascii' ? {cpu: 'cpu', ram: 'ram', disk: 'disk', bat: 'bat'} :
    {cpu: 'ЦП', ram: 'ОЗУ', disk: 'Диск', bat: 'Бат'};
  const show = d => (d.sys || []).filter(x => W.opt(x.k) !== false);
  if (!ios) {
    const B = barRows(W, W.opt('bars') || 'ascii');
    smid.append(B.el);
    return {sys(d) {
      if (!d) return;
      if (up) up.textContent = W.dtext(d.up || '');
      B.set(show(d).map(x => ({k: x.k, name: names[x.k], v: x.v, w: x.w})));
    }};
  }
  // iOS — кольца сеткой: число столбцов подбирается так, чтобы кольца вышли как можно крупнее при этой форме карточки
  const rows = el('div', 'rings');
  smid.append(rows);
  const C = 2 * Math.PI * 44, items = {};
  let built = '';
  const layRings = n => {
    const bw = smid.clientWidth || W.iw, bh = smid.clientHeight || W.ih * (up ? 0.8 : 1);
    const lab = 14 * W.f * 0.75 * (W.compact ? 1.4 : 2.6);
    let best = [1, 0];
    for (let c = 1; c <= n; c++) {
      const r = Math.ceil(n / c), sz = Math.min(bw / c * 0.84, bh / r - lab);
      if (sz > best[1]) best = [c, sz];
    }
    rows.classList.add('rg');
    rows.style.gridTemplateColumns = `repeat(${best[0]}, 1fr)`;
    rows.querySelectorAll('svg').forEach(v => { v.style.width = v.style.height = Math.max(16, best[1]) + 'px'; });
  };
  return {sys(d) {
    if (!d) return;
    if (up) up.textContent = W.dtext(d.up || '');
    const list = show(d), key = list.map(x => x.k).join();
    if (key !== built) {
      built = key;
      rows.innerHTML = '';
      for (const x of list) {
        rows.append(items[x.k] = el('div', 'ring', `<svg viewBox="0 0 100 100"><circle class="bg" cx="50" cy="50" r="44"/><circle class="fgc" cx="50" cy="50" r="44" stroke-dasharray="${C}" stroke-dashoffset="${C}"/></svg><span><b></b></span><span class="n">${names[x.k]}</span>`));
      }
      layRings(list.length);
    }
    for (const x of list) {
      const e = items[x.k];
      e.classList.toggle('warn', !!x.w);
      e.querySelector('.fgc').style.strokeDashoffset = C * (1 - x.v);
      e.querySelector('b').textContent = Math.round(x.v * 100) + '%';
    }
  }};
};

R.calendar = W => {
  const b = W.body;
  let lastDay = '';
  const draw = () => {
    const d = W.now(), Y = d.getFullYear(), M = d.getMonth(), D = d.getDate();
    if (d.toDateString() === lastDay) return;
    lastDay = d.toDateString();
    b.innerHTML = '';
    if (W.rows < 3 || W.compact) {
      b.append(el('div', 'big', `<div class="wd">${esc(W.dtext(DAYS[(d.getDay() + 6) % 7]))}</div><div class="n">${D}</div>` +
        `<div class="m">${esc(W.dtext(MONTHS[M].toLowerCase()))}</div>`));
      return;
    }
    const first = +(W.opt('first') || 0), weekends = W.opt('weekends') !== false, past = W.opt('past') !== false;
    const r = header(W, W.skin === 'ios' ? MONTHS[M] : MONTHS[M].toLowerCase() + ' ' + Y,
                     W.skin === 'ios' ? '' : W.dtext(DAYS_SHORT[(d.getDay() + 6) % 7] + ', ' + D));
    r.parentNode.classList.add('cal-hd');
    const names = W.skin === 'ios' ? DAYS.map(x => x[0].toUpperCase()) : DAYS_SHORT;
    const order = [0, 1, 2, 3, 4, 5, 6].map(i => (i + (first === 6 ? 6 : 0)) % 7);
    let s = '';
    for (const i of order) s += `<span class="w${weekends && i >= 5 ? ' we' : ''}">${esc(W.dtext(names[i]))}</span>`;
    const start = (new Date(Y, M, 1).getDay() + 6) % 7, shift = (start - (first === 6 ? 6 : 0) + 7) % 7;
    const n = new Date(Y, M + 1, 0).getDate();
    for (let i = 0; i < shift; i++) s += '<span></span>';
    for (let x = 1; x <= n; x++) {
      const real = order[(shift + x - 1) % 7], c = ['d'];
      if (x === D) c.push('today'); else if (past && x < D) c.push('past'); else if (weekends && real >= 5) c.push('we');
      s += `<span class="${c.join(' ')}">${x}</span>`;
    }
    b.append(el('div', 'cal', s));
  };
  draw();
  const it = setInterval(draw, W.ctx.demo ? 100 : 30e3);
  return {destroy: () => clearInterval(it)};
};

R.notes = W => {
  const title = W.opt('title');
  const cnt = title ? header(W, title.toLowerCase(), '', true) : null;
  const tx = el('textarea', 'tx');
  tx.spellcheck = false;
  tx.value = W.w.text != null ? W.w.text : '> нажми и пиши…';
  tx.style.fontSize = ({9: 0.72, 11: 0.85, 14: 1.08}[W.opt('fontsize')] || 0.85) + 'rem';
  if (W.ctx.editing || !W.ctx.onText) tx.readOnly = !W.ctx.onText || W.ctx.editing;
  W.body.append(tx);
  const count = () => { if (cnt) { const n = tx.value ? tx.value.split('\n').length : 0; cnt.textContent = n ? W.dtext(n + ' стр') : ''; } };
  let job;
  tx.addEventListener('input', () => {
    count();
    clearTimeout(job);
    job = setTimeout(() => W.ctx.onText && W.ctx.onText(W.w.id, tx.value), 600);
  });
  count();
  return {destroy: () => { if (job) { clearTimeout(job); W.ctx.onText && W.ctx.onText(W.w.id, tx.value); } }};
};

/** Строки с полосами (система, прогресс): set([{k, name, v, w, txt}]). */
function barRows(W, kind) {
  const rows = el('div', 'rows'), items = {};
  const CH = {ascii: ['#', '.'], block: ['█', '░'], pipe: ['|', '·']}[kind];
  let built = '';
  return {el: rows, set(list) {
    const key = list.map(x => x.k).join();
    if (key !== built) {
      built = key;
      rows.innerHTML = '';
      for (const x of list) {
        const e = el('div', 'row', `<span class="n">${esc(x.name)}</span><span class="track ${CH ? 'txt' : kind}"><i></i></span><span class="v"></span>`);
        rows.append(e);
        items[x.k] = e;
      }
    }
    for (const x of list) {
      const e = items[x.k];
      e.classList.toggle('warn', !!x.w);
      e.querySelector('.v').textContent = x.txt != null ? x.txt : Math.round(x.v * 100) + '%';
      const t = e.querySelector('.track');
      if (CH) {
        const n = Math.max(4, Math.floor(t.clientWidth / W.cw) - 2), k = Math.round(x.v * n);
        t.textContent = '[' + CH[0].repeat(k) + CH[1].repeat(n - k) + ']';
      } else t.firstChild.style.width = (x.v * 100) + '%';
    }
  }};
}

R.countdown = W => {
  const title = W.opt('title') || 'событие', secOn = W.opt('seconds') !== false;
  let target = new Date(String(W.opt('date') || '').trim().replace(' ', 'T'));
  if (isNaN(target)) { const n = new Date(); target = new Date(n.getFullYear() + 1, 0, 1); }
  const one = W.rows < 2;
  const r = one ? null : header(W, title, W.dtext(target.getDate() + ' ' + MONTHS_GEN[target.getMonth()] + ' ' + target.getFullYear()));
  const box = el('div', 'cd' + (one ? ' one' : ''), `${one ? `<span class="t">${esc(W.dtext(title))}</span>` : ''}<div class="num"></div>`);
  W.body.append(box);
  const num = box.querySelector('.num');
  return {tick(n) {
    let d = Math.max(0, Math.floor((target - n) / 1000));
    if (!d) { num.innerHTML = '<span class="lbl">' + esc(W.dtext('наступило')) + '</span>'; return; }
    const days = Math.floor(d / 86400); d %= 86400;
    const hms = p2(Math.floor(d / 3600)) + ':' + p2(Math.floor(d % 3600 / 60)) + (secOn && !W.compact ? ':' + p2(d % 60) : '');
    num.innerHTML = W.compact && days ? `<b>${days}</b><span class="lbl">${esc(W.dtext('дн'))}</span><small>${hms}</small>` :
      (days ? `<b>${days}</b><span class="lbl">${esc(W.dtext('дн'))}</span>` : '') + `<b class="h">${hms}</b>`;
  }, smooth: false};
};

function tzOffsetMin(tz, n) {
  try {
    const p = new Intl.DateTimeFormat('en-US', {timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit',
      day: '2-digit', hour: '2-digit', minute: '2-digit'}).formatToParts(n).reduce((o, x) => (o[x.type] = x.value, o), {});
    return Math.round((Date.UTC(+p.year, p.month - 1, +p.day, +p.hour, +p.minute) - n.getTime()) / 60000);
  } catch (e) { return null; }
}
R.world = W => {
  const zones = String(W.opt('zones') || '').split(',').map(x => x.split('=').map(y => y.trim())).filter(x => x[0])
    .map(([name, tz]) => ({name, tz: tz || name}));
  if (!W.compact || W.rows > 2) header(W, 'мировое время', '');
  const list = el('div', 'wl');
  W.body.append(list);
  const max = Math.max(1, Math.floor(W.ih / (W.f * 28)) - (W.compact && W.rows <= 2 ? 0 : 1));
  const rows = zones.slice(0, max).map(z => {
    const e = el('div', 'wr', `<span class="nm"></span><span class="df"></span><b></b>`);
    e.children[0].textContent = W.dtext(z.name);
    list.append(e);
    return [z, e];
  });
  if (!rows.length) list.append(el('div', 'empty', 'укажи города в настройках'));
  return {tick(n) {
    const here = -n.getTimezoneOffset();
    for (const [z, e] of rows) {
      const off = tzOffsetMin(z.tz, n);
      if (off == null) { e.children[2].textContent = '??'; continue; }
      const t = new Date(n.getTime() + off * 60000);
      let h = t.getUTCHours();
      const ap = W.opt('h12') ? (h < 12 ? ' am' : ' pm') : '';
      if (ap) h = h % 12 || 12;
      e.children[2].textContent = p2(h) + ':' + p2(t.getUTCMinutes()) + ap;
      const dh = (off - here) / 60;
      e.children[1].textContent = W.compact ? '' : (dh === 0 ? '±0' : (dh > 0 ? '+' : '') + (Math.round(dh * 10) / 10)) + W.dtext('ч');
      e.classList.toggle('night', t.getUTCHours() < 6 || t.getUTCHours() >= 21);
    }
  }, smooth: false};
};

const SYNODIC = 29.530588853, NEW_MOON = Date.UTC(2000, 0, 6, 18, 14);
const PHASES = ['новолуние', 'растущий серп', 'первая четверть', 'растущая луна', 'полнолуние', 'убывающая луна',
                'последняя четверть', 'убывающий серп'];
function moonSvg(p, S, lit, dark) {
  const r = S / 2 - 1, c = S / 2, k = Math.cos(2 * Math.PI * p), wax = p < 0.5, rx = r * Math.abs(k);
  const sw1 = wax ? 1 : 0, sw2 = k > 0 ? (wax ? 0 : 1) : (wax ? 1 : 0);
  return `<svg width="${S}" height="${S}" viewBox="0 0 ${S} ${S}"><circle cx="${c}" cy="${c}" r="${r}" fill="${dark}"/>` +
    `<path d="M${c} ${c - r}A${r} ${r} 0 0 ${sw1} ${c} ${c + r}A${rx} ${r} 0 0 ${sw2} ${c} ${c - r}Z" fill="${lit}"/></svg>`;
}
R.moon = W => {
  const box = el('div', 'moon', '<div class="mi"></div><div class="mt"><b></b><span></span><small></small></div>');
  W.body.append(box);
  const S = Math.min(W.ih, W.compact ? W.ih * 0.62 : W.iw * 0.45);
  const lit = W.skin === 'nothing' ? W.t.fg : W.skin === 'ios' ? '#f4f1e8' : W.t.accent;
  let last = '';
  return {tick(n) {
    const age = (((n.getTime() - NEW_MOON) / 864e5) % SYNODIC + SYNODIC) % SYNODIC, p = age / SYNODIC;
    const key = (p * 400 | 0) + '';
    if (key === last) return;
    last = key;
    box.children[0].innerHTML = moonSvg(p, S, lit, mix(W.t.solid || W.t.card, W.t.fg, 0.1));
    const ill = Math.round((1 - Math.cos(2 * Math.PI * p)) / 2 * 100), toFull = Math.round(((0.5 - p + 1) % 1) * SYNODIC);
    box.querySelector('b').textContent = W.dtext(PHASES[Math.round(p * 8) % 8]);
    box.querySelector('span').textContent = W.dtext('освещено ' + ill + '%');
    box.querySelector('small').textContent = W.dtext(toFull ? 'до полнолуния ' + toFull + ' дн' : 'полнолуние сегодня');
  }, smooth: false};
};

R.progress = W => {
  if (!W.compact) header(W, 'прогресс', '');
  const kind = W.opt('bars') || 'ascii';
  const B = barRows(W, kind === 'capsule' ? 'capsule' : kind);
  const mid = el('div', 'smid');
  mid.append(B.el);
  W.body.append(mid);
  const names = W.skin === 'ascii' ? {day: 'day', week: 'week', month: 'month', year: 'year'} :
    {day: 'День', week: 'Неделя', month: 'Месяц', year: 'Год'};
  return {tick(n) {
    const Y = n.getFullYear(), M = n.getMonth(), D = n.getDate();
    const day0 = new Date(Y, M, D), wd = (n.getDay() + 6) % 7;
    const part = (a, b) => clamp((n - a) / (b - a), 0, 1);
    const all = {day: part(day0, new Date(Y, M, D + 1)), week: part(new Date(Y, M, D - wd), new Date(Y, M, D - wd + 7)),
                 month: part(new Date(Y, M, 1), new Date(Y, M + 1, 1)), year: part(new Date(Y, 0, 1), new Date(Y + 1, 0, 1))};
    B.set(Object.keys(all).filter(k => W.opt(k) !== false).map(k => ({k, name: names[k], v: all[k],
      txt: (Math.floor(all[k] * 1000) / 10).toFixed(1) + '%'})));
  }, smooth: false};
};

// ------------------------------------------------------------------ «точечные» виджеты
/** Буквы 5×7 для точечного текста: цифры из D7 + H M D % ° - . */
const DOT = Object.assign({}, D7, {
  H: ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  M: ['#...#', '##.##', '#.#.#', '#.#.#', '#...#', '#...#', '#...#'],
  D: ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.'],
  '%': ['##...', '##..#', '...#.', '..#..', '.#...', '#..##', '...##'],
  '°': ['.##..', '#..#.', '.##..', '.....', '.....', '.....', '.....'],
  '-': ['.....', '.....', '.....', '.###.', '.....', '.....', '.....']});
/** Текст из круглых точек (SVG), вписанный в Wmax×Hmax; bg — бледные «выключенные» точки. */
function dotSvg(txt, Wmax, Hmax, bg, color = 'var(--fg)') {
  const cols = [];
  [...String(txt)].filter(ch => DOT[ch]).forEach((ch, i) => {
    if (i) cols.push(null);
    for (let c = 0; c < DOT[ch][0].length; c++) cols.push([ch, c]);
  });
  const W = cols.length * 10, H = 70;
  let s = '';
  cols.forEach((col, ci) => {
    for (let r = 0; r < 7; r++) {
      const on = col && DOT[col[0]][r][col[1]] === '#';
      if (on) s += `<circle cx="${ci * 10 + 5}" cy="${r * 10 + 5}" r="4.1" fill="${color}"/>`;
      else if (bg) s += `<circle cx="${ci * 10 + 5}" cy="${r * 10 + 5}" r="1.3" fill="var(--line)"/>`;
    }
  });
  const k = Math.max(0.05, Math.min(Wmax / W, Hmax / H));
  return `<svg width="${W * k}" height="${H * k}" viewBox="0 0 ${W} ${H}">${s}</svg>`;
}
/** Погода точками 11×9. */
const WXDOT = {
  sun: ['.....#.....', '.#...#...#.', '..#.....#..', '....###....', '##.#####.##', '....###....', '..#.....#..', '.#...#...#.', '.....#.....'],
  moon: ['....####...', '..###......', '.###.......', '.###.......', '.###.......', '.###.......', '..###......', '....####...', '...........'],
  part: ['.......#...', '....#.###.#', '..####.###.', '.######.#..', '########...', '#########..', '##########.', '.########..', '...........'],
  cloud: ['...........', '....###....', '..#######..', '.#########.', '###########', '###########', '.#########.', '...........', '...........'],
  rain: ['....###....', '..#######..', '.#########.', '###########', '.#########.', '...........', '.#..#..#..#', '#..#..#..#.', '...........'],
  storm: ['....###....', '..#######..', '.#########.', '###########', '.####.####.', '....##.....', '...##......', '....##.....', '...##......'],
  snow: ['....###....', '..#######..', '.#########.', '###########', '.#########.', '...........', '.#...#...#.', '...#...#...', '.#...#...#.'],
  fog: ['...........', '###########', '...........', '..#########', '...........', '#########..', '...........', '.##########', '...........'],
};
function wxDot(kind, S, color = 'var(--fg)') {
  const g = WXDOT[kind] || WXDOT[{drizzle: 'rain', showers: 'rain', clear: 'sun', night: 'moon'}[kind]] || WXDOT.cloud;
  const k = S / 11;
  let s = '';
  g.forEach((row, r) => [...row].forEach((c, ci) => {
    if (c === '#') s += `<circle cx="${ci * 10 + 5}" cy="${r * 10 + 5}" r="4.2" fill="${color}"/>`;
  }));
  return `<svg width="${S}" height="${k * 9}" viewBox="0 0 110 90">${s}</svg>`;
}

R.timer = W => {
  const full = Math.max(1, Math.min(600, parseFloat(String(W.opt('min')).replace(',', '.')) || 25)) * 60000;
  const key = 'dw_timer_' + W.w.id + '_' + full;
  const load = () => { try { return JSON.parse(localStorage.getItem(key)) || {}; } catch (e) { return {}; } };
  let st = W.ctx.demo ? {} : load();
  if (st.left == null) st.left = full;
  const save = () => { if (!W.ctx.demo) try { localStorage.setItem(key, JSON.stringify(st)); } catch (e) {} };
  const wide = W.cols > 2, D = Math.min(W.ih, wide ? W.iw * 0.5 : W.iw);
  const box = el('div', 'tmr' + (wide ? ' wide' : ''), `<div class="dial"></div><div class="tx"><b></b><span></span></div>`);
  W.body.append(box);
  const dial = box.firstChild, big = box.querySelector('b'), lbl = box.querySelector('span');
  const N = 60, R0 = 50, ticks = [];
  let svg = `<svg width="${D}" height="${D}" viewBox="0 0 100 100">`;
  for (let i = 0; i < N; i++) {
    const a = i / N * 2 * Math.PI, l = i % 5 ? 7 : 11, x1 = 50 + Math.sin(a) * (R0 - 3), y1 = 50 - Math.cos(a) * (R0 - 3);
    const x2 = 50 + Math.sin(a) * (R0 - 3 - l), y2 = 50 - Math.cos(a) * (R0 - 3 - l);
    svg += `<line x1="${x1.toFixed(2)}" y1="${y1.toFixed(2)}" x2="${x2.toFixed(2)}" y2="${y2.toFixed(2)}" stroke-width="${i % 5 ? 1.6 : 2.4}" stroke-linecap="round"/>`;
  }
  svg += `<circle class="pt" r="4" cx="50" cy="3"/>${wide ? '' : '<text class="tt" x="50" y="53" text-anchor="middle" dominant-baseline="middle"></text>'}</svg>`;
  dial.innerHTML = svg;
  dial.querySelectorAll('line').forEach(x => ticks.push(x));
  const pt = dial.querySelector('.pt'), tt = dial.querySelector('.tt');
  const beep = () => {
    if (W.opt('sound') === false || W.ctx.demo || W.ctx.editing) return;
    try {
      const A = new (window.AudioContext || window.webkitAudioContext)();
      [0, 0.25, 0.5].forEach(t => {
        const o = A.createOscillator(), g = A.createGain();
        o.frequency.value = 880; g.gain.setValueAtTime(0.18, A.currentTime + t); g.gain.exponentialRampToValueAtTime(0.001, A.currentTime + t + 0.2);
        o.connect(g); g.connect(A.destination); o.start(A.currentTime + t); o.stop(A.currentTime + t + 0.22);
      });
    } catch (e) {}
  };
  const left = n => st.end ? Math.max(0, st.end - n) : st.left;
  let lastOn = -1;
  const draw = n => {
    let ms = left(n);
    if (W.ctx.demo) { const e = (performance.now() % 7000) / 6000; ms = e >= 1 ? 0 : full * (1 - e); st.end = ms ? 1 : 0; }
    else if (st.end && !ms) { st = {left: 0}; save(); beep(); }
    const frac = ms / full, on = Math.ceil(frac * N - 1e-9);
    if (on !== lastOn) { ticks.forEach((t, i) => t.classList.toggle('on', i < on)); lastOn = on; }
    const a = frac * 2 * Math.PI;
    pt.setAttribute('cx', (50 + Math.sin(a) * (R0 - 3)).toFixed(2));
    pt.setAttribute('cy', (50 - Math.cos(a) * (R0 - 3)).toFixed(2));
    const sec = Math.ceil(ms / 1000), txt = sec >= 3600 ? Math.floor(sec / 3600) + ':' + p2(Math.floor(sec % 3600 / 60)) + ':' + p2(sec % 60) :
      p2(Math.floor(sec / 60)) + ':' + p2(sec % 60);
    if (tt) tt.textContent = txt; else big.textContent = txt;
    const run = !!st.end;
    W.card.classList.toggle('run', run);
    W.card.classList.toggle('done', !ms);
    lbl.textContent = W.dtext(!ms ? 'готово · нажми' : run ? 'идёт · пауза — клик' : ms < full ? 'пауза · двойной — сброс' : 'клик — старт');
  };
  if (!W.ctx.editing && !W.ctx.demo) {
    W.card.style.cursor = 'pointer';
    W.card.addEventListener('click', () => {
      const n = Date.now(), ms = left(n);
      if (st.end) st = {left: ms};
      else if (!ms) st = {left: full};
      else st = {end: n + ms};
      save(); draw(n);
    });
    W.card.addEventListener('dblclick', () => { st = {left: full}; save(); draw(Date.now()); });
  }
  return {tick: () => draw(Date.now()), smooth: false};
};

R.wround = W => {
  const city = (W.opt('city') || 'Киев').trim();
  const wide = W.cols > 2, S = Math.min(W.ih * (wide ? 0.62 : 0.36), W.iw * (wide ? 0.32 : 0.46));
  const box = el('div', 'wrd' + (wide ? ' wide' : ''), `<div class="ic"></div><div class="tx"><b>--°</b>` +
    `<span class="mm"></span>${wide ? '<span class="ct"></span>' : ''}</div>`);
  W.body.append(box);
  const $ = q => box.querySelector(q);
  const color = W.skin === 'ascii' ? 'var(--accent)' : 'var(--fg)';
  const show = w => {
    $('.ic').innerHTML = wxDot(w.kind, S, color);
    $('b').textContent = w.t + '°';
    $('.mm').innerHTML = `<i>&#8593;</i>${w.max}°&nbsp;&nbsp;<i>&#8595;</i>${w.min}°`;
    if (wide) $('.ct').textContent = W.dtext(w.city + ' · ' + w.text.toLowerCase());
  };
  if (W.ctx.demo) {
    const ks = ['sun', 'part', 'cloud', 'rain', 'storm', 'snow', 'fog', 'moon'];
    let i = 0;
    const step = () => { const t = Math.round(10 * Math.sin(i * 1.1)); show({city, t, max: t + 4, min: t - 3, kind: ks[i++ % ks.length], text: ''}); };
    step();
    const it = setInterval(step, 1100);
    return {destroy: () => clearInterval(it)};
  }
  show({city, t: '--', max: '--', min: '--', kind: 'cloud', text: ''});
  const load = () => fetchWeather(city, W.opt('lat'), W.opt('lon')).then(w => w && show(w)).catch(() => {});
  load();
  const it = setInterval(load, 60e3);
  return {destroy: () => clearInterval(it)};
};

function isoWeek(d) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
  return Math.ceil(((t - Date.UTC(t.getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7);
}
R.bigdate = W => {
  const font = W.opt('font') || 'serif', wide = W.cols > 2;
  let last = '';
  return {tick(n) {
    if (n.toDateString() === last) return;
    last = n.toDateString();
    const D = n.getDate(), wd = DAYS[(n.getDay() + 6) % 7], mo = MONTHS_GEN[n.getMonth()];
    const numH = wide ? W.ih * 0.96 : W.ih * 0.66, numW = wide ? W.iw * 0.5 : W.iw;
    const num = font === 'dots' ? dotSvg(String(D), numW, numH, false) :
      `<b class="${font}" style="font-size:${Math.min(numH, numW / (String(D).length * 0.62))}px">${D}</b>`;
    const week = W.opt('week') !== false ? `<small>${esc(W.dtext('неделя ' + isoWeek(n)))}</small>` : '';
    W.body.innerHTML = '';
    W.body.append(el('div', 'bdt ' + (wide ? 'wide' : ''), wide ?
      `<div class="n">${num}</div><div class="sd"><span class="wd">${esc(W.dtext(wd))}</span><span>${esc(W.dtext(mo + ' ' + n.getFullYear()))}</span>${week}</div>` :
      `<span class="wd">${esc(W.dtext(wd.slice(0, 3) + ', ' + MONTHS_SHORT[n.getMonth()]))}</span><div class="n">${num}</div>${week}`));
  }, smooth: false};
};

R.uptime = W => {
  const one = W.rows < 2;
  const box = el('div', 'upt' + (one ? ' one' : ''), `<div class="v"></div>${one ? '' : '<span class="l"></span><small></small>'}`);
  W.body.append(box);
  let last = '';
  return {sys(d) {
    if (!d) return;
    let sec = d.secs;
    if (sec == null) { const m = /(\d+)d\s*(\d+)h|(\d+)h\s*(\d+)m/.exec(d.up || ''); sec = m ? (m[1] ? m[1] * 86400 + m[2] * 3600 : m[3] * 3600 + m[4] * 60) : 0; }
    const dd = Math.floor(sec / 86400), h = Math.floor(sec % 86400 / 3600), m = Math.floor(sec % 3600 / 60);
    const txt = dd ? dd + 'D' + p2(h) + 'H' : h + 'H' + p2(m) + 'M';
    if (txt !== last) {
      last = txt;
      box.firstChild.innerHTML = dotSvg(txt, W.iw, one ? W.ih : W.ih * 0.5, true);
    }
    if (!one) {
      box.querySelector('.l').textContent = W.dtext('компьютер работает');
      const on = new Date(Date.now() - sec * 1000);
      box.querySelector('small').textContent = W.dtext('включён ' + (dd ? on.getDate() + ' ' + MONTHS_GEN[on.getMonth()] + ' в ' : 'в ') +
        p2(on.getHours()) + ':' + p2(on.getMinutes()));
    }
  }};
};

R.battery = W => {
  const one = W.rows < 2;
  const box = el('div', 'bat' + (one ? ' one' : ''), `<div class="v"></div><div class="cap"><i></i></div>${one ? '' : '<span class="l"></span>'}`);
  W.body.append(box);
  let last = '';
  return {sys(d) {
    if (!d) return;
    const b = (d.sys || []).find(x => x.k === 'bat');
    if (!b) { box.firstChild.innerHTML = ''; if (!one) box.querySelector('.l').textContent = W.dtext('нет батареи'); return; }
    const pc = Math.round(b.v * 100), low = pc <= 20 && !d.ac;
    if (pc + '' + low !== last) {
      last = pc + '' + low;
      box.firstChild.innerHTML = dotSvg(pc + '%', one ? W.iw * 0.6 : W.iw, one ? W.ih * 0.7 : W.ih * 0.42, true, low ? 'var(--red)' : 'var(--fg)');
    }
    box.querySelector('.cap i').style.width = pc + '%';
    box.classList.toggle('low', low);
    box.classList.toggle('ac', !!d.ac);
    if (!one) box.querySelector('.l').textContent = W.dtext(d.ac ? (pc >= 100 ? 'заряжена · от сети' : 'заряжается') : 'от батареи');
  }};
};

// ---- Плеер
const MEDIA_ART = {};          // id обложки → data: URL (программа присылает при смене трека)
const PL_IC = {prev: '<path d="M5 5h2.4v14H5zM19 5v14L8.6 12z"/>', next: '<path d="M16.6 5H19v14h-2.4zM5 5v14l10.4-7z"/>',
               play: '<path d="M7 4.5v15L19.5 12z"/>', pause: '<path d="M6 4.5h4.2v15H6zM13.8 4.5H18v15h-4.2z"/>'};
const plIc = k => `<svg viewBox="0 0 24 24" fill="currentColor">${PL_IC[k]}</svg>`;
/** Имя плеера по AppUserModelID: Spotify.exe → Spotify, …!Microsoft.ZuneMusic → Медиаплеер. */
function playerName(id) {
  id = String(id || '');
  const low = id.toLowerCase();
  const known = [['spotify', 'Spotify'], ['chrome', 'Chrome'], ['msedge', 'Edge'], ['firefox', 'Firefox'], ['opera', 'Opera'],
    ['yandex', 'Яндекс'], ['zunemusic', 'Медиаплеер'], ['zunevideo', 'Кино и ТВ'], ['vlc', 'VLC'], ['telegram', 'Telegram'],
    ['discord', 'Discord'], ['aimp', 'AIMP'], ['foobar', 'foobar2000'], ['itunes', 'iTunes'], ['applemusic', 'Apple Music']];
  for (const [k, n] of known) if (low.includes(k)) return n;
  return id.split('!').pop().replace(/\.exe$/i, '').split(/[.\\/]/).pop() || 'плеер';
}
const fmtT = s => { s = Math.max(0, Math.floor(s || 0)); return Math.floor(s / 60) + ':' + p2(s % 60); };
/** Где сейчас трек: позиция из Windows + сколько прошло с её обновления (если играет). */
function mediaPos(m) {
  if (!m || !(m.dur > 0)) return null;
  const run = m.playing && m.upd ? (Date.now() - m.upd) / 1000 : 0;
  return clamp((m.pos || 0) + Math.max(0, run), 0, m.dur);
}
/** Общая часть плеера для наборов: данные, кнопки, позиция. view(m, pos) перерисовывает. */
function playerCore(W, view) {
  let m = null;
  const act = a => {
    if (W.ctx.onMedia) W.ctx.onMedia(a);
    if (a === 'play' && m) { m = Object.assign({}, m, {playing: !m.playing, pos: mediaPos(m) || m.pos, upd: Date.now()}); view(m, mediaPos(m)); }
  };
  W.card.addEventListener('click', e => {
    const b = e.target.closest('[data-a]');
    if (b) { e.stopPropagation(); act(b.dataset.a); }
  });
  return {
    sys(d) { m = d && d.media || null; view(m, mediaPos(m)); },
    tick() { if (m && m.playing) view(m, mediaPos(m), true); }
  };
}
R.player = W => {
  const one = W.rows < 2, sq = !one && W.cols < 3;
  const showArt = W.opt('art') !== false, showBar = W.opt('bar') !== false && !one && !sq, showApp = W.opt('app') !== false;
  const cs = one ? W.ih : sq ? W.ih * 0.5 : W.ih;
  const box = el('div', 'pl ' + (one ? 'one' : sq ? 'sq' : 'wide') + (showArt ? '' : ' noart'));
  box.style.setProperty('--cs', cs + 'px');
  box.innerHTML = (showArt ? '<div class="pl-art"><img alt="" draggable="false"><i>' + plIc('play') + '</i></div>' : '') +
    `<div class="pl-txt">${showApp && !one ? '<span class="pl-app"></span>' : ''}<b class="pl-t"></b><span class="pl-a"></span></div>` +
    (showBar ? '<div class="pl-bar"><div class="pl-tr"><i></i></div><div class="pl-tm"><span></span><span></span></div></div>' : '') +
    '<div class="pl-ctl">' + (one && W.cols < 3 ? '' : '<button data-a="prev" title="Предыдущий">' + plIc('prev') + '</button>') +
    '<button data-a="play" class="pl-pp" title="Пауза / играть"></button>' +
    (one && W.cols < 3 ? '' : '<button data-a="next" title="Следующий">' + plIc('next') + '</button>') + '</div>';
  W.body.append(box);
  const q = c => box.querySelector(c);
  const img = q('.pl-art img');
  let shown = '', artId = null, pp = null;
  return playerCore(W, (m, pos, tickOnly) => {
    if (!tickOnly) {
      const key = m ? [m.title, m.artist, m.app].join('|') : '';
      if (key !== shown) {
        shown = key;
        q('.pl-t').textContent = W.dtext(m ? m.title || playerName(m.app) : 'ничего не играет');
        q('.pl-a').textContent = W.dtext(m ? m.artist || m.album || '' : 'включи музыку или видео');
        if (q('.pl-app')) q('.pl-app').textContent = W.dtext(m ? '♪ ' + playerName(m.app) : '♪ плеер');
        box.classList.toggle('idle', !m);
      }
      const src = m && m.art ? MEDIA_ART[m.art] || '' : m && m.artSrc || '';
      if (img && src !== artId) { artId = src; img.src = src || ''; box.classList.toggle('has-art', !!src); }
      const playing = !!(m && m.playing);
      if (playing !== pp) { pp = playing; q('.pl-pp').innerHTML = plIc(playing ? 'pause' : 'play'); box.classList.toggle('on', playing); }
    }
    if (showBar) {
      const has = pos != null;
      q('.pl-tr i').style.width = has ? pos / m.dur * 100 + '%' : '0';
      const tm = box.querySelectorAll('.pl-tm span');
      tm[0].textContent = has ? fmtT(pos) : '';
      tm[1].textContent = has ? fmtT(m.dur) : '';
    }
  });
};

// ---- Сеть и видеокарта
/** Скорость: [число, единица]; bits — в битах (как в спидтестах), иначе в байтах. */
function fmtRate(bps, bits) {
  let v = Math.max(0, bps || 0) * (bits ? 8 : 1), i = 0;
  const u = bits ? ['бит/с', 'Кбит/с', 'Мбит/с', 'Гбит/с'] : ['Б/с', 'КБ/с', 'МБ/с', 'ГБ/с'];
  while (v >= 1000 && i < 3) { v /= bits ? 1000 : 1024; i++; }
  return [i && v < 10 ? v.toFixed(1) : String(Math.round(v)), u[i]];
}
const fmtGB = b => (b / 1073741824).toFixed(b >= 10 * 1073741824 ? 0 : 1);
/** История значений для графика (последние n). */
function series(n) { const a = []; return {a, push(v) { a.push(v); if (a.length > n) a.shift(); }}; }
/** SVG-график: area — закрашенная область, line — линия поверх; значения 0…max. */
function chartPaths(svg, area, line, max, n) {
  const pt = (a, i) => `${(n - a.length + i).toFixed(2)},${(100 - Math.min(1, a[i] / max) * 96).toFixed(2)}`;
  const path = a => a.length ? 'M' + a.map((_, i) => pt(a, i)).join(' L') : '';
  const [pa, pb] = svg.querySelectorAll('path');
  pa.setAttribute('d', area.length ? path(area) + ` L${n - 1},100 L${n - area.length},100Z` : '');
  if (pb) pb.setAttribute('d', line && line.length > 1 ? path(line) : '');
}
const CHART = n => `<svg class="pc-g" viewBox="0 0 ${n - 1} 100" preserveAspectRatio="none"><path class="a"/><path class="b"/></svg>`;
R.net = W => {
  const one = W.rows < 2, bits = W.opt('unit') !== 'bytes', graph = W.opt('graph') !== false && !one;
  const showPing = W.opt('ping') !== false && !(one && W.cols < 4);
  const N = 60, dn = series(N), up = series(N);
  const box = el('div', 'pc nt' + (one ? ' one' : ''),
    `<div class="pc-row"><div class="pc-v dn"><i>↓</i><b></b><small></small></div><div class="pc-v up"><i>↑</i><b></b><small></small></div>` +
    (showPing ? '<div class="pc-v pg"><i>◦</i><b></b><small>мс</small></div>' : '') + '</div>' + (graph ? CHART(N) : ''));
  W.body.append(box);
  const q = c => box.querySelector(c);
  return {sys(d) {
    const n = d && d.net;
    if (!n) { q('.dn b').textContent = q('.up b').textContent = '—'; return; }
    dn.push(n.down); up.push(n.up);
    for (const [c, v] of [['.dn', n.down], ['.up', n.up]]) {
      const [x, u] = fmtRate(v, bits);
      q(c + ' b').textContent = x;
      q(c + ' small').textContent = W.dtext(u);
    }
    if (showPing) { q('.pg b').textContent = n.ping == null ? '—' : n.ping; box.classList.toggle('slow', n.ping > 120 || n.ping == null); }
    if (graph) chartPaths(q('svg'), dn.a, up.a, Math.max(1, ...dn.a, ...up.a) * 1.1, N);
  }};
};
R.gpu = W => {
  const one = W.rows < 2, graph = W.opt('graph') !== false && !one, vram = W.opt('vram') !== false, showName = W.opt('name') !== false && !one;
  const N = 60, hist = series(N);
  const box = el('div', 'pc gp' + (one ? ' one' : ''),
    `<div class="pc-row"><div class="pc-v ld"><b></b><small>%</small></div>` +
    (showName ? '<span class="pc-n"></span>' : '') + '</div>' +
    (vram ? '<div class="pc-m"><span>' + W.dtext('VRAM') + '</span><div class="pl-tr"><i></i></div><em></em></div>' : '') +
    (graph ? CHART(N) : ''));
  W.body.append(box);
  const q = c => box.querySelector(c);
  return {sys(d) {
    const g = d && d.gpu;
    if (!g) { q('.ld b').textContent = '—'; return; }
    hist.push(g.load);
    q('.ld b').textContent = Math.round(g.load * 100);
    box.classList.toggle('hot', g.load > 0.9);
    if (showName) q('.pc-n').textContent = W.dtext(String(g.name || '').replace(/^(NVIDIA|AMD|Intel\(R\))\s+/i, ''));
    if (vram) {
      q('.pc-m i').style.width = g.total ? Math.min(100, g.used / g.total * 100) + '%' : '0';
      q('.pc-m em').textContent = g.total ? fmtGB(g.used) + '/' + fmtGB(g.total) + ' ' + W.dtext('ГБ') : fmtGB(g.used) + ' ' + W.dtext('ГБ');
    }
    if (graph) chartPaths(q('svg'), hist.a, null, 1, N);
  }};
};

// ---- Микшер и переключатели
const QI = {
  vol: 'M3 9.5h4l5-4v13l-5-4H3z M15.5 8.5a5 5 0 0 1 0 7 M18 6a8.5 8.5 0 0 1 0 12',
  mute: 'M3 9.5h4l5-4v13l-5-4H3z M16 9.5l5 5 M21 9.5l-5 5',
  theme: 'M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z', power: 'M13 2 4 14h7l-1 8 9-12h-7z',
  icons: 'M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h6v6h-6z', lock: 'M6 11h12v10H6z M8.5 11V7.5a3.5 3.5 0 0 1 7 0V11',
  snip: 'M4 9V4h5 M15 4h5v5 M20 15v5h-5 M9 20H4v-5', bin: 'M4 7h16 M9.5 7V4h5v3 M6.5 7l1 13h9l1-13',
  alarm: 'M12 7.5a6.5 6.5 0 1 0 0 13a6.5 6.5 0 1 0 0-13z M12 10.5v3.5l2.2 1.4 M3.5 5.5 7 3 M20.5 5.5 17 3 M7 21.5l1.5-2 M17 21.5l-1.5-2',
  taskmgr: 'M3 20h18 M6 20v-7 M11 20V5 M16 20v-10', settings: 'M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6z M12 2v3 M12 19v3 M2 12h3 M19 12h3 M4.9 4.9l2.1 2.1 M17 17l2.1 2.1 M4.9 19.1 7 17 M17 7l2.1-2.1'};
const qIc = k => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${QI[k]}"/></svg>`;
/** Ползунок громкости: отправка не чаще раза в 60 мс, колесо мыши — по 5 %. */
function volSlider(onSet) {
  const rg = el('input');
  Object.assign(rg, {type: 'range', min: 0, max: 100, step: 1});
  let last = 0;
  rg.oninput = () => { rg.dragging = true; const t = Date.now(); if (t - last > 60) { last = t; onSet(rg.value / 100); } };
  rg.onchange = () => { onSet(rg.value / 100); setTimeout(() => { rg.dragging = false; }, 1200); };
  rg.addEventListener('wheel', e => {
    e.preventDefault();
    rg.value = clamp(+rg.value + (e.deltaY < 0 ? 5 : -5), 0, 100);
    rg.dragging = true; onSet(rg.value / 100);
    clearTimeout(rg.wj); rg.wj = setTimeout(() => { rg.dragging = false; }, 1200);
  }, {passive: false});
  rg.addEventListener('pointerdown', e => e.stopPropagation());
  return rg;
}
const DV_IC = {
  mouse: 'M12 3a5.5 5.5 0 0 1 5.5 5.5v7a5.5 5.5 0 0 1-11 0v-7A5.5 5.5 0 0 1 12 3z M12 7v3.5',
  keyboard: 'M2.5 7h19v10h-19z M6 10.5h.01 M9.5 10.5h.01 M13 10.5h.01 M16.5 10.5h.01 M7.5 14h9',
  headset: 'M4 15v-3a8 8 0 0 1 16 0v3 M4 14h3.5v6H4z M16.5 14H20v6h-3.5z',
  mic: 'M9 3h6v10H9z M5.5 11a6.5 6.5 0 0 0 13 0 M12 17.5V21 M8.5 21h7',
  camera: 'M12 3.5a7 7 0 1 0 0 14a7 7 0 1 0 0-14z M12 8a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5z M8 21h8',
  gamepad: 'M6.5 8h11a4 4 0 0 1 4 4.4l-.6 4.2a2.4 2.4 0 0 1-4.2 1.2L14.5 15.5h-5l-2.2 2.3a2.4 2.4 0 0 1-4.2-1.2l-.6-4.2A4 4 0 0 1 6.5 8z M7.5 11v3 M6 12.5h3 M16 11.5h.01 M17.5 13.5h.01',
  audio: 'M7 3h10v18H7z M12 12.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5z M12 7h.01',
  phone: 'M7.5 2.5h9v19h-9z M11 18.5h2',
  receiver: 'M9 3h6v5H9z M7 8h10v8.5a3.5 3.5 0 0 1-3.5 3.5h-3A3.5 3.5 0 0 1 7 16.5z',
  other: 'M9 3h6v5H9z M7 8h10v8.5a3.5 3.5 0 0 1-3.5 3.5h-3A3.5 3.5 0 0 1 7 16.5z'};
const dvIc = k => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${DV_IC[k] || DV_IC.other}"/></svg>`;
R.devices = W => {
  const one = W.rows < 2, wired = W.opt('wired') !== false, bar = W.opt('bar') !== false && !one, hrs = W.opt('hours') !== false;
  const pics = W.opt('pics') !== false, own = W.opt('imgs') || {};
  /** Картинка устройства: своя (ссылка/файл из настроек) или из G HUB; нет — значок. */
  const srcOf = d => pics ? own[d.name] || (d.img ? `/api/devimg/${d.img}.png` : '') : '';
  const box = el('div', 'dv' + (one ? ' one' : ''));
  W.body.append(box);
  let keys = '', rows = {};
  const row = d => {
    const src = srcOf(d);
    const r = el('div', 'dv-r', `<span class="dv-i${src ? ' pic' : ''}">${src ? `<img src="${esc(src)}" alt="">` : dvIc(d.kind)}</span>` +
      `<div class="dv-c"><div class="dv-t"><b></b><em></em></div>` +
      (bar && d.bat != null ? '<div class="dv-b"><i></i></div>' : '') + '</div>');
    r.title = d.name;
    const im = r.querySelector('img');
    if (im) im.onerror = () => { const s = im.parentNode; s.classList.remove('pic'); s.innerHTML = dvIc(d.kind); };
    return r;
  };
  return {sys(x) {
    const all = x && x.devs;
    if (!all) {
      if (keys !== '?') { keys = '?'; box.innerHTML = `<div class="empty">${esc(W.dtext('ищу устройства…'))}</div>`; }
      return;
    }
    const list = all.filter(d => d.bat != null).concat(wired ? all.filter(d => d.bat == null) : []);
    const k = list.map(d => d.id + (d.bat != null) + srcOf(d)).join('|');
    if (k !== keys) {
      keys = k;
      box.innerHTML = '';
      rows = {};
      for (const d of list) box.append(rows[d.id] = row(d));
      if (!list.length) box.innerHTML = `<div class="empty">${esc(W.dtext('нет подключённых устройств'))}</div>`;
      box.classList.toggle('haspic', list.some(d => srcOf(d)));
    }
    for (const d of list) {
      const r = rows[d.id], has = d.bat != null, low = has && d.bat <= 15 && !d.chg;
      r.querySelector('b').textContent = W.dtext(d.name);
      const v = has ? (d.chg ? '⚡' : '') + d.bat + '%' + (hrs && d.hrs && !one ? ' · ~' + Math.round(d.hrs) + W.dtext(' ч') : '')
                    : W.dtext(one ? '●' : 'подключено');
      r.querySelector('em').textContent = v;
      r.classList.toggle('low', low);
      r.classList.toggle('chg', !!d.chg);
      r.classList.toggle('nob', !has);
      const b = r.querySelector('.dv-b i');
      if (b) b.style.width = Math.max(0, Math.min(100, d.bat)) + '%';
    }
  }};
};
R.mixer = W => {
  const showMaster = W.opt('master') !== false, showIdle = W.opt('idle') !== false;
  const box = el('div', 'mx');
  W.body.append(box);
  let keys = '', rows = {};
  const send = (key, o) => { if (W.ctx.onAudio) W.ctx.onAudio(Object.assign({key}, o)); };
  const row = a => {
    const r = el('div', 'mx-r' + (a.key === 'master' ? ' mx-m' : ''),
      '<span class="mx-i"></span><div class="mx-c"><div class="mx-t"><b></b><em></em></div><div class="mx-s"></div>' +
      '<div class="mx-pk"><i></i></div></div><button class="mx-mu"></button>');
    const ic = r.querySelector('.mx-i');
    ic.innerHTML = a.key === 'master' ? qIc('vol') : a.sys ? qIc('settings') : `<i>${esc((a.name || '?')[0].toUpperCase())}</i>`;
    const rg = volSlider(v => { send(a.key, {v}); r.querySelector('em').textContent = Math.round(v * 100); });
    r.querySelector('.mx-s').append(rg);
    r.rg = rg;
    r.querySelector('.mx-mu').onclick = e => {
      e.stopPropagation();
      const m = !r.classList.contains('muted');
      r.classList.toggle('muted', m);
      r.querySelector('.mx-mu').innerHTML = qIc(m ? 'mute' : 'vol');
      send(a.key, {mute: m});
    };
    return r;
  };
  return {sys(d) {
    const au = d && d.audio;
    if (!au) {
      if (keys !== '-') { keys = '-'; box.innerHTML = `<div class="empty">${esc(W.dtext('нет устройства вывода звука'))}</div>`; }
      return;
    }
    const list = (showMaster && au.master ? [Object.assign({key: 'master', name: 'Общая громкость'}, au.master)] : [])
      .concat((au.apps || []).filter(a => showIdle || a.on || a.peak > 0));
    const k = list.map(a => a.key).join('|');
    if (k !== keys) {
      keys = k;
      box.innerHTML = '';
      rows = {};
      for (const a of list) box.append(rows[a.key] = row(a));
      if (!list.length) box.innerHTML = `<div class="empty">${esc(W.dtext('сейчас ничего не играет'))}</div>`;
    }
    for (const a of list) {
      const r = rows[a.key];
      r.querySelector('b').textContent = W.dtext(a.name);
      if (!r.rg.dragging) { r.rg.value = Math.round(a.v * 100); r.querySelector('em').textContent = Math.round(a.v * 100); }
      r.classList.toggle('muted', !!a.mute);
      r.classList.toggle('idle', a.key !== 'master' && !a.on);
      r.querySelector('.mx-mu').innerHTML = qIc(a.mute ? 'mute' : 'vol');
      r.querySelector('.mx-pk i').style.width = (a.mute ? 0 : Math.min(1, (a.peak || 0) * 1.4) * 100) + '%';
      const src = a.ic && MEDIA_ART[a.ic];
      if (src && !r.img) { r.img = true; r.querySelector('.mx-i').innerHTML = `<img src="${src}" alt="">`; }
    }
  }};
};
R.toggles = W => {
  const one = W.rows < 2, list = QS.filter(([k]) => W.opt('q_' + k)), showVol = W.opt('vol') !== false && !one;
  const box = el('div', 'qs' + (one ? ' one' : ''));
  const grid = el('div', 'qs-g');
  box.append(grid);
  W.body.append(box);
  let st = {};
  const SUB = {
    mute: s => s.mute ? 'выкл' : 'вкл', theme: s => s.light ? 'светлая' : 'тёмная',
    power: s => ({eff: 'экономия', bal: 'баланс', perf: 'максимум'})[s.power] || '—', icons: s => s.icons ? 'видны' : 'скрыты'};
  const ON = {mute: s => !s.mute, theme: s => !s.light, power: s => s.power === 'perf', icons: s => !!s.icons};
  const tiles = {};
  for (const [k, n] of list) {
    const t = el('button', 'qs-t', `<span class="qs-i">${qIc(k === 'mute' ? 'vol' : k)}</span><span class="qs-n"><b>${esc(W.dtext(n))}</b><small></small></span>`);
    t.title = n;
    t.onclick = e => {
      e.stopPropagation();
      if (W.ctx.onQs) W.ctx.onQs(k);
      if (k === 'mute') st.mute = !st.mute;                 // сразу показать, не дожидаясь программы
      else if (k === 'theme') st.light = !st.light;
      else if (k === 'icons') st.icons = !st.icons;
      else if (k === 'power') st.power = ({eff: 'bal', bal: 'perf', perf: 'eff'})[st.power || 'bal'];
      paint();
    };
    grid.append(tiles[k] = t);
  }
  let rg = null;
  if (showVol) {
    const v = el('div', 'qs-v', `<span>${qIc('vol')}</span>`);
    rg = volSlider(x => W.ctx.onQs && W.ctx.onQs('vol', x));
    v.append(rg);
    box.append(v);
  }
  const paint = () => {
    for (const [k] of list) {
      const t = tiles[k];
      t.classList.toggle('on', ON[k] ? ON[k](st) : false);
      t.querySelector('small').textContent = SUB[k] ? W.dtext(SUB[k](st)) : '';
      if (k === 'mute') t.querySelector('.qs-i').innerHTML = qIc(st.mute ? 'mute' : 'vol');
    }
    if (rg && !rg.dragging && st.vol != null) rg.value = Math.round(st.vol * 100);
  };
  // сетка плиток — под размер карточки: с подписями, если хватает места, иначе только значки
  const n = list.length || 1, em = 14 * W.f, gap = 0.4 * em, availH = W.ih - (showVol ? 1.6 * em : 0);
  const fit = minW => Math.max(1, Math.min(n, Math.floor((W.iw + gap) / (minW * em + gap))));
  let cols = one ? n : fit(6.4);
  const rowsN = Math.ceil(n / cols), tileH = (availH - gap * (rowsN - 1)) / rowsN;
  if (!one && tileH < 2.1 * em) { cols = fit(2.3); box.classList.add('icons'); }
  grid.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
  return {sys(d) { if (d && d.qs) { st = Object.assign({}, d.qs); paint(); } }};
};

// ---- Курсы
const CRYPTO = {BTC: 'bitcoin', ETH: 'ethereum', SOL: 'solana', TON: 'the-open-network', USDT: 'tether', USDC: 'usd-coin',
  BNB: 'binancecoin', XRP: 'ripple', DOGE: 'dogecoin', LTC: 'litecoin', TRX: 'tron', ADA: 'cardano', XMR: 'monero',
  NOT: 'notcoin', DOT: 'polkadot', AVAX: 'avalanche-2', LINK: 'chainlink', SHIB: 'shiba-inu'};
const CUR_SIGN = {USD: '$', EUR: '€', UAH: '₴', RUB: '₽', GBP: '£', PLN: 'zł', KZT: '₸', JPY: '¥', CNY: '¥', TRY: '₺', BTC: '₿'};
/** JSON с кэшем в localStorage (ttl мс); нет сети — последнее сохранённое. */
async function cachedJson(key, url, ttl) {
  let old = null;
  try { old = JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) {}
  if (old && Date.now() - old.t < ttl) return old.d;
  try {
    const r = await fetch(url);
    if (!r.ok) throw new Error(r.status);
    const d = await r.json();
    try { localStorage.setItem(key, JSON.stringify({t: Date.now(), d})); } catch (e) {}
    return d;
  } catch (e) { if (old) return old.d; throw e; }
}
const parsePairs = s => String(s || '').toUpperCase().split(/[,;\s]+/).map(p => p.split(/[\/\-:]/)).filter(p => p.length === 2 && p[0] && p[1])
  .map(([a, b]) => ({a, b, id: a + '/' + b})).slice(0, 8);
/** Курсы пар: [{id, a, b, rate, ch (за сутки, доля) | null}]. Крипта — через цену в USD, обычные — через базу USD. */
async function fetchRates(pairs) {
  const ids = [...new Set(pairs.flatMap(p => [p.a, p.b]).filter(c => CRYPTO[c]).map(c => CRYPTO[c]))];
  const fx = pairs.some(p => !CRYPTO[p.a] || !CRYPTO[p.b]) || ids.length
    ? await cachedJson('dw_fx', 'https://open.er-api.com/v6/latest/USD', 3600e3).catch(() => null) : null;
  const cg = ids.length ? await cachedJson('dw_cg_' + ids.join(','), 'https://api.coingecko.com/api/v3/simple/price?ids=' +
    ids.join(',') + '&vs_currencies=usd&include_24hr_change=true', 600e3).catch(() => null) : null;
  // вчерашние курсы обычных валют — для изменения за сутки (open.er-api отдаёт только текущие)
  const today = new Date().toISOString().slice(0, 10);
  let hist = {};
  try { hist = JSON.parse(localStorage.getItem('dw_fx_days') || '{}'); } catch (e) {}
  if (fx && fx.rates && !hist[today]) {
    hist[today] = fx.rates;
    const days = Object.keys(hist).sort().slice(-3);
    hist = Object.fromEntries(days.map(k => [k, hist[k]]));
    try { localStorage.setItem('dw_fx_days', JSON.stringify(hist)); } catch (e) {}
  }
  const prevDay = Object.keys(hist).sort().filter(k => k < today).pop();
  const usd = (c, r) => {               // цена 1 единицы c в долларах (r — набор курсов «за 1 USD»)
    if (c === 'USD') return 1;
    if (CRYPTO[c]) { const x = cg && cg[CRYPTO[c]]; return x && x.usd; }
    const k = r && r[c];
    return k ? 1 / k : null;
  };
  return pairs.map(p => {
    const ua = usd(p.a, fx && fx.rates), ub = usd(p.b, fx && fx.rates);
    const rate = ua && ub ? ua / ub : null;
    let ch = null;
    const cA = CRYPTO[p.a] && cg && cg[CRYPTO[p.a]], cB = CRYPTO[p.b] && cg && cg[CRYPTO[p.b]];
    if (cA || cB) ch = (1 + ((cA && cA.usd_24h_change) || 0) / 100) / (1 + ((cB && cB.usd_24h_change) || 0) / 100) - 1;
    else if (prevDay && rate) {
      const pa = usd(p.a, hist[prevDay]), pb = usd(p.b, hist[prevDay]);
      if (pa && pb) ch = rate / (pa / pb) - 1;
    }
    return Object.assign({}, p, {rate, ch});
  });
}
/** История пары за 7 дней для графика: крипта — CoinGecko; обычные — Frankfurter (если обе валюты есть у ЕЦБ). */
async function fetchRateHist(p) {
  if (CRYPTO[p.a]) {
    const vs = CRYPTO[p.b] ? 'usd' : p.b.toLowerCase();
    const d = await cachedJson('dw_cgh_' + p.a + vs, `https://api.coingecko.com/api/v3/coins/${CRYPTO[p.a]}/market_chart?vs_currency=${vs}&days=7`, 1800e3);
    return (d.prices || []).map(x => x[1]);
  }
  if (![p.a, p.b].every(c => ECB.includes(c))) return [];     // у ЕЦБ нет этой валюты — графика нет
  const from = new Date(Date.now() - 8 * 864e5).toISOString().slice(0, 10);
  const d = await cachedJson('dw_frk_' + p.id, `https://api.frankfurter.dev/v1/${from}..?base=${p.a}&symbols=${p.b}`, 3600e3);
  return Object.keys(d.rates || {}).sort().map(k => d.rates[k][p.b]).filter(x => x);
}
const ECB = 'USD EUR JPY BGN CZK DKK GBP HUF PLN RON SEK CHF ISK NOK TRY AUD BRL CAD CNY HKD IDR ILS INR KRW MXN MYR NZD PHP SGD THB ZAR'.split(' ');
const fmtRateNum = v => v == null ? '—' : v.toLocaleString('ru', {maximumFractionDigits: v >= 1000 ? 0 : v >= 10 ? 2 : v >= 1 ? 3 : 6});
R.rates = W => {
  const one = W.rows < 2, pairs = parsePairs(W.opt('pairs'));
  const chart = W.opt('chart') !== false && !one && W.rows >= 2 && pairs.length > 0;
  const big = !one && pairs.length === 1;
  const box = el('div', 'rt' + (one ? ' one' : '') + (big ? ' big' : ''));
  const list = el('div', 'rt-l');
  box.append(list);
  if (chart) box.insertAdjacentHTML('beforeend', '<svg class="pc-g" viewBox="0 0 99 100" preserveAspectRatio="none"><path class="a"/></svg>');
  W.body.append(box);
  if (!pairs.length) { list.innerHTML = `<div class="empty">${esc(W.dtext('впиши пары в настройках'))}</div>`; return {}; }
  const draw = rows => {
    list.innerHTML = (one ? rows.slice(0, 1) : rows).map(r => {
      const up = r.ch > 0.0005, dn = r.ch < -0.0005;
      const ch = r.ch == null ? '' : `<em class="${up ? 'up' : dn ? 'dn' : ''}">${up ? '▲' : dn ? '▼' : '•'}${Math.abs(r.ch * 100).toFixed(r.ch && Math.abs(r.ch) < 0.01 ? 2 : 1)}%</em>`;
      return `<div class="rt-r"><span>${esc(r.a)}<i>/${esc(r.b)}</i></span><b>${fmtRateNum(r.rate)}<small>${esc(CUR_SIGN[r.b] || '')}</small></b>${ch}</div>`;
    }).join('');
  };
  let alive = true, job = 0;
  const load = async () => {
    try { draw(await fetchRates(pairs)); }
    catch (e) { list.innerHTML = `<div class="empty">${esc(W.dtext('нет связи с сервером курсов'))}</div>`; }
    if (chart) {
      try {
        let h = [];
        for (const p of pairs) {                 // первая пара, для которой есть история
          try { h = await fetchRateHist(p); } catch (e) { h = []; }
          if (h.length > 1) break;
        }
        if (!alive || h.length < 2) return;
        const lo = Math.min(...h), hi = Math.max(...h), span = hi - lo || 1;
        const pts = h.map((v, i) => `${(i / (h.length - 1) * 99).toFixed(2)},${(96 - (v - lo) / span * 88).toFixed(2)}`);
        box.querySelector('.pc-g .a').setAttribute('d', 'M' + pts.join(' L') + ' L99,100 L0,100Z');
        box.classList.toggle('fall', h[h.length - 1] < h[0]);
      } catch (e) {}
    }
  };
  load();
  job = setInterval(load, 600e3);
  return {destroy() { alive = false; clearInterval(job); }};
};

// ------------------------------------------------------------------ будильник, живой фон, лимиты ИИ, игры Steam
/** Ближайший звонок будильника a = {t:'ЧЧ:ММ', days:[0..6 — пн…вс], on}; пустые days — каждый день. */
function alarmNext(a, now) {
  if (!a || a.on === false) return null;
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(a.t || ''));
  if (!m) return null;
  const days = Array.isArray(a.days) ? a.days : [];
  for (let d = 0; d < 8; d++) {
    const x = new Date(now.getFullYear(), now.getMonth(), now.getDate() + d, +m[1], +m[2], 0, 0);
    if (x > now && (!days.length || days.includes((x.getDay() + 6) % 7))) return x;
  }
  return null;
}
const ALARM_DAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
function alarmDays(days) {
  const d = (Array.isArray(days) ? days : []).slice().sort();
  if (!d.length || d.length === 7) return 'каждый день';
  if (d.join() === '0,1,2,3,4') return 'по будням';
  if (d.join() === '5,6') return 'по выходным';
  return d.map(i => ALARM_DAYS[i]).join(' ');
}
const fmtIn = ms => {
  const m = Math.max(0, Math.round(ms / 60000)), h = Math.floor(m / 60), d = Math.floor(h / 24);
  return d ? d + ' д ' + (h % 24) + ' ч' : h ? h + ' ч ' + (m % 60) + ' мин' : m + ' мин';
};
R.alarm = W => {
  const list = () => (Array.isArray(W.opt('alarms')) ? W.opt('alarms') : []).filter(a => a && a.t);
  const one = W.rows < 2, showList = W.opt('list') !== false && !one && W.rows >= 3 || W.opt('list') !== false && W.cols >= 4 && !one;
  const box = el('div', 'al' + (one ? ' one' : ''));
  W.body.append(box);
  const toggle = (a, on) => {
    if (!W.ctx.onOpt) return;
    const all = list().map(x => x === a ? Object.assign({}, x, {on}) : x);
    W.w.opt.alarms = all;
    W.ctx.onOpt(W.w.id, {alarms: all});
    key = '';
    tick();
  };
  let key = '';
  const tick = () => {
    const n = W.now(), al = list();
    const nx = al.map(a => ({a, at: alarmNext(a, n)})).filter(x => x.at).sort((x, y) => x.at - y.at);
    const k = (nx[0] ? +nx[0].at : 0) + '|' + Math.floor(n / 60000) + '|' + al.map(a => a.on !== false).join();
    if (k === key) return;
    key = k;
    if (!al.length) { box.innerHTML = `<div class="empty">${esc(W.dtext('добавь будильник в настройках'))}</div>`; return; }
    const top = nx[0];
    const big = top ? top.a.t : '--:--';
    const sub = top ? W.dtext('через ' + fmtIn(top.at - n)) : W.dtext('все выключены');
    const lab = top ? W.dtext((top.a.label ? top.a.label + ' · ' : '') + alarmDays(top.a.days)) : '';
    if (one) {
      box.innerHTML = `<span class="al-ic">${qIc('alarm')}</span><b class="al-t">${esc(big)}</b><span class="al-s">${esc(sub)}</span>`;
      return;
    }
    box.innerHTML = `<div class="al-top"><span class="al-ic">${qIc('alarm')}</span><b class="al-t">${esc(big)}</b></div>` +
      `<div class="al-s">${esc(sub)}</div><div class="al-l">${esc(lab)}</div>`;
    if (showList && al.length > 1) {
      const ul = el('div', 'al-list');
      for (const a of al) {
        const r = el('div', 'al-r' + (a.on === false ? ' off' : ''),
          `<b>${esc(a.t)}</b><span>${esc(W.dtext(a.label || alarmDays(a.days)))}</span><i class="al-sw"></i>`);
        r.querySelector('.al-sw').onclick = e => { e.stopPropagation(); toggle(a, a.on === false); };
        ul.append(r);
      }
      box.append(ul);
    }
  };
  return {tick};
};

/** Живой фон: анимация на холсте во всю карточку (матрица, дождь, звёзды, снег, «жизнь», плазма и огонь из символов). */
const AMB_CH = ' .:-=+*#%@';
const AMB = {
  matrix(c, w, h, col, k) {
    const fs = Math.max(9, 14 * k.f), cols = Math.ceil(w / fs), y = Array.from({length: cols}, () => Math.random() * -h / fs);
    const glyph = () => String.fromCharCode(Math.random() < 0.7 ? 0x30a0 + Math.random() * 96 : 48 + Math.random() * 10);
    c.font = fs + 'px ' + k.mono;
    return dt => {
      k.fade(0.09 * dt);
      for (let i = 0; i < cols; i++) {
        if (Math.random() > k.dens * 0.9 && y[i] < 0) continue;
        c.fillStyle = Math.random() < 0.08 ? col.fg : col.accent;
        c.fillText(glyph(), i * fs, y[i] * fs);
        y[i] += dt * k.speed;
        if (y[i] * fs > h && Math.random() > 0.975) y[i] = Math.random() * -8;
      }
    };
  },
  rain(c, w, h, col, k) {
    const n = Math.round(w * h / 1400 * k.dens), drops = Array.from({length: n}, () => ({x: Math.random() * w, y: Math.random() * h, v: 0.6 + Math.random()}));
    const splash = [];
    return dt => {
      c.clearRect(0, 0, w, h);
      c.strokeStyle = col.accent;
      c.lineWidth = Math.max(1, k.f);
      c.globalAlpha = 0.75;
      c.beginPath();
      for (const d of drops) {
        const L = 9 * k.f * d.v;
        c.moveTo(d.x, d.y); c.lineTo(d.x - L * 0.18, d.y + L);
        d.y += dt * k.speed * 7 * k.f * d.v; d.x -= dt * k.speed * 1.2 * k.f * d.v;
        if (d.y > h) { if (splash.length < 60) splash.push({x: d.x, y: h - 2, r: 0}); d.y = -10 - Math.random() * 30; d.x = Math.random() * (w + 40); }
      }
      c.stroke();
      c.globalAlpha = 0.4;
      for (let i = splash.length - 1; i >= 0; i--) {
        const s = splash[i];
        c.beginPath(); c.ellipse(s.x, s.y, s.r * 2.2, s.r * 0.6, 0, Math.PI, 0); c.stroke();
        s.r += dt * 0.7 * k.f;
        if (s.r > 4 * k.f) splash.splice(i, 1);
      }
      c.globalAlpha = 1;
    };
  },
  stars(c, w, h, col, k) {
    const n = Math.round(260 * k.dens * Math.sqrt(w * h) / 300), S = () => ({x: (Math.random() - 0.5) * w, y: (Math.random() - 0.5) * h, z: Math.random() * w});
    const st = Array.from({length: n}, S);
    return dt => {
      c.clearRect(0, 0, w, h);
      for (const s of st) {
        const pz = s.z;
        s.z -= dt * k.speed * w * 0.012;
        if (s.z < 1) { Object.assign(s, S(), {z: w}); continue; }
        const sx = w / 2 + s.x / s.z * w * 0.5, sy = h / 2 + s.y / s.z * w * 0.5;
        const px = w / 2 + s.x / pz * w * 0.5, py = h / 2 + s.y / pz * w * 0.5;
        if (sx < 0 || sx > w || sy < 0 || sy > h) { Object.assign(s, S(), {z: w}); continue; }
        const b = 1 - s.z / w;
        c.strokeStyle = b > 0.7 ? col.fg : col.accent;
        c.globalAlpha = Math.min(1, b * 1.4);
        c.lineWidth = Math.max(0.7, b * 2.4 * k.f);
        c.beginPath(); c.moveTo(px, py); c.lineTo(sx, sy); c.stroke();
      }
      c.globalAlpha = 1;
    };
  },
  snow(c, w, h, col, k) {
    const n = Math.round(w * h / 900 * k.dens), fl = Array.from({length: n}, () => ({x: Math.random() * w, y: Math.random() * h, r: 0.6 + Math.random() * 2.2, p: Math.random() * 6}));
    let t = 0;
    return dt => {
      t += dt * 0.03;
      c.clearRect(0, 0, w, h);
      c.fillStyle = col.fg;
      for (const s of fl) {
        s.y += dt * k.speed * s.r * 0.45 * k.f;
        s.x += Math.sin(t + s.p) * 0.35 * dt;
        if (s.y > h + 4) { s.y = -4; s.x = Math.random() * w; }
        c.globalAlpha = 0.35 + s.r / 4;
        c.beginPath(); c.arc(s.x, s.y, s.r * k.f, 0, 7); c.fill();
      }
      c.globalAlpha = 1;
    };
  },
  life(c, w, h, col, k) {
    const cs = Math.max(4, Math.round(8 * k.f / Math.sqrt(k.dens))), cols = Math.ceil(w / cs), rows = Math.ceil(h / cs);
    let g = new Uint8Array(cols * rows), age = new Uint16Array(cols * rows), gen = 0, acc = 0, hist = [];
    const seed = () => { for (let i = 0; i < g.length; i++) { g[i] = Math.random() < 0.28 ? 1 : 0; age[i] = 0; } gen = 0; hist = []; };
    seed();
    return dt => {
      acc += dt * k.speed;
      if (acc >= 2.2) {
        acc = 0;
        const n = new Uint8Array(g.length);
        let pop = 0;
        for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
          let s = 0;
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (dx || dy) s += g[((y + dy + rows) % rows) * cols + (x + dx + cols) % cols];
          const i = y * cols + x, v = s === 3 || (s === 2 && g[i]) ? 1 : 0;
          n[i] = v; age[i] = v ? Math.min(age[i] + 1, 999) : 0; pop += v;
        }
        g = n; gen++;
        hist.push(pop); if (hist.length > 30) hist.shift();
        if (pop < cols * rows * 0.02 || gen > 600 || (hist.length === 30 && Math.max(...hist) - Math.min(...hist) < 3)) seed();
      }
      c.clearRect(0, 0, w, h);
      for (let i = 0; i < g.length; i++) {
        if (!g[i]) continue;
        c.fillStyle = age[i] < 2 ? col.fg : col.accent;
        c.globalAlpha = age[i] < 2 ? 1 : 0.55 + 0.45 / Math.min(age[i], 8);
        c.fillRect((i % cols) * cs + 1, Math.floor(i / cols) * cs + 1, cs - 2, cs - 2);
      }
      c.globalAlpha = 1;
    };
  },
  plasma(c, w, h, col, k) {
    const fs = Math.max(8, 12 * k.f / Math.sqrt(k.dens)), cw = fs * 0.62, cols = Math.ceil(w / cw), rows = Math.ceil(h / fs);
    let t = 0;
    c.font = fs + 'px ' + k.mono;
    c.textBaseline = 'top';
    return dt => {
      t += dt * 0.045 * k.speed;
      c.clearRect(0, 0, w, h);
      for (let y = 0; y < rows; y++) {
        let line = '';
        for (let x = 0; x < cols; x++) {
          const v = Math.sin(x * 0.16 + t) + Math.sin(y * 0.21 - t * 1.3) + Math.sin((x + y) * 0.11 + t * 0.7) + Math.sin(Math.hypot(x - cols / 2, y - rows / 2) * 0.22 - t * 1.8);
          line += AMB_CH[Math.max(0, Math.min(9, Math.floor((v + 4) / 8 * 10)))];
        }
        c.fillStyle = y % 2 ? col.accent : col.fg;
        c.globalAlpha = 0.85;
        c.fillText(line, 0, y * fs);
      }
      c.globalAlpha = 1;
    };
  },
  fire(c, w, h, col, k) {
    const fs = Math.max(8, 12 * k.f / Math.sqrt(k.dens)), cw = fs * 0.62, cols = Math.ceil(w / cw), rows = Math.ceil(h / fs) + 1;
    const f = new Float32Array(cols * rows);
    c.font = fs + 'px ' + k.mono;
    c.textBaseline = 'top';
    let acc = 0;
    return dt => {
      acc += dt * k.speed;
      while (acc >= 1) {
        acc -= 1;
        for (let x = 0; x < cols; x++) f[(rows - 1) * cols + x] = Math.random() < 0.6 ? 1 : f[(rows - 1) * cols + x] * 0.6;
        for (let y = 0; y < rows - 1; y++) for (let x = 0; x < cols; x++) {
          const sx = Math.min(cols - 1, Math.max(0, x + Math.round(Math.random() * 2 - 1)));
          f[y * cols + x] = Math.max(0, f[(y + 1) * cols + sx] - Math.random() * 2.4 / (rows * 0.6));   // огонь — до середины карточки
        }
      }
      c.clearRect(0, 0, w, h);
      for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
        const v = f[y * cols + x];
        if (v < 0.14) continue;
        c.fillStyle = v > 0.75 ? col.fg : v > 0.4 ? col.accent : col.sub;
        c.fillText(AMB_CH[Math.min(9, Math.ceil(v * 9))], x * cw, y * fs);
      }
    };
  },
};
const AMB_FX = [['matrix', 'матрица'], ['rain', 'дождь'], ['stars', 'звёзды'], ['snow', 'снег'], ['life', 'игра «Жизнь»'],
  ['plasma', 'плазма из символов'], ['fire', 'огонь из символов']];
R.ambient = W => {
  const fx = AMB[W.opt('fx')] ? W.opt('fx') : 'matrix';
  const dpr = Math.min(2, window.devicePixelRatio || 1), w = W.w0, h = W.h0;
  const cv = el('canvas', 'amb');
  cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
  W.card.insertBefore(cv, W.body);
  const c = cv.getContext('2d');
  c.scale(dpr, dpr);
  const cs = getComputedStyle(W.card), v = n => cs.getPropertyValue(n).trim();
  const col = {fg: v('--fg') || '#ccc', accent: v('--accent') || '#fff', sub: v('--sub') || '#777'};
  const k = {f: W.f, mono: v('--mono') || 'monospace', speed: {slow: 0.5, normal: 1, fast: 1.8}[W.opt('speed')] || 1,
    dens: {low: 0.55, mid: 1, high: 1.7}[W.opt('density')] || 1,
    fade: a => { c.globalCompositeOperation = 'destination-out'; c.fillStyle = `rgba(0,0,0,${Math.min(1, a)})`; c.fillRect(0, 0, w, h); c.globalCompositeOperation = 'source-over'; }};
  const step = AMB[fx](c, w, h, col, k);
  const txt = String(W.opt('text') || '').trim();
  if (txt) W.body.append(el('div', 'amb-t', esc(W.dtext(txt))));
  const fps = W.ctx.demo ? 30 : 24;
  let last = performance.now(), alive = true;
  const it = setInterval(() => {
    if (!alive) return;
    const n = performance.now(), dt = Math.min(4, (n - last) / (1000 / 30));
    last = n;
    try { step(dt); } catch (e) { clearInterval(it); }
  }, 1000 / fps);
  return {destroy() { alive = false; clearInterval(it); }};
};

/** Лимиты Claude и Codex: программа читает их на ПК (/api/ai). */
const AI_DEMO = {claude: {ok: true, exact: true, plan: 'max', w5: {p: 42, reset: Date.now() / 1000 + 7800}, week: {p: 17, reset: Date.now() / 1000 + 3.2 * 86400}},
  codex: {ok: true, plan: 'plus', w5: {p: 34, reset: Date.now() / 1000 + 9500, mins: 300}, week: {p: 5, reset: Date.now() / 1000 + 5.5 * 86400, mins: 10080}}};
const fmtTok = n => n >= 1e6 ? (n / 1e6).toFixed(n >= 1e7 ? 0 : 1) + 'M' : n >= 1e3 ? Math.round(n / 1e3) + 'K' : String(n || 0);
const winName = m => !m ? '' : m === 300 ? '5 ч' : m === 10080 ? 'неделя' : m % 1440 === 0 ? m / 1440 + ' дн' : m % 60 === 0 ? m / 60 + ' ч' : m + ' мин';
R.ai = W => {
  const one = W.rows < 2, showWeek = W.opt('week') !== false, showReset = W.opt('reset') !== false;
  const who = [['claude', 'Claude'], ['codex', 'Codex']].filter(([k]) => W.opt(k) !== false);
  const box = el('div', 'ai' + (one ? ' one' : ''));
  W.body.append(box);
  if (!who.length) { box.innerHTML = `<div class="empty">${esc(W.dtext('включи Claude или Codex в настройках'))}</div>`; return {}; }
  let data = W.ctx.demo ? AI_DEMO : null, alive = true;
  const bar = (p, cls = '') => `<div class="ai-b${cls}"><i style="width:${Math.max(0, Math.min(100, p))}%"></i></div>`;
  const draw = () => {
    if (!data) { box.innerHTML = `<div class="empty">${esc(W.dtext('читаю лимиты…'))}</div>`; return; }
    const now = Date.now() / 1000;
    const rows = who.map(([k, name]) => {
      const d = data[k] || {};
      if (!d.ok) return {k, name, err: d.err || 'нет данных'};
      const fix = x => x && Object.assign({}, x, x.reset && x.reset < now ? {p: 0, stale: true} : {});
      return {k, name, d, w5: fix(d.w5), wk: fix(d.week)};
    });
    if (one) {
      box.innerHTML = rows.map(r => r.err ? `<span class="ai-o"><b>${esc(r.name)}</b><em>—</em></span>` :
        `<span class="ai-o${r.w5 && r.w5.p >= 80 ? ' hot' : ''}"><b>${esc(r.name)}</b>${r.d.exact === false ?
          `<em>${fmtTok(r.w5.tok)}</em>` : `<em>${Math.round(r.w5 ? r.w5.p : 0)}%</em>`}${bar(r.w5 ? r.w5.p : 0)}</span>`).join('');
      return;
    }
    box.innerHTML = rows.map(r => {
      if (r.err) return `<div class="ai-p"><div class="ai-h"><b>${esc(r.name)}</b></div><div class="ai-e">${esc(W.dtext(r.err))}</div></div>`;
      const plan = r.d.plan ? `<small>${esc(String(r.d.plan).toUpperCase())}</small>` : '';
      const line = (lab, x, extra) => {
        if (!x) return '';
        const left = x.stale ? 'окно сброшено' : x.reset ? 'сброс через ' + fmtIn((x.reset - now) * 1000) : '';
        return `<div class="ai-w${x.p >= 80 ? ' hot' : ''}"><span class="ai-l">${esc(W.dtext(lab))}</span>${bar(x.p)}` +
          `<b>${extra != null ? esc(extra) : Math.round(x.p) + '%'}</b>${showReset && left ? `<em>${esc(W.dtext(left))}</em>` : ''}</div>`;
      };
      let body = '';
      if (r.d.exact === false) {        // Claude без входа Claude Code — оценка по журналам: токены, а полоса — от пика за неделю
        body = line('5 ч', r.w5, '≈' + fmtTok(r.w5.tok)) +
          (showWeek ? `<div class="ai-w"><span class="ai-l">${esc(W.dtext('7 дн'))}</span><b class="ai-wk">≈${fmtTok(r.wk.tok)} ${esc(W.dtext('токенов'))} · ${r.wk.n} ${esc(W.dtext('ответов'))}</b></div>` : '');
      } else {
        body = line(winName(r.w5 && r.w5.mins) || '5 ч', r.w5) + (showWeek ? line(winName(r.wk && r.wk.mins) || 'неделя', r.wk) : '');
      }
      return `<div class="ai-p ai-${r.k}"><div class="ai-h"><b>${esc(r.name)}</b>${plan}${r.d.exact === false ? `<small class="est">${esc(W.dtext('оценка'))}</small>` : ''}</div>${body}</div>`;
    }).join('');
  };
  const load = async () => {
    try { const r = await fetch('/api/ai'); if (r.ok) data = await r.json(); } catch (e) {}
    if (alive) draw();
  };
  draw();
  let job = 0, redraw = 0;
  if (!W.ctx.demo) { load(); job = setInterval(load, 60e3); }
  redraw = setInterval(draw, 30e3);
  return {destroy() { alive = false; clearInterval(job); clearInterval(redraw); }};
};

/** Игры Steam: обложки из кэша Steam (/api/gameimg), запуск — сообщением программе (steam://rungameid). */
let GAMES = null;
function loadGames() {
  if (GAMES && Date.now() - GAMES.t < 60e3) return GAMES.p;
  const p = fetch('/api/games').then(r => r.ok ? r.json() : {games: [], steam: false}).catch(() => ({games: [], steam: false, off: true}));
  GAMES = {t: Date.now(), p};
  return p;
}
const agoText = t => {
  if (!t) return 'не запускалась';
  const d = Math.floor((Date.now() / 1000 - t) / 86400);
  return d <= 0 ? 'сегодня' : d === 1 ? 'вчера' : d < 30 ? d + ' ' + ruPlural(d, 'день', 'дня', 'дней') + ' назад' : Math.floor(d / 30) + ' мес назад';
};
const hoursText = m => !m ? '' : m < 60 ? m + ' мин' : Math.round(m / 60).toLocaleString('ru') + ' ч';
R.games = W => {
  const look = W.opt('look') || 'cover', showTime = W.opt('time') !== false;
  const flat = W.rows < 2;
  const box = el('div', 'gm gm-' + (flat ? 'flat' : look));
  W.body.append(box);
  let alive = true;
  const img = (g, kinds, cls) => {
    const im = new Image();
    im.className = cls; im.alt = ''; im.draggable = false;
    let i = 0;
    const next = () => {
      if (i >= kinds.length) { im.replaceWith(el('div', cls + ' gm-x', `<span>${esc(g.name)}</span>`)); return; }
      im.src = '/api/gameimg/' + g.id + '/' + kinds[i++];
    };
    im.onerror = next;
    next();
    return im;
  };
  const launch = (g, t) => {
    if (W.ctx.editing || !W.ctx.onGame) return;
    t.classList.remove('go'); void t.offsetWidth; t.classList.add('go');
    W.ctx.onGame(g.id);
  };
  const draw = d => {
    if (!alive) return;
    const all = d.games || [];
    const pick = (Array.isArray(W.opt('games')) ? W.opt('games') : []).map(String);
    let list = pick.length ? pick.map(id => all.find(g => g.id === id)).filter(Boolean) : all.filter(g => g.last).concat(all.filter(g => !g.last));
    if (!list.length) {
      box.innerHTML = `<div class="empty">${esc(W.dtext(d.off ? 'игры видны только в программе на ПК' : !d.steam ? 'Steam не найден на этом ПК' : 'нет установленных игр'))}</div>`;
      return;
    }
    box.innerHTML = '';
    const gap = Math.max(4, Math.round(6 * W.f));
    let n, mk;
    if (flat) {                         // в одну строку — значки
      const s = W.ih;
      n = Math.max(1, Math.floor((W.iw + gap) / (s + gap)));
      mk = g => { const t = el('button', 'gm-t'); t.style.width = t.style.height = s + 'px'; t.append(img(g, ['icon', 'logo', 'header'], 'gm-i')); return t; };
    } else if (look === 'list') {
      const rh = Math.max(22, 30 * W.f);
      n = Math.max(1, Math.floor((W.ih + gap) / (rh + gap)));
      mk = g => {
        const t = el('button', 'gm-t gm-row');
        t.style.height = rh + 'px';
        t.append(img(g, ['icon', 'logo', 'header'], 'gm-i'));
        t.insertAdjacentHTML('beforeend', `<span class="gm-n">${esc(g.name)}</span>` +
          (showTime ? `<em>${esc(W.dtext([hoursText(g.mins), agoText(g.last)].filter(Boolean).join(' · ')))}</em>` : ''));
        return t;
      };
    } else {
      const ratio = look === 'header' ? 460 / 215 : 2 / 3;
      // сколько плиток влезает: рядами, плитка — максимально крупная
      let best = null;
      for (let r = 1; r <= 4; r++) {
        const th = (W.ih - gap * (r - 1)) / r, tw = th * ratio, c = Math.floor((W.iw + gap) / (tw + gap));
        if (c < 1) { const tw2 = W.iw, th2 = tw2 / ratio; if (th2 * r + gap * (r - 1) <= W.ih) best = best || {r, c: 1, tw: tw2, th: th2}; continue; }
        const cand = {r, c, tw, th};
        if (!best || cand.tw * cand.th * Math.min(list.length, r * c) > best.tw * best.th * Math.min(list.length, best.r * best.c)) best = cand;
      }
      best = best || {r: 1, c: 1, tw: W.iw, th: W.iw / ratio};
      n = best.r * best.c;
      box.style.gridTemplateColumns = `repeat(${best.c}, ${best.tw}px)`;
      box.style.gridAutoRows = best.th + 'px';
      box.style.gap = gap + 'px';
      mk = g => {
        const t = el('button', 'gm-t gm-card');
        t.append(img(g, look === 'header' ? ['header', 'hero', 'cover'] : ['cover', 'header'], 'gm-c'));
        if (showTime && (g.mins || g.last)) t.insertAdjacentHTML('beforeend', `<em>${esc(W.dtext(hoursText(g.mins) || agoText(g.last)))}</em>`);
        return t;
      };
    }
    if (look !== 'list' || flat) box.style.gap = gap + 'px';
    for (const g of list.slice(0, n)) {
      const t = mk(g);
      t.title = g.name + (g.mins ? ' · ' + hoursText(g.mins) : '') + (g.last ? ' · ' + agoText(g.last) : '');
      t.onclick = e => { e.stopPropagation(); launch(g, t); };
      box.append(t);
    }
  };
  loadGames().then(draw);
  const job = setInterval(() => loadGames().then(draw), 5 * 60e3);
  return {destroy() { alive = false; clearInterval(job); }};
};

R.photo = W => {
  const key = String(W.opt('pic') || '');
  W.card.classList.add('ph');
  if (!key) {
    W.body.append(el('div', 'empty ph-empty', '<b>[ фото ]</b><span>' + esc(W.dtext('выбери фото в настройках')) + '</span>'));
    return {};
  }
  const Wc = W.w0, Hc = W.h0;
  const img = new Image();
  img.className = 'ph-img';
  img.draggable = false;
  img.alt = '';
  const pos = {px: +(W.w.opt || {}).px, py: +(W.w.opt || {}).py, zoom: +(W.w.opt || {}).zoom};
  if (!(pos.px >= 0 && pos.px <= 1)) pos.px = 0.5;
  if (!(pos.py >= 0 && pos.py <= 1)) pos.py = 0.5;
  if (!(pos.zoom >= 1)) pos.zoom = 1;
  const geo = () => {          // размер картинки на карточке и сколько её «лишнего» по краям
    const nw = img.naturalWidth || 1, nh = img.naturalHeight || 1;
    const s = (W.opt('fit') === 'contain' ? Math.min(Wc / nw, Hc / nh) : Math.max(Wc / nw, Hc / nh)) * pos.zoom;
    return {dw: nw * s, dh: nh * s, Wc, Hc};
  };
  const place = () => {
    if (!img.naturalWidth) return;
    const g = geo();
    Object.assign(img.style, {width: g.dw + 'px', height: g.dh + 'px',
      left: (Wc - g.dw) * pos.px + 'px', top: (Hc - g.dh) * pos.py + 'px'});
  };
  img.onload = () => { place(); W.card.classList.add('ph-ok'); };
  img.onerror = () => W.body.append(el('div', 'empty ph-empty', '<b>[ нет фото ]</b>'));
  img.src = '/api/pic/' + encodeURIComponent(key);
  W.card.insertBefore(img, W.body);
  const cap = String(W.opt('caption') || '').trim();
  if (cap) W.body.append(el('div', 'ph-cap', esc(W.dtext(cap))));
  // для настройщика: двигать и масштабировать фото прямо на предпросмотре
  W.card.dwPhoto = {pos, geo, place};
  if (W.ctx.demo) {            // предпросмотр анимации — медленный «наезд» камеры по фото
    const base = Object.assign({}, pos), t0 = performance.now();
    return {tick() {
      const e = (performance.now() - t0) / 9000 * 2 * Math.PI;
      pos.zoom = Math.max(1, base.zoom) * (1.12 + 0.1 * Math.sin(e));
      pos.px = 0.5 + 0.35 * Math.sin(e * 0.5);
      pos.py = 0.5 + 0.2 * Math.cos(e * 0.5);
      place();
    }, smooth: true, destroy: () => Object.assign(pos, base)};
  }
  return {};
};

/** Значок приложения: картинка с ПК или первая буква на плашке, если картинки нет. */
function appIcon(a) {
  const letter = el('i', 'fl', esc((String(a.name || '?').match(/[\p{L}\p{N}]/u) || ['?'])[0].toUpperCase()));
  if (!a.ic) return letter;
  const img = new Image();
  img.className = 'fi';
  img.alt = '';
  img.draggable = false;
  img.onerror = () => img.replaceWith(letter);
  img.src = '/api/appicon/' + encodeURIComponent(a.ic) + '.png';
  return img;
}

R.folder = W => {
  const apps = (Array.isArray(W.opt('apps')) ? W.opt('apps') : []).filter(a => a && a.id);
  const title = String(W.opt('title') || '').trim();
  const names = W.opt('names') !== false;
  W.card.classList.toggle('fmono', !!W.opt('mono'));
  const flat = W.rows === 1;
  if (!flat && title) header(W, title, apps.length ? String(apps.length) : '');
  const grid = el('div', 'fg');
  W.body.append(grid);
  if (!apps.length) {
    grid.append(el('div', 'empty', esc(W.dtext('выбери приложения в настройках'))));
    return {};
  }
  const launch = (a, tile) => {
    if (W.ctx.editing) return;
    tile.classList.remove('go');
    void tile.offsetWidth;
    tile.classList.add('go');
    clearTimeout(tile.dwGo);
    tile.dwGo = setTimeout(() => tile.classList.remove('go'), 500);   // иначе после нажатия не будет анимации наведения
    if (W.ctx.onLaunch) W.ctx.onLaunch(a);
  };
  // раскрытая папка — все приложения с подписями поверх карточки (как на телефоне)
  let panel = null;
  const close = () => { if (panel) { panel.remove(); panel = null; } };
  const open = () => {
    if (panel || W.ctx.editing) return;
    panel = el('div', 'fo');
    const hd = el('div', 'fo-hd');
    hd.append(el('b', '', esc(W.dtext(title || 'Приложения'))));
    const x = el('span', 'fo-x', '×');
    x.onclick = e => { e.stopPropagation(); close(); };
    hd.append(x);
    const list = el('div', 'fo-grid');
    // самые крупные значки, при которых все приложения влезают без прокрутки (не меньше трёх в ряд);
    // не влезают — хотя бы два ряда видно, остальное прокручивается. Подписи — если есть место.
    const pw = W.iw, ph = W.ih - 1.8 * 14 * W.f;
    const rowH = tw => tw >= 46 ? tw * 0.62 + clamp(tw * 0.15, 8, 12) * 2 : tw * 0.8;
    let cols = 0;
    for (let c = Math.max(3, Math.floor(pw / 90)); c <= Math.max(3, apps.length) && !cols; c++)
      if (Math.ceil(apps.length / c) * rowH(pw / c) <= ph) cols = c;
    if (!cols) {
      cols = Math.max(3, Math.floor(pw / 90));
      while (pw / cols > 30 && rowH(pw / cols) * 2 > ph) cols++;
    }
    const tw = pw / cols, nm = tw >= 46, nf = clamp(tw * 0.15, 8, 12);
    Object.assign(list.style, {gridTemplateColumns: `repeat(${cols}, 1fr)`, gridAutoRows: rowH(tw) + 'px', gap: '0'});
    list.style.setProperty('--ic', Math.min(tw * (nm ? 0.58 : 0.72), 56) + 'px');
    list.style.setProperty('--nf', nf + 'px');
    for (const a of apps) {
      const t = el('div', 'fa');
      t.title = a.name || '';
      t.append(appIcon(a));
      if (nm) t.append(el('span', '', esc(a.name || '')));
      t.onclick = e => { e.stopPropagation(); launch(a, t); setTimeout(close, 350); };
      list.append(t);
    }
    panel.append(hd, list);
    panel.addEventListener('mouseleave', () => { clearTimeout(panel.dwT); const p = panel; p.dwT = setTimeout(() => panel === p && close(), 2500); });
    panel.addEventListener('mouseenter', () => clearTimeout(panel.dwT));
    W.card.append(panel);
  };
  if (!flat && title) W.body.querySelector('.hd').onclick = open;

  let shown = '';
  const lay = () => {
    const aw = grid.clientWidth || W.iw, ah = grid.clientHeight || (W.ih - (flat || !title ? 0 : 1.2 * 14 * W.f));
    if (aw < 4 || ah < 4) return;
    const key = aw + 'x' + ah;
    if (key === shown) return;
    shown = key;
    grid.textContent = '';
    const n = apps.length, minCell = Math.max(26, 30 * Math.min(W.f, 1.2));
    // сетка с самыми крупными значками; если всё не влезает — последняя ячейка «+k» открывает папку
    let best = null;
    for (let c = 1; c <= n; c++) {
      const r = Math.ceil(n / c), cell = Math.min(aw / c, ah / r);
      if (!best || cell > best.cell) best = {c, r, cell, all: true};
    }
    if (best.cell < minCell) {
      const c = Math.max(1, Math.floor(aw / minCell)), r = Math.max(1, Math.floor(ah / minCell));
      best = {c, r, cell: Math.min(aw / c, ah / r), all: c * r >= n};
    }
    const {c, r, cell} = best;
    const cwid = aw / c, chei = ah / r;
    const withNames = names && cell >= 54;
    const nf = clamp(cell * 0.15, 8, 13);
    const ic = Math.min(cwid * 0.72, (withNames ? chei - nf * 1.6 : chei) * 0.8, 160);
    grid.style.setProperty('--ic', ic + 'px');
    grid.style.setProperty('--nf', nf + 'px');
    const slots = best.all ? n : c * r - 1;
    // ряды по центру области; последний неполный ряд — по центру, как в папке на телефоне
    const rowsUsed = Math.ceil(Math.min(n, best.all ? n : c * r) / c);
    const oy = (ah - rowsUsed * chei) / 2;
    const put = (t, i, cnt) => {
      const row = Math.floor(i / c), inRow = Math.min(c, cnt - row * c);
      const ox = (aw - inRow * cwid) / 2;
      Object.assign(t.style, {left: ox + (i % c) * cwid + 'px', top: oy + row * chei + 'px', width: cwid + 'px', height: chei + 'px'});
      t.style.animationDelay = (i * 25) + 'ms';
      grid.append(t);
    };
    const total = best.all ? n : c * r;
    for (let i = 0; i < slots; i++) {
      const a = apps[i], t = el('div', 'fa');
      t.title = a.name || '';
      t.append(appIcon(a));
      if (withNames) t.append(el('span', '', esc(a.name || '')));
      t.onclick = e => { e.stopPropagation(); launch(a, t); };
      put(t, i, total);
    }
    if (!best.all) {
      const t = el('div', 'fa more');
      t.title = 'все приложения';
      t.append(el('i', 'fl', '+' + (n - slots)));
      if (withNames) t.append(el('span', '', esc(W.dtext('ещё'))));
      t.onclick = e => { e.stopPropagation(); open(); };
      put(t, slots, total);
    }
  };
  requestAnimationFrame(lay);
  let k = 0;
  return {tick() {
    lay();
    if (W.ctx.demo && ++k % 50 === 0) panel ? close() : open();   // предпросмотр: папка то раскрывается, то закрывается
  }, destroy: close};
};

R.web = W => {
  let src = (W.opt('src') || '').trim();
  if (src && !/^[a-z]+:\/\//i.test(src)) src = 'https://' + src;
  if (W.opt('header') !== false) header(W, 'сайт', src.replace(/^https?:\/\//, '').slice(0, 40));
  if (!src || src === 'https://') {
    W.body.append(el('div', 'empty', 'укажи адрес страницы в настройках'));
    return {};
  }
  if (W.ctx.editing) { W.body.append(el('div', 'empty big-ic', '&lt;/&gt;')); return {}; }
  const f = el('iframe', 'frame');
  f.src = src;
  f.setAttribute('referrerpolicy', 'no-referrer');
  W.body.append(f);
  return {};
};

// ------------------------------------------------------------------ монтирование
/** Общий вид для всех виджетов: {light: true/false/null — тема Windows, если включено «как в Windows»,
    accent: '#rrggbb' или null}. lookOf(cfg, sys) собирает его из настроек и данных системы (sys = {light, accent}). */
let LOOK = {light: null, accent: null};
function setLook(l) { LOOK = l || {light: null, accent: null}; }
function lookOf(cfg, sys) {
  sys = sys || {};
  const a = cfg && cfg.accent;
  return {light: cfg && cfg.follow_system && sys.light != null ? !!sys.light : null,
          accent: a === 'system' ? sys.accent || null : /^#[0-9a-f]{6}$/i.test(a || '') ? a : null};
}
function mount(host, w, ctx = {}) {
  // 'ascii' — внутреннее имя консольной отрисовки (стиля с таким именем больше нет): cmd рисуется ею (плюс свой класс .cmd); «жидкое стекло» — настройка оформления (st.glass)
  const skinKey = skinOf(w, SKINS[ctx.skin] ? ctx.skin : 'nothing'), skin = skinKey === 'cmd' ? 'ascii' : skinKey;
  const K = KINDS[w.kind] || KINDS.notes;
  let st = Object.assign({}, DEFAULT_STYLE, w.style || {});
  // общий вид: тема как в Windows (светлая/тёмная пара пресета) и акцентный цвет для всех виджетов
  const look = ctx.look || LOOK;
  if (look.light != null && !st.glass) {
    const alt = (look.light ? TO_LIGHT : TO_DARK)[st.preset];
    if (alt) st = Object.assign({}, st, {preset: alt});
  }
  const t = resolve(st);
  const own = (st.colors || {}).accent;
  // общий акцент — если его видно на фоне этой палитры (синий на синей карточке пропал бы)
  const shared = look.accent && !own && contrast(look.accent, t.card) >= 1.6;
  if (shared) t.accent = look.accent;
  // красная точка Nothing — это и есть акцент палитры
  if (skinKey === 'nothing' && (shared || own || !(PRESETS[st.preset] || {}).red)) t.red = t.accent;
  if (shared) {
    t.art = mix(t.sub, t.accent, 0.45);
  }
  const set = setOf(w.kind, skinKey);
  const [cols, rows] = w.size || K.def;
  const Wpx = ctx.width || host.clientWidth, Hpx = ctx.height || host.clientHeight;
  const gap = ctx.gap != null ? ctx.gap : Math.max(4, Math.round(Wpx / cols * 0.07));
  const cw = Wpx - 2 * gap, ch = Hpx - 2 * gap, compact = cols <= 2;
  const [rw, rh] = compact ? K.refc : K.ref;
  // масштаб от «эталонной» карточки; сверху не упирается в потолок — большие виджеты растут, а что не влезло,
  // ужимает autofit ниже. Плоские (N×1) считаются по высоте, но не меньше, чем позволяет ширина.
  const f = clamp(rows === 1 ? Math.min(ch / (rh * 0.5), cw / rw) : Math.min(cw / rw, ch / rh), 0.5, 2.6);
  const pad = Math.round(16 * Math.min(f, 1.8) * (rows === 1 ? 0.7 : 1));
  const glass = !!(st.glass || st.preset === 'glass');
  const transparent = !glass && !!st.transparent && !ctx.editing;
  if (transparent) { t.solid = t.card; for (const k of ['sub', 'dim', 'note', 'art']) t[k] = t.fg; }
  let font = st.font;
  const fontCss = !font ? MONO : font === 'sans' ? SANS : `'${font}'`;
  const mono = isMono(font) ? `'${font}',${MONO}` : font === 'sans' ? SANS : MONO;
  const radius = K.round ? Math.min(cw, ch) / 2 : Math.min(st.radius, cw / 2, ch / 2);

  const card = el('div', `dw ${skin}${set ? ' set-' + skinKey : ''}${compact ? ' compact' : ''}${st.frame && !transparent && !glass && !K.round && !K.bare ? ' framed' : ''}${transparent ? ' transp' : ''}${glass ? ' glass' : ''}${skinKey === 'cmd' && !K.bare ? ' cmd' : ''} k-${w.kind}`);   // у фото (bare) углы — только своё скругление
  const css = {'--f': f, '--card': transparent || glass ? 'transparent' : t.card, '--solid': t.solid || t.card, '--fg': t.fg,
    '--sub': t.sub, '--dim': t.dim, '--accent': t.accent, '--red': t.red, '--up': contrast('#30d158', t.card) >= 1.6 ? '#30d158' : t.fg, '--on': contrast('#ffffff', t.red) >= 3 ? '#fff' : '#111', '--line': t.line, '--note': t.note,
    '--art': t.art, '--track': mix(t.solid || t.card, t.fg, 0.14), '--off': mix(t.solid || t.card, t.fg, 0.24), '--font': fontCss, '--mono': mono,
    '--thin': THIN, '--serif': SERIF, '--sans': SANS, '--r': radius + 'px', '--pad': pad + 'px',
    '--op': transparent || glass ? 1 : st.opacity,
    '--tint': st.preset === 'glass' ? 'rgba(255,255,255,.07)' : `color-mix(in srgb, ${t.card} ${Math.round(st.opacity * 45)}%, transparent)`, '--km': Math.max(6, radius * 0.32) + 'px', '--kn': Math.max(5, 9 * f) + 'px'};
  for (const k in css) card.style.setProperty(k, css[k]);
  Object.assign(card.style, {left: gap + 'px', top: gap + 'px', width: cw + 'px', height: ch + 'px', fontSize: (14 * f) + 'px'});
  if (glass) liquidGlass(card, cw, ch, radius, gap, ctx.glass);
  if (st.frame && !transparent && !glass && !K.round && !K.bare) for (let i = 1; i <= 4; i++) card.append(el('i', 'k k' + i));
  const body = el('div', 'in');
  card.append(body);
  host.append(card);

  const now = ctx.demo ? demoClock() : () => new Date();
  const W = {w, ctx, skin, skinKey, t, st, card, body, cols, rows, compact, f, transparent, glass, now, w0: cw, h0: ch,
    iw: cw - 2 * pad, ih: ch - 2 * pad, cw: 0,
    opt: key => opt(w, key, skinKey),
    dtext: s => skin === 'nothing' ? String(s).toUpperCase() : String(s)};
  // ширина символа моноширинного шрифта подписей — для полос из символов
  const probe = el('span', 'probe', '0000000000');
  card.append(probe);
  W.cw = probe.getBoundingClientRect().width / 10 || 7;
  probe.remove();

  let r = {};
  try { r = ((set && set.render) || R[w.kind] || R.notes)(W) || {}; }
  catch (e) { body.innerHTML = '<div class="empty">ошибка: ' + esc(e.message) + '</div>'; console.error(e);
    if (ctx.onError) ctx.onError(w.kind + ': ' + e.message + ' ' + String(e.stack || '').split('\n')[1]); }
  let raf = 0, it = 0, alive = true;
  // автоподгонка: если содержимое не влезает в карточку — шрифт уменьшается (до половины), пока не влезет.
  // Перепроверяется, когда меняется объём текста (погода загрузилась, пришли данные ПК). Часы, заметки и сайт
  // подгоняют себя сами.
  const base = 14 * f;
  let fitKey = '', fitIt = 0;
  const autofit = () => {
    if (!alive || !body.isConnected || !body.clientHeight) return;
    const key = body.textContent.length + '/' + body.getElementsByTagName('*').length;
    if (key === fitKey) return;
    fitKey = key;
    let k = 1;
    card.style.fontSize = base + 'px';
    while (k > 0.5 && (body.scrollHeight > body.clientHeight + 1 || body.scrollWidth > body.clientWidth + 1)) {
      k *= 0.92;
      card.style.fontSize = base * k + 'px';
    }
  };
  if (!{clock: 1, notes: 1, web: 1, photo: 1, folder: 1, player: 1, net: 1, gpu: 1, mixer: 1, toggles: 1, devices: 1, rates: 1, ambient: 1, games: 1}[w.kind] && !(set && set.noFit)) {
    requestAnimationFrame(autofit);
    fitIt = setInterval(autofit, ctx.demo ? 400 : 1500);
  }
  if (r.tick) {
    const step = () => { if (!alive) return; r.tick(now()); raf = r.smooth ? requestAnimationFrame(step) : 0; };
    step();
    if (!r.smooth) it = setInterval(() => r.tick(now()), ctx.demo ? 60 : 1000);
  }
  const S0 = ctx.sys || (ctx.devs ? Object.assign({}, DEMO_SYS, {devs: ctx.devs}) : DEMO_SYS);   // devs — настоящие устройства для предпросмотра
  if (r.sys) r.sys(S0);
  let demoSys = 0;
  if (r.sys && ctx.demo) {          // предпросмотр анимации: нагрузка ходит волнами, иногда — перегрузка
    let k = 0;
    demoSys = setInterval(() => {
      k++;
      const v = i => clamp(0.5 + 0.48 * Math.sin(k * 0.45 + i * 1.9), 0.02, 0.99);
      r.sys({up: 'up ' + (k % 24) + 'h ' + p2(k * 7 % 60) + 'm', secs: k * 997, ac: k % 20 < 10, sys: ['cpu', 'ram', 'disk', 'bat'].map((x, i) =>
        ({k: x, v: v(i), w: v(i) > 0.88})), media: Object.assign({}, DEMO_SYS.media, {pos: (k * 4) % 213, upd: Date.now(), playing: k % 30 < 24}),
        net: {down: 4e5 + 3e6 * v(5), up: 6e4 + 4e5 * v(7), ping: Math.round(14 + 12 * v(9)), host: '1.1.1.1'},
        gpu: Object.assign({}, DEMO_SYS.gpu, {load: v(3), used: (2 + 6 * v(4)) * 1073741824}),
        audio: {master: DEMO_SYS.audio.master, apps: DEMO_SYS.audio.apps.map((a, i) => Object.assign({}, a, {peak: a.on ? v(i + 2) : 0}))},
        qs: DEMO_SYS.qs,
        devs: (S0.devs || []).map((d, i) => d.bat == null ? d : Object.assign({}, d, {bat: Math.round(v(i + 4) * 100), chg: k % 16 < 5 && i === 1}))});
    }, 450);
  }
  card.addEventListener('contextmenu', e => { if (ctx.onMenu) { e.preventDefault(); ctx.onMenu(w, e); } });
  return {
    card,
    sys(d) { if (r.sys) r.sys(d); },
    destroy() {
      alive = false;
      cancelAnimationFrame(raf);
      clearInterval(it);
      clearInterval(demoSys);
      clearInterval(fitIt);
      if (r.destroy) r.destroy();
      card.remove();
    },
  };
}
/** Часы для предпросмотра анимации: сначала обычный ход (секунды), потом ускорение (минуты, «расшифровка»),
    потом очень быстро (часы, смена дней) — так видно все движения виджета. Цикл ~12 с. */
function demoClock() {
  const t0 = performance.now(), base = new Date();
  base.setHours(9, 58, 50, 0);
  const plan = [[3000, 1], [4500, 40], [4500, 30000]];
  return () => {
    let e = (performance.now() - t0) % 12000, ms = 0;
    for (const [len, k] of plan) { const d = Math.min(e, len); ms += d * k; e -= d; if (e <= 0) break; }
    return new Date(base.getTime() + ms);
  };
}

/** Жидкое стекло: под карточкой — кусок обоев ровно там, где стоит виджет на экране (g = {src, screen:[W,H], style, x, y}
    в логических px), размытый, с преломлением у краёв (SVG feDisplacementMap) и бликами по контуру. Без обоев
    (предпросмотр в браузере) — backdrop-filter по тому, что под страницей. */
const LG_MAPS = {};
let LG_N = 0;
function lgMap(W, H, M, cw, ch, r) {
  const key = [W, H, M, cw, ch, r].map(Math.round).join('x');
  if (LG_MAPS[key]) return LG_MAPS[key];
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const x = cv.getContext('2d'), img = x.createImageData(W, H), d = img.data;
  const hw = cw / 2, hh = ch / 2, band = Math.max(8, Math.min(cw, ch) * 0.2);
  const sd = (px, py) => {           // расстояние до края скруглённого прямоугольника (<0 — внутри)
    const qx = Math.abs(px - M - hw) - (hw - r), qy = Math.abs(py - M - hh) - (hh - r);
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
  };
  for (let py = 0; py < H; py++) for (let px = 0; px < W; px++) {
    const i = (py * W + px) * 4, dist = -sd(px, py);
    let R = 128, G = 128;
    if (dist > 0 && dist < band) {
      const gx = sd(px + 1, py) - sd(px - 1, py), gy = sd(px, py + 1) - sd(px, py - 1), L = Math.hypot(gx, gy) || 1;
      const s = (1 - dist / band) ** 2;
      R = 128 - gx / L * s * 127; G = 128 - gy / L * s * 127;    // берём картинку из глубины — край «загибается»
    }
    d[i] = R; d[i + 1] = G; d[i + 2] = 128; d[i + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  return LG_MAPS[key] = {url: cv.toDataURL(), band};
}
function liquidGlass(card, cw, ch, radius, gap, g) {
  const M = 40, LW = Math.round(cw + 2 * M), LH = Math.round(ch + 2 * M);
  const lg = el('div', 'lg'), pic = el('div', 'lgp');
  lg.append(pic);
  card.prepend(lg);
  card.append(el('i', 'lgr'));
  if (!g || !g.src) { card.classList.add('nowall'); return; }
  const id = 'lgf' + (++LG_N), map = lgMap(LW, LH, M, cw, ch, radius);
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', 0); svg.setAttribute('height', 0); svg.style.position = 'absolute';
  svg.innerHTML = `<filter id="${id}" x="0" y="0" width="${LW}" height="${LH}" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB">` +
    `<feImage href="${map.url}" x="0" y="0" width="${LW}" height="${LH}" preserveAspectRatio="none" result="m"/>` +
    `<feDisplacementMap in="SourceGraphic" in2="m" scale="${Math.round(map.band * 1.6)}" xChannelSelector="R" yChannelSelector="G"/></filter>`;
  card.append(svg);
  Object.assign(lg.style, {left: -M + 'px', top: -M + 'px', width: LW + 'px', height: LH + 'px',
    filter: `url(#${id}) blur(${Math.round(Math.min(cw, ch) * 0.06 + 6)}px) saturate(1.8) brightness(1.06)`});
  const im = new Image();
  im.onload = () => {
    const [SW, SH] = g.screen, iw = im.naturalWidth, ih = im.naturalHeight;
    let w = iw, h = ih;
    if (g.style === 'fit') { const k = Math.min(SW / iw, SH / ih); w = iw * k; h = ih * k; }
    else if (g.style === 'stretch') { w = SW; h = SH; }
    else if (g.style !== 'center' && g.style !== 'tile') { const k = Math.max(SW / iw, SH / ih); w = iw * k; h = ih * k; }
    const x0 = g.style === 'tile' ? 0 : (SW - w) / 2, y0 = g.style === 'tile' ? 0 : (SH - h) / 2;
    const ox = g.x + gap - M, oy = g.y + gap - M;    // где окно «стекла» на экране
    Object.assign(pic.style, {backgroundImage: `url("${g.src}")`, left: (x0 - ox) + 'px', top: (y0 - oy) + 'px',
      width: (g.style === 'tile' ? SW : w) + 'px', height: (g.style === 'tile' ? SH : h) + 'px',
      backgroundSize: g.style === 'tile' ? `${iw}px ${ih}px` : '100% 100%', backgroundRepeat: g.style === 'tile' ? 'repeat' : 'no-repeat'});
  };
  im.src = g.src;
}

const DEMO_SYS = {up: 'up 8h 19m', secs: 29940, ac: false, sys: [{k: 'cpu', v: 0.23, w: false}, {k: 'ram', v: 0.61, w: false},
                                          {k: 'disk', v: 0.78, w: false}, {k: 'bat', v: 0.87, w: false}],
                  net: {down: 2.6e6, up: 3.4e5, ping: 18, host: '1.1.1.1'},
                  gpu: {load: 0.37, name: 'NVIDIA GeForce RTX 3060', used: 3.1 * 1073741824, total: 12 * 1073741824, eng: {'3D': 0.37}},
                  audio: {master: {v: 0.62, mute: false, peak: 0.4}, apps: [
                    {key: 'a', name: 'Spotify', v: 0.8, mute: false, peak: 0.5, on: true, ic: ''},
                    {key: 'b', name: 'Discord', v: 1, mute: false, peak: 0.12, on: true, ic: ''},
                    {key: 'c', name: 'Google Chrome', v: 0.55, mute: true, peak: 0, on: false, ic: ''},
                    {key: 's', name: 'Системные звуки', v: 0.4, mute: false, peak: 0, on: false, ic: '', sys: true}]},
                  qs: {mute: false, vol: 0.62, light: false, power: 'bal', icons: true},
                  devs: [{id: 'a', name: 'Беспроводная мышь', kind: 'mouse', bat: 23, chg: false, hrs: 16.5, conn: 'wireless'},
                         {id: 'b', name: 'Геймпад', kind: 'gamepad', bat: 64, chg: true, conn: 'bt'},
                         {id: 'c', name: 'Наушники', kind: 'headset', bat: 12, chg: false, conn: 'bt'},
                         {id: 'd', name: 'Клавиатура', kind: 'keyboard', bat: null, conn: 'wired'},
                         {id: 'e', name: 'Веб-камера', kind: 'camera', bat: null, conn: 'wired'}],
                  media: {title: 'Название трека', artist: 'Исполнитель', app: 'Spotify.exe', playing: true, pos: 74, dur: 213,
                          upd: 0}};
DEMO_SYS.media.artSrc = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">' +
  '<defs><linearGradient id="g" x2="1" y2="1"><stop offset="0" stop-color="#ff5f6d"/><stop offset="1" stop-color="#5f2c82"/></linearGradient></defs>' +
  '<rect width="10" height="10" fill="url(#g)"/><circle cx="5" cy="5" r="2.6" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width=".5"/>' +
  '<circle cx="5" cy="5" r=".6" fill="#fff" fill-opacity=".7"/></svg>');

/** Свежий конфиг нового пользователя. */
function defaultConfig() {
  const id = () => Math.random().toString(16).slice(2, 10);
  const st = applySkinStyle('nothing');
  return {version: 7, unit: UNIT, skin: 'nothing', default_style: st,
    widgets: [{id: id(), kind: 'clock', gx: 1, gy: 1, size: [4, 2], style: Object.assign({}, st), opt: {}},
              {id: id(), kind: 'weather', gx: 1, gy: 3, size: [4, 2], style: Object.assign({}, st), opt: {}},
              {id: id(), kind: 'system', gx: 1, gy: 5, size: [4, 2], style: Object.assign({}, st), opt: {}}]};
}
function applySkinStyle(key, opacity) {
  const sk = SKINS[key] || SKINS.nothing;
  const base = Object.assign({}, DEFAULT_STYLE, sk.style);
  base.font = base.font === 'sans' ? 'Segoe UI' : base.font || 'Cascadia Mono';
  if (opacity != null) base.opacity = opacity;
  base.colors = {};
  return base;
}
/** Глобальный стиль: всем виджетам — базовый стиль выбранного и его вид цифр/полос. */
function setSkin(cfg, key) {
  const sk = SKINS[key];
  cfg.skin = key;
  const base = applySkinStyle(key, (cfg.default_style || {}).opacity);
  cfg.default_style = Object.assign({}, base);
  const skinKeys = new Set(Object.values(SKINS).flatMap(s => Object.keys(s.opt).map(k => k.split('.')[1])));
  for (const w of cfg.widgets) {
    if (w.skin && SKINS[w.skin] || w.kind === 'photo') continue;   // свой стиль / фото (у него только скругление) — не трогаем
    delete w.skin;
    const st = Object.assign({}, base, {opacity: (w.style || {}).opacity != null ? w.style.opacity : base.opacity});
    st.preset = sk.kind_preset[w.kind] || base.preset;
    w.style = st;
    for (const k of skinKeys) if (w.opt) delete w.opt[k];
    const sizes = sizesFor(w, key);
    if (w.size && !sizes.some(z => z[0] === w.size[0] && z[1] === w.size[1])) w.size = nearestSize(sizes, w.size).slice();
  }
}
/** Свой стиль одного виджета ('' — как у всех). Цвета/параметры стиля сбрасываются, размер подгоняется. */
function setWidgetSkin(w, key, cfg) {
  const own = key && SKINS[key] ? key : '';
  const eff = own || cfg.skin;
  if (own) w.skin = own; else delete w.skin;
  const base = own ? applySkinStyle(own, (cfg.default_style || {}).opacity) : Object.assign({}, cfg.default_style || {});
  const st = Object.assign({}, base, {opacity: (w.style || {}).opacity != null ? w.style.opacity : base.opacity});
  st.preset = (SKINS[eff] || SKINS.nothing).kind_preset[w.kind] || base.preset;
  w.style = st;
  const skinKeys = new Set(Object.values(SKINS).flatMap(s => Object.keys(s.opt).map(k => k.split('.')[1])));
  for (const k of skinKeys) if (w.opt) delete w.opt[k];
  const sizes = sizesFor(w, eff);
  if (w.size && !sizes.some(z => z[0] === w.size[0] && z[1] === w.size[1])) w.size = nearestSize(sizes, w.size).slice();
}
/** Оформление из убранного стиля VIBE → Nothing: меняется только то, что было «из коробки», своё остаётся. */
function fromVibe(st, vibe) {
  if (st.preset === 'vibe') st.preset = vibe ? 'nothing' : 'midnight';
  if (!vibe) return;
  if (st.radius === 20) st.radius = SKINS.nothing.style.radius;
  if (st.frame !== false) st.frame = false;
}
/** Приведение старых конфигов (программа на Python) к нынешнему виду. */
function migrate(cfg) {
  cfg = cfg || defaultConfig();
  cfg.widgets = (cfg.widgets || []).filter(w => KINDS[w.kind] || w.kind === 'web');
  // стилей VIBE (ascii), Liquid Glass и iOS больше нет — вместо них базовый Nothing; стекло — настройка виджета
  const wasVibe = !SKINS[cfg.skin] && cfg.skin !== 'glass' && cfg.skin !== 'ios';
  if (!SKINS[cfg.skin]) cfg.skin = 'nothing';
  cfg.default_style = Object.assign({}, DEFAULT_STYLE, cfg.default_style || {});
  fromVibe(cfg.default_style, wasVibe);
  for (const w of cfg.widgets) {
    const vibe = w.skin ? w.skin === 'ascii' : wasVibe;
    if (w.skin && !SKINS[w.skin]) { if (cfg.skin === 'nothing') delete w.skin; else w.skin = 'nothing'; }
    if (w.style && w.kind !== 'photo') fromVibe(w.style, vibe);
    if (w.kind === 'photo') delete w.skin;
    if (w.kind === 'web' && w.opt && w.opt.page && w.opt.page !== 'custom' && KINDS[w.opt.page]) { w.kind = w.opt.page; delete w.opt.page; }
    w.opt = w.opt || {};
    w.style = Object.assign({}, DEFAULT_STYLE, w.style || {});
    if (!w.size) w.size = KINDS[w.kind].def.slice();
    if (OLD_MODES[w.opt.digits]) w.opt.digits = OLD_MODES[w.opt.digits];
    const sizes = sizesFor(w, cfg.skin);
    if (!sizes.some(s => s[0] === w.size[0] && s[1] === w.size[1])) {
      const inside = sizes.filter(s => s[0] <= w.size[0] && s[1] <= w.size[1]);   // не больше прежнего — чтобы не наехал на соседей
      w.size = nearestSize(inside.length ? inside : sizes, w.size).slice();
    }
  }
  cfg.version = cfg.version || 6;   // < 6 — координаты ещё в старых квадратных ячейках, см. fixCells
  delete cfg.render;
  return cfg;
}
/** Конфиг версии < 6: gx/gy были в квадратных ячейках (cfg.cell или среднее ячейки значков) —
    пересчитать в ячейки значков g = {cw, ch} (логические px). То же делает программа на ПК. */
function fixCells(cfg, g) {
  if ((cfg.version || 0) >= 6 || !g) return false;
  const old = cfg.cell || (g.cw + g.ch) / 2;
  for (const w of cfg.widgets) { w.gx = Math.round(w.gx * old / g.cw); w.gy = Math.round(w.gy * old / g.ch); }
  // после округления виджеты могут наехать друг на друга — сдвинуть наехавшие вниз
  const placed = [];
  for (const w of cfg.widgets.slice().sort((a, b) => a.gy - b.gy || a.gx - b.gx)) {
    while (placed.some(p => w.gx < p.gx + p.size[0] && p.gx < w.gx + w.size[0] && w.gy < p.gy + p.size[1] && p.gy < w.gy + w.size[1])) w.gy++;
    placed.push(w);
  }
  cfg.version = 6;
  delete cfg.cell;
  return true;
}
/** Раскладка на сетке значков g = {cw, ch, ox, oy}: виджет занимает ячейки значков (gx, gy, size), но карточка
    квадратная — сторона ячейки u = min(cw, ch). Соседние виджеты (касаются сторонами) «магнитятся»: группа
    раскладывается вплотную по u от своей первой ячейки (как одиночный виджет в ней — по центру ячейки). → {id: {x, y, w, h}} в тех же единицах. */
function layout(widgets, g) {
  const u = Math.min(g.cw, g.ch), n = widgets.length, par = widgets.map((_, i) => i);
  if (Math.max(g.cw, g.ch) <= u * 1.15) {     // почти квадратные клетки (сетка вплотную) — виджет занимает свои клетки целиком
    const out = {};
    for (const w of widgets) out[w.id] = {x: Math.round(g.ox + w.gx * g.cw + (g.cw - u) / 2), y: Math.round(g.oy + w.gy * g.ch + (g.ch - u) / 2),
                                          w: Math.round(w.size[0] * g.cw - (g.cw - u)), h: Math.round(w.size[1] * g.ch - (g.ch - u))};
    return out;
  }
  const find = i => par[i] === i ? i : (par[i] = find(par[i]));
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const a = widgets[i], b = widgets[j];
    const ox = Math.min(a.gx + a.size[0], b.gx + b.size[0]) - Math.max(a.gx, b.gx);
    const oy = Math.min(a.gy + a.size[1], b.gy + b.size[1]) - Math.max(a.gy, b.gy);
    if (ox >= 0 && oy >= 0 && (ox > 0 || oy > 0)) par[find(i)] = find(j);
  }
  const box = {};
  widgets.forEach((w, i) => {
    const r = find(i), b = box[r] || (box[r] = {x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9});
    b.x0 = Math.min(b.x0, w.gx); b.y0 = Math.min(b.y0, w.gy);
    b.x1 = Math.max(b.x1, w.gx + w.size[0]); b.y1 = Math.max(b.y1, w.gy + w.size[1]);
  });
  const out = {};
  widgets.forEach((w, i) => {
    const b = box[find(i)];
    out[w.id] = {x: Math.round(g.ox + b.x0 * g.cw + (g.cw - u) / 2 + (w.gx - b.x0) * u),
                 y: Math.round(g.oy + b.y0 * g.ch + (g.ch - u) / 2 + (w.gy - b.y0) * u),
                 w: Math.round(w.size[0] * u), h: Math.round(w.size[1] * u)};
  });
  return out;
}
/** Своя сетка на весь экран (не ячейки значков): квадратные ячейки unit логических px, по центру рабочей
    области D.work (физ. px, D.scale; snap — вплотную к панели задач: прижата к её краю, нет панели — к низу). То же считает программа (own_grid) — менять обе. → физ. px {cw, ch, ox, oy, cols, rows}. */
const UNIT = 80;
function gridOf(D, unit, snap) {
  if (snap === undefined) snap = D.snap;            // cfg.grid_snap — сетка вплотную к панели задач
  const s = D.scale || 1, sw = D.screen[0], sh = D.screen[1], wk = D.work || [0, 0, sw, sh];
  const u = Math.round(Math.min(200, Math.max(40, unit || UNIT)) * s), W = wk[2] - wk[0], H = wk[3] - wk[1];
  const cols = Math.max(1, Math.floor(W / u)), rows = Math.max(1, Math.floor(H / u));
  const cw = snap ? Math.floor(W / cols) : u, ch = snap ? Math.floor(H / rows) : u;   // вплотную — клетки чуть растянуты
  let ox = wk[0] + Math.floor((W - cols * cw) / 2), oy = wk[1] + Math.floor((H - rows * ch) / 2);
  if (snap) {
    if (wk[0] > 0) ox = wk[0]; else if (wk[2] < sw) ox = wk[2] - cols * cw;
    oy = wk[1] > 0 ? wk[1] : wk[3] - rows * ch;
  }
  return {cw, ch, ox, oy, cols, rows};
}
function gapOf(u) { return Math.max(4, Math.floor(u * 0.07)); }
function nearestSize(sizes, [c, r]) {
  return sizes.slice().sort((a, b) => (Math.abs(a[0] - c) + Math.abs(a[1] - r)) - (Math.abs(b[0] - c) + Math.abs(b[1] - r)) ||
                                       b[0] * b[1] - a[0] * a[1])[0];
}

/** Категории видов — для окна добавления. Вид, которого нет ни в одной, попадает в «Другое». */
const CATS = [
  ['time', 'Время и дата', ['clock', 'world', 'bigdate', 'calendar', 'countdown', 'timer', 'alarm', 'progress']],
  ['stats', 'Статистика ПК', ['system', 'gpu', 'net', 'uptime', 'battery', 'devices', 'ai']],
  ['control', 'Управление', ['toggles', 'mixer', 'player', 'folder', 'games']],
  ['weather', 'Погода и небо', ['weather', 'wround', 'moon']],
  ['info', 'Информация', ['rates', 'web']],
  ['decor', 'Декор и заметки', ['photo', 'ambient', 'notes']],
];
function kindCats() {
  const seen = new Set(CATS.flatMap(c => c[2])), rest = Object.keys(KINDS).filter(k => !seen.has(k));
  return CATS.map(([id, title, ks]) => ({id, title, kinds: ks.filter(k => KINDS[k])}))
    .concat(rest.length ? [{id: 'other', title: 'Другое', kinds: rest}] : []).filter(c => c.kinds.length);
}
return {PRESETS, SKINS, KINDS, kindCats, FONT_CHOICES, COLOR_KEYS, DEFAULT_STYLE, DAYS, MONTHS,
        mount, resolve, mix, lum, opt, esc, setSkin, migrate, nearestSize, layout, fixCells, gapOf, gridOf, UNIT,
        sizesFor, searchPlaces, alarmNext, applySkinStyle, MEDIA_ART, SETS, skinOf, setWidgetSkin, optionsFor, setLook, lookOf, contrast,
        // для наборов стилей (sets.js)
        _: {R, el, esc, p2, clamp, alarmNext, alarmDays, fmtIn, fmtTok, winName, loadGames, hoursText, agoText, AI_DEMO, parsePairs, fetchRates, fmtRateNum, fmtRate, fmtGB, series, playerCore, playerName, mediaPos, fmtT, plIc, MEDIA_ART, mix, dotSvg, wxDot, fetchWeather, isoWeek, tzOffsetMin, sky, ART, WEATHER, DAYS,
            DAYS_SHORT, MONTHS, MONTHS_GEN, MONTHS_SHORT, DOT, SYNODIC, NEW_MOON, PHASES}};
})();
