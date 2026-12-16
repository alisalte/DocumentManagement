using System.Collections.Concurrent;
using NAPS2.Images;
using NAPS2.ImportExport;
using NAPS2.Images.Gdi;
using NAPS2.Images.Transforms;
using NAPS2.Pdf;
using NAPS2.Scan;

// DMS Scan Agent: serves the DMS web app from this PC's loopback interface only.
// Endpoints:
//   GET  /ping                    → health/probe
//   GET  /scanners                → list WIA/TWAIN/eSCL scanners on this machine
//   POST /scan                    → start a scan session (one ADF batch, or one flatbed page)
//   POST /jobs/{id}/scan          → scan another batch into the same session
//   POST /jobs/{id}/stop          → stop the running batch, keep scanned pages
//   GET  /jobs/{id}               → state + page count (polled while scanning)
//   GET  /jobs/{id}/pages/{n}     → page as JPEG (?thumb=1 for a small preview)
//   POST /jobs/{id}/pdf           → { "pages": [0,2,3] } → multi-page PDF of the kept pages
//   DELETE /jobs/{id}             → discard the session

var port = int.TryParse(Environment.GetEnvironmentVariable("DMS_SCAN_PORT"), out var parsed) ? parsed : 18773;

// PdfSharp (used for PDF export) needs legacy code pages such as WinAnsi (1252), which .NET
// only provides through this provider — otherwise export fails with "no data is available
// for encoding 1252".
System.Text.Encoding.RegisterProvider(System.Text.CodePagesEncodingProvider.Instance);

// The agent is meant to sit in the background (installed to run at logon). A second launch —
// by the user or by a duplicate startup entry — just exits instead of fighting over the port.
using var instance = new Mutex(true, "DmsScanAgent.SingleInstance", out var onlyInstance);
if (!onlyInstance)
{
    return;
}

// WinExe has no console; keep a small log next to the exe for troubleshooting.
var logPath = Path.Combine(
    Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
    "DmsScanAgent",
    "agent.log");
void Log(string message)
{
    try
    {
        Directory.CreateDirectory(Path.GetDirectoryName(logPath)!);
        File.AppendAllText(logPath, $"{DateTime.Now:yyyy-MM-dd HH:mm:ss} {message}{Environment.NewLine}");
    }
    catch
    {
        // Logging must never take the agent down.
    }
}

var builder = WebApplication.CreateBuilder(args);
builder.WebHost.ConfigureKestrel(options => options.ListenLocalhost(port));
builder.Logging.SetMinimumLevel(LogLevel.Warning);

var app = builder.Build();

app.Lifetime.ApplicationStarted.Register(() => Log($"listening on http://127.0.0.1:{port}"));
AppDomain.CurrentDomain.UnhandledException += (_, args) =>
    Log($"unhandled: {args.ExceptionObject}");

// The web app is served from the DMS server, so cross-origin calls land here. Loopback
// binding keeps the agent unreachable from the network; CORS stays open to any origin.
// Access-Control-Allow-Private-Network answers Chrome's Private Network Access preflight.
app.Use(async (context, next) =>
{
    context.Response.Headers["Access-Control-Allow-Origin"] =
        context.Request.Headers.Origin.FirstOrDefault() ?? "*";
    context.Response.Headers["Access-Control-Allow-Methods"] = "GET,POST,DELETE,OPTIONS";
    context.Response.Headers["Access-Control-Allow-Headers"] = "Content-Type";
    if (context.Request.Method == "OPTIONS")
    {
        context.Response.Headers["Access-Control-Allow-Private-Network"] = "true";
        context.Response.StatusCode = StatusCodes.Status204NoContent;
        return;
    }
    await next();
});

var jobs = new ConcurrentDictionary<string, ScanJob>();
// One scanner batch at a time per machine; a second batch waits rather than fighting the driver.
var scanLock = new SemaphoreSlim(1, 1);

app.MapGet("/ping", () => Results.Json(new { name = "dms-scan-agent", version = 2 }));

app.MapGet("/scanners", async () =>
{
    try
    {
        var devices = await ListDevices();
        return Results.Json(devices.Select(d => new
        {
            id = d.ID,
            name = d.Name,
            driver = d.Driver.ToString().ToLowerInvariant(),
        }));
    }
    catch (Exception error)
    {
        return Results.Json(new { error = error.Message }, statusCode: 500);
    }
});

app.MapPost("/scan", (ScanRequest request) =>
{
    var job = new ScanJob();
    jobs[job.Id] = job;
    _ = RunBatch(job, request);
    return Results.Json(new { jobId = job.Id });
});

app.MapPost("/jobs/{id}/scan", (string id, ScanRequest request) =>
{
    if (!jobs.TryGetValue(id, out var job)) return Results.NotFound();
    _ = RunBatch(job, request);
    return Results.Json(new { jobId = job.Id });
});

app.MapPost("/jobs/{id}/stop", (string id) =>
{
    if (!jobs.TryGetValue(id, out var job)) return Results.NotFound();
    job.Cancel();
    return Results.NoContent();
});

app.MapGet("/jobs/{id}", (string id) =>
{
    if (!jobs.TryGetValue(id, out var job)) return Results.NotFound();
    return Results.Json(job.Info());
});

app.MapGet("/jobs/{id}/pages/{n}", (string id, int n, bool thumb) =>
{
    if (!jobs.TryGetValue(id, out var job)) return Results.NotFound();
    ProcessedImage? page;
    lock (job.Gate)
    {
        page = n >= 0 && n < job.Pages.Count ? job.Pages[n] : null;
    }
    if (page == null) return Results.NotFound();
    try
    {
        var stream = new MemoryStream();
        // Some WIA drivers deliver pixel formats (e.g. 16-bit grayscale) that GDI+
        // cannot encode as JPEG ("Value does not fall within the expected range").
        // Normalize to 24-bit RGB before saving so every page is viewable/exportable.
        using var rendered = page.Render();
        using var rgb = rendered.PixelFormat is ImagePixelFormat.RGB24 or ImagePixelFormat.ARGB32
            ? rendered
            : rendered.CopyWithPixelFormat(ImagePixelFormat.RGB24);
        if (thumb && rgb.Width > 700)
        {
            var scale = 700.0 / rgb.Width;
            using var scaled = rgb.PerformTransform(new ScaleTransform(scale));
            scaled.Save(stream, ImageFileFormat.Jpeg);
        }
        else
        {
            rgb.Save(stream, ImageFileFormat.Jpeg);
        }
        return Results.File(stream.ToArray(), "image/jpeg");
    }
    catch (Exception error)
    {
        Log($"page render failed job={id} page={n} thumb={thumb}: {error.GetType().Name}: {error.Message}");
        return Results.Json(new { error = error.Message }, statusCode: 500);
    }
});

app.MapPost("/jobs/{id}/pdf", async (string id, PdfRequest request) =>
{
    if (!jobs.TryGetValue(id, out var job)) return Results.NotFound();
    List<ProcessedImage> selected;
    lock (job.Gate)
    {
        if (request.Pages.Count == 0 || request.Pages.Any(n => n < 0 || n >= job.Pages.Count))
        {
            return Results.BadRequest();
        }
        selected = request.Pages.Select(n => job.Pages[n]).ToList();
    }
    var path = Path.Combine(Path.GetTempPath(), $"dms-scan-{job.Id}.pdf");
    var imported = new List<ProcessedImage>();
    try
    {
        // The WIA driver can deliver pixel formats (e.g. 16-bit grayscale) that the GDI+
        // JPEG encoder cannot handle, which breaks PdfExporter's image embedding. Normalize
        // every page to RGB24 JPEG and re-import it; a plain RGB JPEG always exports cleanly.
        var importer = new ImageImporter(job.Context);
        foreach (var src in selected)
        {
            using var rendered = src.Render();
            using var rgb = rendered.PixelFormat is ImagePixelFormat.RGB24 or ImagePixelFormat.ARGB32
                ? rendered
                : rendered.CopyWithPixelFormat(ImagePixelFormat.RGB24);
            using var jpeg = new MemoryStream();
            rgb.Save(jpeg, ImageFileFormat.Jpeg);
            jpeg.Position = 0;
            await foreach (var image in importer.Import(jpeg))
            {
                imported.Add(image);
            }
        }
        var exporter = new PdfExporter(job.Context);
        await exporter.Export(path, imported);
        var bytes = await File.ReadAllBytesAsync(path);
        return Results.File(bytes, "application/pdf", "scan.pdf");
    }
    catch (Exception error)
    {
        Log($"pdf export failed job={id}: {error}");
        return Results.Json(new { error = error.Message }, statusCode: 500);
    }
    finally
    {
        foreach (var image in imported)
        {
            image.Dispose();
        }
        try { File.Delete(path); } catch { /* temp cleanup is best-effort */ }
    }
});

app.MapDelete("/jobs/{id}", (string id) =>
{
    if (!jobs.TryRemove(id, out var job)) return Results.NotFound();
    job.Cancel();
    job.DisposeSoon();
    return Results.NoContent();
});

// Drop finished sessions after a while so a forgotten dialog does not hold scanned pages.
_ = Task.Run(async () =>
{
    using var timer = new PeriodicTimer(TimeSpan.FromMinutes(1));
    while (await timer.WaitForNextTickAsync())
    {
        foreach (var (id, job) in jobs)
        {
            if (job.Expired() && jobs.TryRemove(id, out var removed))
            {
                removed.Cancel();
                removed.DisposeSoon();
            }
        }
    }
});

app.Logger.LogInformation("DMS Scan Agent listening on http://127.0.0.1:{Port}", port);
await app.RunAsync();
return;

static ScanningContext NewContext() => new(new GdiImageContext());

// Some WIA drivers (e.g. Brother DCP-L2540DW) deliver 16-bit grayscale scans that GDI+
// cannot process at all: even Render/Clone throw "Value does not fall within the expected
// range." Normalize every scanned page to a plain RGB24 JPEG-backed image up front so
// thumbnails and PDF export always have something they can encode.
async Task<ProcessedImage> NormalizeImage(ScanningContext context, ProcessedImage image)
{
    try
    {
        using var rendered = image.Render();
        if (rendered.PixelFormat is ImagePixelFormat.RGB24 or ImagePixelFormat.ARGB32)
        {
            return image.Clone();
        }
        using var rgb = rendered.CopyWithPixelFormat(ImagePixelFormat.RGB24);
        return await Reimport(context, rgb);
    }
    catch
    {
        // GDI+ can't touch the raw pixels either; copy them out manually (bitwise).
        if (image.Storage is not IMemoryImage raw)
        {
            throw;
        }
        Log("page needs raw bitwise conversion (GDI+ cannot render driver pixel format)");
        using var converted = CopyRawToRgb24(context.ImageContext, raw);
        return await Reimport(context, converted);
    }
}

async Task<ProcessedImage> Reimport(ScanningContext context, IMemoryImage image)
{
    using var jpeg = new MemoryStream();
    image.Save(jpeg, ImageFileFormat.Jpeg);
    jpeg.Position = 0;
    var importer = new ImageImporter(context);
    await foreach (var imported in importer.Import(jpeg))
    {
        return imported;
    }
    throw new InvalidOperationException("Image re-import produced no images");
}

unsafe IMemoryImage CopyRawToRgb24(ImageContext context, IMemoryImage source)
{
    var dest = context.Create(source.Width, source.Height, ImagePixelFormat.RGB24);
    try
    {
        dest.SetResolution(source.HorizontalResolution, source.VerticalResolution);
        using var srcLock = source.Lock(LockMode.ReadOnly, out var s);
        using var dstLock = dest.Lock(LockMode.WriteOnly, out var d);
        for (int y = 0; y < s.h; y++)
        {
            int sy = s.invertY ? s.h - 1 - y : y;
            int dy = d.invertY ? d.h - 1 - y : y;
            byte* sRow = (byte*)s.ptr + sy * s.stride;
            byte* dRow = (byte*)d.ptr + dy * d.stride;
            for (int x = 0; x < s.w; x++)
            {
                byte* sp = sRow + x * s.bytesPerPixel;
                byte* dp = dRow + x * d.bytesPerPixel;
                byte r, g, b;
                switch (s.bitsPerPixel)
                {
                    case 16:
                        // 16-bit grayscale (little-endian): the high byte carries the intensity
                        r = g = b = sp[1];
                        break;
                    case 8:
                        r = g = b = sp[s.rOff];
                        break;
                    case 1:
                        // 1bpp: bit set means white
                        r = g = b = (byte)(((sp[x >> 3] >> (7 - (x & 7))) & 1) == 1 ? 255 : 0);
                        break;
                    default:
                        r = sp[s.rOff];
                        g = sp[s.gOff];
                        b = sp[s.bOff];
                        break;
                }
                dp[d.rOff] = r;
                dp[d.gOff] = g;
                dp[d.bOff] = b;
            }
        }
        return dest;
    }
    catch
    {
        dest.Dispose();
        throw;
    }
}

static async Task<List<ScanDevice>> ListDevices()
{
    using var context = NewContext();
    var controller = new ScanController(context);
    var devices = new List<ScanDevice>();
    // WIA covers modern USB scanners including ADF feeders; TWAIN adds older driver-only
    // models; eSCL talks to network scanners (AirScan/WSD) directly over HTTP and often
    // works where the WIA network bridge fails. Each enumeration can take seconds and may
    // fail when no device of that kind is reachable.
    foreach (var driver in new[] { Driver.Wia, Driver.Twain, Driver.Escl })
    {
        try
        {
            await foreach (var device in controller.GetDevices(driver))
            {
                devices.Add(device);
            }
        }
        catch
        {
            // No devices or driver problems for this kind — keep whatever the others found.
        }
    }
    return devices;
}

async Task RunBatch(ScanJob job, ScanRequest request)
{
    job.Touch();
    CancellationToken token;
    lock (job.Gate)
    {
        job.State = "scanning";
        job.Error = null;
        job.BatchCts = new CancellationTokenSource();
        token = job.BatchCts.Token;
    }

    await scanLock.WaitAsync();
    try
    {
        using var context = NewContext();
        var controller = new ScanController(context) { PropagateErrors = true };
        var devices = new List<ScanDevice>();
        foreach (var driver in new[] { Driver.Wia, Driver.Twain, Driver.Escl })
        {
            try
            {
                await foreach (var found in controller.GetDevices(driver).WithCancellation(token))
                {
                    devices.Add(found);
                }
            }
            catch (OperationCanceledException) { throw; }
            catch { /* keep looking through the other drivers */ }
        }

        var chosen = devices.FirstOrDefault(d => d.ID == request.DeviceId) ?? devices.FirstOrDefault();
        if (chosen == null)
        {
            lock (job.Gate)
            {
                job.State = "error";
                job.Error = "no-scanner";
            }
            Log("scan failed: no scanner found");
            return;
        }

        // A network scanner often appears under both WIA and TWAIN, and on many devices only
        // one of the drivers can actually transfer a page. Try the selected device first, then
        // fall back to the same-named device through the other driver before giving up.
        var candidates = devices.Where(d => d.ID == chosen.ID)
            .Concat(devices.Where(d => d.Name == chosen.Name && d.ID != chosen.ID));

        Exception? failure = null;
        foreach (var device in candidates)
        {
            // "The selected scanner is busy" is usually a transient WIA lock left behind by a
            // previous attempt — a short wait and one retry clears it.
            for (var attempt = 1; attempt <= 2; attempt++)
            {
                try
                {
                    var options = new ScanOptions
                    {
                        Device = device,
                        Driver = device.Driver,
                        Dpi = request.Dpi is >= 75 and <= 1200 ? request.Dpi.Value : 300,
                        PaperSource = request.Source switch
                        {
                            "feeder" => PaperSource.Feeder,   // رولی: every sheet until the tray is empty
                            "flatbed" => PaperSource.Flatbed, // شیشه‌ای: a single page
                            _ => PaperSource.Auto,
                        },
                        BitDepth = request.Color switch
                        {
                            "gray" => BitDepth.Grayscale,
                            "bw" => BitDepth.BlackAndWhite,
                            _ => BitDepth.Color,
                        },
                    };

                    await foreach (var image in controller.Scan(options, token))
                    {
                        var safe = await NormalizeImage(context, image);
                        image.Dispose();
                        job.Touch();
                        lock (job.Gate)
                        {
                            job.Pages.Add(safe);
                        }
                    }
                    lock (job.Gate)
                    {
                        job.State = "idle";
                    }
                    return;
                }
                catch (OperationCanceledException)
                {
                    lock (job.Gate)
                    {
                        job.State = "idle";
                    }
                    return;
                }
                catch (Exception error)
                {
                    failure = error;
                    // Full ToString: NAPS2 wraps the real driver failure (e.g. the WIA error
                    // code) in an inner exception, which the plain message hides.
                    Log($"scan attempt {attempt} failed [{device.Driver}] {device.Name}:{Environment.NewLine}{error}");
                    if (attempt == 1 && error.Message.Contains("busy", StringComparison.OrdinalIgnoreCase))
                    {
                        await Task.Delay(TimeSpan.FromSeconds(3), token);
                        continue;
                    }
                    break;
                }
            }
        }

        lock (job.Gate)
        {
            job.State = "error";
            job.Error = failure?.Message ?? "scan failed";
        }
    }
    catch (OperationCanceledException)
    {
        lock (job.Gate)
        {
            job.State = "idle";
        }
    }
    finally
    {
        scanLock.Release();
    }
}

sealed record ScanRequest(string? DeviceId, string? Source, int? Dpi, string? Color);

sealed record PdfRequest(List<int> Pages);

sealed class ScanJob : IDisposable
{
    public string Id { get; } = Guid.NewGuid().ToString("N");
    public object Gate { get; } = new();
    // The context that owns the scanned pages; kept alive for the whole session and used
    // again by the PDF exporter.
    public ScanningContext Context { get; } = new(new GdiImageContext());
    public List<ProcessedImage> Pages { get; } = new();
    public string State = "scanning";
    public string? Error;
    public CancellationTokenSource? BatchCts;
    private DateTime _lastTouched = DateTime.UtcNow;

    public void Touch() => _lastTouched = DateTime.UtcNow;

    public void Cancel()
    {
        lock (Gate)
        {
            BatchCts?.Cancel();
        }
    }

    public object Info()
    {
        lock (Gate)
        {
            return new { id = Id, state = State, error = Error, pageCount = Pages.Count };
        }
    }

    public bool Expired()
    {
        lock (Gate)
        {
            // Sessions expire 15 minutes after the last activity, but never mid-scan.
            return State != "scanning" && DateTime.UtcNow - _lastTouched > TimeSpan.FromMinutes(15);
        }
    }

    // Disposal may run while a batch is still unwinding; defer slightly to avoid touching
    // driver objects mid-transfer.
    public void DisposeSoon() => _ = Task.Run(async () =>
    {
        await Task.Delay(TimeSpan.FromSeconds(5));
        Dispose();
    });

    public void Dispose()
    {
        lock (Gate)
        {
            foreach (var page in Pages) page.Dispose();
            Pages.Clear();
            BatchCts?.Dispose();
            Context.Dispose();
        }
    }
}
