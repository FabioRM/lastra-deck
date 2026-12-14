// Read-only consumer of AIDA64 SensorValues and HWiNFO SM2.
// The provider owns its mapping. Release it after every sample so a stopped
// publisher cannot be mistaken for a live one.
using System;
using System.IO;
using System.IO.MemoryMappedFiles;
using System.Text;
using System.Threading;
using System.Globalization;
using System.Xml;
using System.Web.Script.Serialization;

class AlternateSensors {
    public class Reading {
        public double? cpuTemp, gpuTemp, gpu;
        public long stamp;
        public string status="missing";
    }
    static string Label(byte[] bytes,int offset,int size) {
        int end=Array.IndexOf(bytes,(byte)0,offset,size);
        return Encoding.GetEncoding(1252).GetString(bytes,offset,end<0?size:end-offset).Trim();
    }
    static int Number(byte[] bytes,int offset) { return BitConverter.ToInt32(bytes,offset); }
    static void Check(bool ok) { if (!ok) throw new InvalidDataException(); }
    static double? Temperature(double value) { return value>=-40 && value<=150 ? (double?)value : null; }

    public static Reading Aida(byte[] bytes) {
        int length=Array.IndexOf(bytes,(byte)0);
        Check(length>0);
        var config=new XmlReaderSettings { DtdProcessing=DtdProcessing.Prohibit,XmlResolver=null,MaxCharactersInDocument=1048576 };
        var xml=new XmlDocument { XmlResolver=null };
        using (var reader=XmlReader.Create(new StringReader("<root>"+Encoding.Default.GetString(bytes,0,length)+"</root>"),config))
            xml.Load(reader);
        var result=new Reading {status="available"};
        foreach (XmlNode entry in xml.SelectNodes("/root/temp")) {
            if (entry["id"]==null || entry["value"]==null) continue;
            double n;
            if (!Double.TryParse(entry["value"].InnerText.Replace(',','.'),NumberStyles.Float,CultureInfo.InvariantCulture,out n)) continue;
            string id=entry["id"].InnerText;
            if (id=="TCPU1PKG" || (id=="TCPU" && result.cpuTemp==null)) result.cpuTemp=Temperature(n);
            if (id=="TGPU1") result.gpuTemp=Temperature(n);
        }
        return result;
    }

    public static Reading Hw(byte[] bytes) {
        Check(bytes.Length>=44);
        string signature=Encoding.ASCII.GetString(bytes,0,4);
        int version=Number(bytes,4);
        Check((signature=="HWiS" || signature=="SiWH") && (version==1 || version==2));
        int sensors=Number(bytes,20),stride=Number(bytes,24),count=Number(bytes,28);
        int readings=Number(bytes,32),size=Number(bytes,36),rows=Number(bytes,40);
        Check(sensors>=44 && stride>=264 && count>=0 && count<=4096 && (long)sensors+(long)stride*count<=readings);
        Check(readings>=44 && size>=316 && rows>=0 && rows<=32768 && (long)readings+(long)size*rows<=bytes.Length);
        var result=new Reading {status="available",stamp=BitConverter.ToInt64(bytes,12)};
        Check(result.stamp>0);
        int gpu=-1;
        for (int i=0;i<rows;i++) {
            int offset=readings+i*size,type=Number(bytes,offset),sensor=Number(bytes,offset+4);
            if ((type!=1 && type!=7) || sensor<0 || sensor>=count) continue;
            string name=Label(bytes,offset+12,128),unit=Label(bytes,offset+268,16);
            double raw=BitConverter.ToDouble(bytes,offset+284);
            if (Double.IsNaN(raw) || Double.IsInfinity(raw)) continue;
            bool load=type==7 && name=="GPU Core Load" && unit=="%" && raw>=0 && raw<=100;
            if (!load && (type!=1 || !unit.EndsWith("C",StringComparison.Ordinal))) continue;
            string device=Label(bytes,sensors+stride*sensor+8,128);
            if (device.StartsWith("CPU",StringComparison.OrdinalIgnoreCase) && result.cpuTemp==null &&
                    (name=="CPU Package" || name=="CPU (Tctl/Tdie)" || name=="CPU Die (average)"))
                result.cpuTemp=Temperature(raw);
            if (!device.StartsWith("GPU",StringComparison.OrdinalIgnoreCase) || (gpu!=-1 && gpu!=sensor)) continue;
            if (load) { result.gpu=raw/100; gpu=sensor; }
            if (name=="GPU Temperature") { result.gpuTemp=Temperature(raw); gpu=sensor; }
        }
        return result;
    }

    static Reading Sample(bool hw) {
        string name=hw ? @"Global\HWiNFO_SENS_SM2" : "AIDA64_SensorValues";
        using (var file=MemoryMappedFile.OpenExisting(name,MemoryMappedFileRights.Read))
        using (var view=file.CreateViewAccessor(0,0,MemoryMappedFileAccess.Read)) {
            Check(view.Capacity>0 && view.Capacity<=(hw?16777216:1048576));
            var buffer=new byte[(int)view.Capacity];
            if (hw) {
                using (var gate=Mutex.OpenExisting(@"Global\HWiNFO_SM2_MUTEX")) {
                    bool held=false;
                    try {
                        try {held=gate.WaitOne(120);} catch (AbandonedMutexException) {held=true;throw;}
                        Check(held);
                        Check(view.ReadArray(0,buffer,0,buffer.Length)==buffer.Length);
                    } finally {if(held) gate.ReleaseMutex();}
                }
                return Hw(buffer);
            }
            Check(view.ReadArray(0,buffer,0,buffer.Length)==buffer.Length);
            return Aida(buffer);
        }
    }

    static readonly ManualResetEvent End=new ManualResetEvent(false);
    static void Main(string[] args) {
        if(args.Length!=1 || (args[0]!="hwinfo" && args[0]!="aida64")) return;
        var watcher=new Thread(()=>{while(Console.ReadLine()!=null) {} End.Set();});
        watcher.IsBackground=true;
        watcher.Start();
        var json=new JavaScriptSerializer();
        do {
            Reading result;
            try {result=Sample(args[0]=="hwinfo");}
            catch(FileNotFoundException) {result=new Reading();}
            catch(UnauthorizedAccessException) {result=new Reading {status="denied"};}
            catch {result=new Reading {status="invalid"};}
            Console.WriteLine(json.Serialize(result));
        } while (!End.WaitOne(2500));
    }
}
