/* DeskWidgets — движок виджетов: темы, глобальные стили и отрисовка каждого вида виджета.
   Используется везде: окно виджета на рабочем столе (w.html), режим редактирования (edit.html)
   и предпросмотр в настройщике (index.html).

   DW.mount(el, widget, ctx) рисует виджет внутри el (размер el = ячейки × размер ячейки) и возвращает
   {sys(data), destroy()}. ctx: {skin, gap, editing, sys, onText(id, text), onMenu()}. */
'use strict';
const DW = (() => {

// ------------------------------------------------------------------ темы и стили
const PRESETS = {
  vibe:     {name: 'VIBE',      card: '#0f131a', fg: '#e6eaf2', sub: '#7d889b', accent: '#5a86e0', note: '#8fb0f0'},
  terminal: {name: 'Терминал',  card: '#0a0f0c', fg: '#cfe8d5', sub: '#6f8a76', accent: '#5fbf7f', note: '#8fcf9c'},
  amber:    {name: 'Янтарь',    card: '#110d08', fg: '#f0dcb4', sub: '#978462', accent: '#e3b35a', note: '#e3b35a'},
  midnight: {name: 'Полночь',   card: '#0d1626', fg: '#e1e8f5', sub: '#7f8fae', accent: '#4f7fd9', note: '#8fb0f0'},
  dark:     {name: 'Графит',    card: '#17181b', fg: '#ececec', sub: '#8b8d93', accent: '#9aa4b5', note: '#c9ced8'},
  amoled:   {name: 'AMOLED',    card: '#000000', fg: '#f2f2f2', sub: '#7c7c80', accent: '#5a86e0', note: '#8fb0f0'},
  light:    {name: 'Светлый',   card: '#f1f2f4', fg: '#16181d', sub: '#6b707a', accent: '#3d63b8', note: '#3d63b8'},
  paper:    {name: 'Бумага',    card: '#ece8df', fg: '#2a2722', sub: '#7a7368', accent: '#8a6a3a', note: '#8a6a3a'},
  nothing:  {name: 'Nothing',   card: '#161616', fg: '#ffffff', sub: '#8a8a8a', accent: '#d71921', note: '#ffffff', red: '#d71921'},
  nothing_light: {name: 'Nothing светл.', card: '#f2f2f2', fg: '#111111', sub: '#7a7a7a', accent: '#d71921', note: '#111111', red: '#d71921'},
  ios:      {name: 'iOS',       card: '#1c1c1e', fg: '#ffffff', sub: '#8e8e93', accent: '#0a84ff', note: '#ffd60a', red: '#ff453a'},
  ios_light: {name: 'iOS светлый', card: '#ffffff', fg: '#000000', sub: '#8e8e93', accent: '#007aff', note: '#ff9f0a', red: '#ff3b30'},
  ios_blue: {name: 'iOS погода', card: '#2f6fd0', fg: '#ffffff', sub: '#cfe0ff', accent: '#ffffff', note: '#ffd60a', red: '#ff453a'},
  purple:   {name: 'Фиолетовый', card: '#2a1747', fg: '#f3e9ff', sub: '#b39ad6', accent: '#bf5af2', note: '#ff9ff3', hidden: true},
  mint:     {name: 'Мята',      card: '#e3f6ef', fg: '#0d3b2e', sub: '#4f7d6e', accent: '#00a37a', note: '#00a37a', hidden: true},
  sunset:   {name: 'Закат',     card: '#3b1d1a', fg: '#fff1e6', sub: '#d5a38f', accent: '#ff9f0a', note: '#ffcc00', hidden: true},
  rose:     {name: 'Розовый',   card: '#fde7ee', fg: '#4a1427', sub: '#9c6577', accent: '#ff2d55', note: '#ff2d55', hidden: true},
};
// Глобальные стили: меняют не только цвета, но и то, КАК рисуются виджеты.
const SKINS = {
  ascii:   {name: 'VIBE · ASCII', hint: 'терминал, символы, уголки',
            style: {preset: 'vibe', font: null, radius: 20, frame: true}, kind_preset: {}, opt: {}},
  nothing: {name: 'Nothing OS', hint: 'тонкие цифры, красный акцент',
            style: {preset: 'nothing', font: null, radius: 30, frame: false}, kind_preset: {},
            opt: {'clock.digits': 'thin', 'system.bars': 'pill', 'calendar.past': false}},
  ios:     {name: 'iOS', hint: 'крупный шрифт, кольца',
            style: {preset: 'ios', font: 'sans', radius: 26, frame: false}, kind_preset: {weather: 'ios_blue'},
            opt: {'clock.digits': 'analog', 'system.bars': 'capsule', 'calendar.past': false}},
};
const MONO_FONTS = ['JetBrains Mono', 'Cascadia Mono', 'Cascadia Code', 'Consolas', 'Lucida Console', 'Courier New'];
const FONT_CHOICES = MONO_FONTS.concat(['Segoe UI', 'Segoe UI Variable Display', 'Bahnschrift', 'Calibri', 'Arial',
                                         'Verdana', 'Trebuchet MS', 'Georgia']);
const SANS = "'SF Pro Display','Segoe UI Variable Display','Segoe UI',system-ui,sans-serif";
const THIN = "'Segoe UI Light','Segoe UI Variable Display Light','Segoe UI Semilight','Bahnschrift Light','Helvetica Neue',sans-serif";
const SERIF = "'Bodoni MT','DM Serif Display','Playfair Display',Georgia,'Times New Roman',serif";
const MONO = "'Cascadia Mono','JetBrains Mono',Consolas,'SF Mono',Menlo,monospace";
const DEFAULT_STYLE = {preset: 'vibe', colors: {}, radius: 20, opacity: 0.95, font: 'Cascadia Mono', frame: true,
                       transparent: false};
const COLOR_KEYS = [['card', 'Фон'], ['fg', 'Текст'], ['sub', 'Подписи'], ['accent', 'Акцент']];

const FACES = [['face_date', 'циферблат: дата'], ['face_scallop', 'циферблат: волна'], ['face_rays', 'циферблат: лучи'],
  ['face_dots', 'циферблат: точки'], ['face_orbit', 'циферблат: орбиты'], ['face_square', 'циферблат: квадрат'],
  ['face_combo', 'стрелки + цифры'], ['face_hybrid', 'гибрид AM/PM'], ['face_double', 'двойные стрелки'],
  ['face_wide', 'широкий циферблат']];

// Виды виджетов: размеры в ячейках (колонки × ряды), «эталонный» размер карточки для масштаба шрифтов
// (ref — обычный, refc — узкий 2×N) и параметры для настройщика: [тип, ключ, подпись, по умолчанию, варианты].
const KINDS = {
  clock: {title: 'Часы', icon: 'clk', def: [4, 2], ref: [290, 130], refc: [140, 110],
    sizes: [[2, 2], [3, 2], [4, 2], [5, 2], [6, 2], [4, 1], [5, 1], [6, 1], [4, 3], [6, 3]],
    options: [
      ['choice', 'digits', 'Цифры', 'ascii', [['ascii', 'ASCII-символы'], ['block', 'блоки'], ['tiles', 'плитки'],
        ['bubbles', 'пузыри'], ['serif', 'с засечками'], ['dots', 'мелкие точки'], ['thin', 'тонкие цифры (Nothing)'],
        ['sans', 'крупный шрифт (iOS)'], ['analog', 'стрелочные (iOS)'], ['plain', 'обычным шрифтом']].concat(FACES)],
      ['choice', 'colon', 'Двоеточие', 'auto', [['auto', 'авто'], ['on', 'показывать'], ['off', 'скрыть']]],
      ['check', 'dots', 'Подложка из точек (ASCII и блоки)', true],
      ['check', 'h12', '12-часовой формат (AM/PM)', false],
      ['check', 'seconds', 'Показывать секунды', false],
      ['check', 'date', 'Показывать дату', true],
      ['choice', 'align', 'Выравнивание', 'auto', [['auto', 'авто'], ['w', 'по левому краю'], ['center', 'по центру']]]]},
  weather: {title: 'Погода', icon: 'wth', def: [4, 2], ref: [290, 178], refc: [140, 150],
    sizes: [[2, 2], [3, 2], [4, 2], [5, 2], [6, 2], [4, 3], [5, 3]],
    options: [['entry', 'city', 'Город', 'Киев'], ['check', 'art', 'Рисунок погоды', true],
      ['check', 'details', 'Подробности (ощущается, ветер, мин/макс)', true]]},
  system: {title: 'Система', icon: 'sys', def: [4, 2], ref: [290, 170], refc: [130, 170],
    sizes: [[2, 2], [2, 3], [2, 4], [3, 2], [4, 2], [5, 2], [4, 3]],
    options: [['check', 'cpu', 'Процессор', true], ['check', 'ram', 'Память', true], ['check', 'disk', 'Диск C:', true],
      ['check', 'bat', 'Батарея (если есть)', true],
      ['choice', 'bars', 'Вид полос', 'ascii', [['ascii', '#####.....'], ['block', '█████░░░░░'], ['pipe', '|||||·····'],
        ['pill', 'пилюля (Nothing)'], ['capsule', 'капсула (iOS)']]]]},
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
const OLD_MODES = {ndot: 'thin'};

const DAYS = ['понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота', 'воскресенье'];
const DAYS_SHORT = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь',
                'Ноябрь', 'Декабрь'];
const MONTHS_GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября',
                    'ноября', 'декабря'];
const MONTHS_SHORT = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];

// Цифры из клеток: 3×5 (ASCII/блоки/пузыри) и 5×7 (плитки/точки); «#» — закрашенная клетка.
const D3 = {
  0: ['###', '#.#', '#.#', '#.#', '###'], 1: ['.#.', '##.', '.#.', '.#.', '###'], 2: ['###', '..#', '###', '#..', '###'],
  3: ['###', '..#', '.##', '..#', '###'], 4: ['#.#', '#.#', '###', '..#', '..#'], 5: ['###', '#..', '###', '..#', '###'],
  6: ['###', '#..', '###', '#.#', '###'], 7: ['###', '..#', '.#.', '.#.', '.#.'], 8: ['###', '#.#', '###', '#.#', '###'],
  9: ['###', '#.#', '###', '..#', '###'], ':': ['.', '#', '.', '#', '.'], ' ': ['.', '.', '.', '.', '.']};
const D7 = {
  0: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'], 1: ['..#..', '.##..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  2: ['.###.', '#...#', '....#', '...#.', '..#..', '.#...', '#####'], 3: ['.###.', '#...#', '....#', '..##.', '....#', '#...#', '.###.'],
  4: ['...#.', '..##.', '.#.#.', '#..#.', '#####', '...#.', '...#.'], 5: ['#####', '#....', '####.', '....#', '....#', '#...#', '.###.'],
  6: ['.###.', '#....', '#....', '####.', '#...#', '#...#', '.###.'], 7: ['#####', '....#', '...#.', '..#..', '.#...', '.#...', '.#...'],
  8: ['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '.###.'], 9: ['.###.', '#...#', '#...#', '.####', '....#', '....#', '.###.'],
  ':': ['.', '.', '#', '.', '#', '.', '.'], ' ': ['.', '.', '.', '.', '.', '.', '.']};
const SCRAMBLE = '@#%&8$*+=x:;-/\\|<>01';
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
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const p2 = n => String(n).padStart(2, '0');
const esc = s => String(s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
const isMono = f => !!f && (MONO_FONTS.includes(f) || /mono|consol|courier/i.test(f));

function resolve(style) {
  const p = Object.assign({}, PRESETS[style.preset] || PRESETS.vibe, style.colors || {});
  p.bar = mix(p.card, p.fg, 0.16);
  p.line = mix(p.card, p.fg, 0.11);
  p.dim = mix(p.card, p.fg, 0.30);
  p.art = mix(p.sub, p.note, 0.45);
  p.red = p.red || '#ee6d75';
  p.ok = '#4fc48d';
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
  const o = w.opt || {};
  if (key in o) return o[key];
  const sk = (SKINS[skin] || SKINS.ascii).opt;
  if ((w.kind + '.' + key) in sk) return sk[w.kind + '.' + key];
  const spec = (KINDS[w.kind] || {options: []}).options.find(s => s[1] === key);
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
function fetchWeather(city) {
  const key = city.toLowerCase();
  const c = WX[key];
  if (c && (c.pending || Date.now() - c.at < 15 * 60e3)) return c.pending || Promise.resolve(c.data);
  const go = (async () => {
    let geo = JSON.parse(localStorage.getItem('dw_geo_' + key) || 'null');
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
    for (let i = start; i < Math.min(start + 8, hr.time.length); i++)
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

/** Значок погоды линиями (SVG 64×64). P: цвета солнца, облака, капель; fill — залитые (iOS). */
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
    face_rays() {
      square();
      for (let i = 0; i < 12; i++) { const a = i * 30 + 15; g.line(a, 0, sqd(a, half) * 0.985, 1, dim, undefined, undefined, 'butt'); }
      for (const [a, len, c] of [[am, half * 0.95, grey], [ah, half * 0.62, fg]]) {
        const wd = S * 0.035;
        g.poly([g.pt(a - 90, wd), g.pt(a, len), g.pt(a + 90, wd)], c);
      }
      g.line(as, -half * 0.1, half * 0.97, S * 0.01, fg);
      g.disc(g.cx, g.cy, S * 0.018, fg);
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
      const pw = Math.min(W, S) * 0.98, ph = S * 0.46, x0 = g.cx - pw / 2, y0 = g.cy - ph / 2;
      g.rect(x0, y0, pw, ph, ph / 2, face);
      const rad = ph * 0.38;
      [ah, am].forEach((a, i) => {
        const cx = x0 + ph * 0.5 + i * rad * 2.25;
        g.disc(cx, g.cy, rad, grey);
        g.line(a, 0, rad * 0.98, S * 0.025, face, cx, g.cy, 'butt');
      });
      g.text(x0 + pw - ph * 0.42, g.cy - S * 0.05, p2(h % 12 || 12), S * 0.09, fg, font);
      g.text(x0 + pw - ph * 0.42, g.cy + S * 0.05, p2(n.getMinutes()), S * 0.09, fg, font);
    },
    face_wide() {
      const A = W * 0.47, B = H * 0.45, S2 = H;
      const rad = a => { const r = a * Math.PI / 180; return 1 / Math.sqrt((Math.sin(r) / A) ** 2 + (Math.cos(r) / B) ** 2); };
      for (let i = 0; i < 60; i++) {
        const a = i * 6, r = rad(a);
        if (i % 5 === 0) g.line(a, r * 0.8, r, S2 * 0.022, fg);
        else g.line(a, r * 0.86, r, Math.max(1, S2 * 0.01), grey, undefined, undefined, 'butt');
      }
      g.line(ah, -S2 * 0.05, S2 * 0.24, S2 * 0.045, fg);
      g.line(am, -S2 * 0.05, S2 * 0.38, S2 * 0.03, fg);
      g.line(as, -S2 * 0.08, S2 * 0.4, Math.max(1, S2 * 0.008), grey);
      g.disc(g.cx, g.cy, S2 * 0.016, grey);
    },
  };
  (F[style] || F.face_rays)();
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

/** Время из клеток (SVG). */
function matrixSvg(txt, mode, dots, Wmax, Hmax, scramble) {
  const G = mode === 'tiles' || mode === 'dots' ? D7 : D3, rows = G[0].length, cols = [];
  [...txt].filter(ch => G[ch]).forEach((ch, i) => {
    if (i) cols.push(null);
    for (let c = 0; c < G[ch][0].length; c++) cols.push([ch, c]);
  });
  const a = mode === 'ascii' || mode === 'block' ? 0.62 : 1, cw = 10 * a, chh = 10, m = mode === 'bubbles' ? 1.4 : 0;
  const W = cols.length * cw + 2 * m, H = rows * chh + 2 * m;
  let s = '';
  cols.forEach((col, ci) => {
    for (let r = 0; r < rows; r++) {
      const x = m + ci * cw, y = m + r * chh, mx = x + cw / 2, my = y + chh / 2;
      const on = col && G[col[0]][r][col[1]] === '#', color = col && col[0] === ':' ? 'var(--sub)' : 'var(--fg)';
      if (on) {
        if (mode === 'block') s += `<rect x="${x + .3}" y="${y + .3}" width="${cw - .6}" height="${chh - .6}" fill="${color}"/>`;
        else if (mode === 'tiles') s += `<rect x="${x + .8}" y="${y + .8}" width="${cw - 1.6}" height="${chh - 1.6}" rx="2.2" fill="${color}"/>`;
        else if (mode === 'bubbles') s += `<circle cx="${mx}" cy="${my}" r="6.4" fill="${color}"/>`;
        else if (mode === 'dots') { for (const sx of [.27, .73]) for (const sy of [.27, .73]) s += `<circle cx="${x + cw * sx}" cy="${y + chh * sy}" r="1.9" fill="${color}"/>`; }
        else {
          const gch = scramble ? SCRAMBLE[Math.floor(Math.random() * SCRAMBLE.length)] : '#';
          s += `<text x="${mx}" y="${my}" fill="${color}" font-size="10.2" font-weight="700" text-anchor="middle" dominant-baseline="central" font-family="var(--mono)">${esc(gch)}</text>`;
        }
      } else if (dots && mode === 'ascii') s += `<text x="${mx}" y="${my}" fill="var(--line)" font-size="10.2" text-anchor="middle" dominant-baseline="central" font-family="var(--mono)">.</text>`;
      else if (dots && mode === 'block') s += `<rect x="${mx - .8}" y="${my - .8}" width="1.6" height="1.6" fill="var(--line)"/>`;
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
  else l.innerHTML = '<i class="dim">//</i> ' + esc(title);
  r.textContent = right;
  row.append(l, r);
  W.body.append(row);
  return r;
}

const R = {};

R.clock = W => {
  let mode = OLD_MODES[W.opt('digits')] || W.opt('digits') || 'ascii';
  const sec = !!W.opt('seconds'), h12 = !!W.opt('h12'), showDate = W.opt('date') !== false;
  const b = W.body, ih = W.ih, iw = W.iw;
  if (mode === 'analog') {
    const wide = !W.compact && iw > ih * 1.6;
    const row = el('div', 'an-row'), face = el('div', 'an-face');
    row.append(face);
    let side = null;
    if (wide) {
      side = el('div', 'an-side', '<div class="wd"></div><div class="tm"></div><div class="dt"></div>');
      row.append(side);
    }
    b.append(row);
    const S = Math.min(ih, wide ? ih : iw);
    return {tick(n) {
      face.innerHTML = drawAnalog(S, n, W.t, W.skin, sec || W.skin !== 'ascii');
      if (side) {
        side.children[0].textContent = W.dtext(DAYS[(n.getDay() + 6) % 7]).toUpperCase();
        side.children[1].textContent = clockText(n, h12);
        side.children[2].textContent = n.getDate() + ' ' + MONTHS_GEN[n.getMonth()];
      }
    }, smooth: true};
  }
  if (mode.startsWith('face_')) {
    const box = el('div', 'face-box');
    b.append(box);
    return {tick(n) { box.innerHTML = drawFace(mode, iw, ih, n, W.t); }, smooth: false};
  }
  const MATRIX = {ascii: 1, block: 1, tiles: 1, bubbles: 1, dots: 1};
  const MODERN = {tiles: 1, bubbles: 1, serif: 1, dots: 1, thin: 1, sans: 1};
  const matrix = MATRIX[mode], modern = MODERN[mode];
  const colonOn = W.opt('colon') === 'on' || (W.opt('colon') === 'auto' && !(mode === 'tiles' || mode === 'bubbles'));
  let align = W.opt('align');
  if (align === 'auto') align = modern || W.compact ? 'center' : 'w';
  b.classList.add('clock', 'al-' + align);
  let dt = null;
  if (showDate && (modern || W.compact)) { dt = el('div', 'cdate top'); b.append(dt); }
  const mid = el('div', 'cmid'), tm = el('div', 'tm ' + (matrix ? 'mx' : mode));
  mid.append(tm);
  b.append(mid);
  if (showDate && !(modern || W.compact)) { dt = el('div', 'cdate'); b.append(dt); }
  let bar = null;
  if (sec && matrix) { bar = el('div', 'sbar', '<i></i>'); b.append(bar); }
  let last = '', scr = 0, lastMin = -1;
  const fit = () => {
    tm.style.fontSize = '100px';
    const k = Math.min(mid.clientWidth * 0.97 / Math.max(1, tm.scrollWidth), mid.clientHeight * 0.95 / Math.max(1, tm.offsetHeight));
    tm.style.fontSize = (100 * k) + 'px';
  };
  return {tick(n) {
    let h = n.getHours(), ap = '';
    if (h12) { ap = h < 12 ? 'AM' : 'PM'; h = h % 12 || 12; }
    if (mode === 'ascii' && n.getMinutes() !== lastMin) {
      if (lastMin >= 0) scr = 7;
      lastMin = n.getMinutes();
    }
    const blink = colonOn && (sec || n.getSeconds() % 2 === 0);
    const key = h + ':' + n.getMinutes() + ':' + (sec ? n.getSeconds() : '') + blink + scr;
    if (key !== last) {
      last = key;
      if (matrix) {
        tm.innerHTML = matrixSvg(p2(h) + (colonOn ? (blink || mode !== 'ascii' ? ':' : ' ') : ' ') + p2(n.getMinutes()),
                                 mode, W.opt('dots') !== false, mid.clientWidth, mid.clientHeight, scr > 0);
        if (scr > 0) scr--;
      } else {
        const L = tm.textContent.length;
        tm.innerHTML = p2(h) + (colonOn ? '<b class="' + (blink ? '' : 'off') + '">:</b>' : '') + p2(n.getMinutes()) +
          (sec && !W.compact ? '<small>' + p2(n.getSeconds()) + '</small>' : '') + (ap ? '<small class="ap">' + ap + '</small>' : '');
        if (tm.textContent.length !== L) fit();
      }
      if (dt) {
        const wd = DAYS[(n.getDay() + 6) % 7], mo = MONTHS_GEN[n.getMonth()];
        const s = W.compact ? wd.slice(0, 2) + ', ' + n.getDate() :
          modern ? wd + ', ' + n.getDate() + ' ' + mo : wd + ', ' + n.getDate() + ' ' + mo;
        dt.innerHTML = (W.skin === 'nothing' ? '<i class="dot"></i>' : W.skin === 'ascii' && !modern ? '<i class="dim">// </i>' : '') + esc(W.dtext(s));
      }
    }
    if (bar) bar.firstChild.style.width = ((n.getSeconds() * 1000 + n.getMilliseconds()) / 600) + '%';
  }, smooth: !!bar || mode === 'ascii', resize: () => { last = ''; if (!matrix) fit(); }};
};
function clockText(n, h12) {
  let h = n.getHours();
  if (h12) h = h % 12 || 12;
  return p2(h) + ':' + p2(n.getMinutes());
}

R.weather = W => {
  const city = (W.opt('city') || 'Киев').trim();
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
  const load = () => fetchWeather(city).then(w => w && show(w)).catch(e => {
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
  const rows = el('div', ios ? 'rings' : 'rows');
  const smid = el('div', 'smid');
  smid.append(rows);
  b.append(smid);
  const kind = W.opt('bars') || 'ascii';
  const CH = {ascii: ['#', '.'], block: ['█', '░'], pipe: ['|', '·']}[kind];
  const names = W.skin === 'ascii' ? {cpu: 'cpu', ram: 'ram', disk: 'disk', bat: 'bat'} :
    {cpu: 'ЦП', ram: 'ОЗУ', disk: 'Диск', bat: 'Бат'};
  const C = 2 * Math.PI * 44;
  let built = '';
  const items = {};
  const build = list => {
    rows.innerHTML = '';
    for (const x of list) {
      const e = ios ? el('div', 'ring', `<svg viewBox="0 0 100 100"><circle class="bg" cx="50" cy="50" r="44"/><circle class="fgc" cx="50" cy="50" r="44" stroke-dasharray="${C}" stroke-dashoffset="${C}"/></svg><span><b></b></span><span class="n">${names[x.k]}</span>`) :
        el('div', 'row', `<span class="n">${names[x.k]}</span><span class="track ${CH ? 'txt' : kind}"><i></i></span><span class="v"></span>`);
      rows.append(e);
      items[x.k] = e;
    }
  };
  const sys = d => {
    if (!d) return;
    if (up) up.textContent = W.dtext(d.up || '');
    const list = d.sys.filter(x => W.opt(x.k) !== false);
    const key = list.map(x => x.k).join();
    if (key !== built) { build(list); built = key; }
    for (const x of list) {
      const e = items[x.k];
      e.classList.toggle('warn', !!x.w);
      if (ios) {
        e.querySelector('.fgc').style.strokeDashoffset = C * (1 - x.v);
        e.querySelector('b').textContent = Math.round(x.v * 100) + '%';
      } else {
        e.querySelector('.v').textContent = Math.round(x.v * 100) + '%';
        const t = e.querySelector('.track');
        if (CH) {
          const n = Math.max(4, Math.floor(t.clientWidth / W.cw) - 2), k = Math.round(x.v * n);
          t.textContent = '[' + CH[0].repeat(k) + CH[1].repeat(n - k) + ']';
        } else t.firstChild.style.width = (x.v * 100) + '%';
      }
    }
  };
  return {sys};
};

R.calendar = W => {
  const b = W.body;
  let lastDay = '';
  const draw = () => {
    const d = new Date(), Y = d.getFullYear(), M = d.getMonth(), D = d.getDate();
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
  const it = setInterval(draw, 30e3);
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
function mount(host, w, ctx = {}) {
  const skin = SKINS[ctx.skin] ? ctx.skin : 'ascii';
  const K = KINDS[w.kind] || KINDS.notes;
  const st = Object.assign({}, DEFAULT_STYLE, w.style || {});
  const t = resolve(st);
  const [cols, rows] = w.size || K.def;
  const Wpx = ctx.width || host.clientWidth, Hpx = ctx.height || host.clientHeight;
  const gap = ctx.gap != null ? ctx.gap : Math.max(4, Math.round(Wpx / cols * 0.07));
  const cw = Wpx - 2 * gap, ch = Hpx - 2 * gap, compact = cols <= 2;
  const [rw, rh] = compact ? K.refc : K.ref;
  const f = clamp(Math.min(cw / rw, ch / rh), 0.55, 1.6), pad = Math.round(16 * f);
  const transparent = !!st.transparent && !ctx.editing;
  if (transparent) { t.solid = t.card; for (const k of ['sub', 'dim', 'note', 'art']) t[k] = t.fg; }
  let font = st.font;
  const fontCss = !font || font === 'sans' ? (skin === 'ios' ? SANS : MONO) : `'${font}'`;
  const mono = isMono(font) ? `'${font}',${MONO}` : skin === 'ios' ? SANS : MONO;
  const radius = Math.min(st.radius, cw / 2, ch / 2);

  const card = el('div', `dw ${skin}${compact ? ' compact' : ''}${st.frame && !transparent ? ' framed' : ''}${transparent ? ' transp' : ''} k-${w.kind}`);
  const css = {'--f': f, '--card': transparent ? 'transparent' : t.card, '--solid': t.solid || t.card, '--fg': t.fg,
    '--sub': t.sub, '--dim': t.dim, '--accent': t.accent, '--red': t.red, '--line': t.line, '--note': t.note,
    '--art': t.art, '--track': mix(t.solid || t.card, t.fg, 0.14), '--font': fontCss, '--mono': mono,
    '--thin': THIN, '--serif': SERIF, '--sans': SANS, '--r': radius + 'px', '--pad': pad + 'px',
    '--op': transparent ? 1 : st.opacity, '--km': Math.max(6, radius * 0.32) + 'px', '--kn': Math.max(5, 9 * f) + 'px'};
  for (const k in css) card.style.setProperty(k, css[k]);
  Object.assign(card.style, {left: gap + 'px', top: gap + 'px', width: cw + 'px', height: ch + 'px', fontSize: (14 * f) + 'px'});
  if (st.frame && !transparent) for (let i = 1; i <= 4; i++) card.append(el('i', 'k k' + i));
  const body = el('div', 'in');
  card.append(body);
  host.append(card);

  const W = {w, ctx, skin, t, st, card, body, cols, rows, compact, f, transparent,
    iw: cw - 2 * pad, ih: ch - 2 * pad, cw: 0,
    opt: key => opt(w, key, skin),
    dtext: s => skin === 'nothing' ? String(s).toUpperCase() : skin === 'ios' ? String(s).replace(/(^|\n)(.)/g, (m, a, b) => a + b.toUpperCase()) : String(s)};
  // ширина символа моноширинного шрифта подписей — для полос из символов
  const probe = el('span', 'probe', '0000000000');
  card.append(probe);
  W.cw = probe.getBoundingClientRect().width / 10 || 7;
  probe.remove();

  let r = {};
  try { r = (R[w.kind] || R.notes)(W) || {}; }
  catch (e) { body.innerHTML = '<div class="empty">ошибка: ' + esc(e.message) + '</div>'; console.error(e); }
  let raf = 0, it = 0, alive = true;
  if (r.tick) {
    const step = () => { if (!alive) return; r.tick(new Date()); raf = r.smooth ? requestAnimationFrame(step) : 0; };
    step();
    if (!r.smooth) it = setInterval(() => r.tick(new Date()), 1000);
  }
  if (r.sys) r.sys(ctx.sys || DEMO_SYS);
  card.addEventListener('contextmenu', e => { if (ctx.onMenu) { e.preventDefault(); ctx.onMenu(w, e); } });
  return {
    card,
    sys(d) { if (r.sys) r.sys(d); },
    destroy() {
      alive = false;
      cancelAnimationFrame(raf);
      clearInterval(it);
      if (r.destroy) r.destroy();
      card.remove();
    },
  };
}
const DEMO_SYS = {up: 'up 2h 14m', sys: [{k: 'cpu', v: 0.23, w: false}, {k: 'ram', v: 0.61, w: false},
                                          {k: 'disk', v: 0.78, w: false}]};

/** Свежий конфиг нового пользователя. */
function defaultConfig() {
  const id = () => Math.random().toString(16).slice(2, 10);
  const st = applySkinStyle('ascii');
  return {version: 6, skin: 'ascii', default_style: st,
    widgets: [{id: id(), kind: 'clock', gx: 1, gy: 1, size: [4, 2], style: Object.assign({}, st), opt: {}},
              {id: id(), kind: 'weather', gx: 1, gy: 3, size: [4, 2], style: Object.assign({}, st), opt: {}},
              {id: id(), kind: 'system', gx: 1, gy: 5, size: [4, 2], style: Object.assign({}, st), opt: {}}]};
}
function applySkinStyle(key, opacity) {
  const sk = SKINS[key] || SKINS.ascii;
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
    const st = Object.assign({}, base, {opacity: (w.style || {}).opacity != null ? w.style.opacity : base.opacity});
    st.preset = sk.kind_preset[w.kind] || base.preset;
    w.style = st;
    for (const k of skinKeys) if (w.opt) delete w.opt[k];
  }
}
/** Приведение старых конфигов (программа на Python) к нынешнему виду. */
function migrate(cfg) {
  cfg = cfg || defaultConfig();
  cfg.widgets = (cfg.widgets || []).filter(w => KINDS[w.kind] || w.kind === 'web');
  for (const w of cfg.widgets) {
    if (w.kind === 'web' && w.opt && w.opt.page && w.opt.page !== 'custom' && KINDS[w.opt.page]) { w.kind = w.opt.page; delete w.opt.page; }
    w.opt = w.opt || {};
    w.style = Object.assign({}, DEFAULT_STYLE, w.style || {});
    if (!w.size) w.size = KINDS[w.kind].def.slice();
    const sizes = KINDS[w.kind].sizes;
    if (!sizes.some(s => s[0] === w.size[0] && s[1] === w.size[1])) w.size = nearestSize(sizes, w.size).slice();
    if (OLD_MODES[w.opt.digits]) w.opt.digits = OLD_MODES[w.opt.digits];
  }
  cfg.skin = SKINS[cfg.skin] ? cfg.skin : 'ascii';
  cfg.default_style = Object.assign({}, DEFAULT_STYLE, cfg.default_style || {});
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
function gapOf(u) { return Math.max(4, Math.floor(u * 0.07)); }
function nearestSize(sizes, [c, r]) {
  return sizes.slice().sort((a, b) => (Math.abs(a[0] - c) + Math.abs(a[1] - r)) - (Math.abs(b[0] - c) + Math.abs(b[1] - r)) ||
                                       b[0] * b[1] - a[0] * a[1])[0];
}

return {PRESETS, SKINS, KINDS, FACES, MONO_FONTS, FONT_CHOICES, COLOR_KEYS, DEFAULT_STYLE, DAYS, MONTHS,
        mount, resolve, mix, lum, opt, esc, setSkin, migrate, defaultConfig, nearestSize, layout, fixCells, gapOf, applySkinStyle, drawAnalog};
})();
