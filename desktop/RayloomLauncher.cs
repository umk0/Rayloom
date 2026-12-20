using System;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Text;
using System.Windows.Forms;

// Portable entry point. Electron and the application live beside this small
// launcher; the lighting agent continues independently after this process exits.
class RayloomLauncher {
 [STAThread] static int Main(string[] args) {
  bool checkOnly=args.Length==1&&args[0]=="--check-only";
  string root=AppDomain.CurrentDomain.BaseDirectory;
  string application=Path.Combine(root,"app");
  string data=null;
  try {
   if(args.Length!=0&&!checkOnly)throw new ArgumentException("Unknown launcher argument");
   string electron=Path.Combine(root,"electron","electron.exe");
   foreach(string file in new [] {electron,Path.Combine(application,"package.json"),Path.Combine(application,"dist","index.html"),Path.Combine(application,"core","release","Rayloom-Core.exe"),Path.Combine(application,"runtime","Rayloom-Agent.exe")})
    if(!File.Exists(file))throw new FileNotFoundException("Rayloom installation is incomplete",file);
   string profileFile=Path.Combine(Path.GetFullPath(Path.Combine(root,"..")),"profile-path.txt");
   string profile=File.Exists(profileFile)?File.ReadAllText(profileFile,Encoding.UTF8).Trim():null;
   if(profile!=null&&(profile.Length<4||!Path.IsPathRooted(profile)||profile.StartsWith(@"\\",StringComparison.Ordinal)))
    throw new InvalidDataException("Invalid Rayloom profile path");
   if(checkOnly)return 0;
   var start=new ProcessStartInfo(electron);
   data=profile??Environment.GetEnvironmentVariable("RAYLOOM_USER_DATA")??Environment.GetEnvironmentVariable("LUMEN_USER_DATA");
   if(String.IsNullOrEmpty(data))data=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Rayloom");
   Directory.CreateDirectory(data);
   string timestamp=DateTime.Now.ToString("yyyy-MM-dd_HH-mm-ss-fff",CultureInfo.InvariantCulture);
   string log=Path.Combine(data,"electron-"+timestamp+"-"+Process.GetCurrentProcess().Id+".log");
   start.Arguments="--enable-logging=file --log-level=1 "+Quote(application);
   start.EnvironmentVariables["ELECTRON_LOG_FILE"]=log;
   start.WorkingDirectory=application;
   start.UseShellExecute=false;
   start.CreateNoWindow=true;
   start.EnvironmentVariables.Remove("ELECTRON_RUN_AS_NODE");
   if(profile!=null)start.EnvironmentVariables["RAYLOOM_USER_DATA"]=profile;
   using(var child=Process.Start(start))if(child==null)throw new InvalidOperationException("Could not start Rayloom");
   return 0;
  } catch(Exception error) {
   if(!checkOnly){
    var labels=NativeLocale.Load(application,data??NativeLocale.Profile(Path.GetFullPath(Path.Combine(root,".."))));
    var missing=error as FileNotFoundException;
    string message=missing!=null
      ? labels.Get("native.incomplete","The Rayloom installation is incomplete.")+"\n\n"+missing.FileName
      : error is InvalidDataException ? labels.Get("native.profilePath","The Rayloom profile path is invalid.")
      : labels.Get("native.launchFailed","Could not start Rayloom.")+"\n\n"+error.Message;
    MessageBox.Show(message,"Rayloom",MessageBoxButtons.OK,MessageBoxIcon.Error);
   }
   return 1;
  }
 }
 static string Quote(string value) {
  var result=new StringBuilder("\"");int slashes=0;
  foreach(char c in value){if(c=='\\'){slashes++;continue;}if(c=='"'){result.Append('\\',slashes*2+1);result.Append(c);}else{result.Append('\\',slashes);result.Append(c);}slashes=0;}
  result.Append('\\',slashes*2);result.Append('"');return result.ToString();
 }
}
