using System;
using System.IO;
using System.Text;
using System.Threading;
using System.Diagnostics;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Windows.Automation;

internal static class FolderControl {
    static readonly Guid ShellBrowserWindow=new Guid("C08AFD90-F2A1-11D1-8455-00A0C91F3880");
    [DllImport("user32.dll")] static extern bool IsWindow(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool ShowWindowAsync(IntPtr hwnd,int command);
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr hwnd);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd,out uint pid);
    [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr hwnd,uint flags);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr hwnd,StringBuilder name,int size);
    [DllImport("user32.dll")] static extern bool IsChild(IntPtr parent,IntPtr child);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern IntPtr FindWindowEx(IntPtr parent,IntPtr after,string name,string title);
    [DllImport("user32.dll",SetLastError=true)] static extern bool AttachThreadInput(uint a,uint b,bool attach);
    [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
    [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr hwnd,IntPtr after,int x,int y,int cx,int cy,uint flags);
    [DllImport("user32.dll")] static extern IntPtr SetActiveWindow(IntPtr hwnd);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern IntPtr SendMessageTimeout(IntPtr hwnd,uint message,UIntPtr wParam,IntPtr lParam,uint flags,uint timeout,out UIntPtr result);
    [StructLayout(LayoutKind.Sequential)] struct Message {public IntPtr hwnd;public uint msg;public UIntPtr wParam;public IntPtr lParam;public uint time;public int x,y;public uint lPrivate;}
    [DllImport("user32.dll")] static extern bool PeekMessage(out Message message,IntPtr hwnd,uint min,uint max,uint flags);
    [ComImport,Guid("6D5140C1-7436-11CE-8034-00AA006009FA"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IServiceProviderNative {
        [PreserveSig] int QueryService(ref Guid service,ref Guid iid,[MarshalAs(UnmanagedType.Interface)]out object value);
    }
    [ComImport,Guid("000214E2-0000-0000-C000-000000000046"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IShellBrowserWindow {
        [PreserveSig] int GetWindow(out IntPtr hwnd);
    }
    sealed class View {
        public IntPtr Window,Tab;
        public uint Pid;
        public string Path;
    }
    static string ClassName(IntPtr hwnd){var b=new StringBuilder(256);return GetClassName(hwnd,b,b.Capacity)>0?b.ToString():"";}
    static bool ExplorerWindow(IntPtr hwnd,uint expectedPid){
        if(hwnd==IntPtr.Zero||!IsWindow(hwnd)||GetAncestor(hwnd,2)!=hwnd)return false;
        string cls=ClassName(hwnd);if(cls!="CabinetWClass"&&cls!="ExploreWClass")return false;
        uint pid;GetWindowThreadProcessId(hwnd,out pid);
        if(pid==0||(expectedPid!=0&&pid!=expectedPid))return false;
        try{using(Process process=Process.GetProcessById((int)pid)){
            return Same(Normalize(process.MainModule.FileName),Normalize(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows),"explorer.exe")));
        }}catch{return false;}
    }
    static IntPtr TabHandle(object browser,IntPtr root){
        object value=null;
        try{
            var provider=browser as IServiceProviderNative;if(provider==null)return IntPtr.Zero;
            Guid iid=typeof(IShellBrowserWindow).GUID,service=iid;
            int hr=provider.QueryService(ref service,ref iid,out value);
            if(hr!=0||value==null){Release(value);value=null;service=new Guid("4C96BE40-915C-11CF-99D3-00AA004AE837");hr=provider.QueryService(ref service,ref iid,out value);}
            if(hr!=0||value==null)return IntPtr.Zero;
            IntPtr tab;var shell=value as IShellBrowserWindow;
            if(shell==null||shell.GetWindow(out tab)!=0||!IsWindow(tab))return IntPtr.Zero;
            return tab==root||(IsChild(root,tab)&&ClassName(tab)=="ShellTabWindowClass")?tab:IntPtr.Zero;
        }catch{return IntPtr.Zero;}finally{Release(value);}
    }
    static bool ValidPath(string value){
        if(String.IsNullOrEmpty(value))return false;
        foreach(char c in value)if(Char.IsControl(c))return false;
        if(value.StartsWith(@"\\?\")||value.StartsWith(@"\\.\"))return false;
        bool drive=value.Length>=3&&Char.IsLetter(value[0])&&value[1]==':'&&(value[2]=='\\'||value[2]=='/');
        bool unc=value.StartsWith(@"\\")&&value.Substring(2).Split(new[]{'\\'},StringSplitOptions.RemoveEmptyEntries).Length>=2;
        return drive||unc;
    }
    static string Normalize(string value){
        if(!ValidPath(value))return null;
        return Path.GetFullPath(value).TrimEnd('\\','/');
    }
    static bool Same(string a,string b){return a!=null&&b!=null&&String.Equals(a,b,StringComparison.OrdinalIgnoreCase);}
    static void Release(object value){if(value!=null&&Marshal.IsComObject(value))Marshal.ReleaseComObject(value);}
    static IntPtr Handle(dynamic browser){return new IntPtr(Convert.ToInt64(browser.HWND));}
    static string FolderPath(dynamic browser){
        object doc=null,folder=null,item=null;
        try{
            doc=browser.Document;
            if(doc==null)return null;
            folder=((dynamic)doc).Folder;
            item=((dynamic)folder).Self;
            return Normalize(Convert.ToString(((dynamic)item).Path));
        }finally{Release(item);Release(folder);Release(doc);}
    }
    static bool IsExplorer(dynamic browser){
        string expected=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows),"explorer.exe");
        return Same(Normalize(Convert.ToString(browser.FullName)),Normalize(expected));
    }
    static List<View> Snapshot(){
        object shell=null,windows=null;
        var result=new List<View>();
        try{
            shell=Activator.CreateInstance(Type.GetTypeFromProgID("Shell.Application",true));
            windows=((dynamic)shell).Windows();
            dynamic collection=windows;int count=Convert.ToInt32(collection.Count);
            for(int i=0;i<count;i++){
                object item=null;
                try{
                    item=collection.Item(i);
                    if(item==null)throw new InvalidOperationException("Explorer enumeration changed");
                    dynamic browser=item;
                    if(!IsExplorer(browser))continue;
                    IntPtr hwnd=GetAncestor(Handle(browser),2);
                    uint pid;GetWindowThreadProcessId(hwnd,out pid);
                    if(!ExplorerWindow(hwnd,pid))throw new InvalidOperationException("Explorer window identity unavailable");
                    result.Add(new View{Window=hwnd,Tab=TabHandle(item,hwnd),Pid=pid,Path=FolderPath(browser)});
                }finally{Release(item);}
            }
            if(Convert.ToInt32(collection.Count)!=count)throw new InvalidOperationException("Explorer enumeration changed");
            return result;
        }finally{Release(windows);Release(shell);}
    }
    static bool Responsive(IntPtr hwnd){UIntPtr result;return hwnd!=IntPtr.Zero&&SendMessageTimeout(hwnd,0,UIntPtr.Zero,IntPtr.Zero,0x23,200,out result)!=IntPtr.Zero;}
    static bool WaitForeground(IntPtr hwnd,uint pid){
        for(int i=0;i<10;i++){if(!ExplorerWindow(hwnd,pid))return false;if(GetForegroundWindow()==hwnd&&!IsIconic(hwnd))return true;Thread.Sleep(30);}
        return false;
    }
    static bool Restore(IntPtr hwnd,uint pid){
        if(!ExplorerWindow(hwnd,pid)||!IsWindowVisible(hwnd))return false;
        if(IsIconic(hwnd)){ShowWindowAsync(hwnd,9);for(int i=0;i<15&&IsIconic(hwnd);i++)Thread.Sleep(40);}
        return ExplorerWindow(hwnd,pid)&&!IsIconic(hwnd);
    }
    static bool Activate(IntPtr hwnd,uint pid){
        if(!Restore(hwnd,pid))return false;
        SetForegroundWindow(hwnd);if(WaitForeground(hwnd,pid))return true;
        IntPtr fg=GetForegroundWindow();uint ignored;
        uint current=GetCurrentThreadId(),fgThread=GetWindowThreadProcessId(fg,out ignored),target=GetWindowThreadProcessId(hwnd,out ignored);
        if(fgThread==0||target==0||!Responsive(fg)||!Responsive(hwnd)||!ExplorerWindow(hwnd,pid)||GetForegroundWindow()!=fg)return false;
        Message message;PeekMessage(out message,IntPtr.Zero,0,0,0);
        bool joinedFg=false,joinedTarget=false;
        try{
            if(fgThread!=current){joinedFg=AttachThreadInput(current,fgThread,true);if(!joinedFg)return false;}
            if(target!=current&&target!=fgThread){joinedTarget=AttachThreadInput(current,target,true);if(!joinedTarget)return false;}
            if(!ExplorerWindow(hwnd,pid))return false;
            IntPtr active=GetForegroundWindow();if(active!=fg&&active!=hwnd)return false;
            SetWindowPos(hwnd,IntPtr.Zero,0,0,0,0,0x0203);
            SetActiveWindow(hwnd);SetForegroundWindow(hwnd);
        }finally{
            if(joinedTarget)AttachThreadInput(current,target,false);
            if(joinedFg)AttachThreadInput(current,fgThread,false);
        }
        return WaitForeground(hwnd,pid);
    }
    // Read the active Shell view, never an editable address field or a tab caption.
    // Windows 11 ShellWindows entries may share the top HWND; require the unique
    // visible child ShellTabWindowClass and its own COM browser identity.
    static string ActivePath(IntPtr hwnd,uint pid){
        if(!ExplorerWindow(hwnd,pid))return null;
        var views=Snapshot().FindAll(v=>v.Window==hwnd&&v.Pid==pid);
        IntPtr active=IntPtr.Zero;
        for(IntPtr child=FindWindowEx(hwnd,IntPtr.Zero,"ShellTabWindowClass",null);child!=IntPtr.Zero;child=FindWindowEx(hwnd,child,"ShellTabWindowClass",null)){
            if(!IsWindowVisible(child))continue;
            if(active!=IntPtr.Zero)return null;active=child;
        }
        return UniqueActivePath(views,hwnd,active);
    }
    static string UniqueActivePath(List<View> views,IntPtr root,IntPtr active){
        if(active==IntPtr.Zero)return views.Count==1&&(views[0].Tab==root||views[0].Tab==IntPtr.Zero)?views[0].Path:null;
        var matched=views.FindAll(v=>v.Tab==active);
        return matched.Count==1?matched[0].Path:null;
    }
    static bool VerifyActive(View view,string target,SelectionItemPattern selection=null){
        var timer=Stopwatch.StartNew();int consecutive=0;
        do{
            if(!ExplorerWindow(view.Window,view.Pid))return false;
            bool selected=selection==null||selection.Current.IsSelected;
            if(selected&&Same(ActivePath(view.Window,view.Pid),target)){if(++consecutive>=2)return true;}else consecutive=0;
            Thread.Sleep(50);
        }while(timer.ElapsedMilliseconds<300);
        return false;
    }
    static string SelectVerifiedTab(View view,string target){
        if(!ExplorerWindow(view.Window,view.Pid))return "IDENTITY_UNCONFIRMED";
        if(!Restore(view.Window,view.Pid))return "FOCUS_DENIED";
        if(VerifyActive(view,target))return Activate(view.Window,view.Pid)&&VerifyActive(view,target)?"FOCUSED":"FOCUS_DENIED";
        SelectionItemPattern original=null,attempted=null;string originalPath=null;bool done=false;
        try{
            originalPath=ActivePath(view.Window,view.Pid);
            // Without a provable original selection we cannot safely roll back.
            if(originalPath==null)return "TAB_IDENTITY_UNCONFIRMED";
            var root=AutomationElement.FromHandle(view.Window);
            var tabs=root.FindAll(TreeScope.Descendants,new PropertyCondition(AutomationElement.ControlTypeProperty,ControlType.TabItem));
            var candidates=new List<SelectionItemPattern>();
            var selections=new List<SelectionItemPattern>();
            string folderName=Path.GetFileName(target.TrimEnd('\\','/'));
            foreach(AutomationElement tab in tabs){
                object raw;
                if(tab.Current.ProcessId!=(int)view.Pid||!tab.TryGetCurrentPattern(SelectionItemPattern.Pattern,out raw))continue;
                var select=(SelectionItemPattern)raw;
                if(select.Current.IsSelected){if(original!=null)return "TAB_IDENTITY_UNCONFIRMED";original=select;}
                if(!select.Current.IsSelected&&(String.IsNullOrEmpty(folderName)||String.Equals(tab.Current.Name,folderName,StringComparison.OrdinalIgnoreCase)))candidates.Add(select);
            }
            if(original==null)return "TAB_IDENTITY_UNCONFIRMED";
            var container=original.Current.SelectionContainer;
            foreach(var candidate in candidates){
                if(!Automation.Compare(container,candidate.Current.SelectionContainer))continue;
                // Stop on concurrent user selection instead of overwriting it.
                if(!ExplorerWindow(view.Window,view.Pid)||!(attempted??original).Current.IsSelected)return "TAB_IDENTITY_UNCONFIRMED";
                attempted=candidate;candidate.Select();
                if(!VerifyActive(view,target,candidate))continue;
                if(!Activate(view.Window,view.Pid)||!VerifyActive(view,target,candidate))return "FOCUS_DENIED";
                done=true;return "FOCUSED";
            }
            return "TAB_VERIFICATION_FAILED";
        }catch(Exception error){Console.Error.WriteLine("Tab verification: "+error.Message);return "TAB_VERIFICATION_FAILED";}
        finally{
            if(!done&&original!=null&&attempted!=null){
                try{
                    if(ExplorerWindow(view.Window,view.Pid)&&attempted.Current.IsSelected){
                        original.Select();
                        if(!VerifyActive(view,originalPath,original))Console.Error.WriteLine("TAB_ROLLBACK_UNCONFIRMED");
                    }
                }catch(Exception error){Console.Error.WriteLine("TAB_ROLLBACK_UNCONFIRMED: "+error.Message);}
            }
        }
    }
    static bool Ambiguous(List<View> views,View chosen){
        int count=0;
        foreach(View v in views)if(v.Window==chosen.Window)count++;
        return count!=1;
    }
    static string OpenNew(string folder,bool foreground,List<View> before){
        var old=new HashSet<IntPtr>();
        foreach(View v in before)old.Add(v.Window);
        object instance=null;
        try{
            instance=Activator.CreateInstance(Type.GetTypeFromCLSID(ShellBrowserWindow,true));
            dynamic browser=instance;
            browser.Navigate2(folder,Type.Missing,Type.Missing,Type.Missing,Type.Missing);
            browser.Visible=true;
            var timer=Stopwatch.StartNew();
            while(timer.ElapsedMilliseconds<7000){
                IntPtr hwnd=Handle(browser);
                if(hwnd!=IntPtr.Zero&&IsWindow(hwnd)&&IsWindowVisible(hwnd)&&!old.Contains(hwnd)){
                    bool same=false;
                    try{same=Same(FolderPath(browser),Normalize(folder));}catch(COMException){}catch(Microsoft.CSharp.RuntimeBinder.RuntimeBinderException){}
                    if(same){
                        uint pid;GetWindowThreadProcessId(hwnd,out pid);
                        if(!ExplorerWindow(hwnd,pid))return "NEW_UNCONFIRMED";
                        if(foreground&&(!Activate(hwnd,pid)||!VerifyActive(new View{Window=hwnd,Pid=pid},Normalize(folder))))return "NEW_FOCUS_UNCONFIRMED";
                        return "OPENED_NEW";
                    }
                }
                Thread.Sleep(100);
            }
            return "NEW_UNCONFIRMED";
        }finally{Release(instance);}
    }
    static string Run(string folder,bool newWindow,bool foreground){
        List<View> views=Snapshot();
        if(newWindow)return OpenNew(folder,foreground,views);
        string target=Normalize(folder);
        var matches=views.FindAll(v=>Same(v.Path,target));
        if(matches.Count==0)return OpenNew(folder,foreground,views);
        if(!foreground)return "PRESENT";
        // Prefer the already foreground Explorer, then a verified visible match.
        View matching=matches.Find(v=>v.Window==GetForegroundWindow())??matches.Find(v=>IsWindowVisible(v.Window));
        if(matching==null)return "IDENTITY_UNCONFIRMED";
        return SelectVerifiedTab(matching,target);
    }
    [STAThread] static int Main(string[] argv){
        try{
            if(argv.Length==1&&argv[0]=="--self-test"){
                if(IntPtr.Size!=8||!ValidPath(@"C:\Folder")||!ValidPath(@"\\NAS\share\folder")||ValidPath(@"C:folder")||ValidPath(@"\\.\PhysicalDrive0")||ValidPath(@"\\?\C:\Folder")||!Same(Normalize(@"C:\One\"),Normalize(@"c:\one")))throw new Exception("Folder validation failed");
                var duplicate=new List<View>{new View{Window=new IntPtr(10),Path="a"},new View{Window=new IntPtr(10),Path="b"}};
                if(!Ambiguous(duplicate,duplicate[0]))throw new Exception("Window ambiguity validation failed");
                duplicate[0].Tab=new IntPtr(20);duplicate[0].Path=Normalize(@"D:\Music");
                duplicate[1].Tab=new IntPtr(30);duplicate[1].Path=Normalize(@"E:\Music");
                if(!Same(UniqueActivePath(duplicate,new IntPtr(10),new IntPtr(30)),Normalize(@"E:\Music"))||
                   Same(UniqueActivePath(duplicate,new IntPtr(10),new IntPtr(20)),Normalize(@"E:\Music"))||
                   UniqueActivePath(duplicate,new IntPtr(10),IntPtr.Zero)!=null)throw new Exception("Active tab full-path validation failed");
                Console.WriteLine("II_FOLDER_HELPER_SELFTEST_OK");return 0;
            }
            if(argv.Length!=2||(argv[0]!="new"&&argv[0]!="reuse")||(argv[1]!="0"&&argv[1]!="1"))throw new ArgumentException("Invalid request");
            string encoded=Console.ReadLine();if(encoded==null)throw new ArgumentException("Missing folder");
            string folder=new UTF8Encoding(false,true).GetString(Convert.FromBase64String(encoded));
            if(!ValidPath(folder)||!Directory.Exists(folder))throw new ArgumentException("Invalid or missing folder");
            Console.WriteLine(Run(folder,argv[0]=="new",argv[1]=="1"));return 0;
        }catch(Exception error){Console.Error.WriteLine(error.Message);return 1;}
    }
}
