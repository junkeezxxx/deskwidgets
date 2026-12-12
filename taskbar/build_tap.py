"""Сборка модуля панели задач dwtaskbar.dll (C++ / C++/WinRT, llvm-mingw).

Компилятор: переменная DW_LLVM или %USERPROFILE%\\tools\\llvm-mingw. Результат: taskbar/build/dwtaskbar.dll.
Запуск: python taskbar/build_tap.py
"""
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
LLVM = os.environ.get("DW_LLVM") or os.path.join(os.path.expanduser("~"), "tools", "llvm-mingw")
OUT = os.path.join(HERE, "build", "dwtaskbar.dll")


def build():
    cxx = os.path.join(LLVM, "bin", "clang++.exe")
    if not os.path.isfile(cxx):
        sys.exit(f"нет компилятора: {cxx} (задай DW_LLVM)")
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    cmd = [cxx, "-target", "x86_64-w64-mingw32", "-std=c++23", "-O2", "-shared",
           "-DUNICODE", "-D_UNICODE", "-DWINVER=0x0A00", "-D_WIN32_WINNT=0x0A00", "-DNTDDI_VERSION=0x0A000008",
           "-Wno-pragma-pack",
           os.path.join(HERE, "dwtaskbar.cpp"), os.path.join(HERE, "dwtaskbar.def"),
           "-o", OUT, "-static", "-Wl,--gc-sections", "-s",
           "-lole32", "-loleaut32", "-luuid", "-lruntimeobject"]
    r = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace")
    if r.returncode:
        print(r.stdout + r.stderr)
        sys.exit("> сборка dwtaskbar.dll не удалась")
    print(f"> dwtaskbar.dll: {OUT} ({os.path.getsize(OUT) // 1024} КБ)")
    return OUT


if __name__ == "__main__":
    build()
