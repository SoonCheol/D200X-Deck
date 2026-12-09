using System;
using System.IO;
using System.Text;
using System.Diagnostics;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.ComponentModel;
using System.Threading;

internal static class RegisteredAppControl {
    const string TerminalFamily = "Microsoft.WindowsTerminal_8wekyb3d8bbwe";
    const string TerminalId = TerminalFamily + "!App";
    const uint Query = 0x1000, Sync = 0x100000, Kill = 1, Waiting = 258;

    [DllImport("kernel32.dll", SetLastError = true)] static extern IntPtr OpenProcess(uint access, bool inherit, int pid);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)] static extern bool QueryFullProcessImageName(IntPtr h,uint flags,StringBuilder value,ref int size);
    [DllImport("kernel32.dll")] static extern IntPtr GetCurrentProcess();
    [DllImport("kernel32.dll")] static extern uint WaitForSingleObject(IntPtr h, uint ms);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, ExactSpelling = true)] static extern int GetApplicationUserModelId(IntPtr h, ref uint size, StringBuilder id);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, ExactSpelling = true)] static extern int GetPackageFamilyName(IntPtr h, ref uint size, StringBuilder family);
    [DllImport("kernel32.dll", SetLastError = true)] static extern bool TerminateProcess(IntPtr h, uint exit);
    [DllImport("advapi32.dll", SetLastError = true)] static extern bool OpenProcessToken(IntPtr h, uint access, out IntPtr token);
    [DllImport("advapi32.dll", SetLastError = true)] static extern bool GetTokenInformation(IntPtr token, int kind, out int value, int size, out int needed);

    delegate bool Visitor(IntPtr hwnd, IntPtr state);
    [DllImport("user32.dll", SetLastError = true)] static extern bool EnumWindows(Visitor visitor, IntPtr state);
    [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr hwnd, Visitor visitor, IntPtr state);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr hwnd, StringBuilder value, int size);
    [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
    [StructLayout(LayoutKind.Sequential)] struct KeyboardInput { public ushort vk, scan; public uint flags, time; public UIntPtr extra; }
    [StructLayout(LayoutKind.Explicit, Size = 40)] struct Input {
        [FieldOffset(0)] public uint type;
        [FieldOffset(8)] public KeyboardInput key;
    }
    [DllImport("user32.dll", SetLastError = true)] static extern uint SendInput(uint count, Input[] inputs, int size);
    [DllImport("user32.dll")] static extern bool IsWindow(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hwnd);
    [DllImport("user32.dll",SetLastError=true)] static extern bool ShowWindowAsync(IntPtr hwnd, int mode);
    [StructLayout(LayoutKind.Sequential)] struct WindowPlacement {
        public uint length,flags,showCmd;
        public int minX,minY,maxX,maxY,left,top,right,bottom;
    }
    [DllImport("user32.dll",SetLastError=true)] static extern bool GetWindowPlacement(IntPtr hwnd,ref WindowPlacement placement);
    [DllImport("user32.dll",SetLastError=true)] static extern bool SetWindowPlacement(IntPtr hwnd,ref WindowPlacement placement);
    [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr hwnd,uint flags);
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr hwnd);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll", SetLastError = true)] static extern bool PostMessage(IntPtr hwnd, uint message, IntPtr w, IntPtr l);

    [DllImport("user32.dll", EntryPoint = "GetWindowLongPtrW")] static extern IntPtr GetWindowLongPtr(IntPtr hwnd, int index);
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr hwnd, uint attr, out int value, int size);
    [DllImport("user32.dll", SetLastError = true)] static extern bool AttachThreadInput(uint a, uint b, bool attach);
    [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
    [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr hwnd, IntPtr after, int x, int y, int cx, int cy, uint flags);
    [DllImport("user32.dll")] static extern IntPtr SetActiveWindow(IntPtr hwnd);
    [StructLayout(LayoutKind.Sequential)] struct Message { public IntPtr hwnd; public uint message; public UIntPtr wParam; public IntPtr lParam; public uint time; public int x, y; public uint privateData; }
    [DllImport("user32.dll")] static extern bool PeekMessage(out Message msg, IntPtr hwnd, uint min, uint max, uint remove);
    [DllImport("user32.dll")] static extern IntPtr SendMessageTimeoutW(IntPtr hwnd, uint msg, UIntPtr w, IntPtr l, uint flags, uint timeout, out UIntPtr result);

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct ShellRequest {
        public int Size; public uint Mask; public IntPtr Hwnd;
        [MarshalAs(UnmanagedType.LPWStr)] public string Verb, File, Parameters, Directory;
        public int Show; public IntPtr Instance, IdList, Class, ClassKey; public uint HotKey; public IntPtr Icon, Process;
    }
    [DllImport("shell32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool ShellExecuteEx(ref ShellRequest request);
    [DllImport("shell32.dll", CharSet = CharSet.Unicode)] static extern int SHParseDisplayName(string name, IntPtr bind, out IntPtr pidl, uint mask, out uint attributes);
    [StructLayout(LayoutKind.Sequential)] struct PropertyKey { public Guid Format; public uint Id; }
    [StructLayout(LayoutKind.Explicit, Size = 24)] struct PropertyValue {
        [FieldOffset(0)] public ushort Type;
        [FieldOffset(8)] public IntPtr Pointer;
    }
    [ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface PropertyStore {
        [PreserveSig] int GetCount(out uint count);
        [PreserveSig] int GetAt(uint i, out PropertyKey key);
        [PreserveSig] int GetValue(ref PropertyKey key, out PropertyValue value);
        [PreserveSig] int SetValue(ref PropertyKey key, ref PropertyValue value);
        [PreserveSig] int Commit();
    }
    [DllImport("shell32.dll")] static extern int SHGetPropertyStoreFromIDList(IntPtr pidl,uint flags,ref Guid iid,[MarshalAs(UnmanagedType.Interface)] out PropertyStore store);
    [DllImport("shell32.dll")] static extern int SHGetPropertyStoreForWindow(IntPtr hwnd, ref Guid iid, [MarshalAs(UnmanagedType.Interface)] out PropertyStore store);
    [DllImport("ole32.dll")] static extern int PropVariantClear(ref PropertyValue value);

    sealed class Match : IDisposable {
        public int Pid; public IntPtr Handle; public bool CanKill; public string Id; public bool Terminal;
        public void Dispose() { if (Handle != IntPtr.Zero) { CloseHandle(Handle); Handle = IntPtr.Zero; } }
    }
    static bool Equal(string a, string b) { return String.Equals(a, b, StringComparison.OrdinalIgnoreCase); }
    static string ProcessId(IntPtr handle) {
        uint n = 0; int rc = GetApplicationUserModelId(handle, ref n, null);
        if (rc != 122 || n == 0 || n > 32768) return null;
        var value = new StringBuilder((int)n);
        return GetApplicationUserModelId(handle, ref n, value) == 0 ? value.ToString() : null;
    }
    static bool ProcessMatches(IntPtr handle, string id) {
        if (!Equal(ProcessId(handle), id)) return false;
        int bang = id.IndexOf('!');
        if (bang < 0) return true;
        uint n = 0;
        if (GetPackageFamilyName(handle, ref n, null) != 122 || n == 0 || n > 1024) return false;
        var family = new StringBuilder((int)n);
        return GetPackageFamilyName(handle, ref n, family) == 0 && Equal(family.ToString(), id.Substring(0, bang));
    }
    static bool? Elevated(IntPtr handle) {
        IntPtr token;
        if (!OpenProcessToken(handle, 8, out token)) {
            // TOKEN_QUERY can be denied by the token DACL; ERROR_ACCESS_DENIED is not proof of elevation.
            return null;
        }
        try { int value, needed; return GetTokenInformation(token, 20, out value, 4, out needed) ? (bool?)(value != 0) : null; }
        finally { CloseHandle(token); }
    }
    static string WindowId(IntPtr hwnd) {
        Guid iid = typeof(PropertyStore).GUID; PropertyStore store;
        if (SHGetPropertyStoreForWindow(hwnd, ref iid, out store) < 0 || store == null) return null;
        try {
            var key = new PropertyKey { Format = new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3"), Id = 5 };
            PropertyValue value;
            int hr = store.GetValue(ref key, out value);
            try { return hr >= 0 && value.Type == 31 && value.Pointer != IntPtr.Zero ? Marshal.PtrToStringUni(value.Pointer) : null; }
            finally { PropVariantClear(ref value); }
        } finally { Marshal.ReleaseComObject(store); }
    }
    static bool Live(Match m) { return WaitForSingleObject(m.Handle, 0) == Waiting; }
    static bool Owns(Match m, IntPtr hwnd) { uint pid; GetWindowThreadProcessId(hwnd, out pid); return Live(m) && pid == (uint)m.Pid; }

    static bool AllowedCloak(int cloaked, bool forFocus) {
        // App cloak may be recoverable. Never pull a shell-cloaked (e.g. another virtual desktop)
        // or inherited-cloaked window to the foreground.
        return cloaked == 0 || (forFocus && cloaked == 1);
    }
    [ComImport,Guid("A5CD92FF-29BE-454C-8D04-D82879FB3F1B"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface VirtualDesktopManager {
        [PreserveSig] int IsWindowOnCurrentVirtualDesktop(IntPtr hwnd,[MarshalAs(UnmanagedType.Bool)]out bool current);
    }
    static bool CurrentDesktop(IntPtr hwnd){
        object instance=null;
        try{
            instance=Activator.CreateInstance(Type.GetTypeFromCLSID(new Guid("AA509086-5CA9-4C25-8F95-589D3C07B48A"),true));
            bool current;return ((VirtualDesktopManager)instance).IsWindowOnCurrentVirtualDesktop(hwnd,out current)==0&&current;
        }catch{return false;}finally{if(instance!=null&&Marshal.IsComObject(instance))Marshal.ReleaseComObject(instance);}
    }
    static bool AllowedTerminalRestore(int cloaked,bool minimized,bool currentDesktop){
        // Only a positively identified minimized terminal on this desktop can
        // tolerate shell cloak. Never allow inherited/combined cloak flags.
        return minimized&&currentDesktop&&(cloaked==0||cloaked==1||cloaked==2);
    }
    // Presence is not permission to focus. A minimized or cloaked top-level
    // window can still be a real existing app window; hidden auxiliary windows
    // and background processes are not sufficient to suppress activation.
    static bool PackagedWindowPresence(long flags,bool visible,bool minimized) {
        return !(((flags & 0x80)!=0&&(flags & 0x40000)==0)||(flags & 0x08000000)!=0)
            && (visible||minimized);
    }
    static bool Eligible(IntPtr hwnd, bool forFocus = false,bool terminal = false,bool forPresence = false) {
        if (hwnd == IntPtr.Zero || !IsWindow(hwnd)) return false;
        long flags = GetWindowLongPtr(hwnd, -20).ToInt64(); int cloaked;
        if(forPresence && !terminal)return PackagedWindowPresence(flags,IsWindowVisible(hwnd),IsIconic(hwnd));
        if(((flags & 0x80)!=0&&(flags & 0x40000)==0)||(flags & 0x08000000)!=0||DwmGetWindowAttribute(hwnd,14,out cloaked,4)!=0)return false;
        if(IsWindowVisible(hwnd)&&AllowedCloak(cloaked,forFocus))return true;
        return terminal&&forFocus&&IsIconic(hwnd)&&AllowedTerminalRestore(cloaked,true,CurrentDesktop(hwnd));
    }
    static bool ClassIs(IntPtr hwnd, string name) {
        var value = new StringBuilder(256);
        return GetClassName(hwnd, value, value.Capacity) != 0 && Equal(value.ToString(), name);
    }
    static bool FrameOwns(Match match, IntPtr hwnd) {
        if (match.Terminal || !Live(match) || !ProcessMatches(match.Handle, match.Id) || !ClassIs(hwnd, "ApplicationFrameWindow")) return false;
        uint framePid; GetWindowThreadProcessId(hwnd, out framePid);
        if (framePid == 0 || framePid == (uint)match.Pid) return false;
        IntPtr frame = OpenProcess(Query | Sync, false, (int)framePid);
        if (frame == IntPtr.Zero) return false;
        try {
            int size = 32768; var image = new StringBuilder(size);
            string expected = Path.Combine(Environment.SystemDirectory, "ApplicationFrameHost.exe");
            if (WaitForSingleObject(frame, 0) != Waiting || !QueryFullProcessImageName(frame, 0, image, ref size) || !Equal(image.ToString(), expected)) return false;
            bool found = false;
            EnumChildWindows(hwnd, delegate(IntPtr child, IntPtr state) {
                uint childPid; GetWindowThreadProcessId(child, out childPid);
                if (childPid == (uint)match.Pid && ClassIs(child, "Windows.UI.Core.CoreWindow")) { found = true; return false; }
                return true;
            }, IntPtr.Zero);
            uint currentPid; GetWindowThreadProcessId(hwnd, out currentPid);
            return found && currentPid == framePid && Live(match) && WaitForSingleObject(frame, 0) == Waiting;
        } finally { CloseHandle(frame); }
    }
    static void TerminalTrace(string stage){Console.Error.WriteLine("II_TERMINAL "+stage);}
    static bool TerminalWindowIdentity(Match match,IntPtr hwnd){
        return match.Terminal&&IsWindow(hwnd)&&GetAncestor(hwnd,2)==hwnd&&
            ClassIs(hwnd,"CASCADIA_HOSTING_WINDOW_CLASS")&&Owns(match,hwnd)&&ProcessMatches(match.Handle,match.Id);
    }
    static string WindowState(Match match,IntPtr hwnd){
        int cloak;int hr=DwmGetWindowAttribute(hwnd,14,out cloak,4);
        return "pid="+match.Pid+" hwnd="+hwnd.ToInt64()+" iconic="+IsIconic(hwnd)+" visible="+IsWindowVisible(hwnd)+
            " cloak="+(hr==0?cloak.ToString():"unknown")+" eligible="+Eligible(hwnd,true,true);
    }
    static bool TerminalRestoreIdentity(Match match,IntPtr hwnd){
        if(!TerminalWindowIdentity(match,hwnd))return false;
        int cloak;
        if(DwmGetWindowAttribute(hwnd,14,out cloak,4)!=0)return false;
        return cloak==0||cloak==1||(cloak==2&&CurrentDesktop(hwnd));
    }
    static uint RestoreShowCommand(uint flags){return (flags&2)!=0?3u:9u;}
    static bool WaitTerminalRestore(Match match,IntPtr hwnd,int ms){
        var watch=Stopwatch.StartNew();
        do{
            if(!TerminalRestoreIdentity(match,hwnd))return false;
            if(!IsIconic(hwnd)&&Fresh(match,hwnd,true))return true;
            Thread.Sleep(40);
        }while(watch.ElapsedMilliseconds<ms);
        return !IsIconic(hwnd)&&Fresh(match,hwnd,true);
    }
    static bool RestoreTerminal(Match match,IntPtr hwnd){
        if(!TerminalRestoreIdentity(match,hwnd))return false;
        TerminalTrace("RESTORE_BEGIN "+WindowState(match,hwnd));
        var placement=new WindowPlacement{length=(uint)Marshal.SizeOf(typeof(WindowPlacement))};
        bool got=GetWindowPlacement(hwnd,ref placement);int getError=got?0:Marshal.GetLastWin32Error();
        bool posted=ShowWindowAsync(hwnd,9);int showError=posted?0:Marshal.GetLastWin32Error();
        TerminalTrace("SW_RESTORE posted="+posted+" error="+showError+" placement="+got+" placementError="+getError);
        if(WaitTerminalRestore(match,hwnd,240))return true;
        // A queued show request is not a successful restore. Use the original
        // placement (including maximized state) only while the same window remains minimized.
        if(!TerminalRestoreIdentity(match,hwnd))return false;
        if(IsIconic(hwnd)&&got){
            placement.showCmd=RestoreShowCommand(placement.flags);
            placement.flags=4; // WPF_ASYNCWINDOWPLACEMENT
            bool ok=SetWindowPlacement(hwnd,ref placement);int error=ok?0:Marshal.GetLastWin32Error();
            TerminalTrace("SET_PLACEMENT requested="+ok+" error="+error+" show="+placement.showCmd);
        }
        if(WaitTerminalRestore(match,hwnd,800))return true;
        TerminalTrace("RESTORE_UNCONFIRMED "+WindowState(match,hwnd));
        return false;
    }
    // Distinguish the real Terminal top-level window from a background process
    // or its message-only/auxiliary windows. Hidden or remote-desktop main
    // windows still count as existing, and never justify a second launch.
    static int TerminalWindowCount(List<Match> known){
        int count=0;
        if(!EnumWindows(delegate(IntPtr hwnd,IntPtr state){
            uint pid;GetWindowThreadProcessId(hwnd,out pid);
            var m=known.Find(x=>x.Pid==(int)pid);
            if(m!=null&&TerminalWindowIdentity(m,hwnd)){
                count++;TerminalTrace("EXISTING "+WindowState(m,hwnd));
            }
            return true;
        },IntPtr.Zero))throw new Win32Exception(Marshal.GetLastWin32Error());
        return count;
    }
    static bool MayLaunchTerminal(bool uncertain,int count){return !uncertain&&count==0;}
    static bool Fresh(Match match, IntPtr hwnd, bool forFocus = false,bool forPresence = false) {
        if (!Eligible(hwnd, forFocus,match.Terminal,forPresence)) return false;
        bool owns = Owns(match, hwnd);
        if (match.Terminal) return TerminalWindowIdentity(match,hwnd);
        string windowId = WindowId(hwnd);
        if (windowId != null && !Equal(windowId, match.Id)) return false;
        if (owns) return windowId != null || ProcessMatches(match.Handle, match.Id);
        return (forFocus||forPresence) && FrameOwns(match, hwnd);
    }
    static bool IsForeground(Match match, IntPtr hwnd) {
        return GetForegroundWindow() == hwnd && !IsIconic(hwnd) && Fresh(match, hwnd, true) && Eligible(hwnd);
    }
    static bool WaitForeground(Match match, IntPtr hwnd) {
        for (int i = 0; i < 10; i++) {
            if (!Fresh(match, hwnd, true)) return false;
            if (IsForeground(match, hwnd)) return true;
            Thread.Sleep(30);
        }
        return IsForeground(match, hwnd);
    }
    static bool Responsive(IntPtr hwnd) { UIntPtr result; return hwnd != IntPtr.Zero && SendMessageTimeoutW(hwnd, 0, UIntPtr.Zero, IntPtr.Zero, 0x23, 200, out result) != IntPtr.Zero; }
    static bool TryAltInput(IntPtr expectedForeground) {
        // Last-resort user-action input: don't disturb a held modifier, mouse button or
        // an elevated/unknown foreground process. No global foreground-lock setting changes.
        if (expectedForeground == IntPtr.Zero || GetForegroundWindow() != expectedForeground) return false;
        foreach (int key in new[] { 1, 2, 4, 16, 17, 18, 91, 92 })
            if ((GetAsyncKeyState(key) & 0x8000) != 0) return false;
        uint pid; GetWindowThreadProcessId(expectedForeground, out pid);
        if (pid == 0) return false;
        IntPtr h = OpenProcess(Query, false, (int)pid);
        if (h == IntPtr.Zero) return false;
        try { if (Elevated(h) != false) return false; } finally { CloseHandle(h); }
        if (GetForegroundWindow() != expectedForeground) return false;
        var down = new Input { type = 1, key = new KeyboardInput { vk = 0x12 } };
        var up = new Input { type = 1, key = new KeyboardInput { vk = 0x12, flags = 2 } };
        uint sent = SendInput(2, new[] { down, up }, Marshal.SizeOf(typeof(Input)));
        if (sent == 1) SendInput(1, new[] { up }, Marshal.SizeOf(typeof(Input)));
        return sent == 2;
    }
    static bool Focus(Match match, IntPtr hwnd, bool allowAlt = true) {
        if (!Fresh(match, hwnd, true)) return false;
        if (IsForeground(match, hwnd)) return true;
        if (IsIconic(hwnd)) {
            if(match.Terminal){if(!RestoreTerminal(match,hwnd))return false;}
            else{
                ShowWindowAsync(hwnd,9);
                for(int i=0;i<15&&IsIconic(hwnd)&&Fresh(match,hwnd,true);i++)Thread.Sleep(40);
                if(IsIconic(hwnd)||!Fresh(match,hwnd,true))return false;
            }
        } else {
            // SW_SHOW preserves the normal/maximized size, unlike unconditional SW_RESTORE.
            ShowWindowAsync(hwnd, 5);
        }
        SetForegroundWindow(hwnd);
        if (WaitForeground(match, hwnd)) return true;
        IntPtr foreground = GetForegroundWindow(); uint ignored;
        uint current = GetCurrentThreadId(), fg = GetWindowThreadProcessId(foreground, out ignored), target = GetWindowThreadProcessId(hwnd, out ignored);
        if (fg != 0 && target != 0 && Responsive(foreground) && Responsive(hwnd) && Fresh(match, hwnd, true) && GetForegroundWindow() == foreground) {
            Message message; PeekMessage(out message, IntPtr.Zero, 0, 0, 0);
            bool joinedFg = false, joinedTarget = false;
            try {
                if (fg != current) joinedFg = AttachThreadInput(current, fg, true);
                if (target != current && target != fg) joinedTarget = AttachThreadInput(current, target, true);
                if (!Fresh(match, hwnd, true)) return false;
                IntPtr active = GetForegroundWindow(); if (active != foreground && active != hwnd) return false;
                if (joinedFg || joinedTarget || target == current) {
                    SetWindowPos(hwnd, IntPtr.Zero, 0, 0, 0, 0, 0x0203);
                    if (joinedTarget || target == current || (target == fg && joinedFg)) SetActiveWindow(hwnd);
                }
                // Attachment can fail (e.g. differing input queues). Still try the OS request.
                SetForegroundWindow(hwnd);
            } finally {
                if (joinedTarget) AttachThreadInput(current, target, false);
                if (joinedFg) AttachThreadInput(current, fg, false);
            }
            if (WaitForeground(match, hwnd)) return true;
        }
        if (!Fresh(match, hwnd, true)) return false;
        if (IsForeground(match, hwnd)) return true;
        if (GetForegroundWindow() != foreground) return false;
        // One guarded Alt pair per action, and never an attempt to bypass UIPI.
        if (allowAlt) TryAltInput(foreground);
        if (!Fresh(match, hwnd, true)) return false;
        IntPtr now = GetForegroundWindow(); if (now != foreground && now != hwnd) return false;
        SetForegroundWindow(hwnd);
        return WaitForeground(match, hwnd);
    }

    static List<Match> Processes(string id, int parent, bool force, bool terminal, bool admin, out bool uncertain) {
        var result = new List<Match>(); uncertain = false;
        using (Process own = Process.GetCurrentProcess()) {
            try {
                foreach (Process p in Process.GetProcesses()) {
                    using (p) {
                        try {
                            if (p.Id == parent || p.Id == own.Id || p.SessionId != own.SessionId) continue;
                            bool candidate = terminal && Equal(p.ProcessName, "WindowsTerminal");
                            IntPtr h = OpenProcess(Query | Sync | (force ? Kill : 0), false, p.Id);
                            bool canKill = force && h != IntPtr.Zero;
                            if (h == IntPtr.Zero && force) h = OpenProcess(Query | Sync, false, p.Id);
                            if (h == IntPtr.Zero) { if (candidate) {uncertain = true;TerminalTrace("PROCESS_OPEN_DENIED pid="+p.Id);} continue; }
                            var m = new Match { Pid = p.Id, Handle = h, CanKill = canKill, Id = id, Terminal = terminal }; bool keep = false;
                            try {
                                if (!Live(m)) continue;
                                string actual = ProcessId(h);
                                if (!ProcessMatches(h, id)) { if (candidate && actual == null) uncertain = true; continue; }
                                if (terminal) {
                                    bool? e=Elevated(h);
                                    TerminalTrace("PROCESS pid="+p.Id+" elevated="+(e.HasValue?e.Value.ToString():"unknown")+" requestedAdmin="+admin);
                                    if(!e.HasValue){uncertain=true;continue;}if(e.Value!=admin)continue;
                                }
                                result.Add(m); keep = true;
                            } finally { if (!keep) m.Dispose(); }
                        } catch (InvalidOperationException) { } catch (Win32Exception) { if (terminal) uncertain = true; }
                    }
                }
                return result;
            } catch { foreach (Match m in result) m.Dispose(); throw; }
        }
    }

    static List<KeyValuePair<IntPtr, Match>> Windows(string id, List<Match> known, int parent, bool terminal, bool forFocus = false,bool forPresence = false) {
        var list = new List<KeyValuePair<IntPtr, Match>>();
        int ownPid, session; using (Process own = Process.GetCurrentProcess()) { ownPid = own.Id; session = own.SessionId; }
        if (!EnumWindows(delegate (IntPtr hwnd, IntPtr state) {
            try {
                if (!Eligible(hwnd, forFocus,terminal,forPresence)) return true;
                uint pid; GetWindowThreadProcessId(hwnd, out pid);
                if (pid == 0 || pid == (uint)parent || pid == (uint)ownPid) return true;
                string explicitId = terminal ? null : WindowId(hwnd);
                Match m = known.Find(x => x.Pid == (int)pid);
                if (!terminal && explicitId != null && !Equal(explicitId, id)) return true;
                // Only the opening/focus/presence paths map a verified app's child to its host frame.
                // Do not add the host to the process list used for termination.
                if ((forFocus||forPresence) && !terminal && m == null && explicitId == null && ClassIs(hwnd, "ApplicationFrameWindow"))
                    m = known.Find(x => FrameOwns(x, hwnd));
                if (m == null && !terminal && Equal(explicitId, id)) {
                    using (Process p = Process.GetProcessById((int)pid)) { if (p.SessionId != session) return true; }
                    IntPtr h = OpenProcess(Query | Sync, false, (int)pid);
                    if (h == IntPtr.Zero) return true;
                    m = new Match { Pid = (int)pid, Handle = h, Id = id }; known.Add(m);
                }
                if (m != null && Fresh(m, hwnd, forFocus,forPresence))
                    list.Add(new KeyValuePair<IntPtr, Match>(hwnd, m));
            } catch (InvalidOperationException) { } catch (ArgumentException) { } catch (COMException) { } catch (Win32Exception) { }
            return true;
        }, IntPtr.Zero)) throw new Win32Exception(Marshal.GetLastWin32Error());
        return list;
    }

    // Read-only classic AppID fallback. Resolve the exact registered shell item
    // to its executable, never search by title or kill a process by file name.
    static string ClassicTarget(string id) {
        IntPtr pidl=IntPtr.Zero;uint attrs;
        try {
            if(SHParseDisplayName("shell:AppsFolder\\"+id,IntPtr.Zero,out pidl,0,out attrs)<0||pidl==IntPtr.Zero)return null;
            Guid iid=typeof(PropertyStore).GUID;PropertyStore store;
            if(SHGetPropertyStoreFromIDList(pidl,0,ref iid,out store)<0||store==null)return null;
            try {
                var key=new PropertyKey{Format=new Guid("B9B4B3FC-2B51-4A42-B5D8-324146AFCF25"),Id=2};
                PropertyValue value;int hr=store.GetValue(ref key,out value);
                try {
                    string target=hr>=0&&value.Type==31&&value.Pointer!=IntPtr.Zero?Marshal.PtrToStringUni(value.Pointer):null;
                    if(String.IsNullOrEmpty(target)||!Path.IsPathRooted(target)||!Equal(Path.GetExtension(target),".exe")||!File.Exists(target))return null;
                    string name=Path.GetFileName(target).ToLowerInvariant();
                    if(Array.IndexOf(new[]{"explorer.exe","cmd.exe","powershell.exe","pwsh.exe","rundll32.exe","dllhost.exe","wscript.exe","cscript.exe","mshta.exe","applicationframehost.exe","svchost.exe","conhost.exe","wt.exe"},name)>=0)return null;
                    return Path.GetFullPath(target);
                } finally { PropVariantClear(ref value); }
            } finally { Marshal.ReleaseComObject(store); }
        } catch(COMException) {return null;} catch(ArgumentException) {return null;}
        finally { if(pidl!=IntPtr.Zero)Marshal.FreeCoTaskMem(pidl); }
    }
    static string ProbeClassic(string id,int parent) {
        string target=ClassicTarget(id);
        if(target==null)return "IDENTITY_UNCONFIRMED";
        bool uncertain=false;
        using(Process own=Process.GetCurrentProcess()) {
            foreach(Process p in Process.GetProcessesByName(Path.GetFileNameWithoutExtension(target)))using(p) {
                try {
                    if(p.Id==own.Id||p.Id==parent||p.SessionId!=own.SessionId)continue;
                    IntPtr h=OpenProcess(Query|Sync,false,p.Id);
                    if(h==IntPtr.Zero){uncertain=true;continue;}
                    try {
                        if(WaitForSingleObject(h,0)!=Waiting)continue;
                        int size=32768;var image=new StringBuilder(size);
                        if(!QueryFullProcessImageName(h,0,image,ref size)){uncertain=true;continue;}
                        if(Equal(Path.GetFullPath(image.ToString()),target))return "PRESENT";
                    }finally{CloseHandle(h);}
                }catch(InvalidOperationException){}catch(Win32Exception){uncertain=true;}
            }
        }
        return uncertain?"IDENTITY_UNCONFIRMED":"MISSING";
    }
    static void Execute(string file, string parameters, string verb, bool foreground, IntPtr pidl) {
        var r = new ShellRequest { Size = Marshal.SizeOf(typeof(ShellRequest)), Mask = 0x100 | 0x400 | (pidl != IntPtr.Zero ? 0xC : 0u), Verb = verb, File = file, Parameters = parameters, IdList = pidl, Show = foreground ? 1 : 4 };
        if (!ShellExecuteEx(ref r)) throw new Win32Exception(Marshal.GetLastWin32Error());
    }

    static HashSet<IntPtr> ExistingWindows(string id, bool terminal, bool admin, int parent) {
        bool uncertain; var known = Processes(id, parent, false, terminal, admin, out uncertain);
        try {
            var result = new HashSet<IntPtr>();
            foreach (var pair in Windows(id, known, parent, terminal, true)) result.Add(pair.Key);
            return result;
        } finally { foreach (Match m in known) m.Dispose(); }
    }
    static string FocusExisting(string id, bool terminal, bool admin, int parent) {
        var watch = Stopwatch.StartNew(); bool altAvailable = true;
        bool uncertainSeen = false;
        for (int attempt = 0; attempt < 3 && watch.ElapsedMilliseconds < 4500; attempt++) {
            bool uncertain; var known = Processes(id, parent, false, terminal, admin, out uncertain);
            uncertainSeen |= uncertain;
            try {
                var windows = Windows(id, known, parent, terminal, true);
                foreach (var pair in windows) if (IsForeground(pair.Value, pair.Key)) return "FOCUSED";
                foreach (var pair in windows) {
                    if (watch.ElapsedMilliseconds >= 4500) break;
                    if (Focus(pair.Value, pair.Key, altAvailable)) return "FOCUSED";
                    altAvailable = false;
                }
            } finally { foreach (Match m in known) m.Dispose(); }
            if (attempt < 2) Thread.Sleep(100);
        }
        return uncertainSeen ? "IDENTITY_UNCONFIRMED" : "FOCUS_DENIED";
    }
    static string Launch(string id, bool terminal, bool admin, bool foreground, int parent) {
        // A duplicate-OFF press issues exactly one shell request. Prefer a genuinely new
        // window, then fall back to an existing verified window if the app redirects activation.
        var before = foreground ? ExistingWindows(id, terminal, admin, parent) : new HashSet<IntPtr>();
        if (terminal) {
            if (!admin && Elevated(GetCurrentProcess()) != false) return "NORMAL_TOKEN_UNCONFIRMED";
            string alias = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Microsoft", "WindowsApps", TerminalFamily, "wt.exe");
            if (!File.Exists(alias)) return "TERMINAL_ALIAS_NOT_FOUND";
            TerminalTrace("LAUNCH_REQUEST admin="+admin+" foreground="+foreground);
            Execute(alias, "-w new", admin ? "runas" : "open", foreground, IntPtr.Zero);
            TerminalTrace("LAUNCH_ACCEPTED");
        } else {
            IntPtr pidl; uint attributes;
            Marshal.ThrowExceptionForHR(SHParseDisplayName("shell:AppsFolder\\" + id, IntPtr.Zero, out pidl, 0, out attributes));
            if (pidl == IntPtr.Zero) return "APP_NOT_FOUND";
            try { Execute(null, null, null, foreground, pidl); } finally { Marshal.FreeCoTaskMem(pidl); }
        }
        if (!foreground) return "LAUNCH_REQUESTED";
        var watch = Stopwatch.StartNew(); bool altAvailable = true, uncertainSeen = false;
        do {
            bool uncertain;
            var matches = Processes(id, parent, false, terminal, admin, out uncertain);
            uncertainSeen |= uncertain;
            try {
                var windows = Windows(id, matches, parent, terminal, true);
                for (int pass = 0; pass < 2; pass++) {
                    // Give multi-window apps time to create their new window before focusing an old one.
                    if (pass == 1 && watch.ElapsedMilliseconds < 1000) continue;
                    foreach (var pair in windows) {
                        if (before.Contains(pair.Key) != (pass == 1)) continue;
                        if (watch.ElapsedMilliseconds >= 6500) break;
                        if (Focus(pair.Value, pair.Key, altAvailable)) return "FOCUSED";
                        altAvailable = false;
                    }
                }
            } finally { foreach (Match m in matches) m.Dispose(); }
            if (watch.ElapsedMilliseconds >= 5000) break;
            Thread.Sleep(100);
        } while (true);
        return uncertainSeen ? "IDENTITY_UNCONFIRMED" : "FOCUS_DENIED";
    }

    static bool NeedsPackagedWindowCheck(bool opening,bool duplicate,bool terminal,string id,int windows) {
        return opening&&duplicate&&!terminal&&id.IndexOf('!')>=0&&windows==0;
    }

    static string Control(string mode, string id, bool foreground, bool duplicate, bool admin, int parent) {
        bool terminal = mode == "terminal", opening = terminal || mode == "open";
        if (terminal) id = TerminalId;
        if (opening && !duplicate) return Launch(id, terminal, admin, foreground, parent);
        bool uncertain; var known = Processes(id, parent, mode == "force", terminal, admin, out uncertain);
        try {
            if (uncertain && !opening) return "IDENTITY_UNCONFIRMED";
            if (mode == "force") {
                if (known.Count == 0) return "FORCE_IDENTITY_UNCONFIRMED";
                foreach (Match m in known) if (Live(m) && (!m.CanKill || !ProcessMatches(m.Handle, id))) return "TERMINATE_DENIED";
                bool ok = true;
                foreach (Match m in known) if (Live(m) && !TerminateProcess(m.Handle, 1)) ok = false;
                foreach (Match m in known) if (WaitForSingleObject(m.Handle, 1000) != 0) ok = false;
                return ok ? "TERMINATED" : "TERMINATE_UNCONFIRMED";
            }
            var windows = Windows(id, known, parent, terminal, opening && foreground);
            if (mode == "probe") {
                if (known.Count > 0 || windows.Count > 0) return "PRESENT";
                if (id.IndexOf('!') >= 0) return "MISSING";
                return ProbeClassic(id,parent);
            }
            if (opening) {
                if(terminal){
                    TerminalTrace("CONTROL admin="+admin+" foreground="+foreground+" known="+known.Count+" eligible="+windows.Count+" uncertain="+uncertain);
                    if(windows.Count==0){
                        int actual=TerminalWindowCount(known);
                        if(MayLaunchTerminal(uncertain,actual)){
                            // Re-enumerate before opening: a previous terminal launch can
                            // be between process creation and window creation.
                            Thread.Sleep(100);
                            bool secondUncertain;var latest=Processes(id,parent,false,true,admin,out secondUncertain);
                            try{
                                int latestCount=TerminalWindowCount(latest);
                                if(MayLaunchTerminal(secondUncertain,latestCount))return Launch(id,true,admin,foreground,parent);
                                if(latestCount>0&&!foreground)return "PRESENT";
                            }finally{foreach(Match m in latest)m.Dispose();}
                            return foreground?FocusExisting(id,true,admin,parent):"IDENTITY_UNCONFIRMED";
                        }
                        if(actual>0&&!foreground)return "PRESENT";
                        return foreground?FocusExisting(id,true,admin,parent):"IDENTITY_UNCONFIRMED";
                    }
                }
                if (NeedsPackagedWindowCheck(opening,duplicate,terminal,id,windows.Count)) {
                    // Package identity alone is not a user-facing window. Keep the
                    // existing identity rules; presence includes minimized/cloaked
                    // windows without authorizing activation on another desktop.
                    if (Windows(id,known,parent,false,false,true).Count>0)
                        return foreground?FocusExisting(id,false,admin,parent):"PRESENT";
                    // Recheck after a brief handoff for an activation in progress.
                    Thread.Sleep(100);
                    bool secondUncertain;var latest=Processes(id,parent,false,false,admin,out secondUncertain);
                    try {
                        if (Windows(id,latest,parent,false,false,true).Count>0)
                            return foreground?FocusExisting(id,false,admin,parent):"PRESENT";
                        if (uncertain||secondUncertain)return "IDENTITY_UNCONFIRMED";
                        return Launch(id,false,admin,foreground,parent);
                    } finally {foreach(Match m in latest)m.Dispose();}
                }
                if (windows.Count == 0) {
                    if (known.Count == 0) {
                        // Unknown token is neither normal nor elevated. Never start a possibly
                        // duplicate terminal just because access to another token was denied.
                        if (uncertain) return foreground ? FocusExisting(id, terminal, admin, parent) : "IDENTITY_UNCONFIRMED";
                        if (!terminal && id.IndexOf('!') < 0 && !foreground) {
                            string state=ProbeClassic(id,parent);
                            if(state=="PRESENT")return "PRESENT";
                            if(state=="IDENTITY_UNCONFIRMED")return state;
                        }
                        return Launch(id, terminal, admin, foreground, parent);
                    }
                    return foreground ? FocusExisting(id, terminal, admin, parent) : "PRESENT";
                }
                if (!foreground) return "PRESENT";
                // A positively identified matching window may be focused even when another
                // terminal's token cannot be read. Never focus the unknown candidate.
                return FocusExisting(id, terminal, admin, parent);
            }
            bool requested = false, failed = false;
            foreach (var pair in windows) if (Fresh(pair.Value, pair.Key)) {
                if (PostMessage(pair.Key, 0x10, IntPtr.Zero, IntPtr.Zero)) requested = true; else failed = true;
            }
            return requested && !failed ? "CLOSE_REQUESTED" : "CLOSE_UNCONFIRMED";
        } finally { foreach (Match m in known) m.Dispose(); }
    }

    static bool ValidId(string id) {
        if (String.IsNullOrEmpty(id) || id.Length > 512 || id.Trim() != id || id == "." || id == "..") return false;
        foreach (char c in id) if (Char.IsControl(c) || "\\/:\"<>|?*".IndexOf(c) >= 0) return false;
        return true;
    }

    [STAThread] static int Main(string[] argv) {
        try {
            Console.OutputEncoding=new UTF8Encoding(false);
            if (argv.Length == 1 && argv[0] == "--self-test") {
                if (IntPtr.Size != 8 || !ValidId("Example_abc!App") || ValidId("..") || ValidId("a\\b") || ValidId("a\0b")) throw new Exception("Native validation failed");
                if (Marshal.SizeOf(typeof(PropertyValue)) != 24 || Marshal.SizeOf(typeof(ShellRequest)) != 112) throw new Exception("Native structure size mismatch");
                if (Marshal.SizeOf(typeof(Input)) != 40 || Marshal.SizeOf(typeof(KeyboardInput)) != 24 || !AllowedCloak(0, false) || !AllowedCloak(1, true) || AllowedCloak(1, false) || AllowedCloak(2, true) || AllowedCloak(4, true) || AllowedCloak(3, true)) throw new Exception("Foreground input/cloak validation failed");
                if(!AllowedTerminalRestore(2,true,true)||AllowedTerminalRestore(2,true,false)||AllowedTerminalRestore(2,false,true)||AllowedTerminalRestore(4,true,true)||AllowedTerminalRestore(3,true,true))throw new Exception("Terminal minimized cloak validation failed");
                if(Marshal.SizeOf(typeof(WindowPlacement))!=44||RestoreShowCommand(2)!=3||RestoreShowCommand(0)!=9||
                    !MayLaunchTerminal(false,0)||MayLaunchTerminal(true,0)||MayLaunchTerminal(false,1))throw new Exception("Terminal restore/launch policy validation failed");
                if(!PackagedWindowPresence(0,true,false)||!PackagedWindowPresence(0,false,true)||
                    PackagedWindowPresence(0,false,false)||PackagedWindowPresence(0x80,true,false)||
                    PackagedWindowPresence(0x08000000,true,false)||!PackagedWindowPresence(0x40080,true,false))
                    throw new Exception("Packaged window presence policy failed");
                if(!NeedsPackagedWindowCheck(true,true,false,"Example_abc!App",0)||
                    NeedsPackagedWindowCheck(true,false,false,"Example_abc!App",0)||
                    NeedsPackagedWindowCheck(true,true,false,"Example_abc!App",1)||
                    NeedsPackagedWindowCheck(true,true,true,TerminalId,0)||
                    NeedsPackagedWindowCheck(true,true,false,"Example.Classic",0)||
                    NeedsPackagedWindowCheck(false,true,false,"Example_abc!App",0))
                    throw new Exception("Packaged duplicate scope failed");
                Console.WriteLine("II_REGISTERED_HELPER_SELFTEST_OK"); return 0;
            }
            int parent;
            if (argv.Length != 5 || (argv[0] != "open" && argv[0] != "close" && argv[0] != "force" && argv[0] != "terminal" && argv[0] != "probe") || (argv[1] != "0" && argv[1] != "1") || (argv[2] != "0" && argv[2] != "1") || (argv[3] != "0" && argv[3] != "1") || !Int32.TryParse(argv[4], out parent) || parent <= 0) throw new ArgumentException("Invalid request");
            string line = Console.ReadLine(); if (line == null) throw new ArgumentException("Missing AppID");
            string id = new UTF8Encoding(false, true).GetString(Convert.FromBase64String(line));
            if (argv[0] == "terminal" ? id != "" : (!ValidId(id) || argv[3] != "0")) throw new ArgumentException("Invalid AppID");
            Console.WriteLine(Control(argv[0], id, argv[1] == "1", argv[2] == "1", argv[3] == "1", parent)); return 0;
        } catch (Exception e) { Console.Error.WriteLine(e.Message); return 1; }
    }
}
