// Read the running Office application only. Never start one, send keys or activate a window.
using System;
using System.Runtime.InteropServices;
using System.Text;
using System.Web.Script.Serialization;

class LastraPowerPoint {
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr window, uint flags);
    static readonly JavaScriptSerializer Json = new JavaScriptSerializer();
    static object lastWindow, lastPresentation;
    static string token;
    static int lastSlide, lastState;

    public class Request {
        public string action {get;set;}
        public string id {get;set;}
        public int value {get;set;}
        public bool notes {get;set;}
        public string scope {get;set;}
    }

    static string SpeakerNotes(dynamic slide) {
        try {
            dynamic placeholders = slide.NotesPage.Shapes.Placeholders;
            int count = Math.Min(32,(int)placeholders.Count);
            for (int i=1;i<=count;i++) {
                dynamic shape = placeholders.Item(i);
                if ((int)shape.PlaceholderFormat.Type!=2 || (int)shape.HasTextFrame==0) continue;
                string text = (string)shape.TextFrame.TextRange.Text;
                return text.Substring(0,Math.Min(text.Length,3000));
            }
        } catch { }
        return "";
    }

    static string Identify(object window,object presentation,int slide,int state) {
        if (!Object.ReferenceEquals(lastWindow,window) || !Object.ReferenceEquals(lastPresentation,presentation)
                || lastSlide!=slide || lastState!=state) {
            token=Guid.NewGuid().ToString("N");
            lastWindow=window;
            lastPresentation=presentation;
            lastSlide=slide;
            lastState=state;
        }
        return token;
    }

    static bool Focused(dynamic window) {
        IntPtr hwnd = new IntPtr((int)window.HWND);
        return hwnd!=IntPtr.Zero && GetAncestor(hwnd,2)==GetForegroundWindow() && (int)window.Active!=0;
    }

    static object Read(Request request) {
        dynamic app=Marshal.GetActiveObject("PowerPoint.Application");
        bool writing=request.action!="read";
        int shows=(int)app.SlideShowWindows.Count;
        if (shows==0 && request.scope=="editor") {
            if ((int)app.Windows.Count<1) return null;
            dynamic editor=app.ActiveWindow;
            if (!Focused(editor)) return null;
            dynamic view=editor.View;
            string key=Identify((object)editor,(object)editor.Presentation,0,0);
            if (writing) {
                if (request.id!=key || request.action!="zoom" || request.value<10 || request.value>400
                        || !Focused(editor) || (int)app.SlideShowWindows.Count!=0) return null;
                view.Zoom=request.value;
            }
            int zoom=(int)view.Zoom;
            if (!Focused(editor) || (writing && zoom!=request.value)) return null;
            return new {kind="editor",id=key,zoom};
        }
        if (shows!=1 || request.scope!="show") return null;
        dynamic show=app.SlideShowWindows.Item(1);
        dynamic presentation=show.Presentation;
        dynamic player=show.View;
        int state=(int)player.State;
        if (state!=1 && state!=3) return null;
        dynamic slide=player.Slide;
        int index=(int)slide.SlideIndex;
        int total=(int)presentation.Slides.Count;
        string id=Identify((object)show,(object)presentation,(int)slide.SlideID,state);
        if (writing) {
            if (request.id!=id || (int)app.SlideShowWindows.Count!=1 || (int)player.State!=state
                    || (int)player.Slide.SlideID!=lastSlide) return null;
            if (request.action=="next" && state==1 && index<total) player.Next();
            else if (request.action=="previous" && state==1 && index>1) player.Previous();
            else if (request.action=="black") player.State=state==3 ? 1 : 3;
            else return null;
            token=null;
            lastWindow=null;
            return Read(new Request { scope="show",action="read", notes=request.notes });
        }
        int elapsed=(int)player.PresentationElapsedTime;
        string notes=request.notes ? SpeakerNotes(slide) : "";
        return new {kind="show",id,index,total,elapsed,black=state==3,notes};
    }

    [STAThread]
    static void Main() {
        Console.OutputEncoding=new UTF8Encoding(false);
        string line;
        int requests=0;
        while ((line=Console.ReadLine())!=null) {
            try {
                object result=Read(Json.Deserialize<Request>(line));
                if (result==null) lastWindow=lastPresentation=null;
                Console.WriteLine(Json.Serialize(result));
            } catch {
                lastWindow=lastPresentation=null;
                Console.WriteLine("null");
            }
            if (++requests%24==0) GC.Collect();
        }
    }
}
