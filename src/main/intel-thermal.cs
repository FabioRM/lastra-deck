using System;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using Microsoft.Win32;

// Reads Intel processor temperatures through the Intel Innovation Platform Framework (IPF) that ships with
// Intel Dynamic Tuning. Any user can read these nodes, so the helper needs no administrator rights and no extra driver.
// The signed client proxy in the Windows driver store serves the C++ client interface, revision 6
// (https://github.com/intel/ipf, IClientApi.h). The helper calls only its read-only GetNode method and passes the raw
// JSON to Lastra, which validates the values.
internal static class Program
{
    private const int NotInstalled = 3;
    private const int Incompatible = 4;
    private static readonly string[] Nodes = { "Platform.SOC.Thermal", "Platform.System.Thermal.CurrentTemperature" };

    private static int Main(string[] args)
    {
        int interval = ParseInterval(args.Length > 0 ? args[0] : null);
        if (interval == 0) interval = 2000;
        string directory = FrameworkDirectory();
        if (directory == null)
        {
            Console.Error.WriteLine("Intel IPF is not installed.");
            return NotInstalled;
        }
        using (var parentGone = new ManualResetEvent(false))
        using (var intervalChanged = new AutoResetEvent(false))
        {
            // The parent can adjust the cadence without reopening the client.
            // An end of file also stops the helper after its parent exits.
            var watchParent = new Thread(() =>
            {
                try
                {
                    string line;
                    while ((line = Console.ReadLine()) != null)
                    {
                        int next = ParseInterval(line);
                        if (next != 0 && Interlocked.Exchange(ref interval, next) != next) intervalChanged.Set();
                    }
                    parentGone.Set();
                }
                catch (ObjectDisposedException) { }
                catch (IOException)
                {
                    try { parentGone.Set(); } catch (ObjectDisposedException) { }
                }
            });
            watchParent.IsBackground = true;
            watchParent.Start();
            try
            {
                var wake = new WaitHandle[] { parentGone, intervalChanged };
                using (var client = IpfClient.Open(directory))
                {
                    var json = new JavaScriptSerializer();
                    int failures = 0;
                    do
                    {
                        var nodes = new string[Nodes.Length];
                        bool read = false;
                        for (int i = 0; i < Nodes.Length; i++)
                        {
                            try
                            {
                                nodes[i] = client.GetNode(Nodes[i]);
                                read = true;
                            }
                            catch (IncompatibleException) { throw; }
                            catch (Exception) { nodes[i] = null; }
                        }
                        // A restarted IPF service invalidates the client; exit so Lastra can open a new one.
                        failures = read ? 0 : failures + 1;
                        if (failures >= 3) throw new InvalidOperationException("Intel IPF stopped answering.");
                        Console.WriteLine(json.Serialize(new { soc = nodes[0], cores = nodes[1] }));
                    } while (WaitHandle.WaitAny(wake, Volatile.Read(ref interval)) != 0);
                }
                return 0;
            }
            catch (IncompatibleException error)
            {
                Console.Error.WriteLine(error.Message);
                return Incompatible;
            }
            catch (Exception error)
            {
                Console.Error.WriteLine(error.Message);
                return 1;
            }
        }
    }

    private static int ParseInterval(string value)
    {
        int parsed;
        return int.TryParse(value, NumberStyles.None, CultureInfo.InvariantCulture, out parsed)
            && (parsed == 2000 || parsed == 5000 || parsed == 10000) ? parsed : 0;
    }

    /// <summary>Folder of the installed IPF framework, taken from its driver service and kept inside the driver store.</summary>
    private static string FrameworkDirectory()
    {
        string image;
        using (var service = Registry.LocalMachine.OpenSubKey(@"SYSTEM\CurrentControlSet\Services\ipf_cpu"))
        {
            image = service == null ? null : service.GetValue("ImagePath") as string;
        }
        if (string.IsNullOrWhiteSpace(image)) return null;
        string windows = Environment.GetFolderPath(Environment.SpecialFolder.Windows);
        image = image.Trim().Trim('"');
        if (image.StartsWith(@"\??\", StringComparison.Ordinal)) image = image.Substring(4);
        if (image.StartsWith(@"\SystemRoot\", StringComparison.OrdinalIgnoreCase)) image = Path.Combine(windows, image.Substring(12));
        else if (!Path.IsPathRooted(image)) image = Path.Combine(windows, image);
        string directory, store = Path.Combine(windows, "System32", "DriverStore", "FileRepository") + Path.DirectorySeparatorChar;
        try { directory = Path.GetDirectoryName(Path.GetFullPath(image)); }
        catch (Exception) { return null; }
        if (directory == null || !directory.StartsWith(store, StringComparison.OrdinalIgnoreCase)) return null;
        return File.Exists(Path.Combine(directory, IpfClient.Library)) ? directory : null;
    }
}

internal sealed class IncompatibleException : Exception
{
    public IncompatibleException(string message) : base(message) { }
}

/// <summary>
/// Binding to Ipf::Proxy::ClientApi (revision 6) as compiled by MSVC for x64: a C++ object whose virtual methods take
/// and return std::string. Only GetNode (vtable slot 3) is called.
/// </summary>
internal sealed class IpfClient : IDisposable
{
    public const string Library = "ClientApiProxy.dll";
    private const int Revision = 6;
    private const int GetNodeSlot = 3;
    private const int StringSize = 32; // MSVC std::string: buffer or pointer (16), size (8), capacity (8).
    private const int SmallCapacity = 15;
    private const uint SearchDllLoadDir = 0x00000100, SearchSystem32 = 0x00000800;

    [DllImport("kernel32", SetLastError = true, CharSet = CharSet.Unicode)]
    private static extern IntPtr LoadLibraryExW(string file, IntPtr reserved, uint flags);
    [DllImport("kernel32", CharSet = CharSet.Ansi, ExactSpelling = true)]
    private static extern IntPtr GetProcAddress(IntPtr module, string name);
    [DllImport("ucrtbase", CallingConvention = CallingConvention.Cdecl, EntryPoint = "free")]
    private static extern void FreeCrt(IntPtr block);

    [UnmanagedFunctionPointer(CallingConvention.Cdecl)] private delegate IntPtr CreateFn(IntPtr config);
    [UnmanagedFunctionPointer(CallingConvention.Cdecl)] private delegate void DestroyFn(IntPtr client);
    [UnmanagedFunctionPointer(CallingConvention.Cdecl)] private delegate int RevisionFn();
    // x64 member function returning a class: this, hidden result pointer, then the arguments.
    [UnmanagedFunctionPointer(CallingConvention.Cdecl)] private delegate IntPtr StringMethod(IntPtr self, IntPtr result, IntPtr argument);

    private readonly DestroyFn destroy;
    private readonly StringMethod getNode;
    private IntPtr client;

    private IpfClient(DestroyFn destroy, StringMethod getNode, IntPtr client)
    {
        this.destroy = destroy;
        this.getNode = getNode;
        this.client = client;
    }

    public static IpfClient Open(string directory)
    {
        if (IntPtr.Size != 8) throw new IncompatibleException("Intel IPF requires a 64-bit helper.");
        // Resolve the proxy's own dependencies from its folder and System32 only.
        IntPtr module = LoadLibraryExW(Path.Combine(directory, Library), IntPtr.Zero, SearchDllLoadDir | SearchSystem32);
        if (module == IntPtr.Zero) throw new InvalidOperationException("Intel IPF client could not be loaded (" + Marshal.GetLastWin32Error() + ").");
        IntPtr create = GetProcAddress(module, "ClientApiR6Create"), destroy = GetProcAddress(module, "ClientApiR6Destroy");
        IntPtr revision = GetProcAddress(module, "ClientApiR6Revision");
        if (create == IntPtr.Zero || destroy == IntPtr.Zero || revision == IntPtr.Zero)
            throw new IncompatibleException("Intel IPF does not offer client revision 6.");
        int offered = ((RevisionFn)Marshal.GetDelegateForFunctionPointer(revision, typeof(RevisionFn)))();
        if (offered != Revision) throw new IncompatibleException("Intel IPF client revision " + offered + " is not supported.");

        IntPtr config = MakeString("{}"), instance;
        try { instance = ((CreateFn)Marshal.GetDelegateForFunctionPointer(create, typeof(CreateFn)))(config); }
        finally { FreeString(config); }
        if (instance == IntPtr.Zero) throw new InvalidOperationException("Intel IPF did not create a client.");
        IntPtr method = Marshal.ReadIntPtr(Marshal.ReadIntPtr(instance), GetNodeSlot * IntPtr.Size);
        return new IpfClient((DestroyFn)Marshal.GetDelegateForFunctionPointer(destroy, typeof(DestroyFn)),
            (StringMethod)Marshal.GetDelegateForFunctionPointer(method, typeof(StringMethod)), instance);
    }

    public string GetNode(string path)
    {
        if (client == IntPtr.Zero) throw new ObjectDisposedException("IpfClient");
        IntPtr argument = MakeString(path), result = Marshal.AllocHGlobal(StringSize);
        try
        {
            Clear(result);
            if (getNode(client, result, argument) != result) throw new IncompatibleException("Intel IPF returned an unexpected result.");
            return TakeString(result);
        }
        finally
        {
            Marshal.FreeHGlobal(result);
            FreeString(argument);
        }
    }

    public void Dispose()
    {
        if (client == IntPtr.Zero) return;
        destroy(client);
        client = IntPtr.Zero;
    }

    private static void Clear(IntPtr block)
    {
        for (int i = 0; i < StringSize; i += 8) Marshal.WriteInt64(block, i, 0);
    }

    /// <summary>Build a std::string the callee only reads (const reference).</summary>
    private static IntPtr MakeString(string value)
    {
        byte[] bytes = Encoding.UTF8.GetBytes(value);
        IntPtr str = Marshal.AllocHGlobal(StringSize);
        Clear(str);
        if (bytes.Length <= SmallCapacity)
        {
            Marshal.Copy(bytes, 0, str, bytes.Length);
            Marshal.WriteInt64(str, 24, SmallCapacity);
        }
        else
        {
            IntPtr data = Marshal.AllocHGlobal(bytes.Length + 1);
            Marshal.Copy(bytes, 0, data, bytes.Length);
            Marshal.WriteByte(data, bytes.Length, 0);
            Marshal.WriteIntPtr(str, 0, data);
            Marshal.WriteInt64(str, 24, bytes.Length);
        }
        Marshal.WriteInt64(str, 16, bytes.Length);
        return str;
    }

    private static void FreeString(IntPtr str)
    {
        if (Marshal.ReadInt64(str, 24) > SmallCapacity) Marshal.FreeHGlobal(Marshal.ReadIntPtr(str, 0));
        Marshal.FreeHGlobal(str);
    }

    /// <summary>Copy a std::string the proxy returned and release its heap buffer from the shared C runtime.</summary>
    private static string TakeString(IntPtr str)
    {
        long size = Marshal.ReadInt64(str, 16), capacity = Marshal.ReadInt64(str, 24);
        if (size < 0 || size > (1 << 22) || capacity < SmallCapacity || capacity < size)
            throw new IncompatibleException("Intel IPF returned an unexpected string layout.");
        IntPtr data = capacity > SmallCapacity ? Marshal.ReadIntPtr(str, 0) : str;
        var bytes = new byte[size];
        Marshal.Copy(data, bytes, 0, (int)size);
        // The MSVC allocator aligns blocks of 4 KiB or more and stores the original pointer just before the data.
        if (capacity > SmallCapacity) FreeCrt(capacity + 1 >= 4096 ? Marshal.ReadIntPtr(data, -IntPtr.Size) : data);
        return Encoding.UTF8.GetString(bytes);
    }
}
