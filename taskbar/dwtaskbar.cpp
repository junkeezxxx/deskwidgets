// DeskWidgets — модуль панели задач (dwtaskbar.dll), без Windhawk.
// Программа загружает его в explorer.exe стандартным XAML Diagnostics (InitializeXamlDiagnosticsEx):
// Windows создаёт объект CLSID_DwTap (IObjectWithSite); через IXamlDiagnostics модуль видит дерево XAML
// панели задач и меняет свойства элементов.
//
// Этап 2: движок стилей. Правила читаются из %APPDATA%\DeskWidgets\taskbar\style.txt (пишет программа),
// перечитываются при изменении файла (раз в ~0,4 с). Формат — по строке на правило:
//     Тип#Имя  свойство=значение  свойство=значение
//   где «Тип» и «#Имя» необязательны (пустой — любой). Свойства: background, fill, stroke, foreground
//   (цвет #RRGGBB / #AARRGGBB / transparent), cornerRadius (одно число), margin/padding (v или l,t,r,b),
//   opacity, visibility (visible|collapsed), width, height. Строка с // — комментарий.

#include <windows.h>
#undef GetCurrentTime          // мешает заголовкам C++/WinRT (Storyboard::GetCurrentTime)
#include <ocidl.h>
#include <xamlom.h>

#include <winrt/base.h>
#include <winrt/Windows.Foundation.h>
#include <winrt/Windows.UI.h>
#include <winrt/Windows.UI.Xaml.h>
#include <winrt/Windows.UI.Xaml.Controls.h>
#include <winrt/Windows.UI.Xaml.Input.h>
#include <winrt/Windows.UI.Xaml.Media.h>
#include <winrt/Windows.UI.Xaml.Media.Imaging.h>
#include <winrt/Windows.UI.Xaml.Shapes.h>

#include <chrono>
#include <cmath>
#include <cstdarg>
#include <limits>
#include <map>
#include <set>
#include <string>
#include <vector>

using namespace winrt::Windows::UI::Xaml;
namespace WUI = winrt::Windows::UI;
namespace XC = winrt::Windows::UI::Xaml::Controls;
namespace XM = winrt::Windows::UI::Xaml::Media;
namespace XS = winrt::Windows::UI::Xaml::Shapes;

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

// ---------------------------------------------------------------- правила стиля
// Селектор — цепочка сегментов через '>': Тип#Имя>Тип#Имя (последний сегмент — сам элемент, предыдущие — его
// предки по прямой линии). Несколько селекторов в одном правиле — через запятую (разворачиваются при разборе).
struct Seg {
    std::wstring type, name;
};
struct Rule {
    std::vector<Seg> segs;
    std::wstring prop, value;
};
static std::vector<Rule> g_rules;
static FILETIME g_styleTime{};
static bool g_layoutLogged = false;

static std::wstring StylePath() {
    wchar_t p[MAX_PATH];
    DWORD n = GetEnvironmentVariableW(L"APPDATA", p, MAX_PATH);
    std::wstring s = (n && n < MAX_PATH) ? p : L"";
    return s + L"\\DeskWidgets\\taskbar\\style.txt";
}

static WUI::Color ParseColor(const std::wstring& s) {
    if (s == L"transparent" || s.empty())
        return WUI::Color{0, 0, 0, 0};
    std::wstring h = (s[0] == L'#') ? s.substr(1) : s;
    unsigned long long v = wcstoull(h.c_str(), nullptr, 16);
    uint8_t a = 255, r, g, b;
    if (h.size() >= 8) {
        a = (v >> 24) & 0xFF; r = (v >> 16) & 0xFF; g = (v >> 8) & 0xFF; b = v & 0xFF;
    } else {
        r = (v >> 16) & 0xFF; g = (v >> 8) & 0xFF; b = v & 0xFF;
    }
    return WUI::Color{a, r, g, b};
}

// "v" → все четыре; "l,t,r,b" → по сторонам
static Thickness ParseThickness(const std::wstring& s) {
    double q[4] = {0, 0, 0, 0};
    int i = 0;
    size_t p = 0;
    while (i < 4 && p <= s.size()) {
        size_t c = s.find(L',', p);
        std::wstring part = s.substr(p, c == std::wstring::npos ? std::wstring::npos : c - p);
        q[i++] = _wtof(part.c_str());
        if (c == std::wstring::npos)
            break;
        p = c + 1;
    }
    if (i == 1)
        return Thickness{q[0], q[0], q[0], q[0]};
    return Thickness{q[0], q[1], q[2], q[3]};
}

static void ApplyProp(winrt::Windows::Foundation::IInspectable const& insp,
                      const std::wstring& prop, const std::wstring& val) {
    try {
        if (prop == L"opacity") {
            if (auto e = insp.try_as<UIElement>()) e.Opacity(_wtof(val.c_str()));
        } else if (prop == L"visibility") {
            if (auto e = insp.try_as<UIElement>())
                e.Visibility(val == L"collapsed" ? Visibility::Collapsed : Visibility::Visible);
        } else if (prop == L"background") {
            XM::SolidColorBrush br{ParseColor(val)};
            if (auto p = insp.try_as<XC::Panel>()) p.Background(br);
            else if (auto b = insp.try_as<XC::Border>()) b.Background(br);
            else if (auto c = insp.try_as<XC::Control>()) c.Background(br);
        } else if (prop == L"fill") {
            if (auto sh = insp.try_as<XS::Shape>()) sh.Fill(XM::SolidColorBrush{ParseColor(val)});
        } else if (prop == L"stroke") {
            if (auto sh = insp.try_as<XS::Shape>()) sh.Stroke(XM::SolidColorBrush{ParseColor(val)});
        } else if (prop == L"radiusx") {
            if (auto r = insp.try_as<XS::Rectangle>()) r.RadiusX(_wtof(val.c_str()));
        } else if (prop == L"radiusy") {
            if (auto r = insp.try_as<XS::Rectangle>()) r.RadiusY(_wtof(val.c_str()));
        } else if (prop == L"foreground") {
            XM::SolidColorBrush br{ParseColor(val)};
            if (auto t = insp.try_as<XC::TextBlock>()) t.Foreground(br);
            else if (auto c = insp.try_as<XC::Control>()) c.Foreground(br);
        } else if (prop == L"fontfamily") {
            std::wstring fam = val;               // '_' → пробел (в файле у названий шрифтов нет пробелов)
            for (auto& ch : fam) if (ch == L'_') ch = L' ';
            XM::FontFamily ff{fam};
            if (auto t = insp.try_as<XC::TextBlock>()) t.FontFamily(ff);
            else if (auto c = insp.try_as<XC::Control>()) c.FontFamily(ff);
        } else if (prop == L"fontsize") {
            double fs = _wtof(val.c_str());
            if (auto t = insp.try_as<XC::TextBlock>()) t.FontSize(fs);
            else if (auto c = insp.try_as<XC::Control>()) c.FontSize(fs);
        } else if (prop == L"cornerradius") {
            Thickness t = ParseThickness(val);          // одно число → все углы; четыре → tl,tr,br,bl
            CornerRadius cr{t.Left, t.Top, t.Right, t.Bottom};
            if (auto b = insp.try_as<XC::Border>()) b.CornerRadius(cr);
            else if (auto c = insp.try_as<XC::Control>()) c.CornerRadius(cr);
            else if (auto g = insp.try_as<XC::Grid>()) g.CornerRadius(cr);
            else if (auto sp = insp.try_as<XC::StackPanel>()) sp.CornerRadius(cr);
        } else if (prop == L"borderthickness") {
            Thickness t = ParseThickness(val);
            if (auto b = insp.try_as<XC::Border>()) b.BorderThickness(t);
            else if (auto c = insp.try_as<XC::Control>()) c.BorderThickness(t);
            else if (auto g = insp.try_as<XC::Grid>()) g.BorderThickness(t);
            else if (auto sp = insp.try_as<XC::StackPanel>()) sp.BorderThickness(t);
        } else if (prop == L"borderbrush") {
            XM::SolidColorBrush br{ParseColor(val)};
            if (auto b = insp.try_as<XC::Border>()) b.BorderBrush(br);
            else if (auto c = insp.try_as<XC::Control>()) c.BorderBrush(br);
            else if (auto g = insp.try_as<XC::Grid>()) g.BorderBrush(br);
            else if (auto sp = insp.try_as<XC::StackPanel>()) sp.BorderBrush(br);
        } else if (prop == L"margin") {
            if (auto fe = insp.try_as<FrameworkElement>()) fe.Margin(ParseThickness(val));
        } else if (prop == L"padding") {
            Thickness t = ParseThickness(val);
            if (auto c = insp.try_as<XC::Control>()) c.Padding(t);
            else if (auto b = insp.try_as<XC::Border>()) b.Padding(t);
            else if (auto g = insp.try_as<XC::Grid>()) g.Padding(t);
        } else if (prop == L"width") {
            double w = (val == L"auto") ? std::numeric_limits<double>::quiet_NaN() : _wtof(val.c_str());
            if (auto fe = insp.try_as<FrameworkElement>()) fe.Width(w);
        } else if (prop == L"minwidth") {
            if (auto fe = insp.try_as<FrameworkElement>()) fe.MinWidth(_wtof(val.c_str()));
        } else if (prop == L"height") {
            if (auto fe = insp.try_as<FrameworkElement>()) fe.Height(_wtof(val.c_str()));
        } else if (prop == L"maxheight") {
            if (auto fe = insp.try_as<FrameworkElement>()) fe.MaxHeight(_wtof(val.c_str()));
        } else if (prop == L"halign") {
            HorizontalAlignment a = val == L"left" ? HorizontalAlignment::Left : val == L"center" ? HorizontalAlignment::Center
                                  : val == L"right" ? HorizontalAlignment::Right : HorizontalAlignment::Stretch;
            if (auto fe = insp.try_as<FrameworkElement>()) fe.HorizontalAlignment(a);
        } else if (prop == L"valign") {
            VerticalAlignment a = val == L"top" ? VerticalAlignment::Top : val == L"center" ? VerticalAlignment::Center
                                : val == L"bottom" ? VerticalAlignment::Bottom : VerticalAlignment::Stretch;
            if (auto fe = insp.try_as<FrameworkElement>()) fe.VerticalAlignment(a);
        }
    } catch (...) {
    }
}

static void LoadRules() {
    g_rules.clear();
    HANDLE f = CreateFileW(StylePath().c_str(), GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE, nullptr,
                           OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, nullptr);
    if (f == INVALID_HANDLE_VALUE)
        return;
    DWORD sz = GetFileSize(f, nullptr), rd = 0;
    std::string raw(sz, '\0');
    if (sz)
        ReadFile(f, raw.data(), sz, &rd, nullptr);
    CloseHandle(f);
    int wlen = MultiByteToWideChar(CP_UTF8, 0, raw.data(), (int)raw.size(), nullptr, 0);
    std::wstring text(wlen, L'\0');
    MultiByteToWideChar(CP_UTF8, 0, raw.data(), (int)raw.size(), text.data(), wlen);

    size_t pos = 0;
    while (pos <= text.size()) {
        size_t nl = text.find(L'\n', pos);
        std::wstring line = text.substr(pos, nl == std::wstring::npos ? std::wstring::npos : nl - pos);
        pos = (nl == std::wstring::npos) ? text.size() + 1 : nl + 1;
        // токены по пробелам/табам/CR
        std::vector<std::wstring> tok;
        size_t i = 0;
        while (i < line.size()) {
            while (i < line.size() && (line[i] == L' ' || line[i] == L'\t' || line[i] == L'\r')) i++;
            size_t s = i;
            while (i < line.size() && line[i] != L' ' && line[i] != L'\t' && line[i] != L'\r') i++;
            if (i > s) tok.push_back(line.substr(s, i - s));
        }
        if (tok.empty() || tok[0].substr(0, 2) == L"//")
            continue;
        // tok[0] — селектор: несколько через ',', каждый — цепочка сегментов через '>'
        std::vector<std::vector<Seg>> selectors;
        std::wstring whole = tok[0];
        size_t cp = 0;
        while (cp <= whole.size()) {
            size_t comma = whole.find(L',', cp);
            std::wstring one = whole.substr(cp, comma == std::wstring::npos ? std::wstring::npos : comma - cp);
            cp = (comma == std::wstring::npos) ? whole.size() + 1 : comma + 1;
            if (one.empty())
                continue;
            std::vector<Seg> segs;
            size_t gp = 0;
            while (gp <= one.size()) {
                size_t gt = one.find(L'>', gp);
                std::wstring segw = one.substr(gp, gt == std::wstring::npos ? std::wstring::npos : gt - gp);
                gp = (gt == std::wstring::npos) ? one.size() + 1 : gt + 1;
                size_t br = segw.find(L'[');          // атрибутный фильтр [..=..] — отбрасываем
                if (br != std::wstring::npos)
                    segw = segw.substr(0, br);
                size_t at = segw.find(L'@');          // маркер группы состояний (Type@States) — отбрасываем
                if (at != std::wstring::npos)
                    segw = segw.substr(0, at);
                Seg s;
                size_t hp = segw.find(L'#');
                if (hp == std::wstring::npos) s.type = segw;
                else { s.type = segw.substr(0, hp); s.name = segw.substr(hp + 1); }
                segs.push_back(s);
                if (gt == std::wstring::npos)
                    break;
            }
            if (!segs.empty())
                selectors.push_back(segs);
        }
        for (size_t k = 1; k < tok.size(); k++) {
            size_t eq = tok[k].find(L'=');
            if (eq == std::wstring::npos)
                continue;
            std::wstring prop = tok[k].substr(0, eq), value = tok[k].substr(eq + 1);
            for (auto& ch : prop) ch = towlower(ch);
            for (auto& sel : selectors)
                g_rules.push_back({sel, prop, value});
        }
    }
    Log(L"стили: правил %zu", g_rules.size());
}

// ---------------------------------------------------------------- наблюдатель за деревом
struct Node {
    std::wstring type, name;
    InstanceHandle parent;
};

struct Watcher : winrt::implements<Watcher, IVisualTreeServiceCallback2, winrt::non_agile> {
    winrt::com_ptr<IXamlDiagnostics> diag;
    std::map<InstanceHandle, Node> live;
    std::set<InstanceHandle> interactive;      // элементы с навешенными обработчиками наведения/нажатия
    std::set<InstanceHandle> startDone;        // кнопки Пуска, которым уже поставили логотип
    std::map<InstanceHandle, std::pair<double, double>> pending;  // последний замер центра (для стабилизации)
    DispatcherTimer timer{nullptr};

    explicit Watcher(winrt::com_ptr<IXamlDiagnostics> d) : diag(std::move(d)) {}

    // тип совпадает, если равен или это «хвост» полного имени: «Grid» ↔ «Windows.UI.Xaml.Controls.Grid»
    static bool TypeMatch(const std::wstring& full, const std::wstring& want) {
        if (want.empty() || full == want)
            return true;
        if (full.size() > want.size()) {
            size_t off = full.size() - want.size();
            if (full[off - 1] == L'.' && full.compare(off, want.size(), want) == 0)
                return true;
        }
        return false;
    }
    static bool MatchSeg(const Node& nd, const Seg& s) {
        return TypeMatch(nd.type, s.type) && (s.name.empty() || s.name == nd.name);
    }
    // последний сегмент — сам элемент; предыдущие — его предки по прямой линии (как '>' в Windhawk)
    bool MatchPath(InstanceHandle e, const std::vector<Seg>& segs) {
        auto it = live.find(e);
        if (segs.empty() || it == live.end() || !MatchSeg(it->second, segs.back()))
            return false;
        InstanceHandle h = it->second.parent;
        for (int i = (int)segs.size() - 2; i >= 0; i--) {
            auto p = live.find(h);
            if (p == live.end() || !MatchSeg(p->second, segs[i]))
                return false;
            h = p->second.parent;
        }
        return true;
    }

    static void SetBg(winrt::Windows::Foundation::IInspectable const& i, XM::Brush const& b) {
        if (auto p = i.try_as<XC::Panel>()) p.Background(b);
        else if (auto bd = i.try_as<XC::Border>()) bd.Background(b);
        else if (auto c = i.try_as<XC::Control>()) c.Background(b);
    }
    // кисть из значения: путь к картинке (img) → ImageBrush (Uniform), иначе цвет → SolidColorBrush
    static XM::Brush MakeBrush(const std::wstring& v, bool img) {
        if (v.empty())
            return XM::SolidColorBrush{WUI::Color{0, 0, 0, 0}};
        if (img) {
            std::wstring u = L"file:///";
            for (wchar_t ch : v) u += (ch == L'\\') ? L'/' : ch;
            XM::ImageBrush ib;
            ib.Stretch(XM::Stretch::Uniform);
            ib.ImageSource(XM::Imaging::BitmapImage{winrt::Windows::Foundation::Uri{u}});
            return ib;
        }
        return XM::SolidColorBrush{ParseColor(v)};
    }
    // Наведение/нажатие и картинка фона через события указателя (аналог @PointerOver/@Pressed в теме).
    void SetupInteractive(InstanceHandle h, winrt::Windows::Foundation::IInspectable insp,
                          std::wstring baseV, bool baseImg, std::wstring hovV, bool hovImg, std::wstring prsV) {
        if (interactive.count(h))
            return;
        auto ue = insp.try_as<UIElement>();
        if (!ue)
            return;
        interactive.insert(h);
        XM::Brush base = MakeBrush(baseV, baseImg);
        XM::Brush hov = hovV.empty() ? base : MakeBrush(hovV, hovImg);
        XM::Brush prs = prsV.empty() ? hov : MakeBrush(prsV, false);
        SetBg(insp, base);
        using PA = winrt::Windows::UI::Xaml::Input::PointerRoutedEventArgs;
        ue.PointerEntered([insp, hov](winrt::Windows::Foundation::IInspectable const&, PA const&) { SetBg(insp, hov); });
        ue.PointerExited([insp, base](winrt::Windows::Foundation::IInspectable const&, PA const&) { SetBg(insp, base); });
        ue.PointerCanceled([insp, base](winrt::Windows::Foundation::IInspectable const&, PA const&) { SetBg(insp, base); });
        ue.PointerCaptureLost([insp, base](winrt::Windows::Foundation::IInspectable const&, PA const&) { SetBg(insp, base); });
        ue.PointerPressed([insp, prs](winrt::Windows::Foundation::IInspectable const&, PA const&) { SetBg(insp, prs); });
        ue.PointerReleased([insp, hov](winrt::Windows::Foundation::IInspectable const&, PA const&) { SetBg(insp, hov); });
    }

    void ApplyToElement(InstanceHandle handle) {
        bool any = false;
        for (auto& r : g_rules)
            if (MatchPath(handle, r.segs)) { any = true; break; }
        if (!any)
            return;
        winrt::Windows::Foundation::IInspectable insp;
        if (FAILED(diag->GetIInspectableFromHandle(handle, reinterpret_cast<::IInspectable**>(winrt::put_abi(insp)))) || !insp)
            return;
        std::wstring baseV, hovV, prsV;      // интерактив: база/наведение/нажатие (цвет или картинка)
        bool baseImg = false, hovImg = false, hasInter = false;
        for (auto& r : g_rules) {
            if (!MatchPath(handle, r.segs))
                continue;
            if (r.prop == L"hover") { hovV = r.value; hasInter = true; }
            else if (r.prop == L"press") { prsV = r.value; hasInter = true; }
            else if (r.prop == L"bgimage") { baseV = r.value; baseImg = true; hasInter = true; }
            else if (r.prop == L"bgimagehover") { hovV = r.value; hovImg = true; hasInter = true; }
            else {
                if (r.prop == L"background") { baseV = r.value; baseImg = false; }
                ApplyProp(insp, r.prop, r.value);
            }
        }
        if (hasInter)
            SetupInteractive(handle, insp, baseV, baseImg, hovV, hovImg, prsV);
    }

    void RefreshAll() {
        for (auto& [handle, nd] : live)
            ApplyToElement(handle);
    }

    winrt::Windows::Foundation::IInspectable ElemOf(InstanceHandle h) {
        winrt::Windows::Foundation::IInspectable insp;
        diag->GetIInspectableFromHandle(h, reinterpret_cast<::IInspectable**>(winrt::put_abi(insp)));
        return insp;
    }

    // первый предок заданного типа (по цепочке parent) или 0
    InstanceHandle AncestorOfType(InstanceHandle h, const std::wstring& type) {
        auto it = live.find(h);
        if (it == live.end())
            return 0;
        InstanceHandle p = it->second.parent;
        for (int i = 0; i < 40 && p; i++) {
            auto pit = live.find(p);
            if (pit == live.end())
                return 0;
            if (TypeMatch(pit->second.type, type))
                return p;
            p = pit->second.parent;
        }
        return 0;
    }

    // Подгоняем остров-фон центра под группу значков (Start + кнопки), не трогая трей (он остаётся справа
    // штатной раскладкой) — центровка DockLike без сдвига трея. Для каждой панели (TaskbarFrame) отдельно,
    // чтобы правильно работать на нескольких мониторах. По таймеру.
    void LayoutCenter() {
        try {
            for (auto& [gh, gnd] : live) {       // каждый «остров центра» = Grid без имени, родитель TaskbarBackground
                if (!(TypeMatch(gnd.type, L"Grid") && gnd.name.empty()))
                    continue;
                auto pp = live.find(gnd.parent);
                if (pp == live.end() || !TypeMatch(pp->second.type, L"TaskbarBackground"))
                    continue;
                InstanceHandle tbb = gnd.parent;
                InstanceHandle frame = AncestorOfType(gh, L"TaskbarFrame");
                if (!frame)
                    continue;
                InstanceHandle rep = 0;
                for (auto& [h2, nd2] : live)
                    if (nd2.name == L"TaskbarFrameRepeater" && AncestorOfType(h2, L"TaskbarFrame") == frame) {
                        rep = h2;
                        break;
                    }
                if (!rep)
                    continue;
                auto tbbE = ElemOf(tbb).try_as<FrameworkElement>();
                auto gridE = ElemOf(gh).try_as<FrameworkElement>();
                if (!tbbE || !gridE)
                    continue;
                double W = tbbE.ActualWidth();
                if (W <= 1)
                    continue;
                double left = 1e9, right = -1e9;
                int n = 0;
                for (auto& [hb, ndb] : live) {
                    if (ndb.parent != rep)
                        continue;
                    if (!(TypeMatch(ndb.type, L"TaskListButton") || TypeMatch(ndb.type, L"TaskListLabeledButton") ||
                          TypeMatch(ndb.type, L"ExperienceToggleButton")))
                        continue;
                    auto fe = ElemOf(hb).try_as<FrameworkElement>();
                    if (!fe)
                        continue;
                    double w = fe.ActualWidth();
                    if (w <= 0)
                        continue;
                    auto p0 = fe.TransformToVisual(tbbE).TransformPoint(winrt::Windows::Foundation::Point{0, 0});
                    if (p0.X < -200 || p0.X > W + 200)     // скрытые/виртуализированные кнопки за экраном — пропустить
                        continue;
                    if (p0.X < left) left = p0.X;
                    if (p0.X + w > right) right = p0.X + w;
                    n++;
                }
                if (!g_layoutLogged) {
                    g_layoutLogged = true;
                    Log(L"LayoutCenter: кнопок=%d W=%.0f left=%.0f right=%.0f", n, W, left, right);
                }
                if (n == 0 || left > right)
                    continue;
                // стабилизация: применяем только когда замер устоялся (совпал с прошлым тиком) — иначе при
                // появлении/исчезновении иконки анимация даёт скачущие значения и остров мерцает
                auto& pv = pending[gh];
                bool settled = (fabs(pv.first - left) < 0.5 && fabs(pv.second - right) < 0.5);
                pv = {left, right};
                if (!settled)
                    continue;
                double pad = 8, nl = left - pad, nr = W - right - pad;
                Thickness cur = gridE.Margin();
                double dl = cur.Left - nl, dr = cur.Right - nr;     // ставим, только если заметно изменилось
                if (dl < 0) dl = -dl;
                if (dr < 0) dr = -dr;
                if (dl > 0.5 || dr > 0.5)
                    gridE.Margin(Thickness{nl, cur.Top, nr, cur.Bottom});
            }
        } catch (...) {
        }
    }

    void StartTimer() {
        if (timer)
            return;
        timer = DispatcherTimer();
        timer.Interval(std::chrono::milliseconds(400));
        auto self = get_strong();
        timer.Tick([self](winrt::Windows::Foundation::IInspectable const&, auto&&) {
            WIN32_FILE_ATTRIBUTE_DATA fd{};
            if (GetFileAttributesExW(StylePath().c_str(), GetFileExInfoStandard, &fd)) {
                if (CompareFileTime(&fd.ftLastWriteTime, &g_styleTime) != 0) {
                    g_styleTime = fd.ftLastWriteTime;
                    LoadRules();
                    self->RefreshAll();
                }
            }
            if (!g_rules.empty())
                self->LayoutCenter();          // держим центр-остров подогнанным под значки
        });
        timer.Start();
        g_styleTime = FILETIME{};
    }

    HRESULT STDMETHODCALLTYPE OnVisualTreeChange(ParentChildRelation rel, VisualElement el,
                                                 VisualMutationType m) override {
        try {
            if (m == Add) {
                Node nd{el.Type ? el.Type : L"", el.Name ? el.Name : L"", rel.Parent};
                live[el.Handle] = nd;
                if (!g_rules.empty())
                    ApplyToElement(el.Handle);
                if (!timer)
                    StartTimer();
            } else {
                live.erase(el.Handle);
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
