using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Web.Script.Serialization;
using GameReaderCommon;
using SimHub.Plugins;

namespace LastraTelemetry {
    [PluginName("Lastra telemetry")]
    [PluginAuthor("Lastra")]
    [PluginDescription("Send selected race readings to a local Lastra widget.")]
    public sealed class LastraPlugin : IPlugin, IDataPlugin {
        public PluginManager PluginManager { get; set; }
        private UdpClient sender;
        private readonly int port;
        private readonly Stopwatch clock = Stopwatch.StartNew();
        private readonly JavaScriptSerializer json = new JavaScriptSerializer();
        private string session;
        private long sequence;
        private long next;
        private bool running;
        public LastraPlugin() : this(58961) {}
        internal LastraPlugin(int port) { this.port = port; }
        public void Init(PluginManager manager) {
            session = Guid.NewGuid().ToString("N");
            sender = new UdpClient(AddressFamily.InterNetwork);
            sender.Connect(IPAddress.Loopback, port);
        }
        public void End(PluginManager manager) {
            if (sender != null) sender.Close();
            sender = null;
        }
        public void DataUpdate(PluginManager manager, ref GameData data) {
            bool active = data.GameRunning && data.NewData != null;
            long time = clock.ElapsedMilliseconds;
            if (sender == null || (running == active && time < next)) return;
            running = active;
            next = time + (active ? 66 : 800);
            try {
                var packet = new Dictionary<string, object> {
                    { "version", 1 }, { "session", session }, { "seq", ++sequence },
                    { "at", DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() }, { "running", active }
                };
                if (active) {
                    var r = data.NewData;
                    var flags = new List<string>();
                    if (r.Flag_Yellow == 1) flags.Add("yellow");
                    if (r.Flag_Blue == 1) flags.Add("blue");
                    if (r.Flag_Black == 1) flags.Add("black");
                    if (r.Flag_Orange == 1) flags.Add("orange");
                    if (r.Flag_White == 1) flags.Add("white");
                    if (r.Flag_Green == 1) flags.Add("green");
                    if (r.Flag_Checkered == 1) flags.Add("checkered");
                    packet["gear"] = String.IsNullOrEmpty(r.Gear) ? "-" : r.Gear;
                    packet["rpm"] = r.Rpms;
                    packet["delta"] = r.DeltaToSessionBest;
                    packet["fuel"] = r.Fuel;
                    packet["flags"] = flags;
                }
                var bytes = Encoding.UTF8.GetBytes(json.Serialize(packet));
                if (bytes.Length <= 768) sender.Send(bytes, bytes.Length);
            } catch (SocketException) { /* Lastra may be closed. */ }
              catch (ObjectDisposedException) { /* Plugin shutdown. */ }
              catch (InvalidOperationException) { /* No usable sample. */ }
        }
    }
}
