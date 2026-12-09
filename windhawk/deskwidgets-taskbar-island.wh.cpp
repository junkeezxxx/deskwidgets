// ==WindhawkMod==
// @id              deskwidgets-taskbar-island
// @name            DeskWidgets: островок панели задач
// @description     Панель задач прячется, внизу по центру остаётся маленький островок в стиле cmd; навёл на него — панель выезжает
// @version         1.0
// @author          DeskWidgets
// @include         explorer.exe
// @architecture    x86-64
// @compilerOptions -lversion -lgdi32 -lshell32
// ==/WindhawkMod==

// Source code is published under The GNU General Public License v3.0.
// Перехват показа панели (SetTimer / ViewCoordinator::UpdateIsExpanded) — по
// мотивам мода m417z «Taskbar auto-hide custom activation area» (GPL-3.0),
// показ по наведению — WM_TIMER 3, как в «Taskbar auto-hide instant show».

// ==WindhawkModReadme==
/*
# DeskWidgets: островок панели задач

Панель задач всё время спрятана, а внизу по центру экрана висит маленький
островок в стиле окна cmd: `C:\> 22:41_`. Навёл мышь на островок — панель
выезжает, увёл с панели — прячется снова. Край экрана в других местах панель
не показывает (можно включить обратно в настройках).

Автоскрытие панели мод включает сам и возвращает как было, когда его
выключают.

Островок — только на основном мониторе; на полноэкранных играх и видео он
прячется.
*/
// ==/WindhawkModReadme==

// ==WindhawkModSettings==
/*
- label: "C:\\>"
  $name: Текст островка
  $description: Перед часами. Пусто — только часы.
- clock: true
  $name: Часы в островке
- seconds: false
  $name: Секунды
- cursor: true
  $name: Мигающий курсор «_»
- width: 150
  $name: Ширина островка (px при 100 %)
- height: 24
  $name: Высота островка (px при 100 %)
- gap: 6
  $name: Отступ от края экрана (px)
- radius: 0
  $name: Скругление углов (0 — прямые, как в cmd)
- font: "Departure Mono"
  $name: Шрифт
- fontFile: ""
  $name: Файл шрифта
  $description: >-
    Если шрифт не установлен в Windows — путь к .otf/.ttf, мод подключит его
    только для себя. Например ...\win_widgets\static\fonts\DepartureMono-Regular.otf
- fontSize: 11
  $name: Размер шрифта (px при 100 %)
- background: "#0C0C0C"
  $name: Фон
- foreground: "#CCCCCC"
  $name: Текст
- border: "#3A3A3A"
  $name: Рамка
- opacity: 240
  $name: Непрозрачность (0–255)
- hoverDelay: 60
  $name: Задержка показа при наведении (мс)
- onlyIsland: true
  $name: Показывать панель только с островка
  $description: >-
    Край экрана вне островка панель не вызывает. Выключи — будет и островок, и
    обычный край. Клавиша Win работает всегда.
- autoHide: true
  $name: Включить автоскрытие панели
  $description: Без автоскрытия островок не нужен. При выключении мода — как было.
*/
// ==/WindhawkModSettings==

#include <windhawk_utils.h>

#include <shellapi.h>
#include <windowsx.h>

#include <algorithm>
#include <atomic>
#include <string>

// ---------------------------------------------------------------- настройки

struct Settings {
    std::wstring label;
    bool clock, seconds, cursor;
    int width, height, gap, radius;
    std::wstring font, fontFile;
    int fontSize;
    COLORREF bg, fg, border;
    int opacity, hoverDelay;
    bool onlyIsland, autoHide;
} g_set;

COLORREF ParseColor(PCWSTR s, COLORREF def) {
    if (!s || s[0] != L'#' || wcslen(s) < 7) return def;
    unsigned v = wcstoul(s + 1, nullptr, 16);
    return RGB((v >> 16) & 255, (v >> 8) & 255, v & 255);
}

std::wstring GetStr(PCWSTR name) {
    PCWSTR s = Wh_GetStringSetting(name);
    std::wstring r = s ? s : L"";
    Wh_FreeStringSetting(s);
    return r;
}

COLORREF GetColor(PCWSTR name, COLORREF def) {
    PCWSTR s = Wh_GetStringSetting(name);
    COLORREF c = ParseColor(s, def);
    Wh_FreeStringSetting(s);
    return c;
}

void LoadSettings() {
    g_set.label = GetStr(L"label");
    g_set.clock = Wh_GetIntSetting(L"clock");
    g_set.seconds = Wh_GetIntSetting(L"seconds");
    g_set.cursor = Wh_GetIntSetting(L"cursor");
    g_set.width = std::max(40, Wh_GetIntSetting(L"width"));
    g_set.height = std::max(12, Wh_GetIntSetting(L"height"));
    g_set.gap = std::max(0, Wh_GetIntSetting(L"gap"));
    g_set.radius = std::max(0, Wh_GetIntSetting(L"radius"));
    g_set.font = GetStr(L"font");
    if (g_set.font.empty()) g_set.font = L"Consolas";
    g_set.fontFile = GetStr(L"fontFile");
    g_set.fontSize = std::max(6, Wh_GetIntSetting(L"fontSize"));
    g_set.bg = GetColor(L"background", RGB(12, 12, 12));
    g_set.fg = GetColor(L"foreground", RGB(204, 204, 204));
    g_set.border = GetColor(L"border", RGB(58, 58, 58));
    g_set.opacity = std::min(255, std::max(20, Wh_GetIntSetting(L"opacity")));
    g_set.hoverDelay = std::max(0, Wh_GetIntSetting(L"hoverDelay"));
    g_set.onlyIsland = Wh_GetIntSetting(L"onlyIsland");
    g_set.autoHide = Wh_GetIntSetting(L"autoHide");
}

// ---------------------------------------------------------------- общее

std::atomic<int> g_islandLeft{0}, g_islandRight{0};  // экранные X островка
std::atomic<DWORD> g_allowUntil{0};  // до этого момента панель можно показать
std::atomic<bool> g_unloading{false};

bool IsTaskbarWindow(HWND hWnd) {
    WCHAR cls[32];
    if (!GetClassName(hWnd, cls, ARRAYSIZE(cls))) return false;
    return _wcsicmp(cls, L"Shell_TrayWnd") == 0 ||
           _wcsicmp(cls, L"Shell_SecondaryTrayWnd") == 0;
}

HWND MainTaskbar() {
    HWND found = nullptr;
    EnumWindows(
        [](HWND hWnd, LPARAM lp) -> BOOL {
            DWORD pid;
            WCHAR cls[32];
            if (GetWindowThreadProcessId(hWnd, &pid) &&
                pid == GetCurrentProcessId() &&
                GetClassName(hWnd, cls, ARRAYSIZE(cls)) &&
                _wcsicmp(cls, L"Shell_TrayWnd") == 0) {
                *(HWND*)lp = hWnd;
                return FALSE;
            }
            return TRUE;
        },
        (LPARAM)&found);
    return found;
}

// Панель спрятана, если на экране видно меньше половины её высоты.
bool TaskbarHidden(HWND tb) {
    RECT tr, ov;
    GetWindowRect(tb, &tr);
    MONITORINFO mi = {sizeof(mi)};
    if (!GetMonitorInfo(MonitorFromWindow(tb, MONITOR_DEFAULTTOPRIMARY), &mi))
        return false;
    if (!IntersectRect(&ov, &tr, &mi.rcMonitor)) return true;
    int h = tr.bottom - tr.top, w = tr.right - tr.left;
    bool horiz = w >= h;
    return horiz ? (ov.bottom - ov.top) < h / 2 : (ov.right - ov.left) < w / 2;
}

// Можно ли сейчас показать панель: курсор над островком (по X) или только что
// попросили сами.
bool UnhideAllowed(HWND tb, POINT pt) {
    if (!g_set.onlyIsland || g_unloading) return true;
    if (GetTickCount() < g_allowUntil.load()) return true;
    if (!TaskbarHidden(tb)) return true;
    HMONITOR hm = MonitorFromWindow(tb, MONITOR_DEFAULTTOPRIMARY);
    if (hm != MonitorFromPoint(pt, MONITOR_DEFAULTTONEAREST)) return true;
    return pt.x >= g_islandLeft && pt.x <= g_islandRight;
}

// ---------------------------------------------------------------- перехваты

enum { kTrayUITimerUnhide = 3 };

using SetTimer_t = decltype(&SetTimer);
SetTimer_t SetTimer_Original;
UINT_PTR WINAPI SetTimer_Hook(HWND hWnd, UINT_PTR id, UINT ms, TIMERPROC proc) {
    if (id == kTrayUITimerUnhide && IsTaskbarWindow(hWnd)) {
        DWORD mp = GetMessagePos();
        POINT pt = {GET_X_LPARAM(mp), GET_Y_LPARAM(mp)};
        if (!UnhideAllowed(hWnd, pt)) return 1;
    }
    return SetTimer_Original(hWnd, id, ms, proc);
}

bool g_pointerOverFrame;

using HandlePointerOver_t = void(WINAPI*)(void*, HWND, bool, int);
HandlePointerOver_t HandlePointerOver_Original;
void WINAPI HandlePointerOver_Hook(void* p, HWND hwnd, bool over, int kind) {
    g_pointerOverFrame = over;
    HandlePointerOver_Original(p, hwnd, over, kind);
    g_pointerOverFrame = false;
}

using UpdateIsExpanded_t = void(WINAPI*)(void*, HWND, int);
UpdateIsExpanded_t UpdateIsExpanded_Original;
void WINAPI UpdateIsExpanded_Hook(void* p, HWND hwnd, int reason) {
    // 7 — курсор зашёл на рамку панели, 8 — на полоску у края экрана
    if ((reason == 7 && g_pointerOverFrame) || reason == 8) {
        DWORD mp = GetMessagePos();
        POINT pt = {GET_X_LPARAM(mp), GET_Y_LPARAM(mp)};
        if (!UnhideAllowed(hwnd, pt)) return;
    }
    UpdateIsExpanded_Original(p, hwnd, reason);
}

std::atomic<bool> g_viewHooked{false};

HMODULE TaskbarViewModule() {
    HMODULE m = GetModuleHandle(L"Taskbar.View.dll");
    return m ? m : GetModuleHandle(L"ExplorerExtensions.dll");
}

bool HookTaskbarView(HMODULE module) {
    WindhawkUtils::SYMBOL_HOOK hooks[] = {
        {{LR"(public: void __cdecl winrt::Taskbar::implementation::ViewCoordinator::HandleIsPointerOverTaskbarFrameChanged(unsigned __int64,bool,enum winrt::WindowsUdk::UI::Shell::InputDeviceKind))"},
         &HandlePointerOver_Original, HandlePointerOver_Hook, true},
        {{LR"(public: void __cdecl winrt::Taskbar::implementation::ViewCoordinator::UpdateIsExpanded(unsigned __int64,enum TaskbarTipTest::TaskbarExpandCollapseReason))"},
         &UpdateIsExpanded_Original, UpdateIsExpanded_Hook, true},
    };
    return HookSymbols(module, hooks, ARRAYSIZE(hooks));
}

void TryHookTaskbarView(bool apply) {
    HMODULE m = TaskbarViewModule();
    if (m && !g_viewHooked.exchange(true)) {
        if (HookTaskbarView(m)) {
            if (apply) Wh_ApplyHookOperations();
        } else {
            Wh_Log(L"Taskbar.View: символы не найдены — край экрана не ограничен");
        }
    }
}

using LoadLibraryExW_t = decltype(&LoadLibraryExW);
LoadLibraryExW_t LoadLibraryExW_Original;
HMODULE WINAPI LoadLibraryExW_Hook(LPCWSTR name, HANDLE f, DWORD flags) {
    HMODULE m = LoadLibraryExW_Original(name, f, flags);
    if (m && !((ULONG_PTR)m & 3) && !g_viewHooked && m == TaskbarViewModule())
        TryHookTaskbarView(true);
    return m;
}

// ---------------------------------------------------------------- автоскрытие

int g_prevAutoHide = -1;  // как было до мода

void SetAutoHide(bool on) {
    APPBARDATA abd = {sizeof(abd)};
    abd.hWnd = MainTaskbar();
    if (!abd.hWnd) return;
    UINT st = (UINT)SHAppBarMessage(ABM_GETSTATE, &abd);
    if (g_prevAutoHide < 0) g_prevAutoHide = (st & ABS_AUTOHIDE) ? 1 : 0;
    abd.lParam = on ? (st | ABS_AUTOHIDE) : (st & ~ABS_AUTOHIDE);
    if ((UINT)abd.lParam != st) SHAppBarMessage(ABM_SETSTATE, &abd);
}

// ---------------------------------------------------------------- островок

#define WM_APP_RELOAD (WM_APP + 1)
const UINT_PTR kTick = 1;

HWND g_island;
HANDLE g_thread;
DWORD g_threadId;
HFONT g_font;
UINT g_fontDpi;
std::wstring g_privateFont;
bool g_hover, g_shown, g_blink;
DWORD g_hoverSince, g_lastPoke, g_lastBlink;
WCHAR g_lastText[64];

int Px(int v, UINT dpi) { return MulDiv(v, dpi, 96); }

void ReleaseFont() {
    if (g_font) DeleteObject(g_font), g_font = nullptr;
    if (!g_privateFont.empty()) {
        RemoveFontResourceExW(g_privateFont.c_str(), FR_PRIVATE, nullptr);
        g_privateFont.clear();
    }
}

void EnsureFont(UINT dpi) {
    if (g_font && g_fontDpi == dpi) return;
    if (g_font) DeleteObject(g_font), g_font = nullptr;
    if (g_privateFont != g_set.fontFile) {
        if (!g_privateFont.empty())
            RemoveFontResourceExW(g_privateFont.c_str(), FR_PRIVATE, nullptr);
        g_privateFont.clear();
        if (!g_set.fontFile.empty() &&
            AddFontResourceExW(g_set.fontFile.c_str(), FR_PRIVATE, nullptr))
            g_privateFont = g_set.fontFile;
    }
    g_fontDpi = dpi;
    g_font = CreateFontW(-Px(g_set.fontSize, dpi), 0, 0, 0, FW_NORMAL, 0, 0, 0,
                         DEFAULT_CHARSET, OUT_TT_PRECIS, CLIP_DEFAULT_PRECIS,
                         NONANTIALIASED_QUALITY, FIXED_PITCH | FF_MODERN,
                         g_set.font.c_str());
}

void BuildText(WCHAR* out, size_t n) {
    std::wstring s = g_set.label;
    if (g_set.clock) {
        SYSTEMTIME t;
        GetLocalTime(&t);
        WCHAR c[16];
        if (g_set.seconds)
            swprintf(c, 16, L"%02d:%02d:%02d", t.wHour, t.wMinute, t.wSecond);
        else
            swprintf(c, 16, L"%02d:%02d", t.wHour, t.wMinute);
        if (!s.empty()) s += L' ';
        s += c;
    }
    if (g_set.cursor) s += g_blink ? L'_' : L' ';
    lstrcpynW(out, s.c_str(), (int)n);
}

void Paint(HWND hWnd) {
    PAINTSTRUCT ps;
    HDC dc = BeginPaint(hWnd, &ps);
    RECT rc;
    GetClientRect(hWnd, &rc);
    UINT dpi = GetDpiForWindow(hWnd);
    EnsureFont(dpi);

    HDC mem = CreateCompatibleDC(dc);
    HBITMAP bmp = CreateCompatibleBitmap(dc, rc.right, rc.bottom);
    HGDIOBJ oldBmp = SelectObject(mem, bmp);

    // наведение — инверсия, как выделение в программе
    COLORREF bg = g_hover ? g_set.fg : g_set.bg;
    COLORREF fg = g_hover ? g_set.bg : g_set.fg;
    HBRUSH b = CreateSolidBrush(bg);
    FillRect(mem, &rc, b);
    DeleteObject(b);

    if (g_set.radius == 0) {
        HBRUSH br = CreateSolidBrush(g_hover ? g_set.fg : g_set.border);
        FrameRect(mem, &rc, br);
        DeleteObject(br);
    } else {
        HPEN pen = CreatePen(PS_SOLID, 1, g_hover ? g_set.fg : g_set.border);
        HGDIOBJ op = SelectObject(mem, pen);
        HGDIOBJ ob = SelectObject(mem, GetStockObject(NULL_BRUSH));
        int r = Px(g_set.radius, dpi) * 2;
        RoundRect(mem, 0, 0, rc.right, rc.bottom, r, r);
        SelectObject(mem, ob);
        SelectObject(mem, op);
        DeleteObject(pen);
    }

    WCHAR text[64];
    BuildText(text, ARRAYSIZE(text));
    lstrcpynW(g_lastText, text, ARRAYSIZE(g_lastText));
    HGDIOBJ of = SelectObject(mem, g_font);
    SetBkMode(mem, TRANSPARENT);
    SetTextColor(mem, fg);
    DrawTextW(mem, text, -1, &rc, DT_CENTER | DT_VCENTER | DT_SINGLELINE | DT_NOPREFIX);
    SelectObject(mem, of);

    BitBlt(dc, 0, 0, rc.right, rc.bottom, mem, 0, 0, SRCCOPY);
    SelectObject(mem, oldBmp);
    DeleteObject(bmp);
    DeleteDC(mem);
    EndPaint(hWnd, &ps);
}

bool FullscreenNow() {
    QUERY_USER_NOTIFICATION_STATE st;
    if (FAILED(SHQueryUserNotificationState(&st))) return false;
    return st == QUNS_BUSY || st == QUNS_RUNNING_D3D_FULL_SCREEN ||
           st == QUNS_PRESENTATION_MODE;
}

// Где должен стоять островок: по центру края, где панель.
bool IslandRect(HWND tb, RECT* out, UINT* dpiOut) {
    HMONITOR hm = MonitorFromWindow(tb, MONITOR_DEFAULTTOPRIMARY);
    MONITORINFO mi = {sizeof(mi)};
    if (!GetMonitorInfo(hm, &mi)) return false;
    UINT dpi = GetDpiForWindow(tb);
    if (!dpi) dpi = 96;
    RECT m = mi.rcMonitor, t;
    GetWindowRect(tb, &t);
    int w = Px(g_set.width, dpi), h = Px(g_set.height, dpi), gap = Px(g_set.gap, dpi);
    int cx = (m.left + m.right) / 2;
    bool top = (t.top + t.bottom) / 2 < (m.top + m.bottom) / 2 &&
               (t.right - t.left) >= (t.bottom - t.top);
    int y = top ? m.top + gap : m.bottom - gap - h;
    *out = {cx - w / 2, y, cx - w / 2 + w, y + h};
    *dpiOut = dpi;
    return true;
}

void Tick(HWND hWnd) {
    HWND tb = MainTaskbar();
    RECT r;
    UINT dpi;
    if (!tb || !IslandRect(tb, &r, &dpi)) {
        if (g_shown) ShowWindow(hWnd, SW_HIDE), g_shown = false;
        return;
    }
    g_islandLeft = r.left;
    g_islandRight = r.right;

    bool hidden = TaskbarHidden(tb);
    bool want = hidden && !FullscreenNow();
    DWORD now = GetTickCount();

    POINT pt;
    GetCursorPos(&pt);
    bool over = want && PtInRect(&r, pt);
    if (over != g_hover) {
        g_hover = over;
        g_hoverSince = now;
        InvalidateRect(hWnd, nullptr, FALSE);
    }

    if (want) {
        RECT cur;
        GetWindowRect(hWnd, &cur);
        if (!g_shown || !EqualRect(&cur, &r)) {
            if (g_set.radius > 0) {
                int rr = Px(g_set.radius, dpi) * 2 + 1;
                SetWindowRgn(hWnd, CreateRoundRectRgn(0, 0, r.right - r.left + 1,
                                                      r.bottom - r.top + 1, rr, rr), TRUE);
            } else {
                SetWindowRgn(hWnd, nullptr, TRUE);
            }
            SetWindowPos(hWnd, HWND_TOPMOST, r.left, r.top, r.right - r.left,
                         r.bottom - r.top, SWP_NOACTIVATE | SWP_SHOWWINDOW);
            g_shown = true;
            InvalidateRect(hWnd, nullptr, FALSE);
        }
        // наведение → панель (повторяем, пока не выедет: одно сообщение
        // может потеряться)
        if (g_hover && now - g_hoverSince >= (DWORD)g_set.hoverDelay &&
            now - g_lastPoke >= 150) {
            g_lastPoke = now;
            g_allowUntil = now + 600;
            PostMessage(tb, WM_TIMER, kTrayUITimerUnhide, 0);
        }
    } else if (g_shown) {
        ShowWindow(hWnd, SW_HIDE);
        g_shown = false;
        g_hover = false;
    }

    if (g_shown) {
        if (now - g_lastBlink >= 530) {
            g_lastBlink = now;
            g_blink = !g_blink;
        }
        WCHAR text[64];
        BuildText(text, ARRAYSIZE(text));
        if (wcscmp(text, g_lastText) != 0) InvalidateRect(hWnd, nullptr, FALSE);
    }
}

LRESULT CALLBACK IslandProc(HWND hWnd, UINT msg, WPARAM wp, LPARAM lp) {
    switch (msg) {
        case WM_TIMER:
            if (wp == kTick) Tick(hWnd);
            return 0;
        case WM_PAINT:
            Paint(hWnd);
            return 0;
        case WM_ERASEBKGND:
            return 1;
        case WM_MOUSEACTIVATE:
            return MA_NOACTIVATE;
        case WM_LBUTTONUP: {  // щелчок — тоже показать панель
            HWND tb = MainTaskbar();
            if (tb) {
                g_allowUntil = GetTickCount() + 600;
                PostMessage(tb, WM_TIMER, kTrayUITimerUnhide, 0);
            }
            return 0;
        }
        case WM_DPICHANGED:
        case WM_APP_RELOAD:
            if (g_font) DeleteObject(g_font), g_font = nullptr;
            SetLayeredWindowAttributes(hWnd, 0, (BYTE)g_set.opacity, LWA_ALPHA);
            g_shown = false;  // переставить
            Tick(hWnd);
            return 0;
        case WM_DESTROY:
            KillTimer(hWnd, kTick);
            ReleaseFont();
            PostQuitMessage(0);
            return 0;
    }
    return DefWindowProc(hWnd, msg, wp, lp);
}

DWORD WINAPI IslandThread(LPVOID) {
    WNDCLASSW wc = {};
    wc.lpfnWndProc = IslandProc;
    wc.hInstance = GetModuleHandle(nullptr);
    wc.hCursor = LoadCursor(nullptr, IDC_ARROW);
    wc.lpszClassName = L"DeskWidgetsTaskbarIsland";
    RegisterClassW(&wc);

    g_island = CreateWindowExW(
        WS_EX_TOOLWINDOW | WS_EX_TOPMOST | WS_EX_NOACTIVATE | WS_EX_LAYERED,
        wc.lpszClassName, L"", WS_POPUP, 0, 0, 10, 10, nullptr, nullptr,
        wc.hInstance, nullptr);
    if (!g_island) return 0;
    SetLayeredWindowAttributes(g_island, 0, (BYTE)g_set.opacity, LWA_ALPHA);
    SetTimer_Original(g_island, kTick, 40, nullptr);

    MSG m;
    while (GetMessage(&m, nullptr, 0, 0) > 0) {
        TranslateMessage(&m);
        DispatchMessage(&m);
    }
    UnregisterClassW(wc.lpszClassName, wc.hInstance);
    return 0;
}

// ---------------------------------------------------------------- Windhawk

BOOL Wh_ModInit() {
    LoadSettings();

    if (HMODULE m = TaskbarViewModule()) {
        g_viewHooked = true;
        if (!HookTaskbarView(m)) Wh_Log(L"Taskbar.View: символы не найдены");
    } else {
        auto pLoad = (LoadLibraryExW_t)GetProcAddress(
            GetModuleHandle(L"kernelbase.dll"), "LoadLibraryExW");
        WindhawkUtils::SetFunctionHook(pLoad, LoadLibraryExW_Hook,
                                       &LoadLibraryExW_Original);
    }
    WindhawkUtils::SetFunctionHook(SetTimer, SetTimer_Hook, &SetTimer_Original);
    return TRUE;
}

void Wh_ModAfterInit() {
    if (!g_viewHooked) TryHookTaskbarView(true);
    if (g_set.autoHide) SetAutoHide(true);
    g_thread = CreateThread(nullptr, 0, IslandThread, nullptr, 0, &g_threadId);
}

void Wh_ModBeforeUninit() {
    g_unloading = true;
    if (g_island) PostMessage(g_island, WM_CLOSE, 0, 0);
    if (g_thread) {
        WaitForSingleObject(g_thread, 3000);
        CloseHandle(g_thread);
        g_thread = nullptr;
    }
    if (g_prevAutoHide == 0) SetAutoHide(false);
}

BOOL Wh_ModSettingsChanged(BOOL* bReload) {
    bool wasAuto = g_set.autoHide;
    LoadSettings();
    if (g_set.autoHide && !wasAuto) SetAutoHide(true);
    if (!g_set.autoHide && wasAuto && g_prevAutoHide == 0) SetAutoHide(false);
    if (g_island) PostMessage(g_island, WM_APP_RELOAD, 0, 0);
    return TRUE;
}
