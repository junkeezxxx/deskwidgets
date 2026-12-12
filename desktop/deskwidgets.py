# -*- coding: utf-8 -*-
"""
DeskWidgets для ПК — программа целиком, без хостинга.

Внутри поднимается тот же сайт (../app.py, только 127.0.0.1, данные в %APPDATA%\\DeskWidgets\\data, вход не нужен):
  • окно программы со своей шапкой, в нём настройщик (static/index.html) во встроенном Edge (WebView2);
  • виджеты — окна без рамки на сетке значков рабочего стола (карточки квадратные, соседние «магнитятся» —
    layout(), то же что DW.layout), в каждом /w.html; держатся под остальными окнами, скрыты из Alt+Tab;
  • режим редактирования — прозрачный слой поверх рабочего стола (/edit.html?desk=1): окна сворачиваются,
    виджеты двигаются и меняют размер прямо на своих местах;
  • в страницы передаются нагрузка процессора, память, диск, батарея; раз в 2 с — не поменялись ли настройки.
Настройки с прежнего сайта на хостинге (если ПК был к нему подключён) переносятся при первом запуске.

Только стандартная библиотека Python (tkinter + ctypes). Сборка в exe — ../build.py.
"""
import ctypes
import base64
import hashlib
import json
import os
import platform
import queue
import re
import shutil
import socket
import struct
import subprocess
import zlib
import sys
import threading
import time
import traceback
import urllib.parse
import urllib.error
import urllib.request
import uuid
import webbrowser
import tkinter as tk
from tkinter import messagebox
from tkinter import font as tkfont
from ctypes import wintypes
import winreg

HERE = getattr(sys, "_MEIPASS", None) or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
import app as dwserver   # noqa: E402  — сайт (app.py), поднимается внутри программы

APP = "DeskWidgets"
VERSION = "2.1.0"                         # версия программы: release.py публикует её на GitHub как релиз vX.Y.Z
REPO = "junkeezxxx/deskwidgets"           # релизы: DeskWidgets-Setup.exe — им программа и обновляется
FROZEN = getattr(sys, "frozen", False)
STATIC_DIR = os.path.join(HERE, "static")
OLD_SITE = "http://78.154.103.16:17242"   # прежний сайт на хостинге — оттуда при первом запуске переносятся фото
CFG_DIR = os.path.join(os.environ.get("APPDATA") or os.path.expanduser("~"), APP)
DATA_DIR = os.path.join(CFG_DIR, "data")                # настройки, фото, значки (SQLite сайта)
STATE_PATH = os.path.join(CFG_DIR, "shell.json")       # окно программы, обои, автозапуск
CACHE_PATH = os.path.join(CFG_DIR, "cache.json")       # последний конфиг (чтобы стартовать без задержки)
LOCAL_PATH = os.path.join(CFG_DIR, "config.json")      # конфиг старой программы — переносится при первом входе
FLAG_PATH = os.path.join(CFG_DIR, "open_settings")     # вторая копия просит открыть сайт
QUIT_PATH = os.path.join(CFG_DIR, "quit")              # build.py просит закрыться перед заменой exe
LOG_PATH = os.path.join(CFG_DIR, "log.txt")              # журнал: ошибки и события (раздел «Настройки» → журнал)
WEB_DATA = os.path.join(os.environ.get("LOCALAPPDATA") or CFG_DIR, APP, "WebView2")
KEY = "#000000"   # фон окна виджета: DWM делает его прозрачным (см. dwm_transparent), страница рисуется поверх с альфой


# ================================================================ журнал
NL = "\n"


class _Log:
    """Всё, что программа печатает в stderr (и необработанные ошибки), — в LOG_PATH, по строке со временем.
    Больше 512 КБ — старое уходит в log.1.txt. В собранном exe stderr нет — без журнала это терялось."""

    def __init__(self, path, echo=None):
        self.path, self.echo, self.lock, self.buf = path, echo, threading.Lock(), ""

    def write(self, s):
        if self.echo:
            try:
                self.echo.write(s)
            except (OSError, ValueError):
                pass
        with self.lock:
            self.buf += s
            if NL not in self.buf:
                return len(s)
            done, self.buf = self.buf.rsplit(NL, 1)
            stamp = time.strftime("%d.%m %H:%M:%S ")
            try:
                if os.path.exists(self.path) and os.path.getsize(self.path) > 512 * 1024:
                    os.replace(self.path, self.path[:-4] + ".1.txt")
                with open(self.path, "a", encoding="utf-8") as f:
                    f.write("".join(stamp + ln + NL for ln in done.split(NL)))
            except OSError:
                pass
        return len(s)

    def flush(self):
        pass


def _trace(t, v, tb):
    return "".join(traceback.format_exception(t, v, tb)).rstrip()


def install_log():
    """Журнал вместо stderr + перехват необработанных ошибок (главный поток и фоновые)."""
    os.makedirs(CFG_DIR, exist_ok=True)
    sys.stderr = _Log(LOG_PATH, sys.__stderr__)
    sys.excepthook = lambda t, v, tb: print("ОШИБКА:" + NL + _trace(t, v, tb), file=sys.stderr)
    threading.excepthook = lambda a: print(f"ОШИБКА в потоке {a.thread.name if a.thread else '?'}:" + NL +
                                           _trace(a.exc_type, a.exc_value, a.exc_traceback), file=sys.stderr)
    print(f"--- запуск v{VERSION} · Windows {platform.version()} · Python {sys.version.split()[0]}", file=sys.stderr)


def log_tail(n=400):
    """Последние n строк журнала (с прошлым файлом, если текущий короткий)."""
    lines = []
    for p in (LOG_PATH[:-4] + ".1.txt", LOG_PATH):
        try:
            with open(p, encoding="utf-8", errors="replace") as f:
                lines += f.read().splitlines()
        except OSError:
            pass
    return NL.join(lines[-n:])


def private(text):
    """Без имени пользователя Windows в путях — для отчёта на GitHub."""
    home = os.path.expanduser("~")
    return text.replace(home, "%USERPROFILE%").replace(home.replace(os.sep, "/"), "%USERPROFILE%")


def report_url(note=""):
    """Новая задача на GitHub с журналом: человек сам смотрит и отправляет (или нет)."""
    tail = private(log_tail(80))
    if len(tail) > 5000:
        tail = "…" + NL + tail[-5000:]
    body = NL.join([f"**Что случилось:** {note or '(опиши, что делал и что пошло не так)'}", "",
                    f"Версия: {VERSION} · Windows {platform.version()}", "",
                    "<details><summary>Журнал</summary>", "", "```", tail, "```", "</details>"])
    return (f"https://github.com/{REPO}/issues/new?title=" + urllib.parse.quote("Проблема: ") +
            "&body=" + urllib.parse.quote(body))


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
user32.GetSystemMetrics.argtypes = [ctypes.c_int]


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


user32.SetWindowLongPtrW.restype = ctypes.c_ssize_t
user32.SetWindowLongPtrW.argtypes = [wintypes.HWND, ctypes.c_int, ctypes.c_ssize_t]


def pin_to_desktop(w):
    """Сделать рабочий стол (Progman) владельцем окна: такое окно всегда лежит над обоями и значками, даже
    после HWND_BOTTOM (в новых Windows 11 окно без владельца уходило ПОД рабочий стол и пропадало)."""
    try:
        prog = user32.FindWindowW("Progman", None)
        if prog:
            user32.SetWindowLongPtrW(hwnd_of(w), -8, prog)    # GWLP_HWNDPARENT — владелец
    except Exception:
        pass


user32.GetWindowLongPtrW.restype = ctypes.c_ssize_t
user32.GetWindowLongPtrW.argtypes = [wintypes.HWND, ctypes.c_int]
user32.IsWindow.argtypes = [wintypes.HWND]


def desktop_ready():
    """Рабочий стол уже создан Проводником (после входа в Windows или его перезапуска)?"""
    return bool(user32.FindWindowW("Progman", None) and _desktop_listview())


def send_to_bottom(w):
    """Опустить окно под все остальные — виджет «лежит» на рабочем столе."""
    try:
        user32.SetWindowPos(hwnd_of(w), wintypes.HWND(1), 0, 0, 0, 0, 0x0013)
    except Exception:
        pass


class _MARGINS(ctypes.Structure):
    _fields_ = [("l", ctypes.c_int), ("r", ctypes.c_int), ("t", ctypes.c_int), ("b", ctypes.c_int)]


def dwm_transparent(w):
    """Прозрачное окно, которое ловит мышь: рамка DWM растянута на всё окно — его чёрный фон прозрачен, а WebView2
    с прозрачным фоном рисует карточку с настоящей полупрозрачностью. (Раньше был цвет-ключ -transparentcolor —
    но тогда Windows считала окно пустым и все нажатия и наведение уходили сквозь виджет на рабочий стол.)"""
    try:
        h = hwnd_of(w)
        dwm = ctypes.WinDLL("dwmapi")
        dwm.DwmExtendFrameIntoClientArea(wintypes.HWND(h), ctypes.byref(_MARGINS(-1, -1, -1, -1)))
        for attr, val in ((33, 1), (34, 0xFFFFFFFE), (2, 1)):   # углы не скруглять, без рамки, без тени
            v = ctypes.c_uint(val)
            dwm.DwmSetWindowAttribute(wintypes.HWND(h), attr, ctypes.byref(v), 4)
    except Exception as ex:
        print("dwm:", ex, file=sys.stderr)


def no_activate(w, on):
    """WS_EX_NOACTIVATE: нажатие на виджет не делает его активным и не поднимает над окнами (кроме заметок —
    им нужна клавиатура)."""
    try:
        h = hwnd_of(w)
        ex = user32.GetWindowLongW(h, -20)
        user32.SetWindowLongW(h, -20, (ex | 0x08000000) if on else (ex & ~0x08000000))
    except Exception:
        pass


def hide_from_alttab(w):
    try:
        h = hwnd_of(w)
        user32.SetWindowLongW(h, -20, (user32.GetWindowLongW(h, -20) | 0x80) & ~0x40000)   # +TOOLWINDOW −APPWINDOW
    except Exception:
        pass


user32.IsIconic.argtypes = [wintypes.HWND]
user32.IsWindowVisible.argtypes = [wintypes.HWND]
user32.ShowWindow.argtypes = [wintypes.HWND, ctypes.c_int]
user32.GetClassNameW.argtypes = [wintypes.HWND, wintypes.LPWSTR, ctypes.c_int]


def minimize_windows():
    """Свернуть все обычные окна (как Win+M), кроме своих, — для режима редактирования на рабочем столе.
    → список свёрнутых (их потом вернуть restore_windows)."""
    out, me = [], os.getpid()
    dwm = ctypes.WinDLL("dwmapi")

    def cb(h, _):
        try:
            if not user32.IsWindowVisible(h) or user32.IsIconic(h) or user32.GetWindowLongPtrW(h, -8):
                return True
            st, ex = user32.GetWindowLongW(h, -16), user32.GetWindowLongW(h, -20)
            if not st & 0x00020000 or ex & 0x80:                     # без кнопки «свернуть» / окно-инструмент
                return True
            pid = wintypes.DWORD()
            user32.GetWindowThreadProcessId(h, ctypes.byref(pid))
            if pid.value == me:
                return True
            cl = ctypes.c_int()
            dwm.DwmGetWindowAttribute(wintypes.HWND(h), 14, ctypes.byref(cl), 4)   # DWMWA_CLOAKED — невидимые UWP
            if cl.value:
                return True
            buf = ctypes.create_unicode_buffer(64)
            user32.GetClassNameW(h, buf, 64)
            if buf.value in ("Progman", "WorkerW", "Shell_TrayWnd", "Shell_SecondaryTrayWnd"):
                return True
            out.append(h)
        except Exception:
            pass
        return True
    user32.EnumWindows(WNDENUMPROC(cb), 0)
    for h in out:
        user32.ShowWindow(h, 7)          # SW_SHOWMINNOACTIVE
    return out


class MONITORINFOEX(ctypes.Structure):
    _fields_ = [("cbSize", wintypes.DWORD), ("rcMonitor", wintypes.RECT), ("rcWork", wintypes.RECT),
                ("dwFlags", wintypes.DWORD), ("szDevice", wintypes.WCHAR * 32)]


user32.MonitorFromWindow.restype = wintypes.HANDLE
user32.MonitorFromWindow.argtypes = [wintypes.HWND, wintypes.DWORD]
user32.GetMonitorInfoW.argtypes = [wintypes.HANDLE, ctypes.POINTER(MONITORINFOEX)]
user32.GetForegroundWindow.restype = wintypes.HWND


def monitor_info(hmon):
    mi = MONITORINFOEX()
    mi.cbSize = ctypes.sizeof(mi)
    if not user32.GetMonitorInfoW(hmon, ctypes.byref(mi)):
        return None
    m, w = mi.rcMonitor, mi.rcWork
    return {"id": mi.szDevice, "rect": [m.left, m.top, m.right, m.bottom], "work": [w.left, w.top, w.right, w.bottom],
            "primary": bool(mi.dwFlags & 1)}


_MONENUM = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HANDLE, wintypes.HDC, ctypes.POINTER(wintypes.RECT), wintypes.LPARAM)
user32.MonitorFromPoint.restype = wintypes.HANDLE
user32.MonitorFromPoint.argtypes = [wintypes.POINT, wintypes.DWORD]


def monitors():
    """Все мониторы: [{id, n, rect, work, primary}], основной первым, дальше слева направо."""
    out = []
    cb = _MONENUM(lambda h, dc, r, l: out.append(monitor_info(h)) or True)
    user32.EnumDisplayMonitors(None, None, cb, 0)
    out = [m for m in out if m]
    out.sort(key=lambda m: (not m["primary"], m["rect"][0], m["rect"][1]))
    for i, m in enumerate(out):
        m["n"] = i + 1                     # номер для людей: основной — 1
    return out


def cursor_monitor():
    pt = wintypes.POINT()
    user32.GetCursorPos(ctypes.byref(pt))
    m = monitor_info(user32.MonitorFromPoint(pt, 2))
    return m and m["id"]


def fullscreen_app():
    """Что-то открыто на весь экран (игра, видео, презентация) → (True, имя класса окна) — для игрового режима."""
    st = ctypes.c_int()
    try:
        if not ctypes.windll.shell32.SHQueryUserNotificationState(ctypes.byref(st)) and st.value == 3:
            return True, "D3D на весь экран"    # QUNS_BUSY (2) бывает и без игры — не считаем
    except (AttributeError, OSError):
        pass
    h = user32.GetForegroundWindow()
    if not h:
        return False, ""
    buf = ctypes.create_unicode_buffer(64)
    user32.GetClassNameW(h, buf, 64)
    if buf.value in ("Progman", "WorkerW", "Shell_TrayWnd", "Shell_SecondaryTrayWnd", ""):
        return False, ""
    pid = wintypes.DWORD()
    user32.GetWindowThreadProcessId(h, ctypes.byref(pid))
    if pid.value == os.getpid():
        return False, ""
    r = wintypes.RECT()
    user32.GetWindowRect(h, ctypes.byref(r))
    m = monitor_info(user32.MonitorFromWindow(h, 2))
    if not m:
        return False, ""
    ml, mt, mr, mb = m["rect"]
    return (r.left <= ml and r.top <= mt and r.right >= mr and r.bottom >= mb), buf.value


def restore_windows(hwnds):
    for h in reversed(hwnds):            # снизу вверх — порядок окон как был
        if user32.IsWindow(h) and user32.IsIconic(h):
            user32.ShowWindow(h, 4)      # SW_SHOWNOACTIVATE (развёрнутые возвращаются развёрнутыми)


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


# ---------------------------------------------------------------- снимок рабочего стола для редактора на сайте
gdi32 = ctypes.windll.gdi32
user32.GetDC.restype = wintypes.HDC
user32.GetDC.argtypes = [wintypes.HWND]
user32.ReleaseDC.argtypes = [wintypes.HWND, wintypes.HDC]
user32.GetWindowRect.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.RECT)]
user32.PrintWindow.argtypes = [wintypes.HWND, wintypes.HDC, wintypes.UINT]
user32.SystemParametersInfoW.argtypes = [wintypes.UINT, wintypes.UINT, ctypes.c_void_p, wintypes.UINT]
gdi32.CreateCompatibleDC.restype = wintypes.HDC
gdi32.CreateCompatibleDC.argtypes = [wintypes.HDC]
gdi32.CreateCompatibleBitmap.restype = wintypes.HBITMAP
gdi32.CreateCompatibleBitmap.argtypes = [wintypes.HDC, ctypes.c_int, ctypes.c_int]
gdi32.SelectObject.restype = wintypes.HGDIOBJ
gdi32.SelectObject.argtypes = [wintypes.HDC, wintypes.HGDIOBJ]
gdi32.DeleteObject.argtypes = [wintypes.HGDIOBJ]
gdi32.DeleteDC.argtypes = [wintypes.HDC]
gdi32.GetDIBits.argtypes = [wintypes.HDC, wintypes.HBITMAP, wintypes.UINT, wintypes.UINT, ctypes.c_void_p,
                            ctypes.c_void_p, wintypes.UINT]


class BITMAPINFOHEADER(ctypes.Structure):
    _fields_ = [("biSize", wintypes.DWORD), ("biWidth", ctypes.c_long), ("biHeight", ctypes.c_long),
                ("biPlanes", wintypes.WORD), ("biBitCount", wintypes.WORD), ("biCompression", wintypes.DWORD),
                ("biSizeImage", wintypes.DWORD), ("biXPelsPerMeter", ctypes.c_long), ("biYPelsPerMeter", ctypes.c_long),
                ("biClrUsed", wintypes.DWORD), ("biClrImportant", wintypes.DWORD)]


def work_area(W, H):
    r = wintypes.RECT()
    if user32.SystemParametersInfoW(0x0030, 0, ctypes.byref(r), 0):   # SPI_GETWORKAREA
        return [r.left, r.top, r.right, r.bottom]
    return [0, 0, W, H]


def png_rgba(w, h, rgba):
    rows = b"".join(b"\x00" + rgba[y * w * 4:(y + 1) * w * 4] for y in range(h))

    def chunk(t, d):
        c = t + d
        return struct.pack(">I", len(d)) + c + struct.pack(">I", zlib.crc32(c) & 0xFFFFFFFF)
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(rows, 6)) + chunk(b"IEND", b""))


WALL_STYLES = {"10": "fill", "6": "fit", "2": "stretch", "22": "span", "0": "center"}


def wallpaper_info():
    """(путь к файлу обоев, {has, style, color, sig}) — для фона редактора на сайте."""
    info = {"has": False, "style": "fill", "color": "#000000", "sig": None}
    path = None
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Control Panel\Desktop") as k:
            style = str(winreg.QueryValueEx(k, "WallpaperStyle")[0])
            tile = str(winreg.QueryValueEx(k, "TileWallpaper")[0])
            wp = winreg.QueryValueEx(k, "WallPaper")[0]
        info["style"] = "tile" if tile == "1" else WALL_STYLES.get(style, "fill")
        tw = os.path.join(os.environ.get("APPDATA", ""), "Microsoft", "Windows", "Themes", "TranscodedWallpaper")
        path = tw if wp and os.path.isfile(tw) else (wp if wp and os.path.isfile(wp) else None)
    except OSError:
        pass
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Control Panel\Colors") as k:
            rgb = [int(v) for v in winreg.QueryValueEx(k, "Background")[0].split()]
        info["color"] = "#%02x%02x%02x" % tuple(rgb[:3])
    except (OSError, ValueError, TypeError):
        pass
    if path:
        st = os.stat(path)
        info["has"], info["sig"] = True, f"{st.st_size}-{int(st.st_mtime)}"
    return path, info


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


def on_ac():
    """Подключено ли питание (для виджета батареи: «заряжается»)."""
    s = SYSTEM_POWER_STATUS()
    return bool(kernel32.GetSystemPowerStatus(ctypes.byref(s)) and s.ACLineStatus == 1)


def sys_look():
    """Тема Windows для приложений (светлая/тёмная) и акцентный цвет: {"light": bool, "accent": "#rrggbb" | None}."""
    out = {"light": False, "accent": None}
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize") as k:
            out["light"] = bool(winreg.QueryValueEx(k, "AppsUseLightTheme")[0])
    except OSError:
        pass
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Software\Microsoft\Windows\DWM") as k:
            try:
                v = winreg.QueryValueEx(k, "AccentColor")[0]                  # ABGR
                out["accent"] = "#%02x%02x%02x" % (v & 255, (v >> 8) & 255, (v >> 16) & 255)
            except OSError:
                v = winreg.QueryValueEx(k, "ColorizationColor")[0]            # ARGB
                out["accent"] = "#%06x" % (v & 0xFFFFFF)
    except OSError:
        pass
    return out


def look_of(cfg, look):
    """Как DW.lookOf в core.js: общий акцент (свой цвет или как в Windows) и тема, если включено «как в Windows»."""
    a = cfg.get("accent") or ""
    return {"light": look["light"] if cfg.get("follow_system") else None,
            "accent": look.get("accent") if a == "system" else a if re.fullmatch(r"#[0-9a-fA-F]{6}", a) else None}


# виды виджетов, которым оболочка шлёт данные ПК раз в секунду
SYS_KINDS = ("system", "uptime", "battery", "player", "net", "gpu", "mixer", "toggles", "devices")

# «Плеер»: что играет — из Windows (SMTC, как плашка громкости) через PowerShell и WinRT, раз в 0,8 с одной строкой JSON;
# обложка (base64) — только при смене трека.
MEDIA_PS = r"""[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
function Await($op, [Type]$t) { $task = $asTask.MakeGenericMethod($t).Invoke($null, @($op)); [void]$task.Wait(5000); $task.Result }
$M = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
$P = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties, Windows.Media.Control, ContentType = WindowsRuntime]
$S = [Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType = WindowsRuntime]
$mgr = Await ($M::RequestAsync()) $M
$last = ''
while ($true) {
  if (-not (Get-Process -Id PARENT_PID -ErrorAction SilentlyContinue)) { exit }
  $o = @{}
  try {
    $s = $mgr.GetCurrentSession()
    if ($s) {
      $p = Await ($s.TryGetMediaPropertiesAsync()) $P
      $pb = $s.GetPlaybackInfo(); $tl = $s.GetTimelineProperties()
      $o.title = [string]$p.Title; $o.artist = [string]$p.Artist; $o.album = [string]$p.AlbumTitle
      $o.app = [string]$s.SourceAppUserModelId
      $o.playing = ([string]$pb.PlaybackStatus -eq 'Playing')
      $o.pos = [math]::Round($tl.Position.TotalSeconds, 1); $o.dur = [math]::Round($tl.EndTime.TotalSeconds, 1)
      $o.upd = $tl.LastUpdatedTime.ToUnixTimeMilliseconds()
      $key = $o.app + '|' + $o.title + '|' + $o.artist
      if ($key -ne $last) {
        $last = $key; $o.art = ''
        if ($p.Thumbnail) {
          try {
            $st = Await ($p.Thumbnail.OpenReadAsync()) $S
            $ns = [System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($st)
            $ms = New-Object IO.MemoryStream; $ns.CopyTo($ms)
            if ($ms.Length -lt 3000000) { $o.art = [Convert]::ToBase64String($ms.ToArray()); $o.mime = [string]$st.ContentType }
            $ns.Dispose()
          } catch {}
        }
      }
    } else { $last = '' }
  } catch { $o = @{err = [string]$_} }
  try { [Console]::Out.WriteLine(($o | ConvertTo-Json -Compress)); [Console]::Out.Flush() } catch { exit }
  Start-Sleep -Milliseconds 800
}
"""
VK_MEDIA = {"next": 0xB0, "prev": 0xB1, "play": 0xB3}


def media_key(a):
    """Кнопки «Плеера» — медиаклавиши: Windows сама отдаёт их текущему плееру."""
    vk = VK_MEDIA.get(a)
    if vk:
        user32.keybd_event(vk, 0, 0, 0)
        user32.keybd_event(vk, 0, 2, 0)


# ================================================================ сеть, видеокарта, пинг (для виджетов «Сеть» и «Видеокарта»)
_pdh = ctypes.WinDLL("pdh")
_pdh.PdhOpenQueryW.argtypes = [wintypes.LPCWSTR, ctypes.c_size_t, ctypes.POINTER(wintypes.HANDLE)]
_pdh.PdhAddEnglishCounterW.argtypes = [wintypes.HANDLE, wintypes.LPCWSTR, ctypes.c_size_t, ctypes.POINTER(wintypes.HANDLE)]
_pdh.PdhCollectQueryData.argtypes = [wintypes.HANDLE]
_pdh.PdhCloseQuery.argtypes = [wintypes.HANDLE]
_pdh.PdhGetFormattedCounterArrayW.restype = ctypes.c_ulong
_pdh.PdhGetFormattedCounterArrayW.argtypes = [wintypes.HANDLE, wintypes.DWORD, ctypes.POINTER(wintypes.DWORD),
                                              ctypes.POINTER(wintypes.DWORD), ctypes.c_void_p]


class _PdhItem(ctypes.Structure):
    _fields_ = [("name", wintypes.LPWSTR), ("status", wintypes.DWORD), ("value", ctypes.c_double)]


class Pdh:
    """Счётчики производительности Windows (как в диспетчере задач). paths: {ключ: английский путь с (*)}."""

    def __init__(self, paths):
        self.q = wintypes.HANDLE()
        self.c = {}
        if _pdh.PdhOpenQueryW(None, 0, ctypes.byref(self.q)):
            self.q = None
            return
        for k, p in paths.items():
            h = wintypes.HANDLE()
            if not _pdh.PdhAddEnglishCounterW(self.q, p, 0, ctypes.byref(h)):
                self.c[k] = h
        _pdh.PdhCollectQueryData(self.q)

    def read(self):
        """→ {ключ: [(экземпляр, значение)]}"""
        out = {}
        if not self.q:
            return out
        _pdh.PdhCollectQueryData(self.q)
        for k, h in self.c.items():
            size, n = wintypes.DWORD(0), wintypes.DWORD(0)
            fmt = 0x200 | 0x8000           # PDH_FMT_DOUBLE | PDH_FMT_NOCAP100
            if _pdh.PdhGetFormattedCounterArrayW(h, fmt, ctypes.byref(size), ctypes.byref(n), None) != 0x800007D2:
                out[k] = []
                continue
            buf = ctypes.create_string_buffer(size.value)
            if _pdh.PdhGetFormattedCounterArrayW(h, fmt, ctypes.byref(size), ctypes.byref(n), buf):
                out[k] = []
                continue
            items = ctypes.cast(buf, ctypes.POINTER(_PdhItem))
            out[k] = [(items[i].name or "", items[i].value) for i in range(n.value) if items[i].status in (0, 1)]
        return out

    def close(self):
        if self.q:
            _pdh.PdhCloseQuery(self.q)
            self.q = None


_icmp = ctypes.WinDLL("iphlpapi")
_icmp.IcmpCreateFile.restype = wintypes.HANDLE
_icmp.IcmpCloseHandle.argtypes = [wintypes.HANDLE]
_icmp.IcmpSendEcho.restype = wintypes.DWORD
_icmp.IcmpSendEcho.argtypes = [wintypes.HANDLE, ctypes.c_ulong, ctypes.c_void_p, wintypes.WORD, ctypes.c_void_p,
                               ctypes.c_void_p, wintypes.DWORD, wintypes.DWORD]


def ping_ms(host, timeout=1000):
    """Пинг (ICMP, без запуска ping.exe) → мс или None."""
    try:
        ip = socket.gethostbyname(host)
    except (OSError, UnicodeError):
        return None
    h = _icmp.IcmpCreateFile()
    if not h or h == wintypes.HANDLE(-1).value:
        return None
    try:
        data = b"deskwidgets"
        buf = ctypes.create_string_buffer(256)
        addr = struct.unpack("<I", socket.inet_aton(ip))[0]
        if not _icmp.IcmpSendEcho(h, addr, data, len(data), None, buf, len(buf), timeout):
            return None
        status, rtt = struct.unpack_from("<II", buf.raw, 4)
        return rtt if status == 0 else None
    finally:
        _icmp.IcmpCloseHandle(h)


def gpu_adapters():
    """Видеокарты из реестра: [(название, видеопамять в байтах)], самая «большая» первой."""
    import winreg
    out = []
    base = r"SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}"
    try:
        root = winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, base)
    except OSError:
        return out
    with root:
        for i in range(32):
            try:
                sub = winreg.EnumKey(root, i)
            except OSError:
                break
            if not sub.isdigit():
                continue
            try:
                with winreg.OpenKey(root, sub) as k:
                    name = winreg.QueryValueEx(k, "DriverDesc")[0]
                    mem = 0
                    for v in ("HardwareInformation.qwMemorySize", "HardwareInformation.MemorySize"):
                        try:
                            raw = winreg.QueryValueEx(k, v)[0]
                            mem = int.from_bytes(raw, "little") if isinstance(raw, bytes) else int(raw)
                            if mem:
                                break
                        except (OSError, ValueError):
                            pass
                    out.append((str(name), mem))
            except OSError:
                pass
    out.sort(key=lambda x: -x[1])
    return out


class Sampler:
    """Сеть (скорость, пинг) и видеокарта (загрузка, видеопамять) — в фоновом потоке раз в секунду, только пока на
    столе есть такие виджеты (и не игровой режим). Поток не трогает Tk: только поле data (читает tick_sys)."""
    PATHS = {"rx": r"\Network Interface(*)\Bytes Received/sec", "tx": r"\Network Interface(*)\Bytes Sent/sec",
             "eng": r"\GPU Engine(*)\Utilization Percentage", "vram": r"\GPU Adapter Memory(*)\Dedicated Usage"}

    def __init__(self):
        self.need, self.host, self.data, self.seen, self.thread = set(), "1.1.1.1", {}, 0, None

    def want(self, kinds, host="1.1.1.1"):
        self.need, self.host = set(kinds), host or "1.1.1.1"
        if kinds:
            self.seen = time.time()
            if not (self.thread and self.thread.is_alive()):
                self.thread = threading.Thread(target=self.run, daemon=True, name="sampler")
                self.thread.start()

    def run(self):
        pdh, gpu, pinged, png, first = None, None, 0, None, True
        try:
            pdh = Pdh(self.PATHS)
            while time.time() - self.seen < 15:
                t0 = time.time()
                v = pdh.read()
                out = {}
                if "net" in self.need:
                    if time.time() - pinged > 3:
                        pinged, png = time.time(), ping_ms(self.host)
                    out["net"] = {"down": max([x for _, x in v.get("rx", [])] or [0]),
                                  "up": max([x for _, x in v.get("tx", [])] or [0]), "ping": png, "host": self.host}
                if "gpu" in self.need:
                    if gpu is None:
                        gpu = (gpu_adapters() or [("видеокарта", 0)])[0]
                    eng = {}
                    for name, x in v.get("eng", []):    # pid_…_luid_…_phys_0_eng_3_engtype_3D → по движкам
                        key = name.split("_luid_", 1)[-1]
                        eng[key] = eng.get(key, 0) + x
                    kinds = {}
                    for key, x in eng.items():
                        t = key.rsplit("engtype_", 1)[-1]
                        kinds[t] = max(kinds.get(t, 0), x)
                    load = min(100.0, max(eng.values() or [0]))
                    used = max([x for _, x in v.get("vram", [])] or [0])
                    out["gpu"] = {"load": round(load / 100, 3), "name": gpu[0], "used": used, "total": gpu[1],
                                  "eng": {k: round(min(100, x) / 100, 3) for k, x in kinds.items() if k in
                                          ("3D", "Copy", "VideoDecode", "VideoEncode", "Compute_0", "Compute_1")}}
                if not first:                    # первый замер PDH бывает ложным (100 %)
                    self.data = out
                first = False
                time.sleep(max(0.2, 1 - (time.time() - t0)))
        except Exception as ex:
            print("sampler:", ex, file=sys.stderr)
        finally:
            if pdh:
                pdh.close()
            self.data = {}


# ---------------------------------------------------------------- подключённые устройства (виджет «Устройства»)
# Заряд: Logitech — через локальный API G HUB (ws://127.0.0.1:9010), без G HUB — напрямую по HID++ 2.0
# (приёмники LIGHTSPEED/Unifying); Bluetooth — свойство Windows «уровень заряда»; остальное (USB) — просто «подключено».

class _GUID(ctypes.Structure):
    _fields_ = [("a", wintypes.DWORD), ("b", wintypes.WORD), ("c", wintypes.WORD), ("d", ctypes.c_ubyte * 8)]


class _SPDID(ctypes.Structure):
    _fields_ = [("cbSize", wintypes.DWORD), ("guid", _GUID), ("flags", wintypes.DWORD), ("res", ctypes.c_void_p)]


class _HIDATTR(ctypes.Structure):
    _fields_ = [("Size", wintypes.ULONG), ("VendorID", wintypes.USHORT), ("ProductID", wintypes.USHORT),
                ("Ver", wintypes.USHORT)]


class _HIDCAPS(ctypes.Structure):
    _fields_ = [("Usage", wintypes.USHORT), ("UsagePage", wintypes.USHORT), ("In", wintypes.USHORT),
                ("Out", wintypes.USHORT), ("Feat", wintypes.USHORT), ("res", wintypes.USHORT * 17),
                ("n", wintypes.USHORT * 10)]


class _OVL(ctypes.Structure):
    _fields_ = [("Internal", ctypes.c_void_p), ("InternalHigh", ctypes.c_void_p), ("Offset", wintypes.DWORD),
                ("OffsetHigh", wintypes.DWORD), ("hEvent", wintypes.HANDLE)]


def _hid_api():
    """Свои экземпляры DLL — чтобы argtypes не мешали остальному коду."""
    sa, hd, k = ctypes.WinDLL("setupapi"), ctypes.WinDLL("hid"), ctypes.WinDLL("kernel32")
    sa.SetupDiGetClassDevsW.restype = ctypes.c_void_p
    sa.SetupDiGetClassDevsW.argtypes = [ctypes.POINTER(_GUID), wintypes.LPCWSTR, wintypes.HWND, wintypes.DWORD]
    sa.SetupDiEnumDeviceInterfaces.argtypes = [ctypes.c_void_p, ctypes.c_void_p, ctypes.POINTER(_GUID), wintypes.DWORD,
                                               ctypes.POINTER(_SPDID)]
    sa.SetupDiGetDeviceInterfaceDetailW.argtypes = [ctypes.c_void_p, ctypes.POINTER(_SPDID), ctypes.c_void_p,
                                                    wintypes.DWORD, ctypes.POINTER(wintypes.DWORD), ctypes.c_void_p]
    sa.SetupDiDestroyDeviceInfoList.argtypes = [ctypes.c_void_p]
    k.CreateFileW.restype = wintypes.HANDLE
    k.CreateFileW.argtypes = [wintypes.LPCWSTR, wintypes.DWORD, wintypes.DWORD, ctypes.c_void_p, wintypes.DWORD,
                              wintypes.DWORD, wintypes.HANDLE]
    k.CreateEventW.restype = wintypes.HANDLE
    k.CreateEventW.argtypes = [ctypes.c_void_p, wintypes.BOOL, wintypes.BOOL, wintypes.LPCWSTR]
    k.ReadFile.argtypes = [wintypes.HANDLE, ctypes.c_void_p, wintypes.DWORD, ctypes.c_void_p, ctypes.POINTER(_OVL)]
    k.WriteFile.argtypes = [wintypes.HANDLE, ctypes.c_void_p, wintypes.DWORD, ctypes.c_void_p, ctypes.POINTER(_OVL)]
    k.GetOverlappedResult.argtypes = [wintypes.HANDLE, ctypes.POINTER(_OVL), ctypes.POINTER(wintypes.DWORD), wintypes.BOOL]
    k.WaitForSingleObject.argtypes = [wintypes.HANDLE, wintypes.DWORD]
    k.CancelIo.argtypes = [wintypes.HANDLE]
    k.CloseHandle.argtypes = [wintypes.HANDLE]
    hd.HidD_GetHidGuid.argtypes = [ctypes.POINTER(_GUID)]
    hd.HidD_GetAttributes.argtypes = [wintypes.HANDLE, ctypes.POINTER(_HIDATTR)]
    hd.HidD_GetPreparsedData.argtypes = [wintypes.HANDLE, ctypes.POINTER(ctypes.c_void_p)]
    hd.HidD_FreePreparsedData.argtypes = [ctypes.c_void_p]
    hd.HidP_GetCaps.argtypes = [ctypes.c_void_p, ctypes.POINTER(_HIDCAPS)]
    return sa, hd, k


class _HidPP:
    """Длинные отчёты HID++ (0x11, 20 байт) через интерфейс приёмника FF00:0002."""

    def __init__(self, api, h, outlen):
        self.sa, self.hd, self.k = api
        self.h, self.outlen = h, outlen
        self.ev = self.k.CreateEventW(None, True, False, None)

    def close(self):
        self.k.CloseHandle(self.ev)
        self.k.CloseHandle(self.h)

    def _io(self, write, data=None, ms=500):
        buf = ctypes.create_string_buffer(bytes(data).ljust(self.outlen, b"\0") if write else 64)
        o, n = _OVL(), wintypes.DWORD()
        o.hEvent = self.ev
        (self.k.WriteFile if write else self.k.ReadFile)(self.h, buf, self.outlen if write else 64, None, ctypes.byref(o))
        if self.k.WaitForSingleObject(self.ev, ms) != 0:
            self.k.CancelIo(self.h)
            self.k.GetOverlappedResult(self.h, ctypes.byref(o), ctypes.byref(n), True)
            return None
        if not self.k.GetOverlappedResult(self.h, ctypes.byref(o), ctypes.byref(n), False):
            return None
        return buf.raw[:n.value]

    def req(self, idx, feat, fn, *params, wait=0.5):
        if self._io(True, [0x11, idx, feat, (fn << 4) | 0x0A] + list(params)) is None:
            return None
        end = time.time() + wait
        while time.time() < end:
            r = self._io(False, ms=int((end - time.time()) * 1000) + 1)
            if not r:
                return None
            if len(r) >= 4 and r[1] == idx and r[0] in (0x10, 0x11):
                if r[2] == 0xFF or (r[2] == 0x8F and r[3] == feat):     # ошибка HID++ 2.0 / 1.0
                    return None
                if r[2] == feat and (r[3] & 0x0F) == 0x0A:
                    return r[4:]
        return None


_HIDPP_TYPES = {0: "keyboard", 3: "mouse", 4: "mouse", 5: "mouse", 8: "headset", 11: "gamepad", 12: "gamepad"}


def hidpp_devices():
    """Беспроводные устройства Logitech за приёмниками: [{name, kind, bat, chg}] (спящие не отвечают — их нет)."""
    api = _hid_api()
    sa, hd, k = api
    g = _GUID()
    hd.HidD_GetHidGuid(ctypes.byref(g))
    hs = sa.SetupDiGetClassDevsW(ctypes.byref(g), None, None, 0x12)
    paths, i = [], 0
    while True:
        d = _SPDID()
        d.cbSize = ctypes.sizeof(_SPDID)
        if not sa.SetupDiEnumDeviceInterfaces(hs, None, ctypes.byref(g), i, ctypes.byref(d)):
            break
        i += 1
        n = wintypes.DWORD()
        sa.SetupDiGetDeviceInterfaceDetailW(hs, ctypes.byref(d), None, 0, ctypes.byref(n), None)
        buf = ctypes.create_string_buffer(max(8, n.value))
        ctypes.cast(buf, ctypes.POINTER(wintypes.DWORD))[0] = 8 if ctypes.sizeof(ctypes.c_void_p) == 8 else 6
        if sa.SetupDiGetDeviceInterfaceDetailW(hs, ctypes.byref(d), buf, n, None, None):
            p = ctypes.wstring_at(ctypes.addressof(buf) + 4)
            if "vid_046d" in p.lower():
                paths.append(p)
    sa.SetupDiDestroyDeviceInfoList(hs)
    out = []
    for p in paths:
        h = k.CreateFileW(p, 0xC0000000, 3, None, 3, 0x40000000, None)
        if not h or h == wintypes.HANDLE(-1).value:
            continue
        pp, caps = ctypes.c_void_p(), _HIDCAPS()
        if hd.HidD_GetPreparsedData(h, ctypes.byref(pp)):
            hd.HidP_GetCaps(pp, ctypes.byref(caps))
            hd.HidD_FreePreparsedData(pp)
        if caps.UsagePage != 0xFF00 or caps.Usage != 2 or caps.Out < 20:
            k.CloseHandle(h)
            continue
        dev = _HidPP(api, h, caps.Out)
        try:
            for idx in list(range(1, 7)) + [0xFF]:
                if not dev.req(idx, 0, 1, wait=0.3):            # root.ping — нет ответа: слота нет или устройство спит
                    continue
                feat = lambda fid: (dev.req(idx, 0, 0, fid >> 8, fid & 0xFF) or [0])[0]
                item = {"name": "", "kind": "other", "bat": None, "chg": False, "conn": "wireless"}
                fi = feat(0x0005)
                if fi:
                    r = dev.req(idx, fi, 0)
                    ln, name = (r[0] if r else 0), b""
                    for off in range(0, ln, 16):
                        r = dev.req(idx, fi, 1, off)
                        if not r:
                            break
                        name += bytes(r[:16])
                    item["name"] = name[:ln].decode("utf-8", "replace").strip("\0 ")
                    r = dev.req(idx, fi, 2)
                    if r:
                        item["kind"] = _HIDPP_TYPES.get(r[0], "other")
                fi = feat(0x1004)
                if fi:
                    r = dev.req(idx, fi, 1)
                    if r:
                        item["bat"], item["chg"] = r[0], r[2] in (1, 2, 3)
                else:
                    fi = feat(0x1000)
                    if fi:
                        r = dev.req(idx, fi, 0)
                        if r:
                            item["bat"], item["chg"] = r[0] or None, r[2] in (1, 2, 3)
                    else:
                        fi = feat(0x1001)
                        if fi:
                            r = dev.req(idx, fi, 0)
                            if r:
                                mv = (r[0] << 8) | r[1]
                                item["bat"] = max(0, min(100, round((mv - 3500) / 7)))   # 3,5…4,2 В
                                item["chg"] = bool(r[2] & 0x80)
                if item["name"] or item["bat"] is not None:
                    item["name"] = item["name"] or "Logitech"
                    out.append(item)
        finally:
            dev.close()
    return out


def _ws_frame(sock):
    def need(n):
        b = b""
        while len(b) < n:
            c = sock.recv(n - len(b))
            if not c:
                raise EOFError
            b += c
        return b
    a, b = need(2)
    n = b & 0x7F
    if n == 126:
        n = struct.unpack(">H", need(2))[0]
    elif n == 127:
        n = struct.unpack(">Q", need(8))[0]
    return a & 0x0F, need(n)


GHUB_THUMBS = {}     # имя устройства (как в G HUB, нижний регистр) → картинка из G HUB


def ghub_thumb(name):
    """Файл картинки G HUB (core_assets/thumbnails/<name>) в его папке depots или None."""
    if not re.fullmatch(r"[\w.-]+\.png", name or ""):
        return None
    root = os.path.join(os.environ.get("ProgramData", r"C:\ProgramData"), "LGHUB", "depots")
    try:
        for dep in os.listdir(root):
            f = os.path.join(root, dep, "core_assets", "thumbnails", name)
            if os.path.isfile(f):
                return f
    except OSError:
        pass
    return None


def device_image(name):
    """Картинка устройства из G HUB → копия в data/devimg/<sha1>.png, ключ или None."""
    low = name.lower()
    f = GHUB_THUMBS.get(low) or next((v for k, v in GHUB_THUMBS.items() if len(k) >= 4 and k in low), None)
    if not f:
        return None
    try:
        with open(f, "rb") as fh:
            data = fh.read()
        key = hashlib.sha1(data).hexdigest()
        out = os.path.join(DATA_DIR, "devimg", key + ".png")
        if not os.path.exists(out):
            os.makedirs(os.path.dirname(out), exist_ok=True)
            with open(out, "wb") as fh:
                fh.write(data)
        return key
    except OSError:
        return None


def ghub_devices():
    """Устройства из G HUB (его локальный websocket): [{name, kind, bat, chg, hrs}] или None, если G HUB не запущен."""
    try:
        s = socket.create_connection(("127.0.0.1", 9010), timeout=1.5)
    except OSError:
        return None
    try:
        s.settimeout(3)
        key = base64.b64encode(os.urandom(16)).decode()
        s.sendall(("GET / HTTP/1.1\r\nHost: localhost:9010\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
                   f"Origin: file://\r\nSec-WebSocket-Key: {key}\r\nSec-WebSocket-Protocol: json\r\n"
                   "Sec-WebSocket-Version: 13\r\n\r\n").encode())
        hdr = b""
        while b"\r\n\r\n" not in hdr:
            c = s.recv(1)
            if not c:
                return None
            hdr += c
        if b" 101 " not in hdr.split(b"\r\n")[0]:
            return None

        def send(path):
            d, m = json.dumps({"msgId": "", "verb": "GET", "path": path}).encode(), os.urandom(4)
            ln = bytes([0x80 | len(d)]) if len(d) < 126 else bytes([0xFE]) + struct.pack(">H", len(d))
            s.sendall(b"\x81" + ln + m + bytes(x ^ m[i % 4] for i, x in enumerate(d)))
        send("/devices/list")
        devs, all_devs, bats, wait, end = None, [], {}, set(), time.time() + 4
        while time.time() < end and (devs is None or wait):
            op, data = _ws_frame(s)
            if op == 8:
                break
            if op != 1:
                continue
            j = json.loads(data)
            path, pl = j.get("path") or "", j.get("payload") or {}
            if path == "/devices/list" and devs is None:
                all_devs = pl.get("deviceInfos") or []
                devs = [d for d in all_devs if d.get("state") == "ACTIVE"]
                for d in devs:
                    wait.add(d["id"])
                    send(f"/battery/{d['id']}/state")
            elif path.startswith("/battery/"):
                did = path.split("/")[2]
                wait.discard(did)
                if pl.get("percentage") is not None:
                    bats[did] = pl
        for d in all_devs:            # картинки устройств из G HUB (лежат у него на диске): имя → путь
            th = str(d.get("thumbnail") or "")
            f = ghub_thumb(th.rsplit("/", 1)[-1]) if th else None
            if f:
                for n in (d.get("displayName"), d.get("extendedDisplayName")):
                    if n:
                        GHUB_THUMBS[n.lower()] = f
        kinds = {"MOUSE": "mouse", "KEYBOARD": "keyboard", "HEADSET": "headset", "SPEAKER": "audio",
                 "MICROPHONE": "mic", "CAMERA": "camera", "WEBCAM": "camera", "GAMEPAD": "gamepad", "WHEEL": "gamepad"}
        out = []
        for d in devs or []:
            b = bats.get(d["id"])
            if not b:
                continue                  # без заряда — покажется как USB-устройство
            hrs = b.get("mileage")
            out.append({"name": d.get("displayName") or d.get("extendedDisplayName") or "Logitech",
                        "kind": kinds.get(d.get("deviceType"), "other"), "bat": round(b["percentage"]),
                        "chg": bool(b.get("charging")), "full": bool(b.get("fullyCharged")),
                        "hrs": round(hrs, 1) if isinstance(hrs, (int, float)) and hrs > 0 and not b.get("charging") else None,
                        "conn": "wireless"})
        return out
    except (OSError, ValueError, EOFError):
        return None
    finally:
        s.close()


class _DEVPKEY(ctypes.Structure):
    _fields_ = [("fmtid", _GUID), ("pid", wintypes.ULONG)]


class _SPDEVINFO(ctypes.Structure):
    _fields_ = [("cbSize", wintypes.DWORD), ("guid", _GUID), ("inst", wintypes.DWORD), ("res", ctypes.c_void_p)]


def _pkey(guid, pid):
    u = uuid.UUID(guid)
    k = _DEVPKEY()
    k.fmtid.a, k.fmtid.b, k.fmtid.c = u.fields[0], u.fields[1], u.fields[2]
    for i, x in enumerate(u.bytes[8:]):
        k.fmtid.d[i] = x
    k.pid = pid
    return k


_DP = "a45c254e-df1c-4efd-8020-67d146a850e0"
_PKEYS = {"desc": (_DP, 2), "mfr": (_DP, 13), "fname": (_DP, 14), "cls": (_DP, 9),
          "bus": ("540b947e-8b40-45bc-a8a2-6a0b894cbda2", 4), "cont": ("8c7ed206-3f8a-4827-b3ab-ae9e1faefc6c", 2),
          "bat": ("104ea319-6ee2-4701-bd47-8ddbf425bbe5", 2), "conn": ("83da6326-97a6-4088-9453-a1923f573b29", 15)}


def pnp_list():
    """Все присутствующие устройства (SetupAPI): [{iid, desc, fname, cls, mfr, bus, cont, bat, conn}]."""
    sa = ctypes.WinDLL("setupapi")
    sa.SetupDiGetClassDevsW.restype = ctypes.c_void_p
    sa.SetupDiGetClassDevsW.argtypes = [ctypes.c_void_p, wintypes.LPCWSTR, wintypes.HWND, wintypes.DWORD]
    sa.SetupDiEnumDeviceInfo.argtypes = [ctypes.c_void_p, wintypes.DWORD, ctypes.POINTER(_SPDEVINFO)]
    sa.SetupDiGetDeviceInstanceIdW.argtypes = [ctypes.c_void_p, ctypes.POINTER(_SPDEVINFO), ctypes.c_wchar_p,
                                               wintypes.DWORD, ctypes.POINTER(wintypes.DWORD)]
    sa.SetupDiGetDevicePropertyW.argtypes = [ctypes.c_void_p, ctypes.POINTER(_SPDEVINFO), ctypes.POINTER(_DEVPKEY),
                                             ctypes.POINTER(wintypes.ULONG), ctypes.c_void_p, wintypes.DWORD,
                                             ctypes.POINTER(wintypes.DWORD), wintypes.DWORD]
    sa.SetupDiDestroyDeviceInfoList.argtypes = [ctypes.c_void_p]
    keys = {n: _pkey(*v) for n, v in _PKEYS.items()}
    hs = sa.SetupDiGetClassDevsW(None, None, None, 0x6)       # DIGCF_PRESENT | DIGCF_ALLCLASSES
    out, i, buf = [], 0, ctypes.create_string_buffer(2048)
    try:
        while True:
            d = _SPDEVINFO()
            d.cbSize = ctypes.sizeof(_SPDEVINFO)
            if not sa.SetupDiEnumDeviceInfo(hs, i, ctypes.byref(d)):
                break
            i += 1
            iid = ctypes.create_unicode_buffer(512)
            if not sa.SetupDiGetDeviceInstanceIdW(hs, ctypes.byref(d), iid, 512, None):
                continue
            rec = {"iid": iid.value}
            for n, k in keys.items():
                t, sz = wintypes.ULONG(), wintypes.DWORD()
                if not sa.SetupDiGetDevicePropertyW(hs, ctypes.byref(d), ctypes.byref(k), ctypes.byref(t), buf,
                                                    len(buf), ctypes.byref(sz), 0):
                    continue
                if t.value == 0x12:                       # DEVPROP_TYPE_STRING
                    rec[n] = ctypes.wstring_at(buf)
                elif t.value == 0x0D:                     # GUID
                    rec[n] = bytes(buf.raw[:16]).hex()
                elif t.value == 0x03:                     # BYTE
                    rec[n] = buf.raw[0]
                elif t.value == 0x11:                     # BOOLEAN
                    rec[n] = buf.raw[0] != 0
            out.append(rec)
    finally:
        sa.SetupDiDestroyDeviceInfoList(hs)
    return out


def _dev_kind(text, classes, name=""):
    """Тип устройства по именам его частей и классам драйверов; name — своё имя (важнее имён частей)."""
    t = text.lower()
    if classes & {"camera", "image"}:
        return "camera"
    if "receiver" in t or "dongle" in t:
        return "receiver"
    if classes & {"xnacomposite"} or any(w in t for w in ("gamepad", "game controller", "joystick", "геймпад", "xbox controller",
                                                           "dualsense", "dualshock", "wireless controller")):
        return "gamepad"
    if classes & {"audioendpoint", "media"} or any(w in t for w in ("headset", "headphone", "speaker", "microphone")):
        if any(w in t for w in ("headset", "headphone", "earphone", "наушник", "buds", "airpods")):
            return "headset"
        if any(w in t for w in ("microphone", "микрофон", " mic")):
            return "mic"
        return "audio"
    own = t[:len(name)] if name else t
    if "mouse" in own or "мышь" in own:
        return "mouse"
    if "keyboard" in own or "клавиатур" in own or "keyboard" in classes:
        return "keyboard"
    if "mouse" in classes:
        return "mouse"
    if "phone" in t or "android" in t or "iphone" in t:
        return "phone"
    if classes & {"bluetooth", "net", "system", "diskdrive", "usbdevice"} or "hub" in t:
        return ""
    return "other"


def pnp_devices():
    """USB- и Bluetooth-устройства: [{id, name, kind, bat, chg, conn}]."""
    allv = pnp_list()
    sub = {}
    for d in allv:
        m = re.search(r"VID_([0-9A-F]{4})&PID_([0-9A-F]{4})", d["iid"], re.I)
        if m:
            sub.setdefault((m.group(1) + m.group(2)).upper(), []).append(d)
    res, seen = [], set()
    for d in allv:
        m = re.match(r"USB\\VID_([0-9A-F]{4})&PID_([0-9A-F]{4})\\", d["iid"], re.I)
        if not m:
            continue
        vp = (m.group(1) + m.group(2)).upper()
        if vp in seen:
            continue
        seen.add(vp)
        kids = sub.get(vp, [])
        classes = {str(x.get("cls") or "").lower() for x in kids}
        names = " ".join(str(x.get("fname") or x.get("desc") or "") for x in kids)
        name = str(d.get("bus") or "").strip()
        if not name or name.lower().startswith(("usb ", "hid")) and "receiver" not in name.lower():
            good = [x.get("fname") or x.get("desc") for x in kids if str(x.get("cls")) in ("MEDIA", "Camera", "Image")]
            name = str((good[0] if good else name or d.get("fname") or d.get("desc") or "")).strip()
        kind = _dev_kind(name + " " + names, classes, name)
        if not kind or not name or "virtual" in name.lower():
            continue
        mfr = str(d.get("mfr") or "").strip()
        if kind == "receiver" and mfr and not mfr.startswith("(") and mfr.lower() not in name.lower():
            name = mfr + " " + name
        res.append({"id": "usb:" + vp, "name": name, "kind": kind, "bat": None, "chg": False,
                    "conn": "wireless" if any(w in name.lower() for w in ("wireless", "receiver", "lightspeed", "dongle"))
                    else "wired", "vid": vp[:4]})
    groups = {}
    for d in allv:
        iid = d["iid"].upper()
        if not iid.startswith(("BTHENUM\\", "BTHLE\\", "BTHLEDEVICE\\")):
            continue
        g = groups.setdefault(d.get("cont") or iid, {"names": [], "bat": None, "conn": None, "cls": set()})
        nm = d.get("fname") or d.get("desc") or ""
        if iid.startswith(("BTHENUM\\DEV_", "BTHLE\\DEV_")):
            g["names"].insert(0, nm)
        elif nm:
            g["names"].append(nm)
        g["cls"].add(str(d.get("cls") or "").lower())
        if isinstance(d.get("bat"), int):
            g["bat"] = max(g["bat"] or 0, d["bat"])
        if isinstance(d.get("conn"), bool):
            g["conn"] = bool(g["conn"]) or d["conn"]
    for cid, g in groups.items():
        name = next((n for n in g["names"] if n and "enumerator" not in n.lower() and "gatt" not in n.lower()), "")
        if not name or g["conn"] is False or (g["conn"] is None and g["bat"] is None):
            continue
        kind = _dev_kind(name, g["cls"] - {"bluetooth"}) or "other"
        res.append({"id": "bt:" + cid, "name": name, "kind": kind if kind != "receiver" else "other",
                    "bat": g["bat"], "chg": False, "conn": "bt"})
    return res


# ---------------------------------------------------------------- модуль панели задач (dwtaskbar.dll)
# Своя панель без Windhawk: программа загружает dwtaskbar.dll в explorer.exe штатным интерфейсом
# XAML Diagnostics (InitializeXamlDiagnosticsEx — им же пользуется Visual Studio). DLL получает дерево
# элементов панели и меняет его. Этап 1 — только надёжная загрузка и подключение; перекраска и свои
# элементы — дальше. По умолчанию выключено (state["taskbar"]); при подозрении на падения Проводника
# модуль сам себя отключает (state["taskbar_crash"]).

_CLSID_DWTAP = "d8e3a1c2-4b7f-4e21-9c3a-7f1b2e5d6a90"

# Стиль панели «островами» (упрощённый DockLike): dwtaskbar.dll читает это из %APPDATA%\DeskWidgets\taskbar\style.txt
# и перечитывает при изменении файла. Селектор — цепочка «Тип#Имя>Тип#Имя» (последний — сам элемент, раньше — предки),
# несколько через запятую. Свойства: background/fill/stroke/foreground/borderbrush (цвет), cornerRadius/margin/padding/
# borderthickness (число или l,t,r,b), width(auto|число)/minwidth/height, halign/valign, visibility, radiusx/radiusy.
TASKBAR_STYLE = """\
// DeskWidgets — панель задач 1:1 с темой DockLike (статичные части; @-состояния — отдельно), без Windhawk.
// Центровку DockLike заменяет LayoutCenter в DLL; трей остаётся справа штатной раскладкой.
#BackgroundFill visibility=collapsed
#BackgroundStroke visibility=collapsed
// Остров центра — внутренний Grid у TaskbarBackground (ширину/положение ставит LayoutCenter; высота как у трея — отступ 4).
Taskbar.TaskbarFrame>Grid#RootGrid>Taskbar.TaskbarBackground>Grid background=#F20C0C0C cornerRadius=8 borderthickness=1 borderbrush=#FF3A3A3A margin=0,4,0,4
// Трей — свой остров справа (вместе с часами).
#SystemTrayFrameGrid background=#F20C0C0C cornerRadius=8 borderthickness=1 borderbrush=#FF3A3A3A margin=0,4,6,4 padding=4,0,4,0
// Окно скрытых значков — в том же стиле.
#OverflowFlyoutBackgroundBorder background=#F20C0C0C cornerRadius=8 borderthickness=1 borderbrush=#FF3A3A3A
// Убрать полоску «свернуть всё» у края.
#ShowDesktopStack visibility=collapsed
// Скругление кнопок панели и трея + подсветка кнопок трея при наведении/нажатии.
#BackgroundElement cornerRadius=4
#BackgroundBorder cornerRadius=6 hover=#1FFFFFFF press=#2EFFFFFF
// Логотип Пуска картинкой (обычный серый, при наведении — белый); штатный анимированный значок прячем.
Taskbar.ExperienceToggleButton#LaunchListButton>Taskbar.TaskListButtonPanel>Grid>Border#BackgroundElement,Taskbar.ExperienceToggleButton#LaunchListButton>Taskbar.TaskListButtonPanel>Border#BackgroundElement cornerRadius=6 bgimage={START} bgimagehover={STARTHOVER}
Taskbar.ExperienceToggleButton#LaunchListButton>Taskbar.TaskListButtonPanel>Grid>AnimatedVisualPlayer#Icon,Taskbar.ExperienceToggleButton#LaunchListButton>Taskbar.TaskListButtonPanel>AnimatedVisualPlayer#Icon visibility=collapsed
// Индикатор запущенной программы — серая точка 3×3 (красную-активную не делаем).
#RunningIndicator fill=#FF8A8A8A height=3 width=3 radiusx=0 radiusy=0
// Иконки приложений чуть меньше.
Windows.UI.Xaml.Controls.Grid#IconPanel>Image#Icon width=20 height=20
// Значки трея плотнее.
#NotifyItemIcon minwidth=28
SystemTray.ChevronIconView minwidth=28
// Шрифты CMD (Departure Mono если установлен, иначе Consolas).
#LabelControl fontfamily=Departure_Mono,Consolas fontsize=11
#TimeInnerTextBlock fontfamily=Departure_Mono,Consolas foreground=#FFE6E6E6 fontsize=11
#DateInnerTextBlock fontfamily=Departure_Mono,Consolas foreground=#FF8A8A8A fontsize=11
#LanguageInnerTextBlock>TextBlock#InnerTextBlock fontfamily=Departure_Mono,Consolas fontsize=11
"""


def write_taskbar_style(force=False):
    """Записать файл стиля панели (если нет или force). Пользователь может править его вручную — тогда не затираем."""
    path = os.path.join(CFG_DIR, "taskbar", "style.txt")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    if force or not os.path.exists(path):
        def pic(n):          # абсолютный путь к картинке; пробелы → %20 (значение в стиле без пробелов)
            return os.path.join(CFG_DIR, "taskbar", n).replace(" ", "%20")
        text = TASKBAR_STYLE.replace("{START}", pic("start.png")).replace("{STARTHOVER}", pic("start-hover.png"))
        with open(path, "w", encoding="utf-8") as f:
            f.write(text)


def font_dir():
    return os.path.join(os.environ.get("LOCALAPPDATA", ""), "Microsoft", "Windows", "Fonts")


def install_departure_font():
    """Поставить Departure Mono для пользователя (без прав админа), чтобы шрифт видел explorer (панель задач).
    Копия в %LOCALAPPDATA%\\Microsoft\\Windows\\Fonts + запись в реестр HKCU + WM_FONTCHANGE."""
    src = os.path.join(HERE, "static", "fonts", "DepartureMono-Regular.otf")
    if not os.path.isfile(src) or not os.environ.get("LOCALAPPDATA"):
        return
    name = "Departure Mono (OpenType)"
    dst = os.path.join(font_dir(), "DepartureMono-Regular.otf")
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Software\Microsoft\Windows NT\CurrentVersion\Fonts") as k:
            cur, _ = winreg.QueryValueEx(k, name)
        if cur and os.path.isfile(cur if os.path.isabs(cur) else os.path.join(font_dir(), cur)):
            return                                  # уже установлен
    except OSError:
        pass
    try:
        os.makedirs(font_dir(), exist_ok=True)
        if not os.path.exists(dst):
            shutil.copyfile(src, dst)
        with winreg.CreateKeyEx(winreg.HKEY_CURRENT_USER, r"Software\Microsoft\Windows NT\CurrentVersion\Fonts", 0,
                                winreg.KEY_SET_VALUE) as k:
            winreg.SetValueEx(k, name, 0, winreg.REG_SZ, dst)
        gdi32.AddFontResourceW(dst)
        user32.SendMessageTimeoutW(0xFFFF, 0x001D, 0, 0, 2, 1000, ctypes.byref(ctypes.c_size_t()))  # WM_FONTCHANGE
    except OSError as ex:
        print("шрифт Departure:", ex, file=sys.stderr)


def _start_png(color, plate, S=48):
    """PNG логотипа Пуска (4 квадрата Windows), как в windhawk/make_assets: обычный серый / белый на подложке."""
    scale = S / 40.0
    sq, gap = round(8 * scale), max(1, round(scale))
    L = 2 * sq + gap
    o = (S - L) // 2
    ss = 4

    def cover(x, y):          # доля пикселя под скруглённой подложкой (сглаживание ss×ss)
        n = 0
        for sy in range(ss):
            for sx in range(ss):
                px, py = x + (sx + .5) / ss, y + (sy + .5) / ss
                x0, y0, x1, y1, r = 2 * scale, 2 * scale, S - 2 * scale, S - 2 * scale, 6 * scale
                if not (x0 <= px <= x1 and y0 <= py <= y1):
                    continue
                cx, cy = min(max(px, x0 + r), x1 - r), min(max(py, y0 + r), y1 - r)
                if (px - cx) ** 2 + (py - cy) ** 2 <= r * r:
                    n += 1
        return n / ss / ss

    rows = []
    for y in range(S):
        row = bytearray(b"\x00")
        for x in range(S):
            a = cover(x, y) * 0.08 if plate else 0.0
            c = (255, 255, 255)
            inx, iny = x - o, y - o
            if 0 <= inx < L and 0 <= iny < L and (inx < sq or inx >= sq + gap) and (iny < sq or iny >= sq + gap):
                c, a = color, 1.0
            row += bytes((*c, round(a * 255)))
        rows.append(bytes(row))

    def chunk(t, d):
        return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xFFFFFFFF)
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", S, S, 8, 6, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(b"".join(rows), 9)) + chunk(b"IEND", b""))


def write_start_assets():
    """Картинки логотипа Пуска для модуля панели (обычная и при наведении); без красной-активной — её не делаем."""
    d = os.path.join(CFG_DIR, "taskbar")
    os.makedirs(d, exist_ok=True)
    for name, color, plate in (("start", (0xE6, 0xE6, 0xE6), False), ("start-hover", (255, 255, 255), True)):
        p = os.path.join(d, name + ".png")
        if not os.path.exists(p):
            with open(p, "wb") as f:
                f.write(_start_png(color, plate))


def taskbar_dll_src():
    """Путь к вшитой dwtaskbar.dll (в exe — рядом в HERE/taskbar; из исходника — taskbar/build)."""
    for p in (os.path.join(HERE, "taskbar", "dwtaskbar.dll"),
              os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "taskbar", "build", "dwtaskbar.dll")):
        if os.path.isfile(p):
            return p
    return None


def explorer_pid():
    """pid Проводника, которому принадлежит панель задач (окно Shell_TrayWnd)."""
    tray = user32.FindWindowW("Shell_TrayWnd", None)
    if not tray:
        return 0
    pid = wintypes.DWORD()
    user32.GetWindowThreadProcessId(tray, ctypes.byref(pid))
    return pid.value


def restart_explorer():
    """Перезапустить Проводник — единственный способ выгрузить наш модуль панели (DLL сама не выгружается).
    Нужно при выключении панели задач."""
    try:
        subprocess.run(["taskkill", "/f", "/im", "explorer.exe"], capture_output=True, timeout=10,
                       creationflags=0x08000000)
    except (OSError, subprocess.SubprocessError):
        pass
    for _ in range(20):                       # Windows обычно сам поднимает оболочку; если нет — запустим
        if explorer_pid():
            return
        time.sleep(0.3)
    try:
        subprocess.Popen(["explorer.exe"])
    except OSError:
        pass


def inject_taskbar(pid, dll_path):
    """Загрузить dwtaskbar.dll в Проводник и подключить к XAML панели. True при S_OK.
    Выполнять в отдельном STA-потоке (CoInitialize + COM). Подключение одноразовое на запуск Проводника."""
    try:
        xaml = ctypes.WinDLL("Windows.UI.Xaml.dll")
    except OSError:
        return False
    f = xaml.InitializeXamlDiagnosticsEx
    f.restype = ctypes.HRESULT
    f.argtypes = [wintypes.LPCWSTR, wintypes.DWORD, wintypes.LPCWSTR, wintypes.LPCWSTR, _GUID, wintypes.LPCWSTR]
    _ole32.CoInitializeEx(None, 2)
    for _ in range(6):
        try:
            f("VisualDiagConnection1", pid, None, dll_path, _guid(_CLSID_DWTAP), "")
            return True
        except OSError:
            time.sleep(1.0)
    return False


class DeviceWatch:
    """Поток: раз в 45 с собирает устройства и заряд, пока на столе есть виджет «Устройства» (data читает tick_sys)."""

    def __init__(self):
        self.on, self.seen, self.data, self.thread = False, 0, None, None

    def want(self, on):
        if not on:
            return
        self.seen = time.time()
        if not (self.thread and self.thread.is_alive()):
            self.thread = threading.Thread(target=self.run, daemon=True, name="devices")
            self.thread.start()

    def poll(self):
        logi = ghub_devices()
        if logi is None:
            try:
                logi = hidpp_devices()
            except Exception as ex:
                print("hid++:", ex, file=sys.stderr)
                logi = []
        try:
            pnp = pnp_devices()
        except Exception as ex:
            print("устройства:", ex, file=sys.stderr)
            pnp = []
        names = {d["name"].lower() for d in logi}
        out = [dict(d, id="logi:" + d["name"]) for d in logi]
        for d in pnp:
            if d["kind"] == "receiver" and logi and d.get("vid") == "046D":
                continue                  # приёмник Logitech — уже видны устройства за ним
            if d["name"].lower() in names:
                continue
            d.pop("vid", None)
            out.append(d)
        for d in out:
            d["img"] = device_image(d["name"])
        try:                       # список — и для настройщика (выбор картинок): /api/devices
            with open(os.path.join(DATA_DIR, "devices.json"), "w", encoding="utf-8") as fh:
                json.dump({"t": time.time(), "devs": out}, fh, ensure_ascii=False)
        except OSError:
            pass
        return out

    def run(self):
        last = 0
        while time.time() - self.seen < 15:
            if time.time() - last >= 45:
                last = time.time()
                try:
                    self.data = self.poll()
                except Exception as ex:
                    print("устройства:", ex, file=sys.stderr)
            time.sleep(1)
        self.data = None


class MediaWatch:
    """Фоновый PowerShell, который сообщает, что играет. Работает, только пока на столе есть «Плеер».
    Поток чтения не трогает Tk: только поля info/art (их читает tick_sys)."""

    def __init__(self):
        self.proc = None
        self.info = None
        self.art = {"id": "", "src": ""}
        self.fails = 0
        self.next_try = 0

    def ensure(self, need):
        if not need:
            return self.stop()
        if self.proc and self.proc.poll() is None or time.time() < self.next_try:
            return
        self.fails += 1
        self.next_try = time.time() + min(300, 15 * self.fails)     # упал — запуск снова, всё реже
        enc = base64.b64encode(MEDIA_PS.replace("PARENT_PID", str(os.getpid())).encode("utf-16-le")).decode()
        try:
            self.proc = subprocess.Popen(["powershell", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass",
                                          "-EncodedCommand", enc], stdout=subprocess.PIPE, stdin=subprocess.DEVNULL,
                                         stderr=subprocess.DEVNULL, creationflags=0x08000000)
        except OSError:
            self.proc = None
            return
        threading.Thread(target=self.read, args=(self.proc,), daemon=True).start()

    def read(self, proc):
        for line in proc.stdout:
            try:
                o = json.loads(line.decode("utf-8-sig"))
            except ValueError:
                continue
            if not isinstance(o, dict) or o.get("err"):
                continue
            self.fails = 0
            if "art" in o:
                b, mime = o.pop("art") or "", o.pop("mime", "") or "image/png"
                self.art = {"id": hashlib.sha1(b.encode()).hexdigest()[:12] if b else "",
                            "src": f"data:{mime};base64,{b}" if b else ""}
            if o.get("title") or o.get("app"):
                o["art"] = self.art["id"]
                self.info = o
            else:
                self.info = None
        if self.proc is proc:
            self.info = None

    def stop(self):
        p, self.proc, self.info = self.proc, None, None
        if p and p.poll() is None:
            try:
                p.kill()
            except OSError:
                pass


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


# ---------------------------------------------------------------- обновления (GitHub Releases)
def vtuple(s):
    return tuple(int(x) for x in re.findall(r"\d+", str(s))[:3]) or (0,)


def check_update():
    """Последний релиз на GitHub новее этой версии → {version, url, size, digest, notes, page}, иначе None.
    Только из фоновых потоков."""
    req = urllib.request.Request(f"https://api.github.com/repos/{REPO}/releases/latest",
                                 headers={"User-Agent": f"{APP}/{VERSION}", "Accept": "application/vnd.github+json"})
    with urllib.request.urlopen(req, timeout=20) as r:
        d = json.loads(r.read().decode("utf-8"))
    tag = d.get("tag_name") or ""
    if d.get("draft") or d.get("prerelease") or vtuple(tag) <= vtuple(VERSION):
        return None
    a = next((a for a in d.get("assets") or [] if a.get("name") == "DeskWidgets-Setup.exe"), None)
    url = (a or {}).get("browser_download_url") or ""
    # только файл релиза с github.com; имя репозитория не сверяем — после переименования GitHub переадресует
    # старый адрес API, а ссылка на файл придёт уже с новым именем
    if not re.match(r"https://github\.com/[\w.-]+/[\w.-]+/releases/download/", url):
        return None
    return {"version": tag.lstrip("vV"), "url": url, "size": a.get("size") or 0, "digest": a.get("digest") or "",
            "notes": (d.get("body") or "").strip()[:4000], "page": d.get("html_url") or ""}


def download_update(info, progress):
    """Скачать установщик во %TEMP% (проверка размера и sha256 из GitHub, если он его дал) → путь к exe."""
    path = os.path.join(os.environ.get("TEMP") or CFG_DIR, f"DeskWidgets-Setup-{info['version']}.exe")
    req = urllib.request.Request(info["url"], headers={"User-Agent": f"{APP}/{VERSION}"})
    h, done = hashlib.sha256(), 0
    with urllib.request.urlopen(req, timeout=60) as r, open(path + ".part", "wb") as f:
        total = int(r.headers.get("Content-Length") or info.get("size") or 0)
        while True:
            chunk = r.read(1 << 16)
            if not chunk:
                break
            f.write(chunk)
            h.update(chunk)
            done += len(chunk)
            if total:
                progress(done / total)
    if info.get("size") and done != info["size"]:
        raise OSError("файл скачался не целиком")
    dg = info.get("digest") or ""
    if dg.startswith("sha256:") and dg[7:].lower() != h.hexdigest():
        raise OSError("контрольная сумма не совпала")
    os.replace(path + ".part", path)
    return path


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
        # Chromium сам прячет окна, которые считает перекрытыми; виджеты лежат под всеми окнами — их прятал
        # --process-per-site: все страницы программы (один адрес) — в одном процессе-рендерере, а не по процессу
        # на виджет (каждый такой ~20–30 МБ)
        os.environ.setdefault("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS",
                              "--disable-features=CalculateNativeWinOcclusion --process-per-site")
        hr = create(True, 0, WEB_DATA, None, _Handler(cls._done).ptr)
        if hr < 0:
            cls.failed = "WebView2: 0x%08x" % (hr & 0xFFFFFFFF)

    @classmethod
    def reset(cls):
        """Забыть окружение (процесс браузера умер или не создался) — следующее окно создаст новое."""
        cls.env, cls.failed, cls.started, cls.waiting = None, None, False, []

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
    # Из обработчиков событий WebView2 (они приходят посреди цикла Tk) НЕЛЬЗЯ вызывать Tk — tkinter
    # теряет состояние потока, и Python падает целиком («PyEval_RestoreThread … GIL is released»), а с ним
    # пропадают все виджеты. Поэтому обработчики только кладут задачу сюда, выполняет её App.pump.
    jobs = []    # (когда, функция)

    @staticmethod
    def later(fn, delay=0.0):
        WebView.jobs.append((time.time() + delay, fn))


    """Браузер в дочернем окне hwnd: url — адрес; on_message(obj) — из window.chrome.webview.postMessage;
    post(obj) — в страницу (событие 'message'). transparent — прозрачный фон страницы."""

    def __init__(self, hwnd, size, url, on_message=None, transparent=True, app=False):
        """app — окно настроек: обычное контекстное меню (копировать/вставить) и масштаб Ctrl+колесо."""
        self.hwnd, self.size, self.url, self.on_message, self.transparent = hwnd, size, url, on_message, transparent
        self.app_mode = app
        self.ctrl = self.wv = None
        self.queue = []
        self.closed = False
        self.failed = False          # не создался или процесс браузера упал — окно надо пересоздать
        WebEnv.get(self._env_ready)

    def _env_ready(self, env):
        if not self.closed:
            _com(env, 3, [wintypes.HWND, _VP], self.hwnd, _Handler(self._ctrl_ready).ptr)

    def _ctrl_ready(self, hr, ctrl):
        if hr < 0 or not ctrl:
            self.failed = True
            print("webview2: controller 0x%08x" % (hr & 0xFFFFFFFF), file=sys.stderr)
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
            if not self.app_mode:
                _com(st, 14, [wintypes.BOOL], False)    # стандартное контекстное меню
                _com(st, 18, [wintypes.BOOL], False)    # масштаб Ctrl+колесо
            _release(st)
        tok = ctypes.c_int64()
        _com(wv, 34, [_VP, ctypes.POINTER(ctypes.c_int64)], _Handler(self._msg, first=_VP).ptr, ctypes.byref(tok))
        _com(wv, 15, [_VP, ctypes.POINTER(ctypes.c_int64)], _Handler(self._nav, first=_VP).ptr, ctypes.byref(tok))
        _com(wv, 25, [_VP, ctypes.POINTER(ctypes.c_int64)], _Handler(self._crash, first=_VP).ptr, ctypes.byref(tok))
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
        if not ok.value and err.value != 14:                                         # 14 — отменена другой навигацией
            WebView.later(self._retry, 5)

    on_crash = None   # App: (WebView, kind) — процесс браузера/страницы упал

    def _crash(self, sender, args):
        """ProcessFailed: 0 — упал весь браузер (например, обновился WebView2 Runtime), 1/2 — страница упала/зависла.
        Остальные (GPU и т. п.) браузер поднимает сам."""
        kind = ctypes.c_int(-1)
        _com(args, 3, [ctypes.POINTER(ctypes.c_int)], ctypes.byref(kind))           # get_ProcessFailedKind
        if kind.value in (0, 1, 2) and not self.closed:
            self.failed = True
            if WebView.on_crash:
                WebView.later(lambda k=kind.value: WebView.on_crash(self, k), 0.5)

    def _retry(self):
        if self.wv and not self.closed:
            _com(self.wv, 5, [wintypes.LPCWSTR], self.url)

    def _msg(self, sender, args):
        s = wintypes.LPWSTR()
        if _com(args, 4, [ctypes.POINTER(wintypes.LPWSTR)], ctypes.byref(s)) >= 0 and s:   # get_WebMessageAsJson
            txt = s.value
            _ole32.CoTaskMemFree(s)
            if self.on_message:
                WebView.later(lambda m=json.loads(txt): self.on_message(m))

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

    def unhide(self):
        """Браузер внутри окна оказался скрыт (окно виджета видно, а в нём пусто) — показать снова.
        True — пришлось чинить."""
        if not self.ctrl or self.closed:
            return False
        child = user32.FindWindowExW(self.hwnd, None, "Chrome_WidgetWin_0", None)
        vis = wintypes.BOOL()
        _com(self.ctrl, 3, [ctypes.POINTER(wintypes.BOOL)], ctypes.byref(vis))           # get_IsVisible
        if vis.value and (not child or user32.IsWindowVisible(child)):
            return False
        _com(self.ctrl, 4, [wintypes.BOOL], False)                                    # put_IsVisible —
        _com(self.ctrl, 4, [wintypes.BOOL], True)                                     # заново, чтобы ожил рендер
        _com(self.ctrl, 23, [])                                                       # NotifyParentWindowPositionChanged
        if child and not user32.IsWindowVisible(child):
            user32.ShowWindow(child, 8)                                               # SW_SHOWNA
        return True

    def focus(self):
        if self.ctrl:
            _com(self.ctrl, 12, [ctypes.c_int], 0)                                     # MoveFocus(PROGRAMMATIC)

    def close(self):
        self.closed = True
        if self.ctrl:
            try:
                _com(self.ctrl, 24, [])
                _release(self.wv)
                _release(self.ctrl)
            except OSError:
                pass          # браузер уже умер
        self.ctrl = self.wv = None


# ================================================================ окна
# ---------------------------------------------------------------- приложения (для виджета «Папка»)
_shell32 = ctypes.WinDLL("shell32")
_shell32.SHCreateItemFromParsingName.argtypes = [wintypes.LPCWSTR, _VP, _VP, ctypes.POINTER(_VP)]


class _BITMAP(ctypes.Structure):
    _fields_ = [("bmType", ctypes.c_long), ("bmWidth", ctypes.c_long), ("bmHeight", ctypes.c_long),
                ("bmWidthBytes", ctypes.c_long), ("bmPlanes", wintypes.WORD), ("bmBitsPixel", wintypes.WORD),
                ("bmBits", _VP)]


gdi32.GetObjectW.argtypes = [_VP, ctypes.c_int, _VP]
_IID_IMAGE_FACTORY = _guid("bcc18b79-ba16-442f-80c4-8a59c30c463b")
_JUNK_EXT = (".chm", ".txt", ".pdf", ".html", ".htm", ".url", ".rtf", ".hlp", ".ini", ".log", ".md")
_JUNK_WORDS = ("uninstall", "удалить", "удаление", "деинсталл", "readme", "read me", "help", "справк", "manual", "documentation",
               "документац", "release notes", "faq", "license", "лицензи", "узнать больше")


def start_apps():
    """Приложения меню «Пуск» (как в «Все приложения»): [{id, name}] без справок, ссылок и деинсталляторов."""
    cmd = ["powershell", "-NoProfile", "-NonInteractive", "-Command",
           "[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-StartApps | ConvertTo-Json -Compress"]
    out = subprocess.run(cmd, capture_output=True, stdin=subprocess.DEVNULL, timeout=60, creationflags=0x08000000).stdout
    data = json.loads(out.decode("utf-8-sig") or "[]")
    if isinstance(data, dict):
        data = [data]
    apps, seen = [], set()
    for a in data:
        aid, name = str(a.get("AppID") or ""), str(a.get("Name") or "").strip()
        low, lid = name.lower(), aid.lower()
        if not aid or not name or aid in seen or lid.startswith(("http:", "https:", "mailto:")):
            continue
        if lid.endswith(_JUNK_EXT) or any(w in low for w in _JUNK_WORDS):
            continue
        seen.add(aid)
        apps.append({"id": aid, "name": name})
    return apps


def app_icon_png(aid, n=96, parse=None):
    """Значок приложения из shell:AppsFolder (IShellItemImageFactory) → PNG или None; parse — путь к файлу вместо id.
    Нужен CoInitialize в потоке."""
    item = _VP()
    if _shell32.SHCreateItemFromParsingName(parse or "shell:AppsFolder\\" + aid, None, ctypes.byref(_IID_IMAGE_FACTORY),
                                            ctypes.byref(item)) or not item:
        return None
    hbm = _VP()
    try:   # GetImage(SIZE по значению, SIIGBF_ICONONLY|BIGGERSIZEOK, HBITMAP*)
        hr = _com(item, 3, [ctypes.c_uint64, ctypes.c_int, ctypes.POINTER(_VP)], n | (n << 32), 5, ctypes.byref(hbm))
    finally:
        _release(item)
    if hr or not hbm:
        return None
    try:
        bm = _BITMAP()
        gdi32.GetObjectW(hbm, ctypes.sizeof(bm), ctypes.byref(bm))
        w, h = bm.bmWidth, abs(bm.bmHeight)
        if not (0 < w <= 512 and 0 < h <= 512):
            return None
        bi = BITMAPINFOHEADER()
        bi.biSize, bi.biWidth, bi.biHeight, bi.biPlanes, bi.biBitCount = ctypes.sizeof(bi), w, -h, 1, 32
        buf = ctypes.create_string_buffer(w * h * 4)
        dc = user32.GetDC(None)
        gdi32.GetDIBits(dc, hbm.value, 0, h, buf, ctypes.byref(bi), 0)
        user32.ReleaseDC(None, dc)
    finally:
        gdi32.DeleteObject(hbm.value)
    px = bytearray(buf.raw)
    alpha = px[3::4]
    if not any(alpha):                      # без альфы — непрозрачный
        px[3::4] = b"\xff" * (w * h)
    else:                                   # BGRA с умноженной альфой → RGBA
        for i in range(0, len(px), 4):
            b, g, r, a = px[i], px[i + 1], px[i + 2], px[i + 3]
            if a and a < 255:
                b, g, r = min(255, b * 255 // a), min(255, g * 255 // a), min(255, r * 255 // a)
            px[i], px[i + 2] = r, b
            px[i + 1] = g
    return png_rgba(w, h, bytes(px))


# ================================================================ звук: громкость приложений (микшер) и общая
_CLSID_MMDE = "BCDE0395-E52F-467C-8E3D-C4579291692E"
_IID_MMDE = "A95664D2-9614-4F35-A746-DE8DB63617E6"
_IID_EPVOL = "5CDF2C82-841E-4546-9722-0CF74078229A"
_IID_ASM2 = "77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"
_IID_ASC2 = "BFB7FF88-7239-4FC9-8FA2-07C950BE9C6D"
_IID_SAV = "87CE5498-68D6-44E5-9215-6DA47EF883D8"
_IID_METER = "C02216F6-8C67-4B5B-9D00-D008E73E0064"
_ole32.CoCreateInstance.argtypes = [ctypes.POINTER(_GUID), _VP, wintypes.DWORD, ctypes.POINTER(_GUID), ctypes.POINTER(_VP)]
_k32 = ctypes.WinDLL("kernel32")
_k32.OpenProcess.restype = wintypes.HANDLE
_k32.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
_k32.QueryFullProcessImageNameW.argtypes = [wintypes.HANDLE, wintypes.DWORD, wintypes.LPWSTR, ctypes.POINTER(wintypes.DWORD)]
_k32.CloseHandle.argtypes = [wintypes.HANDLE]
_ver = ctypes.WinDLL("version")
_ver.GetFileVersionInfoSizeW.argtypes = [wintypes.LPCWSTR, _VP]
_ver.GetFileVersionInfoW.argtypes = [wintypes.LPCWSTR, wintypes.DWORD, wintypes.DWORD, _VP]
_ver.VerQueryValueW.argtypes = [_VP, wintypes.LPCWSTR, ctypes.POINTER(_VP), ctypes.POINTER(wintypes.UINT)]


def _qi(obj, iid):
    p = _VP()
    g = _guid(iid)
    if _com(obj, 0, [ctypes.POINTER(_GUID), ctypes.POINTER(_VP)], ctypes.byref(g), ctypes.byref(p)) or not p:
        return None
    return p


def _activate(dev, iid):
    p = _VP()
    g = _guid(iid)
    if _com(dev, 3, [ctypes.POINTER(_GUID), wintypes.DWORD, _VP, ctypes.POINTER(_VP)], ctypes.byref(g), 0x17, None,
            ctypes.byref(p)) or not p:
        return None
    return p


def _getf(obj, idx):
    v = ctypes.c_float()
    return v.value if not _com(obj, idx, [ctypes.POINTER(ctypes.c_float)], ctypes.byref(v)) else 0.0


def _getb(obj, idx):
    v = wintypes.BOOL()
    return bool(v.value) if not _com(obj, idx, [ctypes.POINTER(wintypes.BOOL)], ctypes.byref(v)) else False


def exe_of(pid):
    h = _k32.OpenProcess(0x1000, False, pid)        # PROCESS_QUERY_LIMITED_INFORMATION
    if not h:
        return ""
    try:
        buf, n = ctypes.create_unicode_buffer(1024), wintypes.DWORD(1024)
        return buf.value if _k32.QueryFullProcessImageNameW(h, 0, buf, ctypes.byref(n)) else ""
    finally:
        _k32.CloseHandle(h)


def exe_title(path):
    """Название программы из её файла (FileDescription): chrome.exe → Google Chrome."""
    try:
        size = _ver.GetFileVersionInfoSizeW(path, None)
        if not size:
            raise OSError
        buf = ctypes.create_string_buffer(size)
        _ver.GetFileVersionInfoW(path, 0, size, buf)
        p, n = _VP(), wintypes.UINT()
        if not _ver.VerQueryValueW(buf, "\\VarFileInfo\\Translation", ctypes.byref(p), ctypes.byref(n)) or n.value < 4:
            raise OSError
        lang, cp = struct.unpack("<HH", ctypes.string_at(p.value, 4))
        for sub in (f"{lang:04x}{cp:04x}", "040904b0", "040904e4"):
            if _ver.VerQueryValueW(buf, f"\\StringFileInfo\\{sub}\\FileDescription", ctypes.byref(p), ctypes.byref(n)) and n.value > 1:
                t = ctypes.wstring_at(p.value, n.value - 1).strip()
                if t:
                    return t
    except OSError:
        pass
    return os.path.splitext(os.path.basename(path))[0] if path else "?"


class Audio:
    """Громкость: общая (IAudioEndpointVolume) и по приложениям (сеансы IAudioSessionManager2) — в своём потоке
    (COM), только пока на столе есть «Микшер» или «Переключатели». data = {master, apps}; icons = {id: data-url}.
    Команды (set) применяются на следующем проходе (раз в 0,4 с)."""

    def __init__(self):
        self.q, self.data, self.icons, self.seen, self.thread = queue.Queue(), None, {}, 0, None
        self.meta = {}          # путь exe → (название, id значка)

    def want(self, on):
        if on:
            self.seen = time.time()
            if not (self.thread and self.thread.is_alive()):
                self.thread = threading.Thread(target=self.run, daemon=True, name="audio")
                self.thread.start()

    def set(self, key, vol=None, mute=None):
        self.want(True)
        self.q.put((str(key), None if vol is None else min(1.0, max(0.0, float(vol))), None if mute is None else bool(mute)))

    def run(self):
        _ole32.CoInitializeEx(None, 2)
        enum = _VP()
        try:
            if _ole32.CoCreateInstance(ctypes.byref(_guid(_CLSID_MMDE)), None, 0x17, ctypes.byref(_guid(_IID_MMDE)),
                                       ctypes.byref(enum)) or not enum:
                return print("audio: нет MMDeviceEnumerator", file=sys.stderr)
            while time.time() - self.seen < 15:
                cmds = {}
                try:
                    while True:
                        k, v, m = self.q.get(timeout=0.4)
                        old = cmds.get(k, (None, None))
                        cmds[k] = (v if v is not None else old[0], m if m is not None else old[1])
                except queue.Empty:
                    pass
                try:
                    self.data = self.poll(enum, cmds)
                except OSError as ex:
                    print("audio:", ex, file=sys.stderr)
        finally:
            _release(enum)
            self.data = None
            _ole32.CoUninitialize()

    def poll(self, enum, cmds):
        dev = _VP()
        if _com(enum, 4, [ctypes.c_int, ctypes.c_int, ctypes.POINTER(_VP)], 0, 1, ctypes.byref(dev)) or not dev:
            return None                                     # нет устройства вывода
        out = {"master": None, "apps": []}
        try:
            ep = _activate(dev, _IID_EPVOL)
            if ep:
                v, m = cmds.get("master", (None, None))
                if v is not None:
                    _com(ep, 7, [ctypes.c_float, _VP], v, None)       # SetMasterVolumeLevelScalar
                if m is not None:
                    _com(ep, 14, [wintypes.BOOL, _VP], m, None)       # SetMute
                out["master"] = {"v": round(_getf(ep, 9), 3), "mute": _getb(ep, 15)}
                _release(ep)
            mt = _activate(dev, _IID_METER)
            if mt and out["master"]:
                out["master"]["peak"] = round(_getf(mt, 3), 3)
            _release(mt)
            mgr = _activate(dev, _IID_ASM2)
            if not mgr:
                return out
            en = _VP()
            if _com(mgr, 5, [ctypes.POINTER(_VP)], ctypes.byref(en)) or not en:
                _release(mgr)
                return out
            n = ctypes.c_int()
            _com(en, 3, [ctypes.POINTER(ctypes.c_int)], ctypes.byref(n))
            apps = {}
            for i in range(n.value):
                ctl = _VP()
                if _com(en, 4, [ctypes.c_int, ctypes.POINTER(_VP)], i, ctypes.byref(ctl)) or not ctl:
                    continue
                c2 = _qi(ctl, _IID_ASC2)
                sav = _qi(ctl, _IID_SAV)
                met = _qi(ctl, _IID_METER)
                try:
                    st = ctypes.c_int()
                    _com(ctl, 3, [ctypes.POINTER(ctypes.c_int)], ctypes.byref(st))
                    if st.value == 2 or not c2 or not sav:          # AudioSessionStateExpired
                        continue
                    pid = wintypes.DWORD()
                    _com(c2, 14, [ctypes.POINTER(wintypes.DWORD)], ctypes.byref(pid))
                    system = _com(c2, 15, []) == 0                  # IsSystemSoundsSession: S_OK
                    if pid.value == os.getpid():
                        continue
                    path = "" if system else exe_of(pid.value)
                    key = "system" if system else (path.lower() or "pid%d" % pid.value)
                    v, m = cmds.get(key, (None, None))
                    if v is not None:
                        _com(sav, 3, [ctypes.c_float, _VP], v, None)
                    if m is not None:
                        _com(sav, 5, [wintypes.BOOL, _VP], m, None)
                    a = apps.get(key)
                    peak = _getf(met, 3) if met else 0.0
                    if a:                                           # несколько сеансов одной программы — одна строка
                        a["peak"] = max(a["peak"], round(peak, 3))
                        a["on"] = a["on"] or st.value == 1
                        continue
                    if system:
                        name, ic = "Системные звуки", ""
                    else:
                        if path not in self.meta:
                            self.meta[path] = (exe_title(path), "")
                            self.icon_later(path)
                        name, ic = self.meta[path]
                    apps[key] = {"key": key, "name": name, "ic": ic, "v": round(_getf(sav, 4), 3), "mute": _getb(sav, 6),
                                 "peak": round(peak, 3), "on": st.value == 1, "sys": system}
                finally:
                    for o in (met, sav, c2, ctl):
                        _release(o)
            _release(en)
            _release(mgr)
            out["apps"] = sorted(apps.values(), key=lambda a: (a["sys"], not a["on"], a["name"].lower()))
        finally:
            _release(dev)
        return out

    def icon_later(self, path):
        """Значок программы — в фоне и пачкой (подпроцесс run_helper), чтобы опрос громкости не ждал."""
        if not path:
            return
        self.pending = getattr(self, "pending", set())
        self.pending.add(path)
        if getattr(self, "icon_job", None) and self.icon_job.is_alive():
            return

        def run():
            while self.pending:
                paths = list(self.pending)
                self.pending.difference_update(paths)
                res = run_helper(paths, timeout=60)
                for p in paths:
                    b = res.get(p)
                    if not b:
                        continue
                    i = hashlib.sha1(b.encode("ascii")).hexdigest()[:12]
                    self.icons[i] = "data:image/png;base64," + b
                    name = self.meta.get(p, (exe_title(p), ""))[0]
                    self.meta[p] = (name, i)
        self.icon_job = threading.Thread(target=run, daemon=True)
        self.icon_job.start()


# ================================================================ быстрые переключатели (виджет «Переключатели»)
_POWER_MODES = {"eff": "961cc777-2547-4f9d-8174-7d86181b8a7a", "bal": "00000000-0000-0000-0000-000000000000",
                "perf": "ded574b5-45a0-4f42-8737-46345c09c238"}
_ADV = r"Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced"
_PERS = r"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize"


def power_mode():
    """Режим питания Windows 11 (эффективность / сбалансированный / производительность) или None."""
    g = _GUID()
    try:
        if ctypes.windll.powrprof.PowerGetEffectiveOverlayScheme(ctypes.byref(g)):
            return None
    except (AttributeError, OSError):
        return None
    s = str(uuid.UUID(bytes_le=bytes(g.b)))
    return next((k for k, v in _POWER_MODES.items() if v == s), "bal")


def set_power_mode(k):
    try:
        ctypes.windll.powrprof.PowerSetActiveOverlayScheme(ctypes.byref(_guid(_POWER_MODES[k])))
    except (AttributeError, OSError, KeyError):
        pass


def _reg_get(path, name, default=None):
    import winreg
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, path) as k:
            return winreg.QueryValueEx(k, name)[0]
    except OSError:
        return default


def icons_hidden():
    return bool(_reg_get(_ADV, "HideIcons", 0))


def toggle_icons():
    """Показать/скрыть значки рабочего стола (как в меню «Вид» на столе)."""
    defview = user32.FindWindowExW(user32.FindWindowW("Progman", None), None, "SHELLDLL_DefView", None)
    if not defview:
        found = []

        def cb(h, _):
            dv = user32.FindWindowExW(h, None, "SHELLDLL_DefView", None)
            if dv:
                found.append(dv)
            return True
        user32.EnumWindows(WNDENUMPROC(cb), 0)
        defview = found[0] if found else None
    if defview:
        user32.PostMessageW(defview, 0x0111, 0x7402, 0)        # WM_COMMAND «Показывать значки»


def set_light_theme(light):
    """Светлая/тёмная тема Windows (приложения и система) и оповестить окна."""
    import winreg
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, _PERS, 0, winreg.KEY_SET_VALUE) as k:
            for n in ("AppsUseLightTheme", "SystemUsesLightTheme"):
                winreg.SetValueEx(k, n, 0, winreg.REG_DWORD, 1 if light else 0)
    except OSError as ex:
        return print("theme:", ex, file=sys.stderr)
    res = wintypes.DWORD()
    user32.SendMessageTimeoutW(0xFFFF, 0x001A, 0, "ImmersiveColorSet", 2, 1000, ctypes.byref(res))


def run_helper(args, timeout=180):
    """Значки через оболочку Windows — в отдельном коротком процессе: её библиотеки и кэши занимают ~45 МБ
    и остаются в памяти навсегда, пусть их держит не программа. Ответ — JSON во временном файле."""
    out = os.path.join(os.environ.get("TEMP") or CFG_DIR, "dw_helper_%d_%d.json" % (os.getpid(), threading.get_ident()))
    cmd = [sys.executable] + ([] if FROZEN else [os.path.abspath(__file__)]) + ["--helper", out] + list(args)
    try:
        subprocess.run(cmd, timeout=timeout, creationflags=0x08000000, stdin=subprocess.DEVNULL,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        with open(out, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError, subprocess.SubprocessError) as ex:
        print("helper:", ex, file=sys.stderr)
        return {}
    finally:
        try:
            os.remove(out)
        except OSError:
            pass


def helper_main(argv):
    """DeskWidgets.exe --helper <out.json> apps | path…  — то, что делает run_helper, в подпроцессе."""
    out, what = argv[0], argv[1:]
    _ole32.CoInitializeEx(None, 2)
    res = {}
    if what == ["apps"]:
        apps, icons = scan_apps_here()
        res = {"apps": apps, "icons": {k: base64.b64encode(v).decode("ascii") for k, v in icons.items()}}
    else:
        for p in what:
            try:
                png = app_icon_png(None, 48, parse=p)
            except OSError:
                png = None
            res[p] = base64.b64encode(png).decode("ascii") if png else ""
    with open(out, "w", encoding="utf-8") as f:
        json.dump(res, f)


def scan_apps():
    """Список приложений со значками: ([{id, name, ic}], {ic: png}) — в подпроцессе (run_helper)."""
    r = run_helper(["apps"])
    return r.get("apps") or [], {k: base64.b64decode(v) for k, v in (r.get("icons") or {}).items()}


def scan_apps_here():
    """Список приложений со значками: ([{id, name, ic}], {ic: png}); ic — sha1 картинки."""
    _ole32.CoInitializeEx(None, 2)
    apps, icons = [], {}
    for a in start_apps():
        try:
            png = app_icon_png(a["id"])
        except Exception:
            png = None
        if png:
            a["ic"] = hashlib.sha1(png).hexdigest()
            icons[a["ic"]] = png
        apps.append(a)
    return apps, icons


def launch_app(aid):
    if "://" in aid:                        # steam://rungameid/… и подобные
        os.startfile(aid)
    else:
        subprocess.Popen(["explorer.exe", "shell:AppsFolder\\" + aid], creationflags=0x08000000)


class WidgetWindow:
    """Окно одного виджета: без рамки, на сетке рабочего стола, внутри — /w.html."""

    def __init__(self, app, w, geo, attempt=0):
        self.app, self.w, self.geo = app, w, geo
        self.attempt = attempt            # сколько раз подряд уже пересоздавали (для паузы между попытками)
        self.born = self.last_msg = time.time()
        self.alive_ok = False             # страница умеет присылать «alive» (новая версия сайта)
        x, y, W, H = geo
        self.win = tk.Toplevel(app.root)
        self.win.overrideredirect(True)
        self.win.configure(bg=KEY)
        self.win.geometry(f"{W}x{H}+{x}+{y}")
        self.hold = tk.Frame(self.win, bg=KEY, bd=0, highlightthickness=0)
        self.hold.pack(fill="both", expand=True)
        self.win.update_idletasks()
        dwm_transparent(self.win)
        self.ready = False
        self.sent = None
        self.blobs = set()                    # какие картинки (обложки, значки) странице уже отправлены
        self.view = WebView(self.hold.winfo_id(), (W, H), app.site + "/w.html", on_message=self.on_msg)
        self.win.bind("<FocusOut>", lambda e: send_to_bottom(self.win), add="+")
        self.win.after(150, self._place)

    def _place(self):
        hide_from_alttab(self.win)
        no_activate(self.win, self.w.get("kind") != "notes")
        pin_to_desktop(self.win)
        send_to_bottom(self.win)

    def payload(self):
        a, s = self.app, self.app.scale
        return {"t": "cfg", "w": self.w, "skin": a.cfg.get("skin", "ascii"), "gap": a.gap() / s,
                "glass": a.glass_ctx(self.geo), "look": look_of(a.cfg, a.look)}

    def on_msg(self, m):
        t = m.get("t")
        self.last_msg = time.time()
        if t == "alive":
            self.alive_ok = True
            if m.get("ok"):
                self.attempt = 0
        elif t == "ready":
            self.ready = True
            self.sent = None
            self.blobs = set()
            if self.app.gaming:
                self.view.post({"t": "sleep", "on": True})
            self.refresh()
            if self.w.get("kind") in SYS_KINDS and self.app.last_sys:
                self.view.post({"t": "sys", "d": self.app.last_sys})
        elif t == "menu":
            self.app.menu(self.w)
        elif t == "media" and self.w.get("kind") == "player":
            media_key(m.get("a"))
        elif t == "audio" and self.w.get("kind") in ("mixer", "toggles"):
            self.app.audio.set(m.get("key"), vol=m.get("v"), mute=m.get("mute"))
        elif t == "qs" and self.w.get("kind") == "toggles":
            self.app.quick(str(m.get("a")), m.get("v"))
        elif t == "launch":
            self.app.launch(m.get("id"))
            self.win.after(400, lambda: send_to_bottom(self.win))   # нажатие активировало виджет — обратно под окна
        elif t == "game" and self.w.get("kind") == "games":
            self.app.launch_game(m.get("id"))
            self.win.after(400, lambda: send_to_bottom(self.win))
        elif t == "opt" and self.w.get("kind") == "alarm" and isinstance((m.get("o") or {}).get("alarms"), list):
            self.w.setdefault("opt", {})["alarms"] = m["o"]["alarms"]
            self.app.request("PATCH", f"/api/widget/{self.w.get('id')}", {"opt": {"alarms": m["o"]["alarms"]}}, tag="changed")
        elif t == "err":
            print(f"виджет {self.w.get('kind')}:", str(m.get("msg"))[:500], file=sys.stderr)
        elif t == "text":
            self.w["text"] = m.get("v", "")
            self.app.patch_text(m.get("id"), self.w["text"])

    def refresh(self):
        """Отправить странице, что рисовать, если это поменялось (свой же набранный текст заметок не считается)."""
        if not self.ready:
            return
        no_activate(self.win, self.w.get("kind") != "notes")
        p = self.payload()
        key = json.dumps(dict(p, w=dict(p["w"], text=None)), sort_keys=True, ensure_ascii=False)
        if key != self.sent:
            self.sent = key
            self.view.post(p)

    def hwnd(self):
        try:
            return hwnd_of(self.win) if self.win.winfo_exists() else 0
        except tk.TclError:
            return 0

    def problem(self, now):
        """Что с окном не так (None — всё хорошо). Чем больше неудачных попыток, тем дольше ждём."""
        h = self.hwnd()
        if not h or not user32.IsWindow(h):
            return "окно уничтожено (перезапуск Проводника?)"
        if self.view.failed:
            return "браузер не создался или упал"
        wait = min(600, 40 * (1 + self.attempt))
        if not self.ready and now - self.born > wait:
            return "страница не загрузилась"
        if self.alive_ok and now - self.last_msg > max(45, wait):
            return "страница не отвечает"
        return None

    def repin(self, prog):
        """Владелец сменился (Проводник перезапущен) — снова привязать к рабочему столу."""
        h = self.hwnd()
        if h and user32.GetWindowLongPtrW(h, -8) != prog:
            pin_to_desktop(self.win)
            send_to_bottom(self.win)

    def destroy(self):
        try:
            self.view.close()
        except Exception as ex:
            print("close:", ex, file=sys.stderr)
        try:
            self.win.destroy()
        except tk.TclError:
            pass


# ---------------------------------------------------------------- значок в трее
class _NID(ctypes.Structure):
    _fields_ = [("cbSize", wintypes.DWORD), ("hWnd", wintypes.HWND), ("uID", wintypes.UINT), ("uFlags", wintypes.UINT),
                ("uCallbackMessage", wintypes.UINT), ("hIcon", wintypes.HICON), ("szTip", wintypes.WCHAR * 128),
                ("dwState", wintypes.DWORD), ("dwStateMask", wintypes.DWORD), ("szInfo", wintypes.WCHAR * 256),
                ("uVersion", wintypes.UINT), ("szInfoTitle", wintypes.WCHAR * 64), ("dwInfoFlags", wintypes.DWORD),
                ("guidItem", ctypes.c_byte * 16), ("hBalloonIcon", wintypes.HICON)]


_WNDPROC = ctypes.WINFUNCTYPE(ctypes.c_ssize_t, wintypes.HWND, wintypes.UINT, ctypes.c_size_t, ctypes.c_ssize_t)


class _WNDCLASS(ctypes.Structure):
    _fields_ = [("style", wintypes.UINT), ("lpfnWndProc", _WNDPROC), ("cbClsExtra", ctypes.c_int),
                ("cbWndExtra", ctypes.c_int), ("hInstance", wintypes.HINSTANCE), ("hIcon", wintypes.HICON),
                ("hCursor", wintypes.HANDLE), ("hbrBackground", wintypes.HBRUSH), ("lpszMenuName", wintypes.LPCWSTR),
                ("lpszClassName", wintypes.LPCWSTR)]


user32.DefWindowProcW.restype = ctypes.c_ssize_t
user32.DefWindowProcW.argtypes = [wintypes.HWND, wintypes.UINT, ctypes.c_size_t, ctypes.c_ssize_t]
user32.CreateWindowExW.restype = wintypes.HWND
user32.CreateWindowExW.argtypes = [wintypes.DWORD, wintypes.LPCWSTR, wintypes.LPCWSTR, wintypes.DWORD, ctypes.c_int,
                                   ctypes.c_int, ctypes.c_int, ctypes.c_int, wintypes.HWND, wintypes.HMENU,
                                   wintypes.HINSTANCE, ctypes.c_void_p]
user32.RegisterClassW.argtypes = [ctypes.POINTER(_WNDCLASS)]
user32.RegisterWindowMessageW.argtypes = [wintypes.LPCWSTR]
user32.LoadImageW.restype = wintypes.HANDLE
user32.LoadImageW.argtypes = [wintypes.HINSTANCE, wintypes.LPCWSTR, wintypes.UINT, ctypes.c_int, ctypes.c_int, wintypes.UINT]
user32.DestroyWindow.argtypes = [wintypes.HWND]
user32.SetForegroundWindow.argtypes = [wintypes.HWND]
kernel32.GetModuleHandleW.restype = wintypes.HMODULE
kernel32.GetModuleHandleW.argtypes = [wintypes.LPCWSTR]
_shell32.Shell_NotifyIconW.argtypes = [wintypes.DWORD, ctypes.POINTER(_NID)]
_shell32.ExtractIconW.restype = wintypes.HICON
_shell32.ExtractIconW.argtypes = [wintypes.HINSTANCE, wintypes.LPCWSTR, wintypes.UINT]


user32.PrivateExtractIconsW.restype = wintypes.UINT
user32.PrivateExtractIconsW.argtypes = [wintypes.LPCWSTR, ctypes.c_int, ctypes.c_int, ctypes.c_int,
                                        ctypes.POINTER(wintypes.HICON), ctypes.c_void_p, wintypes.UINT, wintypes.UINT]


def app_icon():
    """Значок программы для трея — ровно размера SM_CXSMICON (16/20/24 px по масштабу экрана): ExtractIconW
    давал 32 px, и Windows ужимала его до 16 — получалось мыло. Из exe, а из исходника — нарисованный build.py."""
    cx = user32.GetSystemMetrics(49) or 16                         # SM_CXSMICON
    if getattr(sys, "frozen", False):
        h = wintypes.HICON()
        if user32.PrivateExtractIconsW(sys.executable, 0, cx, cx, ctypes.byref(h), None, 1, 0) == 1 and h.value:
            return h.value
        h = _shell32.ExtractIconW(None, sys.executable, 0)
        if h and h != 1:
            return h
    path = os.path.join(CFG_DIR, "tray.ico")
    try:
        if not os.path.exists(path):
            import build                       # noqa — build.py лежит рядом с app.py
            os.makedirs(CFG_DIR, exist_ok=True)
            build.make_ico(path, sizes=(16, 20, 24, 32, 40, 48))
        h = user32.LoadImageW(None, path, 1, cx, cx, 0x10)         # IMAGE_ICON, LR_LOADFROMFILE
        if h:
            return h
    except Exception as ex:
        print("icon:", ex, file=sys.stderr)
    return user32.LoadIconW(None, wintypes.LPCWSTR(32512))         # IDI_APPLICATION


user32.LoadIconW.restype = wintypes.HICON
user32.LoadIconW.argtypes = [wintypes.HINSTANCE, wintypes.LPCWSTR]


class Tray:
    """Значок у часов: левый клик — окно программы, правый — меню. Окно-приёмник сообщений своё (HWND_MESSAGE);
    его WndProc вызывается посреди цикла Tk — поэтому, как у WebView2, только WebView.later (Tk трогать нельзя)."""
    MSG = 0x8001          # WM_APP + 1

    def __init__(self, on_open, on_menu):
        self.on_open, self.on_menu = on_open, on_menu
        self.recreated = user32.RegisterWindowMessageW("TaskbarCreated")    # Проводник перезапущен — значок заново
        self._proc = _WNDPROC(self._wndproc)
        wc = _WNDCLASS(lpfnWndProc=self._proc, hInstance=kernel32.GetModuleHandleW(None),
                       lpszClassName="DeskWidgetsTray")
        user32.RegisterClassW(ctypes.byref(wc))
        self.hwnd = user32.CreateWindowExW(0, "DeskWidgetsTray", "DeskWidgets", 0, 0, 0, 0, 0, None, None,
                                           wc.hInstance, None)
        self.icon = app_icon()
        self.add()

    def nid(self, flags):
        n = _NID(cbSize=ctypes.sizeof(_NID), hWnd=self.hwnd, uID=1, uFlags=flags, uCallbackMessage=self.MSG,
                 hIcon=self.icon)
        n.szTip = "DeskWidgets — виджеты рабочего стола"
        return n

    def add(self):
        _shell32.Shell_NotifyIconW(0, ctypes.byref(self.nid(0x1 | 0x2 | 0x4)))      # NIM_ADD: MESSAGE|ICON|TIP

    def balloon(self, title, text):
        n = self.nid(0x10)                                                          # NIF_INFO
        n.szInfoTitle, n.szInfo, n.dwInfoFlags = title, text, 0x4 | 0x20           # NIIF_USER | NIIF_LARGE_ICON
        n.hBalloonIcon = self.icon
        _shell32.Shell_NotifyIconW(1, ctypes.byref(n))

    def remove(self):
        _shell32.Shell_NotifyIconW(2, ctypes.byref(self.nid(0)))
        user32.DestroyWindow(self.hwnd)

    def _wndproc(self, hwnd, msg, wp, lp):
        if msg == self.MSG:
            ev = lp & 0xFFFF
            if ev == 0x0202:                 # WM_LBUTTONUP
                WebView.later(self.on_open)
            elif ev == 0x0205:               # WM_RBUTTONUP
                WebView.later(self.on_menu)
            return 0
        if msg == self.recreated:
            WebView.later(self.add)
            return 0
        return user32.DefWindowProcW(hwnd, msg, wp, lp)


KIND_RU = {"clock": "Часы", "weather": "Погода", "system": "Система", "calendar": "Календарь", "notes": "Заметки",
           "web": "Сайт", "countdown": "Обратный отсчёт", "world": "Мировое время", "moon": "Луна",
           "progress": "Прогресс", "timer": "Таймер", "wround": "Погода · круг", "bigdate": "Дата",
           "uptime": "Время работы ПК", "battery": "Батарея", "photo": "Фото", "folder": "Папка",
           "player": "Плеер", "net": "Сеть", "gpu": "Видеокарта", "mixer": "Микшер", "toggles": "Переключатели", "devices": "Устройства",
           "rates": "Курсы", "alarm": "Будильник", "ambient": "Живой фон", "ai": "Лимиты ИИ", "games": "Игры Steam"}

# Цвета шапки окна под тему приложения (как --side, --text, --accent, --border-2, --pill-h в app.css)
THEME_BAR = {"midnight": ("#0c0c0c", "#cccccc", "#cccccc", "#4a4a4a", "#262626"),
             "graphite": ("#151517", "#ececef", "#e0a458", "#35353c", "#2b2b31"),
             "oled": ("#050505", "#f2f2f2", "#ee6d75", "#262626", "#1c1c1c"),
             "forest": ("#0d1310", "#e4efe8", "#4fc48d", "#283a30", "#1e2c25"),
             "light": ("#eceef2", "#1a1d24", "#3b6fd8", "#c9ced8", "#e1e4ea"),
             "sand": ("#eee7dc", "#2b241b", "#c26a3a", "#d2c3ae", "#e5d9c7"),
             "departure": ("#000000", "#ffffff", "#ffffff", "#3a3a3a", "#1c1c1c")}
THEME_FONT = {"departure": "Departure Mono"}       # тема окна со своим шрифтом — им же шапка, меню, будильник


def load_ui_fonts():
    """Шрифты из static/fonts — только для этой программы (FR_PRIVATE), чтобы Tk мог рисовать ими шапку и меню."""
    for f in ("DepartureMono-Regular.otf",):
        path = os.path.join(STATIC_DIR, "fonts", f)
        if os.path.exists(path):
            ctypes.windll.gdi32.AddFontResourceExW(ctypes.c_wchar_p(path), 0x10, None)


def _mix(a, b, k):
    """Цвет между a и b (#rrggbb): k = 0 → a, 1 → b."""
    a, b = [int(a[i:i + 2], 16) for i in (1, 3, 5)], [int(b[i:i + 2], 16) for i in (1, 3, 5)]
    return "#" + "".join(f"{int(x + (y - x) * k):02x}" for x, y in zip(a, b))


# ---------------------------------------------------------------- будильник: звук и окно «Стоп / Отложить»
def alarm_wav(kind):
    """Звук будильника — WAV, нарисованный кодом (один повтор ≈1,5–2 с, играет по кругу). Кэш в CFG_DIR."""
    import math
    import wave
    kind = kind if kind in ("beep", "soft", "chime", "siren") else "beep"
    path = os.path.join(CFG_DIR, f"alarm_{kind}_1.wav")
    if os.path.exists(path):
        return path
    sr, out = 22050, []

    def tone(f, dur, vol=.45, shape="sin", decay=0.0, f2=None):
        n = int(sr * dur)
        for i in range(n):
            t = i / sr
            fr = f if f2 is None else f + (f2 - f) * i / n
            ph = 2 * math.pi * fr * t
            v = math.sin(ph) if shape == "sin" else (1 if math.sin(ph) >= 0 else -1) * .6
            if shape == "bell":
                v = math.sin(ph) + .4 * math.sin(2 * ph) + .2 * math.sin(3 * ph)
            env = min(1, i / (sr * .005), (n - i) / (sr * .01)) * (math.exp(-decay * t) if decay else 1)
            out.append(v * vol * env)

    def rest(dur):
        out.extend([0.0] * int(sr * dur))
    if kind == "beep":                      # «пи-пи-пи-пи» как у будильника-коробочки
        for _ in range(4):
            tone(1760, .09, .35, "sq")
            rest(.07)
        rest(.7)
    elif kind == "soft":
        tone(523, .5, .5, "sin", 2.2)
        tone(659, .5, .5, "sin", 2.2)
        tone(784, .9, .5, "sin", 2.0)
        rest(.4)
    elif kind == "chime":
        for f in (1318, 1047, 784):
            tone(f, .6, .3, "bell", 4)
        rest(.6)
    else:                                    # настойчивый — две ноты попеременно
        for _ in range(4):
            tone(740, .22, .4, "sq", 0, 760)
            tone(988, .22, .4, "sq", 0, 1000)
    os.makedirs(CFG_DIR, exist_ok=True)
    with wave.open(path, "wb") as f:
        f.setnchannels(1)
        f.setsampwidth(2)
        f.setframerate(sr)
        f.writeframes(b"".join(struct.pack("<h", int(max(-1, min(1, v)) * 32000)) for v in out))
    return path


class AlarmPopup:
    """Будильник звонит: окно поверх всех (без фокуса — не сворачивает игру), звук по кругу; «Стоп», «Отложить».
    Само замолкает через 5 мин."""

    def __init__(self, app, w, a):
        import winsound
        self.app, self.w, self.a, self.alive = app, w, a, True
        opt = w.get("opt") or {}
        try:
            self.snooze = max(1, min(120, int(str(opt.get("snooze") or 5))))
        except ValueError:
            self.snooze = 5
        bg, fg, acc, border, hover = app.menu_colors()
        dim = _mix(fg, bg, .5)
        s = app.scale
        P = lambda v: max(1, int(v * s + .5))
        fam = app.ui_font() or ("Cascadia Mono" if "Cascadia Mono" in tkfont.families(app.root) else "Consolas")
        self.win = win = tk.Toplevel(app.root)
        win.withdraw()
        win.overrideredirect(True)
        win.attributes("-topmost", True)
        win.configure(bg=border)
        box = tk.Frame(win, bg=bg, padx=P(18), pady=P(14))
        box.pack(fill="both", expand=True, padx=1, pady=1)
        tk.Label(box, text=r"C:\> alarm --ring", font=(fam, 9), bg=bg, fg=dim, anchor="w").pack(fill="x")
        self.big = tk.Label(box, text="[!] " + str(a.get("t") or ""), font=(fam, 30, "bold"), bg=bg, fg=fg, anchor="w")
        self.big.pack(fill="x", pady=(P(4), 0))
        label = str(a.get("label") or "").strip() or "Будильник"
        tk.Label(box, text=label[:60], font=(fam, 11), bg=bg, fg=acc, anchor="w").pack(fill="x")
        row = tk.Frame(box, bg=bg)
        row.pack(fill="x", pady=(P(14), 0))

        def btn(text, fn, main=False):
            b = tk.Label(row, text=f" {text} ", font=(fam, 10, "bold" if main else "normal"), cursor="hand2",
                         bg=fg if main else bg, fg=bg if main else fg, padx=P(10), pady=P(5),
                         highlightthickness=1, highlightbackground=fg if main else border)
            b.pack(side="left", padx=(0, P(8)))
            b.bind("<ButtonRelease-1>", lambda e: fn())
            if not main:
                b.bind("<Enter>", lambda e: b.configure(bg=hover))
                b.bind("<Leave>", lambda e: b.configure(bg=bg))
        btn("[ Стоп ]", self.close, True)
        btn(f"Отложить {self.snooze} мин", self.later)
        win.update_idletasks()
        W, H = win.winfo_reqwidth(), win.winfo_reqheight()
        l, t, r, b = work_area(user32.GetSystemMetrics(0), user32.GetSystemMetrics(1))
        win.geometry(f"{W}x{H}+{(l + r - W) // 2}+{t + P(60)}")
        win.deiconify()
        try:
            hide_from_alttab(win)
            no_activate(win, True)
        except Exception:
            pass
        try:
            winsound.PlaySound(alarm_wav(opt.get("sound")), winsound.SND_FILENAME | winsound.SND_ASYNC |
                               winsound.SND_LOOP | winsound.SND_NODEFAULT)
        except Exception as ex:
            print("alarm sound:", ex, file=sys.stderr)
        self.t0 = time.time()
        self.blink()

    def blink(self):
        if not self.alive:
            return
        try:
            on = int((time.time() - self.t0) * 2) % 2 == 0
            self.big.configure(text=("[!] " if on else "[ ] ") + str(self.a.get("t") or ""))
            if time.time() - self.t0 > 300:
                return self.close()
            self.win.after(500, self.blink)
        except tk.TclError:
            self.alive = False

    def later(self):
        self.app.snoozes.append((time.time() + self.snooze * 60, self.w, self.a))
        self.close()

    def close(self, silent=False):
        import winsound
        if not self.alive:
            return
        self.alive = False
        try:
            winsound.PlaySound(None, 0)
        except Exception:
            pass
        try:
            self.win.destroy()
        except tk.TclError:
            pass
        if self.app.ringing is self:
            self.app.ringing = None


class PopMenu:
    """Своё меню (правая кнопка на значке в трее и на виджете) в цветах темы приложения: окно без рамки поверх
    всех, скругление и рамка DWM, моноширинный шрифт. Пункты: ("item", значок, текст, команда[, "danger"]),
    ("check", значок, текст, вкл, команда(on)), ("title", текст), None — черта.
    Закрывается щелчком мимо, Esc или выбором пункта."""
    cur = None

    def __init__(self, app, items, x, y):
        if PopMenu.cur:
            PopMenu.cur.close()
        PopMenu.cur = self
        self.alive, self.t0 = True, time.time()
        bg, fg, acc, border, hover = app.menu_colors()
        dim, err = _mix(fg, bg, .5), "#e5677a"
        s = app.scale
        P = lambda v: max(1, int(v * s + .5))
        fam = app.ui_font() or ("Cascadia Mono" if "Cascadia Mono" in tkfont.families(app.root) else "Consolas")
        f, fb, fs = (fam, 10), (fam, 10, "bold"), (fam, 9)
        self.win = w = tk.Toplevel(app.root)
        w.withdraw()
        w.overrideredirect(True)
        w.attributes("-topmost", True)
        w.configure(bg=bg)
        box = tk.Frame(w, bg=bg, padx=P(6), pady=P(6))
        box.pack(fill="both", expand=True)
        for it in items:
            if it is None:
                tk.Frame(box, bg=border, height=1).pack(fill="x", padx=P(10), pady=P(5))
                continue
            if it[0] == "title":
                row = tk.Frame(box, bg=bg)
                row.pack(fill="x", padx=P(10), pady=(P(4), P(6)))
                tk.Label(row, text=">", font=fb, bg=bg, fg=acc).pack(side="left")
                tk.Label(row, text=" " + it[1], font=fb, bg=bg, fg=fg).pack(side="left")
                continue
            kind, glyph, text = it[0], it[1], it[2]
            row = tk.Frame(box, bg=bg, cursor="hand2")
            row.pack(fill="x")
            color = err if it[-1] == "danger" else fg
            g = tk.Label(row, text=glyph, font=fs, bg=bg, fg=dim, width=4, anchor="w")
            g.pack(side="left", padx=(P(10), 0), pady=P(6))
            t = tk.Label(row, text=text, font=f, bg=bg, fg=color, anchor="w")
            t.pack(side="left", fill="x", expand=True, padx=(0, P(14)))
            parts = [row, g, t]
            if kind == "check":
                on = it[3]
                c = tk.Label(row, text="[x]" if on else "[ ]", font=fs, bg=bg, fg=acc if on else dim)
                c.pack(side="right", padx=(0, P(10)))
                parts.append(c)
                cmd = (lambda fn=it[4], v=not on: fn(v))
            else:
                cmd = it[3]

            def enter(_e, ps=parts, gl=g):
                for p in ps:
                    p.configure(bg=hover)
                gl.configure(fg=acc)

            def leave(_e, ps=parts, gl=g):
                for p in ps:
                    p.configure(bg=bg)
                gl.configure(fg=dim)

            def run(_e, fn=cmd):
                self.close()
                app.root.after(1, fn)
            for p in parts:
                p.bind("<Enter>", enter)
                p.bind("<Leave>", leave)
                p.bind("<ButtonRelease-1>", run)
        w.update_idletasks()
        W, H = w.winfo_reqwidth(), w.winfo_reqheight()
        l, t, r, b = work_area(user32.GetSystemMetrics(0), user32.GetSystemMetrics(1))
        if x + W > r:
            x = max(l, x - W)
        if y + H > b:
            y = max(t, y - H)
        w.geometry(f"{W}x{H}+{x}+{y}")
        w.deiconify()
        w.update_idletasks()
        try:
            h = hwnd_of(w)
            hide_from_alttab(w)
            dwm = ctypes.WinDLL("dwmapi")
            v = ctypes.c_int(1)                                     # DWMWCP_DONOTROUND — как cmd
            dwm.DwmSetWindowAttribute(wintypes.HWND(h), 33, ctypes.byref(v), 4)
            rr, gg, bb = (int(border[i:i + 2], 16) for i in (1, 3, 5))
            v = ctypes.c_uint(rr | gg << 8 | bb << 16)              # DWMWA_BORDER_COLOR
            dwm.DwmSetWindowAttribute(wintypes.HWND(h), 34, ctypes.byref(v), 4)
            user32.SetForegroundWindow(h)
        except Exception:
            pass
        w.focus_force()
        w.bind("<Escape>", lambda e: self.close())
        self.poll()

    def poll(self):
        """Щелчок мимо меню (в любом окне, на столе, на панели задач) — закрыть."""
        if not self.alive:
            return
        try:
            if time.time() - self.t0 > .2 and any(user32.GetAsyncKeyState(k) & 0x8000 for k in (1, 2, 4)):
                p = wintypes.POINT()
                user32.GetCursorPos(ctypes.byref(p))
                x, y = self.win.winfo_rootx(), self.win.winfo_rooty()
                if not (x <= p.x < x + self.win.winfo_width() and y <= p.y < y + self.win.winfo_height()):
                    return self.close()
            self.win.after(30, self.poll)
        except tk.TclError:
            self.alive = False

    def close(self):
        if not self.alive:
            return
        self.alive = False
        if PopMenu.cur is self:
            PopMenu.cur = None
        try:
            self.win.destroy()
        except tk.TclError:
            pass


class TitleBar:
    """Своя шапка окна, как у прежней программы (по образцу «VIBE STORE · Helper»): окно без системной рамки,
    полоса 22 px #141415, слева «> DESK WIDGETS» моноширинным, справа кнопки в стиле Windows 11 (свернуть,
    развернуть, закрыть). Скругление углов и рамка — DWM. Окно двигается за шапку, двойной клик разворачивает,
    размер меняется за края."""
    BG, H = "#0c0c0c", 22
    HOVER, CLOSE_HOVER, BORDER, FG, ACCENT = "#262626", "#c42b1c", "#4a4a4a", "#cccccc", "#cccccc"
    GLYPHS = dict(minimize="", maximize="", restore="", close="")
    GLYPHS_PLAIN = dict(minimize="—", maximize="▢", restore="❐", close="✕")

    def __init__(self, win, scale, title, on_close, edge_bg):
        self.win, self.s, self.on_close, self.edge_bg = win, scale, on_close, edge_bg
        self.maximized, self.normal_geometry, self.drag, self.minimizing = False, None, None, False
        self.resizing = self.resize_job = None
        win.overrideredirect(True)
        fams = set(tkfont.families(win))
        bar = self.bar = tk.Frame(win, bg=self.BG, height=self.px(self.H))
        bar.pack(side="top", fill="x")
        bar.pack_propagate(False)
        lbl = self.lbl = tk.Frame(bar, bg=self.BG)
        lbl.pack(side="left", padx=(self.px(10), 0))
        mono = next((f for f in ("Cascadia Mono", "Consolas") if f in fams), "Courier New")
        self.mono = mono
        f = (mono, -self.px(11.5), "bold")
        parts = [tk.Label(lbl, text=">", font=f, fg=self.ACCENT, bg=self.BG, bd=0, padx=0, pady=0),
                 tk.Label(lbl, text=" " + title, font=f, fg=self.FG, bg=self.BG, bd=0, padx=0, pady=0)]
        self.parts = parts
        self.buttons, self.edges = [], []
        for p_ in parts:
            p_.pack(side="left")
        self.icon_font = next((f for f in ("Segoe Fluent Icons", "Segoe MDL2 Assets") if f in fams), None)
        self.icons = self.GLYPHS if self.icon_font else self.GLYPHS_PLAIN
        self.button("close", self.on_close, self.CLOSE_HOVER).pack(side="right", fill="y")
        self.max_button = self.button("maximize", self.toggle_maximize, self.HOVER)
        self.max_button.pack(side="right", fill="y")
        self.button("minimize", self.minimize, self.HOVER).pack(side="right", fill="y")
        for w in [bar, lbl] + parts:
            w.bind("<ButtonPress-1>", self.drag_start)
            w.bind("<B1-Motion>", self.drag_move)
            w.bind("<Double-Button-1>", lambda e: self.toggle_maximize())
        win.bind("<Map>", self.on_map, add="+")
        win.after(60, self.apply_style)

    def px(self, v):
        return int(round(v * self.s))

    def button(self, key, command, hover):
        frame = tk.Frame(self.bar, width=self.px(self.H + 24), height=self.px(self.H), bg=self.BG)
        frame.pack_propagate(False)
        cell = tk.Label(frame, text=self.icons[key], width=1, bg=self.BG, fg=self.FG,
                        font=(self.icon_font, 7) if self.icon_font else ("Segoe UI", 9),
                        anchor="center", bd=0, padx=0, pady=0, cursor="hand2")
        cell.pack(fill="both", expand=True)
        frame.cell = cell

        def paint(color, fg):
            frame.configure(bg=color)
            cell.configure(bg=color, fg=fg)
        self.buttons.append((frame, cell))
        cell.bind("<Enter>", lambda e: paint(hover if hover == self.CLOSE_HOVER else self.HOVER,
                                             "#ffffff" if hover == self.CLOSE_HOVER else self.FG))
        cell.bind("<Leave>", lambda e: paint(self.BG, self.FG))
        cell.bind("<ButtonRelease-1>", lambda e: command() if 0 <= e.x < cell.winfo_width()
                  and 0 <= e.y < cell.winfo_height() else None)
        return frame

    def hwnd(self):
        return user32.GetParent(self.win.winfo_id())

    def recolor(self, bg, fg, accent, border, hover):
        """Тема приложения поменялась — перекрасить шапку (и рамку окна)."""
        self.BG, self.FG, self.ACCENT, self.BORDER, self.HOVER = bg, fg, accent, border, hover
        for w in [self.bar, self.lbl] + self.edges:
            w.configure(bg=bg)
        self.parts[0].configure(bg=bg, fg=accent)
        self.parts[1].configure(bg=bg, fg=fg)
        for frame, cell in self.buttons:
            frame.configure(bg=bg)
            cell.configure(bg=bg, fg=fg)
        self.apply_style()

    def set_font(self, family=None):
        """Шрифт надписи «> DESK WIDGETS»: свой у темы (пиксельный — без жирного, кратно 11 px) или обычный."""
        f = (family, -self.px(11)) if family else (self.mono, -self.px(11.5), "bold")
        for p_ in self.parts:
            p_.configure(font=f)

    def apply_style(self):
        """Кнопка в панели задач (у окна без рамки её иначе нет), скругление углов и тонкая рамка (DWM)."""
        try:
            h = self.hwnd()
            style = user32.GetWindowLongW(h, -20)
            wanted = (style & ~0x00000080) | 0x00040000               # без TOOLWINDOW, с APPWINDOW
            if wanted != style:
                user32.SetWindowLongW(h, -20, wanted)
                if self.win.winfo_viewable():
                    self.win.withdraw()
                    self.win.after(10, self.win.deiconify)
            dwm = ctypes.WinDLL("dwmapi")
            corner = ctypes.c_int(1 if self.maximized else 2)            # DWMWCP_DONOTROUND / ROUND
            dwm.DwmSetWindowAttribute(wintypes.HWND(h), 33, ctypes.byref(corner), 4)
            b = self.BORDER
            border = ctypes.c_int(int(b[5:7] + b[3:5] + b[1:3], 16))      # COLORREF = 0x00BBGGRR
            dwm.DwmSetWindowAttribute(wintypes.HWND(h), 34, ctypes.byref(border), 4)
        except Exception:
            pass

    def on_map(self, e=None):
        # после сворачивания в панель задач возвращаем окно без системной рамки
        if e is not None and e.widget is not self.win:
            return
        if self.minimizing and self.win.state() == "normal":
            self.minimizing = False
            self.win.overrideredirect(True)
            self.win.after(30, self.apply_style)

    def minimize(self):
        # окно без рамки свернуть нельзя — на время сворачивания возвращаем обычную рамку
        self.minimizing = True
        self.win.overrideredirect(False)
        self.win.iconify()

    def restore(self):
        self.win.deiconify()
        if self.minimizing:
            self.win.after(10, self.on_map)
        self.win.lift()
        self.win.focus_force()

    def toggle_maximize(self):
        if self.maximized:
            self.maximized = False
            self.win.wm_geometry(self.normal_geometry or f"{self.px(1200)}x{self.px(760)}+60+40")
        else:
            self.normal_geometry = self.win.wm_geometry()
            self.maximized = True
            W, H = user32.GetSystemMetrics(0), user32.GetSystemMetrics(1)
            l, t, r, b = work_area(W, H)
            self.win.wm_geometry(f"{r - l}x{b - t}+{l}+{t}")
        self.max_button.cell.configure(text=self.icons["restore" if self.maximized else "maximize"])
        self.win.after(30, self.apply_style)

    def drag_start(self, e):
        self.drag = (e.x_root - self.win.winfo_x(), e.y_root - self.win.winfo_y())

    def drag_move(self, e):
        if not self.drag:
            return
        if self.maximized:          # потянули развёрнутое окно — обычный размер под курсором
            self.toggle_maximize()
            self.drag = (self.win.winfo_width() // 2, self.drag[1])
        self.win.wm_geometry(f"+{e.x_root - self.drag[0]}+{e.y_root - self.drag[1]}")

    def build_edges(self):
        """Края для изменения размера (у окна без рамки своих нет) — полоски поверх окна; создавать после содержимого."""
        edge, corner = self.px(5), self.px(12)
        bar_h = self.px(self.H)
        btns = 3 * self.px(self.H + 24)
        specs = (
            ("n", "size_ns", dict(x=corner, y=0, relwidth=1, width=-(corner + btns), height=3)),
            ("s", "size_ns", dict(x=corner, rely=1, y=-edge, relwidth=1, width=-2 * corner, height=edge)),
            ("w", "size_we", dict(x=0, y=bar_h, relheight=1, height=-(bar_h + corner), width=edge)),
            ("e", "size_we", dict(relx=1, x=-edge, y=bar_h, relheight=1, height=-(bar_h + corner), width=edge)),
            ("nw", "size_nw_se", dict(x=0, y=0, width=corner, height=4)),
            ("sw", "size_ne_sw", dict(x=0, rely=1, y=-corner, width=corner, height=corner)),
            ("se", "size_nw_se", dict(relx=1, x=-corner, rely=1, y=-corner, width=corner, height=corner)),
        )
        for side, cursor, place in specs:
            f = tk.Frame(self.win, bg=self.BG if side in ("n", "nw") else self.edge_bg, cursor=cursor,
                         highlightthickness=0, bd=0)
            f.place(**place)
            if side in ("n", "nw"):
                self.edges.append(f)
            f.bind("<ButtonPress-1>", lambda e, side=side: self.resize_start(e, side))
            f.bind("<B1-Motion>", self.resize_move)
            f.bind("<ButtonRelease-1>", self.resize_end)
            f.lift()

    def resize_start(self, e, side="se"):
        if self.maximized:
            self.resizing = None
            return
        w = self.win
        self.resizing = (side, e.x_root, e.y_root, w.winfo_x(), w.winfo_y(), w.winfo_width(), w.winfo_height())

    def resize_move(self, e):
        if not self.resizing:
            return
        side, x0, y0, left, top, width, height = self.resizing
        dx, dy = e.x_root - x0, e.y_root - y0
        min_w, min_h = self.win.wm_minsize()
        if "e" in side:
            width = max(min_w, width + dx)
        if "s" in side:
            height = max(min_h, height + dy)
        if "w" in side:
            nw = max(min_w, width - dx)
            left, width = left + width - nw, nw
        if "n" in side:
            nh = max(min_h, height - dy)
            top, height = top + height - nh, nh
        self.resize_target = f"{width}x{height}+{left}+{top}"
        if not self.resize_job:                 # не чаще раза за кадр
            self.resize_job = self.win.after(16, self.resize_apply)

    def resize_apply(self):
        self.resize_job = None
        t = getattr(self, "resize_target", None)
        if t:
            self.win.wm_geometry(t)

    def resize_end(self, e=None):
        if self.resize_job:
            self.win.after_cancel(self.resize_job)
        self.resize_apply()
        self.resizing = None


class SettingsWindow:
    """Окно программы: шапка как раньше, под ней — настройщик (локальный сайт) во встроенном браузере.
    «Режим редактирования» на странице → {t:'edit'} → слой редактирования на рабочем столе (DeskEditor)."""
    BG = "#0a0c10"            # фон настройщика (--bg в app.css)

    def __init__(self, app, page="/"):
        self.app = app
        s = app.scale
        self.win = tk.Toplevel(app.root)
        self.win.title("DESK WIDGETS")
        self.win.configure(bg=self.BG)
        if getattr(sys, "frozen", False):
            try:
                self.win.iconbitmap(sys.executable)
            except tk.TclError:
                pass
        self.win.minsize(int(760 * s), int(480 * s))
        self.bar = TitleBar(self.win, s, "DESK WIDGETS", self.close, self.BG)
        bar = THEME_BAR.get(app.cfg.get("app_theme") or "midnight")
        if bar:
            self.bar.recolor(*bar)
        self.bar.set_font(app.ui_font())
        self.hold = tk.Frame(self.win, bg=self.BG, bd=0, highlightthickness=0)
        self.hold.pack(fill="both", expand=True)
        geo = app.state.get("win")
        W, H = user32.GetSystemMetrics(0), user32.GetSystemMetrics(1)
        if not (isinstance(geo, str) and geo.count("+") == 2):
            w, h = min(int(1240 * s), W - 80), min(int(800 * s), H - 120)
            geo = f"{w}x{h}+{(W - w) // 2}+{max(20, (H - h) // 3)}"
        self.win.geometry(geo)
        self.bar.build_edges()
        self.win.update_idletasks()
        self.view = WebView(self.hold.winfo_id(), (self.hold.winfo_width(), self.hold.winfo_height()),
                            app.site + "/", on_message=self.on_msg, transparent=False, app=True)
        self.hold.bind("<Configure>", lambda e: self.view.resize(e.width, e.height))
        self.win.bind("<Configure>", self.remember, add="+")
        self.win.after(80, self.bar.restore)
        for d in (1500, 4000, 8000):         # шапка пересоздаёт окно (withdraw/deiconify) — браузер внутри может
            self.win.after(d, self.unhide)   # остаться скрытым: в окне пусто, хотя страница загружена

    def unhide(self):
        try:
            if self.win.winfo_viewable() and self.view.unhide():
                print("settings: браузер был скрыт — показал", file=sys.stderr)
        except (tk.TclError, OSError):
            pass

    def remember(self, e):
        if e.widget is self.win and not self.bar.maximized and self.win.state() == "normal":
            self.app.state["win"] = self.win.wm_geometry()

    def on_msg(self, m):
        t = m.get("t")
        a = self.app
        if t == "hello":
            a.check_updates(repeat=False)
            self.view.post({"t": "state", "token": "local", "login": None, "autostart": autostart_get(), "data": DATA_DIR,
                            "version": VERSION, "update": a.update_info, "look": a.look, "gaming": a.gaming,
                            "mons": a.mon_desk(None).get("mons", [])})
        elif t == "edit":
            a.edit_desk()
        elif t == "theme" and m.get("bar"):
            try:
                a.theme_colors = (m["bar"], m.get("fg") or "#e6eaf2", m.get("accent") or "#5a86e0",
                                  m.get("border") or "#283040", m.get("hover") or "#1d2430")
                if not all(len(c) == 7 and c[0] == "#" for c in a.theme_colors):
                    a.theme_colors = None
                self.bar.recolor(m["bar"], m.get("fg") or "#e6eaf2", m.get("accent") or "#5a86e0",
                                 m.get("border") or "#283040", m.get("hover") or "#1d2430")
                self.win.configure(bg=m.get("bg") or self.BG)
                self.hold.configure(bg=m.get("bg") or self.BG)
                a.theme_key = m.get("key") or ""
                self.bar.set_font(a.ui_font())
            except tk.TclError:
                pass
        elif t == "autostart":
            a.set_autostart(bool(m.get("on")))
        elif t == "rebuild":
            a.rebuild()
        elif t == "open_data":
            os.makedirs(DATA_DIR, exist_ok=True)
            os.startfile(DATA_DIR)
        elif t == "quit":
            a.quit()
        elif t == "hide":
            self.close()
        elif t == "update":
            a.do_update()
        elif t == "check_update":
            a.check_updates(repeat=False, report=True)
        elif t == "save_file":
            self.save_file(str(m.get("name") or "deskwidgets.json"), str(m.get("text") or ""))
        elif t == "log":
            self.view.post({"t": "log", "text": private(log_tail())})
        elif t == "open_log":
            if os.path.exists(LOG_PATH):
                os.startfile(LOG_PATH)
        elif t == "report":
            webbrowser.open(report_url(str(m.get("note") or "")[:500]))
        elif t == "devices":                                   # настройщику нужен список устройств
            a.devices.want(True)
        elif t == "imgsearch" and m.get("q"):                  # поиск картинки устройства в браузере
            webbrowser.open("https://www.google.com/search?tbm=isch&q=" +
                            urllib.parse.quote(str(m["q"])[:120] + " png"))
        elif t == "err":
            print("окно программы:", str(m.get("msg"))[:500], file=sys.stderr)

    def save_file(self, name, text):
        """Экспорт конфига: обычное окно «Сохранить как» (страница сама скачивать файлы не умеет)."""
        from tkinter import filedialog
        path = filedialog.asksaveasfilename(parent=self.win, title="Сохранить конфиг", initialfile=name,
                                            defaultextension=".json", filetypes=[("Конфиг DeskWidgets", "*.json")],
                                            initialdir=os.path.join(os.path.expanduser("~"), "Desktop"))
        if not path:
            return self.view.post({"t": "saved", "path": None})
        try:
            with open(path, "w", encoding="utf-8") as f:
                f.write(text)
            self.view.post({"t": "saved", "path": path})
        except OSError as ex:
            self.view.post({"t": "saved", "path": None, "error": str(ex)})

    def show(self, page=None, select=None):
        """Показать окно (из трея, меню, второй копией). Если оно было спрятано или свёрнуто — заставка «консоли»:
        страница заранее закрывает себя пустой консолью (arm), а когда окно видно — проигрывает её (intro.js)."""
        try:
            hidden = getattr(self, "armed", False) or self.win.state() in ("withdrawn", "iconic")
        except tk.TclError:
            hidden = False
        if hidden and not getattr(self, "armed", False):
            self.view.post({"t": "intro", "arm": True})
            self.armed = True
            return self.win.after(90, lambda: self.show(page, select))
        self.bar.restore()
        self.win.after(300, self.unhide)
        self.app.check_updates(repeat=False)
        if hidden:
            self.armed = False
            self.view.post({"t": "intro"})
        if select:
            self.view.post({"t": "select", "id": select})

    def close(self):
        """Крестик: окно прячется в трей (виджеты и программа работают дальше); в первый раз — подсказка у значка."""
        a = self.app
        a._write(STATE_PATH, a.state)
        self.win.withdraw()
        self.view.post({"t": "intro", "arm": True})     # к следующему показу страница уже закрыта «консолью»
        self.armed = True
        self.win.after(60000, self.unload)
        if not a.state.get("tray_hint") and a.tray:
            a.state["tray_hint"] = True
            a._write(STATE_PATH, a.state)
            a.tray.balloon("DeskWidgets работает в трее", "Виджеты остаются на столе. Окно — по значку у часов, "
                           "меню и выход — правой кнопкой.")

    def unload(self):
        """Окно так и лежит в трее — закрыть совсем вместе с браузером (освобождает 100–200 МБ);
        из трея оно откроется заново за секунду."""
        try:
            if self.win.state() != "withdrawn" or self.app.settings is not self:
                return
        except tk.TclError:
            return
        self.app.settings = None
        self.destroy()
        self.app.root.after(3000, trim_memory)

    def destroy(self):
        self.view.close()
        self.win.destroy()


class DeskEditor:
    """Режим редактирования прямо на рабочем столе: окно поверх всех на всю рабочую область, прозрачное (DWM),
    в нём /edit.html?desk=1 рисует виджеты на их местах — тянуть, менять размер, добавлять, удалять.
    Настоящие окна виджетов на это время спрятаны, остальные окна свёрнуты."""

    def __init__(self, app, mon=None):
        self.app = app
        self.mon = mon
        l, t, r, b = self.area()
        self.win = tk.Toplevel(app.root)
        self.win.overrideredirect(True)
        self.win.configure(bg=KEY)
        self.win.geometry(f"{r - l}x{b - t}+{l}+{t}")
        self.win.attributes("-topmost", True)
        self.hold = tk.Frame(self.win, bg=KEY, bd=0, highlightthickness=0)
        self.hold.pack(fill="both", expand=True)
        self.win.update_idletasks()
        dwm_transparent(self.win)
        self.view = WebView(self.hold.winfo_id(), (r - l, b - t), app.site + "/edit.html?desk=1", on_message=self.on_msg)
        self.win.after(150, lambda: hide_from_alttab(self.win))
        for ms in (1500, 4000):                             # браузер внутри окна бывает скрытым — показать
            self.win.after(ms, self.view.unhide)

    def area(self):
        """Рабочая область монитора, на котором идёт редактирование (абсолютные координаты)."""
        d = self.app.desk
        m = next((x for x in d.get("mons") or [] if x["id"] == self.mon), None)
        return m["work"] if m else d["work"]

    def on_msg(self, m):
        t = m.get("t")
        if t == "hello":
            self.view.post({"t": "desk", "info": self.app.mon_desk(self.mon)})
            self.focus()
        elif t == "mon" and any(x["id"] == m.get("id") for x in self.app.desk.get("mons") or []):
            self.mon = m["id"]                               # перейти на другой монитор
            l, t_, r, b = self.area()
            try:
                self.win.geometry(f"{r - l}x{b - t_}+{l}+{t_}")
                self.win.update_idletasks()
            except tk.TclError:
                return
            self.view.resize(r - l, b - t_)
            self.view.post({"t": "desk", "info": self.app.mon_desk(self.mon)})
            self.focus()
        elif t == "done":
            self.app.end_edit()
        elif t == "select" and m.get("id"):                   # ⚙ → «Все настройки»: выйти из редактора, открыть окно
            wid = m["id"]
            self.app.end_edit()
            self.app.open_settings(select=wid)

    def focus(self):
        try:
            self.win.focus_force()
        except tk.TclError:
            pass
        self.view.focus()

    def close(self):
        self.view.close()
        try:
            self.win.destroy()
        except tk.TclError:
            pass


UNIT = 80   # ячейка своей сетки по умолчанию, логические px (cfg.unit)


def own_grid(work, scale, unit, rect=None):
    """Своя сетка на весь экран (не ячейки значков): квадратные ячейки unit логических px по центру рабочей
    области. rect (экран монитора) — сетка вплотную к панели задач: прижата к краю рабочей области со стороны
    панели (нет панели — к низу). То же, что DW.gridOf на сайте — менять обе."""
    u = int(min(200, max(40, unit or UNIT)) * scale + 0.5)
    W, H = work[2] - work[0], work[3] - work[1]
    cols, rows = max(1, W // u), max(1, H // u)
    cw = ch = u
    if rect:                          # клетки чуть растягиваются — сетка заполняет всю рабочую область
        cw, ch = W // cols, H // rows
    ox, oy = work[0] + (W - cols * cw) // 2, work[1] + (H - rows * ch) // 2
    if rect:
        if work[0] > rect[0]:
            ox = work[0]
        elif work[2] < rect[2]:
            ox = work[2] - cols * cw
        oy = work[1] if work[1] > rect[1] else work[3] - rows * ch
    return {"cw": cw, "ch": ch, "ox": ox, "oy": oy, "cols": cols, "rows": rows}


def layout(widgets, cw, ch, ox, oy):
    """То же, что DW.layout на сайте: виджет занимает ячейки значков, карточка квадратная (u = min(cw, ch)),
    соседние виджеты «магнитятся» — группа раскладывается вплотную по u от своей первой ячейки."""
    u, n = min(cw, ch), len(widgets)
    rnd = lambda v: int(v + 0.5) if v >= 0 else -int(-v + 0.5)
    if max(cw, ch) <= u * 1.15:       # почти квадратные клетки (сетка вплотную) — виджет занимает свои клетки целиком
        return {w["id"]: (rnd(ox + w["gx"] * cw + (cw - u) / 2), rnd(oy + w["gy"] * ch + (ch - u) / 2),
                          rnd(w["size"][0] * cw - (cw - u)), rnd(w["size"][1] * ch - (ch - u))) for w in widgets}
    par = list(range(n))

    def find(i):
        while par[i] != i:
            par[i] = par[par[i]]
            i = par[i]
        return i
    for i in range(n):
        for j in range(i + 1, n):
            a, b = widgets[i], widgets[j]
            sx = min(a["gx"] + a["size"][0], b["gx"] + b["size"][0]) - max(a["gx"], b["gx"])
            sy = min(a["gy"] + a["size"][1], b["gy"] + b["size"][1]) - max(a["gy"], b["gy"])
            if sx >= 0 and sy >= 0 and (sx > 0 or sy > 0):
                par[find(i)] = find(j)
    box = {}
    for i, w in enumerate(widgets):
        b = box.setdefault(find(i), [10 ** 9, 10 ** 9, -10 ** 9, -10 ** 9])
        b[0], b[1] = min(b[0], w["gx"]), min(b[1], w["gy"])
        b[2], b[3] = max(b[2], w["gx"] + w["size"][0]), max(b[3], w["gy"] + w["size"][1])
    out = {}
    for i, w in enumerate(widgets):
        x0, y0, x1, y1 = box[find(i)]
        out[w["id"]] = (rnd(ox + x0 * cw + (cw - u) / 2 + (w["gx"] - x0) * u),
                        rnd(oy + y0 * ch + (ch - u) / 2 + (w["gy"] - y0) * u),
                        rnd(w["size"][0] * u), rnd(w["size"][1] * u))
    return out


# ================================================================ программа
class App:
    def __init__(self):
        try:
            ctypes.windll.shcore.SetProcessDpiAwareness(1)
        except Exception:
            pass
        self.root = tk.Tk()
        self.root.withdraw()
        try:
            load_ui_fonts()
        except Exception as ex:
            print("fonts:", ex, file=sys.stderr)
        self.root.report_callback_exception = lambda t, v, tb: print("ОШИБКА в Tk:" + NL + _trace(t, v, tb),
                                                                     file=sys.stderr)
        self.scale = self.root.winfo_fpixels("1i") / 96.0
        self.state = self._read(STATE_PATH) or {}
        if not self.state.get("local"):      # первый запуск без хостинга
            if self.state.get("token"):
                # был подключён к сайту на хостинге — оттуда один раз переносятся настройки и фото (import_old)
                self.state["remote"] = {"site": self.state.get("site") or OLD_SITE, "token": self.state["token"]}
            for k in ("site", "token", "login", "answered", "shot", "wkey", "wall", "migrate"):
                self.state.pop(k, None)
            self.state["local"] = True
        self.site = dwserver.serve_local(DATA_DIR, STATIC_DIR)   # сайт внутри программы: http://127.0.0.1:порт
        self.cfg = self._read(CACHE_PATH) or {"widgets": [], "skin": "ascii"}
        self.rev = None
        self.wins = {}
        self.settings = None               # окно программы с настройщиком (SettingsWindow), если открыто
        self.editor = None                 # режим редактирования на рабочем столе (DeskEditor)
        self.tray = None
        self.minimized = []                # окна, свёрнутые на время редактирования
        self.hidden = False                # «Скрыть виджеты» из трея (кроме виджетов с w.nohide)
        self.tb_pid = 0                    # Проводник, в который загружен модуль панели (0 — не загружен)
        self.tb_dll = None                 # копия dwtaskbar.dll в CFG_DIR (готовится при первой загрузке)
        self.tb_injects = []               # время последних загрузок — защита от цикла падений Проводника
        self.snapping = False
        self.last_sys = None
        self._prev_cpu = cpu_times()
        self.media = MediaWatch()
        self.sampler = Sampler()               # сеть и видеокарта
        self.audio = Audio()                   # микшер и переключатели
        self.devices = DeviceWatch()           # подключённые устройства и их заряд
        self.gaming = False                    # игровой режим: что-то на весь экран — виджеты спят
        self.profiles = {}                     # конфиги (для меню в трее): {list, active}
        self.alarm_min, self.snoozes, self.ringing = "", [], None
        self.inbox = queue.Queue()         # результаты сетевых запросов из фоновых потоков
        self.update_info = None            # новый релиз на GitHub (check_update), если есть
        self.look = sys_look()             # тема и акцентный цвет Windows (для «как в Windows»)
        self.updating = False
        self.update_at = 0                 # когда последний раз спрашивали GitHub
        self.desk = self.read_desk()
        self._prog = None                  # окно рабочего стола (меняется при перезапуске Проводника)
        self._crash_job = None
        self.apps_ids = set()              # приложения ПК (для виджета «Папка»): что можно запускать
        self.apps_at = 0                   # когда последний раз отправляли список на сайт
        WebView.on_crash = self.on_crash
        # автозапуск: включён, пока его не выключили в меню (и путь к exe обновляется, если exe переложили)
        if not self.state.get("autostart_off") or autostart_get():
            try:
                autostart_set(True)
            except OSError:
                pass
        if WebEnv.failed is None:
            WebEnv.get(lambda env: None)
        if WebEnv.failed and not webview2_dll():
            messagebox.showerror(APP, WebEnv.failed)
        self.started_at = time.time()
        try:
            self.tray = Tray(self.open_settings, lambda: self.menu(None))
        except Exception as ex:
            print("tray:", ex, file=sys.stderr)
        if not self.state.get("imported") and self.import_old():   # до окон: иначе настройщик создаст стандартный набор
            self.state["imported"] = True
            self._write(STATE_PATH, self.state)
        self.start()
        self.poll()
        self.root.after(200, self.pump)
        self.root.after(1000, self.tick_sys)
        self.root.after(700, self.watch_flag)
        self.root.after(3000, self.watch_look)

    def watch_look(self):
        """Раз в 3 с: сменили тему или акцентный цвет Windows — виджеты и окно программы перерисовываются."""
        try:
            look = sys_look()
            if look != self.look:
                self.look = look
                for ww in self.wins.values():
                    ww.refresh()
                if self.settings:
                    self.settings.view.post({"t": "look", "look": look})
        except Exception as ex:
            print("look:", ex, file=sys.stderr)
        self.root.after(3000, self.watch_look)

    def start(self):
        """Показать виджеты, когда рабочий стол готов: при автозапуске программа может стартовать раньше
        Проводника — тогда окна не к чему привязать и они уходят под рабочий стол."""
        if not desktop_ready() and time.time() - self.started_at < 120:
            self.root.after(1500, self.start)
            return
        if "--autostart" in sys.argv and time.time() - self.started_at < 4:
            self.root.after(2500, self.start)   # сразу после входа значки ещё раскладываются
            return
        self.desk = self.read_desk()
        self._prog = user32.FindWindowW("Progman", None)
        if self.cfg.get("widgets"):
            self.rebuild()
        self.send_desk()
        if not any(a in sys.argv for a in ("--autostart", "--no-settings")):
            self.open_settings()               # запустили вручную — открыть окно программы
        self.root.after(3000, self.watch_grid)
        self.root.after(5000, self.watch_health)
        self.root.after(4000, self.watch_game)
        self.root.after(30000, self.watch_memory)
        self.root.after(1000, self.watch_alarms)
        self.root.after(6000, self.watch_taskbar)
        self.check_updates()

    def taskbar_load(self, pid):
        """Загрузить модуль панели в Проводник pid в отдельном потоке (COM не на потоке Tk)."""
        if not self.tb_dll:
            src = taskbar_dll_src()
            if not src:
                print("модуль панели: dwtaskbar.dll не найден", file=sys.stderr)
                return
            try:                              # копия со своим именем (старую Проводник держит до перезапуска)
                data = open(src, "rb").read()
                dst_dir = os.path.join(CFG_DIR, "taskbar")
                os.makedirs(dst_dir, exist_ok=True)
                dst = os.path.join(dst_dir, "dwtaskbar-%s.dll" % hashlib.sha1(data).hexdigest()[:10])
                if not os.path.exists(dst):
                    with open(dst, "wb") as f:
                        f.write(data)
                self.tb_dll = dst
            except OSError as ex:
                print("модуль панели: не скопировать dll:", ex, file=sys.stderr)
                return
        try:
            write_taskbar_style()          # стиль «островами» — если файла ещё нет (ручные правки не затираем)
            write_start_assets()           # картинки логотипа Пуска
            install_departure_font()       # шрифт CMD для панели
        except OSError as ex:
            print("модуль панели: подготовка:", ex, file=sys.stderr)
        dll = self.tb_dll
        threading.Thread(target=lambda: inject_taskbar(pid, dll), daemon=True, name="taskbar").start()

    def watch_taskbar(self):
        """Раз в 4 с: модуль панели включён и Проводник (пере)запущен → загрузить в него заново.
        Если Проводник быстро перезапускается снова и снова — вероятно, падает из-за модуля, выключаем."""
        try:
            if self.state.get("taskbar") and not self.state.get("taskbar_crash"):
                pid = explorer_pid()
                if pid and pid != self.tb_pid:
                    now = time.time()
                    self.tb_injects = [t for t in self.tb_injects if now - t < 90] + [now]
                    if len(self.tb_injects) > 4:        # >4 загрузок за 90 с — цикл падений
                        self.state["taskbar_crash"] = True
                        self._write(STATE_PATH, self.state)
                        print("модуль панели отключён: Проводник перезапускается слишком часто", file=sys.stderr)
                    else:
                        self.tb_pid = pid
                        self.taskbar_load(pid)
        except Exception as ex:
            print("watch_taskbar:", ex, file=sys.stderr)
        self.root.after(4000, self.watch_taskbar)

    def set_taskbar(self, on):
        """Включить/выключить модуль панели (из трея). Вкл — сразу загрузить модуль; выкл — перезапустить
        Проводник, иначе модуль не выгрузится и панель останется стилизованной."""
        self.state["taskbar"] = bool(on)
        if on:
            self.state.pop("taskbar_crash", None)
            self.tb_injects = []
            try:
                write_taskbar_style(); write_start_assets(); install_departure_font()
            except OSError:
                pass
            self._write(STATE_PATH, self.state)
            pid = explorer_pid()
            self.tb_pid = pid
            if pid:
                self.taskbar_load(pid)      # загрузить сразу, не ждать тика
        else:
            self.tb_pid = 0
            self._write(STATE_PATH, self.state)
            restart_explorer()              # снять модуль — вернуть обычную панель (виджеты вернёт watch_health)

    def watch_game(self):
        """Раз в 2 с: игра/видео на весь экран → виджеты засыпают (страницы гасят таймеры и анимации, программа не
        опрашивает систему и плеер). Выключается в «Настройках» (cfg.game_mode)."""
        try:
            full, what = fullscreen_app() if self.cfg.get("game_mode", True) and not self.editor else (False, "")
            if full != self.gaming:
                self.gaming = full
                print("игровой режим:", "виджеты спят (" + what + ")" if full else "виджеты проснулись", file=sys.stderr)
                for ww in self.wins.values():
                    if ww.ready:
                        ww.view.post({"t": "sleep", "on": full})
                if self.settings:
                    self.settings.view.post({"t": "gaming", "on": full})
        except Exception as ex:
            print("game:", ex, file=sys.stderr)
        self.root.after(2000, self.watch_game)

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

    # --- локальный сайт (запросы в фоне; ответы — через self.inbox в главный поток)
    def call(self, method, path, body=None, raw=None):
        """Синхронный запрос (только из фоновых потоков)."""
        headers = {"User-Agent": APP}
        if raw is not None:
            data, headers["Content-Type"] = raw, "application/octet-stream"
        else:
            data = json.dumps(body).encode("utf-8") if body is not None else None
            headers["Content-Type"] = "application/json"
        req = urllib.request.Request(self.site + path, method=method, data=data, headers=headers)
        with urllib.request.urlopen(req, timeout=30) as r:
            return json.loads(r.read().decode("utf-8") or "{}")

    def request(self, method, path, body=None, tag=None):
        def run():
            try:
                res = self.call(method, path, body)
                if tag:
                    self.inbox.put((tag, res))
            except urllib.error.HTTPError as ex:
                if tag:
                    self.inbox.put((tag + ":err", ex.code))
            except Exception as ex:
                print("site:", ex, file=sys.stderr)
                if tag:
                    self.inbox.put((tag + ":err", 0))
        threading.Thread(target=run, daemon=True).start()

    def poll(self):
        self.request("GET", "/api/rev", tag="rev")
        self.root.after(2000, self.poll)

    def pump(self):
        now = time.time()
        due = [j for j in WebView.jobs if j[0] <= now]
        if due:
            WebView.jobs[:] = [j for j in WebView.jobs if j[0] > now]
            for _, fn in due:
                try:
                    fn()
                except Exception as ex:
                    print("job:", ex, file=sys.stderr)
        try:
            while True:
                tag, res = self.inbox.get_nowait()
                try:
                    self.handle(tag, res)
                except Exception as ex:          # одна ошибка не должна останавливать обновления навсегда
                    print("pump:", tag, ex, file=sys.stderr)
        except queue.Empty:
            pass
        self.root.after(100, self.pump)

    def handle(self, tag, res):
        if tag == "rev":
            if res.get("rev") != self.rev:
                self.request("GET", "/api/config", tag="config")
                self.request("GET", "/api/profiles", tag="profiles")
            snap = res.get("snap") or 0
            if snap > self.state.get("answered", 0) and not self.snapping:
                self.snapshot(snap)
                if time.time() - self.apps_at > 600:      # настройщик открыт — освежить список приложений
                    self.send_apps()
            if time.time() - self.apps_at > 6 * 3600 and time.time() - self.started_at > 20:
                self.send_apps()
        elif tag == "profiles":
            self.profiles = res
        elif tag == "changed":               # конфиг поменяли не из окна программы — окну перечитать
            if self.settings:
                self.settings.view.post({"t": "config"})
        elif tag == "update":
            self.got_update(res)
        elif tag == "upd_check":
            if self.settings:
                self.settings.view.post(dict(res, t="upd_check", version=VERSION))
        elif tag == "upd":
            if self.settings:
                self.settings.view.post(dict(res, t="upd"))
            if res.get("err"):
                self.updating = False
        elif tag == "config":
            self.rev = res.get("rev")
            if res.get("cfg"):
                self.apply(res["cfg"])
        elif tag in ("snapped", "wall"):
            if tag == "snapped":
                self.snapping = False
            if res:
                glass = (self.state.get("wkey"), (self.state.get("wall") or {}).get("sig"))
                self.state.update(res)
                self._write(STATE_PATH, self.state)
                if glass != (self.state.get("wkey"), (self.state.get("wall") or {}).get("sig")):
                    for ww in self.wins.values():
                        ww.refresh()
        elif tag == "apps":
            self.apps_ids = set(res)

    def patch_text(self, wid, text):
        self.request("PATCH", f"/api/widget/{wid}", {"text": text})

    # --- перенос прежних настроек
    def import_old(self):
        """Первый запуск (в локальной базе нет настроек): взять их с сайта на хостинге, к которому ПК был
        подключён, иначе — последний конфиг из cache.json или config.json старой Tk-программы; фото виджетов —
        с прежнего сайта (они там по ссылке без входа). Синхронно: сайт отвечает быстро или не отвечает за 6 с.
        → True, если дальше переносить нечего (локальный сайт ответил)."""
        try:
            if self.call("GET", "/api/config").get("cfg"):
                return True
        except Exception as ex:
            print("import: локальный сайт не ответил —", ex, file=sys.stderr)
            return False
        old = self.state.get("remote") or {}
        site, cfg = old.get("site") or OLD_SITE, None
        if old.get("token"):
            try:
                req = urllib.request.Request(site + "/api/config",
                                             headers={"User-Agent": APP, "Authorization": "Bearer " + old["token"]})
                with urllib.request.urlopen(req, timeout=6) as r:
                    cfg = json.loads(r.read().decode("utf-8")).get("cfg")
            except Exception as ex:
                print("import: сайт недоступен —", ex, file=sys.stderr)
        if not (cfg and isinstance(cfg.get("widgets"), list)):
            cfg = self._read(CACHE_PATH) or self._read(LOCAL_PATH)
        if not (cfg and isinstance(cfg.get("widgets"), list) and cfg["widgets"]):
            return True
        for w in cfg["widgets"]:
            key = (w.get("opt") or {}).get("pic")
            if key:
                try:
                    with urllib.request.urlopen(f"{site}/api/pic/{key}", timeout=15) as r:
                        dwserver.import_pic(key, r.read())
                except Exception as ex:
                    print("import pic:", ex, file=sys.stderr)
        try:
            self.call("PUT", "/api/config", {"cfg": cfg})
        except Exception as ex:
            print("import:", ex, file=sys.stderr)
            return False
        self.cfg = cfg
        print("import: перенесено виджетов —", len(cfg["widgets"]), file=sys.stderr)
        return True

    # --- рабочий стол: экран, своя сетка, обои (для «жидкого стекла»)
    def read_desk(self, cfg=None):
        W, H = user32.GetSystemMetrics(0), user32.GetSystemMetrics(1)
        work, s = work_area(W, H), round(self.scale, 4)
        c = cfg or self.cfg
        unit, snap = c.get("unit"), bool(c.get("grid_snap"))     # snap — сетка вплотную к панели задач
        mons = [dict(m, grid=own_grid(m["work"], s, unit, m["rect"] if snap else None)) for m in monitors()]
        return {"screen": [W, H], "work": work, "scale": s, "snap": snap, "mons": mons,
                "grid": own_grid(work, s, unit, [0, 0, W, H] if snap else None)}

    def mon_of(self, w):
        """На каком мониторе виджет: свой w.mon, если такой монитор есть, иначе основной."""
        mons = self.desk.get("mons") or []
        if any(m["id"] == w.get("mon") for m in mons):
            return w.get("mon")
        return next((m["id"] for m in mons if m["primary"]), mons[0]["id"] if mons else None)

    def mon_desk(self, mid):
        """Рабочий стол одного монитора для редактора — в координатах этого монитора (как будто он единственный)."""
        mons = self.desk.get("mons") or []
        m = next((x for x in mons if x["id"] == mid), None) or next((x for x in mons if x["primary"]), None)
        info = dict(self.desk_info(), wkey=self.state.get("wkey"))
        if not m:
            return info
        l, t, r, b = m["rect"]
        wl, wt, wr, wb = m["work"]
        info.update(screen=[r - l, b - t], work=[wl - l, wt - t, wr - l, wb - t], mon=m["id"],
                    mons=[{"id": x["id"], "n": x["n"], "primary": x["primary"], "cols": x["grid"]["cols"],
                           "rows": x["grid"]["rows"]} for x in mons])
        return info

    def desk_info(self):
        return dict(self.desk, wall=self.state.get("wall") or wallpaper_info()[1], answered=self.state.get("answered", 0),
                    look=self.look)

    def send_desk(self):
        self.request("PUT", "/api/desk", {"info": self.desk_info()})
        self.sync_wall()

    def upload_wall(self, state):
        """Залить обои, если поменялись (для фона редактора и «жидкого стекла»). → {wall, wkey} или {}."""
        path, wall = wallpaper_info()
        old = state.get("wall") or {}
        if not wall["has"] or (wall["sig"] == old.get("sig") and state.get("wkey")):
            return {"wall": wall} if wall != old else {}
        with open(path, "rb") as f:
            res = self.call("PUT", "/api/desk/wall", raw=f.read())
        return {"wall": wall, "wkey": res.get("key") or state.get("wkey")}

    def sync_wall(self):
        state = dict(self.state)

        def run():
            try:
                res = self.upload_wall(state)
                if res:
                    self.inbox.put(("wall", res))
            except Exception as ex:
                print("wall:", ex, file=sys.stderr)
        threading.Thread(target=run, daemon=True).start()

    def glass_ctx(self, geo):
        """Для «жидкого стекла»: где окно на экране и откуда взять обои (логические px)."""
        if not self.state.get("wkey"):
            return None
        s, wall = self.scale, self.state.get("wall") or {}
        W, H = self.desk["screen"]
        return {"src": f"/api/wall/{self.state['wkey']}?s={wall.get('sig')}", "style": wall.get("style", "fill"),
                "screen": [W / s, H / s], "x": geo[0] / s, "y": geo[1] / s}

    def snapshot(self, req):
        """Настройщик просит свежие данные ПК (список приложений, обои). Снимков экрана больше нет."""
        self.snapping = True
        state = dict(self.state)

        def run():
            try:
                res = dict(self.upload_wall(state), answered=req)
                res.setdefault("wall", state.get("wall") or wallpaper_info()[1])
                info = dict(self.desk, **{k: res[k] for k in ("wall", "answered")})
                self.call("PUT", "/api/desk", {"info": info})
                self.inbox.put(("snapped", res))
            except Exception as ex:
                print("snapshot:", ex, file=sys.stderr)
                self.inbox.put(("snapped", None))
        threading.Thread(target=run, daemon=True).start()

    def send_apps(self):
        """Список приложений ПК со значками → сайт (в фоне). Значки — только те, которых на сайте ещё нет."""
        self.apps_at = time.time()

        def run():
            try:
                apps, icons = scan_apps()
                self.inbox.put(("apps", [a["id"] for a in apps]))
                need = self.call("PUT", "/api/desk/apps", {"apps": apps}).get("need") or []
                batch, size = {}, 0
                for ic in need:
                    png = icons.get(ic)
                    if not png:
                        continue
                    batch[ic] = base64.b64encode(png).decode("ascii")
                    size += len(batch[ic])
                    if size > 1_200_000:
                        self.call("PUT", "/api/desk/appicons", {"icons": batch})
                        batch, size = {}, 0
                if batch:
                    self.call("PUT", "/api/desk/appicons", {"icons": batch})
            except Exception as ex:
                print("apps:", ex, file=sys.stderr)
                self.apps_at = time.time() - 6 * 3600 + 600       # повтор через 10 минут
        threading.Thread(target=run, daemon=True).start()

    def launch_game(self, gid):
        """Плитка в «Играх Steam»: запустить, только если такая игра установлена (список — из библиотек Steam)."""
        gid = str(gid or "")
        if not gid.isdigit():
            return

        def run():
            try:
                if any(g["id"] == gid for g in dwserver.pcdata.steam_games(600)):
                    os.startfile("steam://rungameid/" + gid)
            except Exception as ex:
                print("game:", ex, file=sys.stderr)
        threading.Thread(target=run, daemon=True).start()

    # --- будильник: звонит программа (страница виджета может спать в игровом режиме)
    def watch_alarms(self):
        try:
            now = time.time()
            minute = time.strftime("%Y-%m-%d %H:%M")
            due = []
            if minute != self.alarm_min:
                self.alarm_min = minute
                lt = time.localtime()
                for w in self.cfg.get("widgets", []):
                    if w.get("kind") != "alarm":
                        continue
                    for a in (w.get("opt") or {}).get("alarms") or []:
                        m = re.fullmatch(r"(\d{1,2}):(\d{2})", str(a.get("t") or ""))
                        days = a.get("days") or []
                        if a.get("on", True) and m and (int(m[1]), int(m[2])) == (lt.tm_hour, lt.tm_min) and \
                                (not days or lt.tm_wday in days):
                            due.append((w, a))
            for s in [x for x in self.snoozes if x[0] <= now]:
                self.snoozes.remove(s)
                due.append(s[1:])
            for w, a in due:
                self.ring(w, a)
        except Exception as ex:
            print("alarm:", ex, file=sys.stderr)
        self.root.after(1000, self.watch_alarms)

    def ring(self, w, a):
        print("будильник:", a.get("t"), a.get("label") or "", file=sys.stderr)
        if self.ringing:
            self.ringing.close(silent=True)
        self.ringing = AlarmPopup(self, w, a)

    def launch(self, aid):
        """Значок в папке нажат: запустить, только если это приложение действительно лежит в папке."""
        aid = str(aid or "")
        ok = any(w.get("kind") == "folder" and any(a.get("id") == aid for a in (w.get("opt") or {}).get("apps") or [])
                 for w in self.cfg.get("widgets", []))
        if not ok or ("://" in aid and aid not in self.apps_ids):
            return
        try:
            launch_app(aid)
        except OSError as ex:
            print("launch:", ex, file=sys.stderr)

    # --- сетка и окна виджетов
    def gap(self):
        g = self.desk["grid"]
        return max(4, int(min(g["cw"], g["ch"]) * 0.07))

    def rects(self):
        ws = [w for w in self.cfg.get("widgets", []) if w.get("size") and "gx" in w]
        mons = self.desk.get("mons") or []
        if len(mons) < 2:
            g = self.desk["grid"]
            return layout(ws, g["cw"], g["ch"], g["ox"], g["oy"])
        out = {}
        for m in mons:                    # у каждого монитора своя сетка, «магнит» — только внутри монитора
            g = m["grid"]
            out.update(layout([w for w in ws if self.mon_of(w) == m["id"]], g["cw"], g["ch"], g["ox"], g["oy"]))
        return out

    def fix_cells(self, cfg):
        """Старые координаты → в ячейки своей сетки (версия 7). Версия 6 — ячейки значков рабочего стола: виджет
        ставится в ближайшую ячейку к тому месту, где стоял, ячейка — размером с прежнюю (визуально как было).
        Версия < 6 — старые квадратные ячейки (cfg.cell)."""
        v = cfg.get("version", 0)
        if v >= 7:
            return False
        ws = [w for w in cfg.get("widgets", []) if w.get("size") and "gx" in w]
        if v == 6:
            icw, ich, iox, ioy = icon_grid(self.scale)
            old = layout(ws, icw, ich, iox, ioy)
            cfg.setdefault("unit", int(min(icw, ich) / self.scale + 0.5))
        g = self.read_desk(cfg)["grid"]
        u = g["cw"]
        for w in ws:
            if v == 6:
                x, y = old[w["id"]][:2]
                w["gx"], w["gy"] = max(0, int((x - g["ox"]) / u + 0.5)), max(0, int((y - g["oy"]) / u + 0.5))
            else:
                k = cfg["cell"] * self.scale / u if cfg.get("cell") else 1
                w["gx"], w["gy"] = int(w["gx"] * k + 0.5), int(w["gy"] * k + 0.5)
            w["gx"] = max(0, min(w["gx"], g["cols"] - w["size"][0]))
        placed = []     # после округления виджеты могут наехать друг на друга — сдвинуть наехавшие вниз
        for w in sorted(ws, key=lambda w: (w["gy"], w["gx"])):
            sz = w["size"]
            while any(w["gx"] < p["gx"] + p["size"][0] and p["gx"] < w["gx"] + sz[0] and
                      w["gy"] < p["gy"] + p["size"][1] and p["gy"] < w["gy"] + sz[1] for p in placed):
                w["gy"] += 1
            placed.append(w)
        cfg["version"] = 7
        cfg.pop("cell", None)
        return True

    def watch_grid(self):
        if not desktop_ready():                   # Проводник перезапускается — подождать, не двигать виджеты
            self.root.after(3000, self.watch_grid)
            return
        d = self.read_desk()
        if d != self.desk:
            self.desk = d
            self.rebuild()
            self.send_desk()
        self._wt = getattr(self, "_wt", 0) + 1
        if self._wt % 20 == 0:     # раз в минуту — не сменились ли обои
            self.sync_wall()
        self.root.after(3000, self.watch_grid)

    def apply(self, cfg):
        """Новые настройки с сайта: пересобрать только то, что поменялось."""
        if self.fix_cells(cfg):
            self.request("PUT", "/api/config", {"cfg": cfg})
            if self.settings:              # открытый настройщик — перечитать уже пересчитанное
                WebView.later(lambda: self.settings and self.settings.view.post({"t": "config"}), 1.5)
        self.cfg = cfg
        self._write(CACHE_PATH, cfg)
        d = self.read_desk()
        if d != self.desk:             # поменяли размер ячейки — новая сетка
            self.desk = d
            self.send_desk()
        if self.editor:            # идёт редактирование на столе — окна переставятся, когда нажмут «Готово»
            return
        rects = self.rects()
        for w in cfg.get("widgets", []):
            geo = rects.get(w.get("id"))
            if not geo:
                continue
            cur = self.wins.get(w["id"])
            if cur and cur.geo == geo:
                cur.w = w
                cur.refresh()
                continue
            self.wins[w["id"]] = WidgetWindow(self, w, geo)     # новое окно раньше, чем закроется старое
            if cur:
                cur.destroy()
        for wid in list(self.wins):
            if wid not in rects:
                self.wins.pop(wid).destroy()

    def watch_memory(self):
        trim_memory()
        self.root.after(300000, self.watch_memory)

    def watch_health(self):
        """Раз в 5 с: Проводник перезапущен → заново привязать/пересоздать окна; окно с упавшей, зависшей или
        незагрузившейся страницей → пересоздать (с растущей паузой между попытками)."""
        try:
            prog = user32.FindWindowW("Progman", None)
            if prog and desktop_ready() and not self._crash_job and not self.editor:     # при падении браузера всё пересоздаст on_crash
                if self._prog and prog != self._prog:
                    print("watch: рабочий стол пересоздан", file=sys.stderr)
                    self.desk = self.read_desk()
                self._prog = prog
                now = time.time()
                if self.settings:
                    self.settings.unhide()
                for wid, ww in list(self.wins.items()):
                    why = ww.problem(now)
                    if why:
                        print(f"watch: {wid}: {why} — пересоздаю", file=sys.stderr)
                        if (ww.view.failed or WebEnv.failed) and not WebEnv.env:
                            WebEnv.reset()
                        self.recreate(wid)
                    else:
                        ww.repin(prog)
                        if ww.view.unhide():
                            print(f"watch: {wid}: браузер был скрыт — показал", file=sys.stderr)
        except Exception as ex:
            print("watch:", ex, file=sys.stderr)
        self.root.after(5000, self.watch_health)

    def recreate(self, wid):
        old = self.wins.get(wid)
        if not old:
            return
        geo = self.rects().get(wid) or old.geo
        self.wins[wid] = WidgetWindow(self, old.w, geo, attempt=old.attempt + 1)
        old.destroy()

    def on_crash(self, view, kind):
        if kind == 0:                              # умер весь браузер — новое окружение и все окна заново
            if self._crash_job:
                return
            def again():
                self._crash_job = None
                print("watch: браузер упал — пересоздаю все виджеты", file=sys.stderr)
                WebEnv.reset()
                self.rebuild()
            self._crash_job = self.root.after(1500, again)
            return
        for wid, ww in self.wins.items():
            if ww.view is view:
                print(f"watch: {wid}: страница упала — пересоздаю", file=sys.stderr)
                self.recreate(wid)
                break

    def rebuild(self):
        for ww in self.wins.values():
            ww.destroy()
        self.wins.clear()
        rects = self.rects()
        for w in self.cfg.get("widgets", []):
            if w.get("id") in rects:
                self.wins[w["id"]] = WidgetWindow(self, w, rects[w["id"]])

    def apply_hidden(self):
        """Режим «Скрыть виджеты»: окна виджетов прячутся, кроме отмеченных «не скрывать»."""
        if self.editor:
            return
        for ww in self.wins.values():
            h = ww.hwnd()
            if not h:
                continue
            hide = self.hidden and not ww.w.get("nohide")
            if hide and user32.IsWindowVisible(h):
                user32.ShowWindow(h, 0)                              # SW_HIDE
            elif not hide and not user32.IsWindowVisible(h):
                user32.ShowWindow(h, 8)                              # SW_SHOWNA
                send_to_bottom(ww.win)
                ww.view.unhide()

    def set_hidden(self, on):
        self.hidden = bool(on)
        self.apply_hidden()

    def tick_sys(self):
        self.apply_hidden()
        players = [ww for ww in self.wins.values() if ww.w.get("kind") == "player"]
        self.media.ensure(bool(players) and not self.gaming)
        kinds = {ww.w.get("kind") for ww in self.wins.values()}
        nets = [ww.w for ww in self.wins.values() if ww.w.get("kind") == "net"]
        self.sampler.want(set() if self.gaming else kinds & {"net", "gpu"},
                          ((nets[0].get("opt") or {}).get("host") if nets else "") or "1.1.1.1")
        self.audio.want(not self.gaming and bool(kinds & {"mixer", "toggles"}))
        self.devices.want(not self.gaming and "devices" in kinds)
        if self.gaming:
            pass                               # игровой режим: ничего не опрашиваем
        elif any(ww.w.get("kind") in SYS_KINDS for ww in self.wins.values()):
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
            self.last_sys = {"up": uptime_text(), "sys": items, "secs": kernel32.GetTickCount64() // 1000,
                             "ac": on_ac(), "media": self.media.info,
                             "net": self.sampler.data.get("net"), "gpu": self.sampler.data.get("gpu"),
                             "audio": self.audio.data, "devs": self.devices.data}
            if "toggles" in kinds:
                m = (self.audio.data or {}).get("master") or {}
                self.last_sys["qs"] = {"mute": m.get("mute"), "vol": m.get("v"), "light": self.look.get("light"),
                                       "power": power_mode(), "icons": not icons_hidden()}
            self.send_blobs()
            for ww in self.wins.values():
                if ww.w.get("kind") in SYS_KINDS and ww.ready:
                    ww.view.post({"t": "sys", "d": self.last_sys})
        self.root.after(1000, self.tick_sys)

    def send_blobs(self):
        """Картинки для виджетов (обложка трека, значки программ в микшере) — один раз на окно, отдельным сообщением."""
        art, icons = self.media.art, self.audio.icons
        apps = ((self.audio.data or {}).get("apps") or [])
        for ww in self.wins.values():
            kind = ww.w.get("kind")
            if not ww.ready or kind not in ("player", "mixer"):
                continue
            need = [art["id"]] if kind == "player" and art["id"] else [a["ic"] for a in apps if a.get("ic")] if kind == "mixer" else []
            for i in need:
                if i not in ww.blobs:
                    src = art["src"] if i == art["id"] else icons.get(i)
                    if src:
                        ww.blobs.add(i)
                        ww.view.post({"t": "art", "id": i, "src": src})

    def quick(self, a, v=None):
        """Кнопка виджета «Переключатели»."""
        if a == "mute":
            m = (self.audio.data or {}).get("master") or {}
            self.audio.set("master", mute=not m.get("mute"))
        elif a == "vol" and v is not None:
            self.audio.set("master", vol=v)
        elif a == "theme":
            light = not self.look.get("light")
            threading.Thread(target=set_light_theme, args=(light,), daemon=True).start()
        elif a == "power":
            order = ["eff", "bal", "perf"]
            cur = power_mode() or "bal"
            set_power_mode(order[(order.index(cur) + 1) % 3])
        elif a == "icons":
            toggle_icons()
        elif a == "lock":
            user32.LockWorkStation()
        elif a == "snip":
            os.startfile("ms-screenclip:")
        elif a == "bin":
            threading.Thread(target=lambda: ctypes.windll.shell32.SHEmptyRecycleBinW(None, None, 0), daemon=True).start()
        elif a == "taskmgr":
            subprocess.Popen(["taskmgr.exe"], creationflags=0x08000000)
        elif a == "settings":
            os.startfile("ms-settings:")

    # --- меню, сайт и выход
    def open_settings(self, page="/", select=None):
        """Окно программы с настройщиком (показать из трея или создать)."""
        if page == "edit":
            return self.edit_desk()
        if self.settings:
            try:
                return self.settings.show(page, select)
            except tk.TclError:
                self.settings = None
        self.settings = SettingsWindow(self, page)
        if select:
            self.settings.view.post({"t": "select", "id": select})   # дойдёт после загрузки страницы

    def edit_desk(self):
        """Режим редактирования на рабочем столе: свернуть окна, спрятать виджеты, показать слой-редактор."""
        if self.editor:
            return self.editor.focus()
        self.back_to_settings = False
        if self.settings:
            try:
                self.back_to_settings = bool(self.settings.win.winfo_viewable())
                if self.back_to_settings:
                    self.settings.bar.minimize()
            except tk.TclError:
                pass
        self.minimized = minimize_windows()
        for ww in self.wins.values():
            h = ww.hwnd()
            if h:
                user32.ShowWindow(h, 0)          # SW_HIDE — на слое те же виджеты, их можно тянуть
        self.desk = self.read_desk()
        self.editor = DeskEditor(self, cursor_monitor())

    def end_edit(self):
        """«Готово» / Esc: убрать слой, вернуть виджеты (уже на новых местах) и свёрнутые окна."""
        if not self.editor:
            return
        self.editor.close()
        self.editor = None
        for ww in self.wins.values():
            h = ww.hwnd()
            if h:
                user32.ShowWindow(h, 8)          # SW_SHOWNA
                send_to_bottom(ww.win)
                ww.view.unhide()                 # браузер внутри спрятанного окна сам не просыпается
        self.apply(self.cfg)
        self.rev = None                          # перечитать настройки — последнее сохранение могло прийти позже
        restore_windows(self.minimized)
        self.minimized = []
        if self.settings:
            self.settings.view.post({"t": "config"})
            if getattr(self, "back_to_settings", False):
                try:
                    self.settings.bar.restore()
                    self.settings.win.after(300, self.settings.unhide)
                except tk.TclError:
                    pass

    def set_autostart(self, on):
        try:
            autostart_set(on)
            self.state["autostart_off"] = not on
            self._write(STATE_PATH, self.state)
        except OSError as ex:
            messagebox.showerror(APP, f"Не удалось изменить автозапуск:\n{ex}")

    def remove_widget(self, w):
        name = KIND_RU.get(w.get("kind"), w.get("kind"))
        if not messagebox.askyesno(APP, f"Убрать виджет «{name}» со стола?"):
            return
        cfg = dict(self.cfg, widgets=[x for x in self.cfg.get("widgets", []) if x.get("id") != w.get("id")])
        self.request("PUT", "/api/config", {"cfg": cfg})
        self.apply(cfg)
        if self.settings:
            self.settings.view.post({"t": "config"})

    def ui_font(self):
        """Шрифт темы окна для шапки, меню и будильника (None — обычный моноширинный)."""
        fam = THEME_FONT.get(getattr(self, "theme_key", None) or self.cfg.get("app_theme") or "")
        return fam if fam and fam in tkfont.families(self.root) else None

    def menu_colors(self):
        """Цвета своего меню: тема окна программы (последняя присланная страницей или из cfg.app_theme)."""
        return getattr(self, "theme_colors", None) or THEME_BAR.get(self.cfg.get("app_theme") or "midnight")             or THEME_BAR["midnight"]

    # --- обновления
    def check_updates(self, repeat=True, report=False):
        """Есть ли на GitHub версия новее (в фоне): сразу при запуске, раз в час и при каждом открытии окна
        (не чаще раза в минуту — у GitHub лимит 60 запросов в час без входа)."""
        if repeat:
            self.root.after(3600 * 1000, self.check_updates)
        if time.time() - self.update_at < 60 and not report:
            return
        self.update_at = time.time()

        def run():
            try:
                info = check_update()
                self.inbox.put(("update", info))
                if report:
                    self.inbox.put(("upd_check", {"ok": True, "update": info}))
            except Exception as ex:
                print("update:", ex, file=sys.stderr)
                if report:
                    self.inbox.put(("upd_check", {"ok": False, "err": str(ex)[:200]}))
        threading.Thread(target=run, daemon=True).start()

    def got_update(self, info):
        self.update_info = info
        if self.settings:
            self.settings.view.post({"t": "update", "update": info})
        if info and self.state.get("update_seen") != info["version"] and self.tray:
            self.state["update_seen"] = info["version"]
            self._write(STATE_PATH, self.state)
            self.tray.balloon(f"Доступно обновление {info['version']}",
                              "Откройте DeskWidgets и нажмите «Обновить» — займёт полминуты.")

    def do_update(self):
        """Скачать установщик новой версии и запустить его в режиме --update: он закроет программу, заменит exe
        и запустит новую версию сам."""
        info = self.update_info
        if not info or self.updating:
            return
        if not FROZEN:
            self.inbox.put(("upd", {"err": "обновление работает только в собранной программе (exe)"}))
            return
        self.updating = True

        def run():
            try:
                path = download_update(info, lambda k: self.inbox.put(("upd", {"p": round(k, 3)})))
                self.inbox.put(("upd", {"p": 1, "run": True}))
                subprocess.Popen([path, "--update"], close_fds=True)
            except Exception as ex:
                self.inbox.put(("upd", {"err": f"не получилось: {ex}"}))
        threading.Thread(target=run, daemon=True).start()

    def menu(self, w=None):
        """Меню виджета (правая кнопка на нём) и значка в трее: сначала то, что про этот виджет, потом программа."""
        items = [("title", "DESK WIDGETS"),
                 ("item", "[::]", "Открыть DeskWidgets", self.open_settings),
                 ("item", "<->", "Расставить на столе", self.edit_desk)]
        if w:
            name = KIND_RU.get(w.get("kind"), w.get("kind"))
            items += [None, ("title", "Виджет: " + name.lower()),
                      ("item", "~/", "Настроить этот виджет", lambda: self.open_settings(select=w.get("id"))),
                      ("item", "x", "Убрать со стола", lambda: self.remove_widget(w), "danger")]
        if self.update_info:
            items += [None, ("item", "(^)", f"Обновить до {self.update_info['version']}", self.do_update)]
        plist = (self.profiles or {}).get("list") or []
        if len(plist) > 1:                     # конфиги: переключить одним нажатием
            act = (self.profiles or {}).get("active")
            items += [None, ("title", "Конфиги")] + [
                ("item", "(*)" if p["id"] == act else "( )", p["name"][:32], lambda pid=p["id"]: self.switch_profile(pid))
                for p in plist[:9]]
        items += [None,
                  ("item", "(+)", "Показать виджеты", lambda: self.set_hidden(False)) if self.hidden else
                  ("item", "(-)", "Скрыть виджеты", lambda: self.set_hidden(True))]
        if taskbar_dll_src():              # опытная панель задач — только если модуль вшит
            items.append(("check", "[=]", "Панель задач (опытно)", bool(self.state.get("taskbar")), self.set_taskbar))
        items += [("check", ">_", "Запуск вместе с Windows", autostart_get(), self.set_autostart),
                  ("item", "(@)", "Перезапустить виджеты", self.rebuild),
                  None,
                  ("item", "[x]", "Выход", self.quit, "danger")]
        x, y = self.root.winfo_pointerxy()
        PopMenu(self, items, x + 2, y + 2)

    def switch_profile(self, pid):
        self.request("POST", f"/api/profiles/{pid}/apply", {}, tag="changed")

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
            self.media.stop()
            self._write(STATE_PATH, self.state)
            if self.editor:
                self.editor.close()
                restore_windows(self.minimized)
            if self.settings:
                self.settings.view.close()
            if self.tray:
                self.tray.remove()
            for ww in self.wins.values():
                ww.view.close()
        finally:
            self.root.destroy()

    def run(self):
        self.root.mainloop()


def trim_memory():
    """Отдать Windows страницы, которые программа давно не трогает (нужные вернутся сами при обращении)."""
    try:
        kernel32_le.SetProcessWorkingSetSize(ctypes.c_void_p(-1), ctypes.c_size_t(-1), ctypes.c_size_t(-1))
    except (OSError, AttributeError):
        pass


def main():
    if len(sys.argv) > 2 and sys.argv[1] == "--helper":
        return helper_main(sys.argv[2:])
    global _mutex
    _mutex = kernel32_le.CreateMutexW(None, False, "Global\\DeskWidgetsSingleInstance")
    if ctypes.get_last_error() == 183:   # уже запущена — попросить её открыть сайт
        os.makedirs(CFG_DIR, exist_ok=True)
        open(FLAG_PATH, "w").close()
        return
    for p in (FLAG_PATH, QUIT_PATH):
        try:
            os.remove(p)
        except OSError:
            pass
    install_log()
    App().run()


if __name__ == "__main__":
    main()
