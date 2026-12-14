using System;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Windows.Automation;
using Accessibility;

public static class LastraWindowShortcutMode
{
    [DllImport("user32.dll")]
    private static extern IntPtr GetForegroundWindow();

    private delegate bool WindowCallback(IntPtr window, IntPtr data);

    [DllImport("user32.dll")]
    private static extern bool EnumChildWindows(IntPtr window, WindowCallback callback, IntPtr data);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern int GetClassName(IntPtr window, StringBuilder value, int size);

    [DllImport("user32.dll")]
    private static extern bool IsWindowVisible(IntPtr window);

    [DllImport("oleacc.dll")]
    private static extern int AccessibleObjectFromWindow(IntPtr window, uint objectId, ref Guid iid,
        [MarshalAs(UnmanagedType.Interface)] out IAccessible accessible);

    private static readonly Condition Visible = new PropertyCondition(AutomationElement.IsOffscreenProperty, false);

    public static bool Matches(long handle, string pack)
    {
        var window = new IntPtr(handle);
        if (handle == 0 || GetForegroundWindow() != window) return false;
        var root = AutomationElement.FromHandle(window);
        if (root == null) return false;

        var focus = AutomationElement.FocusedElement;
        if (focus == null) return false;
        if ((pack == "teams" || pack == "phone-link" || pack == "outlook-new" || pack == "youtube") &&
            !SafeFocus(root, focus)) return false;
        bool matched;
        switch (pack)
        {
            case "phone-link":
                matched = PhoneFeatures(root);
                break;
            case "teams":
                // MeetingView's stricter microphone and leave control check follows this focus check.
                matched = true;
                break;
            case "zoom":
                matched = root.Current.ClassName == "ZPContentViewWndClass" && HasZoomControls(root);
                break;
            default:
                matched = IsEditor(window, root, pack);
                break;
        }
        return matched && GetForegroundWindow() == window && focus.Equals(AutomationElement.FocusedElement);
    }

    private static bool SafeFocus(AutomationElement root, AutomationElement focus)
    {
        var walker = TreeWalker.ControlViewWalker;
        var item = focus;
        for (int depth = 0; item != null && depth < 64; depth++, item = walker.GetParent(item))
        {
            if (item.Equals(root)) return depth > 0;
            var properties = item.Current;
            var type = properties.ControlType;
            if (properties.IsOffscreen || properties.IsPassword || type == ControlType.Edit ||
                type == ControlType.ComboBox || type == ControlType.Window || type == ControlType.Menu ||
                type == ControlType.MenuItem || type == ControlType.MenuBar ||
                Regex.IsMatch(properties.ClassName ?? "", @"(?:^|[-_ ])(?:dialog|modal|textbox|searchbox)(?:$|[-_ ])",
                    RegexOptions.IgnoreCase)) return false;
            object value;
            if (type != ControlType.Document && item.TryGetCurrentPattern(ValuePattern.Pattern, out value)
                && !((ValuePattern)value).Current.IsReadOnly) return false;
        }
        return false;
    }

    private static bool PhoneFeatures(AutomationElement root)
    {
        var tabs = root.FindAll(TreeScope.Descendants, new AndCondition(Visible,
            new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.TabItem),
            new PropertyCondition(AutomationElement.IsEnabledProperty, true)));
        if (tabs.Count != 4) return false;
        return Label(tabs[0].Current.Name, "Messages", "Messaggi") && Label(tabs[1].Current.Name, "Calls", "Chiamate")
            && Label(tabs[2].Current.Name, "Apps", "App") && Label(tabs[3].Current.Name, "Photos", "Foto");
    }

    private static bool DocumentControls(AutomationElement document, string pack)
    {
        if (pack != "youtube" && pack != "outlook-new") return true;
        var buttons = document.FindAll(TreeScope.Descendants, new AndCondition(Visible,
            new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Button),
            new PropertyCondition(AutomationElement.IsEnabledProperty, true)));
        int compose = 0, playback = 0, fullscreen = 0;
        foreach (AutomationElement button in buttons)
        {
            var name = button.Current.Name;
            if (Label(name, "New mail", "New message", "Nuovo messaggio di posta", "Nuovo messaggio")) compose++;
            if (Label(name, "Play", "Pause", "Riproduci", "Pausa")) playback++;
            if (Label(name, "Full screen", "Exit full screen", "Schermo intero", "Esci da schermo intero")) fullscreen++;
        }
        return pack == "outlook-new" ? compose == 1 : playback == 1 && fullscreen == 1;
    }

    private static bool HasZoomControls(AutomationElement root)
    {
        var buttons = root.FindAll(TreeScope.Descendants, new AndCondition(Visible,
            new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Button),
            new PropertyCondition(AutomationElement.IsEnabledProperty, true)));
        bool leave = false;
        bool media = false;
        foreach (AutomationElement button in buttons)
        {
            var properties = button.Current;
            string name = properties.Name;
            // Pre-join and lobby screens can expose audio controls. The in-call exit action is also required.
            leave |= Label(name,
                "Leave", "Leave call", "Leave meeting", "End call", "End meeting", "End", "Abbandona",
                "Abbandona riunione", "Lascia", "Lascia riunione", "Termina", "Termina riunione");
            media |= Label(name,
                "Mute", "Unmute", "Mute my microphone", "Unmute my microphone", "Mute my audio", "Unmute my audio",
                "Join Audio", "Start Video", "Stop Video", "Start my video", "Stop my video",
                "You are currently muted", "You are currently unmuted",
                "Disattiva audio", "Riattiva audio", "Attiva audio", "Disattiva microfono", "Riattiva microfono", "Attiva microfono",
                "Avvia video", "Interrompi video", "Disattiva video");
            if (leave && media) return true;
        }
        return false;
    }

    private static bool Label(string name, params string[] labels)
    {
        if (String.IsNullOrEmpty(name)) return false;
        foreach (string label in labels)
        {
            if (String.Equals(name, label, StringComparison.OrdinalIgnoreCase) ||
                name.StartsWith(label + " (", StringComparison.OrdinalIgnoreCase) ||
                name.StartsWith(label + ",", StringComparison.OrdinalIgnoreCase)) return true;
        }
        return false;
    }

    private static bool IsEditor(IntPtr window, AutomationElement root, string pack)
    {
        // Traversing from focus keeps URLs from other tabs and embedded documents out of the match.
        var walker = TreeWalker.ControlViewWalker;
        var focus = AutomationElement.FocusedElement;
        if (focus == null) return false;
        var type = focus.Current.ControlType;
        if ((pack == "canva" || pack == "miro") && type == ControlType.Edit) return false;

        AutomationElement document = null;
        var item = focus;
        for (int depth = 0; item != null && depth < 64; depth++, item = walker.GetParent(item))
        {
            if (item.Equals(root)) break;
            var properties = item.Current;
            if (properties.IsOffscreen || (properties.ControlType == ControlType.Window &&
                properties.NativeWindowHandle != 0)) return false;
            if (properties.ControlType == ControlType.Document) document = item;
        }
        if (document == null || item == null || !item.Equals(root) || !DocumentControls(document, pack)) return false;

        object pattern;
        if (document.TryGetCurrentPattern(ValuePattern.Pattern, out pattern))
        {
            string url = ((ValuePattern)pattern).Current.Value;
            if (!String.IsNullOrEmpty(url)) return EditorUrl(pack, url);
        }
        return EditorUrl(pack, ChromiumDocumentUrl(window));
    }

    private static string ChromiumDocumentUrl(IntPtr window)
    {
        // Some Chromium versions expose the document URL only through MSAA. Require a unique visible web surface.
        IntPtr renderWindow = IntPtr.Zero;
        bool ambiguous = false;
        var className = new StringBuilder(80);
        EnumChildWindows(window, delegate(IntPtr child, IntPtr data)
        {
            if (IsWindowVisible(child) && GetClassName(child, className, className.Capacity) > 0 &&
                className.ToString() == "Chrome_RenderWidgetHostHWND")
            {
                if (renderWindow != IntPtr.Zero)
                {
                    ambiguous = true;
                    return false;
                }
                renderWindow = child;
            }
            return true;
        }, IntPtr.Zero);
        if (renderWindow == IntPtr.Zero || ambiguous) return null;

        Guid iid = typeof(IAccessible).GUID;
        IAccessible client;
        if (AccessibleObjectFromWindow(renderWindow, 0xfffffffc, ref iid, out client) != 0 || client == null) return null;
        object role = client.get_accRole(0);
        if (role is int && (int)role == 15) return client.get_accValue(0); // ROLE_SYSTEM_DOCUMENT
        // Chromium's legacy client contains one root document. Avoid reading any descendant text or input values.
        if (client.accChildCount != 1) return null;
        var document = client.get_accChild(1) as IAccessible;
        if (document == null) return null;
        role = document.get_accRole(0);
        return role is int && (int)role == 15 ? document.get_accValue(0) : null;
    }

    public static bool EditorUrl(string pack, string value)
    {
        Uri url;
        if (!Uri.TryCreate(value, UriKind.Absolute, out url) || url.Scheme != Uri.UriSchemeHttps ||
            !url.IsDefaultPort || url.UserInfo.Length != 0) return false;

        string route;
        switch (pack)
        {
            case "outlook-new":
                return (url.Host == "outlook.office.com" || url.Host == "outlook.office365.com" ||
                    url.Host == "outlook.live.com") && Regex.IsMatch(url.AbsolutePath, @"^/mail/(?:\d+/)?(?:inbox|sentitems|drafts|archive|junkemail|deleteditems)(?:/|$)");
            case "youtube":
                return (url.Host == "www.youtube.com" || url.Host == "youtube.com") &&
                    url.AbsolutePath == "/watch" && Regex.IsMatch(url.Query, @"[?&]v=[a-zA-Z0-9_-]{11}(?:&|$)");
            case "gdocs": route = "document"; break;
            case "gsheets": route = "spreadsheets"; break;
            case "google-slides": route = "presentation"; break;
            case "canva":
                return (url.Host == "www.canva.com" || url.Host == "canva.com") &&
                    Regex.IsMatch(url.AbsolutePath, @"^/design/[\w-]+(?:/[\w-]+)?/edit/?$");
            case "miro":
                return url.Host == "miro.com" && Regex.IsMatch(url.AbsolutePath, @"^/app/board/[\w=-]+/?$");
            case "photoshop-web":
                return url.Host == "photoshop.adobe.com" && Regex.IsMatch(url.AbsolutePath, @"^/id/urn:aaid:sc:[\w:-]+/?$");
            default: return false;
        }
        return url.Host == "docs.google.com" && Regex.IsMatch(url.AbsolutePath,
            "^/" + route + @"/(?:u/\d+/)?d/[\w-]+/edit/?$");
    }
}
