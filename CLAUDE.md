# DeskWidgets — виджеты рабочего стола Windows в стиле телефона

Пиши пользователю по-русски. Все изменения вноси прямо в файлы этой папки.

**После изменения `desktop/deskwidgets.py` пересобирай exe: `python build.py --site <адрес сайта>`** (≈10 с) и
проверяй, что в выводе есть «> готово». Пользователь разрешил самому закрывать запущенную программу ради
пересборки: `build.py` делает это сам — флаг-файл `%APPDATA%\DeskWidgets\quit` → программа выходит, exe
заменяется и запускается снова с `--no-settings`. Если не закрылась — `taskkill /IM DeskWidgets.exe` (/F при нужде).
Изменения сайта (`app.py`, `static/`) exe не требуют — их надо закоммитить и запушить, хостинг подтянет.

## Архитектура (декабрь 2026: всё перенесено на сайт)
- **Сайт** (`app.py` + `static/`) рисует всё: виджеты, циферблаты, настройщик, режим редактирования.
  Хостинг — Wispbyte (Pterodactyl, Python egg, `app.py`, порт `SERVER_PORT`), как у VibeStore пользователя.
  Репозиторий — приватный `github.com/junkeezxxx/deskwidgets` (ветка `main`), Wispbyte тянет его с токеном.
- **Программа для ПК** (`desktop/deskwidgets.py` → `DeskWidgets.exe`) — тонкая оболочка: окна на сетке рабочего
  стола, в каждом WebView2 со страницей сайта, данные ПК (CPU/RAM/диск/батарея/аптайм) в страницы.
- Старый `widgets.py` (всё на Tk) удалён; в нём были те же стили/циферблаты — логика перенесена в `core.js`.

## Файлы
- `app.py` — сервер на `ThreadingHTTPServer` (только стандартная библиотека). SQLite `data/deskwidgets.sqlite`
  (таблицы `users` — pbkdf2, `sessions`, `configs` — JSON + `rev`). Вход: cookie `dw_s` или `Authorization: Bearer`.
  API: `register`, `login`, `logout`, `me`, `rev`, `config` (GET/PUT, PUT увеличивает `rev`), `widget/<id>` (PATCH
  `text/gx/gy/size`), `password`, `health`. Статика с `Cache-Control: no-cache`.
- `static/js/core.js` — модуль `DW`: данные (`PRESETS`, `SKINS` ascii/nothing/ios, `FACES`, цифры `D3/D7`, `ART`,
  `WEATHER`, `KINDS` — clock/weather/system/calendar/notes/web с размерами, опциями, `ref/refc`), `resolve()` цвета,
  погода `fetchWeather` (Open-Meteo из браузера, кэш в localStorage), отрисовка `mount(el, w, ctx)` →
  `{card, sys(d), destroy()}`; масштаб карточки `f = clamp(min(cw/ref.w, ch/ref.h), .55, 1.6)`, всё в em.
  `defaultConfig`, `setSkin`, `migrate` (старые конфиги программы → версия 5).
- `static/css/widgets.css` — стили карточек `.dw` (классы скина, compact, framed, transp, `k-<kind>`).
- `static/w.html` — один виджет (сообщения от оболочки). `static/edit.html` — режим редактирования (сетка,
  перенос, размер вживую, добавить/удалить, «Готово»/Esc). `static/index.html` + `css/app.css` + `js/app.js` —
  настройщик в стиле VIBE STORE (вход, «Виджеты», «Общие»: стили, сетка, автозапуск, пароль).
- `desktop/deskwidgets.py` — оболочка: WinAPI (send_to_bottom, сетка значков `icon_grid`, CPU/RAM/батарея,
  автозапуск, мьютекс `Global\DeskWidgetsSingleInstance`), WebView2 через ctypes без WebView2Loader
  (`CreateWebViewEnvironmentWithOptionsInternal` из `EmbeddedBrowserWebView.dll`, номера методов vtable из
  WebView2.idl), `WidgetWindow` / `BrowserWindow` (настройщик) / `EditOverlay`, `App` (опрос `/api/rev` раз в 3 с,
  `apply` расставляет окна, `tick_sys` раз в секунду). Файлы в `%APPDATA%\DeskWidgets`: `shell.json` (site, token),
  `cache.json` (последний конфиг), старый `config.json` предлагается сайту для переноса.
  `DEFAULT_SITE` — адрес сайта, `build.py --site` подменяет его при сборке; `--site URL` при запуске запоминает адрес.
- `build.py` — PyInstaller `--onefile --noconsole`, иконка рисуется сама; рабочие файлы в `build/`.
- `.bat` (CRLF, `chcp 65001`): запуск оболочки из исходника, настройщик, сборка.

## Сообщения оболочка ↔ страницы (`chrome.webview`)
- `w.html`: страница → `{t:'ready'}`, `{t:'menu'}`, `{t:'text',id,v}`; оболочка → `{t:'cfg',w,skin,gap}`,
  `{t:'sys',d:{up,sys:[{k,v,w}]}}`. На `ready` оболочка повторяет последнее сообщение (иначе первое теряется).
- `edit.html`: → `{t:'ready'}`, `{t:'done',cfg}`; ← `{t:'edit',cfg,grid:{cell,ox,oy,gap}}` (CSS px = физ./scale).
- `index.html`: → `hello`, `session{token,login}`, `changed`, `edit`, `autostart{on}`, `quit`, `logout`;
  ← `{t:'shell',autostart,cell_auto,local}`, `{t:'reload'}`.

## Сетка
Квадратные ячейки: `cfg.cell` (логические px) или среднее ячейки значков; `gap = max(4, int(cell*0.07))`;
`x = ox + gx*cell`. `gx/gy` в конфиге — в ячейках.

## Правила и подводные камни
- Только стандартная библиотека (и на сервере, и в оболочке). Без зависимостей без явной просьбы.
- Оформление — ASCII/терминальное, спокойное; моноширинный Cascadia Mono; один приглушённый акцент.
- Прозрачность окон: фон окна `KEY #ff00fe` + `-transparentcolor`, WebView2 с прозрачным фоном
  (`put_DefaultBackgroundColor` A=0) → настоящая полупрозрачность. ~60 МБ памяти на окно-браузер.
- Оболочка DPI-aware; из фоновых потоков не трогать Tk (сетевые запросы — поток + очередь, `pump`).
- Тесты оболочки не должны трогать настоящий `%APPDATA%\DeskWidgets`: подменять `CFG_DIR` и пути, локальный
  сервер `python app.py` (тестовый аккаунт tester/test1234 в локальной `data/`). Мьютекс: пока запущена
  настоящая копия, тестовая не стартует. Тестовые окна topmost ловят ввод — тесты короткие (пользователь
  может играть).
- `data/` и `*.exe` в git не коммитить (`.gitignore`).
