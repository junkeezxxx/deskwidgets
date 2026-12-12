# -*- coding: utf-8 -*-
"""
Сборка DeskWidgets.exe (один файл, без консоли) через PyInstaller.

    python build.py                          — или «Собрать exe.bat»

Собирается программа целиком: desktop/deskwidgets.py + сайт (app.py и static/) внутри exe —
сайт поднимается самой программой на 127.0.0.1, хостинг не нужен.

Иконка рисуется здесь же (только стандартная библиотека: PNG кодируется вручную через zlib),
готовый файл кладётся в корень проекта: DeskWidgets.exe.
PyInstaller нужен только для сборки:  python -m pip install --user pyinstaller
"""
import ctypes
import os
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


# значок — «узлы»: большой круг, от него линии к двум кругам и к скруглённому квадрату (координаты 0…1).
# Рисуется под каждый размер отдельно со сглаживанием (ss×ss), поэтому в трее не мыльно.
NODES = dict(c1=(0.31, 0.31, 0.1465), c2=(0.689, 0.31, 0.1035), c3=(0.31, 0.689, 0.1035),
             sq=(0.543, 0.543, 0.836, 0.836, 0.095), bar=0.0432)
TILE, BORDER, INK = _hex("#050505"), _hex("#3c3c3c"), _hex("#f2f2f2")


def _shape(u, v):
    n = NODES
    for cx, cy, r in (n["c1"], n["c2"], n["c3"]):
        if (u - cx) ** 2 + (v - cy) ** 2 <= r * r:
            return True
    if _in_rrect(u, v, *n["sq"]):
        return True
    cx, cy, _ = n["c1"]
    h = n["bar"]
    if abs(v - cy) <= h and cx <= u <= n["c2"][0]:          # к правому кругу
        return True
    if abs(u - cx) <= h and cy <= v <= n["c3"][1]:          # к нижнему кругу
        return True
    d = (u - cx) - (v - cy)                                  # по диагонали к квадрату
    t = ((u - cx) + (v - cy)) / 2
    return abs(d) / 2 ** 0.5 <= h and 0 <= t <= 0.4


def _tile(u, v, size):
    if not _in_rrect(u, v, 0.0, 0.0, 1.0, 1.0, 0.2):
        return (0, 0, 0, 0)
    if _shape(u, v):
        return INK + (255,)
    bw = max(0.012, 1.0 / size)
    if size >= 48 and not _in_rrect(u, v, bw, bw, 1 - bw, 1 - bw, 0.2 - bw):
        return BORDER + (255,)
    return TILE + (255,)


def _bare(u, v, size):
    return INK + (255,) if _shape(u, v) else (0, 0, 0, 0)


def icon_png(size, ss=None, tile=True):
    """PNG size×size: значок на тёмной плитке (tile=False — только белый рисунок на прозрачном)."""
    ss = ss or (8 if size <= 48 else 4)
    px = _tile if tile else _bare
    rows = []
    for y in range(size):
        row = bytearray(b"\x00")  # фильтр PNG «None»
        for x in range(size):
            acc = [0, 0, 0, 0]
            for sy in range(ss):
                for sx in range(ss):
                    p = px((x + (sx + 0.5) / ss) / size, (y + (sy + 0.5) / ss) / size, size)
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


def make_ico(path, sizes=(16, 20, 24, 32, 40, 48, 64, 128, 256)):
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
    if "--site" in sys.argv:
        print("> --site больше не нужен: сайт теперь внутри программы")
    return os.path.join(ROOT, "desktop", "deskwidgets.py")


def build_taskbar():
    """Модуль панели задач dwtaskbar.dll (C++). Нужен компилятор llvm-mingw; нет — берём ранее собранный,
    нет и его — собираемся без модуля панели (функция просто не включится)."""
    dll = os.path.join(ROOT, "taskbar", "build", "dwtaskbar.dll")
    try:
        sys.path.insert(0, os.path.join(ROOT, "taskbar"))
        import build_tap
        build_tap.build()
    except SystemExit as ex:
        print(f"> модуль панели задач не собран ({ex}) — беру готовый" if os.path.exists(dll)
              else f"> модуль панели задач не собран ({ex}) — exe будет без панели задач")
    except Exception as ex:
        print(f"> модуль панели задач: {ex}")
    return dll if os.path.exists(dll) else None


def main():
    os.makedirs(BUILD, exist_ok=True)
    src = source()
    ico = os.path.join(BUILD, "deskwidgets.ico")
    print("> иконка…")
    make_ico(ico)
    print("> модуль панели задач…")
    tb_dll = build_taskbar()
    print("> PyInstaller…")
    cmd = [sys.executable, "-m", "PyInstaller", "--noconfirm", "--onefile", "--noconsole",
           "--name", "DeskWidgets", "--icon", ico,
           "--distpath", os.path.join(BUILD, "dist"), "--workpath", os.path.join(BUILD, "work"),
           "--specpath", BUILD, "--paths", ROOT, "--hidden-import", "app", "--hidden-import", "pcdata", "--hidden-import", "compression.zstd",
           "--add-data", os.path.join(ROOT, "static") + os.pathsep + "static"]
    if tb_dll:
        cmd += ["--add-data", tb_dll + os.pathsep + "taskbar"]
    cmd += [src]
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
    if "--no-run" not in sys.argv:
        os.startfile(EXE)  # всегда перезапустить новую версию — с окном программы, чтобы сразу видеть изменения
        print("> программа перезапущена" if was_running else "> программа запущена")
    return 0


if __name__ == "__main__":
    sys.exit(main())
