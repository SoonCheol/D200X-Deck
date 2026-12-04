using System;
using System.IO;
using System.Text;
using System.Diagnostics;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Threading;
using Microsoft.Win32.SafeHandles;

internal static class ProgramControl {
    const uint Query=0x1000, Synchronize=0x00100000, Terminate=1, Alive=258, CloseMessage=0x0010;
    [DllImport("kernel32.dll",SetLastError=true)] static extern IntPtr OpenProcess(uint access,bool inherit,int pid);
    [DllImport("kernel32.dll",SetLastError=true,CharSet=CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr process,uint flags,StringBuilder name,ref int size);
    [DllImport("kernel32.dll",SetLastError=true)] static extern bool CloseHandle(IntPtr handle);
    [DllImport("kernel32.dll",SetLastError=true)] static extern uint WaitForSingleObject(IntPtr handle,uint milliseconds);
    [DllImport("kernel32.dll",SetLastError=true)] static extern bool TerminateProcess(IntPtr handle,uint code);
    delegate bool WindowVisitor(IntPtr hwnd,IntPtr state);
    [DllImport("user32.dll",SetLastError=true)] static extern bool EnumWindows(WindowVisitor visitor,IntPtr state);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd,out uint pid);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool ShowWindowAsync(IntPtr hwnd,int command);
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr hwnd);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll",SetLastError=true)] static extern bool PostMessage(IntPtr hwnd,uint msg,IntPtr w,IntPtr l);
    [DllImport("user32.dll")] static extern bool IsWindow(IntPtr hwnd);
    [DllImport("user32.dll",EntryPoint="GetWindowLongPtrW")] static extern IntPtr GetWindowLongPtr(IntPtr hwnd,int index);
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr hwnd,uint attr,out int value,int size);
    [DllImport("user32.dll",SetLastError=true)] static extern bool AttachThreadInput(uint a,uint b,bool attach);
    [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
    [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr hwnd,IntPtr after,int x,int y,int cx,int cy,uint flags);
    [DllImport("user32.dll")] static extern IntPtr SetActiveWindow(IntPtr hwnd);
    [StructLayout(LayoutKind.Sequential)] struct Message { public IntPtr hwnd;public uint message;public UIntPtr wParam;public IntPtr lParam;public uint time;public int x,y;public uint privateData; }
    [DllImport("user32.dll")] static extern bool PeekMessage(out Message msg,IntPtr hwnd,uint min,uint max,uint remove);
    [DllImport("user32.dll")] static extern IntPtr SendMessageTimeoutW(IntPtr hwnd,uint msg,UIntPtr w,IntPtr l,uint flags,uint timeout,out UIntPtr result);
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode,ExactSpelling=true)] static extern int GetPackageFamilyName(IntPtr process,ref uint size,StringBuilder text);
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode,ExactSpelling=true)] static extern int GetApplicationUserModelId(IntPtr process,ref uint size,StringBuilder text);
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)] static extern SafeFileHandle CreateFile(string file,uint access,uint share,IntPtr security,uint disposition,uint flags,IntPtr template);
    [DllImport("kernel32.dll",SetLastError=true)] static extern bool DeviceIoControl(SafeFileHandle file,uint code,IntPtr input,uint inputSize,byte[] output,uint outputSize,out uint written,IntPtr overlapped);
    const string NotepadFamily="Microsoft.WindowsNotepad_8wekyb3d8bbwe",NotepadId=NotepadFamily+"!App";
    sealed class Target {
        public string File,Family,AppId,AliasImage;
        public bool SystemNotepad;
        public bool IsPackage {get{return !String.IsNullOrEmpty(AppId);}}
        public bool Candidate(string name){
            return String.Equals(name,Path.GetFileNameWithoutExtension(File),StringComparison.OrdinalIgnoreCase)||
              (!String.IsNullOrEmpty(AliasImage)&&String.Equals(name,Path.GetFileNameWithoutExtension(AliasImage),StringComparison.OrdinalIgnoreCase));
        }
        public bool Matches(string image,string family,string appId){
            if(SamePath(image,File))return true;
            if(!IsPackage||!String.Equals(Family,family,StringComparison.OrdinalIgnoreCase)||!String.Equals(AppId,appId,StringComparison.OrdinalIgnoreCase))return false;
            if(SystemNotepad)return String.Equals(Path.GetFileName(image),"notepad.exe",StringComparison.OrdinalIgnoreCase);
            return !String.IsNullOrEmpty(AliasImage)&&SamePath(image,AliasImage);
        }
    }
    static bool Under(string file,string root){
        return !String.IsNullOrEmpty(root)&&Path.GetFullPath(file).StartsWith(Path.GetFullPath(root).TrimEnd('\\')+"\\",StringComparison.OrdinalIgnoreCase);
    }
    static Target ParseAlias(string file,byte[] data,uint written){
        // Accept only the known APPEXECLINK v3 layout. Do not guess unknown layouts.
        if(written<14||written>data.Length||BitConverter.ToUInt32(data,0)!=0x8000001b||BitConverter.ToUInt32(data,8)!=3)return null;
        int size=BitConverter.ToUInt16(data,4);
        if(size<6||size+8>written||(size-4)%2!=0)return null;
        string[] fields=Encoding.Unicode.GetString(data,12,size-4).Split('\0');
        if(fields.Length<4||String.IsNullOrEmpty(fields[0])||!fields[1].StartsWith(fields[0]+"!",StringComparison.OrdinalIgnoreCase)||fields[1].Length<=fields[0].Length+1||!Path.IsPathRooted(fields[2])||!String.Equals(Path.GetExtension(fields[2]),".exe",StringComparison.OrdinalIgnoreCase))return null;
        // Never control a shared UWP launcher/host by its executable path.
        if(fields[2].StartsWith(Environment.SystemDirectory+"\\",StringComparison.OrdinalIgnoreCase))return null;
        return new Target{File=file,Family=fields[0],AppId=fields[1],AliasImage=Path.GetFullPath(fields[2])};
    }
    static Target ResolveTarget(string file){
        string windows=Environment.GetFolderPath(Environment.SpecialFolder.Windows);
        if(SamePath(file,Path.Combine(windows,"notepad.exe"))||SamePath(file,Path.Combine(windows,"System32","notepad.exe"))||SamePath(file,Path.Combine(windows,"SysWOW64","notepad.exe")))
            return new Target{File=file,Family=NotepadFamily,AppId=NotepadId,SystemNotepad=true};
        string aliasRoot=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Microsoft","WindowsApps");
        if(Under(file,aliasRoot)){
            using(var h=CreateFile(file,0,7,IntPtr.Zero,3,0x00200000,IntPtr.Zero)){
                if(!h.IsInvalid){
                    byte[] data=new byte[16384];uint written;
                    if(DeviceIoControl(h,0x000900a8,IntPtr.Zero,0,data,(uint)data.Length,out written,IntPtr.Zero)){
                        Target alias=ParseAlias(file,data,written);if(alias!=null)return alias;
                    }
                }
            }
            // Unknown aliases must not be matched by name or treated as ordinary EXEs.
            throw new InvalidOperationException("ALIAS_IDENTITY_UNCONFIRMED");
        }
        return new Target{File=file};
    }
    delegate int IdentityQuery(IntPtr process,ref uint size,StringBuilder value);
    static string Identity(IntPtr h,IdentityQuery query){
        uint n=0;if(query(h,ref n,null)!=122||n==0||n>32768)return null;
        var b=new StringBuilder((int)n);return query(h,ref n,b)==0?b.ToString():null;
    }
    static bool Matches(Target target,IntPtr handle,string image){
        if(SamePath(image,target.File))return true;
        return target.IsPackage&&target.Matches(image,Identity(handle,GetPackageFamilyName),Identity(handle,GetApplicationUserModelId));
    }
    sealed class Match : IDisposable {
        public int Pid;
        public IntPtr Handle;
        public bool CanTerminate;
        public void Dispose(){if(Handle!=IntPtr.Zero){CloseHandle(Handle);Handle=IntPtr.Zero;}}
    }
    static bool SamePath(string a,string b){return String.Equals(Path.GetFullPath(a),Path.GetFullPath(b),StringComparison.OrdinalIgnoreCase);}
    static string ReadField(){string line=Console.ReadLine();if(line==null)throw new InvalidDataException("Missing request field");return new UTF8Encoding(false,true).GetString(Convert.FromBase64String(line));}
    static string Image(IntPtr handle){
        int size=32768;StringBuilder name=new StringBuilder(size);
        return QueryFullProcessImageName(handle,0,name,ref size)?name.ToString():null;
    }
    static bool IsAlive(Match m){return WaitForSingleObject(m.Handle,0)==Alive;}
    static List<Match> Find(Target target,int parent,bool force,out bool uncertain){
        var found=new List<Match>();uncertain=false;
        var self=Process.GetCurrentProcess();int own=self.Id;int session=self.SessionId;self.Dispose();
        try{
            foreach(Process p in target.IsPackage?Process.GetProcesses():Process.GetProcessesByName(Path.GetFileNameWithoutExtension(target.File))){
                using(p){
                    try{
                        if(p.Id==parent||p.Id==own||!target.Candidate(p.ProcessName))continue;
                        if(p.SessionId!=session)continue;
                        IntPtr h=OpenProcess(Query|Synchronize|(force?Terminate:0),false,p.Id);
                        bool canTerminate=force&&h!=IntPtr.Zero;
                        if(h==IntPtr.Zero&&force)h=OpenProcess(Query|Synchronize,false,p.Id);
                        if(h==IntPtr.Zero){if(!p.HasExited)uncertain=true;continue;}
                        var match=new Match{Pid=p.Id,Handle=h,CanTerminate=canTerminate};
                        bool kept=false;
                        try{
                            if(!IsAlive(match))continue;
                            string image=Image(h);
                            if(image==null){uncertain=true;continue;}
                            if(Matches(target,h,image)){found.Add(match);kept=true;}
                        }finally{if(!kept)match.Dispose();}
                    }catch(InvalidOperationException){}catch(System.ComponentModel.Win32Exception){uncertain=true;}
                }
            }
            return found;
        }catch{foreach(Match m in found)m.Dispose();throw;}
    }
    static List<IntPtr> WindowsFor(Match m){
        var windows=new List<IntPtr>();
        if(!EnumWindows(delegate(IntPtr hwnd,IntPtr state){
            uint pid;GetWindowThreadProcessId(hwnd,out pid);
            if(pid==(uint)m.Pid&&Eligible(hwnd))windows.Add(hwnd);
            return true;
        },IntPtr.Zero))throw new InvalidOperationException("Window enumeration failed");
        return windows;
    }
    static bool StillOwns(Match m,IntPtr hwnd){
        uint pid;GetWindowThreadProcessId(hwnd,out pid);
        return pid==(uint)m.Pid&&IsAlive(m);
    }
    static bool Eligible(IntPtr hwnd){
        if(hwnd==IntPtr.Zero||!IsWindow(hwnd)||!IsWindowVisible(hwnd))return false;
        long flags=GetWindowLongPtr(hwnd,-20).ToInt64();int cloaked;
        return ((flags&0x80)==0||(flags&0x40000)!=0)&&(flags&0x08000000)==0&&DwmGetWindowAttribute(hwnd,14,out cloaked,4)==0&&cloaked==0;
    }
    static bool Fresh(Match match,IntPtr hwnd){return StillOwns(match,hwnd)&&Eligible(hwnd);}
    static bool WaitForeground(Match match,IntPtr hwnd){
        for(int i=0;i<10;i++){
            if(!Fresh(match,hwnd))return false;
            if(GetForegroundWindow()==hwnd&&!IsIconic(hwnd))return true;
            Thread.Sleep(30);
        }
        return Fresh(match,hwnd)&&GetForegroundWindow()==hwnd&&!IsIconic(hwnd);
    }
    static bool Responsive(IntPtr hwnd){UIntPtr result;return hwnd!=IntPtr.Zero&&SendMessageTimeoutW(hwnd,0,UIntPtr.Zero,IntPtr.Zero,0x23,200,out result)!=IntPtr.Zero;}
    static bool Focus(Match match,IntPtr hwnd){
        if(!Fresh(match,hwnd))return false;
        if(IsIconic(hwnd)){
            ShowWindowAsync(hwnd,9);
            for(int i=0;i<15&&IsIconic(hwnd)&&Fresh(match,hwnd);i++)Thread.Sleep(40);
            if(IsIconic(hwnd)||!Fresh(match,hwnd))return false;
        }
        SetForegroundWindow(hwnd);
        if(WaitForeground(match,hwnd))return true;
        IntPtr foreground=GetForegroundWindow();uint ignored;
        uint current=GetCurrentThreadId(),fg=GetWindowThreadProcessId(foreground,out ignored),target=GetWindowThreadProcessId(hwnd,out ignored);
        if(fg==0||target==0||!Responsive(foreground)||!Responsive(hwnd)||!Fresh(match,hwnd)||GetForegroundWindow()!=foreground)return false;
        Message message;PeekMessage(out message,IntPtr.Zero,0,0,0); // ensure this helper has an input queue
        bool joinedFg=false,joinedTarget=false;
        try{
            if(fg!=current){joinedFg=AttachThreadInput(current,fg,true);if(!joinedFg)return false;}
            if(target!=current&&target!=fg){joinedTarget=AttachThreadInput(current,target,true);if(!joinedTarget)return false;}
            if(!Fresh(match,hwnd))return false;
            IntPtr active=GetForegroundWindow();if(active!=foreground&&active!=hwnd)return false;
            // Raise without changing position, size, topmost state or app geometry.
            SetWindowPos(hwnd,IntPtr.Zero,0,0,0,0,0x0203);
            SetActiveWindow(hwnd);SetForegroundWindow(hwnd);
        }finally{
            if(joinedTarget)AttachThreadInput(current,target,false);
            if(joinedFg)AttachThreadInput(current,fg,false);
        }
        return WaitForeground(match,hwnd);
    }
    static string Activate(List<Match> matches){
        foreach(Match m in matches)foreach(IntPtr hwnd in WindowsFor(m))
            if(Fresh(m,hwnd)&&GetForegroundWindow()==hwnd&&!IsIconic(hwnd))return "FOCUSED";
        foreach(Match m in matches)foreach(IntPtr hwnd in WindowsFor(m))
            if(Focus(m,hwnd))return "FOCUSED";
        return "FOCUS_DENIED";
    }
    static HashSet<IntPtr> VisibleWindows(List<Match> matches){
        var result=new HashSet<IntPtr>();foreach(Match m in matches)foreach(IntPtr hwnd in WindowsFor(m))if(Fresh(m,hwnd))result.Add(hwnd);
        return result;
    }
    static string FocusAfterLaunch(Target target,int parent,int startedPid,HashSet<IntPtr> before){
        var wait=Stopwatch.StartNew();bool matchedWindow=false;
        do{
            bool uncertain;var matches=Find(target,parent,false,out uncertain);
            try{
                // Prefer a newly created window or the launched process. A stub may exit;
                // only a verified target identity can then supply the replacement window.
                foreach(Match m in matches)foreach(IntPtr hwnd in WindowsFor(m)){
                    if(wait.ElapsedMilliseconds>=6000)break;
                    if(!Fresh(m,hwnd))continue;
                    if(m.Pid!=startedPid&&before.Contains(hwnd))continue;
                    matchedWindow=true;if(Focus(m,hwnd))return "FOCUSED";
                }
                if(target.IsPackage&&wait.ElapsedMilliseconds>=1000){
                    foreach(Match m in matches)foreach(IntPtr hwnd in WindowsFor(m)){
                        if(wait.ElapsedMilliseconds>=6000)break;
                        if(!Fresh(m,hwnd))continue;matchedWindow=true;if(Focus(m,hwnd))return "FOCUSED";
                    }
                }
            }finally{foreach(Match m in matches)m.Dispose();}
            if(wait.ElapsedMilliseconds>=4500)break;
            Thread.Sleep(100);
        }while(true);
        // A windowless process can have been started successfully, without claiming focus.
        return matchedWindow||target.IsPackage?"FOCUS_DENIED":"STARTED";
    }
    static string protocolToken;
    static void Report(string status){Console.WriteLine("II_PROGRAM "+protocolToken+" "+status);Console.Out.Flush();}
    static string Launch(Target target,string args,string cwd,bool foreground,int parent){
        string file=target.File;
        var before=new HashSet<IntPtr>();
        if(foreground){bool uncertain;var matches=Find(target,parent,false,out uncertain);try{before=VisibleWindows(matches);}finally{foreach(Match m in matches)m.Dispose();}}
        if(!Directory.Exists(cwd))throw new DirectoryNotFoundException("Working directory missing");
        // Direct process creation gives the child the requested working directory.
        // Only ERROR_ELEVATION_REQUIRED proves that a direct start did not occur
        // and permits asking Windows Shell to present its normal UAC prompt.
        var info=new ProcessStartInfo(file,args){UseShellExecute=false,WorkingDirectory=cwd};
        Process started;
        try{started=Process.Start(info);}
        catch(System.ComponentModel.Win32Exception e){
            if(e.NativeErrorCode!=740)throw;
            info.UseShellExecute=true;
            started=Process.Start(info);
        }
        using(started){
            if(started==null)return "LAUNCH_UNCONFIRMED";
            if(foreground){Report("OPEN_DISPATCHED");return FocusAfterLaunch(target,parent,started.Id,before);}
            return "STARTED";
        }
    }
    static string Control(string mode,Target target,string args,string cwd,bool foreground,bool duplicate,int parent){
        if(mode=="open"&&!duplicate)return Launch(target,args,cwd,foreground,parent);
        bool uncertain;List<Match> matches=Find(target,parent,mode=="force",out uncertain);
        try{
            if(uncertain)return "IDENTITY_UNCONFIRMED";
            if(mode=="open"){
                if(matches.Count==0)return Launch(target,args,cwd,foreground,parent);
                if(foreground){Report("OPEN_DISPATCHED");return Activate(matches);}
                return "PRESENT";
            }
            if(matches.Count==0)return "NOT_FOUND";
            if(mode=="close"){
                bool requested=false,failed=false;
                foreach(Match m in matches){
                    foreach(IntPtr hwnd in WindowsFor(m)){
                        if(!Fresh(m,hwnd))continue;
                        if(PostMessage(hwnd,CloseMessage,IntPtr.Zero,IntPtr.Zero))requested=true;else failed=true;
                    }
                }
                return requested&&!failed?"CLOSE_REQUESTED":"CLOSE_UNCONFIRMED";
            }
            foreach(Match m in matches)if(IsAlive(m)&&!m.CanTerminate)return "TERMINATE_DENIED";
            bool success=true;
            foreach(Match m in matches){
                if(IsAlive(m)&&!TerminateProcess(m.Handle,1))success=false;
            }
            foreach(Match m in matches)if(WaitForSingleObject(m.Handle,1500)!=0)success=false;
            return success?"TERMINATED":"TERMINATE_UNCONFIRMED";
        }finally{foreach(Match m in matches)m.Dispose();}
    }
    static void ValidateIdentity(){
        var t=new Target{File=@"C:\Windows\System32\notepad.exe",Family=NotepadFamily,AppId=NotepadId,SystemNotepad=true};
        string image=@"C:\Program Files\WindowsApps\Microsoft.WindowsNotepad_1.0.0.0_x64__8wekyb3d8bbwe\Notepad\Notepad.exe";
        if(!t.Matches(t.File,null,null)||!t.Matches(image,NotepadFamily,NotepadId)||t.Matches(image,"Other_family",NotepadId)||t.Matches(image,NotepadFamily,NotepadFamily+"!Other")||t.Matches(@"C:\Other\Notepad.exe",null,null)||t.Matches(@"C:\Other\helper.exe",NotepadFamily,NotepadId))throw new Exception("Notepad identity policy failed");
        var a=new Target{File=@"C:\Alias\app.exe",Family="Example_family",AppId="Example_family!App",AliasImage=@"C:\Package\real.exe"};
        if(!a.Matches(a.AliasImage,a.Family,a.AppId)||a.Matches(@"C:\Other\real.exe",a.Family,a.AppId)||a.Matches(a.AliasImage,a.Family,"Example_family!Other")||a.Matches(a.AliasImage,null,null))throw new Exception("Alias identity policy failed");
        byte[] body=Encoding.Unicode.GetBytes(a.Family+"\0"+a.AppId+"\0"+a.AliasImage+"\0"+"0\0");
        byte[] data=new byte[12+body.Length];Buffer.BlockCopy(BitConverter.GetBytes(0x8000001bu),0,data,0,4);Buffer.BlockCopy(BitConverter.GetBytes((ushort)(body.Length+4)),0,data,4,2);Buffer.BlockCopy(BitConverter.GetBytes(3u),0,data,8,4);Buffer.BlockCopy(body,0,data,12,body.Length);
        Target parsed=ParseAlias(a.File,data,(uint)data.Length);
        if(parsed==null||parsed.AppId!=a.AppId||!SamePath(parsed.AliasImage,a.AliasImage))throw new Exception("Alias parser failed");
        data[8]=99;if(ParseAlias(a.File,data,(uint)data.Length)!=null)throw new Exception("Unknown alias layout accepted");
    }
    [STAThread] static int Main(string[] argv){
        try{
            if(argv.Length==1&&argv[0]=="--validate"){
                ValidateIdentity();Console.WriteLine("II_PROGRAM_IDENTITY_OK");return 0;
            }
            int parent;Guid nonce;
            if(argv.Length!=5||(argv[0]!="open"&&argv[0]!="close"&&argv[0]!="force")||(argv[1]!="0"&&argv[1]!="1")||(argv[2]!="0"&&argv[2]!="1")||!Int32.TryParse(argv[3],out parent)||parent<=0||!Guid.TryParseExact(argv[4],"N",out nonce))throw new ArgumentException("Invalid request");
            protocolToken=argv[4];
            string file=ReadField(),args=ReadField(),cwd=ReadField();
            if(!Path.IsPathRooted(file)||!String.Equals(Path.GetExtension(file),".exe",StringComparison.OrdinalIgnoreCase))throw new ArgumentException("Invalid executable");
            Target target=ResolveTarget(Path.GetFullPath(file));
            if(!File.Exists(file)&&!target.IsPackage)throw new ArgumentException("Invalid executable");
            if(args.IndexOf('\0')>=0)throw new ArgumentException("Invalid arguments");
            Report(Control(argv[0],target,args,cwd,argv[1]=="1",argv[2]=="1",parent));
            return 0;
        }catch(Exception error){Console.Error.WriteLine(error.Message);return 1;}
    }
}
