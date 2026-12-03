using System;
using System.IO;
using System.Diagnostics;
using System.Windows.Forms;
using System.Runtime.InteropServices;
internal static class ProgramProbe {
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [STAThread] static void Main(string[] args){
        string root=AppDomain.CurrentDomain.BaseDirectory;
        File.AppendAllText(Path.Combine(root,"started.txt"),Process.GetCurrentProcess().Id+"|"+Environment.CurrentDirectory+"|"+String.Join(";",args)+Environment.NewLine);
        if(Array.IndexOf(args,"--background")>=0){System.Threading.Thread.Sleep(30000);return;}
        try{
            using(Form form=new Form()){
                form.Text="DeckForge II independent program probe";
                using(var timer=new Timer()){
                string previous=null;
                timer.Interval=100;
                timer.Tick+=delegate{
                    string command=Path.Combine(root,"minimize.txt");
                    if(File.Exists(command)){File.Delete(command);form.WindowState=FormWindowState.Minimized;}
                    IntPtr foreground=GetForegroundWindow();
                    string state=(foreground==IntPtr.Zero?"unavailable":foreground==form.Handle?"foreground":"background")+"|"+(form.WindowState==FormWindowState.Minimized?"minimized":"normal");
                    if(state!=previous){try{File.WriteAllText(Path.Combine(root,"focus.txt"),state);previous=state;}catch(IOException){}}
                };
                form.Shown+=delegate{File.WriteAllText(Path.Combine(root,"shown.txt"),"shown");timer.Start();};
                form.FormClosed+=delegate{File.WriteAllText(Path.Combine(root,"closed.txt"),"normal");};
                Application.Run(form);
                }
            }
        }catch(Exception error){
            File.WriteAllText(Path.Combine(root,"error.txt"),error.ToString());
            throw;
        }
    }
}
