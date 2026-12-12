using System.ComponentModel;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Threading;
using Microsoft.Win32;

namespace PCSecure.Native;

public partial class MainWindow
{
    private readonly DispatcherTimer monitorTimer = new() { Interval = TimeSpan.FromMilliseconds(1200) };
    private readonly List<MonitorSample> monitorSamples = [];
    private CpuTimes? previousCpu;
    private bool monitorPaused;

    private bool CanUpdate => IsVisible && WindowState != WindowState.Minimized;

    private void InitializeMonitor()
    {
        monitorTimer.Tick += (_, _) => SampleMonitor();
    }

    private void Window_StateChanged(object? sender, EventArgs e) => UpdateVisibilityState();
    private void Window_IsVisibleChanged(object sender, DependencyPropertyChangedEventArgs e) => UpdateVisibilityState();

    private void UpdateVisibilityState()
    {
        if (!IsLoaded || lifetime.IsCancellationRequested) return;
        if (!CanUpdate)
        {
            storageTimer.Stop();
            benchmarkCancellation?.Cancel();
        }
        else if (selectedPage == "storage") storageTimer.Start();
        UpdateMonitorState();
    }

    private void UpdateMonitorState()
    {
        monitorTimer.Stop();
        previousCpu = null;
        if (selectedPage == "monitor" && CanUpdate && !monitorPaused && !lifetime.IsCancellationRequested)
        {
            SampleMonitor();
            monitorTimer.Start();
        }
    }

    private void SampleMonitor()
    {
        try
        {
            if (!GetSystemTimes(out var idle, out var kernel, out var user))
                throw new Win32Exception(Marshal.GetLastWin32Error());
            var memory = new MemoryStatus { Length = (uint)Marshal.SizeOf<MemoryStatus>() };
            if (!GlobalMemoryStatusEx(ref memory))
                throw new Win32Exception(Marshal.GetLastWin32Error());
            if (memory.TotalPhysical == 0 || memory.AvailablePhysical > memory.TotalPhysical)
                throw new InvalidOperationException("Windows geçersiz bellek bilgisi döndürdü.");

            var current = new CpuTimes(idle.Value, kernel.Value, user.Value);
            if (previousCpu is { } previous && MonitorData.CpuPercent(previous, current) is { } cpu)
            {
                    var ram = 100d * (memory.TotalPhysical - memory.AvailablePhysical) / memory.TotalPhysical;
                    monitorSamples.Add(new MonitorSample(DateTimeOffset.Now, cpu, ram));
                    if (monitorSamples.Count > 60) monitorSamples.RemoveAt(0);
                    MonitorValues.Text = $"CPU: %{cpu:F1}     RAM: %{ram:F1} ({(memory.TotalPhysical - memory.AvailablePhysical) / 1073741824d:F1} / {memory.TotalPhysical / 1073741824d:F1} GB)";
                    MonitorStats.Text = $"CPU min/ort/maks: %{monitorSamples.Min(s => s.Cpu):F1} / %{monitorSamples.Average(s => s.Cpu):F1} / %{monitorSamples.Max(s => s.Cpu):F1}    RAM min/ort/maks: %{monitorSamples.Min(s => s.Memory):F1} / %{monitorSamples.Average(s => s.Memory):F1} / %{monitorSamples.Max(s => s.Memory):F1}";
                    StatusText.Text = $"Canlı izleme güncellendi: {DateTime.Now:T}";
                    DrawMonitorGraph();
            }
            previousCpu = current;
        }
        catch (Exception ex) when (ex is Win32Exception or InvalidOperationException)
        {
            previousCpu = null;
            StatusText.Text = $"Canlı izleme başarısız: {ex.Message}";
        }
    }

    private void DrawMonitorGraph()
    {
        var cpu = new PointCollection();
        var memory = new PointCollection();
        for (var i = 0; i < monitorSamples.Count; i++)
        {
            var x = i * MonitorGraph.ActualWidth / 59;
            cpu.Add(new Point(x, MonitorGraph.ActualHeight * (1 - monitorSamples[i].Cpu / 100)));
            memory.Add(new Point(x, MonitorGraph.ActualHeight * (1 - monitorSamples[i].Memory / 100)));
        }
        CpuLine.Points = cpu;
        MemoryLine.Points = memory;
    }

    private void MonitorGraph_SizeChanged(object sender, SizeChangedEventArgs e) => DrawMonitorGraph();

    private void MonitorPause_Click(object sender, RoutedEventArgs e)
    {
        monitorPaused = !monitorPaused;
        MonitorPauseButton.Content = monitorPaused ? "Devam et" : "Duraklat";
        StatusText.Text = monitorPaused ? "Canlı izleme duraklatıldı." : "Canlı izleme devam ediyor.";
        UpdateMonitorState();
    }

    private void MonitorClear_Click(object sender, RoutedEventArgs e)
    {
        monitorSamples.Clear();
        MonitorValues.Text = "Ölçüm bekleniyor...";
        MonitorStats.Text = "";
        DrawMonitorGraph();
    }

    private void MonitorInterval_SelectionChanged(object sender, SelectionChangedEventArgs e)
    {
        if (MonitorInterval.SelectedItem is ComboBoxItem { Tag: string value } &&
            int.TryParse(value, out var milliseconds))
            monitorTimer.Interval = TimeSpan.FromMilliseconds(milliseconds);
    }

    private async void MonitorExport_Click(object sender, RoutedEventArgs e)
    {
        var dialog = new SaveFileDialog { Filter = "CSV dosyası (*.csv)|*.csv", FileName = "pcsecure-izleme.csv" };
        if (dialog.ShowDialog(this) != true) return;
        var csv = MonitorData.ToCsv(monitorSamples);
        try
        {
            await File.WriteAllTextAsync(dialog.FileName, csv, new UTF8Encoding(true), lifetime.Token);
            StatusText.Text = "İzleme geçmişi kaydedildi.";
        }
        catch (OperationCanceledException) when (lifetime.IsCancellationRequested) { }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            MessageBox.Show(this, ex.Message, "CSV kaydedilemedi", MessageBoxButton.OK, MessageBoxImage.Error);
        }
    }

    private async void ExportReport_Click(object sender, RoutedEventArgs e)
    {
        if (hardware is null)
        {
            MessageBox.Show(this, "Önce donanım bilgilerinin yüklenmesini bekleyin.", "Rapor", MessageBoxButton.OK, MessageBoxImage.Information);
            return;
        }
        var dialog = new SaveFileDialog { Filter = "JSON dosyası (*.json)|*.json", FileName = "pcsecure-rapor.json" };
        if (dialog.ShowDialog(this) != true) return;
        try
        {
            StatusText.Text = "Rapor için depolama bilgileri okunuyor...";
            var currentStorage = await RunInventoryAsync("windows-storage.ps1", lifetime.Token);
            var report = new Dictionary<string, object?>
            {
                ["application"] = "PCSecure Donanım İzleyicisi",
                ["generatedAt"] = DateTimeOffset.UtcNow
            };
            foreach (var property in hardware.Value.EnumerateObject()) report[property.Name] = property.Value;
            report["storage"] = currentStorage;
            await File.WriteAllTextAsync(dialog.FileName, JsonSerializer.Serialize(report, new JsonSerializerOptions { WriteIndented = true }), Encoding.UTF8, lifetime.Token);
            StatusText.Text = "JSON raporu kaydedildi.";
        }
        catch (OperationCanceledException) when (lifetime.IsCancellationRequested) { }
        catch (Exception ex)
        {
            StatusText.Text = "JSON raporu kaydedilemedi.";
            MessageBox.Show(this, ex.Message, "Rapor hatası", MessageBoxButton.OK, MessageBoxImage.Error);
        }
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct FileTime
    {
        public uint Low;
        public uint High;
        public readonly ulong Value => ((ulong)High << 32) | Low;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct MemoryStatus
    {
        public uint Length;
        public uint MemoryLoad;
        public ulong TotalPhysical;
        public ulong AvailablePhysical;
        public ulong TotalPageFile;
        public ulong AvailablePageFile;
        public ulong TotalVirtual;
        public ulong AvailableVirtual;
        public ulong AvailableExtendedVirtual;
    }

    [DllImport("kernel32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool GetSystemTimes(out FileTime idle, out FileTime kernel, out FileTime user);

    [DllImport("kernel32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool GlobalMemoryStatusEx(ref MemoryStatus status);
}
