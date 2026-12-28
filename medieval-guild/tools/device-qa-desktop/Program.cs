using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using System.Windows.Forms;
internal static class Program {
 [STAThread] static void Main() {
  ApplicationConfiguration.Initialize();
  var root=Path.Combine(AppContext.BaseDirectory,"assets");
  var entry=Path.Combine(root,"tools","device-qa-dashboard.html");
  if(!File.Exists(entry)){MessageBox.Show("Dashboard assets missing. Build the approved dashboard package first.");return;}
  using var form=new Form {Text="DARK ENGINE Device QA",Width=1280,Height=800};
  using var web=new WebView2 {Dock=DockStyle.Fill};
  form.Controls.Add(web);
  form.Shown+=async (_,_)=>{
   try {
    await web.EnsureCoreWebView2Async();
    var core=web.CoreWebView2;
    core.Settings.AreHostObjectsAllowed=false;
    core.Settings.IsWebMessageEnabled=false;
    core.Settings.AreDevToolsEnabled=false;
    core.SetVirtualHostNameToFolderMapping("deviceqa.local",root,CoreWebView2HostResourceAccessKind.DenyCors);
    core.NavigationStarting+=(_,e)=>{if(!Allowed(e.Uri))e.Cancel=true;};
    core.NewWindowRequested+=(_,e)=>e.Handled=true;
    core.PermissionRequested+=(_,e)=>e.State=CoreWebView2PermissionState.Deny;
    core.Navigate("https://deviceqa.local/tools/device-qa-dashboard.html");
   }catch(Exception ex){MessageBox.Show("WebView2 initialization failed: "+ex.Message);}
  };
  Application.Run(form);
 }
 static bool Allowed(string value)=>Uri.TryCreate(value,UriKind.Absolute,out var uri)&&uri.Scheme=="https"&&uri.Host=="deviceqa.local"&&uri.IsDefaultPort&&string.IsNullOrEmpty(uri.UserInfo);
}
