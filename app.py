# -*- coding: utf-8 -*-
"""
DeskWidgets — сайт: виджеты рабочего стола, их настройщик и режим редактирования.

Запуск:  python app.py          (порт — SERVER_PORT на Wispbyte/Pterodactyl, иначе PORT, иначе 8080)
Только стандартная библиотека. Данные (аккаунты, настройки) — SQLite в data/ рядом с app.py (не в git).

Программа для ПК (desktop/deskwidgets.py → DeskWidgets.exe) — только показывает виджеты: ставит окна на сетку
значков рабочего стола, открывает в них /w.html и передаёт данные ПК (процессор, память, батарея).
Настройка и режим редактирования — только здесь, на сайте. ПК подключается к аккаунту кодом (/api/link/…),
присылает сетку значков, а по просьбе редактора — снимок значков и обои (/api/desk…).
"""
import base64
import hashlib
import hmac
import json
import mimetypes
import os
import secrets
import sqlite3
import sys
import threading
import time
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from urllib.parse import urlparse

import pcdata      # данные ПК для виджетов: игры Steam, лимиты Claude/Codex (только в программе на ПК)

ROOT = os.path.dirname(os.path.abspath(__file__))
STATIC = os.path.join(ROOT, "static")
DATA = os.path.join(ROOT, "data")
DB_PATH = os.path.join(DATA, "deskwidgets.sqlite")
COOKIE = "dw_s"
SESSION_DAYS = 365
MAX_BODY = 2 * 1024 * 1024
MAX_FILE = 24 * 1024 * 1024          # снимок значков / обои
DESK = os.path.join(DATA, "desk")
APPICONS = os.path.join(DATA, "appicons")   # значки приложений ПК (файл = sha1 картинки, общий для всех)
PICS = os.path.join(DATA, "pics")           # фото для виджета «Фото» (файл = случайный ключ)
MAX_PIC = 8 * 1024 * 1024
LINK_TTL = 15 * 60
CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"

_lock = threading.Lock()
LOCAL = None      # программа на ПК подняла сайт у себя (serve_local): один пользователь, вход не нужен


def db():
    os.makedirs(DATA, exist_ok=True)
    c = sqlite3.connect(DB_PATH, timeout=10)
    c.row_factory = sqlite3.Row
    return c


def init_db():
    with db() as c:
        c.executescript("""
        CREATE TABLE IF NOT EXISTS users(
            id INTEGER PRIMARY KEY AUTOINCREMENT, login TEXT UNIQUE NOT NULL COLLATE NOCASE,
            salt TEXT NOT NULL, hash TEXT NOT NULL, created REAL NOT NULL);
        CREATE TABLE IF NOT EXISTS sessions(
            token TEXT PRIMARY KEY, user_id INTEGER NOT NULL, created REAL NOT NULL, seen REAL NOT NULL);
        CREATE TABLE IF NOT EXISTS configs(
            user_id INTEGER PRIMARY KEY, cfg TEXT NOT NULL, rev INTEGER NOT NULL, updated REAL NOT NULL);
        CREATE TABLE IF NOT EXISTS links(
            code TEXT PRIMARY KEY, token TEXT, login TEXT, created REAL NOT NULL);
        CREATE TABLE IF NOT EXISTS desks(
            user_id INTEGER PRIMARY KEY, info TEXT, req INTEGER NOT NULL DEFAULT 0);
        CREATE TABLE IF NOT EXISTS pics(
            key TEXT PRIMARY KEY, user_id INTEGER NOT NULL, created REAL NOT NULL);
        CREATE TABLE IF NOT EXISTS profiles(
            id TEXT PRIMARY KEY, user_id INTEGER NOT NULL, name TEXT NOT NULL, cfg TEXT NOT NULL,
            created REAL NOT NULL, updated REAL NOT NULL);
        """)
        try:     # ключ ссылки на обои (для «жидкого стекла» в окнах программы — там нет cookie входа)
            c.execute("ALTER TABLE desks ADD COLUMN wkey TEXT")
        except sqlite3.OperationalError:
            pass


def pw_hash(password, salt):
    return hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), bytes.fromhex(salt), 200_000).hex()


def new_session(c, uid):
    tok = secrets.token_urlsafe(32)
    now = time.time()
    c.execute("INSERT INTO sessions(token,user_id,created,seen) VALUES(?,?,?,?)", (tok, uid, now, now))
    return tok


def desk(c, uid):
    r = c.execute("SELECT info, req FROM desks WHERE user_id=?", (uid,)).fetchone()
    return (json.loads(r["info"]) if r and r["info"] else None), (r["req"] if r else 0)


PNG_MAGIC = bytes([0x89]) + b"PNG"


def is_sha(s):
    return isinstance(s, str) and len(s) == 40 and all(ch in "0123456789abcdef" for ch in s)


def sniff(data):
    for magic, t in ((b"\x89PNG", "image/png"), (b"\xff\xd8", "image/jpeg"), (b"GIF8", "image/gif"),
                     (b"BM", "image/bmp"), (b"RIFF", "image/webp")):
        if data.startswith(magic):
            return t
    return "application/octet-stream"


def pics_gc(c, uid, cfg):
    """Удалить фото пользователя, на которые больше не ссылается ни один виджет (кроме совсем свежих —
    их могли загрузить, а конфиг ещё не сохранить)."""
    text = json.dumps(cfg, ensure_ascii=False) + "".join(
        r["cfg"] for r in c.execute("SELECT cfg FROM profiles WHERE user_id=?", (uid,)))   # и фото сохранённых конфигов
    for r in c.execute("SELECT key FROM pics WHERE user_id=? AND created<?", (uid, time.time() - 600)).fetchall():
        if r["key"] not in text:
            c.execute("DELETE FROM pics WHERE key=?", (r["key"],))
            try:
                os.remove(os.path.join(PICS, r["key"]))
            except OSError:
                pass


def get_config(c, uid):
    r = c.execute("SELECT cfg, rev FROM configs WHERE user_id=?", (uid,)).fetchone()
    return (json.loads(r["cfg"]), r["rev"]) if r else (None, 0)


def put_config(c, uid, cfg):
    _, rev = get_config(c, uid)
    rev += 1
    c.execute("INSERT INTO configs(user_id,cfg,rev,updated) VALUES(?,?,?,?) "
              "ON CONFLICT(user_id) DO UPDATE SET cfg=excluded.cfg, rev=excluded.rev, updated=excluded.updated",
              (uid, json.dumps(cfg, ensure_ascii=False), rev, time.time()))
    return rev


# --- конфиги (наборы виджетов): у каждого свои виджеты, стиль, сетка и акцент; на столе — один из них (cfg.profile)
PROFILE_KEYS = ("skin", "default_style", "unit", "grid_snap", "accent", "follow_system", "version")


def layout_of(cfg):
    out = {k: cfg[k] for k in PROFILE_KEYS if k in cfg}
    out["widgets"] = cfg.get("widgets") or []
    return out


def profile_list(c, uid, cur=None):
    """Список конфигов с мини-картой (где стоят виджеты); активный — как сейчас на столе."""
    out = []
    for r in c.execute("SELECT id, name, cfg, created, updated FROM profiles WHERE user_id=? ORDER BY created", (uid,)):
        p = cur if cur and cur.get("profile") == r["id"] else json.loads(r["cfg"])
        ws = p.get("widgets") or []
        boxes = [[w.get("gx", 0), w.get("gy", 0)] + list((w.get("size") or [1, 1])[:2]) for w in ws if "gx" in w]
        out.append({"id": r["id"], "name": r["name"], "created": r["created"], "updated": r["updated"],
                    "n": len(ws), "skin": p.get("skin") or "", "boxes": boxes[:60]})
    return out


def profile_save(c, uid, pid, name=None, cfg=None):
    now = time.time()
    if c.execute("SELECT 1 FROM profiles WHERE id=? AND user_id=?", (pid, uid)).fetchone():
        if name is not None:
            c.execute("UPDATE profiles SET name=?, updated=? WHERE id=?", (name, now, pid))
        if cfg is not None:
            c.execute("UPDATE profiles SET cfg=?, updated=? WHERE id=?", (json.dumps(layout_of(cfg), ensure_ascii=False), now, pid))
        return pid
    c.execute("INSERT INTO profiles(id,user_id,name,cfg,created,updated) VALUES(?,?,?,?,?,?)",
              (pid, uid, name or "Конфиг", json.dumps(layout_of(cfg or {}), ensure_ascii=False), now, now))
    return pid


def profile_apply(c, uid, pid):
    """Поставить конфиг на стол. Нынешний стол сначала сохраняется в свой конфиг (или в новый «Мой стол»)."""
    r = c.execute("SELECT cfg FROM profiles WHERE id=? AND user_id=?", (pid, uid)).fetchone()
    if not r:
        return None
    cfg, _ = get_config(c, uid)
    cfg = cfg or {"widgets": []}
    act = cfg.get("profile")
    if act != pid:
        if act and c.execute("SELECT 1 FROM profiles WHERE id=? AND user_id=?", (act, uid)).fetchone():
            profile_save(c, uid, act, cfg=cfg)
        elif cfg.get("widgets"):
            profile_save(c, uid, secrets.token_hex(4), "Мой стол", cfg)
    new = json.loads(r["cfg"])
    for k in PROFILE_KEYS:
        if k in new:
            cfg[k] = new[k]
        elif k in ("accent", "follow_system"):
            cfg.pop(k, None)
    cfg["widgets"] = new.get("widgets") or []
    cfg["profile"] = pid
    return cfg, put_config(c, uid, cfg)


class Handler(BaseHTTPRequestHandler):
    server_version = "DeskWidgets/1.0"
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt, *args):
        if LOCAL or not sys.stderr:      # в программе без консоли sys.stderr = None — запись уронила бы ответ
            return
        if "/api/rev" not in (args[0] if args else ""):
            sys.stderr.write("%s %s\n" % (self.address_string(), fmt % args))

    # --- ответы
    def send(self, code, body=b"", ctype="application/json; charset=utf-8", headers=None):
        if isinstance(body, (dict, list)):
            body = json.dumps(body, ensure_ascii=False).encode("utf-8")
        elif isinstance(body, str):
            body = body.encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        for k, v in (headers or {}).items():
            self.send_header(k, v)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def err(self, code, text):
        self.send(code, {"error": text})

    def body(self):
        n = int(self.headers.get("Content-Length") or 0)
        if n > MAX_BODY:
            raise ValueError("слишком большой запрос")
        raw = self.rfile.read(n) if n else b"{}"
        return json.loads(raw.decode("utf-8") or "{}")

    def raw(self):
        n = int(self.headers.get("Content-Length") or 0)
        if n > MAX_FILE:
            raise ValueError("слишком большой файл")
        return self.rfile.read(n) if n else b""

    def token(self):
        a = self.headers.get("Authorization", "")
        if a.startswith("Bearer "):
            return a[7:].strip()
        for part in (self.headers.get("Cookie") or "").split(";"):
            k, _, v = part.strip().partition("=")
            if k == COOKIE:
                return v
        return None

    def user(self, c):
        if LOCAL:
            return LOCAL
        tok = self.token()
        if not tok:
            return None
        r = c.execute("SELECT u.id, u.login FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=?",
                      (tok,)).fetchone()
        if r:
            c.execute("UPDATE sessions SET seen=? WHERE token=?", (time.time(), tok))
        return r

    def cookie(self, tok, max_age=SESSION_DAYS * 86400):
        secure = "; Secure" if self.headers.get("X-Forwarded-Proto") == "https" else ""
        return {"Set-Cookie": f"{COOKIE}={tok}; Path=/; Max-Age={max_age}; HttpOnly; SameSite=Lax{secure}"}

    # --- маршруты
    def do_HEAD(self):
        self.do_GET()

    def foreign(self):
        """Локальный режим: отвечать только своим страницам (адрес 127.0.0.1/localhost) — защита от чужих сайтов
        в браузере, которые подменяют DNS на 127.0.0.1."""
        if not LOCAL:
            return False
        host = (self.headers.get("Host") or "").rsplit(":", 1)[0]
        origin = self.headers.get("Origin")
        if host in ("127.0.0.1", "localhost") and (not origin or urlparse(origin).hostname in ("127.0.0.1", "localhost")):
            return False
        self.send(403, "forbidden", "text/plain; charset=utf-8")
        return True

    def do_GET(self):
        if self.foreign():
            return
        path = urlparse(self.path).path
        if path.startswith("/api/"):
            return self.api("GET", path)
        self.static(path)

    def do_POST(self):
        if self.foreign():
            return
        self.api("POST", urlparse(self.path).path)

    def do_PUT(self):
        if self.foreign():
            return
        self.api("PUT", urlparse(self.path).path)

    def do_PATCH(self):
        if self.foreign():
            return
        self.api("PATCH", urlparse(self.path).path)

    def do_DELETE(self):
        if self.foreign():
            return
        self.api("DELETE", urlparse(self.path).path)

    def static(self, path):
        if path in ("", "/"):
            path = "/index.html"
        full = os.path.normpath(os.path.join(STATIC, path.lstrip("/")))
        if not full.startswith(STATIC) or not os.path.isfile(full):
            return self.send(404, "not found", "text/plain; charset=utf-8")
        with open(full, "rb") as f:
            data = f.read()
        ctype = mimetypes.guess_type(full)[0] or "application/octet-stream"
        if ctype.startswith("text/") or ctype in ("application/javascript",):
            ctype += "; charset=utf-8"
        cache = "no-cache"   # файлы маленькие, а после обновления сайта виджеты должны сразу получить новое
        self.send(200, data, ctype, {"Cache-Control": cache})

    def api(self, method, path):
        if LOCAL and method == "GET" and path in ("/api/games", "/api/ai"):
            # данные ПК — без общей блокировки базы (чтение файлов и запрос лимитов могут идти секунды)
            try:
                if path == "/api/games":
                    return self.send(200, {"games": pcdata.steam_games(), "steam": bool(pcdata.steam_root())})
                return self.send(200, pcdata.ai_usage())
            except Exception as ex:
                print("api error:", repr(ex), file=sys.stderr)
                return self.err(500, "ошибка сервера")
        try:
            with _lock, db() as c:
                self.route(c, method, path)
        except (ValueError, json.JSONDecodeError) as ex:
            self.err(400, str(ex))
        except Exception as ex:  # сервер не должен падать из-за одного запроса
            print("api error:", repr(ex), file=sys.stderr)
            self.err(500, "ошибка сервера")

    def route(self, c, method, path):
        if path == "/api/health":
            return self.send(200, {"ok": True})
        if method == "POST" and path in ("/api/register", "/api/login"):
            b = self.body()
            login = str(b.get("login", "")).strip()
            pw = str(b.get("password", ""))
            if not (2 <= len(login) <= 40) or len(pw) < 4:
                return self.err(400, "логин от 2 символов, пароль от 4")
            if path == "/api/register":
                if c.execute("SELECT 1 FROM users WHERE login=?", (login,)).fetchone():
                    return self.err(409, "такой логин уже есть")
                salt = secrets.token_hex(16)
                cur = c.execute("INSERT INTO users(login,salt,hash,created) VALUES(?,?,?,?)",
                                (login, salt, pw_hash(pw, salt), time.time()))
                uid = cur.lastrowid
            else:
                r = c.execute("SELECT id, salt, hash FROM users WHERE login=?", (login,)).fetchone()
                if not r or not hmac.compare_digest(r["hash"], pw_hash(pw, r["salt"])):
                    time.sleep(0.4)
                    return self.err(401, "неверный логин или пароль")
                uid = r["id"]
            tok = new_session(c, uid)
            return self.send(200, {"login": login, "token": tok}, headers=self.cookie(tok))
        if path == "/api/link/new" and method == "POST":
            # программа на ПК просит код; человек подтверждает его на сайте, программа забирает вход
            c.execute("DELETE FROM links WHERE created<?", (time.time() - LINK_TTL,))
            code = "".join(secrets.choice(CODE_CHARS) for _ in range(6))
            c.execute("INSERT INTO links(code,created) VALUES(?,?)", (code, time.time()))
            return self.send(200, {"code": code, "ttl": LINK_TTL})
        if path.startswith("/api/wall/") and method in ("GET", "HEAD"):
            key = path.rsplit("/", 1)[1]
            r = c.execute("SELECT user_id FROM desks WHERE wkey=?", (key,)).fetchone() if len(key) > 10 else None
            fp = os.path.join(DESK, f"{r['user_id']}.wall") if r else None
            if not fp or not os.path.isfile(fp):
                return self.err(404, "нет обоев")
            with open(fp, "rb") as f:
                data = f.read()
            return self.send(200, data, sniff(data), {"Cache-Control": "max-age=86400"})
        if path.startswith("/api/pic/") and method in ("GET", "HEAD"):
            # фото виджета — без входа (окна программы на ПК без cookie), ключ случайный и длинный
            key = path.rsplit("/", 1)[1]
            fp = os.path.join(PICS, key)
            if len(key) < 20 or not key.replace("-", "").replace("_", "").isalnum() or not os.path.isfile(fp):
                return self.err(404, "нет фото")
            with open(fp, "rb") as f:
                data = f.read()
            return self.send(200, data, sniff(data), {"Cache-Control": "public, max-age=31536000, immutable"})
        if path.startswith("/api/appicon/") and method in ("GET", "HEAD"):
            # значок приложения для виджета «Папка» — без входа, имя = sha1 содержимого
            key = path.rsplit("/", 1)[1].removesuffix(".png")
            fp = os.path.join(APPICONS, key + ".png")
            if not is_sha(key) or not os.path.isfile(fp):
                return self.err(404, "нет значка")
            with open(fp, "rb") as f:
                data = f.read()
            return self.send(200, data, "image/png", {"Cache-Control": "public, max-age=31536000, immutable"})
        if path.startswith("/api/devimg/") and method in ("GET", "HEAD") and LOCAL:
            # картинка устройства (из G HUB) для виджета «Устройства»: data/devimg/<sha1>.png
            key = path.rsplit("/", 1)[1].removesuffix(".png")
            fp = os.path.join(DATA, "devimg", key + ".png")
            if not is_sha(key) or not os.path.isfile(fp):
                return self.err(404, "нет картинки")
            with open(fp, "rb") as f:
                data = f.read()
            return self.send(200, data, sniff(data), {"Cache-Control": "public, max-age=31536000, immutable"})
        if path == "/api/devices" and method == "GET" and LOCAL:
            # последние найденные устройства (пишет программа, пока опрашивает) — для выбора картинок в настройщике
            try:
                with open(os.path.join(DATA, "devices.json"), encoding="utf-8") as f:
                    return self.send(200, json.load(f))
            except (OSError, ValueError):
                return self.send(200, {"t": 0, "devs": []})
        if path.startswith("/api/gameimg/") and method in ("GET", "HEAD") and LOCAL:
            # картинки игр прямо из кэша Steam: /api/gameimg/<appid>/<cover|header|hero|logo|icon>
            parts = path.split("/")
            f = pcdata.steam_image(parts[3], parts[4]) if len(parts) == 5 else None
            if not f:
                return self.err(404, "нет картинки")
            with open(f, "rb") as fh:
                data = fh.read()
            return self.send(200, data, sniff(data) if not f.endswith(".svg") else "image/svg+xml",
                             {"Cache-Control": "max-age=3600"})
        if path.startswith("/api/link/") and method == "GET":
            code = path.rsplit("/", 1)[1].upper()
            r = c.execute("SELECT token, login, created FROM links WHERE code=?", (code,)).fetchone()
            if not r or r["created"] < time.time() - LINK_TTL:
                return self.err(404, "код устарел")
            if not r["token"]:
                return self.send(200, {"wait": True})
            c.execute("DELETE FROM links WHERE code=?", (code,))
            return self.send(200, {"token": r["token"], "login": r["login"]})
        u = self.user(c)
        if not u:
            return self.err(401, "нужно войти")
        if path == "/api/link/confirm" and method == "POST":
            code = str(self.body().get("code", "")).strip().upper().replace("-", "")
            r = c.execute("SELECT created, token FROM links WHERE code=?", (code,)).fetchone()
            if not r or r["created"] < time.time() - LINK_TTL or r["token"]:
                return self.err(404, "код не найден или устарел — запустите программу ещё раз")
            c.execute("UPDATE links SET token=?, login=? WHERE code=?", (new_session(c, u["id"]), u["login"], code))
            return self.send(200, {"ok": True})
        # окно настроек в программе на ПК (WebView2): программа передаёт свой вход странице (adopt → cookie),
        # а если ПК ещё не подключён — страница после входа выдаёт программе отдельный вход (apptoken)
        if path == "/api/adopt" and method == "POST":
            return self.send(200, {"login": u["login"]}, headers=self.cookie(self.token()))
        if path == "/api/apptoken" and method == "POST":
            return self.send(200, {"token": new_session(c, u["id"]), "login": u["login"]})
        if path.startswith("/api/desk"):
            return self.desk_api(c, u["id"], method, path)
        if path == "/api/logout" and method == "POST":
            c.execute("DELETE FROM sessions WHERE token=?", (self.token(),))
            return self.send(200, {"ok": True}, headers=self.cookie("", 0))
        if path == "/api/me":
            return self.send(200, {"login": u["login"], "token": self.token(), "local": bool(LOCAL)})
        if path == "/api/rev":
            return self.send(200, {"rev": get_config(c, u["id"])[1], "snap": desk(c, u["id"])[1]})
        if path == "/api/config":
            if method == "GET":
                cfg, rev = get_config(c, u["id"])
                return self.send(200, {"cfg": cfg, "rev": rev})
            if method == "PUT":
                b = self.body()
                cfg = b.get("cfg")
                if not isinstance(cfg, dict) or not isinstance(cfg.get("widgets"), list):
                    return self.err(400, "неверный конфиг")
                rev = put_config(c, u["id"], cfg)
                pics_gc(c, u["id"], cfg)
                return self.send(200, {"rev": rev})
        if path == "/api/pic" and method == "POST":
            n = int(self.headers.get("Content-Length") or 0)
            if n > MAX_PIC:
                return self.err(413, "фото больше 8 МБ")
            data = self.rfile.read(n) if n else b""
            if not data.startswith((b"\x89PNG", b"\xff\xd8", b"GIF8", b"RIFF")):
                return self.err(400, "это не картинка (нужен JPG, PNG, GIF или WEBP)")
            key = secrets.token_urlsafe(24)
            os.makedirs(PICS, exist_ok=True)
            with open(os.path.join(PICS, key), "wb") as f:
                f.write(data)
            c.execute("INSERT INTO pics(key,user_id,created) VALUES(?,?,?)", (key, u["id"], time.time()))
            return self.send(200, {"key": key})
        if path.startswith("/api/widget/") and method == "PATCH":
            # точечная правка одного виджета (текст заметок, место после редактирования) — без гонок
            wid = path.rsplit("/", 1)[1]
            b = self.body()
            cfg, _ = get_config(c, u["id"])
            if not cfg:
                return self.err(404, "нет конфига")
            for w in cfg["widgets"]:
                if w.get("id") == wid:
                    for k in ("text", "gx", "gy", "size"):
                        if k in b:
                            w[k] = b[k]
                    if isinstance(b.get("opt"), dict):     # будильник: включить/выключить прямо на виджете
                        w["opt"] = dict(w.get("opt") or {}, **b["opt"])
                    return self.send(200, {"rev": put_config(c, u["id"], cfg)})
            return self.err(404, "нет такого виджета")
        if path.startswith("/api/profiles"):
            return self.profiles_api(c, u["id"], method, path)
        if path == "/api/password" and method == "POST":
            b = self.body()
            r = c.execute("SELECT salt, hash FROM users WHERE id=?", (u["id"],)).fetchone()
            if not hmac.compare_digest(r["hash"], pw_hash(str(b.get("old", "")), r["salt"])):
                return self.err(401, "старый пароль неверный")
            new = str(b.get("new", ""))
            if len(new) < 4:
                return self.err(400, "пароль от 4 символов")
            salt = secrets.token_hex(16)
            c.execute("UPDATE users SET salt=?, hash=? WHERE id=?", (salt, pw_hash(new, salt), u["id"]))
            return self.send(200, {"ok": True})
        self.err(404, "нет такого метода")

    def profiles_api(self, c, uid, method, path):
        """Конфиги: GET — список, POST {name, cfg | from:'current'|'empty'} — новый, GET/PUT/DELETE /<id>,
        POST /<id>/apply — поставить на стол, POST /<id>/save — записать в него то, что сейчас на столе."""
        parts = path.split("/")[3:]
        cur, _ = get_config(c, uid)
        cur = cur or {"widgets": []}
        if not parts:
            if method == "GET":
                return self.send(200, {"list": profile_list(c, uid, cur), "active": cur.get("profile")})
            if method == "POST":
                b = self.body()
                name = str(b.get("name") or "Конфиг").strip()[:60] or "Конфиг"
                cfg = b.get("cfg")
                if b.get("from") == "current":
                    cfg = cur
                elif b.get("from") == "empty":
                    cfg = {k: cur[k] for k in PROFILE_KEYS if k in cur}
                    cfg["widgets"] = []
                if not isinstance(cfg, dict) or not isinstance(cfg.get("widgets"), list):
                    return self.err(400, "неверный конфиг")
                pid = profile_save(c, uid, secrets.token_hex(4), name, cfg)
                if b.get("from") == "current" and not cur.get("profile"):
                    cur["profile"] = pid         # стол и есть этот конфиг
                    put_config(c, uid, cur)
                return self.send(200, {"id": pid})
        pid = parts[0]
        row = c.execute("SELECT name, cfg FROM profiles WHERE id=? AND user_id=?", (pid, uid)).fetchone()
        if not row:
            return self.err(404, "нет такого конфига")
        if len(parts) == 1:
            if method == "GET":
                cfg = cur if cur.get("profile") == pid else json.loads(row["cfg"])   # активный — как сейчас на столе
                return self.send(200, {"id": pid, "name": row["name"], "cfg": layout_of(cfg)})
            if method == "PUT":
                b = self.body()
                name = str(b["name"]).strip()[:60] if b.get("name") else None
                cfg = b.get("cfg") if isinstance(b.get("cfg"), dict) else None
                profile_save(c, uid, pid, name, cfg)
                return self.send(200, {"ok": True})
            if method == "DELETE":
                c.execute("DELETE FROM profiles WHERE id=?", (pid,))
                if cur.get("profile") == pid:
                    cur.pop("profile", None)
                    put_config(c, uid, cur)
                pics_gc(c, uid, cur)
                return self.send(200, {"ok": True})
        if parts[1:] == ["apply"] and method == "POST":
            cfg, rev = profile_apply(c, uid, pid)
            pics_gc(c, uid, cfg)
            return self.send(200, {"cfg": cfg, "rev": rev})
        if parts[1:] == ["save"] and method == "POST":
            profile_save(c, uid, pid, cfg=cur)
            return self.send(200, {"ok": True})
        return self.err(404, "нет такого метода")

    def desk_api(self, c, uid, method, path):
        """Рабочий стол ПК: сетка значков и экран (info), снимок значков и обои — для редактора на сайте."""
        files = {"/api/desk/icons": "icons", "/api/desk/wall": "wall"}
        if path in files:
            fp = os.path.join(DESK, f"{uid}.{files[path]}")
            if method == "PUT":
                data = self.raw()
                os.makedirs(DESK, exist_ok=True)
                with open(fp + ".tmp", "wb") as f:
                    f.write(data)
                os.replace(fp + ".tmp", fp)
                if files[path] == "wall":
                    c.execute("INSERT INTO desks(user_id,req) VALUES(?,0) ON CONFLICT(user_id) DO NOTHING", (uid,))
                    r = c.execute("SELECT wkey FROM desks WHERE user_id=?", (uid,)).fetchone()
                    key = r["wkey"] or secrets.token_urlsafe(18)
                    c.execute("UPDATE desks SET wkey=? WHERE user_id=?", (key, uid))
                    return self.send(200, {"ok": True, "key": key})
                return self.send(200, {"ok": True})
            if not os.path.isfile(fp):
                return self.err(404, "нет снимка")
            with open(fp, "rb") as f:
                data = f.read()
            return self.send(200, data, sniff(data), {"Cache-Control": "no-cache"})
        if path == "/api/desk/apps":
            # список приложений ПК (присылает программа) — для выбора в виджет «Папка»
            fp = os.path.join(DESK, f"{uid}.apps.json")
            if method == "PUT":
                apps = []
                for a in (self.body().get("apps") or [])[:3000]:
                    if not isinstance(a, dict) or not isinstance(a.get("id"), str) or not isinstance(a.get("name"), str):
                        continue
                    item = {"id": a["id"][:1000], "name": a["name"][:200]}
                    if is_sha(a.get("ic")):
                        item["ic"] = a["ic"]
                    apps.append(item)
                os.makedirs(DESK, exist_ok=True)
                with open(fp + ".tmp", "w", encoding="utf-8") as f:
                    json.dump({"apps": apps, "at": time.time()}, f, ensure_ascii=False)
                os.replace(fp + ".tmp", fp)
                need = sorted({a["ic"] for a in apps if "ic" in a
                               and not os.path.isfile(os.path.join(APPICONS, a["ic"] + ".png"))})
                return self.send(200, {"ok": True, "need": need})
            if not os.path.isfile(fp):
                return self.send(200, {"apps": [], "at": 0})
            with open(fp, encoding="utf-8") as f:
                return self.send(200, json.load(f))
        if path == "/api/desk/appicons" and method == "PUT":
            os.makedirs(APPICONS, exist_ok=True)
            n = 0
            for key, b64 in (self.body().get("icons") or {}).items():
                try:
                    data = base64.b64decode(b64, validate=True)
                except (ValueError, TypeError):
                    continue
                if (not is_sha(key) or len(data) > 256 * 1024 or not data.startswith(PNG_MAGIC)
                        or hashlib.sha1(data).hexdigest() != key):
                    continue
                fp = os.path.join(APPICONS, key + ".png")
                with open(fp + ".tmp", "wb") as f:
                    f.write(data)
                os.replace(fp + ".tmp", fp)
                n += 1
            return self.send(200, {"ok": True, "saved": n})
        if path == "/api/desk/request" and method == "POST":
            c.execute("INSERT INTO desks(user_id,req) VALUES(?,1) ON CONFLICT(user_id) DO UPDATE SET req=req+1", (uid,))
            return self.send(200, {"req": desk(c, uid)[1]})
        if path == "/api/desk":
            if method == "PUT":
                info = self.body().get("info")
                if not isinstance(info, dict):
                    return self.err(400, "нет info")
                info["seen"] = time.time()
                c.execute("INSERT INTO desks(user_id,info) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET info=excluded.info",
                          (uid, json.dumps(info, ensure_ascii=False)))
                return self.send(200, {"ok": True})
            info, req = desk(c, uid)
            return self.send(200, {"info": info, "req": req, "now": time.time()})
        self.err(404, "нет такого метода")


def import_pic(key, data, uid=None):
    """Фото, перенесённое с сайта на хостинге в локальный режим (тот же ключ — конфиг не меняется)."""
    if not key or "/" in key or "\\" in key or ".." in key:
        return
    os.makedirs(PICS, exist_ok=True)
    with open(os.path.join(PICS, key), "wb") as f:
        f.write(data)
    with _lock, db() as c:
        c.execute("INSERT OR IGNORE INTO pics(key,user_id,created) VALUES(?,?,?)",
                  (key, uid or LOCAL["id"], time.time()))


class _LocalServer(ThreadingHTTPServer):
    """Порт только наш: без SO_REUSEADDR (на Windows он позволяет второму процессу занять тот же порт) и с
    SO_EXCLUSIVEADDRUSE."""
    allow_reuse_address = False

    def server_bind(self):
        import socket
        if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()


def serve_local(data_dir, static_dir=None, ports=(47615, 47616, 47617, 0)):
    """Сайт внутри программы на ПК: только 127.0.0.1, данные в data_dir, один пользователь без входа.
    Возвращает адрес (http://127.0.0.1:порт), сервер работает в фоновом потоке."""
    global DATA, DB_PATH, DESK, APPICONS, PICS, STATIC, LOCAL
    DATA = data_dir
    DB_PATH = os.path.join(DATA, "deskwidgets.sqlite")
    DESK, APPICONS, PICS = (os.path.join(DATA, n) for n in ("desk", "appicons", "pics"))
    if static_dir:
        STATIC = static_dir
    mimetypes.add_type("application/javascript", ".js")
    mimetypes.add_type("text/css", ".css")
    init_db()
    with db() as c:
        r = c.execute("SELECT id, login FROM users ORDER BY id LIMIT 1").fetchone()
        if not r:
            c.execute("INSERT INTO users(login,salt,hash,created) VALUES('local','','',?)", (time.time(),))
            r = c.execute("SELECT id, login FROM users ORDER BY id LIMIT 1").fetchone()
        LOCAL = {"id": r["id"], "login": r["login"]}
    srv = None
    for port in ports:      # постоянный порт — у страниц один и тот же адрес (localStorage: таймер, кэш погоды)
        try:
            srv = _LocalServer(("127.0.0.1", port), Handler)
            break
        except OSError:
            continue
    srv.daemon_threads = True
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return f"http://127.0.0.1:{srv.server_address[1]}"


def main():
    mimetypes.add_type("application/javascript", ".js")
    mimetypes.add_type("text/css", ".css")
    init_db()
    port = int(os.environ.get("SERVER_PORT") or os.environ.get("PORT") or 8080)
    srv = ThreadingHTTPServer(("0.0.0.0", port), Handler)
    srv.daemon_threads = True
    print(f"DeskWidgets: http://0.0.0.0:{port}", flush=True)
    srv.serve_forever()


if __name__ == "__main__":
    main()
