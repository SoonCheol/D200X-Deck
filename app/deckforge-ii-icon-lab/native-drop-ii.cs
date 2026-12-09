// DeckForge II Windows OLE target. Public Win32/COM ABI; no legacy build inputs.
// References: Microsoft Learn RegisterDragDrop, IDropTarget, Shell dragdrop,
// SHCreateShellItemArrayFromDataObject, System.AppUserModel.ID, DragQueryFileW.
using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using OleData = System.Runtime.InteropServices.ComTypes.IDataObject;

namespace DeckForgeII.Drop {
  [StructLayout(LayoutKind.Sequential)]
  public struct ScreenPoint { public int X,Y; }
  [ComVisible(true), Guid("00000122-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  public interface IOleTarget {
    [PreserveSig] int DragEnter([MarshalAs(UnmanagedType.Interface)] OleData data,uint keys,ScreenPoint point,ref uint effect);
    [PreserveSig] int DragOver(uint keys,ScreenPoint point,ref uint effect);
    [PreserveSig] int DragLeave();
    [PreserveSig] int Drop([MarshalAs(UnmanagedType.Interface)] OleData data,uint keys,ScreenPoint point,ref uint effect);
  }
  [ComImport, Guid("43826D1E-E718-42EE-BC55-A1E261C37BFE"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface ShellItem {
    [PreserveSig] int BindToHandler(IntPtr ctx,ref Guid handler,ref Guid iid,out IntPtr result);
    [PreserveSig] int GetParent(out ShellItem item);
    [PreserveSig] int GetDisplayName(uint sigdn,out IntPtr text);
    [PreserveSig] int GetAttributes(uint mask,out uint attrs);
    [PreserveSig] int Compare(ShellItem other,uint hint,out int order);
  }
  [ComImport, Guid("B63EA76D-1F85-456F-A19C-48159EFA858B"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface ShellArray {
    [PreserveSig] int BindToHandler(IntPtr ctx,ref Guid handler,ref Guid iid,out IntPtr result);
    [PreserveSig] int GetPropertyStore(uint flags,ref Guid iid,out IntPtr result);
    [PreserveSig] int GetPropertyDescriptionList(ref PropertyKey key,ref Guid iid,out IntPtr result);
    [PreserveSig] int GetAttributes(uint flags,uint mask,out uint attrs);
    [PreserveSig] int GetCount(out uint count);
    [PreserveSig] int GetItemAt(uint index,out ShellItem item);
    [PreserveSig] int EnumItems(out IntPtr result);
  }
  [StructLayout(LayoutKind.Sequential,Pack=4)]
  struct PropertyKey { public Guid Format; public uint Id; }
  [StructLayout(LayoutKind.Explicit,Size=24)]
  struct Variant {
    [FieldOffset(0)] public ushort Type;
    [FieldOffset(8)] public IntPtr Value;
  }
  [ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface PropertyStore {
    [PreserveSig] int GetCount(out uint count);
    [PreserveSig] int GetAt(uint index,out PropertyKey key);
    [PreserveSig] int GetValue(ref PropertyKey key,out Variant value);
    [PreserveSig] int SetValue(ref PropertyKey key,ref Variant value);
    [PreserveSig] int Commit();
  }
  static class Win {
    [DllImport("ole32.dll")] internal static extern int OleInitialize(IntPtr reserved);
    [DllImport("ole32.dll")] internal static extern void OleUninitialize();
    [DllImport("ole32.dll")] internal static extern int RegisterDragDrop(IntPtr hwnd,IOleTarget target);
    [DllImport("ole32.dll")] internal static extern int RevokeDragDrop(IntPtr hwnd);
    [DllImport("ole32.dll")] internal static extern void ReleaseStgMedium(ref STGMEDIUM medium);
    [DllImport("ole32.dll")] internal static extern int PropVariantClear(ref Variant value);
    [DllImport("shell32.dll")] internal static extern int SHCreateShellItemArrayFromDataObject(OleData data,ref Guid iid,out ShellArray array);
    [DllImport("shell32.dll",CharSet=CharSet.Unicode,ExactSpelling=true)] internal static extern int SHCreateItemFromParsingName(string path,IntPtr ctx,ref Guid iid,out ShellItem item);
    [DllImport("shell32.dll")] internal static extern int SHGetIDListFromObject([MarshalAs(UnmanagedType.IUnknown)] object item,out IntPtr pidl);
    [DllImport("shell32.dll")] internal static extern int SHGetPropertyStoreFromIDList(IntPtr pidl,uint flags,ref Guid iid,out PropertyStore store);
    [DllImport("shell32.dll",ExactSpelling=true)] internal static extern int SHGetKnownFolderPath(ref Guid id,uint flags,IntPtr token,out IntPtr value);
    [DllImport("shell32.dll",CharSet=CharSet.Unicode,ExactSpelling=true)] internal static extern uint DragQueryFileW(IntPtr h,uint index,StringBuilder text,uint length);
    [DllImport("user32.dll",CharSet=CharSet.Unicode,ExactSpelling=true)] internal static extern int GetClipboardFormatNameW(uint format,StringBuilder text,int length);
    [DllImport("user32.dll")] internal static extern bool SetProcessDpiAwarenessContext(IntPtr context);
    [DllImport("user32.dll")] internal static extern bool SetProcessDPIAware();
    [DllImport("user32.dll",EntryPoint="SetWindowLongPtrW")] internal static extern IntPtr SetWindowLongPtr(IntPtr hwnd,int index,IntPtr value);
    [DllImport("user32.dll")] internal static extern bool SetWindowPos(IntPtr hwnd,IntPtr after,int x,int y,int w,int h,uint flags);
    [DllImport("user32.dll")] internal static extern bool IsWindow(IntPtr hwnd);
    [DllImport("user32.dll")] internal static extern bool IsWindowVisible(IntPtr hwnd);
    [DllImport("user32.dll")] internal static extern bool GetCursorPos(out ScreenPoint point);
    [DllImport("user32.dll")] internal static extern short GetAsyncKeyState(int key);
    internal static void Release(object value) {
      if(value!=null && Marshal.IsComObject(value)) Marshal.ReleaseComObject(value);
    }
  }
  sealed class Candidate {
    public string kind {get;set;} public string value {get;set;} public string name {get;set;}
  }
  static class ShellRead {
    static string Display(ShellItem item,uint mode) {
      IntPtr text=IntPtr.Zero;
      try { return item.GetDisplayName(mode,out text)>=0 && text!=IntPtr.Zero ? Marshal.PtrToStringUni(text):null; }
      finally { if(text!=IntPtr.Zero) Marshal.FreeCoTaskMem(text); }
    }
    static string ApplicationId(ShellItem item) {
      IntPtr pidl=IntPtr.Zero; PropertyStore store=null; Variant value=new Variant();
      try {
        Guid iid=typeof(PropertyStore).GUID;
        if(Win.SHGetIDListFromObject(item,out pidl)<0 || pidl==IntPtr.Zero) return null;
        if(Win.SHGetPropertyStoreFromIDList(pidl,0,ref iid,out store)<0 || store==null) return null;
        var key=new PropertyKey {Format=new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3"),Id=5};
        if(store.GetValue(ref key,out value)<0 || value.Value==IntPtr.Zero) return null;
        if(value.Type==31) return Marshal.PtrToStringUni(value.Value);
        return value.Type==8 ? Marshal.PtrToStringBSTR(value.Value):null;
      } finally {
        Win.PropVariantClear(ref value);
        Win.Release(store);
        if(pidl!=IntPtr.Zero) Marshal.FreeCoTaskMem(pidl);
      }
    }
    internal static string KnownPath(string input) {
      if(String.IsNullOrEmpty(input)||input.Length>4096) return null;
      int split=input.IndexOf('\\'); Guid id;
      if(split!=38 || input[0]!='{' || input[37]!='}' || !Guid.TryParse(input.Substring(0,split),out id)) return null;
      string relative=input.Substring(split+1);
      foreach(string part in relative.Split('\\')) {
        if(part.Length==0 || part=="." || part==".." || part.EndsWith(".") || part.EndsWith(" ") ||
           Regex.IsMatch(part,"[\\x00-\\x1f\\x7f/:*?\"<>|]")) return null;
      }
      IntPtr root=IntPtr.Zero;
      try {
        if(Win.SHGetKnownFolderPath(ref id,0,IntPtr.Zero,out root)<0 || root==IntPtr.Zero) return null;
        string folder=Marshal.PtrToStringUni(root);
        return !String.IsNullOrEmpty(folder)&&Path.IsPathRooted(folder) ? Path.Combine(folder,relative):null;
      } finally { if(root!=IntPtr.Zero) Marshal.FreeCoTaskMem(root); }
    }
    internal static Candidate Resolve(string file,string parsing,string appId,string hdrop,string name) {
      foreach(string input in new[]{file,parsing,appId,hdrop}) {
        if(String.IsNullOrEmpty(input)||input.Length>4096) continue;
        string path=input[0]=='{'?KnownPath(input):input;
        if(path!=null && (Regex.IsMatch(path,@"^[A-Za-z]:\\") || path.StartsWith(@"\\",StringComparison.Ordinal)) &&
           (File.Exists(path)||Directory.Exists(path))) return new Candidate {kind="path",value=path,name=name};
      }
      if(String.IsNullOrWhiteSpace(appId)&&!String.IsNullOrEmpty(parsing)) {
        const string prefix=@"shell:AppsFolder\";
        if(parsing.StartsWith(prefix,StringComparison.OrdinalIgnoreCase)) appId=parsing.Substring(prefix.Length);
        else if(Regex.IsMatch(parsing,@"^[A-Za-z0-9._-]+![A-Za-z0-9._-]+$")) appId=parsing;
      }
      if(!String.IsNullOrWhiteSpace(appId)&&appId.Length<=512 && appId!="." && appId!=".." &&
         !appId.StartsWith("{") && !Regex.IsMatch(appId,"[\\x00-\\x1f\\x7f\\\\/:\"]"))
        return new Candidate {kind="appid",value=appId,name=name};
      return null;
    }
    internal static List<object> Formats(OleData data) {
      var result=new List<object>(); IEnumFORMATETC e=null;
      try {
        e=data.EnumFormatEtc(DATADIR.DATADIR_GET);
        if(e==null) return result;
        var f=new FORMATETC[1];var fetched=new int[1];
        while(result.Count<128 && e.Next(1,f,fetched)==0 && fetched[0]==1) {
          try {
            uint id=unchecked((ushort)f[0].cfFormat);var text=new StringBuilder(256);
            string label=Win.GetClipboardFormatNameW(id,text,text.Capacity)>0?text.ToString():id==15?"CF_HDROP":"standard";
            result.Add(new {id=id,name=label,tymed=f[0].tymed.ToString(),aspect=f[0].dwAspect.ToString(),index=f[0].lindex});
          } finally { if(f[0].ptd!=IntPtr.Zero) Marshal.FreeCoTaskMem(f[0].ptd); }
        }
      } finally { Win.Release(e); }
      return result;
    }
    static string FileDrop(OleData data,out uint count) {
      count=0;
      var f=new FORMATETC {cfFormat=15,dwAspect=DVASPECT.DVASPECT_CONTENT,lindex=-1,tymed=TYMED.TYMED_HGLOBAL};
      if(data.QueryGetData(ref f)!=0) return null;
      STGMEDIUM medium;data.GetData(ref f,out medium);
      try {
        if(medium.tymed!=TYMED.TYMED_HGLOBAL||medium.unionmember==IntPtr.Zero) return null;
        count=Win.DragQueryFileW(medium.unionmember,UInt32.MaxValue,null,0);
        if(count!=1) return null;
        uint length=Win.DragQueryFileW(medium.unionmember,0,null,0);
        if(length==0||length>32767) return null;
        var path=new StringBuilder((int)length+1);
        return Win.DragQueryFileW(medium.unionmember,0,path,(uint)path.Capacity)>0?path.ToString():null;
      } finally { Win.ReleaseStgMedium(ref medium); }
    }
    internal static Candidate Read(OleData data) {
      string file=null,parsing=null,appId=null,name=null,hdrop=null;uint shellCount=0,fileCount=0;
      ShellArray array=null;ShellItem item=null;
      try {
        Guid iid=typeof(ShellArray).GUID;
        if(Win.SHCreateShellItemArrayFromDataObject(data,ref iid,out array)>=0 && array!=null) {
          Marshal.ThrowExceptionForHR(array.GetCount(out shellCount));
          if(shellCount==1) {
            Marshal.ThrowExceptionForHR(array.GetItemAt(0,out item));
            if(item!=null) {
              file=Display(item,0x80058000);parsing=Display(item,0x80028000);name=Display(item,0);
              try {appId=ApplicationId(item);}catch(COMException){}
            }
          }
        }
      } catch(COMException){} finally {Win.Release(item);Win.Release(array);}
      try {hdrop=FileDrop(data,out fileCount);}catch(COMException){}
      if(shellCount>1||fileCount>1)return null;
      return Resolve(file,parsing,appId,hdrop,name);
    }
    // Self-test only: Shell can expand an existing 8.3 TEMP path.
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode,ExactSpelling=true,SetLastError=true)]
    static extern uint GetLongPathNameW(string input,StringBuilder output,uint size);
    static string TestPath(string path) {
      if(String.IsNullOrEmpty(path)||(!File.Exists(path)&&!Directory.Exists(path)))
        throw new Exception("Self-test path missing: "+(path??"<null>"));
      var buffer=new StringBuilder(32768);
      uint size=GetLongPathNameW(path,buffer,(uint)buffer.Capacity);
      if(size==0||size>=(uint)buffer.Capacity)
        throw new Exception("Self-test path expansion failed: "+path+" Win32="+Marshal.GetLastWin32Error());
      return buffer.ToString();
    }
    static void AssertTestPath(string expected,string actual,string stage) {
      if(!String.Equals(TestPath(expected),TestPath(actual),StringComparison.OrdinalIgnoreCase))
        throw new Exception(stage+": expected="+expected+" actual="+actual);
    }
    internal static void SelfTest() {
      if(IntPtr.Size!=8||Marshal.SizeOf(typeof(Variant))!=24||Marshal.SizeOf(typeof(PropertyKey))!=20)throw new Exception("Native ABI mismatch");
      string file=typeof(ShellRead).Assembly.Location,folder=Path.GetDirectoryName(file);
      foreach(string path in new[]{file,folder}) {
        ShellItem item=null;
        try {
          Guid iid=typeof(ShellItem).GUID;
          Marshal.ThrowExceptionForHR(Win.SHCreateItemFromParsingName(path,IntPtr.Zero,ref iid,out item));
          AssertTestPath(path,Display(item,0x80058000),"Shell item extraction");
        } finally {Win.Release(item);}
      }
      var synthetic=new DataObject(DataFormats.FileDrop,new[]{file});
      Candidate c=Read((OleData)synthetic);
      if(c==null||c.kind!="path")throw new Exception("CF_HDROP candidate extraction");
      AssertTestPath(file,c.value,"CF_HDROP path extraction");
      if(Read((OleData)new DataObject(DataFormats.FileDrop,new[]{file,folder}))!=null)throw new Exception("Multiple item accepted");
      string ordinary=Path.GetTempFileName();
      try {if(Resolve(ordinary,null,null,null,null)==null)throw new Exception("Ordinary file rejected");}
      finally {File.Delete(ordinary);}
      if(Resolve(folder,null,null,null,null)==null ||
         Resolve(null,@"shell:AppsFolder\Microsoft.WindowsCalculator_8wekyb3d8bbwe!App",null,null,null)==null ||
         Resolve(null,null,"net.cozic.joplin-desktop",null,null)==null ||
         Resolve(null,null,@"C:\missing.exe",null,null)!=null ||
         KnownPath(@"{6D809377-6AF0-444B-8957-A3773F02200E}\..\app.exe")!=null) throw new Exception("Candidate normalization");
      string expected=Environment.GetEnvironmentVariable("ProgramW6432")??Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
      if(!String.Equals(KnownPath(@"{6D809377-6AF0-444B-8957-A3773F02200E}\DeckForge-test.exe"),Path.Combine(expected,"DeckForge-test.exe"),StringComparison.OrdinalIgnoreCase))throw new Exception("Known folder resolution");
    }
  }
  public sealed class Slot {
    public int index {get;set;} public int x {get;set;} public int y {get;set;}
    public int width {get;set;} public int height {get;set;}
    internal Rectangle Area {get{return new Rectangle(x,y,width,height);}}
  }
  public sealed class Request {
    public string type {get;set;} public string id {get;set;} public string owner {get;set;}
    public Slot[] rects {get;set;} public bool virtualSource {get;set;}
  }
  [ComVisible(true),ClassInterface(ClassInterfaceType.None)]
  public sealed class DropTarget : IOleTarget {
    readonly DropWindow window;
    internal DropTarget(DropWindow value){window=value;}
    static uint Effect(uint allowed){return (allowed&4)!=0?4u:(allowed&1)!=0?1u:0u;}
    public int DragEnter(OleData data,uint keys,ScreenPoint point,ref uint effect){window.EnterDrag();effect=Effect(effect);return 0;}
    public int DragOver(uint keys,ScreenPoint point,ref uint effect){effect=Effect(effect);return 0;}
    public int DragLeave(){window.LeaveDrag();return 0;}
    public int Drop(OleData data,uint keys,ScreenPoint point,ref uint effect){uint allowed=effect;effect=0;if(window.Receive(data,point))effect=Effect(allowed);return 0;}
  }
  sealed class DropWindow : Form {
    readonly DropTarget target;readonly System.Windows.Forms.Timer timer;
    readonly JavaScriptSerializer json=new JavaScriptSerializer {MaxJsonLength=1024*1024};
    IntPtr registered;string active;Slot[] slots;
    internal DropWindow(){
      target=new DropTarget(this);timer=new System.Windows.Forms.Timer();
      timer.Tick+=delegate{Finish("end",null,"handoff-timeout");};
      FormBorderStyle=FormBorderStyle.None;ShowInTaskbar=false;StartPosition=FormStartPosition.Manual;
      BackColor=Color.White;Opacity=0.08;AutoScaleMode=AutoScaleMode.None;
    }
    protected override bool ShowWithoutActivation {get{return true;}}
    protected override CreateParams CreateParams {get{var p=base.CreateParams;p.ExStyle|=0x08000000|0x80;return p;}}
    protected override void OnHandleCreated(EventArgs e){base.OnHandleCreated(e);Marshal.ThrowExceptionForHR(Win.RegisterDragDrop(Handle,target));registered=Handle;}
    protected override void OnHandleDestroyed(EventArgs e){if(registered!=IntPtr.Zero){Win.RevokeDragDrop(registered);registered=IntPtr.Zero;}base.OnHandleDestroyed(e);}
    internal void Emit(object message){Console.WriteLine(json.Serialize(message));Console.Out.Flush();}
    void Reject(Request request,string reason){Emit(new {type="end",id=request.id,reason=reason});}
    internal void Start(Request request){
      if(active!=null)Finish("end",null,null);
      if(String.IsNullOrEmpty(request.id)||request.rects==null||request.rects.Length<1||request.rects.Length>13){Reject(request,"invalid-slots");return;}
      long ownerValue;
      if(!Int64.TryParse(request.owner,out ownerValue)){Reject(request,"invalid-owner");return;}
      IntPtr owner=new IntPtr(ownerValue);
      if(!Win.IsWindow(owner)||!Win.IsWindowVisible(owner)){Reject(request,"owner-hidden");return;}
      Rectangle area=Rectangle.Empty;var seen=new HashSet<int>();
      foreach(Slot s in request.rects){
        if(s==null||s.index<0||s.index>=13||!seen.Add(s.index)||s.width<1||s.height<1||s.width>4096||s.height>4096){Reject(request,"invalid-slots");return;}
        area=area.IsEmpty?s.Area:Rectangle.Union(area,s.Area);
      }
      ScreenPoint cursor;
      if(!Win.GetCursorPos(out cursor)||!area.Contains(cursor.X,cursor.Y)||
         ((Win.GetAsyncKeyState(1)&0x8000)==0&&(Win.GetAsyncKeyState(2)&0x8000)==0)){
        Reject(request,"pointer-outside-or-button-up");return;
      }
      active=request.id;slots=request.rects;
      Win.SetWindowLongPtr(Handle,-8,owner);Bounds=area;
      timer.Interval=request.virtualSource?2500:1200;timer.Start();Show();
      if(!Win.SetWindowPos(Handle,request.virtualSource?new IntPtr(-1):IntPtr.Zero,area.X,area.Y,area.Width,area.Height,0x0010|0x0040)){
        Finish("end",null,"set-window-pos-failed");return;
      }
      Emit(new {type="shown",id=active,detail=new {virtualSource=request.virtualSource,x=area.X,y=area.Y,width=area.Width,height=area.Height}});
    }
    internal void EnterDrag(){timer.Stop();if(active!=null)Emit(new {type="entered",id=active});}
    internal void LeaveDrag(){string id=active;if(id!=null)BeginInvoke((Action)delegate{if(active==id)Finish("end",null,null);});}
    internal bool Receive(OleData data,ScreenPoint point){
      string id=active;if(id==null)return false;
      int index=-1;foreach(Slot s in slots)if(s.Area.Contains(point.X,point.Y)){index=s.index;break;}
      Candidate candidate=null;string error=null;object formats=null;
      if(index>=0){
        try{formats=ShellRead.Formats(data);}catch(Exception){}
        try{candidate=ShellRead.Read(data);}catch(Exception ex){error=ex.Message;}
      }
      int selected=index;Candidate value=candidate;string failure=error;
      BeginInvoke((Action)delegate{if(active==id)Finish(selected<0?"end":"result",new {index=selected,candidate=value,error=failure,formats=formats},null);});
      return index>=0&&candidate!=null;
    }
    internal void Cancel(string id){if(active!=null&&(id==null||id==active))Finish("end",null,null);}
    void Finish(string type,object result,string reason){
      timer.Stop();string id=active;active=null;slots=null;Hide();
      if(IsHandleCreated)Win.SetWindowPos(Handle,new IntPtr(-2),0,0,0,0,0x0010|0x0001|0x0002);
      if(id!=null)Emit(new {type=type,id=id,result=result,reason=reason});
    }
    protected override void Dispose(bool disposing){if(disposing){if(active!=null)Finish("end",null,null);timer.Dispose();}base.Dispose(disposing);}
  }
  static class Program {
    [STAThread]
    static int Main(string[] args){
      try{if(!Win.SetProcessDpiAwarenessContext(new IntPtr(-4)))Win.SetProcessDPIAware();}catch(EntryPointNotFoundException){Win.SetProcessDPIAware();}
      int hr=Win.OleInitialize(IntPtr.Zero);if(hr<0)return 2;
      try{
        if(args.Length==1&&args[0]=="--self-test"){ShellRead.SelfTest();Console.WriteLine("II_NATIVE_DROP_SELFTEST_OK");return 0;}
        Console.InputEncoding=new UTF8Encoding(false);Console.OutputEncoding=new UTF8Encoding(false);
        Application.EnableVisualStyles();Application.SetCompatibleTextRenderingDefault(false);
        using(var window=new DropWindow()){
          IntPtr handle=window.Handle;
          var worker=new Thread(delegate(){
            var parser=new JavaScriptSerializer {MaxJsonLength=1024*1024};
            try{
              string line;
              while((line=Console.ReadLine())!=null){
                if(line.Length>32768)continue;
                Request request;try{request=parser.Deserialize<Request>(line);}catch{continue;}
                if(request==null)continue;
                window.BeginInvoke((Action)delegate{
                  try{
                    switch(request.type){
                      case "show":window.Start(request);break;
                      case "hide":window.Cancel(request.id);break;
                      case "quit":window.Cancel(null);Application.ExitThread();break;
                    }
                  }catch(Exception ex){window.Emit(new {type="error",id=request.id,error=ex.Message});window.Cancel(null);}
                });
                if(request.type=="quit")return;
              }
            }catch{}
            try{window.BeginInvoke((Action)delegate{window.Cancel(null);Application.ExitThread();});}catch{}
          }){IsBackground=true};
          worker.Start();window.Emit(new {type="ready"});Application.Run();
        }
        return 0;
      }catch(Exception ex){Console.Error.WriteLine(ex);return 1;}
      finally{Win.OleUninitialize();}
    }
  }
}
