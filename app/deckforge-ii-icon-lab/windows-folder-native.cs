using System;
using System.IO;
using System.Text;
using System.Threading;
using System.Diagnostics;
using System.Collections.Generic;
using System.Runtime.InteropServices;

internal static class FolderControl {
    static readonly Guid ShellBrowserWindow=new Guid("C08AFD90-F2A1-11D1-8455-00A0C91F3880");
    [DllImport("user32.dll")] static extern bool IsWindow(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool ShowWindowAsync(IntPtr hwnd,int command);
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr hwnd);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    sealed class View {
        public IntPtr Window;
        public string Path;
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
                    IntPtr hwnd=Handle(browser);
                    if(hwnd==IntPtr.Zero||!IsWindow(hwnd))throw new InvalidOperationException("Explorer window identity unavailable");
                    result.Add(new View{Window=hwnd,Path=FolderPath(browser)});
                }finally{Release(item);}
            }
            if(Convert.ToInt32(collection.Count)!=count)throw new InvalidOperationException("Explorer enumeration changed");
            return result;
        }finally{Release(windows);Release(shell);}
    }
    static bool Activate(IntPtr hwnd){
        if(!IsWindow(hwnd)||!IsWindowVisible(hwnd))return false;
        if(IsIconic(hwnd))ShowWindowAsync(hwnd,9);
        if(GetForegroundWindow()!=hwnd&&!SetForegroundWindow(hwnd))return false;
        for(int i=0;i<10;i++){
            if(GetForegroundWindow()==hwnd)return true;
            Thread.Sleep(30);
        }
        return false;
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
                        if(foreground&&!Activate(hwnd))return "NEW_FOCUS_UNCONFIRMED";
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
        View matching=null;
        foreach(View v in views)if(Same(v.Path,target)){
            if(!foreground)return "PRESENT";
            if(!Ambiguous(views,v)&&IsWindowVisible(v.Window)){
                matching=v;
                if(GetForegroundWindow()==v.Window)break;
            }
        }
        if(matching!=null){
            // Re-read the actual folder before activation, not only the HWND.
            List<View> current=Snapshot();
            foreach(View v in current)if(v.Window==matching.Window&&Same(v.Path,target)&&!Ambiguous(current,v))
                return Activate(v.Window)?"FOCUSED":"FOCUS_DENIED";
            return "IDENTITY_UNCONFIRMED";
        }
        foreach(View v in views)if(Same(v.Path,target))return "TAB_IDENTITY_UNCONFIRMED";
        return OpenNew(folder,foreground,views);
    }
    [STAThread] static int Main(string[] argv){
        try{
            if(argv.Length==1&&argv[0]=="--self-test"){
                if(IntPtr.Size!=8||!ValidPath(@"C:\Folder")||!ValidPath(@"\\NAS\share\folder")||ValidPath(@"C:folder")||ValidPath(@"\\.\PhysicalDrive0")||ValidPath(@"\\?\C:\Folder")||!Same(Normalize(@"C:\One\"),Normalize(@"c:\one")))throw new Exception("Folder validation failed");
                var duplicate=new List<View>{new View{Window=new IntPtr(10),Path="a"},new View{Window=new IntPtr(10),Path="b"}};
                if(!Ambiguous(duplicate,duplicate[0]))throw new Exception("Window ambiguity validation failed");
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
