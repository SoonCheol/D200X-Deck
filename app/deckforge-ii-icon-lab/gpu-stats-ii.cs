using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
using System.Threading;

// Dedicated x64 GPU worker. Never shares the input dispatch queue.
internal static class GpuStats {
    const uint MoreData=0x800007D2, NoData=0x800007D5, FormatDouble=0x200, NoCap100=0x8000;
    const uint MaxBytes=16*1024*1024;
    [StructLayout(LayoutKind.Sequential)] struct Value { public uint Status; public double Number; }
    [StructLayout(LayoutKind.Sequential)] struct Item { public IntPtr Name; public Value Data; }
    [DllImport("pdh.dll",CharSet=CharSet.Unicode)] static extern uint PdhOpenQueryW(string source, UIntPtr user, out IntPtr query);
    [DllImport("pdh.dll",CharSet=CharSet.Unicode)] static extern uint PdhAddEnglishCounterW(IntPtr query,string path,UIntPtr user,out IntPtr counter);
    [DllImport("pdh.dll")] static extern uint PdhCollectQueryData(IntPtr query);
    [DllImport("pdh.dll",CharSet=CharSet.Unicode)] static extern uint PdhGetFormattedCounterArrayW(IntPtr counter,uint format,ref uint bytes,ref uint count,IntPtr buffer);
    [DllImport("pdh.dll")] static extern uint PdhCloseQuery(IntPtr query);
    static readonly Regex Engine=new Regex(@"^pid_[0-9]+_(luid_[^_]+_[^_]+_phys_[0-9]+_eng_[0-9]+)_engtype_.+$",RegexOptions.IgnoreCase|RegexOptions.CultureInvariant);
    static void Emit(string s){Console.WriteLine(s);Console.Out.Flush();}
    static string Error(string phase,uint status){return "ERR|"+phase+"_"+status.ToString("X8",CultureInfo.InvariantCulture);}
    static bool Add(Dictionary<string,double> sums,string name,double value){
        if(name==null||Double.IsNaN(value)||Double.IsInfinity(value)||value<0)return false;
        Match match=Engine.Match(name);
        if(!match.Success)return false;
        string key=match.Groups[1].Value;
        double prior; sums.TryGetValue(key,out prior);
        sums[key]=Math.Min(100,prior+Math.Min(100,value));return true;
    }
    static int Peak(Dictionary<string,double> sums){
        double max=0;foreach(double v in sums.Values)max=Math.Max(max,v);
        return (int)Math.Round(max,MidpointRounding.AwayFromZero);
    }
    static string Read(IntPtr counter){
        for(int attempt=0;attempt<4;attempt++){
            uint bytes=0,count=0;
            uint status=PdhGetFormattedCounterArrayW(counter,FormatDouble|NoCap100,ref bytes,ref count,IntPtr.Zero);
            if(status==NoData)return "UNAVAILABLE|no_data";
            if(status==0&&count==0)return "IDLE";
            if(status!=MoreData)return Error("array_size",status);
            if(bytes==0||bytes>MaxBytes)return "ERR|array_limit";
            uint capacity=bytes;
            IntPtr buffer=Marshal.AllocHGlobal((int)capacity);
            try{
                status=PdhGetFormattedCounterArrayW(counter,FormatDouble|NoCap100,ref bytes,ref count,buffer);
                if(status==MoreData)continue;
                if(status==NoData)return "UNAVAILABLE|no_data";
                if(status!=0)return Error("array_read",status);
                int size=Marshal.SizeOf(typeof(Item));
                if(count>capacity/(uint)size)return "ERR|array_bounds";
                if(count==0)return "IDLE";
                var sums=new Dictionary<string,double>(StringComparer.OrdinalIgnoreCase);
                for(uint i=0;i<count;i++){
                    Item entry=(Item)Marshal.PtrToStructure(IntPtr.Add(buffer,checked((int)i*size)),typeof(Item));
                    if(entry.Data.Status!=0&&entry.Data.Status!=1)continue;
                    Add(sums,Marshal.PtrToStringUni(entry.Name),entry.Data.Number);
                }
                return sums.Count==0?"UNAVAILABLE|no_valid_sample":"OK|"+Peak(sums).ToString(CultureInfo.InvariantCulture);
            }finally{Marshal.FreeHGlobal(buffer);}
        }
        return "ERR|array_changed";
    }
    static int SelfTest(){
        var s=new Dictionary<string,double>(StringComparer.OrdinalIgnoreCase);
        Add(s,"pid_1_luid_0x1_0x0_phys_0_eng_0_engtype_3D",25);
        Add(s,"pid_2_luid_0x1_0x0_phys_0_eng_0_engtype_3D",35);
        Add(s,"pid_3_luid_0x1_0x0_phys_0_eng_1_engtype_Compute",50);
        Add(s,"pid_4_luid_0x2_0x0_phys_0_eng_0_engtype_3D",45);
        if(s.Count!=3||Peak(s)!=60||Add(s,"invalid",100)||Add(s,"pid_5_luid_0x1_0x0_phys_0_eng_0_engtype_3D",Double.NaN))return 1;
        Add(s,"pid_5_luid_0x1_0x0_phys_0_eng_0_engtype_3D",80);
        if(Peak(s)!=100)return 2;
        Emit("II_GPU_AGGREGATION_OK");return 0;
    }
    static int Main(string[] args){
        if(args.Length==1&&args[0]=="--self-test")return SelfTest();
        int parentPid;
        if(args.Length!=1||!Int32.TryParse(args[0],out parentPid)||parentPid<=0)return 2;
        Process parent;
        try{parent=Process.GetProcessById(parentPid);if(parent.HasExited)return 3;}
        catch{return 3;}
        // EOF covers normal exit; independent parent watch also covers abrupt termination.
        var watch=new Thread(delegate(){try{parent.WaitForExit();}catch{}Environment.Exit(0);});
        watch.IsBackground=true;watch.Start();
        IntPtr query=IntPtr.Zero,counter=IntPtr.Zero;
        try{
            uint status=PdhOpenQueryW(null,UIntPtr.Zero,out query);
            if(status!=0){Emit(Error("open",status));return 0;}
            status=PdhAddEnglishCounterW(query,@"\GPU Engine(*)\Utilization Percentage",UIntPtr.Zero,out counter);
            if(status!=0){Emit("UNAVAILABLE|counter_"+status.ToString("X8",CultureInfo.InvariantCulture));return 0;}
            status=PdhCollectQueryData(query);
            if(status!=0&&status!=NoData){Emit(Error("baseline",status));return 0;}
            bool baseline=status==0;
            Emit("READY");
            string line;
            while((line=Console.ReadLine())!=null&&line!="QUIT"){
                if(line!="SAMPLE"){Emit("ERR|command");continue;}
                status=PdhCollectQueryData(query);
                if(status==NoData){baseline=false;Emit("UNAVAILABLE|no_data");continue;}
                if(status!=0){baseline=false;Emit(Error("collect",status));continue;}
                if(!baseline){baseline=true;Emit("UNAVAILABLE|warming");continue;}
                Emit(Read(counter));
            }
        }catch(Exception e){Emit("ERR|"+e.GetType().Name);return 0;}
        finally{if(query!=IntPtr.Zero)PdhCloseQuery(query);parent.Dispose();}
        return 0;
    }
}
