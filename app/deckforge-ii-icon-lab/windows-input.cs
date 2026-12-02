// DeckForge II independent Windows input worker.
// API contract: Microsoft INPUT / KEYBDINPUT / MOUSEINPUT / SendInput.
// x64 executable, one process for all interactive input, no script compiler.
using System;
using System.Collections.Generic;
using System.Globalization;
using System.Runtime.InteropServices;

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
 static int Main(string[] args) {
  if(IntPtr.Size!=8||Marshal.SizeOf(typeof(Input))!=40)return 2;
  bool validate=args.Length==1&&args[0]=="--validate";
  if(args.Length!=0&&!validate)return 2;
  Console.WriteLine("READY");
  string line;
  while((line=Console.ReadLine())!=null) {
   try {
    if(line=="P"){Console.WriteLine("OK");continue;}
    Input[] input=Parse(line);
    Console.WriteLine(validate||Execute(input)?"OK":"ERR");
   } catch(Exception) {Console.WriteLine("ERR");}
  }
  return 0;
 }
}
