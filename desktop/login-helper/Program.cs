using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Text;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

// Ventanita de inicio de sesión de Google de YTPremium PC.
//
//   YTPremiumLogin.exe <carpeta-temporal> <url-de-acceso> [proxy]
//   YTPremiumLogin.exe --selftest <carpeta-temporal>
//
// Usa el WebView2 (Edge) de Windows sin cambiar su identidad. Al terminar escribe
// UNA línea JSON en la salida estándar y se cierra:
//   {"status":"ok","cookies":[...]} | {"status":"cancelled"} | {"status":"error","message":"..."}
internal static class Program
{
    [STAThread]
    private static int Main(string[] args)
    {
        var selfTest = args.Length >= 2 && args[0] == "--selftest";
        if (!selfTest && args.Length < 2) return 2;

        Application.EnableVisualStyles();
        var form = selfTest
            ? new LoginForm(args[1], "about:blank", null, true)
            : new LoginForm(args[0], args[1], args.Length > 2 ? args[2] : null, false);
        Application.Run(form);

        var bytes = Encoding.UTF8.GetBytes(form.Result + "\n");
        using (var stdout = Console.OpenStandardOutput()) stdout.Write(bytes, 0, bytes.Length);
        return 0;
    }
}

internal sealed class LoginForm : Form
{
    private readonly WebView2 view = new WebView2 { Dock = DockStyle.Fill };
    private readonly string profileDir, startUrl, proxy;
    private readonly bool selfTest;
    private bool done;

    public string Result { get; private set; } = "{\"status\":\"cancelled\"}";

    public LoginForm(string profileDir, string startUrl, string proxy, bool selfTest)
    {
        this.profileDir = profileDir;
        this.startUrl = startUrl;
        this.proxy = proxy;
        this.selfTest = selfTest;

        Text = "Iniciar sesión — YTPremium (nueva)";
        ClientSize = new Size(520, 720);
        StartPosition = FormStartPosition.CenterScreen;
        try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }
        Controls.Add(view);
        Shown += async (_, __) => await Start();
    }

    private async Task Start()
    {
        try
        {
            if (selfTest) _ = Watchdog();
            Activate();

            // Sin "sesiones ligadas al dispositivo": las cookies se copian a otro
            // navegador (el de la app) y así no dejan de servir a las pocas horas.
            var arguments = "--disable-features=DeviceBoundSessions,EnableBoundSessionCredentials";
            if (!string.IsNullOrEmpty(proxy)) arguments += " --proxy-server=" + proxy;

            var environment = await CoreWebView2Environment.CreateAsync(
                null, profileDir, new CoreWebView2EnvironmentOptions(arguments));
            await view.EnsureCoreWebView2Async(environment);

            var core = view.CoreWebView2;
            core.NewWindowRequested += (_, e) => e.Handled = true;
            core.NavigationCompleted += async (_, e) => { if (e.IsSuccess) await CheckSignedIn(); };

            if (selfTest) await SelfTest();
            else core.Navigate(startUrl);
        }
        catch (Exception e)
        {
            Fail(e);
        }
    }

    private async Task Watchdog()
    {
        await Task.Delay(TimeSpan.FromSeconds(60));
        if (!done) Fail(new TimeoutException("la prueba no terminó"));
    }

    private async Task SelfTest()
    {
        var manager = view.CoreWebView2.CookieManager;
        var cookie = manager.CreateCookie("SAPISID", "prueba", ".youtube.com", "/");
        cookie.IsSecure = true;
        manager.AddOrUpdateCookie(cookie);
        var all = await manager.GetCookiesAsync(null);
        if (all.Count == 0) throw new InvalidOperationException("no se pudieron leer las cookies");
        Finish(Success(all));
    }

    // Google terminó cuando la ventana vuelve a una página de YouTube con sesión.
    private async Task CheckSignedIn()
    {
        if (done || selfTest) return;
        try
        {
            if (!Uri.TryCreate(view.CoreWebView2.Source, UriKind.Absolute, out var url)) return;
            var host = url.Host;
            var youtube = host == "youtube.com" || host == "www.youtube.com"
                || host == "m.youtube.com" || host == "music.youtube.com";
            if (!youtube || url.AbsolutePath.StartsWith("/signin")) return;

            var manager = view.CoreWebView2.CookieManager;
            var signedIn = false;
            foreach (var c in await manager.GetCookiesAsync("https://www.youtube.com/"))
                if (c.Name == "SAPISID") signedIn = true;
            if (!signedIn || done) return;

            Finish(Success(await manager.GetCookiesAsync(null)));
        }
        catch (Exception e)
        {
            Fail(e);
        }
    }

    private static string Success(List<CoreWebView2Cookie> cookies)
    {
        var json = new StringBuilder("{\"status\":\"ok\",\"cookies\":[");
        for (var i = 0; i < cookies.Count; i++)
        {
            var c = cookies[i];
            if (i > 0) json.Append(',');
            json.Append("{\"name\":").Append(Quote(c.Name))
                .Append(",\"value\":").Append(Quote(c.Value))
                .Append(",\"domain\":").Append(Quote(c.Domain))
                .Append(",\"path\":").Append(Quote(c.Path))
                .Append(",\"secure\":").Append(c.IsSecure ? "true" : "false")
                .Append(",\"httpOnly\":").Append(c.IsHttpOnly ? "true" : "false")
                .Append(",\"sameSite\":").Append(Quote(c.SameSite.ToString()));
            if (!c.IsSession)
            {
                var seconds = new DateTimeOffset(c.Expires.ToUniversalTime()).ToUnixTimeSeconds();
                json.Append(",\"expires\":").Append(seconds);
            }
            json.Append('}');
        }
        return json.Append("]}").ToString();
    }

    private static string Quote(string text)
    {
        var quoted = new StringBuilder("\"");
        foreach (var ch in text ?? "")
        {
            if (ch == '"' || ch == '\\') quoted.Append('\\').Append(ch);
            else if (ch < ' ') quoted.Append("\\u").Append(((int)ch).ToString("x4"));
            else quoted.Append(ch);
        }
        return quoted.Append('"').ToString();
    }

    private void Finish(string result)
    {
        if (done) return;
        done = true;
        Result = result;
        Close();
    }

    private void Fail(Exception e) =>
        Finish("{\"status\":\"error\",\"message\":" + Quote(e.GetType().Name + ": " + e.Message) + "}");
}
