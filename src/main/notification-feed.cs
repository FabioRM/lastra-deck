using System;
using System.Collections;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using System.Text;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;

// One snapshot per process. No event registration, database access or toast activation.
internal static class NotificationFeed {
    static readonly MethodInfo ConvertTask=typeof(System.WindowsRuntimeSystemExtensions).GetMethods().Single(m=>
        m.Name=="AsTask" && m.GetGenericArguments().Length==1 && m.GetParameters().Length==1 &&
        m.GetParameters()[0].ParameterType.Name=="IAsyncOperation"+(char)96+"1");
    static Type Win(string name) {
        return Type.GetType(name+", "+name.Substring(0,name.LastIndexOf('.'))+", ContentType=WindowsRuntime",true);
    }
    static object Read(object o,string name) { return o.GetType().GetProperty(name).GetValue(o,null); }
    static string Limit(object text,int limit) {
        var s=Convert.ToString(text);
        return s.Length<=limit?s:s.Substring(0,limit);
    }
    static async Task<object> Complete(object o,MethodInfo method,params object[] inputs) {
        var op=method.Invoke(o,inputs);
        var task=(Task)ConvertTask.MakeGenericMethod(method.ReturnType.GetGenericArguments()[0]).Invoke(null,new object[]{op});
        await task;
        return task.GetType().GetProperty("Result").GetValue(task,null);
    }
    static async Task<string> Icon(object info) {
        try {
            var method=info.GetType().GetMethod("GetLogo");
            var size=Activator.CreateInstance(method.GetParameters()[0].ParameterType,32.0,32.0);
            var logo=method.Invoke(info,new object[]{size});
            var stream=await Complete(logo,method.ReturnType.GetMethod("OpenReadAsync"));
            using(stream as IDisposable) {
                var length=(ulong)Win("Windows.Storage.Streams.IRandomAccessStream").GetProperty("Size").GetValue(stream,null);
                if (length<8 || length>16384) return null;
                var type=Win("Windows.Storage.Streams.DataReader");
                var reader=Activator.CreateInstance(type,stream);
                using(reader as IDisposable) {
                    var count=(uint)await Complete(reader,type.GetMethod("LoadAsync"),(uint)length);
                    if (count!=length) return null;
                    var bytes=new byte[count];
                    type.GetMethod("ReadBytes").Invoke(reader,new object[]{bytes});
                    if (bytes[0]!=137 || bytes[1]!=80 || bytes[2]!=78 || bytes[3]!=71) return null;
                    return Convert.ToBase64String(bytes);
                }
            }
        } catch {return null;}
    }
    static async Task<object> Snapshot(bool request) {
        var type=Win("Windows.UI.Notifications.Management.UserNotificationListener");
        var listener=type.GetProperty("Current").GetValue(null,null);
        var access=request ? await Complete(listener,type.GetMethod("RequestAccessAsync"))
            : type.GetMethod("GetAccessStatus").Invoke(listener,null);
        if (access.ToString()!="Allowed") return new {status="denied"};
        var get=type.GetMethod("GetNotificationsAsync");
        var notifications=(IEnumerable)await Complete(listener,get,Enum.Parse(get.GetParameters()[0].ParameterType,"Toast"));
        var icons=new Dictionary<string,string>();
        var rows=new List<object>();
        foreach(var item in notifications.Cast<object>().OrderByDescending(n=>(DateTimeOffset)Read(n,"CreationTime")).Take(40)) {
            try {
                var app=Read(item,"AppInfo");
                var id=Limit(Read(app,"AppUserModelId"),260);
                var info=Read(app,"DisplayInfo");
                var visual=Read(Read(item,"Notification"),"Visual");
                var binding=visual.GetType().GetMethod("GetBinding").Invoke(visual,new object[]{"ToastGeneric"});
                if (binding==null || id=="") continue;
                var text=(IEnumerable)binding.GetType().GetMethod("GetTextElements").Invoke(binding,null);
                var lines=text.Cast<object>().Take(4).Select(n=>Limit(Read(n,"Text"),320)).ToArray();
                if (lines.Length==0) continue;
                if (!icons.ContainsKey(id)) icons[id]=await Icon(info);
                rows.Add(new {app=id,name=Limit(Read(info,"DisplayName"),96),id=Read(item,"Id"),
                    at=((DateTimeOffset)Read(item,"CreationTime")).ToUniversalTime().ToString("o"),lines=lines});
            } catch { /* A removed or malformed toast does not invalidate the other rows. */ }
        }
        return new {status="ready",rows=rows,icons=icons};
    }
    static void Write(object value) {Console.WriteLine(new JavaScriptSerializer().Serialize(value));}

    [STAThread]
    static void Main(string[] args) {
        Console.OutputEncoding=new UTF8Encoding(false);
        if (args.Length!=1) return;
        if (args[0]=="probe") {
            // Metadata only. Never resolve Current or request notification access in a test.
            var type=Win("Windows.UI.Notifications.Management.UserNotificationListener");
            Write(new {supported=type.GetMethod("RequestAccessAsync")!=null && type.GetMethod("GetNotificationsAsync")!=null &&
                Win("Windows.UI.Notifications.NotificationVisual").GetMethod("GetBinding")!=null &&
                Win("Windows.ApplicationModel.AppDisplayInfo").GetMethod("GetLogo")!=null});
            return;
        }
        if (args[0]!="enable" && args[0]!="read") return;
        var context=new ApplicationContext();
        EventHandler start=null;
        start=async (sender,e)=>{
            Application.Idle-=start;
            try { Write(await Snapshot(args[0]=="enable")); }
            catch {Write(new {status="unsupported"});}
            finally {context.ExitThread();}
        };
        SynchronizationContextSetup();
        Application.Idle+=start;
        Application.Run(context);
    }
    static void SynchronizationContextSetup() {
        System.Threading.SynchronizationContext.SetSynchronizationContext(new WindowsFormsSynchronizationContext());
    }
}
