# -*- coding: utf-8 -*-
"""
Сборка DeskWidgets.exe (один файл, без консоли) через PyInstaller.

    python build.py                          — или «Собрать exe.bat»
    python build.py --site https://адрес     — вшить адрес сайта (иначе DEFAULT_SITE из desktop/deskwidgets.py)

Собирается тонкая оболочка desktop/deskwidgets.py: окна на рабочем столе + WebView2 со страницами сайта.

Иконка рисуется здесь же (только стандартная библиотека: PNG кодируется вручную через zlib),
готовый файл кладётся в корень проекта: DeskWidgets.exe.
PyInstaller нужен только для сборки:  python -m pip install --user pyinstaller
"""
import ctypes
import os
import re
import shutil
import struct
import subprocess
import sys
import time
import zlib
from ctypes import wintypes

ROOT = os.path.dirname(os.path.abspath(__file__))
BUILD = os.path.join(ROOT, "build")
EXE = os.path.join(ROOT, "DeskWidgets.exe")
CFG_DIR = os.path.join(os.environ.get("APPDATA") or os.path.expanduser("~"), "DeskWidgets")
MUTEX = r"Global\DeskWidgetsSingleInstance"


# ---------------------------------------------------------------- запущенная копия
def instance_running():
    """Работает ли сейчас DeskWidgets (exe или desktop/deskwidgets.py) — по мьютексу одной копии."""
    k32 = ctypes.WinDLL("kernel32", use_last_error=True)
    k32.OpenMutexW.restype = wintypes.HANDLE
    k32.OpenMutexW.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.LPCWSTR]
    k32.CloseHandle.argtypes = [wintypes.HANDLE]
    h = k32.OpenMutexW(0x00100000, False, MUTEX)  # SYNCHRONIZE
    if h:
        k32.CloseHandle(h)
        return True
    return False


def stop_instance(timeout=12):
    """Мягко закрыть запущенную копию: флаг-файл quit → она сохраняется и выходит (как «Выход»)."""
    os.makedirs(CFG_DIR, exist_ok=True)
    open(os.path.join(CFG_DIR, "quit"), "w").close()
    end = time.time() + timeout
    while time.time() < end:
        if not instance_running():
            time.sleep(0.8)  # даём exe-загрузчику PyInstaller выйти и отпустить файл
            return True
        time.sleep(0.3)
    try:
        os.remove(os.path.join(CFG_DIR, "quit"))
    except OSError:
        pass
    return False


# ---------------------------------------------------------------- иконка
def _hex(c):
    return tuple(int(c[i:i + 2], 16) for i in (1, 3, 5))


def _in_rrect(u, v, x1, y1, x2, y2, r):
    if not (x1 <= u <= x2 and y1 <= v <= y2):
        return False
    cx = min(max(u, x1 + r), x2 - r)
    cy = min(max(v, y1 + r), y2 - r)
    return (u - cx) ** 2 + (v - cy) ** 2 <= r * r


# слои сверху вниз: (прямоугольник в долях размера, радиус, цвет)
LAYERS = [
    ((0.14, 0.15, 0.86, 0.45), 0.07, _hex("#5a86e0")),   # широкий виджет — акцент
    ((0.14, 0.51, 0.47, 0.86), 0.07, _hex("#e6eaf2")),   # маленький светлый
    ((0.53, 0.51, 0.86, 0.86), 0.07, _hex("#283040")),   # маленький тёмный
    ((0.03, 0.03, 0.97, 0.97), 0.20, _hex("#0f131a")),   # подложка
]
BORDER = _hex("#283040")


def _pixel(u, v):
    for rect, r, color in LAYERS:
        if _in_rrect(u, v, *rect, r):
            if color == LAYERS[-1][2] and not _in_rrect(u, v, 0.05, 0.05, 0.95, 0.95, 0.18):
                return BORDER + (255,)
            return color + (255,)
    return (0, 0, 0, 0)


def icon_png(size, ss=4):
    rows = []
    for y in range(size):
        row = bytearray(b"\x00")  # фильтр PNG «None»
        for x in range(size):
            acc = [0, 0, 0, 0]
            for sy in range(ss):
                for sx in range(ss):
                    p = _pixel((x + (sx + 0.5) / ss) / size, (y + (sy + 0.5) / ss) / size)
                    a = p[3]
                    acc[0] += p[0] * a
                    acc[1] += p[1] * a
                    acc[2] += p[2] * a
                    acc[3] += a
            n = ss * ss
            a = acc[3]
            row += bytes((acc[0] // a, acc[1] // a, acc[2] // a, a // n) if a else (0, 0, 0, 0))
        rows.append(bytes(row))

    def chunk(t, data):
        c = t + data
        return struct.pack(">I", len(data)) + c + struct.pack(">I", zlib.crc32(c) & 0xFFFFFFFF)
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(b"".join(rows), 9)) + chunk(b"IEND", b""))


def make_ico(path, sizes=(16, 24, 32, 48, 64, 128, 256)):
    """ICO с PNG внутри (так умеет Windows Vista+)."""
    images = [icon_png(s) for s in sizes]
    head = struct.pack("<HHH", 0, 1, len(images))
    offset = 6 + 16 * len(images)
    entries = b""
    for s, png in zip(sizes, images):
        entries += struct.pack("<BBBBHHII", s % 256, s % 256, 0, 0, 1, 32, len(png), offset)
        offset += len(png)
    with open(path, "wb") as f:
        f.write(head + entries + b"".join(images))


# ---------------------------------------------------------------- сборка
def source():
    """Исходник оболочки; с --site URL — копия с другим DEFAULT_SITE в build/src."""
    src = os.path.join(ROOT, "desktop", "deskwidgets.py")
    if "--site" not in sys.argv:
        return src
    i = sys.argv.index("--site")
    site = sys.argv[i + 1].rstrip("/") if i + 1 < len(sys.argv) else ""
    if not site.startswith(("http://", "https://")):
        raise SystemExit("! --site: нужен адрес вида https://example.com")
    text = open(src, encoding="utf-8").read()
    text, n = re.subn(r'^DEFAULT_SITE = "[^"]*"', f'DEFAULT_SITE = "{site}"', text, count=1, flags=re.M)
    if not n:
        raise SystemExit("! не нашёл DEFAULT_SITE в deskwidgets.py")
    os.makedirs(os.path.join(BUILD, "src"), exist_ok=True)
    out = os.path.join(BUILD, "src", "deskwidgets.py")
    with open(out, "w", encoding="utf-8") as f:
        f.write(text)
    print("> адрес сайта:", site)
    return out


def main():
    os.makedirs(BUILD, exist_ok=True)
    src = source()
    ico = os.path.join(BUILD, "deskwidgets.ico")
    print("> иконка…")
    make_ico(ico)
    print("> PyInstaller…")
    cmd = [sys.executable, "-m", "PyInstaller", "--noconfirm", "--onefile", "--noconsole",
           "--name", "DeskWidgets", "--icon", ico,
           "--distpath", os.path.join(BUILD, "dist"), "--workpath", os.path.join(BUILD, "work"),
           "--specpath", BUILD, src]
    r = subprocess.run(cmd, cwd=ROOT)
    if r.returncode:
        print("! PyInstaller завершился с ошибкой", r.returncode)
        return r.returncode
    was_running = instance_running()
    if was_running:
        print("> виджеты запущены — закрываю их для замены exe…")
        if not stop_instance():
            print("! Запущенная копия не закрылась сама (старая версия без флага quit?). "
                  "Закрой виджеты (ПКМ → «Выход») и собери ещё раз.")
            return 1
    for attempt in range(20):
        try:
            shutil.copy2(os.path.join(BUILD, "dist", "DeskWidgets.exe"), EXE)
            break
        except PermissionError:
            time.sleep(0.5)
    else:
        print("! DeskWidgets.exe занят — закрой виджеты (ПКМ → «Выход») и собери ещё раз.")
        return 1
    print(f"> готово: {EXE}  ({os.path.getsize(EXE) / 2**20:.1f} МБ)")
    if was_running and "--no-run" not in sys.argv:
        os.startfile(EXE, arguments="--no-settings")  # вернуть виджеты на стол, уже новой версией
        print("> виджеты перезапущены")
    return 0


if __name__ == "__main__":
    sys.exit(main())
