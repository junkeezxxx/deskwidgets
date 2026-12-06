# -*- coding: utf-8 -*-
"""
DeskWidgets для ПК — тонкая оболочка сайта.

Всё, что видно (виджеты, настройщик, режим редактирования), рисует сайт. Эта программа только:
  • ставит окна без рамки на сетку значков рабочего стола и открывает в них страницу виджета (/w.html)
    во встроенном движке Edge (WebView2) с прозрачным фоном;
  • держит их под остальными окнами («лежат» на столе), прячет из Alt+Tab;
  • передаёт страницам то, чего сайт сам знать не может: нагрузку процессора, память, диск, батарею;
  • открывает настройщик (/) и режим редактирования (/edit.html) в своих окнах;
  • раз в 3 с спрашивает сайт, не поменялись ли настройки, и перестраивает окна.

Только стандартная библиотека Python (tkinter + ctypes). Сборка в exe — ../build.py.
Адрес сайта: %APPDATA%\\DeskWidgets\\shell.json → "site" (или запуск с --site URL), по умолчанию DEFAULT_SITE.
"""
import ctypes
import json
import os
import queue
import shutil
import sys
import threading
import time
import urllib.error
import urllib.request
import uuid
import tkinter as tk
from tkinter import messagebox
from ctypes import wintypes
import winreg

APP = "DeskWidgets"
DEFAULT_SITE = "http://78.154.103.16:17242"     # ← адрес сайта на хостинге (меняется при сборке, см. build.py --site)
CFG_DIR = os.path.join(os.environ.get("APPDATA") or os.path.expanduser("~"), APP)
STATE_PATH = os.path.join(CFG_DIR, "shell.json")       # адрес сайта и вход
CACHE_PATH = os.path.join(CFG_DIR, "cache.json")       # последний конфиг (чтобы стартовать без задержки)
LOCAL_PATH = os.path.join(CFG_DIR, "config.json")      # конфиг старой программы — переносится при первом входе
FLAG_PATH = os.path.join(CFG_DIR, "open_settings")     # вторая копия просит открыть настройщик
QUIT_PATH = os.path.join(CFG_DIR, "quit")              # build.py просит закрыться перед заменой exe
WEB_DATA = os.path.join(os.environ.get("LOCALAPPDATA") or CFG_DIR, APP, "WebView2")
KEY = "#ff00fe"   # цвет-«дырка» окна: прозрачные пиксели страницы показывают его, а Windows делает его прозрачным

# ================================================================ WinAPI
user32 = ctypes.windll.user32
kernel32 = ctypes.windll.kernel32
user32.GetParent.restype = wintypes.HWND
user32.GetParent.argtypes = [wintypes.HWND]
user32.FindWindowW.restype = wintypes.HWND
user32.FindWindowW.argtypes = [wintypes.LPCWSTR, wintypes.LPCWSTR]
user32.FindWindowExW.restype = wintypes.HWND
user32.FindWindowExW.argtypes = [wintypes.HWND, wintypes.HWND, wintypes.LPCWSTR, wintypes.LPCWSTR]
user32.SendMessageW.restype = ctypes.c_ssize_t
user32.SendMessageW.argtypes = [wintypes.HWND, wintypes.UINT, ctypes.c_size_t, ctypes.c_ssize_t]
user32.PostMessageW.argtypes = [wintypes.HWND, wintypes.UINT, ctypes.c_size_t, ctypes.c_ssize_t]
user32.SetWindowPos.argtypes = [wintypes.HWND, wintypes.HWND, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int,
                                wintypes.UINT]
user32.GetWindowLongW.argtypes = [wintypes.HWND, ctypes.c_int]
user32.SetWindowLongW.argtypes = [wintypes.HWND, ctypes.c_int, ctypes.c_long]
user32.GetWindowThreadProcessId.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.DWORD)]
user32.ClientToScreen.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.POINT)]
kernel32.OpenProcess.restype = wintypes.HANDLE
kernel32.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
kernel32.VirtualAllocEx.restype = ctypes.c_void_p
kernel32.VirtualAllocEx.argtypes = [wintypes.HANDLE, ctypes.c_void_p, ctypes.c_size_t, wintypes.DWORD, wintypes.DWORD]
kernel32.VirtualFreeEx.argtypes = [wintypes.HANDLE, ctypes.c_void_p, ctypes.c_size_t, wintypes.DWORD]
kernel32.ReadProcessMemory.argtypes = [wintypes.HANDLE, ctypes.c_void_p, ctypes.c_void_p, ctypes.c_size_t,
                                       ctypes.c_void_p]
kernel32.CloseHandle.argtypes = [wintypes.HANDLE]
kernel32.GetTickCount64.restype = ctypes.c_ulonglong
kernel32_le = ctypes.WinDLL("kernel32", use_last_error=True)
kernel32_le.CreateMutexW.restype = wintypes.HANDLE
kernel32_le.CreateMutexW.argtypes = [ctypes.c_void_p, wintypes.BOOL, wintypes.LPCWSTR]
WNDENUMPROC = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
user32.EnumWindows.argtypes = [WNDENUMPROC, wintypes.LPARAM]


class FILETIME(ctypes.Structure):
    _fields_ = [("lo", wintypes.DWORD), ("hi", wintypes.DWORD)]


class MEMORYSTATUSEX(ctypes.Structure):
    _fields_ = [("dwLength", wintypes.DWORD), ("dwMemoryLoad", wintypes.DWORD),
                ("ullTotalPhys", ctypes.c_ulonglong), ("ullAvailPhys", ctypes.c_ulonglong),
                ("ullTotalPageFile", ctypes.c_ulonglong), ("ullAvailPageFile", ctypes.c_ulonglong),
                ("ullTotalVirtual", ctypes.c_ulonglong), ("ullAvailVirtual", ctypes.c_ulonglong),
                ("ullAvailExtendedVirtual", ctypes.c_ulonglong)]


class SYSTEM_POWER_STATUS(ctypes.Structure):
    _fields_ = [("ACLineStatus", ctypes.c_ubyte), ("BatteryFlag", ctypes.c_ubyte),
                ("BatteryLifePercent", ctypes.c_ubyte), ("SystemStatusFlag", ctypes.c_ubyte),
                ("BatteryLifeTime", wintypes.DWORD), ("BatteryFullLifeTime", wintypes.DWORD)]


def hwnd_of(w):
    return user32.GetParent(w.winfo_id())


def send_to_bottom(w):
    """Опустить окно под все остальные — виджет «лежит» на рабочем столе."""
    try:
        user32.SetWindowPos(hwnd_of(w), wintypes.HWND(1), 0, 0, 0, 0, 0x0013)
    except Exception:
        pass


def hide_from_alttab(w):
    try:
        h = hwnd_of(w)
        user32.SetWindowLongW(h, -20, (user32.GetWindowLongW(h, -20) | 0x80) & ~0x40000)   # +TOOLWINDOW −APPWINDOW
    except Exception:
        pass


def show_desktop(on):
    """Свернуть все окна (как Win+M) / вернуть их."""
    tray = user32.FindWindowW("Shell_TrayWnd", None)
    if tray:
        user32.PostMessageW(tray, 0x0111, 419 if on else 416, 0)


def _desktop_listview():
    defview = user32.FindWindowExW(user32.FindWindowW("Progman", None), None, "SHELLDLL_DefView", None)
    if not defview:
        found = []

        def cb(h, _):
            dv = user32.FindWindowExW(h, None, "SHELLDLL_DefView", None)
            if dv:
                found.append(dv)
                return False
            return True
        user32.EnumWindows(WNDENUMPROC(cb), 0)
        defview = found[0] if found else None
    return user32.FindWindowExW(defview, None, "SysListView32", None) if defview else None


def _first_icon_pos(lv):
    if not user32.SendMessageW(lv, 0x1004, 0, 0):   # LVM_GETITEMCOUNT
        return None
    pid = wintypes.DWORD()
    user32.GetWindowThreadProcessId(lv, ctypes.byref(pid))
    hp = kernel32.OpenProcess(0x0008 | 0x0010 | 0x0020, False, pid.value)
    if not hp:
        return None
    try:
        mem = kernel32.VirtualAllocEx(hp, None, 8, 0x3000, 0x04)
        if not mem:
            return None
        try:
            user32.SendMessageW(lv, 0x1010, 0, mem)   # LVM_GETITEMPOSITION
            pt = wintypes.POINT()
            if not kernel32.ReadProcessMemory(hp, mem, ctypes.byref(pt), 8, None):
                return None
            user32.ClientToScreen(lv, ctypes.byref(pt))
            return pt.x, pt.y
        finally:
            kernel32.VirtualFreeEx(hp, mem, 0, 0x8000)
    finally:
        kernel32.CloseHandle(hp)


def icon_grid(scale):
    """(ширина ячейки, высота ячейки, x начала, y начала) сетки значков рабочего стола, в пикселях экрана."""
    try:
        lv = _desktop_listview()
        if lv:
            r = user32.SendMessageW(lv, 0x1033, 0, 0)   # LVM_GETITEMSPACING
            cw, ch = r & 0xFFFF, (r >> 16) & 0xFFFF
            if cw > 20 and ch > 20:
                pos = _first_icon_pos(lv)
                ox, oy = (pos[0] % cw, pos[1] % ch) if pos else (0, 0)
                return cw, ch, ox, oy
    except Exception as ex:
        print("grid error:", ex, file=sys.stderr)
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Control Panel\Desktop\WindowMetrics") as k:
            cw = -int(winreg.QueryValueEx(k, "IconSpacing")[0]) / 15
            ch = -int(winreg.QueryValueEx(k, "IconVerticalSpacing")[0]) / 15
        return int(cw * scale), int(ch * scale), 0, 0
    except Exception:
        return int(76 * scale), int(100 * scale), 0, 0


def cpu_times():
    i, k, u = FILETIME(), FILETIME(), FILETIME()
    kernel32.GetSystemTimes(ctypes.byref(i), ctypes.byref(k), ctypes.byref(u))
    f = lambda t: (t.hi << 32) | t.lo
    return f(i), f(k), f(u)


def ram_load():
    m = MEMORYSTATUSEX()
    m.dwLength = ctypes.sizeof(m)
    kernel32.GlobalMemoryStatusEx(ctypes.byref(m))
    return m.dwMemoryLoad / 100


def battery():
    s = SYSTEM_POWER_STATUS()
    if not kernel32.GetSystemPowerStatus(ctypes.byref(s)) or s.BatteryFlag in (128, 255) or s.BatteryLifePercent == 255:
        return None
    return s.BatteryLifePercent / 100


def uptime_text():
    sec = kernel32.GetTickCount64() // 1000
    d, h, m = sec // 86400, sec % 86400 // 3600, sec % 3600 // 60
    return f"up {d}d {h}h" if d else f"up {h}h {m:02d}m"


# ---------------------------------------------------------------- автозапуск
RUN_KEY = r"Software\Microsoft\Windows\CurrentVersion\Run"


def autostart_cmd():
    if getattr(sys, "frozen", False):
        return f'"{sys.executable}" --autostart'
    exe = sys.executable
    pw = os.path.join(os.path.dirname(exe), "pythonw.exe")
    return f'"{pw if os.path.exists(pw) else exe}" "{os.path.abspath(__file__)}" --autostart'


def autostart_get():
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, RUN_KEY) as k:
            winreg.QueryValueEx(k, APP)
        return True
    except OSError:
        return False


def autostart_set(on):
    with winreg.OpenKey(winreg.HKEY_CURRENT_USER, RUN_KEY, 0, winreg.KEY_SET_VALUE) as k:
        if on:
            winreg.SetValueEx(k, APP, 0, winreg.REG_SZ, autostart_cmd())
        else:
            try:
                winreg.DeleteValue(k, APP)
            except OSError:
                pass


# ================================================================ WebView2 (движок Edge) через ctypes
# Без WebView2Loader.dll: EmbeddedBrowserWebView.dll из установленного Runtime + COM по номерам методов
# (порядок из WebView2.idl). Все окна работают в одном окружении — одни процессы браузера, общие cookies.
WV2_CLIENT = "{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}"
IID_CONTROLLER2 = "C979903E-D4CA-4228-92EB-47EE3FA96EAB"
_HR, _VP, _FN = ctypes.c_long, ctypes.c_void_p, ctypes.WINFUNCTYPE
_ole32 = ctypes.WinDLL("ole32")
_ole32.CoTaskMemFree.argtypes = [_VP]
_ole32.CoInitializeEx.argtypes = [_VP, wintypes.DWORD]


class _GUID(ctypes.Structure):
    _fields_ = [("b", ctypes.c_ubyte * 16)]


class _COLOR(ctypes.Structure):
    _fields_ = [("A", ctypes.c_ubyte), ("R", ctypes.c_ubyte), ("G", ctypes.c_ubyte), ("B", ctypes.c_ubyte)]


def _guid(s):
    g = _GUID()
    ctypes.memmove(ctypes.byref(g), uuid.UUID(s).bytes_le, 16)
    return g


def _com(obj, idx, argtypes, *args, restype=None):
    vt = ctypes.cast(obj, ctypes.POINTER(ctypes.POINTER(_VP))).contents
    return _FN(restype or _HR, _VP, *argtypes)(vt[idx])(obj, *args)


def _release(obj):
    if obj:
        _com(obj, 2, [], restype=ctypes.c_ulong)


class _Handler:
    """Свой COM-объект с одним методом Invoke(a, b) — обработчик завершения или события."""
    alive = []

    def __init__(self, cb, first=None):
        self.cb = cb
        QI = _FN(_HR, _VP, _VP, ctypes.POINTER(_VP))
        AR = _FN(ctypes.c_ulong, _VP)
        INV = _FN(_HR, _VP, first or _HR, _VP)
        self._fns = [QI(self._qi), AR(lambda s: 1), AR(lambda s: 1), INV(self._inv)]
        self._vt = (_VP * 4)(*[ctypes.cast(f, _VP) for f in self._fns])
        self._obj = _VP(ctypes.addressof(self._vt))
        self.ptr = _VP(ctypes.addressof(self._obj))
        _Handler.alive.append(self)

    def _qi(self, this, riid, ppv):
        ppv[0] = this
        return 0

    def _inv(self, this, a, b):
        try:
            self.cb(a, b)
        except Exception as ex:
            print("webview2:", ex, file=sys.stderr)
        return 0


def webview2_dll():
    for root, key in ((winreg.HKEY_LOCAL_MACHINE, "SOFTWARE\\WOW6432Node\\Microsoft\\EdgeUpdate\\Clients\\" + WV2_CLIENT),
                      (winreg.HKEY_LOCAL_MACHINE, "SOFTWARE\\Microsoft\\EdgeUpdate\\Clients\\" + WV2_CLIENT),
                      (winreg.HKEY_CURRENT_USER, "Software\\Microsoft\\EdgeUpdate\\Clients\\" + WV2_CLIENT)):
        try:
            with winreg.OpenKey(root, key) as k:
                ver, loc = winreg.QueryValueEx(k, "pv")[0], winreg.QueryValueEx(k, "location")[0]
        except OSError:
            continue
        p = os.path.join(loc, ver, "EBWebView", "x64" if ctypes.sizeof(_VP) == 8 else "x86", "EmbeddedBrowserWebView.dll")
        if ver and ver != "0.0.0.0" and os.path.exists(p):
            return p
    return None


class WebEnv:
    env, failed, started, waiting = None, None, False, []

    @classmethod
    def get(cls, cb):
        if cls.env:
            return cb(cls.env)
        cls.waiting.append(cb)
        if cls.started:
            return
        cls.started = True
        dll = webview2_dll()
        if not dll:
            cls.failed = "Не найден Microsoft Edge WebView2 Runtime — установите его с сайта Microsoft."
            return
        _ole32.CoInitializeEx(None, 2)
        create = ctypes.WinDLL(dll).CreateWebViewEnvironmentWithOptionsInternal
        create.restype = _HR
        create.argtypes = [wintypes.BOOL, ctypes.c_int, wintypes.LPCWSTR, _VP, _VP]
        os.makedirs(WEB_DATA, exist_ok=True)
        hr = create(True, 0, WEB_DATA, None, _Handler(cls._done).ptr)
        if hr < 0:
            cls.failed = "WebView2: 0x%08x" % (hr & 0xFFFFFFFF)

    @classmethod
    def _done(cls, hr, env):
        if hr < 0 or not env:
            cls.failed = "WebView2: 0x%08x" % (hr & 0xFFFFFFFF)
            return
        _com(env, 1, [], restype=ctypes.c_ulong)
        cls.env = _VP(env)
        for w in cls.waiting:
            w(cls.env)
        cls.waiting.clear()


class WebView:
    after = None    # root.after — задаёт App (повтор загрузки, если сайт недоступен)

    """Браузер в дочернем окне hwnd: url — адрес; on_message(obj) — из window.chrome.webview.postMessage;
    post(obj) — в страницу (событие 'message'). transparent — прозрачный фон страницы."""

    def __init__(self, hwnd, size, url, on_message=None, transparent=True):
        self.hwnd, self.size, self.url, self.on_message, self.transparent = hwnd, size, url, on_message, transparent
        self.ctrl = self.wv = None
        self.queue = []
        self.closed = False
        WebEnv.get(self._env_ready)

    def _env_ready(self, env):
        if not self.closed:
            _com(env, 3, [wintypes.HWND, _VP], self.hwnd, _Handler(self._ctrl_ready).ptr)

    def _ctrl_ready(self, hr, ctrl):
        if hr < 0 or not ctrl:
            return
        if self.closed:
            _com(ctrl, 24, [])
            return
        _com(ctrl, 1, [], restype=ctypes.c_ulong)
        self.ctrl = _VP(ctrl)
        if self.transparent:
            c2 = _VP()
            if _com(self.ctrl, 0, [ctypes.POINTER(_GUID), ctypes.POINTER(_VP)],
                    ctypes.byref(_guid(IID_CONTROLLER2)), ctypes.byref(c2)) >= 0 and c2:
                _com(c2, 27, [_COLOR], _COLOR(0, 0, 0, 0))   # put_DefaultBackgroundColor
                _release(c2)
        self.resize(*self.size)
        wv = _VP()
        _com(self.ctrl, 25, [ctypes.POINTER(_VP)], ctypes.byref(wv))          # get_CoreWebView2
        self.wv = wv
        st = _VP()
        _com(wv, 3, [ctypes.POINTER(_VP)], ctypes.byref(st))                  # get_Settings
        if st:
            _com(st, 10, [wintypes.BOOL], False)    # строка состояния
            _com(st, 14, [wintypes.BOOL], False)    # стандартное контекстное меню
            _com(st, 18, [wintypes.BOOL], False)    # масштаб Ctrl+колесо
            _release(st)
        tok = ctypes.c_int64()
        _com(wv, 34, [_VP, ctypes.POINTER(ctypes.c_int64)], _Handler(self._msg, first=_VP).ptr, ctypes.byref(tok))
        _com(wv, 15, [_VP, ctypes.POINTER(ctypes.c_int64)], _Handler(self._nav, first=_VP).ptr, ctypes.byref(tok))
        _com(wv, 5, [wintypes.LPCWSTR], self.url)                             # Navigate
        for m in self.queue:
            self.post(m)
        self.queue.clear()

    def _nav(self, sender, args):
        """NavigationCompleted: сайт не открылся (нет сети, сервер перезапускается) — пробуем снова через 5 с."""
        ok = wintypes.BOOL()
        err = ctypes.c_int()
        _com(args, 3, [ctypes.POINTER(wintypes.BOOL)], ctypes.byref(ok))            # get_IsSuccess
        _com(args, 4, [ctypes.POINTER(ctypes.c_int)], ctypes.byref(err))            # get_WebErrorStatus
        if not ok.value and err.value != 14 and WebView.after:                       # 14 — отменена другой навигацией
            WebView.after(5000, self._retry)

    def _retry(self):
        if self.wv and not self.closed:
            _com(self.wv, 5, [wintypes.LPCWSTR], self.url)

    def _msg(self, sender, args):
        s = wintypes.LPWSTR()
        if _com(args, 4, [ctypes.POINTER(wintypes.LPWSTR)], ctypes.byref(s)) >= 0 and s:   # get_WebMessageAsJson
            txt = s.value
            _ole32.CoTaskMemFree(s)
            if self.on_message:
                self.on_message(json.loads(txt))

    def post(self, obj):
        if self.closed:
            return
        if not self.wv:
            self.queue.append(obj)
            return
        _com(self.wv, 32, [wintypes.LPCWSTR], json.dumps(obj, ensure_ascii=False))   # PostWebMessageAsJson

    def resize(self, w, h):
        self.size = (w, h)
        if self.ctrl:
            _com(self.ctrl, 6, [wintypes.RECT], wintypes.RECT(0, 0, w, h))            # put_Bounds

    def focus(self):
        if self.ctrl:
            _com(self.ctrl, 12, [ctypes.c_int], 0)                                     # MoveFocus(PROGRAMMATIC)

    def close(self):
        self.closed = True
        if self.ctrl:
            _com(self.ctrl, 24, [])
            _release(self.wv)
            _release(self.ctrl)
        self.ctrl = self.wv = None


# ================================================================ окна
class WidgetWindow:
    """Окно одного виджета: без рамки, на сетке рабочего стола, внутри — /w.html."""

    def __init__(self, app, w):
        self.app, self.w = app, w
        self.geo = app.geometry(w)
        x, y, W, H = self.geo
        self.win = tk.Toplevel(app.root)
        self.win.overrideredirect(True)
        self.win.configure(bg=KEY)
        self.win.attributes("-transparentcolor", KEY)
        self.win.geometry(f"{W}x{H}+{x}+{y}")
        self.hold = tk.Frame(self.win, bg=KEY, bd=0, highlightthickness=0)
        self.hold.pack(fill="both", expand=True)
        self.win.update_idletasks()
        self.ready = False
        self.sent = None
        self.view = WebView(self.hold.winfo_id(), (W, H), app.site + "/w.html", on_message=self.on_msg)
        self.win.bind("<FocusOut>", lambda e: send_to_bottom(self.win), add="+")
        self.win.after(150, self._place)

    def _place(self):
        hide_from_alttab(self.win)
        send_to_bottom(self.win)

    def payload(self):
        return {"t": "cfg", "w": self.w, "skin": self.app.cfg.get("skin", "ascii"),
                "gap": self.app.gap() / self.app.scale}

    def on_msg(self, m):
        t = m.get("t")
        if t == "ready":
            self.ready = True
            self.sent = None
            self.refresh()
            if self.w.get("kind") == "system" and self.app.last_sys:
                self.view.post({"t": "sys", "d": self.app.last_sys})
        elif t == "menu":
            self.win.after(1, self.app.menu)
        elif t == "text":
            self.w["text"] = m.get("v", "")
            self.app.patch_text(m.get("id"), self.w["text"])

    def refresh(self):
        """Отправить странице, что рисовать, если это поменялось (свой же набранный текст заметок не считается)."""
        if not self.ready:
            return
        p = self.payload()
        key = json.dumps(dict(p, w=dict(p["w"], text=None)), sort_keys=True, ensure_ascii=False)
        if key != self.sent:
            self.sent = key
            self.view.post(p)

    def destroy(self):
        self.view.close()
        self.win.destroy()


class BrowserWindow:
    """Обычное окно с рамкой Windows и страницей сайта внутри (настройщик)."""

    def __init__(self, app, url, title, on_message, size=(1240, 820)):
        self.app = app
        s = app.scale
        self.win = tk.Toplevel(app.root)
        self.win.title(title)
        self.win.configure(bg="#0a0c10")
        if getattr(sys, "frozen", False):
            try:
                self.win.iconbitmap(sys.executable)
            except tk.TclError:
                pass
        W, H = int(size[0] * s), int(size[1] * s)
        sw, sh = self.win.winfo_screenwidth(), self.win.winfo_screenheight()
        W, H = min(W, sw - 40), min(H, sh - 80)
        self.win.geometry(f"{W}x{H}+{(sw - W) // 2}+{max(0, (sh - H) // 2 - 20)}")
        self.hold = tk.Frame(self.win, bg="#0a0c10", bd=0, highlightthickness=0)
        self.hold.pack(fill="both", expand=True)
        self.win.update_idletasks()
        self.view = WebView(self.hold.winfo_id(), (self.hold.winfo_width(), self.hold.winfo_height()), url,
                            on_message=on_message, transparent=False)
        self.hold.bind("<Configure>", lambda e: self.view.resize(e.width, e.height))
        self.win.bind("<FocusIn>", lambda e: self.view.focus(), add="+")
        self.win.protocol("WM_DELETE_WINDOW", self.close)
        self.closed = False

    def lift(self):
        self.win.deiconify()
        self.win.lift()
        self.win.focus_force()

    def close(self):
        if self.closed:
            return
        self.closed = True
        self.view.close()
        self.win.destroy()
        if self.app.settings is self:
            self.app.settings = None


class EditOverlay:
    """Режим редактирования: окно на весь экран поверх всего, внутри — /edit.html (затемнение, сетка, виджеты)."""

    def __init__(self, app):
        self.app = app
        self.win = tk.Toplevel(app.root)
        self.win.overrideredirect(True)
        self.win.configure(bg=KEY)
        self.win.attributes("-transparentcolor", KEY)
        self.win.attributes("-topmost", True)
        W, H = self.win.winfo_screenwidth(), self.win.winfo_screenheight()
        self.win.geometry(f"{W}x{H}+0+0")
        self.hold = tk.Frame(self.win, bg=KEY, bd=0, highlightthickness=0)
        self.hold.pack(fill="both", expand=True)
        self.win.update_idletasks()
        self.view = WebView(self.hold.winfo_id(), (W, H), app.site + "/edit.html", on_message=self.on_msg)
        self.win.after(300, self._focus)

    def _focus(self):
        self.win.focus_force()
        self.view.focus()

    def on_msg(self, m):
        t = m.get("t")
        if t == "ready":
            a, s = self.app, self.app.scale
            cell, _, ox, oy = a.grid
            self.view.post({"t": "edit", "cfg": a.cfg,
                            "grid": {"cell": cell / s, "ox": ox / s, "oy": oy / s, "gap": a.gap() / s}})
            self._focus()
        elif t == "done":
            self.win.after(1, lambda: self.app.edit_off(m.get("cfg")))

    def close(self):
        self.view.close()
        self.win.destroy()


# ================================================================ программа
class App:
    def __init__(self, open_settings):
        try:
            ctypes.windll.shcore.SetProcessDpiAwareness(1)
        except Exception:
            pass
        self.root = tk.Tk()
        WebView.after = self.root.after
        self.root.withdraw()
        self.scale = self.root.winfo_fpixels("1i") / 96.0
        self.state = self._read(STATE_PATH) or {}
        for i, a in enumerate(sys.argv):
            if a == "--site" and i + 1 < len(sys.argv):
                self.state["site"] = sys.argv[i + 1].rstrip("/")
                self._write(STATE_PATH, self.state)
        self.site = (self.state.get("site") or DEFAULT_SITE).rstrip("/")
        self.cfg = self._read(CACHE_PATH) or {"widgets": [], "skin": "ascii"}
        self.rev = None
        self.wins = {}
        self.settings = None
        self.overlay = None
        self.editing = False
        self.last_sys = None
        self._prev_cpu = cpu_times()
        self.inbox = queue.Queue()         # результаты сетевых запросов из фоновых потоков
        self.grid = self.make_grid()
        if autostart_get():                # обновить запись автозапуска (путь к exe мог поменяться)
            try:
                autostart_set(True)
            except OSError:
                pass
        if WebEnv.failed is None:
            WebEnv.get(lambda env: None)
        if WebEnv.failed:
            messagebox.showerror(APP, WebEnv.failed)
        if self.cfg.get("widgets") and self.state.get("token"):
            self.rebuild()
        if open_settings or not self.state.get("token"):
            self.open_settings()
        self.poll()
        self.root.after(200, self.pump)
        self.root.after(1000, self.tick_sys)
        self.root.after(3000, self.watch_grid)
        self.root.after(700, self.watch_flag)

    # --- файлы
    @staticmethod
    def _read(path):
        try:
            with open(path, encoding="utf-8") as f:
                return json.load(f)
        except (OSError, ValueError):
            return None

    @staticmethod
    def _write(path, data):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        tmp = path + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=1)
        os.replace(tmp, path)

    # --- сайт (запросы в фоне; ответы — через self.inbox в главный поток)
    def request(self, method, path, body=None, tag=None):
        tok = self.state.get("token")

        def run():
            try:
                req = urllib.request.Request(self.site + path, method=method,
                                             data=json.dumps(body).encode("utf-8") if body is not None else None,
                                             headers={"Content-Type": "application/json", "User-Agent": APP,
                                                      "Authorization": "Bearer " + (tok or "")})
                with urllib.request.urlopen(req, timeout=10) as r:
                    res = json.loads(r.read().decode("utf-8"))
                if tag:
                    self.inbox.put((tag, res))
            except urllib.error.HTTPError as ex:
                if ex.code == 401:
                    self.inbox.put(("unauthorized", None))
            except Exception as ex:
                print("site:", ex, file=sys.stderr)
        threading.Thread(target=run, daemon=True).start()

    def poll(self):
        if self.state.get("token") and not self.editing:
            self.request("GET", "/api/rev", tag="rev")
        self.root.after(3000, self.poll)

    def pump(self):
        try:
            while True:
                tag, res = self.inbox.get_nowait()
                if tag == "rev" and res.get("rev") != self.rev:
                    self.request("GET", "/api/config", tag="config")
                elif tag == "config" and res.get("cfg"):
                    self.rev = res.get("rev")
                    self.apply(res["cfg"])
                elif tag == "unauthorized":
                    self.logout()
        except queue.Empty:
            pass
        self.root.after(200, self.pump)

    def patch_text(self, wid, text):
        self.request("PATCH", f"/api/widget/{wid}", {"text": text}, tag=None)

    # --- сетка
    def make_grid(self):
        icw, ich, ox, oy = icon_grid(self.scale)
        c = self.cfg.get("cell")
        size = max(40, round(c * self.scale) if c else round((icw + ich) / 2))
        return size, size, ox % size, oy % size

    def gap(self):
        return max(4, int(self.grid[0] * 0.07))

    def geometry(self, w):
        cell, _, ox, oy = self.grid
        c, r = w.get("size", [2, 2])
        return ox + w.get("gx", 0) * cell, oy + w.get("gy", 0) * cell, c * cell, r * cell

    def watch_grid(self):
        g = self.make_grid()
        if g != self.grid and not self.editing:
            self.grid = g
            self.rebuild()
        self.root.after(3000, self.watch_grid)

    # --- окна виджетов
    def apply(self, cfg):
        """Новые настройки с сайта: пересобрать только то, что поменялось."""
        old_cell = self.cfg.get("cell")
        self.cfg = cfg
        self._write(CACHE_PATH, cfg)
        if cfg.get("cell") != old_cell:
            self.grid = self.make_grid()
        if self.editing:
            return
        ids = set()
        for w in cfg.get("widgets", []):
            ids.add(w["id"])
            cur = self.wins.get(w["id"])
            if cur and cur.geo == self.geometry(w):
                cur.w = w
                cur.refresh()
                continue
            self.wins[w["id"]] = WidgetWindow(self, w)     # новое окно раньше, чем закроется старое
            if cur:
                cur.destroy()
        for wid in list(self.wins):
            if wid not in ids:
                self.wins.pop(wid).destroy()

    def rebuild(self):
        for ww in self.wins.values():
            ww.destroy()
        self.wins.clear()
        if not self.editing:
            for w in self.cfg.get("widgets", []):
                self.wins[w["id"]] = WidgetWindow(self, w)

    def tick_sys(self):
        if any(ww.w.get("kind") == "system" for ww in self.wins.values()):
            i, k, u = cpu_times()
            pi, pk, pu = self._prev_cpu
            self._prev_cpu = (i, k, u)
            total = (k - pk) + (u - pu)
            cpu = 1 - (i - pi) / total if total else 0
            ram = ram_load()
            du = shutil.disk_usage(os.environ.get("SystemDrive", "C:") + "\\")
            disk = du.used / du.total
            items = [{"k": "cpu", "v": round(cpu, 3), "w": cpu > 0.85}, {"k": "ram", "v": round(ram, 3), "w": ram > 0.85},
                     {"k": "disk", "v": round(disk, 3), "w": disk > 0.9}]
            b = battery()
            if b is not None:
                items.append({"k": "bat", "v": round(b, 3), "w": b <= 0.2})
            self.last_sys = {"up": uptime_text(), "sys": items}
            for ww in self.wins.values():
                if ww.w.get("kind") == "system" and ww.ready:
                    ww.view.post({"t": "sys", "d": self.last_sys})
        self.root.after(1000, self.tick_sys)

    # --- настройщик
    def open_settings(self):
        if self.settings:
            self.settings.lift()
            return
        self.settings = BrowserWindow(self, self.site + "/", "DESK WIDGETS", self.on_settings_msg)

    def on_settings_msg(self, m):
        t = m.get("t")
        if t == "hello":
            icw, ich, _, _ = icon_grid(self.scale)
            self.settings.view.post({"t": "shell", "autostart": autostart_get(),
                                     "cell_auto": round((icw + ich) / 2 / self.scale),
                                     "local": self._read(LOCAL_PATH) if os.path.exists(LOCAL_PATH) else None})
        elif t == "session":
            if self.state.get("token") != m.get("token"):
                self.state["token"] = m.get("token")
                self.state["login"] = m.get("login")
                self._write(STATE_PATH, self.state)
            self.rev = None
            self.request("GET", "/api/config", tag="config")
        elif t == "changed":
            self.request("GET", "/api/config", tag="config")
        elif t == "edit":
            self.root.after(1, self.edit_on)
        elif t == "autostart":
            try:
                autostart_set(bool(m.get("on")))
            except OSError as ex:
                messagebox.showerror(APP, f"Не удалось изменить автозапуск:\n{ex}")
        elif t == "quit":
            self.root.after(1, self.quit)
        elif t == "logout":
            self.root.after(1, self.logout)

    def logout(self):
        self.state.pop("token", None)
        self._write(STATE_PATH, self.state)
        self.cfg = {"widgets": [], "skin": "ascii"}
        self._write(CACHE_PATH, self.cfg)
        self.rebuild()
        self.open_settings()

    # --- режим редактирования
    def edit_on(self):
        if self.editing or not self.state.get("token"):
            return
        self.editing = True
        if self.settings:
            self.settings.win.iconify()
        for ww in self.wins.values():
            ww.destroy()
        self.wins.clear()
        show_desktop(True)
        self.overlay = EditOverlay(self)

    def edit_off(self, cfg=None):
        if not self.editing:
            return
        if self.overlay:
            self.overlay.close()
            self.overlay = None
        self.editing = False
        show_desktop(False)
        if cfg and isinstance(cfg.get("widgets"), list):
            self.cfg = cfg
            self._write(CACHE_PATH, cfg)
            self.request("PUT", "/api/config", {"cfg": cfg}, tag="saved")
        self.rebuild()
        if self.settings:
            self.settings.win.deiconify()
            self.settings.view.post({"t": "reload"})

    # --- меню и выход
    def menu(self):
        m = tk.Menu(self.root, tearoff=0)
        m.add_command(label="Режим редактирования", command=self.edit_on)
        m.add_command(label="Настройки…", command=self.open_settings)
        m.add_separator()
        m.add_command(label="Выход", command=self.quit)
        x, y = self.root.winfo_pointerxy()
        try:
            m.tk_popup(x, y)
        finally:
            m.grab_release()

    def watch_flag(self):
        for path, act in ((FLAG_PATH, self.open_settings), (QUIT_PATH, self.quit)):
            if os.path.exists(path):
                try:
                    os.remove(path)
                except OSError:
                    pass
                act()
                if act == self.quit:
                    return
        self.root.after(700, self.watch_flag)

    def quit(self):
        try:
            for ww in self.wins.values():
                ww.view.close()
            if self.settings:
                self.settings.view.close()
        finally:
            self.root.destroy()

    def run(self):
        self.root.mainloop()


def main():
    want_settings = not ({"--autostart", "--no-settings"} & set(sys.argv))
    global _mutex
    _mutex = kernel32_le.CreateMutexW(None, False, "Global\\DeskWidgetsSingleInstance")
    if ctypes.get_last_error() == 183:   # уже запущена — попросить её открыть настройщик
        os.makedirs(CFG_DIR, exist_ok=True)
        open(FLAG_PATH, "w").close()
        return
    for p in (FLAG_PATH, QUIT_PATH):
        try:
            os.remove(p)
        except OSError:
            pass
    App(open_settings=want_settings).run()


if __name__ == "__main__":
    main()
