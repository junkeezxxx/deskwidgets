// DeskWidgets — модуль панели задач (dwtaskbar.dll).
// Программа загружает его в explorer.exe стандартным механизмом XAML Diagnostics (InitializeXamlDiagnosticsEx):
// Windows сама загружает DLL и создаёт объект CLSID_DwTap (IObjectWithSite). Через IXamlDiagnostics модуль
// подписывается на изменения дерева XAML панели задач и меняет свойства элементов.
//
// Шаг 1 (проверка схемы): дерево элементов пишется в %TEMP%\dwtaskbar.log, панель на 5 с становится
// полупрозрачной и возвращается как была.

#include <windows.h>
#undef GetCurrentTime          // мешает заголовкам C++/WinRT (Storyboard::GetCurrentTime)
#include <ocidl.h>
#include <xamlom.h>

#include <winrt/base.h>
#include <winrt/Windows.Foundation.h>
#include <winrt/Windows.UI.Xaml.h>

#include <atomic>
#include <chrono>
#include <cstdarg>
#include <cstdio>

using namespace winrt::Windows::UI::Xaml;

// {D8E3A1C2-4B7F-4E21-9C3A-7F1B2E5D6A90}
static const CLSID CLSID_DwTap = {0xd8e3a1c2, 0x4b7f, 0x4e21, {0x9c, 0x3a, 0x7f, 0x1b, 0x2e, 0x5d, 0x6a, 0x90}};

static void Log(const wchar_t* fmt, ...) {
    wchar_t buf[1024];
    va_list a;
    va_start(a, fmt);
    _vsnwprintf(buf, 1000, fmt, a);
    va_end(a);
    buf[1000] = 0;
    wcscat_s(buf, L"\r\n");

    wchar_t path[MAX_PATH];
    DWORD n = GetEnvironmentVariableW(L"TEMP", path, MAX_PATH);
    if (!n || n >= MAX_PATH)
        GetTempPathW(MAX_PATH, path);
    wcscat_s(path, L"\\dwtaskbar.log");

    HANDLE f = CreateFileW(path, FILE_APPEND_DATA, FILE_SHARE_READ | FILE_SHARE_WRITE, nullptr, OPEN_ALWAYS,
                           FILE_ATTRIBUTE_NORMAL, nullptr);
    if (f == INVALID_HANDLE_VALUE)
        return;
    char utf8[2048];
    int len = WideCharToMultiByte(CP_UTF8, 0, buf, -1, utf8, sizeof(utf8), nullptr, nullptr);
    if (len > 1) {
        DWORD wr;
        WriteFile(f, utf8, len - 1, &wr, nullptr);
    }
    CloseHandle(f);
}

struct Watcher : winrt::implements<Watcher, IVisualTreeServiceCallback2, winrt::non_agile> {
    winrt::com_ptr<IXamlDiagnostics> diag;
    int seen = 0;
    bool reported = false;

    explicit Watcher(winrt::com_ptr<IXamlDiagnostics> d) : diag(std::move(d)) {}

    HRESULT STDMETHODCALLTYPE OnVisualTreeChange(ParentChildRelation, VisualElement el,
                                                 VisualMutationType m) override {
        // Этап 1: только подтверждаем, что видим дерево панели. Перекраска и свои элементы — следующие этапы.
        try {
            if (m != Add)
                return S_OK;
            seen++;
            if (!reported && el.Type && wcscmp(el.Type, L"Taskbar.TaskbarFrame") == 0) {
                reported = true;
                Log(L"панель найдена (Taskbar.TaskbarFrame), элементов к этому моменту: %d", seen);
            }
        } catch (...) {
        }
        return S_OK;
    }

    HRESULT STDMETHODCALLTYPE OnElementStateChanged(InstanceHandle, VisualElementState, LPCWSTR) override {
        return S_OK;
    }
};

static winrt::com_ptr<Watcher> g_watcher;

struct Tap : winrt::implements<Tap, IObjectWithSite, winrt::non_agile> {
    winrt::com_ptr<IUnknown> site;

    HRESULT STDMETHODCALLTYPE SetSite(IUnknown* s) override {
        site.copy_from(s);
        if (!s)
            return S_OK;
        try {
            g_watcher = winrt::make_self<Watcher>(site.as<IXamlDiagnostics>());
            Log(L"SetSite: подключено к XAML, pid %lu", GetCurrentProcessId());
            // AdviseVisualTreeChange из этого потока зависает (ждёт поток UI) — вызывать из отдельного.
            HANDLE th = CreateThread(nullptr, 0, [](LPVOID) -> DWORD {
                HRESULT hr = g_watcher->diag.as<IVisualTreeService3>()->AdviseVisualTreeChange(g_watcher.get());
                Log(L"AdviseVisualTreeChange: %08x", (unsigned)hr);
                return 0;
            }, nullptr, 0, nullptr);
            if (th)
                CloseHandle(th);
        } catch (...) {
            Log(L"SetSite: исключение %08x", (unsigned)winrt::to_hresult());
        }
        return S_OK;
    }

    HRESULT STDMETHODCALLTYPE GetSite(REFIID riid, void** ppv) override {
        return site ? site->QueryInterface(riid, ppv) : E_FAIL;
    }
};

struct Factory : winrt::implements<Factory, IClassFactory, winrt::non_agile> {
    HRESULT STDMETHODCALLTYPE CreateInstance(IUnknown* outer, REFIID riid, void** ppv) override {
        if (outer)
            return CLASS_E_NOAGGREGATION;
        try {
            return winrt::make<Tap>().as(winrt::guid(riid), ppv);
        } catch (...) {
            return winrt::to_hresult();
        }
    }
    HRESULT STDMETHODCALLTYPE LockServer(BOOL) override { return S_OK; }
};

extern "C" HRESULT __stdcall DwGetClassObject(REFCLSID clsid, REFIID riid, void** ppv) {
    Log(L"DllGetClassObject, pid %lu", GetCurrentProcessId());
    if (!IsEqualCLSID(clsid, CLSID_DwTap))
        return CLASS_E_CLASSNOTAVAILABLE;
    try {
        return winrt::make<Factory>().as(winrt::guid(riid), ppv);
    } catch (...) {
        return winrt::to_hresult();
    }
}

extern "C" HRESULT __stdcall DwCanUnloadNow() { return S_FALSE; }   // не выгружать: объекты живут в Проводнике

BOOL WINAPI DllMain(HINSTANCE h, DWORD reason, LPVOID) {
    if (reason == DLL_PROCESS_ATTACH) {
        DisableThreadLibraryCalls(h);
        Log(L"DllMain ATTACH, pid %lu", GetCurrentProcessId());
    }
    return TRUE;
}
