# DESK WIDGETS

Виджеты рабочего стола Windows в стиле телефона (часы, погода, система, календарь, заметки, сайт).
Всё рисует сайт; программа на ПК — тонкая оболочка, которая ставит окна на сетку рабочего стола
и показывает в них страницы сайта через WebView2 (движок Edge, уже есть в Windows 10/11).

## Сайт (хостинг Wispbyte)

- Запуск: `python app.py` — только стандартная библиотека, зависимостей нет.
- Порт: `SERVER_PORT` (Wispbyte/Pterodactyl), иначе `PORT`, иначе 8080.
- Данные — `data/deskwidgets.sqlite` (аккаунты, настройки виджетов). В git не попадают.

Подключение на Wispbyte (сервер с Python):

1. Startup → **Git Repo Address**: `https://github.com/junkeezxxx/deskwidgets`
2. **Install Branch**: `main`
3. Репозиторий приватный → **Git Username** = `junkeezxxx`, **Git Access Token** = токен GitHub
   (Settings → Developer settings → Personal access tokens, право `repo` / Contents: Read).
4. **App py file**: `app.py`, **Auto Update**: включить (подтягивает изменения при перезапуске).
5. Перезапустить сервер. В консоли должно появиться `DeskWidgets: http://0.0.0.0:<порт>`.

Страницы:

| Адрес | Что это |
|---|---|
| `/` | настройщик (вход/регистрация, виджеты, общие настройки) |
| `/edit.html` | режим редактирования (на ПК — поверх рабочего стола) |
| `/w.html` | один виджет (открывает программа на ПК) |
| `/api/...` | `register`, `login`, `logout`, `me`, `rev`, `config` (GET/PUT), `widget/<id>` (PATCH), `password`, `health` |

## Программа для ПК

- Исходник: `desktop/deskwidgets.py` (стандартная библиотека + ctypes).
- Сборка exe: `python build.py --site https://адрес-сайта` (нужен PyInstaller:
  `python -m pip install --user pyinstaller`). Без `--site` берётся `DEFAULT_SITE` из исходника.
- Адрес можно сменить и без пересборки: `DeskWidgets.exe --site https://адрес` (запоминается в
  `%APPDATA%\DeskWidgets\shell.json`).

Оболочка передаёт страницам данные ПК (процессор, память, диск, батарея, аптайм) и сетку значков
рабочего стола, проверяет изменения настроек раз в 3 секунды и запоминает последний конфиг, чтобы окна появлялись сразу при запуске.

## Локально

```
python app.py                 # сайт на http://localhost:8080
python desktop/deskwidgets.py --site http://localhost:8080  # программа с локальным сайтом
```
