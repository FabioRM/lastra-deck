using System;
using System.Collections;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using System.Text;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

// Read Windows' existing device properties. No pairing, radio scan or GATT
// connection. Keep the hardware identifiers inside this short-lived process.
class DeviceBatteries {
    const string Life="System.Devices.BatteryLife",Charge="System.Devices.ChargingState";
    const string Connected="System.Devices.Connected",Container="System.Devices.ContainerId";
    const string Bluetooth="{104EA319-6EE2-4701-BD47-8DDBF425BBE5} 2";
    static Type WinType(string name) {
        return Type.GetType("Windows.Devices.Enumeration."+name+", Windows.Devices.Enumeration, ContentType=WindowsRuntime",true);
    }
    static IEnumerable Find(string kind,string filter) {
        var method=WinType("DeviceInformation").GetMethods().Single(m=>m.Name=="FindAllAsync" && m.GetParameters().Length==3);
        var operation=method.Invoke(null,new object[]{filter,new string[]{Life,Charge,Connected,Container,Bluetooth},
            Enum.Parse(WinType("DeviceInformationKind"),kind)});
        var convert=typeof(System.WindowsRuntimeSystemExtensions).GetMethods().Single(m=>m.Name=="AsTask" &&
            m.GetGenericArguments().Length==1 && m.GetParameters().Length==1 &&
            m.GetParameters()[0].ParameterType.Name=="IAsyncOperation"+(char)96+"1");
        var task=(Task)convert.MakeGenericMethod(method.ReturnType.GetGenericArguments()[0]).Invoke(null,new object[]{operation});
        if (!task.Wait(5000)) throw new TimeoutException();
        return (IEnumerable)task.GetType().GetProperty("Result").GetValue(task,null);
    }
    static object Value(object item,string name) {return item.GetType().GetProperty(name).GetValue(item,null);}
    static object Property(object item,string name) {
        var data=(IReadOnlyDictionary<string,object>)Value(item,"Properties");
        object result;
        return data.TryGetValue(name,out result)?result:null;
    }
    static void Main() {
        Console.OutputEncoding=new UTF8Encoding(false);
        var result=new List<object>();
        var owners=new Dictionary<string,object>(StringComparer.OrdinalIgnoreCase);
        var seen=new HashSet<string>();
        int sources=0;
        foreach(string kind in new string[]{"DeviceContainer","Device"}) {
            try {
                string filter=kind=="DeviceContainer" ? "System.Devices.Connected:=System.StructuredQueryType.Boolean#True"
                    : "System.Devices.Present:=System.StructuredQueryType.Boolean#True";
                foreach(object item in Find(kind,filter)) {
                    string key=Convert.ToString(kind=="DeviceContainer"?Value(item,"Id"):Property(item,Container)).Trim('{','}');
                    if (String.IsNullOrEmpty(key)) continue;
                    if (kind=="DeviceContainer") owners[key]=item;
                    object owner;
                    if (!owners.TryGetValue(key,out owner) && !Object.Equals(Property(item,Connected),true)) continue;
                    var percent=Property(item,Life)??Property(item,Bluetooth);
                    if (percent==null) continue;
                    int level=Convert.ToInt32(percent);
                    if (level<0 || level>100) continue;
                    var raw=Property(item,Charge)??(owner==null?null:Property(owner,Charge));
                    int flag=raw==null?2:Convert.ToInt32(raw);
                    string name=Convert.ToString(Value(item,"Name"));
                    if (String.IsNullOrWhiteSpace(name) && owner!=null) name=Convert.ToString(Value(owner,"Name"));
                    if (String.IsNullOrWhiteSpace(name) || !seen.Add(name)) continue;
                    result.Add(new {name=name.Substring(0,Math.Min(name.Length,100)),percent=level,
                        charging=flag==0?(bool?)false:flag==1?(bool?)true:null});
                    if(result.Count>=32) break;
                }
                sources++;
            } catch { }
        }
        Console.WriteLine(new JavaScriptSerializer().Serialize(new {ok=sources>0,items=result}));
    }
}
