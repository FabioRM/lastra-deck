// Stand-ins for the optional SDK to exercise the sender without a simulator.
using System;
using System.Threading;
using GameReaderCommon;
using LastraTelemetry;

namespace SimHub.Plugins {
    public class PluginManager {}
    public class PluginNameAttribute : Attribute { public PluginNameAttribute(string value) {} }
    public class PluginAuthorAttribute : Attribute { public PluginAuthorAttribute(string value) {} }
    public class PluginDescriptionAttribute : Attribute { public PluginDescriptionAttribute(string value) {} }
    public interface IPlugin {
        PluginManager PluginManager { get; set; }
        void Init(PluginManager manager);
        void End(PluginManager manager);
    }
    public interface IDataPlugin { void DataUpdate(PluginManager manager, ref GameData data); }
}

namespace GameReaderCommon {
    public class GameData { public bool GameRunning; public Sample NewData; }
    public class Sample {
        public int Flag_Yellow, Flag_Blue, Flag_Black, Flag_Orange, Flag_White, Flag_Green, Flag_Checkered;
        public string Gear;
        public double Fuel, Rpms;
        public double? DeltaToSessionBest;
    }
}

class Fixture {
    public static void Main(string[] args) {
        var sender = new LastraPlugin(Int32.Parse(args[0]));
        var data = new GameData { GameRunning = true,
            NewData = new Sample { Gear = "4", Fuel = 42, Rpms = 5500, DeltaToSessionBest = -0.5, Flag_Yellow = 1 } };
        sender.Init(null);
        for (int i = 0; i < 160; i++) {
            sender.DataUpdate(null, ref data);
            Thread.Sleep(16);
        }
        data.GameRunning = false;
        sender.DataUpdate(null, ref data);
        Thread.Sleep(1500);
        data.NewData.Gear = "N";
        data.NewData.Rpms = 950;
        data.NewData.Flag_Yellow = 0;
        data.GameRunning = true;
        Console.WriteLine(DateTimeOffset.UtcNow.ToUnixTimeMilliseconds());
        for (int i = 0; i < 32; i++) {
            sender.DataUpdate(null, ref data);
            Thread.Sleep(16);
        }
        sender.End(null);
    }
}
