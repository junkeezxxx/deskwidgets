# -*- coding: utf-8 -*-
"""
Установщик DeskWidgets — своё окно в стиле программы (окно cmd): шапка 22 px, моноширинный текст, «[x]»-галочки,
лог установки строками «[ ok ]» и полоса «[####....]». Только стандартная библиотека.

Установка — для текущего пользователя, без прав администратора:
  %LOCALAPPDATA%\\Programs\\DeskWidgets\\DeskWidgets.exe + uninstall.exe,
  ярлыки (рабочий стол, меню «Пуск»), запись в «Установленные приложения» (HKCU\\…\\Uninstall\\DeskWidgets),
  автозапуск (HKCU\\…\\Run, как делает сама программа). Настройки и виджеты (%APPDATA%\\DeskWidgets) не трогаются.
Удаление — тот же скрипт без вложенного DeskWidgets.exe (uninstall.exe) или с --uninstall: копирует себя во %TEMP%
и удаляет папку оттуда (иначе свой exe не удалить).

Сборка: python installer/build_setup.py → DeskWidgets-Setup.exe в корне проекта.
Тест без последствий: DW_SETUP_DRY=1 — без реестра, ярлыков и закрытия программы.
"""
import ctypes
import json
import os
import queue
import shutil
import subprocess
import sys
import threading
import time
import tkinter as tk
import winreg
from ctypes import wintypes
from tkinter import filedialog

APP = "DeskWidgets"
FROZEN = getattr(sys, "frozen", False)
SRC_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PAYLOAD = os.path.join(sys._MEIPASS, "payload") if FROZEN else SRC_ROOT      # noqa — DeskWidgets.exe, uninstall.exe


def _version():
    """Версия — из payload/version.txt (кладёт build_setup.py), из исходника — VERSION в desktop/deskwidgets.py."""
    import re
    for path, rx in ((os.path.join(PAYLOAD, "version.txt"), r"([\d.]+)"),
                     (os.path.join(SRC_ROOT, "desktop", "deskwidgets.py"), r'^VERSION = "([\d.]+)"')):
        try:
            with open(path, encoding="utf-8") as f:
                m = re.search(rx, f.read(), re.M)
            if m:
                return m.group(1)
        except OSError:
            pass
    return "0"


VERSION = _version()
APPDATA = os.environ.get("APPDATA") or os.path.expanduser("~")
CFG_DIR = os.path.join(APPDATA, APP)
DEFAULT_DIR = os.path.join(os.environ.get("LOCALAPPDATA") or os.path.expanduser("~"), "Programs", APP)
WEB_DIR = os.path.join(os.environ.get("LOCALAPPDATA") or CFG_DIR, APP)        # кэш WebView2 программы
UNINST_KEY = r"Software\Microsoft\Windows\CurrentVersion\Uninstall\DeskWidgets"
RUN_KEY = r"Software\Microsoft\Windows\CurrentVersion\Run"
MUTEX = r"Global\DeskWidgetsSingleInstance"
DRY = bool(os.environ.get("DW_SETUP_DRY"))
if DRY:                                               # тест: своя папка по умолчанию, не настоящая
    DEFAULT_DIR = os.environ.get("DW_SETUP_DIR") or os.path.join(os.environ.get("TEMP") or CFG_DIR, "DeskWidgets-dry")
UNINSTALL = "--uninstall" in sys.argv or not os.path.exists(os.path.join(PAYLOAD, "DeskWidgets.exe"))
UPDATE = "--update" in sys.argv and not UNINSTALL      # запущен программой: ставит молча с прежними настройками
NO_WINDOW = 0x08000000

# цвета — как у окна программы в теме CMD
BG, BAR, FG, FG2, MUTED, DIM, LINE, ACC, ERR, HOVER = ("#0c0c0c", "#0c0c0c", "#f2f2f2", "#cccccc", "#8a8a8a",
                                                       "#4a4a4a", "#3a3a3a", "#f2f2f2", "#e5534b", "#262626")
user32 = ctypes.WinDLL("user32", use_last_error=True)
kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
user32.GetParent.restype = wintypes.HWND
user32.GetParent.argtypes = [wintypes.HWND]
user32.GetWindowLongPtrW.restype = ctypes.c_ssize_t
user32.GetWindowLongPtrW.argtypes = [wintypes.HWND, ctypes.c_int]
user32.SetWindowLongPtrW.restype = ctypes.c_ssize_t
user32.SetWindowLongPtrW.argtypes = [wintypes.HWND, ctypes.c_int, ctypes.c_ssize_t]
kernel32.OpenMutexW.restype = wintypes.HANDLE
kernel32.OpenMutexW.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.LPCWSTR]
kernel32.CloseHandle.argtypes = [wintypes.HANDLE]


# ---------------------------------------------------------------- система
def instance_running():
    h = kernel32.OpenMutexW(0x00100000, False, MUTEX)  # SYNCHRONIZE
    if h:
        kernel32.CloseHandle(h)
        return True
    return False


def stop_instance(timeout=12):
    """Закрыть запущенную программу: флаг-файл quit (она сохраняется и выходит), не вышла — taskkill."""
    os.makedirs(CFG_DIR, exist_ok=True)
    flag = os.path.join(CFG_DIR, "quit")
    open(flag, "w").close()
    end = time.time() + timeout
    while time.time() < end and instance_running():
        time.sleep(0.3)
    if instance_running():
        subprocess.run(["taskkill", "/IM", "DeskWidgets.exe", "/F"], capture_output=True, creationflags=NO_WINDOW)
        time.sleep(1)
    try:
        os.remove(flag)
    except OSError:
        pass
    time.sleep(0.8)  # загрузчик PyInstaller отпускает exe не сразу


def powershell(cmd):
    r = subprocess.run(["powershell", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", cmd],
                       capture_output=True, text=True, creationflags=NO_WINDOW, timeout=60)
    if r.returncode:
        raise OSError((r.stderr or r.stdout or "powershell").strip().splitlines()[-1])


def _q(s):
    return s.replace("'", "''")


def shortcut(folder, target):
    """Ярлык DeskWidgets.lnk в папке оболочки: Desktop или Programs (меню «Пуск»)."""
    powershell(f"$d=[Environment]::GetFolderPath('{folder}');"
               f"$s=(New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path $d '{APP}.lnk'));"
               f"$s.TargetPath='{_q(target)}';$s.WorkingDirectory='{_q(os.path.dirname(target))}';"
               f"$s.IconLocation='{_q(target)},0';$s.Description='Виджеты рабочего стола';$s.Save()")


def unshortcut(csidl):
    """Убрать ярлык напрямую (без PowerShell — тот на медленных ПК запускается секундами)."""
    try:
        os.remove(os.path.join(shell_folder(csidl), APP + ".lnk"))
    except OSError:
        pass


def shell_folder(csidl):
    buf = ctypes.create_unicode_buffer(260)
    ctypes.windll.shell32.SHGetFolderPathW(None, csidl, None, 0, buf)
    return buf.value


def has_shortcut(csidl):
    """Есть ли уже наш ярлык: 0x10 — рабочий стол, 0x02 — меню «Пуск» (Программы)."""
    return os.path.exists(os.path.join(shell_folder(csidl), APP + ".lnk"))


def installed_dir():
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, UNINST_KEY) as k:
            d = winreg.QueryValueEx(k, "InstallLocation")[0]
            return d if os.path.isdir(d) else None
    except OSError:
        return None


def read_state():
    try:
        with open(os.path.join(CFG_DIR, "shell.json"), encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def write_state(patch):
    st = read_state()
    st.update(patch)
    os.makedirs(CFG_DIR, exist_ok=True)
    with open(os.path.join(CFG_DIR, "shell.json"), "w", encoding="utf-8") as f:
        json.dump(st, f, ensure_ascii=False, indent=1)


def autostart(exe, on):
    with winreg.OpenKey(winreg.HKEY_CURRENT_USER, RUN_KEY, 0, winreg.KEY_SET_VALUE) as k:
        if on:
            winreg.SetValueEx(k, APP, 0, winreg.REG_SZ, f'"{exe}" --autostart')
        else:
            try:
                winreg.DeleteValue(k, APP)
            except OSError:
                pass
    write_state({"autostart_off": not on})       # программа помнит выбор и не включит автозапуск сама


def register(dest, size):
    with winreg.CreateKey(winreg.HKEY_CURRENT_USER, UNINST_KEY) as k:
        exe = os.path.join(dest, "DeskWidgets.exe")
        for name, kind, v in (("DisplayName", winreg.REG_SZ, APP), ("DisplayVersion", winreg.REG_SZ, VERSION),
                              ("Publisher", winreg.REG_SZ, APP), ("DisplayIcon", winreg.REG_SZ, exe + ",0"),
                              ("InstallLocation", winreg.REG_SZ, dest),
                              ("UninstallString", winreg.REG_SZ, f'"{os.path.join(dest, "uninstall.exe")}" --uninstall'),
                              ("InstallDate", winreg.REG_SZ, time.strftime("%Y%m%d")),
                              ("EstimatedSize", winreg.REG_DWORD, size // 1024),
                              ("NoModify", winreg.REG_DWORD, 1), ("NoRepair", winreg.REG_DWORD, 1)):
            winreg.SetValueEx(k, name, 0, kind, v)


def copy_with_progress(src, dst, report):
    total = os.path.getsize(src)
    done = 0
    tmp = dst + ".new"
    with open(src, "rb") as a, open(tmp, "wb") as b:
        while True:
            chunk = a.read(1 << 20)
            if not chunk:
                break
            b.write(chunk)
            done += len(chunk)
            report(done / total)
    for _ in range(20):                  # файл может быть ещё занят только что закрытой программой
        try:
            os.replace(tmp, dst)
            return
        except PermissionError:
            time.sleep(0.5)
    os.replace(tmp, dst)


# ---------------------------------------------------------------- окно
class Setup(tk.Tk):
    def __init__(self):
        try:
            ctypes.windll.shcore.SetProcessDpiAwareness(2)
        except (OSError, AttributeError):
            pass
        super().__init__()
        self.s = s = self.winfo_fpixels("1i") / 96
        self.W, self.H = int(640 * s), int(430 * s)
        self.mono = "Cascadia Mono" if "Cascadia Mono" in self.tk.call("font", "families") else "Consolas"
        self.f = (self.mono, 9)
        self.fb = (self.mono, 9, "bold")
        self.fs = (self.mono, 8)
        mode = "удаление" if UNINSTALL else "обновление" if UPDATE else "установка"
        self.title(f"{APP} — " + mode)
        self.configure(bg=BG)
        self.overrideredirect(True)
        x, y = (self.winfo_screenwidth() - self.W) // 2, (self.winfo_screenheight() - self.H) // 2
        self.geometry(f"{self.W}x{self.H}+{x}+{y}")
        if FROZEN:
            try:
                self.iconbitmap(sys.executable)
            except tk.TclError:
                pass
        self.q = queue.Queue()
        self.jobs = []
        self.busy = False
        self.prev = None if DRY else installed_dir()
        self.dest = tk.StringVar(value=self.prev or DEFAULT_DIR)
        st = read_state()
        self.opt = {"desktop": True, "start": True, "auto": not st.get("autostart_off"), "run": True,
                    "wipe": False}

        # рамка окна (1 px) и шапка
        self.frame = tk.Frame(self, bg=BG, highlightthickness=1, highlightbackground=LINE)
        self.frame.pack(fill="both", expand=True)
        bar = tk.Frame(self.frame, bg=BAR, height=int(22 * s))
        bar.pack(fill="x")
        bar.pack_propagate(False)
        t = tk.Label(bar, text="> DESK WIDGETS · " + mode, bg=BAR, fg=FG2,
                     font=self.fs, padx=int(8 * s))
        t.pack(side="left")
        x_ = tk.Label(bar, text="✕", bg=BAR, fg=FG2, font=self.fs, width=5)
        x_.pack(side="right", fill="y")
        x_.bind("<Enter>", lambda e: x_.config(bg="#c42b1c", fg="#ffffff"))
        x_.bind("<Leave>", lambda e: x_.config(bg=BAR, fg=FG2))
        x_.bind("<Button-1>", lambda e: self.cancel())
        for w in (bar, t):
            w.bind("<ButtonPress-1>", self._drag_start)
            w.bind("<B1-Motion>", self._drag)
        tk.Frame(self.frame, bg=LINE, height=1).pack(fill="x")
        self.body = tk.Frame(self.frame, bg=BG)
        self.body.pack(fill="both", expand=True, padx=int(22 * s), pady=(int(16 * s), 0))
        tk.Frame(self.frame, bg=LINE, height=1).pack(fill="x")
        self.foot = tk.Frame(self.frame, bg=BG, height=int(48 * s))
        self.foot.pack(fill="x")
        self.foot.pack_propagate(False)
        self.status = tk.Label(self.foot, text="", bg=BG, fg=DIM, font=self.fs)
        self.status.pack(side="left", padx=int(14 * s))
        self.bind("<Escape>", lambda e: self.cancel())
        self.after(10, self._win_setup)
        self.after(30, self.pump)
        if UPDATE:                                   # обновление: ярлыки и автозапуск — как были
            self.opt.update(desktop=has_shortcut(0x10), start=has_shortcut(0x02), run=True)
            self.page_install()
        else:
            (self.page_bye if UNINSTALL else self.page_hello)()

    # ---- окно без рамки, но с кнопкой на панели задач и скруглением Windows 11
    def _win_setup(self):
        try:
            hwnd = user32.GetParent(self.winfo_id())
            ex = user32.GetWindowLongPtrW(hwnd, -20)
            user32.SetWindowLongPtrW(hwnd, -20, (ex & ~0x80) | 0x40000)  # −TOOLWINDOW, +APPWINDOW
            dwm = ctypes.windll.dwmapi
            v = ctypes.c_int(3)                                           # DWMWCP_ROUNDSMALL
            dwm.DwmSetWindowAttribute(wintypes.HWND(hwnd), 33, ctypes.byref(v), 4)
            c = ctypes.c_int(0x003a3a3a)
            dwm.DwmSetWindowAttribute(wintypes.HWND(hwnd), 34, ctypes.byref(c), 4)
            self.withdraw()
            self.after(10, self.deiconify)
            self.after(60, self.focus_force)
        except (OSError, AttributeError):
            pass

    def _drag_start(self, e):
        self._dx, self._dy = e.x_root - self.winfo_x(), e.y_root - self.winfo_y()

    def _drag(self, e):
        self.geometry(f"+{e.x_root - self._dx}+{e.y_root - self._dy}")

    # ---- элементы
    def clear(self):
        for j in self.jobs:
            self.after_cancel(j)
        self.jobs = []
        for w in list(self.body.children.values()) + [w for w in self.foot.children.values() if w is not self.status]:
            w.destroy()
        self.status.config(text="")

    def later(self, ms, fn):
        self.jobs.append(self.after(ms, fn))

    def label(self, text="", fg=FG2, font=None, parent=None, **kw):
        lb = tk.Label(parent or self.body, text=text, bg=BG, fg=fg, font=font or self.f, anchor="w", justify="left",
                      **kw)
        lb.pack(fill="x", anchor="w")
        return lb

    def typed(self, lb, text, speed=14, then=None):
        """Текст печатается посимвольно с блочным курсором — как ввод в консоли."""
        def step(n=0):
            lb.config(text=text[:n] + ("█" if n < len(text) else ""))
            if n < len(text):
                self.later(speed, lambda: step(n + 1))
            elif then:
                self.later(120, then)
        step()

    def button(self, text, cmd, primary=False, danger=False):
        fg, bg = (BG, ACC) if primary else (FG2, BG)
        if danger:
            fg, bg = "#ffffff", ERR
        b = tk.Label(self.foot, text=f" {text} ", bg=bg, fg=fg, font=self.fb if primary or danger else self.f,
                     padx=int(10 * self.s), pady=int(4 * self.s), highlightthickness=1,
                     highlightbackground=bg if primary or danger else LINE, cursor="hand2")
        b.pack(side="right", padx=(0, int(12 * self.s)), pady=int(10 * self.s))
        b.cmd = cmd
        b.bind("<Enter>", lambda e: b.config(bg=FG2 if primary else ERR if danger else HOVER))
        b.bind("<Leave>", lambda e: b.config(bg=bg))
        b.bind("<Button-1>", lambda e: b.cmd and b.cmd())
        return b

    def check(self, key, text, parent=None):
        lb = tk.Label(parent or self.body, bg=BG, fg=FG2, font=self.f, anchor="w", cursor="hand2")
        lb.pack(fill="x", anchor="w", pady=int(2 * self.s))

        def draw():
            lb.config(text=("[x] " if self.opt[key] else "[ ] ") + text, fg=FG if self.opt[key] else MUTED)

        def flip(e=None):
            self.opt[key] = not self.opt[key]
            draw()
        lb.bind("<Button-1>", flip)
        draw()
        return lb

    def logo(self, parent):
        """Значок программы (build.icon_png без плитки): из exe — payload/logo.png, из исходника — рисуется."""
        n = int(72 * self.s)
        cv = tk.Canvas(parent, width=n, height=n, bg=BG, highlightthickness=0)
        try:
            path = os.path.join(PAYLOAD, "logo.png")
            if os.path.exists(path):
                img = tk.PhotoImage(file=path)
            else:
                sys.path.insert(0, SRC_ROOT)
                import build                                  # noqa
                img = tk.PhotoImage(data=build.icon_png(n, tile=False))
            k = max(1, round(img.width() / n))
            if k > 1:
                img = img.subsample(k)
            cv._img = img
            cv.create_image(n // 2, n // 2, image=img)
        except Exception:
            pass
        return cv

    def gap(self, h=10):
        tk.Frame(self.body, bg=BG, height=int(h * self.s)).pack(fill="x")

    # ---- страницы установки
    def page_hello(self):
        self.clear()
        top = tk.Frame(self.body, bg=BG)
        top.pack(fill="x")
        self.logo(top).pack(side="left", padx=(0, int(14 * self.s)))
        txt = tk.Frame(top, bg=BG)
        txt.pack(side="left", fill="x", expand=True)
        self.label("DESK WIDGETS", FG, (self.mono, 15, "bold"), parent=txt)
        self.label(f"виджеты рабочего стола в стиле телефона · версия {VERSION}", MUTED, parent=txt)
        self.gap(18)
        cmd = self.label(fg=FG)
        lines = ["Часы, погода, заметки, календарь, папки приложений и ещё десяток виджетов —",
                 "прямо на рабочем столе. Установка займёт пару секунд, права администратора не нужны."]
        if self.prev:
            lines.append("Найдена установленная версия — она обновится, виджеты и настройки сохранятся.")
        outs = [self.label(fg=FG2) for _ in lines]

        def show(i=0):
            if i < len(lines):
                outs[i].config(text=lines[i])
                self.later(70, lambda: show(i + 1))
        self.typed(cmd, "C:\\> setup deskwidgets", then=show)
        self.button("Далее >", self.page_options, primary=True)
        self.button("Отмена", self.cancel)

    def page_options(self):
        self.clear()
        self.label("C:\\> setup deskwidgets --options", MUTED)
        self.gap(12)
        self.label("> папка установки", FG, self.fb)
        row = tk.Frame(self.body, bg=BG)
        row.pack(fill="x", pady=(int(6 * self.s), 0))
        e = tk.Entry(row, textvariable=self.dest, bg="#151515", fg=FG, insertbackground=FG, relief="flat",
                     font=self.f, highlightthickness=1, highlightbackground=LINE, highlightcolor=FG2)
        e.pack(side="left", fill="x", expand=True, ipady=int(4 * self.s))
        br = tk.Label(row, text=" … ", bg=BG, fg=FG2, font=self.f, cursor="hand2", highlightthickness=1,
                      highlightbackground=LINE, padx=int(6 * self.s), pady=int(3 * self.s))
        br.pack(side="left", padx=(int(6 * self.s), 0))
        br.bind("<Enter>", lambda ev: br.config(bg=HOVER))
        br.bind("<Leave>", lambda ev: br.config(bg=BG))
        br.bind("<Button-1>", lambda ev: self.browse())
        self.label("  виджеты и настройки хранятся отдельно: %APPDATA%\\DeskWidgets", DIM, self.fs)
        self.gap(14)
        self.label("> параметры", FG, self.fb)
        self.gap(4)
        self.check("desktop", "ярлык на рабочем столе")
        self.check("start", "ярлык в меню «Пуск»")
        self.check("auto", "запускать вместе с Windows (виджеты появятся на столе сами)")
        self.button("Установить", self.page_install, primary=True)
        self.button("< Назад", self.page_hello)

    def browse(self):
        d = filedialog.askdirectory(parent=self, initialdir=os.path.dirname(self.dest.get()) or DEFAULT_DIR,
                                    title="Папка для DeskWidgets")
        if d:
            d = os.path.normpath(d)
            self.dest.set(d if os.path.basename(d).lower() == APP.lower() else os.path.join(d, APP))

    # ---- лог и прогресс (общие для установки и удаления)
    def page_log(self, title):
        self.clear()
        self.label(title, MUTED)
        self.gap(8)
        self.log = tk.Text(self.body, bg=BG, fg=FG2, font=self.f, relief="flat", highlightthickness=0, height=11,
                           wrap="none", cursor="arrow")
        self.log.pack(fill="both", expand=True)
        for tag, color in (("ok", FG), ("fail", ERR), ("dim", MUTED)):
            self.log.tag_config(tag, foreground=color)
        self.bar = self.label(fg=FG2)
        self.gap(8)
        self.progress(0)
        self.pending = False
        self.busy = True

    def progress(self, k):
        n = 30
        f = int(round(k * n))
        self.bar.config(text=f"[{'#' * f}{'.' * (n - f)}] {int(k * 100):3d}%")

    def write(self, tag, text):
        self.log.config(state="normal")
        if tag in ("ok", "fail") and self.pending:        # строка «… шаг» заменяется итогом, как в консоли
            self.log.delete("end-2l linestart", "end-1l linestart")
        self.pending = text.startswith("  … ")
        if tag in ("ok", "fail"):
            self.log.insert("end", "  [", "dim")
            self.log.insert("end", " ok " if tag == "ok" else "fail", tag)
            self.log.insert("end", "] " + text + "\n")
        else:
            self.log.insert("end", text + "\n", tag)
        self.log.see("end")
        self.log.config(state="disabled")

    def pump(self):
        try:
            while True:
                m = self.q.get_nowait()
                if m[0] == "log":
                    self.write(m[1], m[2])
                elif m[0] == "prog":
                    self.progress(m[1])
                elif m[0] == "end":
                    self.busy = False
                    m[1]()
        except queue.Empty:
            pass
        self.after(30, self.pump)

    def run_steps(self, steps, done, fail):
        """steps: [(вес, подпись, fn(report))] — в фоновом потоке; окно получает лог через очередь."""
        total = sum(w for w, _, _ in steps) or 1

        def work():
            base = 0
            for w, text, fn in steps:
                self.q.put(("log", "dim", "  … " + text))
                try:
                    fn(lambda k, b=base, w=w: self.q.put(("prog", (b + w * k) / total)))
                except Exception as ex:                                       # noqa — показать любую ошибку
                    self.q.put(("log", "fail", f"{text}: {ex}"))
                    self.q.put(("end", lambda: fail(str(ex))))
                    return
                base += w
                self.q.put(("prog", base / total))
                self.q.put(("log", "ok", text))
                time.sleep(0.09)                                              # строки бегут, а не появляются разом
            time.sleep(0.25)
            self.q.put(("end", done))
        threading.Thread(target=work, daemon=True).start()

    def page_install(self):
        dest = os.path.normpath(os.path.expandvars(self.dest.get().strip() or DEFAULT_DIR))
        self.dest.set(dest)
        self.page_log(f"C:\\> setup deskwidgets --{'update' if UPDATE else 'install'}   v{VERSION}")
        exe_src = os.path.join(PAYLOAD, "DeskWidgets.exe")
        un_src = os.path.join(PAYLOAD, "uninstall.exe")
        exe = os.path.join(dest, "DeskWidgets.exe")
        o = self.opt
        steps = []
        if not DRY and instance_running():
            steps.append((6, "закрываю запущенный DeskWidgets", lambda r: stop_instance()))
        steps += [(1, "папка " + short(dest), lambda r: os.makedirs(dest, exist_ok=True)),
                  (20, "копирую DeskWidgets.exe", lambda r: copy_with_progress(exe_src, exe, r))]
        if os.path.exists(un_src):
            steps.append((4, "копирую uninstall.exe",
                          lambda r: copy_with_progress(un_src, os.path.join(dest, "uninstall.exe"), r)))
        if not DRY:
            if UPDATE and not o["desktop"]:
                pass                                 # ярлыка не было — и не будет
            elif o["desktop"]:
                steps.append((2, "ярлык на рабочем столе", lambda r: shortcut("Desktop", exe)))
            else:
                steps.append((1, "без ярлыка на рабочем столе", lambda r: unshortcut(0x10)))
            if o["start"]:
                steps.append((2, "ярлык в меню «Пуск»", lambda r: shortcut("Programs", exe)))
            steps.append((1, "запись в «Установленные приложения»",
                          lambda r: register(dest, sum(os.path.getsize(os.path.join(dest, f))
                                                       for f in os.listdir(dest)))))
            steps.append((1, "автозапуск: " + ("включён" if o["auto"] else "выключен"),
                          lambda r: autostart(exe, o["auto"])))
        self.run_steps(steps, self.page_done, self.page_failed)

    def page_done(self):
        self.write("", "")
        if UPDATE:
            self.write("ok", f"готово. DeskWidgets обновлён до {VERSION} — запускаю…")
            self.later(900, self.finish)
            return
        self.write("ok", "готово. DeskWidgets установлен.")
        for w in list(self.foot.children.values()):
            if w is not self.status:
                w.destroy()
        self.check("run", "запустить DeskWidgets сейчас")
        self.button("Готово", self.finish, primary=True)

    def page_failed(self, err):
        self.write("", "")
        self.write("fail", "установка не завершена — " + err)
        self.button("Закрыть", self.destroy)
        self.button("Ещё раз", self.page_options)

    def finish(self):
        if self.opt["run"] and not DRY:
            exe = os.path.join(self.dest.get(), "DeskWidgets.exe")
            if os.path.exists(exe):
                os.startfile(exe)
        self.destroy()

    def cancel(self):
        if not self.busy:
            self.destroy()

    # ---- удаление
    def page_bye(self):
        self.clear()
        d = target_dir()
        top = tk.Frame(self.body, bg=BG)
        top.pack(fill="x")
        self.logo(top).pack(side="left", padx=(0, int(14 * self.s)))
        txt = tk.Frame(top, bg=BG)
        txt.pack(side="left", fill="x", expand=True)
        self.label("DESK WIDGETS", FG, (self.mono, 15, "bold"), parent=txt)
        self.label("удаление программы", MUTED, parent=txt)
        self.gap(18)
        cmd = self.label(fg=FG)
        info = self.label(fg=FG2)

        def show():
            info.config(text="Будут удалены программа, ярлыки и автозапуск.\n"
                             f"Папка: {short(d, 70) if d else 'не найдена'}")
        self.typed(cmd, "C:\\> setup deskwidgets --uninstall", then=show)
        self.gap(14)
        self.check("wipe", "удалить и мои виджеты с настройками (%APPDATA%\\DeskWidgets)")
        self.button("Удалить", self.page_remove, danger=True)
        self.button("Отмена", self.cancel)

    def page_remove(self):
        d = target_dir()
        self.page_log("C:\\> setup deskwidgets --uninstall")
        steps = []
        if not DRY and instance_running():
            steps.append((6, "закрываю DeskWidgets", lambda r: stop_instance()))
        if not DRY:
            steps += [(1, "автозапуск убран", lambda r: autostart_off_only()),
                      (1, "ярлыки убраны", lambda r: (unshortcut(0x10), unshortcut(0x02))),
                      (1, "запись в «Установленные приложения» убрана", lambda r: unregister())]
        if d and (not DRY or arg("--dir")):          # в тесте — только явно указанную папку
            steps.append((6, "удаляю " + short(d), lambda r: remove_dir(d, r)))
        if not DRY:
            steps.append((3, "кэш браузера убран", lambda r: wipe_tree(WEB_DIR, r)))
        if self.opt["wipe"] and not DRY:
            steps.append((3, "виджеты и настройки удалены", lambda r: wipe_tree(CFG_DIR, r)))
        self.run_steps(steps, self.page_removed, self.page_failed_rm)

    def page_removed(self):
        self.write("", "")
        self.write("ok", "DeskWidgets удалён. Спасибо, что попробовали.")
        self.button("Готово", self.destroy, primary=True)

    def page_failed_rm(self, err):
        self.write("", "")
        self.write("fail", "удаление не завершено — " + err)
        self.button("Закрыть", self.destroy)

    def destroy(self):
        cleanup_self()
        super().destroy()


def short(p, n=56):
    """Длинный путь — с многоточием в середине, чтобы влез в строку окна."""
    return p if len(p) <= n else p[:n // 2 - 1] + "…" + p[-(n - n // 2):]


# ---------------------------------------------------------------- удаление: помощники
def arg(name):
    return sys.argv[sys.argv.index(name) + 1] if name in sys.argv[:-1] else None


def target_dir():
    d = arg("--dir") or installed_dir()
    if not d and FROZEN and os.path.basename(sys.executable).lower() == "uninstall.exe":
        d = os.path.dirname(sys.executable)
    return d if d and os.path.isdir(d) else None


def autostart_off_only():
    with winreg.OpenKey(winreg.HKEY_CURRENT_USER, RUN_KEY, 0, winreg.KEY_SET_VALUE) as k:
        try:
            winreg.DeleteValue(k, APP)
        except OSError:
            pass


def unregister():
    try:
        winreg.DeleteKey(winreg.HKEY_CURRENT_USER, UNINST_KEY)
    except OSError:
        pass


def wipe_tree(d, report=None):
    """Удалить папку по файлу, с прогрессом; занятые файлы пропускаются (не ждём их бесконечно)."""
    if not os.path.isdir(d):
        return
    files = [os.path.join(r, f) for r, _, fs in os.walk(d) for f in fs]
    for i, f in enumerate(files):
        try:
            os.remove(f)
        except OSError:
            pass
        if report and i % 20 == 0:
            report(i / max(1, len(files)))
    shutil.rmtree(d, ignore_errors=True)


def remove_dir(d, report=None):
    """Папка программы: exe отпускается не сразу после выхода — до 10 с повторов, полоса идёт."""
    for i in range(20):
        wipe_tree(d)
        if not os.path.exists(d):
            return
        if report:
            report(i / 20)
        time.sleep(0.5)
    raise OSError("папка занята — закройте DeskWidgets и попробуйте ещё раз")


def relaunch_from_temp():
    """uninstall.exe лежит в удаляемой папке — запускаемся копией из %TEMP%, иначе свой exe не удалить."""
    if not (UNINSTALL and FROZEN and "--tmp" not in sys.argv):
        return False
    d = target_dir() or os.path.dirname(sys.executable)
    tmp = os.path.join(os.environ.get("TEMP") or d, f"dw-uninstall-{os.getpid()}.exe")
    shutil.copy2(sys.executable, tmp)
    subprocess.Popen([tmp, "--uninstall", "--tmp", "--dir", d], close_fds=True)
    return True


def cleanup_self():
    """Копия во %TEMP% удаляет себя после выхода."""
    if FROZEN and "--tmp" in sys.argv:
        subprocess.Popen(f'cmd /c ping 127.0.0.1 -n 3 >nul & del /f /q "{sys.executable}"',
                         creationflags=NO_WINDOW, close_fds=True)


if __name__ == "__main__":
    if not relaunch_from_temp():
        Setup().mainloop()
