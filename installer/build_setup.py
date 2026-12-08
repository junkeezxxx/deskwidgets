# -*- coding: utf-8 -*-
"""
Сборка установщика:  python installer/build_setup.py   →  DeskWidgets-Setup.exe в корне проекта.

Берёт готовый DeskWidgets.exe из корня (сначала собери его: python build.py), собирает из installer/setup.py
uninstall.exe (без вложений — режим удаления) и DeskWidgets-Setup.exe (внутри DeskWidgets.exe и uninstall.exe).
"""
import os
import shutil
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, ROOT)
import build  # noqa — иконка и пути

WORK = os.path.join(ROOT, "build", "setup")
EXE = os.path.join(ROOT, "DeskWidgets.exe")
OUT = os.path.join(ROOT, "DeskWidgets-Setup.exe")


def pyinstaller(name, extra):
    cmd = [sys.executable, "-m", "PyInstaller", "--noconfirm", "--onefile", "--noconsole", "--name", name,
           "--icon", os.path.join(WORK, "deskwidgets.ico"), "--distpath", os.path.join(WORK, "dist"),
           "--workpath", os.path.join(WORK, "work"), "--specpath", WORK] + extra + [os.path.join(HERE, "setup.py")]
    if subprocess.run(cmd, cwd=ROOT).returncode:
        raise SystemExit(f"! PyInstaller: {name} не собрался")
    return os.path.join(WORK, "dist", name + ".exe")


def main():
    if not os.path.exists(EXE):
        raise SystemExit("! нет DeskWidgets.exe — сначала: python build.py")
    src = [os.path.join(ROOT, p) for p in ("desktop/deskwidgets.py", "app.py")]
    if any(os.path.getmtime(p) > os.path.getmtime(EXE) for p in src):
        print("! внимание: исходники новее DeskWidgets.exe — пересобери его (python build.py)")
    os.makedirs(WORK, exist_ok=True)
    print("> иконка…")
    build.make_ico(os.path.join(WORK, "deskwidgets.ico"))
    print("> uninstall.exe…")
    un = pyinstaller("uninstall", [])
    print("> DeskWidgets-Setup.exe…")
    sep = os.pathsep
    setup = pyinstaller("DeskWidgets-Setup", ["--add-data", f"{EXE}{sep}payload", "--add-data", f"{un}{sep}payload"])
    shutil.copy2(setup, OUT)
    print(f"> готово: {OUT}  ({os.path.getsize(OUT) / 2**20:.1f} МБ)")


if __name__ == "__main__":
    main()
