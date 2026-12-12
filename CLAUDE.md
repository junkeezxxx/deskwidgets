# DeskWidgets — виджеты рабочего стола Windows в стиле телефона

Пиши пользователю по-русски. Все изменения вноси прямо в файлы этой папки.

**После изменения `desktop/deskwidgets.py`, `app.py` или `static/` пересобирай exe: `python build.py`** (≈10 с) и
проверяй, что в выводе есть «> готово». Пользователь разрешил самому закрывать запущенную программу ради
пересборки: `build.py` делает это сам — флаг-файл `%APPDATA%\DeskWidgets\quit` → программа выходит, exe
заменяется и **всегда запускается снова (с окном программы)** — пользователь хочет сразу видеть новую версию. Если не закрылась — `taskkill /IM DeskWidgets.exe` (/F при нужде).
Сайт (`app.py` + `static/`) теперь вшит в exe — без пересборки программа их изменений не увидит. Хостинг (Wispbyte)
больше не нужен программе; коммит/пуш — как обычно.

## Архитектура (декабрь 2026: программа целиком на ПК, без хостинга)
- **Программа** (`desktop/deskwidgets.py` → `DeskWidgets.exe`) сама поднимает сайт: `dwserver.serve_local()` из
  `app.py` — `ThreadingHTTPServer` только на `127.0.0.1` (порт 47615, занят — 47616/47617/любой), данные
  `%APPDATA%\DeskWidgets\data` (та же SQLite), один пользователь без входа (`LOCAL`, `/api/me` → `local:true`),
  проверка Host/Origin (`foreign()` — защита от DNS rebinding). exe содержит `app.py` и `static/` (`--add-data`).
  Интернет нужен только погоде (Open-Meteo) и шрифту.
- Окно программы (`SettingsWindow`): шапка как у прежней Tk-программы (`TitleBar`: без рамки, полоса 22 px #141415,
  «> DESK WIDGETS», кнопки Windows 11, края для размера, DWM-скругление), под ней — настройщик `/` во WebView2.
  Открывается при ручном запуске (не при `--autostart`/`--no-settings`), из трея, меню и второй копией; положение —
  `shell.json` `win`. **Крестик прячет окно в трей** (`withdraw`, первый раз — всплывающая подсказка `tray_hint`).
  В локальном режиме `app.js` прячет вход/выход/пароль (`html.local`).
- **Трей** (`Tray`): свой класс окна + `Shell_NotifyIconW`, значок из exe (из исходника — `build.make_ico` →
  `CFG_DIR/tray.ico`), `TaskbarCreated` → значок заново. WndProc приходит посреди цикла Tk → только `WebView.later`.
  Левый клик — окно, правый — `App.menu(None)`.
- **Меню** `App.menu(w)` — одно для трея и виджета (ПКМ, `{t:'menu'}` → `menu(self.w)`), своё окно `PopMenu`
  (не `tk.Menu`): без рамки, topmost, цвета темы (`App.menu_colors` — присланные страницей `theme_colors` или
  `THEME_BAR`), закрывается щелчком мимо (опрос `GetAsyncKeyState`), Esc, выбором. Пункты: Открыть, Расставить на столе,
  [Настроить этот виджет → `{t:'select', id}` в настройщик, Убрать со стола], автозапуск, перезапустить, выход.
- ПКМ внутри окна программы — своё HTML-меню `#cmenu` в `app.js` (вместо меню браузера; в полях ввода — обычное):
  виджет под курсором (настроить/дублировать/удалить), добавить, расставить, разделы, перезапуск, `{t:'hide'}` — в трей, выход.
- Настройщик ↔ окно программы: `hello` → `{t:'state', autostart, data}`; страница шлёт `theme` (цвета шапки
  `TitleBar.recolor`; при создании окна — `THEME_BAR[cfg.app_theme]`), `autostart`, `rebuild`, `open_data`, `quit`, `edit`.
- Разделы настройщика: Виджеты (две панели `.panel` на всю высоту, у каждой шапка `.ph`, своя прокрутка `.pb` и низ `.pf` с действиями; «+ Добавить» — окно `#dlg`: вид → `configNew` — тот же
  `buildEditor`, что у виджета (стиль, размер, параметры, расцветка), черновик добавляется кнопкой «+ Добавить на стол»), Оформление (стили виджетов + темы окна `THEMES`:
  `html[data-theme]` в `app.css`, выбор в localStorage `dw_theme` и `cfg.app_theme`), Настройки (бывш. «Программа»: сетка, запуск, данные).
- Порт встроенного сайта — `_LocalServer` без SO_REUSEADDR и с SO_EXCLUSIVEADDRUSE (иначе на Windows второй процесс
  тихо занимал тот же порт).
- **Режим редактирования — прямо на рабочем столе** (`DeskEditor`): `minimize_windows()` сворачивает чужие окна
  (как Win+M), окна виджетов прячутся (SW_HIDE), поверх рабочей области — окно topmost, прозрачное (DWM), в нём
  `/edit.html?desk=1`: страница шлёт `{t:'hello'}` → `{t:'desk', info}` (экран, work, scale, сетка, обои+wkey),
  рисует виджеты на их местах (1 px страницы = 1 логический px, сдвиг на начало рабочей области), каждое изменение —
  PUT конфига; «Готово»/Esc → `{t:'done'}` → `end_edit`: окна показываются (+`unhide`), `apply`, окна возвращаются.
  Пока идёт редактирование, `apply` только запоминает конфиг, `watch_health` молчит. Без снимков экрана.
  Настройщик: кнопка «Расставить на столе» (полоса `.topbar` над панелями «Виджетов») → `{t:'edit'}` → `App.edit_desk`; после редактирования программа шлёт `{t:'config'}`.
- Первый запуск после хостинга (`import_old`, синхронно до окон, `shell.json` `imported`): конфиг с прежнего сайта
  (`remote` = старый token, `OLD_SITE`), иначе `cache.json`/`config.json`; фото — `OLD_SITE/api/pic/<key>` (без входа).
- Сайт на хостинге (`app.py` без `serve_local`, вход/аккаунты/коды, `edit.html` со снимком стола) остался как был.
- ПКМ на виджете — меню: настроить, редактирование, автозапуск, обновить, выход.
- Старый `widgets.py` (всё на Tk) удалён; в нём были те же стили/циферблаты — логика перенесена в `core.js`.

- Значок exe — «узлы» (`build.NODES`/`_shape`: большой круг, линии к двум кругам и скруглённому квадрату), рисуется под каждый размер со сглаживанием; логотип в боковой панели и favicon — тот же рисунок SVG (viewBox 100), в установщике — `payload/logo.png` (`icon_png(tile=False)`), текст `C:\DeskWidgets>` печатается при запуске.
  Анимации — «консольные», ступенчатые (`steps`), блок в конце `app.css`: раздел печатается сверху вниз (`.page`),
  строки/карточки выводятся по очереди (`bootPage`, `.boot`, `--i`), заголовки и тосты печатаются (`typeIn`), окно/меню
  разворачиваются построчно; `prefers-reduced-motion` их выключает.
- Заставка при входе `static/js/intro.js` (+ `#intro` в `index.html`, ≈1,6 с): в «консоли» набирается `deskwidgets --start`,
  строки `[ ok ]`, полоса загрузки, экран гаснет; раз за сессию окна (`sessionStorage dw_intro`), щелчок/клавиша — пропустить.
  Из трея: `SettingsWindow.close` → `{t:'intro', arm:true}` (страница заранее закрыта пустой консолью), `show` → `{t:'intro'}`
  → `DWIntro.play()`; свёрнутое окно — сначала arm, показ через 90 мс.
- **Наборы виджетов у стилей** (`static/js/sets.js`, подключать после `core.js` во всех страницах): `DW.SETS[skin][kind] =
  {render(W), options?, sizes?}` — у стиля свои виджеты, а не перекраска; нет в наборе — общий `R[kind]`. `DW.optionsFor(kind, skin)`
  и `sizesFor` учитывают набор; параметр-выбор с 6-м элементом `'tiles'` показывается плитками (и шагом стиля при добавлении).
  Nothing: точечные цифры `dotSvg`, ряды/сетки точек (`dotRow`/`dotGrid`), моно-подписи капсом `.nl`, акцентная точка `--red`,
  часы `face` dots/thin/stack/hands, система `view` sliders/chart/dots, погода с графиком по часам (13 ч). CMD: каждый виджет —
  строка `C:\>команда` + вывод (`cline`/`cout`/`cbar`), рамка `.dw.cmd`. Карточка с набором получает класс `set-<skin>`.
- **Стиль у отдельного виджета**: `w.skin` (нет — общий `cfg.skin`); `DW.skinOf(w, skin)` учитывают `opt`/`sizesFor`/`mount`,
  `setSkin` такие виджеты пропускает, `DW.setWidgetSkin(w, key|'', cfg)` — свой/общий (стиль, пресет, сброс опций стиля, размер).
  В настройщике — карточка «// стиль этого виджета» с плитками-предпросмотрами.
  У «Фото» стилей нет (`w.skin` удаляется, `setSkin` и «Оформление — всем» его не трогают) — только «// скругление» (`style.radius`).
- **Акцент и тема Windows**: `cfg.accent` ('' — как у стиля, 'system', '#rrggbb'), `cfg.follow_system` — пресет меняется на
  светлую/тёмную пару (`TO_LIGHT/TO_DARK`). `DW.lookOf(cfg, sys)` → `{light, accent}`; в mount — `ctx.look` или общий `DW.setLook`.
  Программа читает реестр (`sys_look`: AppsUseLightTheme, DWM AccentColor) раз в 3 с (`watch_look`), шлёт виджетам в `cfg`
  (`look_of`), настройщику — в `state`/`{t:'look'}`, редактору — в `desk.info.look`.
- Список виджетов: своё имя `w.name` (переименование ✎/двойной щелчок в строке), порядок — перетаскивание строк
  (меняет порядок `cfg.widgets`; сортировки нет). Плитки стилей и тем — фильтр + сортировка (`sortBar`).
- Убраны виды цифр ascii/block/bubbles и циферблат «лучи» (`OLD_MODES` переводит старые конфиги на tiles/face_dots).
- Окно добавления — по категориям (`DW.kindCats()`, `CATS` в core.js: время, статистика ПК, управление, погода, информация, декор; новый вид без категории — «Другое»), чипы-фильтр сверху; в меню «+ Добавить» редактора стола — те же разделы.
- Тема окна **Departure** (`departure`): чёрно-белая, пиксельный шрифт Departure Mono (OFL, `static/fonts/` + лицензия;
  `@font-face` в app.css и widgets.css, он же в выборе шрифта виджетов). У пиксельного шрифта нет жирного — в теме всё 400.
  Программа регистрирует шрифт для себя (`load_ui_fonts`, FR_PRIVATE) — шапка, меню и будильник пишутся им же
  (`THEME_FONT`, `App.ui_font`, `TitleBar.set_font`; страница шлёт `key` темы в `{t:'theme'}`).
- **Сетка вплотную к панели задач** (`cfg.grid_snap`, в PROFILE_KEYS): сетка прижата к краю рабочей области со стороны
  панели (нет панели — к низу), клетки растянуты на всю рабочую область (`cw = W//cols`, `ch = H//rows`, почти квадратные);
  при почти квадратных клетках `layout` ставит виджет ровно в его клетки (без «магнита»). `own_grid(work, scale, unit, rect)` / `DW.gridOf(D, unit, snap)` (нет `snap` — `D.snap`).
- **Редактор стола** (`edit.html`): отмена/повтор (Ctrl+Z / Ctrl+Y, кнопки ↶ ↷; стек снимков `cfg.widgets`, `remember()` перед
  изменением), выделение рамкой и Ctrl/Shift-щелчком (`sel`, двигаются вместе, Del — удалить, Ctrl+A), стрелки — сдвиг на клетку,
  Shift+стрелки — размер; подсказка у курсора (`#tip`: клетка/размер), свободные клетки подсвечены при перетаскивании
  (`drawGrid(moving)`); на виджете ⚙ — меню `#wm` (размер, стиль, check/choice-параметры, закрепить, не скрывать, дублировать,
  «Все настройки» → `{t:'select', id}` → программа выходит из редактора и открывает окно), □ — замок `w.lock` (не двигается/не удаляется).
- **Скрыть виджеты** — пункт меню трея (когда скрыты — «Показать виджеты») (`App.hidden`, `apply_hidden` в `tick_sys`): окна прячутся, кроме `w.nohide`
  («Не скрывать» в карточке «// на столе» настройщика и в ⚙). Не запоминается между запусками.
- Окно добавления: поиск `.ksearch` (по названию/описанию/категории, Enter — первый), метка «новое» у `NEW_KINDS`, пока вид
  не открыли (localStorage `dw_seen_kinds`).
- Значки видов в списке/шапке/окне добавления — пиксельные 16×16 (`PIX_IC` в `app.js`, hex-строки, `kindIcon` → SVG на скруглённой плитке).

## Файлы
- `pcdata.py` — данные ПК для виджетов (Steam, лимиты Claude/Codex), только когда сайт поднят программой (`LOCAL`).
- `app.py` — сервер на `ThreadingHTTPServer` (только стандартная библиотека). SQLite `data/deskwidgets.sqlite`
  (таблицы `users` — pbkdf2, `sessions`, `configs` — JSON + `rev`). Вход: cookie `dw_s` или `Authorization: Bearer`.
  API: `register`, `login`, `logout`, `me`, `rev` (+ `snap` — номер просьбы о снимке), `config` (GET/PUT, PUT увеличивает
  `rev`), `widget/<id>` (PATCH `text/gx/gy/size`), `password`, `health`, `link/new|<код>|confirm`,
  `desk` (GET/PUT info: `screen`, `work` [l,t,r,b], `scale`, `grid {cw,ch,ox,oy}` в физ. px, `wall`, `shot`, `answered`),
  `desk/request` (POST — редактор просит снимок), `desk/icons`, `desk/wall` (PUT/GET файлы в `data/desk/`; PUT
  выдаёт `key`), `wall/<key>` — обои без входа (для стекла в окнах программы).
  `pic` (POST — загрузка фото для виджета «Фото», ≤8 МБ, ответ `key`; таблица `pics`, файлы `data/pics/<key>`),
  `pic/<key>` — фото без входа. `desk/apps` (PUT `{apps:[{id,name,ic}]}` от программы → ответ `need` — каких значков
  нет; GET — список для настройщика; файл `data/desk/<uid>.apps.json`), `desk/appicons` (PUT `{icons:{sha1: base64 png}}`,
  sha1 проверяется), `appicon/<sha1>.png` — значок без входа (`data/appicons/`, общий для всех). Фото, на которые не ссылается конфиг, удаляются при PUT конфига (`pics_gc`, старше 10 мин).
  Статика с `Cache-Control: no-cache`.
- `static/js/core.js` — модуль `DW`: данные (`PRESETS`, `SKINS` ascii/cmd/nothing/ios (Liquid Glass — не стиль, а настройка `style.glass`; старый `skin:'glass'` → ios), `FACES`, цифры `D3/D7`, `ART`,
  `WEATHER`, `KINDS` — clock/weather/system/calendar/notes/web/countdown/world/moon/progress/timer/wround/bigdate/uptime/battery (последние пять — «точечные», по мотивам Nothing Widgets; `round` — круглая карточка; точечный текст `dotSvg`, погода точками `wxDot`; таймер хранит состояние в localStorage); `folder` — папка приложений как на телефоне (`opt.apps = [{id,name,ic}]`, сетка значков
  подбирается под размер, не влезло — «+k»; заголовок/«+k» раскрывают все значки поверх карточки; нажатие →
  `ctx.onLaunch(app)`; выбор в настройщике — `appsPicker` в `app.js`, сам просит ПК прислать список, если он старше 10 мин);
  `photo` — фото на всю карточку, `opt.pic/px/py/zoom/fit/caption`, в настройщике фото двигается мышкой по предпросмотру (`photoDrag`), перед загрузкой ужимается до 2048 px WEBP (`shrinkImage`) с размерами, опциями,
  `ref/refc`), `sizesFor(w, skin)` — допустимые размеры (часы `face_double` только N×1, `face_wide` — вытянутые),
  `resolve()` цвета, погода `fetchWeather(city, lat, lon)` (Open-Meteo из браузера, кэш в localStorage по координатам;
  место — `opt.place/lat/lon`, поиск `searchPlaces`), отрисовка `mount(el, w, ctx)` →
  `{card, sys(d), destroy()}`; масштаб карточки `f = clamp(min(cw/ref.w, ch/ref.h), .5, 2.6)` (N×1 — по высоте),
  всё в em; `autofit` уменьшает шрифт карточки, если содержимое не влезло (кроме часов/заметок/сайта — они
  подгоняют себя сами). Часы: круг во всю высоту + текст справа (`dialSide`/`fitBlock`), N×1 — всё в ряд (`flat`).
  `defaultConfig`, `setSkin`, `migrate` (старые конфиги программы → версия 5).
  `ctx.demo` — предпросмотр анимаций (ускоренное время `demoClock`, смена погоды, волны в системе).
  `ctx.glass {src, style, screen, x, y}` — «жидкое стекло» (`style.glass` или пресет `glass`): кусок обоев под
  виджетом, размытие + SVG feDisplacementMap по краю; без обоев — `backdrop-filter` (`.nowall`).
  Текст часов подгоняется по размеру (`fit`), пока элемент не в документе — повтор на следующем тике.
- `static/css/widgets.css` — стили карточек `.dw` (классы скина, compact, framed, transp, `k-<kind>`).
- `static/w.html` — один виджет (сообщения от оболочки; виджет прогоняется через `DW.migrate`).
  `static/edit.html` — режим редактирования в браузере: фон — рабочий стол ПК (обои файлом + снимок значков),
  экран в логических px ПК, уменьшенный `transform: scale`; при открытии `POST /api/desk/request` и ожидание
  `info.answered` (≈2–8 с); перенос/размер с «призраком» по `DW.layout`, каждое изменение сразу PUT конфига. `static/index.html` + `css/app.css` + `js/app.js` —
  настройщик в стиле VIBE STORE (вход, «Виджеты»: плитки с живым предпросмотром тем/цифр/полос, кнопка
  «▶ Анимации», выбор города погоды; «Общие»: стили, сетка, автозапуск, пароль). Шрифт сайта — Geist Mono
  (Google Fonts), логотип — SVG «плитки» + `desk/widgets_`.
- `desktop/deskwidgets.py` — программа: WinAPI (send_to_bottom, сетка значков `icon_grid`, CPU/RAM/батарея,
  `minimize_windows`/`restore_windows`, `wallpaper_info` — TranscodedWallpaper + стиль из реестра,
  автозапуск, мьютекс `Global\DeskWidgetsSingleInstance`), WebView2 через ctypes без WebView2Loader
  (`CreateWebViewEnvironmentWithOptionsInternal` из `EmbeddedBrowserWebView.dll`, номера методов vtable из
  WebView2.idl; NavigationCompleted с ошибкой → повтор через 5 с), `WidgetWindow`, `SettingsWindow`, `DeskEditor`,
  `layout()`, `App` (опрос локального `/api/rev` раз в 2 с, `apply` расставляет окна, `snapshot` — обои и ответ
  на просьбу настройщика, `tick_sys` раз в секунду).
  Файлы в `%APPDATA%\DeskWidgets`: `data/` (сайт), `shell.json` (local, imported, remote, win, wall, wkey, answered),
  `cache.json` (последний конфиг), старый `config.json`.
  Приложения для «Папки»: `start_apps()` (PowerShell `Get-StartApps`, без справок/ссылок/деинсталляторов),
  значки `app_icon_png` (IShellItemImageFactory из `shell:AppsFolder\id`, premultiplied BGRA → PNG), `scan_apps`,
  `App.send_apps` (в фоне: при старте через 20 с, раз в 6 ч, по просьбе редактора — если старше 10 мин),
  запуск `launch_app` — `explorer.exe shell:AppsFolder\id` (или `os.startfile` для `steam://…`).
- `installer/setup.py` — свой установщик в стиле программы (Tk без рамки, шапка 22 px, `[x]`-галочки, лог `[ ok ]`,
  полоса `[####..]`): ставит для пользователя в `%LOCALAPPDATA%\Programs\DeskWidgets` (exe + uninstall.exe), ярлыки
  (PowerShell WScript.Shell), `HKCU\…\Uninstall\DeskWidgets`, автозапуск (Run + `shell.json autostart_off`); перед заменой
  закрывает программу флагом `quit`. Без вложенного DeskWidgets.exe или с `--uninstall` — удаление (копирует себя во
  %TEMP%, `--tmp --dir`; ярлыки — прямо файлами, без PowerShell; папки — `wipe_tree` по файлу с прогрессом, занятые
  пропускаются; всегда убирается кэш WebView2 `%LOCALAPPDATA%\DeskWidgets`; галочка — ещё и `%APPDATA%\DeskWidgets`). Тест без последствий: `DW_SETUP_DRY=1`.
  `installer/build_setup.py` → `DeskWidgets-Setup.exe` (берёт готовый `DeskWidgets.exe` из корня — сначала `build.py`).
- **Обновления через GitHub Releases** (репозиторий должен быть публичным): `VERSION` и `REPO` в `deskwidgets.py`.
  Программа (сразу при запуске, раз в час и при открытии окна — не чаще раза в минуту) спрашивает `api.github.com/repos/REPO/releases/latest` (`check_update`):
  тег новее `VERSION` и есть `DeskWidgets-Setup.exe` с github.com → `update_info` → в окне кнопка `#upd` «обновить до vX»
  (окно с описанием релиза), пункт в меню трея, всплывашка один раз на версию (`shell.json update_seen`). «Обновить» →
  `{t:'update'}` → `do_update`: скачать во %TEMP% (`download_update`, проверка размера и sha256 `digest`), прогресс
  `{t:'upd', p}`, запустить установщик с `--update` — он молча ставит в прежнюю папку с прежними ярлыками/автозапуском,
  закрывает программу флагом `quit` и запускает новую. Выпуск: поднять `VERSION`, закоммитить, `python release.py "что нового; ещё"`
  (собирает exe и установщик, `gh release create vX.Y.Z`; `--draft` — черновик). Тест установщика: `DW_SETUP_DRY=1`
  (+ `DW_SETUP_DIR`) — без реестра/ярлыков и не в настоящую папку.
- `build.py` — PyInstaller `--onefile --noconsole`, иконка рисуется сама; рабочие файлы в `build/`.
- `Собрать exe.bat` (CRLF, `chcp 65001`) — сборка. Запуск из исходника: `python desktop/deskwidgets.py`.
- Часы: цифры (`opt.digits`) — matrix ascii/block/tiles/bubbles/dots, текстом thin/sans/serif/plain, а также
  `segment` (`segSvg`), `binary` (`binSvg`), `words` (`ruNum`/`ruPlural`), `flip` (карточки, анимация смены цифры),
  `neon`, `outline`; циферблаты `FACES` (`drawFace`) — в т.ч. face_roman/rings/minimal/radar.

- **Плеер** (`player`): что играет — Windows SMTC. Программа (`MediaWatch`) держит фоновый PowerShell (`MEDIA_PS`, WinRT
  GlobalSystemMediaTransportControlsSessionManager, раз в 0,8 с строка JSON; выходит сам, если программы нет), только пока
  на столе есть «Плеер». Данные — в `sys.media {title, artist, app, playing, pos, dur, upd, art}`, обложка — `{t:'art', id, src}`
  (data: URL, раз на трек, `DW.MEDIA_ART`). Кнопки → `{t:'media', a: prev|play|next}` → `media_key` (медиаклавиши). Позиция
  между обновлениями считается в странице (`mediaPos`). 2×2 — обложка на всю карточку; CMD — свой `CS.player`; без автоподгонки.

- **Сеть и видеокарта** (`net`, `gpu`): программа (`Sampler`, поток) — PDH-счётчики (Network Interface, GPU Engine/Adapter Memory),
  пинг `IcmpSendEcho` (`ping_ms`), имя/объём VRAM из реестра (`gpu_adapters`); работает, только пока такие виджеты есть.
  Температуры и FPS нет (нужны права администратора/драйверные библиотеки). В `sys.net {down, up, ping, host}`, `sys.gpu {load, name, used, total}`.
- **Устройства** (`devices`): `DeviceWatch` (поток, раз в 45 с, пока виджет на столе) → `sys.devs [{id, name, kind, bat, chg, hrs, conn}]`.
  Заряд Logitech — `ghub_devices()` (локальный websocket G HUB `ws://127.0.0.1:9010`, протокол `json`: `/devices/list`,
  `/battery/<id>/state` — процент, зарядка, `mileage` часы), без G HUB — `hidpp_devices()` (HID++ 2.0 через интерфейс приёмника
  FF00:0002, фичи 0x0005 имя/тип, 0x1004/0x1000/0x1001 заряд). Bluetooth и USB — `pnp_list()` (SetupAPI, свойства DEVPKEY: батарея
  BT `{104EA319…} 2`, подключено `{83DA6326…} 15`), тип — `_dev_kind`; USB без заряда — «подключено»; приёмник Logitech прячется,
  если видны устройства за ним. Гарнитуры Logitech со своим протоколом (G435 SE) заряд не отдают — только «подключено».
  Картинки: из G HUB (`thumbnail` устройства → файл в `%ProgramData%\LGHUB\depots\*\core_assets\thumbnails`, `device_image` копирует
  в `data/devimg/<sha1>.png`, `/api/devimg/<sha1>.png`), свои — `opt.imgs {имя устройства: https-ссылка | /api/pic/<key>}`
  (настройщик: `devImgsPicker`, «найти» → `{t:'imgsearch', q}` — поиск картинок Google в браузере; автопоиска нет — у поисковиков
  нет открытого API, а DuckDuckGo/Bing без браузера отвечают защитой от ботов). Программа пишет последний список в `data/devices.json`
  (`/api/devices`; `{t:'devices'}` — опросить сейчас); предпросмотр «Устройств» в настройщике — с настоящими устройствами (`ctx.devs`).
- **Панель задач без Windhawk** (`taskbar/`, опытно, по умолчанию выкл): программа загружает свою `dwtaskbar.dll` в
  `explorer.exe` штатным XAML Diagnostics (`InitializeXamlDiagnosticsEx` из `Windows.UI.Xaml.dll` — им же пользуется VS;
  имя подключения ровно `VisualDiagConnection1`, 3-й арг NULL, 4-й — полный путь к DLL, `CoInitialize` заранее, одно
  подключение на запуск Проводника). DLL (`dwtaskbar.cpp`, C++/WinRT, собирается llvm-mingw через `taskbar/build_tap.py`;
  компилятор — `~/tools/llvm-mingw` или `DW_LLVM`, нет — `build.py` берёт готовую `taskbar/build/dwtaskbar.dll` или собирает без
  модуля) реализует `IObjectWithSite`+`IVisualTreeServiceCallback2`, в `SetSite` берёт `IXamlDiagnostics` и
  `AdviseVisualTreeChange` (из отдельного потока — иначе ждёт UI-поток), получает дерево панели (`Taskbar.TaskbarFrame`,
  `Taskbar.TaskbarBackground`, `Taskbar.TaskListButton`, `SystemTray.*`, часы `#TimeInnerTextBlock`…) и меняет свойства
  (проверено на Opacity). Этап 1 — только надёжная загрузка и подключение (лог `%TEMP%\dwtaskbar.log`); перекраска и свои
  элементы — дальше. Программа: `taskbar_dll_src`, `explorer_pid`, `inject_taskbar`, `App.watch_taskbar` (раз в 4 с: включено
  `state["taskbar"]` и Проводник сменил pid → `taskbar_load` в фоновом потоке; >4 загрузок за 90 с → `state["taskbar_crash"]`,
  сам выключается), `set_taskbar`; копия DLL со своим sha-именем в `%APPDATA%\DeskWidgets\taskbar`. Включение — в трее
  «Панель задач (опытно)». `build.py` вшивает DLL (`--add-data … taskbar`). Выключение полностью снимает модуль лишь после
  перезапуска Проводника (`DllCanUnloadNow` = S_FALSE — объекты живут в Проводнике).
  - **Движок стилей (этап 2):** DLL читает `%APPDATA%\DeskWidgets\taskbar\style.txt` (пишет программа — `TASKBAR_STYLE` +
    `write_taskbar_style`, не затирает ручные правки) и перечитывает по изменению файла (таймер 0,4 с на UI-потоке). Правило —
    `селектор свойство=значение …`; селектор — цепочка `Тип#Имя>Тип#Имя` (последний сегмент — сам элемент, раньше — предки по
    прямой линии, как `>` в Windhawk; тип совпадает по хвосту: `Grid` ↔ `Windows.UI.Xaml.Controls.Grid`), несколько селекторов
    через запятую. Свойства: background/fill/stroke/foreground/borderbrush (цвет), cornerRadius/margin/padding/borderthickness
    (число или `l,t,r,b`), width(`auto`|число)/minwidth/height/maxheight, halign/valign, visibility, opacity, radiusx/radiusy.
    `Watcher` хранит дерево (`live`: handle→{type,name,parent}), сопоставляет цепочку по родителям, применяет на Add и `RefreshAll`.
  - **Вид «островами»** (упрощённый DockLike из мода Windhawk; исходная тема — `windhawk/taskbar-styler-theme.yaml`): ключ —
    центровать **сам `Taskbar.TaskbarFrame`** (`width=auto` + `halign=center`) — док сжимается по содержимому и центрируется,
    не ломая раскладку (сдвигать/растягивать репитер или трей нельзя — трей наезжает на центр). Родной фон прячется
    (`#BackgroundFill`/`#BackgroundStroke` collapsed), остров центра — на `…TaskbarBackground>Grid` (bg/скругление/рамка),
    трей-остров — на `#SystemTrayFrameGrid`, кнопки — `TaskListButtonPanel>Border#BackgroundElement cornerRadius`. Полную
    математику центровки DockLike (живые замеры `DockOffset`/`TrayGap`) не воспроизводил — на этой сборке хватило простого
    центрирования. Цвета как в прежней теме (#F20C0C0C, рамка #FF3A3A3A). Красные точки-индикаторы, шрифт Departure и логотип
    Пуска. Состояния (`@`) и атрибутные фильтры (`[...]`) в селекторах отбрасываются. Наведение/нажатие — свойства
    `hover=#цвет`, `press=#цвет` (вешаются обработчики указателя, один раз на элемент); картинка фона — `bgimage=путь`,
    `bgimagehover=путь` (ImageBrush Uniform, `file:///`, пробелы в пути → `%20`). Логотип Пуска — картинки
    `start.png`/`start-hover.png` (рисует `_start_png`/`write_start_assets`, как `windhawk/make_assets`, без красной-активной),
    вешаются на `#BackgroundElement` кнопки `#LaunchListButton`, штатный `AnimatedVisualPlayer#Icon` прячется. Шрифт
    Departure Mono ставится per-user (`install_departure_font`: копия в `%LOCALAPPDATA%\Microsoft\Windows\Fonts` + HKCU +
    WM_FONTCHANGE), иначе Consolas. Красные точки-индикаторы не делаем (пожелание пользователя).
- **Микшер** (`mixer`): Core Audio через ctypes-vtable (`Audio`, свой STA-поток): общая громкость + сессии по программам (ключ — путь exe
  в нижнем регистре, `system`), пики; значки программ — блобами `{t:'art'}` (`send_blobs`, `ww.blobs`). Страница → `{t:'audio', key, v?, mute?}`.
- **Переключатели** (`toggles`): `{t:'qs', a, v}` → `App.quick`: mute/vol, тема (реестр + WM_SETTINGCHANGE), питание (оверлеи Win11
  `_POWER_MODES`), значки стола (WM_COMMAND 0x7402), блокировка, скриншот, корзина, диспетчер, параметры. Состояние — `sys.qs`.
  Wi-Fi/«не беспокоить»/ночной свет — нет (нужны права или недокументированные API).
- **Курсы** (`rates`): из страницы — open.er-api.com (валюты, база USD, вчерашние курсы — в localStorage `dw_fx_days` для изменения
  за сутки), CoinGecko (крипта `CRYPTO`, 24h, график 7 дней), Frankfurter (график валют ЕЦБ `ECB`); кэш `cachedJson`.
- **Игровой режим**: `watch_game` раз в 2 с — `fullscreen_app()` (QUNS 3 или окно на весь монитор); виджетам `{t:'sleep', on}`
  (страница уничтожает карточку), опросы останавливаются; `cfg.game_mode` (по умолчанию вкл), в настройщике `{t:'gaming'}`.
- **Конфиги** (раздел «Конфиги», `#p-cfgs`): несколько своих наборов виджетов. Сервер — таблица `profiles` и `/api/profiles`
  (GET список с мини-картой `boxes`, POST `{name, cfg | from:'current'|'empty'}`, GET/PUT/DELETE `/<id>`, POST `/<id>/apply`,
  `/<id>/save`); в конфиге — `PROFILE_KEYS` (skin, default_style, unit, accent, follow_system, version) + widgets; на столе —
  `cfg.profile`. `profile_apply` сначала сохраняет стол в активный конфиг (или в новый «Мой стол»). `pics_gc` не трогает фото
  сохранённых конфигов. Поделиться: **код** `DW1-` + base64url(deflate-raw JSON) — без фото и текста заметок; **файл**
  `deskwidgets-config` v2 — с фото (data URL) и localStorage виджетов (`store` по id; при импорте id новые). Старые файлы
  `deskwidgets-layout` тоже читаются. Импорт: на стол / в список / добавить к столу. В трее (≥2 конфигов) — переключение
  (`App.profiles` обновляется по `/api/rev`, `switch_profile`). Окна вопросов — свои (`ask`), не prompt/confirm.
- **Будильник** (`alarm`): `opt.alarms [{id, t, days 0..6 (пн…вс; пусто — каждый день), on, label}]`, `sound`, `snooze`.
  Звонит программа (`watch_alarms` раз в секунду, работает и в игровом режиме): `AlarmPopup` — topmost без фокуса,
  звук `alarm_wav` (WAV рисуется кодом, `winsound` по кругу), «Стоп» / «Отложить» (`App.snoozes`), сам замолкает через 5 мин.
  Вкл/выкл на виджете → `{t:'opt', id, o:{alarms}}` → PATCH `/api/widget/<id>` (`opt` сливается) → окну `{t:'config'}`.
- **Живой фон** (`ambient`): холст на всю карточку, 24 к/с, эффекты `AMB` (matrix, rain, stars, snow, life, plasma, fire), цвета темы.
- **Лимиты ИИ** (`ai`): `/api/ai` → `pcdata.ai_usage()` (вне блокировки базы). Codex — последний `rate_limits` из
  `~/.codex/sessions/**/rollout-*.jsonl(.zst)` (zstd — `compression.zstd`, Python 3.14+). Claude — точно через
  `api.anthropic.com/api/oauth/usage`, если есть `~/.claude/.credentials.json` (Claude Code CLI), иначе оценка по журналам
  `~/.claude/projects/**/*.jsonl` (токены без чтения кэша в 5-часовом окне от часа первого ответа; полоса — от пика за 8 дней).
- **Игры Steam** (`games`): `pcdata.steam_games()` — реестр `SteamPath`, `libraryfolders.vdf`, `appmanifest_*.acf`,
  наиграно/последний запуск из `userdata/*/config/localconfig.vdf`; картинки `/api/gameimg/<id>/<cover|header|hero|logo|icon>`
  прямо из `appcache/librarycache`. Запуск: `{t:'game', id}` → `App.launch_game` (только установленные) → `steam://rungameid/`.
- **Журнал**: `install_log` — `%APPDATA%\DeskWidgets\log.txt` (512 КБ, потом log.1.txt), stderr/исключения/ошибки страниц `{t:'err'}`;
  в «Настройках» — показать/копировать/открыть и «отправить» (`report_url` — issue на GitHub, путь пользователя скрыт `private`).
- **Несколько мониторов**: `w.mon` (id монитора `\\.\DISPLAYn`; нет или такого монитора нет — основной). `monitors()` — основной первым, номер
  `n` для людей; `desk_info.mons` с сеткой каждого; `rects` раскладывает по мониторам. Редактор стола открывается на мониторе под
  курсором (`mon_desk` — координаты как будто монитор единственный), кнопки мониторов → `{t:'mon', id}`, «⇄» на виджете — на
  следующий монитор; в настройщике — карточка «// монитор» (`state.mons`).

- **Память**: значки (оболочка Windows: «Папка» `scan_apps`, микшер `Audio.icon_later`) — только в подпроцессе
  `run_helper` → `DeskWidgets.exe --helper <out.json> apps|путь…` (`helper_main`; её библиотеки держат ~45 МБ навсегда).
  `--process-per-site` — все страницы в одном рендерере (было по процессу на виджет). Окно программы в трее дольше
  минуты закрывается целиком (`SettingsWindow.unload`), из трея создаётся заново. `trim_memory` (SetProcessWorkingSetSize)
  через 30 с после старта и раз в 5 мин. Итог: программа ~45 МБ private / ~20 МБ в диспетчере (было ~100/87),
  браузер 6 процессов ~320 МБ (было 15 и ~700).

## Сообщения оболочка ↔ страница (`chrome.webview`, только `w.html`)
Страница → `{t:'ready'}`, `{t:'menu'}`, `{t:'text',id,v}`, `{t:'launch',id}` (значок в «Папке»; программа запускает,
только если id есть в `opt.apps` какой-то папки, а `xxx://` — ещё и в списке приложений ПК), `{t:'alive',ok}` (раз в 10 с — для сторожа); оболочка → `{t:'cfg',w,skin,gap}`,
`{t:'sys',d:{up,secs,ac,sys:[{k,v,w}],media}}` (видам из `SYS_KINDS`: system/uptime/battery/player/net/gpu/mixer/toggles), `{t:'art',id,src}`; страница → ещё `{t:'media',a}`. На `ready` оболочка повторяет последнее сообщение (иначе первое теряется).

## Сетка и «магнит»
Сетка своя, на весь экран (не значки рабочего стола, с версии конфига 7): квадратные ячейки `cfg.unit` логических px
(по умолчанию 80, 40…200, ползунок «Ячейка сетки» в «Общих»), по центру рабочей области — `DW.gridOf(D, unit)` /
`own_grid(work, scale, unit)`, менять обе. `gx/gy/size` — в этих ячейках, `gap = max(4, int(u*0.07))`.
`DW.layout` / `layout()` (формула для `cw×ch`, при своей сетке `cw = ch = u`) — соседние виджеты «магнитятся».
Перевод старых конфигов — только в программе (`App.fix_cells`): версия 6 (ячейки значков, `icon_grid`) — в
ближайшую ячейку к прежнему месту, `unit` = прежняя ячейка; < 6 — `cfg.cell`. «Фото» — любой размер 1×1…9×9
(в настройщике — выбор сеткой `.szgrid`).

## Правила и подводные камни
- Только стандартная библиотека (и на сервере, и в оболочке). Без зависимостей без явной просьбы.
- Оформление — ASCII/терминальное, как окно cmd: мелкий моноширинный текст (12 px, `--cmd` Cascadia Mono), прямые углы,
  рамки линиями, выделение инверсией (тема по умолчанию `midnight` = «CMD», чёрный/серый). Блок «стиль окна cmd» в конце
  `app.css`. Пользователь НЕ хочет стиль Telegram/Discord (откатан).
- Окна виджетов: владелец — `Progman` (`pin_to_desktop`, GWLP_HWNDPARENT), потом HWND_BOTTOM. Без владельца в
  Windows 11 (сборка 26300) окно уходит ПОД рабочий стол и виджеты не видны, хотя окна есть.
- Прозрачность окон: фон окна чёрный + `dwm_transparent` (DwmExtendFrameIntoClientArea −1: чёрное прозрачно, без рамки/
  тени/скругления), WebView2 с прозрачным фоном (`put_DefaultBackgroundColor` A=0) → настоящая полупрозрачность.
  **Не возвращать `-transparentcolor`**: с цветом-ключом Windows считает окно пустым для мыши — нажатия и наведение
  уходили сквозь виджеты на рабочий стол (папка не запускала приложения). `no_activate` — WS_EX_NOACTIVATE (кроме
  заметок). ~60 МБ памяти на окно-браузер.
- Оболочка DPI-aware; из фоновых потоков не трогать Tk (сетевые запросы — поток + очередь, `pump`).
- **Из обработчиков событий WebView2 (`_Handler` → `_msg/_nav/_crash`) нельзя вызывать Tk** (даже `after`): они
  приходят посреди цикла Tk, tkinter теряет состояние потока и Python падает целиком (`PyEval_RestoreThread … GIL
  is released`) — пропадают все виджеты. Только `WebView.later(fn, delay)` → выполняет `App.pump` (раз в 100 мс).
- Сторож `watch_health` (раз в 5 с): окно уничтожено (перезапуск Проводника) / браузер не создался или упал
  (`ProcessFailed`) / страница не загрузилась / нет `alive` дольше 45 с → `recreate` (пауза растёт с `attempt`);
  смена владельца Progman → `repin`; браузер внутри окна скрыт (`Chrome_WidgetWin_0` невидим — окно виджета есть, а
  на столе пусто; так было после переноса виджетов) → `WebView.unhide()` (put_IsVisible false→true + SW_SHOWNA).
  То же у окна программы (`SettingsWindow.unhide`: через 1,5/4/8 с после создания, при показе и в сторожe) — иначе
  после запуска окно бывало пустым: шапка пересоздаёт окно, и браузер внутри оставался скрытым.
  Плюс `--disable-features=CalculateNativeWinOcclusion` (WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS) — Chromium прячет
  окна, которые считает перекрытыми, а виджеты лежат под всеми окнами. Браузер упал целиком → `WebEnv.reset()` + `rebuild()` (`on_crash`).
- Старт (`App.start`) ждёт, пока Проводник создаст рабочий стол (до 2 мин) — при автозапуске иначе окна без
  владельца уходят под стол. Автозапуск включён по умолчанию, выключение в меню запоминается (`autostart_off`).
  401 от сайта — выход только после 3 подряд, и виджеты остаются на столе (`logout(keep=True)`).
- Тесты оболочки не должны трогать настоящий `%APPDATA%\DeskWidgets`: подменять `CFG_DIR` и пути,
  `autostart_set` и `webbrowser.open`; локальный сервер `python app.py` (тестовый аккаунт tester/test1234 в
  локальной `data/`). `App()` напрямую (без `main()`) обходит мьютекс. Тесты короткие (пользователь может играть).
- `data/` и `*.exe` в git не коммитить (`.gitignore`).
