# -*- coding: utf-8 -*-
"""
Данные с этого ПК для виджетов (только в программе на ПК — сайт отдаёт их через /api/games и /api/ai, когда app.LOCAL):

* игры Steam — установленные игры из библиотек Steam, когда играл последний раз, сколько часов, картинки из кэша Steam;
* лимиты Claude и Codex — Codex пишет свои лимиты в файлы сессий (~/.codex/sessions), Claude Code — точные проценты,
  если есть вход Claude Code (~/.claude/.credentials.json, тот же запрос, что делает /usage), иначе — оценка по
  журналам Claude Code (~/.claude/projects): токены в текущем 5-часовом окне и за 7 дней.

Ключи входа никуда, кроме api.anthropic.com, не уходят и в ответы не попадают. Только стандартная библиотека.
"""
import glob
import json
import os
import re
import threading
import time
import urllib.request

try:
    import winreg
except ImportError:          # сайт на хостинге (Linux) — Steam нет
    winreg = None

_lock = threading.Lock()


# ------------------------------------------------------------------ Steam
def vdf(text):
    """Текстовый KeyValues Steam (libraryfolders.vdf, appmanifest_*.acf, localconfig.vdf) → dict."""
    toks = re.findall(r'"((?:[^"\\]|\\.)*)"|([{}])', text)
    root, stack, key = {}, [], None
    cur = root
    for s, br in toks:
        if br == "{":
            d = {}
            if key is not None:
                cur[key] = d
            stack.append(cur)
            cur, key = d, None
        elif br == "}":
            cur = stack.pop() if stack else root
            key = None
        elif key is None:
            key = s
        else:
            cur[key] = s.replace("\\\\", "\\")
            key = None
    return root


def _ci(d, *path):
    """Ключи VDF в разном регистре (Software/Valve/Steam/apps vs software/valve/steam/Apps)."""
    for p in path:
        if not isinstance(d, dict):
            return None
        low = p.lower()
        d = next((v for k, v in d.items() if k.lower() == low), None)
    return d


def steam_root():
    if not winreg:
        return None
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Software\Valve\Steam") as k:
            p = winreg.QueryValueEx(k, "SteamPath")[0]
        return os.path.normpath(p) if os.path.isdir(p) else None
    except OSError:
        return None


TOOLS = re.compile(r"redistributable|steam linux runtime|proton|steamworks|steamvr|dedicated server|soundtrack|sdk\b", re.I)
_games = {"t": 0, "list": [], "root": None}


def _read(p):
    try:
        with open(p, encoding="utf-8", errors="replace") as f:
            return f.read()
    except OSError:
        return ""


def steam_games(max_age=60):
    """[{id, name, last (unix), mins (наиграно, мин), size}] — установленные игры, свежие первыми. Кэш max_age с."""
    with _lock:
        if time.time() - _games["t"] < max_age:
            return _games["list"]
    root = steam_root()
    out = []
    if root:
        libs = {root}
        lf = vdf(_read(os.path.join(root, "steamapps", "libraryfolders.vdf")))
        for v in (_ci(lf, "libraryfolders") or {}).values():
            if isinstance(v, dict) and v.get("path"):
                libs.add(os.path.normpath(v["path"]))
        # наиграно и последний запуск — из localconfig.vdf самого свежего пользователя Steam
        play = {}
        cfgs = glob.glob(os.path.join(root, "userdata", "*", "config", "localconfig.vdf"))
        if cfgs:
            lc = vdf(_read(max(cfgs, key=os.path.getmtime)))
            apps = _ci(lc, "UserLocalConfigStore", "Software", "Valve", "Steam", "apps") or {}
            for aid, a in apps.items():
                if isinstance(a, dict):
                    play[aid] = (int(a.get("LastPlayed") or 0), int(a.get("Playtime") or 0))
        seen = set()
        for lib in libs:
            for acf in glob.glob(os.path.join(lib, "steamapps", "appmanifest_*.acf")):
                st = _ci(vdf(_read(acf)), "AppState") or {}
                aid, name = str(st.get("appid") or ""), st.get("name") or ""
                if not aid.isdigit() or aid in seen or not name or TOOLS.search(name):
                    continue
                seen.add(aid)
                last, mins = play.get(aid, (0, 0))
                last = max(last, int(st.get("LastPlayed") or 0))
                out.append({"id": aid, "name": name, "last": last, "mins": mins,
                            "size": int(st.get("SizeOnDisk") or 0)})
        out.sort(key=lambda g: (-g["last"], g["name"].lower()))
    with _lock:
        _games.update(t=time.time(), list=out, root=root)
    return out


IMG_NAMES = {"cover": ("library_600x900.jpg", "library_capsule.jpg"), "header": ("header.jpg", "library_header.jpg"),
             "hero": ("library_hero.jpg",), "logo": ("logo.png",)}


def steam_image(aid, kind):
    """Путь к картинке игры из кэша Steam (appcache/librarycache) или None. kind: cover/header/hero/logo/icon."""
    if not str(aid).isdigit() or kind not in IMG_NAMES and kind != "icon":
        return None
    root = _games["root"] or steam_root()
    if not root:
        return None
    lc = os.path.join(root, "appcache", "librarycache")
    d = os.path.join(lc, str(aid))
    if kind == "icon":        # значок — файл с именем sha1 прямо в папке игры (старый вид: <id>_icon.jpg)
        if os.path.isdir(d):
            for f in os.listdir(d):
                if re.fullmatch(r"[0-9a-f]{40}\.jpg", f):
                    return os.path.join(d, f)
        p = os.path.join(lc, f"{aid}_icon.jpg")
        return p if os.path.isfile(p) else None
    names = IMG_NAMES[kind]
    if os.path.isdir(d):
        for r, _, files in os.walk(d):
            for n in names:
                if n in files:
                    return os.path.join(r, n)
    for n in names:            # старый плоский вид кэша: <id>_library_600x900.jpg
        p = os.path.join(lc, f"{aid}_{n}")
        if os.path.isfile(p):
            return p
    return None


# ------------------------------------------------------------------ лимиты Codex
def _home(env, sub):
    return os.environ.get(env) or os.path.join(os.path.expanduser("~"), sub)


_codex = {"key": None, "val": None}


def _rollout_text(p):
    if p.endswith(".zst"):
        try:
            from compression import zstd       # Python 3.14+
        except ImportError:
            return ""
        with open(p, "rb") as f:
            return zstd.decompress(f.read()).decode("utf-8", "replace")
    with open(p, "rb") as f:                    # идущая сессия — хватит хвоста
        f.seek(0, 2)
        n = f.tell()
        f.seek(max(0, n - 512 * 1024))
        return f.read().decode("utf-8", "replace")


def _find(o, key):
    if isinstance(o, dict):
        if key in o:
            return o[key]
        for v in o.values():
            r = _find(v, key)
            if r is not None:
                return r
    elif isinstance(o, list):
        for v in o:
            r = _find(v, key)
            if r is not None:
                return r
    return None


def codex_usage():
    """Последние лимиты из файлов сессий Codex: {ok, plan, at, w5:{p, reset, mins}, week:{…}}."""
    base = os.path.join(_home("CODEX_HOME", ".codex"), "sessions")
    if not os.path.isdir(base):
        return {"ok": False, "err": "Codex не найден на этом ПК"}
    files = []
    days = sorted(glob.glob(os.path.join(base, "*", "*", "*")), reverse=True)[:14]
    for d in days:
        files += glob.glob(os.path.join(d, "rollout-*.jsonl*"))
    files.sort(key=os.path.basename, reverse=True)       # в имени — время начала сессии
    for p in files[:6]:
        key = (p, os.path.getmtime(p), os.path.getsize(p))
        if _codex["key"] == key:
            return _codex["val"]
        try:
            text = _rollout_text(p)
        except OSError:
            continue
        for line in reversed(text.splitlines()):
            if "rate_limits" not in line:
                continue
            try:
                o = json.loads(line)
            except ValueError:
                continue
            rl = _find(o, "rate_limits")
            if not isinstance(rl, dict) or not rl.get("primary"):
                continue
            at = o.get("timestamp")
            win = lambda w: w and {"p": float(w.get("used_percent") or 0), "reset": int(w.get("resets_at") or 0),
                                   "mins": int(w.get("window_minutes") or 0)}
            val = {"ok": True, "plan": rl.get("plan_type") or "", "at": at, "src": "codex",
                   "w5": win(rl.get("primary")), "week": win(rl.get("secondary"))}
            _codex.update(key=key, val=val)
            return val
    return {"ok": False, "err": "в сессиях Codex ещё нет данных о лимитах"}


# ------------------------------------------------------------------ лимиты Claude
_claude = {"t": 0, "val": None, "files": {}}


def _claude_oauth():
    p = os.path.join(_home("CLAUDE_CONFIG_DIR", ".claude"), ".credentials.json")
    try:
        with open(p, encoding="utf-8") as f:
            o = json.load(f).get("claudeAiOauth") or {}
    except (OSError, ValueError, AttributeError):
        return None
    tok = o.get("accessToken")
    if not tok or (o.get("expiresAt") and o["expiresAt"] / 1000 < time.time()):
        return None
    req = urllib.request.Request("https://api.anthropic.com/api/oauth/usage", headers={
        "Authorization": "Bearer " + tok, "anthropic-beta": "oauth-2025-04-20", "User-Agent": "DeskWidgets"})
    try:
        with urllib.request.urlopen(req, timeout=10) as r:
            d = json.load(r)
    except Exception:
        return None

    def win(w):
        if not isinstance(w, dict) or w.get("utilization") is None:
            return None
        reset = 0
        if w.get("resets_at"):
            try:
                from datetime import datetime
                reset = int(datetime.fromisoformat(w["resets_at"].replace("Z", "+00:00")).timestamp())
            except ValueError:
                pass
        return {"p": float(w["utilization"]), "reset": reset}
    return {"ok": True, "exact": True, "src": "claude", "plan": o.get("subscriptionType") or "",
            "w5": win(d.get("five_hour")), "week": win(d.get("seven_day")),
            "opus": win(d.get("seven_day_opus"))}


def _claude_entries(since):
    """Ответы Claude из журналов Claude Code: [(время, токены, id)] — читаются только дописанные части файлов."""
    base = os.path.join(_home("CLAUDE_CONFIG_DIR", ".claude"), "projects")
    cache = _claude["files"]
    seen = set()
    for p in glob.glob(os.path.join(base, "**", "*.jsonl"), recursive=True):
        try:
            st = os.stat(p)
        except OSError:
            continue
        if st.st_mtime < since:
            continue
        seen.add(p)
        c = cache.get(p)
        if not c or st.st_size < c["off"]:
            c = cache[p] = {"off": 0, "rows": []}
        if st.st_size == c["off"]:
            continue
        try:
            with open(p, "rb") as f:
                f.seek(c["off"])
                chunk = f.read()
        except OSError:
            continue
        end = chunk.rfind(b"\n") + 1      # последняя строка может быть недописана
        c["off"] += end
        for line in chunk[:end].splitlines():
            if b'"usage"' not in line or b'"assistant"' not in line:
                continue
            try:
                o = json.loads(line)
            except ValueError:
                continue
            m = o.get("message") or {}
            u = m.get("usage") or {}
            ts = o.get("timestamp")
            if o.get("type") != "assistant" or not u or not ts:
                continue
            try:
                from datetime import datetime
                t = datetime.fromisoformat(ts.replace("Z", "+00:00")).timestamp()
            except ValueError:
                continue
            tok = sum(int(u.get(k) or 0) for k in ("input_tokens", "output_tokens", "cache_creation_input_tokens"))
            c["rows"].append((t, tok, (m.get("id") or "") + (o.get("requestId") or "")))
    for p in list(cache):
        if p not in seen:
            del cache[p]
    rows, ids = [], set()
    for c in cache.values():
        for r in c["rows"]:
            if r[0] >= since and r[2] not in ids:
                ids.add(r[2])
                rows.append(r)
    rows.sort()
    return rows


def _claude_local():
    now = time.time()
    rows = _claude_entries(now - 8 * 86400)
    if not rows:
        return {"ok": False, "err": "нет журналов Claude Code на этом ПК"}
    # 5-часовые окна как у Claude: окно начинается с часа первого сообщения и длится 5 ч
    blocks, cur = [], None
    for t, tok, _ in rows:
        if not cur or t >= cur["end"]:
            start = t - t % 3600
            cur = {"start": start, "end": start + 5 * 3600, "tok": 0, "n": 0}
            blocks.append(cur)
        cur["tok"] += tok
        cur["n"] += 1
    act = blocks[-1] if blocks[-1]["end"] > now else None
    peak = max(b["tok"] for b in blocks)
    week = [r for r in rows if r[0] >= now - 7 * 86400]
    return {"ok": True, "exact": False, "src": "claude",
            "w5": {"tok": act["tok"] if act else 0, "n": act["n"] if act else 0, "reset": int(act["end"]) if act else 0,
                   "p": round(100 * act["tok"] / peak, 1) if act and peak else 0},
            "week": {"tok": sum(r[1] for r in week), "n": len(week)}, "peak": peak}


def claude_usage():
    """Точные проценты (вход Claude Code) раз в 5 мин, иначе оценка по журналам раз в 30 с."""
    now = time.time()
    v = _claude["val"]
    if v and now - _claude["t"] < (300 if v.get("exact") else 30):
        return v
    v = _claude_oauth() or _claude_local()
    _claude.update(t=now, val=v)
    return v


def ai_usage():
    out = {"t": int(time.time())}
    for k, fn in (("claude", claude_usage), ("codex", codex_usage)):
        try:
            out[k] = fn()
        except Exception as ex:      # виджет не должен ломаться из-за чужого формата файлов
            out[k] = {"ok": False, "err": "не удалось прочитать: " + type(ex).__name__}
    return out


if __name__ == "__main__":
    g = steam_games()
    print(len(g), "игр:", [x["name"] for x in g[:5]])
    print({k: steam_image(g[0]["id"], k) is not None for k in ("cover", "header", "hero", "logo", "icon")} if g else "")
    u = ai_usage()
    print(json.dumps(u, ensure_ascii=False)[:600])
