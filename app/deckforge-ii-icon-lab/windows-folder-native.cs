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
    [DllImport("user32.dll",SetLastError=true)] static extern bool AttachThreadInput(uint a,uint b,bool attach);
    [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
    [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr hwnd,IntPtr after,int x,int y,int cx,int cy,uint flags);
    [DllImport("user32.dll")] static extern IntPtr SetActiveWindow(IntPtr hwnd);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern IntPtr SendMessageTimeout(IntPtr hwnd,uint message,UIntPtr wParam,IntPtr lParam,uint flags,uint timeout,out UIntPtr result);
    [StructLayout(LayoutKind.Sequential)] struct Message {public IntPtr hwnd;public uint msg;public UIntPtr wParam;public IntPtr lParam;public uint time;public int x,y;public uint lPrivate;}
    [DllImport("user32.dll")] static extern bool PeekMessage(out Message message,IntPtr hwnd,uint min,uint max,uint flags);

    // IShellBrowser inherits IOleWindow; GetWindow is its first method.
    [ComImport,Guid("6D5140C1-7436-11CE-8034-00AA006009FA"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface NativeServiceProvider {
        [PreserveSig] int QueryService(ref Guid service,ref Guid iid,[MarshalAs(UnmanagedType.IUnknown)]out object result);
    }
    [ComImport,Guid("000214E2-0000-0000-C000-000000000046"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface NativeShellBrowser {
        [PreserveSig] int GetWindow(out IntPtr window);
    }
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern IntPtr FindWindowEx(IntPtr parent,IntPtr after,string cls,string title);
    [DllImport("user32.dll")] static extern IntPtr GetParent(IntPtr hwnd);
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

    static bool ValidTab(IntPtr tab,IntPtr root,uint pid){
        if(tab==IntPtr.Zero||!IsWindow(tab)||GetParent(tab)!=root||ClassName(tab)!="ShellTabWindowClass")return false;
        uint owner;GetWindowThreadProcessId(tab,out owner);
        return owner==pid&&ExplorerWindow(root,pid);
    }
    static IntPtr BrowserTab(object browser,IntPtr root,uint pid){
        object serviceObject=null;
        try{
            var provider=browser as NativeServiceProvider;
            if(provider==null)return IntPtr.Zero;
            Guid iid=typeof(NativeShellBrowser).GUID,service=iid;
            int hr=provider.QueryService(ref service,ref iid,out serviceObject);
            if(hr!=0||serviceObject==null){
                Release(serviceObject);serviceObject=null;
                service=new Guid("4C96BE40-915C-11CF-99D3-00AA004AE837");
                hr=provider.QueryService(ref service,ref iid,out serviceObject);
            }
            if(hr!=0||serviceObject==null)return IntPtr.Zero;
            var shellBrowser=serviceObject as NativeShellBrowser;IntPtr tab;
            if(shellBrowser==null||shellBrowser.GetWindow(out tab)!=0)return IntPtr.Zero;
            return ValidTab(tab,root,pid)?tab:IntPtr.Zero;
        }catch(Exception error){Trace("COM_TAB_UNAVAILABLE "+error.GetType().Name);return IntPtr.Zero;}
        finally{Release(serviceObject);}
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
    static List<View> Snapshot(bool mapTabs=false){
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
                    result.Add(new View{Window=hwnd,Pid=pid,Path=FolderPath(browser),Tab=mapTabs?BrowserTab(item,hwnd,pid):IntPtr.Zero});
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
    // Address-band fallback is scoped to the verified Explorer window.
    static string AddressPath(string value,bool label){
        if(String.IsNullOrEmpty(value))return null;
        string full=value.Trim();
        if(label&&!ValidPath(full)){
            int colon=full.IndexOf(':');
            if(colon>=0&&colon<40&&colon+1<full.Length)full=full.Substring(colon+1).TrimStart();
        }
        if(!ValidPath(full)||full.IndexOfAny(new[]{'|','<','>','"','*','?'})>=0)return null;
        try{return Normalize(full);}catch{return null;}
    }
    static bool AddressBand(AutomationElement element){
        string id=element.Current.AutomationId,cls=element.Current.ClassName;
        return id=="Address Band Root"||id=="AddressBandRoot"||id=="AddressBand"||id=="breadcrumbBar"||
            cls=="Address Band Root"||cls=="Address Band"||cls=="Breadcrumb Parent";
    }
    static void AddAddress(HashSet<string> paths,string value,bool label){
        string path=AddressPath(value,label);if(path!=null)paths.Add(path);
    }
    static string ReadAddressPath(IntPtr hwnd,uint pid){
        if(!ExplorerWindow(hwnd,pid))return null;
        var root=AutomationElement.FromHandle(hwnd);
        var tree=root.FindAll(TreeScope.Descendants,new OrCondition(
            new PropertyCondition(AutomationElement.AutomationIdProperty,"Address Band Root"),
            new PropertyCondition(AutomationElement.AutomationIdProperty,"AddressBandRoot"),
            new PropertyCondition(AutomationElement.AutomationIdProperty,"AddressBand"),
            new PropertyCondition(AutomationElement.AutomationIdProperty,"breadcrumbBar"),
            new PropertyCondition(AutomationElement.ClassNameProperty,"Address Band Root"),
            new PropertyCondition(AutomationElement.ClassNameProperty,"Address Band"),
            new PropertyCondition(AutomationElement.ClassNameProperty,"Breadcrumb Parent")));
        var paths=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach(AutomationElement band in tree){
            if(band.Current.ProcessId!=(int)pid||band.Current.IsOffscreen||!AddressBand(band))continue;
            var elements=band.FindAll(TreeScope.Subtree,new OrCondition(
                new PropertyCondition(AutomationElement.ControlTypeProperty,ControlType.Edit),
                new PropertyCondition(AutomationElement.ControlTypeProperty,ControlType.ComboBox),
                new PropertyCondition(AutomationElement.ControlTypeProperty,ControlType.ToolBar),
                new PropertyCondition(AutomationElement.ControlTypeProperty,ControlType.Pane)));
            foreach(AutomationElement e in elements){
                if(e.Current.ProcessId!=(int)pid||e.Current.IsOffscreen)continue;
                var type=e.Current.ControlType;
                // An actively edited address may be uncommitted. Never treat that as a
                // location proof. A breadcrumb toolbar can expose "Address: C:\...".
                if((type==ControlType.Edit||type==ControlType.ComboBox)&&e.Current.HasKeyboardFocus)continue;
                object raw;
                if(e.TryGetCurrentPattern(ValuePattern.Pattern,out raw)){
                    var v=(ValuePattern)raw;
                    if(v.Current.IsReadOnly||type==ControlType.Edit||type==ControlType.ComboBox)AddAddress(paths,v.Current.Value,false);
                }
                if(type==ControlType.ToolBar||AddressBand(e))AddAddress(paths,e.Current.Name,true);
            }
        }
        // Conflicting or absent accessible paths fail closed.
        if(paths.Count!=1)return null;
        foreach(string path in paths)return path;
        return null;
    }
    // ExplorerTabUtility and QuickLook independently map the first child in
    // Z order to the IShellBrowser HWND. This is an observed Explorer behavior,
    // not a documented Windows tab contract. Never count visible child HWNDs.
    static string MatchActiveTab(List<View> views,IntPtr active){
        if(active==IntPtr.Zero)return null;
        var found=views.FindAll(v=>v.Tab==active);
        return found.Count==1?found[0].Path:null;
    }
    static string ReadComActivePath(IntPtr hwnd,uint pid,out IntPtr active,out int mapped){
        active=IntPtr.Zero;mapped=0;
        if(!ExplorerWindow(hwnd,pid))return null;
        IntPtr before=FindWindowEx(hwnd,IntPtr.Zero,"ShellTabWindowClass",null);
        if(!ValidTab(before,hwnd,pid))return null;
        var views=Snapshot(true).FindAll(v=>v.Window==hwnd&&v.Pid==pid);
        mapped=views.FindAll(v=>v.Tab!=IntPtr.Zero).Count;
        IntPtr after=FindWindowEx(hwnd,IntPtr.Zero,"ShellTabWindowClass",null);
        if(before!=after||!ValidTab(after,hwnd,pid))return null;
        active=after;return MatchActiveTab(views,after);
    }
    static string CombinedPath(string com,string address){
        // A mapped live COM tab is usable without an accessible address bar.
        // A real conflicting absolute address is NOT silently ignored.
        if(com!=null&&address!=null&&!Same(com,address))return null;
        return com??address;
    }
    static string SafeTraceValue(string s){
        if(s==null)return "(unavailable)";
        s=s.Replace("\r"," ").Replace("\n"," ");
        return s.Length>420?s.Substring(0,420):s;
    }
    static void Trace(string stage){Console.Error.WriteLine("II_FOLDER "+stage);}
    static string ActivePath(IntPtr hwnd,uint pid,bool requireTabProof=false){
        if(!ExplorerWindow(hwnd,pid))return null;
        if(!requireTabProof){
            var views=Snapshot().FindAll(v=>v.Window==hwnd&&v.Pid==pid);
            if(views.Count==1)return views[0].Path; // preserve single-window route
        }
        IntPtr tab=IntPtr.Zero;int mapped=0;string com=null,address=null;
        try{com=ReadComActivePath(hwnd,pid,out tab,out mapped);}catch(Exception e){Trace("COM_READ "+e.GetType().Name);}
        try{address=ReadAddressPath(hwnd,pid);}catch(Exception e){Trace("UIA_ADDRESS_READ "+e.GetType().Name);}
        string proof=CombinedPath(com,address);
        Trace("ACTIVE_PROOF hwnd="+hwnd.ToInt64()+" tab="+tab.ToInt64()+" mapped="+mapped+
              " com="+SafeTraceValue(com)+" uia="+SafeTraceValue(address)+
              " conflict="+(com!=null&&address!=null&&!Same(com,address))+" resolved="+SafeTraceValue(proof));
        return proof;
    }
    static bool VerifyActive(View view,string target,SelectionItemPattern selection=null){
        var timer=Stopwatch.StartNew();int consecutive=0;
        do{
            if(!ExplorerWindow(view.Window,view.Pid))return false;
            bool selected=selection==null||selection.Current.IsSelected;
            string actual=ActivePath(view.Window,view.Pid,selection!=null);
            if(selected&&Same(actual,target)){
                if(++consecutive>=2){Trace("PATH_CONFIRMED ms="+timer.ElapsedMilliseconds+" target="+SafeTraceValue(target));return true;}
            }else consecutive=0;
            Thread.Sleep(50);
        }while(timer.ElapsedMilliseconds<1000);
        Trace("PATH_UNCONFIRMED ms="+timer.ElapsedMilliseconds+" target="+SafeTraceValue(target));
        return false;
    }
    static string SelectVerifiedTab(View view,string target){
        if(!ExplorerWindow(view.Window,view.Pid))return "IDENTITY_UNCONFIRMED";
        if(!Restore(view.Window,view.Pid))return "FOCUS_DENIED";
        if(Same(ActivePath(view.Window,view.Pid),target)&&VerifyActive(view,target))return Activate(view.Window,view.Pid)&&VerifyActive(view,target)?"FOCUSED":"FOCUS_DENIED";
        SelectionItemPattern original=null,attempted=null;string originalPath=null;bool done=false;
        try{
            var root=AutomationElement.FromHandle(view.Window);
            var tabs=root.FindAll(TreeScope.Descendants,new PropertyCondition(AutomationElement.ControlTypeProperty,ControlType.TabItem));
            var preferred=new List<SelectionItemPattern>();
            var remaining=new List<SelectionItemPattern>();
            string folderName=Path.GetFileName(target.TrimEnd('\\','/'));
            foreach(AutomationElement tab in tabs){
                object raw;
                if(tab.Current.ProcessId!=(int)view.Pid||tab.Current.IsOffscreen||!tab.TryGetCurrentPattern(SelectionItemPattern.Pattern,out raw))continue;
                var select=(SelectionItemPattern)raw;
                if(select.Current.IsSelected){if(original!=null){Trace("MULTIPLE_SELECTED_TABS");return "TAB_IDENTITY_UNCONFIRMED";}original=select;}
                else if(String.IsNullOrEmpty(folderName)||String.Equals(tab.Current.Name,folderName,StringComparison.OrdinalIgnoreCase))preferred.Add(select);
                else remaining.Add(select);
            }
            Trace("UIA_TABS="+tabs.Count+" NAME_MATCHES="+preferred.Count);
            if(original==null){Trace("ORIGINAL_SELECTION_MISSING");return "TAB_IDENTITY_UNCONFIRMED";}
            // The original selection identity is sufficient for rollback, even
            // when Home/This PC or a non-filesystem tab has no absolute path.
            originalPath=ActivePath(view.Window,view.Pid,true);
            if(Same(originalPath,target)){
                if(Activate(view.Window,view.Pid)&&VerifyActive(view,target,original)){done=true;return "FOCUSED";}
                Trace("ORIGINAL_FOCUS_DENIED");return "FOCUS_DENIED";
            }
            var container=original.Current.SelectionContainer;
            if(container==null)return "TAB_IDENTITY_UNCONFIRMED";
            // Caption matches are tried first. Localized/renamed tabs can still
            // be candidates, but never succeed without verified absolute path.
            preferred.AddRange(remaining);
            var budget=Stopwatch.StartNew();int count=0;
            foreach(var candidate in preferred){
                if(++count>12||budget.ElapsedMilliseconds>=7000){Trace("TAB_SCAN_LIMIT");break;}
                var group=candidate.Current.SelectionContainer;
                if(group==null||!Automation.Compare(container,group))continue;
                if(!ExplorerWindow(view.Window,view.Pid)||!(attempted??original).Current.IsSelected){Trace("SELECTION_CHANGED");return "TAB_IDENTITY_UNCONFIRMED";}
                attempted=candidate;Trace("SELECT_CANDIDATE index="+count+" target="+SafeTraceValue(target));candidate.Select();
                if(!VerifyActive(view,target,candidate)){Trace("TAB_PATH_UNCONFIRMED");continue;}
                if(!Activate(view.Window,view.Pid)||!VerifyActive(view,target,candidate)){Trace("TAB_FOCUS_DENIED");return "FOCUS_DENIED";}
                done=true;Trace("TAB_PATH_AND_FOCUS_CONFIRMED");return "FOCUSED";
            }
            return "TAB_VERIFICATION_FAILED";
        }catch(Exception error){Trace("TAB_EXCEPTION "+error.GetType().Name);return "TAB_VERIFICATION_FAILED";}
        finally{
            if(!done&&original!=null&&attempted!=null){
                try{
                    if(ExplorerWindow(view.Window,view.Pid)&&attempted.Current.IsSelected){
                        original.Select();
                        var watch=Stopwatch.StartNew();bool restored=false;
                        do{if(original.Current.IsSelected&&(originalPath==null||Same(ActivePath(view.Window,view.Pid,true),originalPath))){restored=true;break;}Thread.Sleep(50);}while(watch.ElapsedMilliseconds<1000);
                        Trace(restored?"TAB_ROLLBACK_CONFIRMED":"TAB_ROLLBACK_UNCONFIRMED");
                    }
                }catch(Exception error){Trace("TAB_ROLLBACK_UNCONFIRMED "+error.GetType().Name);}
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
        Trace("SHELL_VIEWS="+views.Count+" PATH_MATCHES="+matches.Count);
        if(matches.Count==0)return OpenNew(folder,foreground,views);
        if(!foreground){Trace("PRESENT_NO_INTERACTION");return "PRESENT";}
        // Prefer the already foreground Explorer, then a verified visible match.
        View matching=matches.Find(v=>v.Window==GetForegroundWindow())??matches.Find(v=>IsWindowVisible(v.Window));
        if(matching==null)return "IDENTITY_UNCONFIRMED";
        return SelectVerifiedTab(matching,target);
    }
    [STAThread] static int Main(string[] argv){
        try{
            Console.OutputEncoding=new UTF8Encoding(false);
            if(argv.Length==1&&argv[0]=="--self-test"){
                if(IntPtr.Size!=8||!ValidPath(@"C:\Folder")||!ValidPath(@"\\NAS\share\folder")||ValidPath(@"C:folder")||ValidPath(@"\\.\PhysicalDrive0")||ValidPath(@"\\?\C:\Folder")||!Same(Normalize(@"C:\One\"),Normalize(@"c:\one")))throw new Exception("Folder validation failed");
                var duplicate=new List<View>{new View{Window=new IntPtr(10),Path="a"},new View{Window=new IntPtr(10),Path="b"}};
                if(!Ambiguous(duplicate,duplicate[0]))throw new Exception("Window ambiguity validation failed");
                if(!Same(AddressPath(@"D:\Music",false),Normalize(@"D:\Music"))||
                   Same(AddressPath(@"Address: E:\Music",true),Normalize(@"D:\Music"))||
                   !Same(AddressPath(@"주소: E:\Music",true),Normalize(@"E:\Music"))||
                   !Same(AddressPath(@"\\NAS\Share\Music",false),Normalize(@"\\NAS\Share\Music"))||
                   AddressPath("Music",true)!=null||AddressPath(@"D:Music",false)!=null||
                   AddressPath(@"Address: C:\Music",false)!=null)throw new Exception("Address full-path validation failed");
                duplicate[0].Tab=new IntPtr(20);duplicate[0].Path=Normalize(@"D:\Music");
                duplicate[1].Tab=new IntPtr(30);duplicate[1].Path=Normalize(@"E:\Music");
                string a=duplicate[0].Path,b=duplicate[1].Path;
                if(!Same(MatchActiveTab(duplicate,new IntPtr(30)),b)||Same(MatchActiveTab(duplicate,new IntPtr(20)),b)||
                   MatchActiveTab(duplicate,IntPtr.Zero)!=null||CombinedPath(a,b)!=null||
                   !Same(CombinedPath(a,null),a)||!Same(CombinedPath(null,b),b)||!Same(CombinedPath(b,b),b))
                    throw new Exception("Active COM tab proof validation failed");
                duplicate[0].Tab=duplicate[1].Tab;
                if(MatchActiveTab(duplicate,new IntPtr(30))!=null)throw new Exception("Ambiguous COM tab accepted");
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
