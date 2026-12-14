using System;
using System.Runtime.InteropServices;
using System.Windows.Automation;

// Read only the state of the two voice controls in the foreground desktop client.
// Never return window names, server names, channel contents or arbitrary UIA text.
public static class LastraDiscord {
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr handle,out uint pid);

    static bool Active(IntPtr handle,uint expected) {
        uint pid;
        return handle!=IntPtr.Zero && handle==GetForegroundWindow() &&
            GetWindowThreadProcessId(handle,out pid)!=0 && pid==expected;
    }

    public static string State(string label) {
        switch ((label??"").Trim().ToLowerInvariant()) {
            case "mute": case "mute microphone": case "silenzia microfono": case "disattiva microfono": return "mic-on";
            case "unmute": case "unmute microphone": case "riattiva microfono": case "attiva microfono": return "mic-off";
            case "deafen": case "disattiva audio": return "listen";
            case "undeafen": case "riattiva audio": case "attiva audio": return "deaf";
            default: return "";
        }
    }

    public static string Inspect(long hwnd,uint pid) {
        var handle=new IntPtr(hwnd);
        if (!Active(handle,pid)) return "";
        var root=AutomationElement.FromHandle(handle);
        if (root==null || root.Current.ProcessId!=(int)pid) return "";
        var controls=root.FindAll(TreeScope.Descendants,new AndCondition(
            new PropertyCondition(AutomationElement.ControlTypeProperty,ControlType.Button),
            new PropertyCondition(AutomationElement.IsOffscreenProperty,false),
            new PropertyCondition(AutomationElement.IsEnabledProperty,true)));
        string mic="",output="";
        foreach(AutomationElement button in controls) {
            var state=State(button.Current.Name);
            if (state=="") continue;
            if (state.StartsWith("mic-")) {
                if (mic!="") return "";
                mic=state;
            } else {
                if (output!="") return "";
                output=state;
            }
        }
        if (mic=="" || output=="" || !Active(handle,pid)) return "";
        return mic+","+output;
    }
}
