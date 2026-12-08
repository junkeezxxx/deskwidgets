# -*- coding: utf-8 -*-
"""
Выпуск обновления:  python release.py "что нового (строки через ;)"

1. Подними VERSION в desktop/deskwidgets.py (например 2.0.0 → 2.1.0) и закоммить изменения.
2. Запусти этот скрипт: соберёт DeskWidgets.exe и DeskWidgets-Setup.exe и опубликует релиз v<VERSION> на GitHub
   (gh release create) с установщиком. Программы у людей раз в 6 часов спрашивают GitHub о последнем релизе — увидят
   версию новее своей и покажут кнопку «обновить».
Нужен gh (GitHub CLI) со входом и публичный репозиторий (из приватного программа скачать не сможет).
Флаг --draft — черновик (программы его не видят), опубликовать потом на GitHub.
"""
import os
import subprocess
import sys

ROOT = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(ROOT, "installer"))
import build_setup  # noqa


def sh(*cmd, check=True):
    r = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True, encoding="utf-8")
    if check and r.returncode:
        raise SystemExit(f"! {' '.join(cmd)}\n{r.stderr or r.stdout}")
    return r


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    draft = "--draft" in sys.argv
    ver = build_setup.version()
    tag = "v" + ver
    if sh("git", "status", "--porcelain").stdout.strip():
        raise SystemExit("! есть незакоммиченные изменения — сначала закоммить (релиз собирается из того, что в git)")
    if sh("gh", "release", "view", tag, check=False).returncode == 0:
        raise SystemExit(f"! релиз {tag} уже есть — подними VERSION в desktop/deskwidgets.py")
    prev = sh("gh", "release", "list", "--limit", "1", "--json", "tagName", "--jq", ".[0].tagName", check=False).stdout.strip()
    if args:
        notes = "\n".join("• " + x.strip() for x in " ".join(args).split(";") if x.strip())
    else:                                        # без описания — список коммитов с прошлого релиза
        rng = f"{prev}..HEAD" if prev else "HEAD~15..HEAD"
        log = sh("git", "log", rng, "--pretty=%s", check=False).stdout.strip().splitlines()
        notes = "\n".join("• " + x for x in log if not x.startswith("CLAUDE.md")) or "Исправления и улучшения."
    print(f"> релиз {tag}{' (черновик)' if draft else ''}\n{notes}\n")
    sh("git", "push")
    print("> DeskWidgets.exe…")
    if subprocess.run([sys.executable, os.path.join(ROOT, "build.py")], cwd=ROOT).returncode:
        raise SystemExit("! build.py не собрал exe")
    print("> установщик…")
    build_setup.main()
    cmd = ["gh", "release", "create", tag, os.path.join(ROOT, "DeskWidgets-Setup.exe"), "--target", "main",
           "--title", f"DeskWidgets {ver}", "--notes", notes]
    if draft:
        cmd.append("--draft")
    r = sh(*cmd)
    print(f"> готово: {r.stdout.strip()}")


if __name__ == "__main__":
    main()
