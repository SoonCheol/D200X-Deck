using System;
using System.IO;
using System.Diagnostics;
using System.Windows.Forms;
internal static class ProgramProbe {
    [STAThread] static void Main(string[] args){
        string root=AppDomain.CurrentDomain.BaseDirectory;
        File.AppendAllText(Path.Combine(root,"started.txt"),Process.GetCurrentProcess().Id+"|"+Environment.CurrentDirectory+"|"+String.Join(";",args)+Environment.NewLine);
        try{
            using(Form form=new Form()){
                form.Text="DeckForge II independent program probe";
                form.Shown+=delegate{File.WriteAllText(Path.Combine(root,"shown.txt"),"shown");};
                form.FormClosed+=delegate{File.WriteAllText(Path.Combine(root,"closed.txt"),"normal");};
                Application.Run(form);
            }
        }catch(Exception error){
            File.WriteAllText(Path.Combine(root,"error.txt"),error.ToString());
            throw;
        }
    }
}
