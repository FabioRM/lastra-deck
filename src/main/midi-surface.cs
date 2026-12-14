using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Threading;
using System.Text;
using System.Web.Script.Serialization;

// WinMM short messages only. The driver callback never calls WinMM or writes to a pipe.
class MidiSurface {
    [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)]
    struct Caps {
        public ushort manufacturer, product;
        public uint version;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst=32)] public string name;
        public ushort technology, voices, notes, channels;
        public uint support;
    }
    delegate void Callback(IntPtr handle, uint message, UIntPtr instance, UIntPtr data, UIntPtr stamp);
    [DllImport("winmm")] static extern uint midiInGetNumDevs();
    [DllImport("winmm")] static extern uint midiOutGetNumDevs();
    [DllImport("winmm")] static extern uint midiInGetDevCapsW(UIntPtr id, out Caps caps, uint size);
    [DllImport("winmm")] static extern uint midiOutGetDevCapsW(UIntPtr id, out Caps caps, uint size);
    [DllImport("winmm")] static extern uint midiInOpen(out IntPtr handle, uint device, Callback fn, UIntPtr instance, uint flags);
    [DllImport("winmm")] static extern uint midiOutOpen(out IntPtr handle, uint device, IntPtr fn, UIntPtr instance, uint flags);
    [DllImport("winmm")] static extern uint midiInStart(IntPtr handle);
    [DllImport("winmm")] static extern uint midiInStop(IntPtr handle);
    [DllImport("winmm")] static extern uint midiInClose(IntPtr handle);
    [DllImport("winmm")] static extern uint midiOutClose(IntPtr handle);
    [DllImport("winmm")] static extern uint midiOutShortMsg(IntPtr handle, uint data);
    static readonly Callback receive=Receive;
    static readonly BlockingCollection<int> queue=new BlockingCollection<int>(512);
    static volatile bool done;
    static void Receive(IntPtr handle, uint message, UIntPtr instance, UIntPtr data, UIntPtr stamp) {
        if (message==0x3c3) {
            int value=(int)(data.ToUInt64() & 0x7f7fff);
            int kind=value & 240;
            if ((kind==128 || kind==144 || kind==176) && !queue.TryAdd(value)) done=true;
        } else if (message==0x3c5 || message==0x3c2) done=true;
    }
    static string Name(uint id,bool output) {
        Caps caps;
        uint error=output ? midiOutGetDevCapsW((UIntPtr)id,out caps,84) : midiInGetDevCapsW((UIntPtr)id,out caps,76);
        return error==0 ? caps.name : null;
    }
    static List<string> Names(bool output) {
        var items=new List<string>();
        uint count=output?midiOutGetNumDevs():midiInGetNumDevs();
        for (uint id=0;id<count;id++) items.Add(Name(id,output));
        return items;
    }
    static uint Find(string name,bool output) {
        var names=Names(output);
        int id=names.IndexOf(name);
        if (id<0 || id!=names.LastIndexOf(name)) throw new InvalidOperationException();
        return (uint)id;
    }
    static void ReadCommands() {
        try {
            string line;
            while ((line=Console.ReadLine())!=null) {
                int value;
                if (!Int32.TryParse(line,out value) || value<0 || (value&0x7f7fff)!=value ||
                    ((value&240)!=176 && (value&240)!=144) || !queue.TryAdd(~value)) break;
            }
        } finally {done=true;}
    }
    static int Main(string[] args) {
        Console.OutputEncoding=new UTF8Encoding(false);
        IntPtr input=IntPtr.Zero,output=IntPtr.Zero;
        try {
            if (args.Length==0) {
                Console.WriteLine(new JavaScriptSerializer().Serialize(new {inputs=Names(false),outputs=Names(true)}));
                return 0;
            }
            uint id=Find(args[0],false);
            if (midiInOpen(out input,id,receive,UIntPtr.Zero,0x30000)!=0) return 2;
            uint dest=0;
            if (args.Length==2) {
                dest=Find(args[1],true);
                if (midiOutOpen(out output,dest,IntPtr.Zero,UIntPtr.Zero,0)!=0) return 2;
            }
            if (midiInStart(input)!=0) return 2;
            var thread=new Thread(ReadCommands);
            thread.IsBackground=true;
            thread.Start();
            int last=Environment.TickCount;
            Console.WriteLine("ready");
            while (!done) {
                int value;
                if (queue.TryTake(out value,250)) {
                    if (value>=0) Console.WriteLine(value);
                    else if (output==IntPtr.Zero || midiOutShortMsg(output,(uint)~value)!=0) return 3;
                }
                if (unchecked(Environment.TickCount-last)>=250) {
                    if (Name(id,false)!=args[0] || (args.Length==2 && Name(dest,true)!=args[1])) return 4;
                    Console.WriteLine("alive");
                    last=Environment.TickCount;
                }
            }
        } catch {return 1;}
        finally {
            if (input!=IntPtr.Zero) {midiInStop(input);midiInClose(input);}
            if (output!=IntPtr.Zero) midiOutClose(output);
        }
        return 0;
    }
}
