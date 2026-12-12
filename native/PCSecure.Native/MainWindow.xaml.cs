using System.Diagnostics;
using System.IO;
using System.Text;
using System.Text.Json;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Threading;

namespace PCSecure.Native;

public partial class MainWindow : Window
{
    private readonly DispatcherTimer storageTimer = new() { Interval = TimeSpan.FromSeconds(5) };
    private readonly CancellationTokenSource lifetime = new();
    private JsonElement? hardware;
    private JsonElement? storage;
    private bool hardwareLoading;
    private bool storageLoading;
    private string selectedPage = "summary";

    public MainWindow()
    {
        InitializeComponent();
        storageTimer.Tick += async (_, _) => await LoadStorageAsync();
        InitializeMonitor();
    }

    private async void Window_Loaded(object sender, RoutedEventArgs e)
    {
        await LoadBenchmarkHistoryAsync();
        await LoadHardwareAsync();
    }

    private void Window_Closed(object? sender, EventArgs e)
    {
        storageTimer.Stop();
        monitorTimer.Stop();
        benchmarkCancellation?.Cancel();
        lifetime.Cancel();
    }

    private async void Refresh_Click(object sender, RoutedEventArgs e)
    {
        if (selectedPage == "monitor") SampleMonitor();
        else if (selectedPage == "activity") await LoadActivityAsync();
        else if (selectedPage == "benchmark") ShowBenchmark();
        else if (selectedPage == "storage") await LoadStorageAsync();
        else await LoadHardwareAsync();
    }

    private async void Navigation_SelectedItemChanged(object sender, RoutedPropertyChangedEventArgs<object> e)
    {
        if (!IsLoaded) return;
        if (e.NewValue is not TreeViewItem { Tag: string page } item) return;
        selectedPage = page;
        if (page != "benchmark") benchmarkCancellation?.Cancel();
        PageTitle.Text = item.Header.ToString();
        storageTimer.Stop();
        UpdateMonitorState();
        ShowSelectedPage();
        if (page == "storage" && IsLoaded)
        {
            await LoadStorageAsync();
            if (selectedPage == "storage" && CanUpdate && !lifetime.IsCancellationRequested) storageTimer.Start();
        }
        else if (page == "activity") await LoadActivityAsync();
    }

    private async Task LoadHardwareAsync()
    {
        if (hardwareLoading) return;
        hardwareLoading = true;
        RefreshButton.IsEnabled = false;
        StatusText.Text = "Donanım bilgileri okunuyor...";
        try
        {
            hardware = await RunInventoryAsync("windows-hardware.ps1", lifetime.Token);
            if (selectedPage != "storage" && selectedPage != "monitor" && selectedPage != "activity" && selectedPage != "benchmark")
                StatusText.Text = $"Donanım güncellendi: {DateTime.Now:T}";
            if (selectedPage != "storage" && selectedPage != "monitor" && selectedPage != "activity" && selectedPage != "benchmark") ShowSelectedPage();
        }
        catch (OperationCanceledException) when (lifetime.IsCancellationRequested) { }
        catch (Exception ex)
        {
            if (selectedPage is not ("storage" or "monitor" or "activity" or "benchmark"))
                StatusText.Text = $"Donanım bilgileri alınamadı: {ex.Message}";
        }
        finally
        {
            hardwareLoading = false;
            RefreshButton.IsEnabled = true;
        }
    }

    private async Task LoadStorageAsync()
    {
        if (storageLoading) return;
        storageLoading = true;
        try
        {
            storage = await RunInventoryAsync("windows-storage.ps1", lifetime.Token);
            if (selectedPage == "storage")
            {
                StatusText.Text = $"Depolama güncellendi: {DateTime.Now:T} · 5 saniyede bir yenilenir";
                ShowSelectedPage();
            }
        }
        catch (OperationCanceledException) when (lifetime.IsCancellationRequested) { }
        catch (Exception ex)
        {
            if (selectedPage == "storage") StatusText.Text = $"Depolama bilgileri alınamadı: {ex.Message}";
        }
        finally { storageLoading = false; }
    }

    private static async Task<JsonElement> RunInventoryAsync(string scriptName, CancellationToken cancellationToken)
    {
        var scriptPath = Path.Combine(AppContext.BaseDirectory, "Scripts", scriptName);
        var info = new ProcessStartInfo("powershell.exe")
        {
            UseShellExecute = false,
            CreateNoWindow = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            StandardOutputEncoding = Encoding.UTF8,
            StandardErrorEncoding = Encoding.UTF8
        };
        foreach (var argument in new[] { "-NoLogo", "-NoProfile", "-NonInteractive", "-File", scriptPath })
            info.ArgumentList.Add(argument);
        using var process = Process.Start(info) ?? throw new InvalidOperationException("Windows sorgusu başlatılamadı.");
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        timeout.CancelAfter(TimeSpan.FromSeconds(15));
        var stdout = process.StandardOutput.ReadToEndAsync(timeout.Token);
        var stderr = process.StandardError.ReadToEndAsync(timeout.Token);
        try { await process.WaitForExitAsync(timeout.Token); }
        catch (OperationCanceledException)
        {
            if (!process.HasExited) process.Kill(entireProcessTree: true);
            if (cancellationToken.IsCancellationRequested) throw;
            throw new TimeoutException("Windows sorgusu zaman aşımına uğradı.");
        }
        if (process.ExitCode != 0) throw new InvalidOperationException((await stderr).Trim());
        using var document = JsonDocument.Parse(await stdout);
        return document.RootElement.Clone();
    }

    private void ShowSelectedPage()
    {
        if (DetailsList is null) return;
        DetailsList.Visibility = selectedPage is "monitor" or "activity" or "benchmark" ? Visibility.Collapsed : Visibility.Visible;
        MonitorPanel.Visibility = selectedPage == "monitor" ? Visibility.Visible : Visibility.Collapsed;
        ActivityPanel.Visibility = selectedPage == "activity" ? Visibility.Visible : Visibility.Collapsed;
        BenchmarkPanel.Visibility = selectedPage == "benchmark" ? Visibility.Visible : Visibility.Collapsed;
        if (selectedPage is "monitor" or "activity" or "benchmark") return;
        var rows = new List<DetailRow>();
        if (selectedPage == "storage")
        {
            if (storage is { } data)
            {
                AddArray(rows, data, "disks", "Fiziksel disk");
                AddArray(rows, data, "volumes", "Sürücü");
            }
        }
        else if (hardware is { } data)
        {
            switch (selectedPage)
            {
                case "summary":
                    AddObject(rows, data, "cpu", "İşlemci");
                    AddObject(rows, data, "mainboard", "Anakart");
                    AddObject(rows, data, "memory", "Bellek");
                    AddArray(rows, data, "graphics", "Ekran kartı");
                    AddObject(rows, data, "about", "Sistem");
                    break;
                case "graphics": AddArray(rows, data, "graphics", "Ekran kartı"); break;
                case "memory":
                    AddObject(rows, data, "memory", "Bellek");
                    if (data.TryGetProperty("memory", out var memory)) AddArray(rows, memory, "modules", "Bellek modülü");
                    break;
                default: AddObject(rows, data, selectedPage, PageTitle.Text); break;
            }
        }
        DetailsList.ItemsSource = rows;
    }

    private static void AddObject(List<DetailRow> rows, JsonElement parent, string key, string heading)
    {
        if (!parent.TryGetProperty(key, out var item) || item.ValueKind != JsonValueKind.Object) return;
        foreach (var property in item.EnumerateObject())
        {
            if (property.Value.ValueKind is JsonValueKind.Object or JsonValueKind.Array) continue;
            var value = property.Value.ToString();
            if (property.Name.EndsWith("Bytes", StringComparison.Ordinal) && property.Value.ValueKind == JsonValueKind.Number &&
                property.Value.TryGetInt64(out var bytes)) value = $"{bytes / 1073741824d:F1} GB";
            rows.Add(new DetailRow($"{heading} · {Translate(property.Name)}", string.IsNullOrWhiteSpace(value) ? "Bilgi alınamadı" : value));
        }
    }

    private static void AddArray(List<DetailRow> rows, JsonElement parent, string key, string heading)
    {
        if (!parent.TryGetProperty(key, out var items) || items.ValueKind != JsonValueKind.Array) return;
        var index = 0;
        foreach (var item in items.EnumerateArray())
        {
            index++;
            if (item.ValueKind != JsonValueKind.Object) continue;
            using var wrapper = JsonDocument.Parse($"{{\"item\":{item.GetRawText()}}}");
            AddObject(rows, wrapper.RootElement, "item", $"{heading} {index}");
        }
    }

    private static string Translate(string key) => key switch
    {
        "name" => "Ad", "vendor" or "manufacturer" => "Üretici", "model" => "Model",
        "family" => "Aile", "stepping" => "Stepping", "socket" => "Soket",
        "speedGHz" => "Anlık hız (GHz)", "maxSpeedGHz" => "Maksimum hız (GHz)",
        "minSpeedGHz" => "Minimum hız (GHz)", "multiplier" => "Çarpan",
        "cores" => "Fiziksel çekirdek", "threads" => "Mantıksal işlemci",
        "version" => "Sürüm", "chipset" => "Yonga seti", "biosVendor" => "BIOS üreticisi",
        "biosVersion" => "BIOS sürümü", "biosDate" => "BIOS tarihi",
        "totalBytes" => "Toplam kapasite", "availableBytes" => "Kullanılabilir",
        "sizeBytes" => "Kapasite", "freeBytes" => "Boş alan", "type" => "Tür",
        "speedMHz" => "Hız (MHz)", "formFactor" => "Form faktörü",
        "vramMB" => "VRAM (MB)", "driverVersion" => "Sürücü sürümü",
        "mediaType" => "Disk türü", "busType" => "Bağlantı", "healthStatus" => "Sağlık durumu",
        "deviceId" => "Sürücü harfi", "driveType" => "Sürücü türü", "label" => "Etiket",
        "fileSystem" => "Dosya sistemi", "operatingSystem" => "İşletim sistemi",
        "architecture" => "Mimari", _ => key
    };

    public sealed record DetailRow(string Name, string Value);
}
