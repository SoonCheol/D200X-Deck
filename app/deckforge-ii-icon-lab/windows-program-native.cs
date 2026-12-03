using System;
using System.IO;
using System.Text;
using System.Diagnostics;
using System.Collections.Generic;
using System.Runtime.InteropServices;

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
    static List<Match> Find(string file,int parent,bool force,out bool uncertain){
        var found=new List<Match>();uncertain=false;
        var self=Process.GetCurrentProcess();int own=self.Id;int session=self.SessionId;self.Dispose();
        try{
            foreach(Process p in Process.GetProcessesByName(Path.GetFileNameWithoutExtension(file))){
                using(p){
                    try{
                        if(p.Id==parent||p.Id==own)continue;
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
                            if(SamePath(image,file)){found.Add(match);kept=true;}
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
            if(pid==(uint)m.Pid&&IsWindowVisible(hwnd))windows.Add(hwnd);
            return true;
        },IntPtr.Zero))throw new InvalidOperationException("Window enumeration failed");
        return windows;
    }
    static bool StillOwns(Match m,IntPtr hwnd){
        uint pid;GetWindowThreadProcessId(hwnd,out pid);
        return pid==(uint)m.Pid&&IsAlive(m);
    }
    static string Activate(List<Match> matches){
        foreach(Match m in matches)foreach(IntPtr hwnd in WindowsFor(m)){
            if(!StillOwns(m,hwnd))continue;
            if(IsIconic(hwnd))ShowWindowAsync(hwnd,9);
            if(GetForegroundWindow()==hwnd||SetForegroundWindow(hwnd))return "FOCUSED";
        }
        return "FOCUS_DENIED";
    }
    static string Launch(string file,string args,string cwd,bool foreground){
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
            if(foreground){
                try{
                    started.WaitForInputIdle(1500);started.Refresh();
                    IntPtr hwnd=started.MainWindowHandle;
                    if(hwnd!=IntPtr.Zero){uint pid;GetWindowThreadProcessId(hwnd,out pid);if(pid==(uint)started.Id&&!started.HasExited){if(IsIconic(hwnd))ShowWindowAsync(hwnd,9);SetForegroundWindow(hwnd);}}
                }catch(InvalidOperationException){}catch(System.ComponentModel.Win32Exception){}
            }
            return "STARTED";
        }
    }
    static string Control(string mode,string file,string args,string cwd,bool foreground,bool duplicate,int parent){
        if(mode=="open"&&!duplicate)return Launch(file,args,cwd,foreground);
        bool uncertain;List<Match> matches=Find(file,parent,mode=="force",out uncertain);
        try{
            if(uncertain)return "IDENTITY_UNCONFIRMED";
            if(mode=="open"){
                if(matches.Count==0)return Launch(file,args,cwd,foreground);
                return foreground?Activate(matches):"PRESENT";
            }
            if(matches.Count==0)return "NOT_FOUND";
            if(mode=="close"){
                bool requested=false,failed=false;
                foreach(Match m in matches){
                    bool sent=false;
                    foreach(IntPtr hwnd in WindowsFor(m)){
                        if(!StillOwns(m,hwnd))continue;
                        if(PostMessage(hwnd,CloseMessage,IntPtr.Zero,IntPtr.Zero)){requested=true;sent=true;}else failed=true;
                    }
                    if(!sent&&IsAlive(m))failed=true;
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
    [STAThread] static int Main(string[] argv){
        try{
            int parent;
            if(argv.Length!=4||(argv[0]!="open"&&argv[0]!="close"&&argv[0]!="force")||(argv[1]!="0"&&argv[1]!="1")||(argv[2]!="0"&&argv[2]!="1")||!Int32.TryParse(argv[3],out parent)||parent<=0)throw new ArgumentException("Invalid request");
            string file=ReadField(),args=ReadField(),cwd=ReadField();
            if(!Path.IsPathRooted(file)||!String.Equals(Path.GetExtension(file),".exe",StringComparison.OrdinalIgnoreCase)||!File.Exists(file))throw new ArgumentException("Invalid executable");
            if(args.IndexOf('\0')>=0)throw new ArgumentException("Invalid arguments");
            Console.WriteLine(Control(argv[0],Path.GetFullPath(file),args,cwd,argv[1]=="1",argv[2]=="1",parent));
            return 0;
        }catch(Exception error){Console.Error.WriteLine(error.Message);return 1;}
    }
}
