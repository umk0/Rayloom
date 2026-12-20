using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Security.Cryptography;
using System.Security.Principal;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;

// The bootstrap exits after starting the lighting owner or the native tray.
class RayloomAgentLauncher {
 [STAThread] static int Main(string[] args) {
  string data=Environment.GetEnvironmentVariable("RAYLOOM_USER_DATA")??Environment.GetEnvironmentVariable("LUMEN_USER_DATA");
  if(string.IsNullOrEmpty(data))data=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"user-data");
  bool silent=Array.IndexOf(args,"--silent")>=0, checkOnly=Array.IndexOf(args,"--check-only")>=0;
  string root=Path.GetFullPath(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,".."));
  try {
   data=Path.GetFullPath(data);
   string mode=null,sourceManifest=null;bool requireElevated=false, ensureTray=false, tray=false, dismissTray=false;
   for(int i=0;i<args.Length;i++) {
    if(args[i]=="--data"||args[i]=="--mode") {
     string key=args[i];if(++i>=args.Length)throw new ArgumentException("Missing value for "+key);
     if(key=="--data") {if(args[i].Length<3||!char.IsLetter(args[i][0])||args[i][1]!=':'||(args[i][2]!='\\'&&args[i][2]!='/'))throw new ArgumentException("Data directory must be an absolute local Windows path");data=Path.GetFullPath(args[i]);}
     else {mode=args[i];if(mode!="hardware"&&mode!="virtual")throw new ArgumentException("Invalid lighting mode");}
    } else if(args[i]=="--require-elevated")requireElevated=true;
    else if(args[i]=="--ensure-tray")ensureTray=true;
    else if(args[i]=="--tray")tray=true;
    else if(args[i]=="--dismiss-tray")dismissTray=true;
    else if(args[i]=="--protected-startup") {
     if(++i>=args.Length||!Path.IsPathRooted(args[i])||Path.GetFileName(args[i])!="release.json")
      throw new ArgumentException("Invalid source release manifest");
     sourceManifest=args[i];
    }
    else if(args[i]!="--silent"&&args[i]!="--check-only")throw new ArgumentException("Unknown launcher argument: "+args[i]);
   }
   if(data.StartsWith(@"\\",StringComparison.Ordinal))throw new ArgumentException("Data directory must be local");
   if((tray||ensureTray||dismissTray)&&(requireElevated||sourceManifest!=null))throw new ArgumentException("The editor tray runs in the interactive user session.");
   if((requireElevated||sourceManifest!=null)&&!new WindowsPrincipal(WindowsIdentity.GetCurrent()).IsInRole(WindowsBuiltInRole.Administrator))
    throw new InvalidOperationException("native.agentElevation");
   string node=Path.Combine(root,"runtime","node","node.exe"),agent=Path.Combine(root,"desktop","runtime-agent.mjs");
   if(!File.Exists(node)||!File.Exists(agent))throw new FileNotFoundException("native.agentMissing");
   if(checkOnly)return 0;
   if(sourceManifest!=null)return RunProtectedStartup(root,data,sourceManifest);
   if(dismissTray){DismissTray(data);return 0;}
   if(tray){RunTray(root,data,node);return 0;}
   if(ensureTray){EnsureTray(root,data);return 0;}
   if(mode==null&&!requireElevated){Start(node,Quote(Path.Combine(root,"desktop","startup-agent.mjs"))+" --data "+Quote(data),root,data,true);return 0;}
   var start=new ProcessStartInfo(node);
   start.Arguments=Quote(agent)+" --data "+Quote(data)+(mode==null?"":" --mode "+Quote(mode));
   start.WorkingDirectory=root;start.UseShellExecute=false;start.CreateNoWindow=true;
   start.EnvironmentVariables.Remove("ELECTRON_RUN_AS_NODE");
   // runtime-agent binds its deterministic per-data-directory pipe before it
   // starts a core. That bind, not a stale PID file, enforces single ownership.
   using(var child=Process.Start(start)) {if(child==null)throw new InvalidOperationException("native.agentLaunchFailed");}
   return 0;
  } catch(Exception error){
   if(!checkOnly)try{Directory.CreateDirectory(data);File.AppendAllText(Path.Combine(data,"launcher.log"),DateTime.UtcNow.ToString("o")+" "+error.Message+Environment.NewLine,Encoding.UTF8);}catch{}
   if(!silent){
    var labels=NativeLocale.Load(root,data);
    MessageBox.Show(labels.Get(error.Message,error.Message),labels.Get("native.agentWindow","Rayloom — background startup"),MessageBoxButtons.OK,MessageBoxIcon.Error);
   }
   return 1;
  }
 }
 static int RunProtectedStartup(string root,string data,string manifest){
  var system=Environment.GetFolderPath(Environment.SpecialFolder.System);
  var runner=Path.Combine(root,"scripts","run-protected-agent.ps1");
  var arguments="-NoProfile -NonInteractive -ExecutionPolicy Bypass -File "+Quote(runner)+" -SourceManifest "+Quote(manifest)+" -DataDir "+Quote(data);
  var start=new ProcessStartInfo(Path.Combine(system,"WindowsPowerShell","v1.0","powershell.exe"),arguments);
  start.WorkingDirectory=root;
  start.UseShellExecute=false;
  start.CreateNoWindow=true;
  using(var child=Process.Start(start)){
   if(child==null)throw new InvalidOperationException("native.agentLaunchFailed");
   child.WaitForExit();
   return child.ExitCode;
  }
 }
 static void Start(string executable,string arguments,string directory,string data,bool hidden){
  var start=new ProcessStartInfo(executable,arguments);
  start.WorkingDirectory=directory;start.UseShellExecute=false;start.CreateNoWindow=hidden;
  start.EnvironmentVariables.Remove("ELECTRON_RUN_AS_NODE");
  start.EnvironmentVariables["RAYLOOM_USER_DATA"]=data;
  using(var child=Process.Start(start)){if(child==null)throw new InvalidOperationException("native.launchFailed");}
 }
 static string TrayName(string data){
  string suffix;
  using(var sha=SHA256.Create())suffix=BitConverter.ToString(sha.ComputeHash(Encoding.UTF8.GetBytes(data.TrimEnd('\\','/').ToUpperInvariant()))).Replace("-","");
  return @"Local\Rayloom-Tray-"+suffix;
 }
 static void EnsureTray(string root,string data){
  using(var ready=new EventWaitHandle(false,EventResetMode.ManualReset,TrayName(data)+"-Ready")){
   if(ready.WaitOne(0))return;
   Start(Application.ExecutablePath,"--tray --silent --data "+Quote(data),root,data,true);
   if(!ready.WaitOne(5000))throw new TimeoutException("The Rayloom tray did not start.");
  }
 }
 static void DismissTray(string data){
  var name=TrayName(data);
  try{
   using(var exit=EventWaitHandle.OpenExisting(name+"-Exit"))
   using(var mutex=Mutex.OpenExisting(name)){
    exit.Set();
    try{if(!mutex.WaitOne(6000))throw new TimeoutException("Rayloom tray did not exit.");}
    catch(AbandonedMutexException){}
    mutex.ReleaseMutex();
   }
  }catch(WaitHandleCannotBeOpenedException){}
 }
 static void RunTray(string root,string data,string node){
  var name=TrayName(data);
  bool created;
  using(var mutex=new Mutex(true,name,out created)){
   if(!created)return;
   using(var exit=new EventWaitHandle(false,EventResetMode.ManualReset,name+"-Exit"))
   using(var ready=new EventWaitHandle(false,EventResetMode.ManualReset,name+"-Ready"))
   using(var context=new ApplicationContext())
   using(var menu=new ContextMenuStrip())
   using(var icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath))
   using(var tray=new NotifyIcon())
   using(var timer=new System.Windows.Forms.Timer()){
    Action<string> command=action=>Start(node,Quote(Path.Combine(root,"desktop","startup-agent.mjs"))+" --data "+Quote(data)+" "+action,root,data,true);
    Action open=()=>{
     var launcher=Path.GetFullPath(Path.Combine(root,"..","Rayloom.exe"));
     if(File.Exists(launcher)){Start(launcher,"",Path.GetDirectoryName(launcher),data,false);return;}
     Start(Path.Combine(root,"node_modules","electron","dist","electron.exe"),Quote(root),root,data,false);
    };
    Action<Action> safe=action=>{try{action();}catch(Exception error){tray.ShowBalloonTip(5000,"Rayloom",error.Message,ToolTipIcon.Error);}};
    // The catalog is next to the ordinary launcher. No Chromium is loaded by the tray.
    var labels=NativeLocale.Load(root,data);
    var openItem=menu.Items.Add(labels.Get("tray.open","Open Rayloom"),null,delegate{safe(open);});
    var pauseItem=menu.Items.Add(labels.Get("tray.pause","Pause lighting"),null,delegate{safe(()=>command("--pause"));});
    menu.Items.Add(new ToolStripSeparator());
    var quitItem=menu.Items.Add(labels.Get("tray.quit","Exit Rayloom"),null,delegate{safe(()=>command("--quit"));});
    menu.Opening+=delegate{var current=NativeLocale.Load(root,data);openItem.Text=current.Get("tray.open","Open Rayloom");pauseItem.Text=current.Get("tray.pause","Pause lighting");quitItem.Text=current.Get("tray.quit","Exit Rayloom");};
    tray.Icon=icon??SystemIcons.Application;tray.Text="Rayloom";tray.ContextMenuStrip=menu;
    tray.MouseClick+=delegate(object sender,MouseEventArgs e){if(e.Button==MouseButtons.Left)safe(open);};
    int misses=0;
    timer.Interval=2000;
    timer.Tick+=delegate{if(exit.WaitOne(0)){context.ExitThread();return;}if(HasOwner(data))misses=0;else if(++misses>=15)context.ExitThread();};
    timer.Start();tray.Visible=true;ready.Set();
    try{Application.Run(context);}
    finally{ready.Reset();tray.Visible=false;}
   }
   mutex.ReleaseMutex();
  }
 }
 static bool HasOwner(string data){
  try{
   var file=Path.Combine(data,"runtime.json");
   if(new FileInfo(file).Length>65536)return false;
   var match=Regex.Match(File.ReadAllText(file),"\"pid\"\\s*:\\s*(\\d+)");int owner;
   if(!match.Success||!Int32.TryParse(match.Groups[1].Value,out owner))return false;
   using(var process=Process.GetProcessById(owner))return process.ProcessName.Equals("node",StringComparison.OrdinalIgnoreCase);
  }catch(System.ComponentModel.Win32Exception){return true;}catch(IOException){return false;}catch(ArgumentException){return false;}catch(UnauthorizedAccessException){return false;}
 }
 // Windows argv quoting, including paths ending in a backslash and quotes.
 static string Quote(string value){
  var result=new StringBuilder("\"");int slashes=0;
  foreach(char c in value){if(c=='\\'){slashes++;continue;}if(c=='"'){result.Append('\\',slashes*2+1);result.Append(c);}else{result.Append('\\',slashes);result.Append(c);}slashes=0;}
  result.Append('\\',slashes*2);result.Append('"');return result.ToString();
 }
}
