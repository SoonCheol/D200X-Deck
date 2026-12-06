using System;
using System.Runtime.InteropServices;
using System.ComponentModel;
using System.Globalization;

// Only the Touch process's own top-level window may be configured.
internal static class WindowStyle {
 const int GWL_EXSTYLE=-20;
 const long WS_EX_APPWINDOW=0x00040000L, WS_EX_NOACTIVATE=0x08000000L, WS_EX_TOOLWINDOW=0x80L;
 const uint SWP_NOSIZE=1,SWP_NOMOVE=2,SWP_NOZORDER=4,SWP_NOACTIVATE=0x10,SWP_FRAMECHANGED=0x20;
 [DllImport("user32.dll",SetLastError=true)] static extern IntPtr GetWindowLongPtrW(IntPtr hwnd,int index);
 [DllImport("user32.dll",SetLastError=true)] static extern IntPtr SetWindowLongPtrW(IntPtr hwnd,int index,IntPtr value);
 [DllImport("user32.dll",SetLastError=true)] static extern bool SetWindowPos(IntPtr hwnd,IntPtr after,int x,int y,int cx,int cy,uint flags);
 [DllImport("user32.dll")] static extern bool IsWindow(IntPtr hwnd);
 [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd,out uint pid);
 [DllImport("kernel32.dll")] static extern void SetLastError(uint code);
 static long Read(IntPtr hwnd) {
  SetLastError(0);
  long value=GetWindowLongPtrW(hwnd,GWL_EXSTYLE).ToInt64();
  int error=Marshal.GetLastWin32Error();
  if(value==0&&error!=0)throw new Win32Exception(error);
  return value;
 }
 static int Main(string[] args) {
  try {
   if(args.Length!=3||(args[0]!="apply"&&args[0]!="check"))return 2;
   var hwnd=new IntPtr(long.Parse(args[1],NumberStyles.HexNumber,CultureInfo.InvariantCulture));
   uint expected=uint.Parse(args[2],CultureInfo.InvariantCulture),actual;
   if(!IsWindow(hwnd)||GetWindowThreadProcessId(hwnd,out actual)==0||actual!=expected)return 3;
   long style=Read(hwnd);
   if(args[0]=="apply"){
    long next=(style|WS_EX_APPWINDOW|WS_EX_NOACTIVATE)&~WS_EX_TOOLWINDOW;
    if(next!=style){
     SetLastError(0);
     IntPtr previous=SetWindowLongPtrW(hwnd,GWL_EXSTYLE,new IntPtr(next));
     int error=Marshal.GetLastWin32Error();
     if(previous==IntPtr.Zero&&error!=0)throw new Win32Exception(error);
     if(!SetWindowPos(hwnd,IntPtr.Zero,0,0,0,0,SWP_NOSIZE|SWP_NOMOVE|SWP_NOZORDER|SWP_NOACTIVATE|SWP_FRAMECHANGED))throw new Win32Exception(Marshal.GetLastWin32Error());
    }
   }
   style=Read(hwnd);
   if((style&(WS_EX_APPWINDOW|WS_EX_NOACTIVATE))!=(WS_EX_APPWINDOW|WS_EX_NOACTIVATE)||(style&WS_EX_TOOLWINDOW)!=0)return 4;
   Console.WriteLine("TOUCH_WINDOW_STYLE_OK");
   return 0;
  }catch(Exception ex){Console.Error.WriteLine(ex.Message);return 1;}
 }
}
