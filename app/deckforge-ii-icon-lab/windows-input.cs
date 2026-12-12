// DeckForge II independent Windows input worker.
// API contract: Microsoft INPUT / KEYBDINPUT / MOUSEINPUT / SendInput.
// x64 executable, one process for all interactive input, no script compiler.
using System;
using System.Collections.Generic;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Text;

// Core Audio COM ABI: IMMDeviceEnumerator, IMMDevice and IAudioEndpointVolume.
// https://learn.microsoft.com/windows/win32/coreaudio/endpoint-volume-controls
[ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
internal interface IIDeviceEnumerator {
 [PreserveSig] int EnumAudioEndpoints(int flow, uint stateMask, out IntPtr devices);
 [PreserveSig] int GetDefaultAudioEndpoint(int flow, int role, out IIDevice device);
}
[ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
internal interface IIDevice {
 [PreserveSig] int Activate(ref Guid iid, uint context, IntPtr parameters, [MarshalAs(UnmanagedType.IUnknown)] out object result);
 [PreserveSig] int OpenPropertyStore(uint access, out IntPtr store);
 [PreserveSig] int GetId([MarshalAs(UnmanagedType.LPWStr)] out string id);
}
[ComImport, Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
internal interface IIEndpointVolume {
 [PreserveSig] int RegisterControlChangeNotify(IntPtr callback);
 [PreserveSig] int UnregisterControlChangeNotify(IntPtr callback);
 [PreserveSig] int GetChannelCount(out uint count);
 [PreserveSig] int SetMasterVolumeLevel(float db, ref Guid eventContext);
 [PreserveSig] int SetMasterVolumeLevelScalar(float value, ref Guid eventContext);
 [PreserveSig] int GetMasterVolumeLevel(out float db);
 [PreserveSig] int GetMasterVolumeLevelScalar(out float value);
 [PreserveSig] int SetChannelVolumeLevel(uint channel, float db, ref Guid eventContext);
 [PreserveSig] int SetChannelVolumeLevelScalar(uint channel, float value, ref Guid eventContext);
 [PreserveSig] int GetChannelVolumeLevel(uint channel, out float db);
 [PreserveSig] int GetChannelVolumeLevelScalar(uint channel, out float value);
 [PreserveSig] int SetMute([MarshalAs(UnmanagedType.Bool)] bool mute, ref Guid eventContext);
 [PreserveSig] int GetMute([MarshalAs(UnmanagedType.Bool)] out bool mute);
}
internal sealed class IIAudio : IDisposable {
 IIDeviceEnumerator enumerator;
 IIEndpointVolume endpoint;
 string endpointId;
 readonly Guid eventId=Guid.NewGuid();
 static void Check(int hr) { if(hr<0) Marshal.ThrowExceptionForHR(hr); }
 static void Release(object value) { if(value!=null&&Marshal.IsComObject(value))Marshal.ReleaseComObject(value); }
 void ClearEndpoint() { var old=endpoint; endpoint=null; endpointId=null; Release(old); }
 IIEndpointVolume DefaultEndpoint() {
  if(enumerator==null)enumerator=(IIDeviceEnumerator)Activator.CreateInstance(Type.GetTypeFromCLSID(new Guid("BCDE0395-E52F-467C-8E3D-C4579291692E"),true));
  IIDevice device=null;
  try {
   // eRender / eMultimedia: follow the current default playback device, not a fixed device.
   Check(enumerator.GetDefaultAudioEndpoint(0,1,out device));
   string id;Check(device.GetId(out id));
   if(endpoint!=null&&String.Equals(endpointId,id,StringComparison.Ordinal))return endpoint;
   ClearEndpoint();
   Guid iid=typeof(IIEndpointVolume).GUID;object activated;
   Check(device.Activate(ref iid,23,IntPtr.Zero,out activated));
   try {endpoint=(IIEndpointVolume)activated;}catch {Release(activated);throw;}
   endpointId=id;
   return endpoint;
  } finally {Release(device);}
 }
 internal static int ParseDelta(string line) {
  if(line=="A|M")return 0;
  int delta;
  if(!line.StartsWith("A|",StringComparison.Ordinal)||
     !Int32.TryParse(line.Substring(2),NumberStyles.AllowLeadingSign,CultureInfo.InvariantCulture,out delta)||
     (delta!=1&&delta!=-1&&delta!=2&&delta!=-2&&delta!=5&&delta!=-5&&delta!=10&&delta!=-10))throw new FormatException();
  return delta;
 }
 internal static float NextVolume(float current,int delta) {
  // Work in displayed percentage points, avoiding floating point accumulation.
  if(Single.IsNaN(current)||Single.IsInfinity(current)||current<0||current>1)throw new ArgumentOutOfRangeException("current");
  int percent=(int)Math.Round(current*100.0,MidpointRounding.AwayFromZero);
  return Math.Max(0,Math.Min(100,percent+delta))/100f;
 }
 internal void Run(int delta) {
  try {
   var audio=DefaultEndpoint();
   Guid context=eventId;
   if(delta==0) {
    bool muted;Check(audio.GetMute(out muted));Check(audio.SetMute(!muted,ref context));
   } else {
    float current;Check(audio.GetMasterVolumeLevelScalar(out current));
    float next=NextVolume(current,delta);
    if(Math.Abs(current-next)>0.00001f)Check(audio.SetMasterVolumeLevelScalar(next,ref context));
   }
  } catch { // No replay after an ambiguous write; reconnect on the next request.
   Dispose();throw;
  }
 }
 public void Dispose() { ClearEndpoint();var old=enumerator;enumerator=null;Release(old); }
 internal static void SelfTest() {
  foreach(int start in new int[]{0,1,5,49,50,95,99,100})
   foreach(int delta in new int[]{-10,-5,-2,-1,1,2,5,10}) {
    float next=NextVolume(start/100f,delta);
    int got=(int)Math.Round(next*100.0);
    if(got!=Math.Max(0,Math.Min(100,start+delta)))throw new Exception("Audio step mismatch");
   }
  float value=0.5f;
  for(int i=0;i<50;i++)value=NextVolume(value,1);
  if(value!=1f)throw new Exception("Audio upper clamp mismatch");
  for(int i=0;i<100;i++)value=NextVolume(value,-1);
  if(value!=0f)throw new Exception("Audio lower clamp mismatch");
  Console.WriteLine("II_AUDIO_PERCENT_OK: 64 boundary/step combinations and 150 sequential increments/decrements, no OS changes");
 }
}

internal static class IIInput {
 [StructLayout(LayoutKind.Sequential)] struct Keyboard {
  public ushort vk, scan;
  public uint flags, time;
  public UIntPtr extra;
 }
 [StructLayout(LayoutKind.Sequential)] struct Mouse {
  public int x, y;
  public uint data, flags, time;
  public UIntPtr extra;
 }
 [StructLayout(LayoutKind.Explicit, Size=40)] struct Input {
  [FieldOffset(0)] public uint type;
  [FieldOffset(8)] public Keyboard keyboard;
  [FieldOffset(8)] public Mouse mouse;
 }
 [DllImport("user32.dll", SetLastError=true)] static extern uint SendInput(uint count, Input[] input, int size);
 [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
 // POP-only cursor target; retain foreground validation immediately before SendInput.
 [StructLayout(LayoutKind.Sequential)] struct Point { public int x,y; }
 [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd,out uint processId);
 [DllImport("user32.dll")] static extern bool GetCursorPos(out Point point);
 [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(Point point);
 [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr hwnd,uint flags);
 [DllImport("user32.dll")] static extern bool IsWindow(IntPtr hwnd);
 [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
 [DllImport("user32.dll")] static extern bool IsWindowEnabled(IntPtr hwnd);
 [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hwnd);
 [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr hwnd);
 [DllImport("user32.dll")] static extern IntPtr GetShellWindow();
 [DllImport("user32.dll")] static extern IntPtr GetDesktopWindow();
 static string WindowTicket(IntPtr hwnd) {
  if(hwnd==IntPtr.Zero||!IsWindow(hwnd))return "0";
  uint pid,tid=GetWindowThreadProcessId(hwnd,out pid);
  if(pid==0||tid==0)return "0";
  return unchecked((ulong)hwnd.ToInt64()).ToString(CultureInfo.InvariantCulture)+":"+pid.ToString(CultureInfo.InvariantCulture)+":"+tid.ToString(CultureInfo.InvariantCulture);
 }
 static string ForegroundTicket(bool validate) {
  return validate?"1:2:3":WindowTicket(GetForegroundWindow());
 }
 static string CursorTicket(bool validate) {
  if(validate)return "4:5:6";
  Point point;if(!GetCursorPos(out point))return "0";
  IntPtr hwnd=GetAncestor(WindowFromPoint(point),2);
  if(hwnd==IntPtr.Zero||hwnd==GetShellWindow()||hwnd==GetDesktopWindow()||!IsWindowVisible(hwnd)||!IsWindowEnabled(hwnd)||IsIconic(hwnd))return "0";
  return WindowTicket(hwnd);
 }
 static IntPtr TicketWindow(string target) {
  ulong value;string[] parts=target.Split(':');
  if(parts.Length!=3||!UInt64.TryParse(parts[0],NumberStyles.None,CultureInfo.InvariantCulture,out value)||value==0)return IntPtr.Zero;
  IntPtr hwnd=new IntPtr(unchecked((long)value));
  return WindowTicket(hwnd)==target?hwnd:IntPtr.Zero;
 }
 static bool ActivateTicket(string target,string original,bool validate) {
  if(validate)return target=="4:5:6"&&original=="1:2:3";
  if(ForegroundTicket(false)!=original)return false;
  IntPtr hwnd=TicketWindow(target);
  if(hwnd==IntPtr.Zero||!IsWindowVisible(hwnd)||!IsWindowEnabled(hwnd)||IsIconic(hwnd))return false;
  if(target==original)return true;
  if(!SetForegroundWindow(hwnd))return false;
  for(int i=0;i<20;i++){if(ForegroundTicket(false)==target&&TicketWindow(target)!=IntPtr.Zero)return true;System.Threading.Thread.Sleep(10);}
  return false;
 }
 // Read-only POP context lookup; the same foreground ticket must hold before
 // and after the process query. No process is opened with write permissions.
 [DllImport("kernel32.dll",SetLastError=true)] static extern IntPtr OpenProcess(uint access,bool inherit,uint pid);
 [DllImport("kernel32.dll",SetLastError=true,CharSet=CharSet.Unicode,ExactSpelling=true)] static extern bool QueryFullProcessImageNameW(IntPtr process,uint flags,StringBuilder name,ref uint size);
 [DllImport("kernel32.dll",SetLastError=true)] static extern bool CloseHandle(IntPtr handle);
 static string ForegroundImage(string target,bool validate,bool cursor=false) {
  if(target=="0"||(cursor?(validate?target!="4:5:6":TicketWindow(target)==IntPtr.Zero):target!=ForegroundTicket(validate)))return "0";
  if(validate)return Convert.ToBase64String(Encoding.Unicode.GetBytes(@"C:\CI\한글.exe"));
  uint pid;
  if(!UInt32.TryParse(target.Split(':')[1],NumberStyles.None,CultureInfo.InvariantCulture,out pid))return "0";
  IntPtr process=OpenProcess(0x1000,false,pid);
  if(process==IntPtr.Zero)return "0";
  try {
   var image=new StringBuilder(32768);uint size=(uint)image.Capacity;
   if(!QueryFullProcessImageNameW(process,0,image,ref size)||size==0||(cursor?TicketWindow(target)==IntPtr.Zero:target!=ForegroundTicket(false)))return "0";
   return Convert.ToBase64String(Encoding.Unicode.GetBytes(image.ToString()));
  } finally {CloseHandle(process);}
 }
 static int Num(string value) { return int.Parse(value, NumberStyles.AllowLeadingSign, CultureInfo.InvariantCulture); }
 static Input[] Parse(string line) {
  string[] parts=line.Split('|');
  if(parts.Length!=2) throw new FormatException();
  if(parts[0]=="W") {
   string[] values=parts[1].Split(',');
   if(values.Length!=2) throw new FormatException();
   int flag=Num(values[0]), delta=Num(values[1]);
   if((flag!=0x800&&flag!=0x1000)||delta==0||delta%120!=0||delta< -1200||delta>1200) throw new FormatException();
   Input i=new Input();i.type=0;i.mouse.flags=(uint)flag;i.mouse.data=unchecked((uint)delta);
   return new Input[]{i};
  }
  if(parts[0]!="K") throw new FormatException();
  string[] rows=parts[1].Split(';');
  if(rows.Length==0||rows.Length>4098) throw new FormatException();
  Input[] result=new Input[rows.Length];
  for(int n=0;n<rows.Length;n++) {
   string[] v=rows[n].Split(',');
   if(v.Length!=3) throw new FormatException();
   int vk=Num(v[0]),scan=Num(v[1]),flags=Num(v[2]);
   if(vk<0||vk>254||scan<0||scan>65535||flags<0||flags>7||
     ((flags&4)!=0?(vk!=0||(flags&1)!=0):vk==0)) throw new FormatException();
   result[n].type=1;result[n].keyboard.vk=(ushort)vk;
   result[n].keyboard.scan=(ushort)scan;result[n].keyboard.flags=(uint)flags;
  }
  return result;
 }
 static bool Execute(Input[] input) {
  var alreadyDown=new HashSet<ushort>();
  foreach(Input item in input) if(item.type==1&&item.keyboard.vk!=0&&(GetAsyncKeyState(item.keyboard.vk)&0x8000)!=0) alreadyDown.Add(item.keyboard.vk);
  uint sent=SendInput((uint)input.Length,input,40);
  if(sent==(uint)input.Length)return true;
  // A partial insertion must not leave our inserted keys held down. Do not replay.
  var down=new Dictionary<int,Input>();
  for(int n=0;n<(int)sent;n++) {
   Input i=input[n];if(i.type!=1)continue;
   int id=(i.keyboard.flags&4)!=0?65536+i.keyboard.scan:i.keyboard.vk;
   if((i.keyboard.flags&2)!=0)down.Remove(id);
   else if(!alreadyDown.Contains(i.keyboard.vk)){i.keyboard.flags|=2;down[id]=i;}
  }
  if(down.Count>0) {var releases=new List<Input>(down.Values);releases.Reverse();SendInput((uint)releases.Count,releases.ToArray(),40);}
  return false;
 }
 [MTAThread]
 static int Main(string[] args) {
  if(IntPtr.Size!=8||Marshal.SizeOf(typeof(Input))!=40)return 2;
  if(args.Length==1&&args[0]=="--audio-self-test"){IIAudio.SelfTest();return 0;}
  bool validate=args.Length==1&&args[0]=="--validate";
  if(args.Length!=0&&!validate)return 2;
  using(var audio=new IIAudio()) {
  Console.WriteLine("READY");
  string line;
  while((line=Console.ReadLine())!=null) {
   try {
    if(line=="P"){Console.WriteLine("OK");continue;}
    if(line=="F"){Console.WriteLine("F|"+ForegroundTicket(validate));continue;}
    if(line=="C"){Console.WriteLine("F|"+CursorTicket(validate));continue;}
    if(line.StartsWith("I|",StringComparison.Ordinal)){Console.WriteLine("I|"+ForegroundImage(line.Substring(2),validate));continue;}
    if(line.StartsWith("J|",StringComparison.Ordinal)){Console.WriteLine("I|"+ForegroundImage(line.Substring(2),validate,true));continue;}
    if(line.StartsWith("T|",StringComparison.Ordinal)){
     string[] request=line.Split('|');if(request.Length!=3)throw new FormatException();
     Console.WriteLine(ActivateTicket(request[1],request[2],validate)?"OK":"ERR");continue;
    }
    if(line.StartsWith("G|",StringComparison.Ordinal)) {
     int split=line.IndexOf('|',2);
     if(split<0)throw new FormatException();
     string target=line.Substring(2,split-2),wire=line.Substring(split+1);
     if(!wire.StartsWith("K|",StringComparison.Ordinal)||target=="0")throw new FormatException();
     Input[] keys=Parse(wire);
     Console.WriteLine(target==ForegroundTicket(validate)&&(validate||Execute(keys))?"OK":"ERR");continue;
    }
    if(line.StartsWith("A|",StringComparison.Ordinal)) {
     int delta=IIAudio.ParseDelta(line);if(!validate)audio.Run(delta);Console.WriteLine("OK");continue;
    }
    Input[] input=Parse(line);
    Console.WriteLine(validate||Execute(input)?"OK":"ERR");
   } catch(Exception) {Console.WriteLine("ERR");}
  }
  }
  return 0;
 }
}
