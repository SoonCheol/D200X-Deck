using System;
using System.IO;
using System.Diagnostics;
using System.Windows.Forms;
internal static class ProgramProbe {
    [STAThread] static void Main(string[] args){
        string root=AppDomain.CurrentDomain.BaseDirectory;
        using(Form form=new Form()){
            form.Text="DeckForge II independent program probe";
            form.Shown+=delegate{File.AppendAllText(Path.Combine(root,"started.txt"),Process.GetCurrentProcess().Id+"|"+Environment.CurrentDirectory+"|"+String.Join(";",args)+Environment.NewLine);};
            form.FormClosed+=delegate{File.WriteAllText(Path.Combine(root,"closed.txt"),"normal");};
            Application.Run(form);
        }
    }
}
