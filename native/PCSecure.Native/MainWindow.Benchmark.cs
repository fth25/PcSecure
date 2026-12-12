using System.IO;
using System.Text;
using System.Text.Json;
using System.Windows;
using Microsoft.Win32;

namespace PCSecure.Native;

public partial class MainWindow
{
    private readonly List<BenchmarkResult> benchmarkHistory = [];
    private CancellationTokenSource? benchmarkCancellation;
    private bool benchmarkHistoryAvailable = true;
    private static string BenchmarkPath => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
        "PCSecure.Native", "benchmark-history.json");

    private async Task LoadBenchmarkHistoryAsync()
    {
        try
        {
            if (File.Exists(BenchmarkPath))
            {
                var content = await File.ReadAllTextAsync(BenchmarkPath, lifetime.Token);
                var entries = JsonSerializer.Deserialize<List<BenchmarkResult?>>(content)
                    ?? throw new InvalidDataException("İşlemci testi geçmişi boş veya geçersiz.");
                benchmarkHistory.AddRange(BenchmarkData.Validate(entries));
            }
            ShowBenchmark();
        }
        catch (OperationCanceledException) when (lifetime.IsCancellationRequested) { }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or JsonException)
        {
            benchmarkHistoryAvailable = false;
            BenchStatus.Text = $"Geçmiş okunamadı; yeni sonuçlar kaydedilmez: {ex.Message}";
        }
    }

    private void ShowBenchmark()
    {
        BenchHistory.ItemsSource = benchmarkHistory.AsEnumerable().Reverse().ToList();
        var single = benchmarkHistory.Where(x => x.Mode == "single").Select(x => (long?)x.Score).Max();
        var multi = benchmarkHistory.Where(x => x.Mode == "multi").Select(x => (long?)x.Score).Max();
        BenchBest.Text = $"En iyi tek: {single?.ToString() ?? "—"}  ·  En iyi çok: {multi?.ToString() ?? "—"}\nPuan standart bir benchmark değildir; yalnızca yerel sürüm sonuçlarıyla karşılaştırın.";
    }

    private async void BenchSingle_Click(object sender, RoutedEventArgs e) => await RunBenchmarkAsync(false);
    private async void BenchMulti_Click(object sender, RoutedEventArgs e) => await RunBenchmarkAsync(true);
    private void BenchCancel_Click(object sender, RoutedEventArgs e) => benchmarkCancellation?.Cancel();

    private async Task RunBenchmarkAsync(bool multi)
    {
        if (benchmarkCancellation is not null) return;
        using var cancellation = CancellationTokenSource.CreateLinkedTokenSource(lifetime.Token);
        benchmarkCancellation = cancellation;
        BenchSingleButton.IsEnabled = false;
        BenchMultiButton.IsEnabled = false;
        BenchCancelButton.IsEnabled = true;
        BenchStatus.Text = "İşlemci testi çalışıyor (en fazla 1,5 saniye)...";
        try
        {
            var result = await BenchmarkData.RunAsync(multi, 1500, cancellation.Token);
            if (!benchmarkHistoryAvailable)
            {
                BenchStatus.Text = $"Puan: {result.Score} · Geçmiş okunamadığı için sonuç kaydedilmedi.";
                return;
            }
            var next = BenchmarkData.Validate(benchmarkHistory.Append(result));
            Directory.CreateDirectory(Path.GetDirectoryName(BenchmarkPath)!);
            var temporary = BenchmarkPath + "." + Guid.NewGuid().ToString("N") + ".tmp";
            try
            {
                await File.WriteAllTextAsync(temporary, JsonSerializer.Serialize(next), cancellation.Token);
                cancellation.Token.ThrowIfCancellationRequested();
                File.Move(temporary, BenchmarkPath, true);
            }
            finally { if (File.Exists(temporary)) File.Delete(temporary); }
            benchmarkHistory.Clear();
            benchmarkHistory.AddRange(next);
            BenchStatus.Text = $"Puan: {result.Score} asal sayı/sn · {result.Workers} iş parçacığı";
            ShowBenchmark();
        }
        catch (OperationCanceledException) when (cancellation.IsCancellationRequested)
        {
            if (!lifetime.IsCancellationRequested) BenchStatus.Text = "İşlemci testi durduruldu; sonuç kaydedilmedi.";
        }
        catch (Exception ex)
        {
            BenchStatus.Text = $"İşlemci testi veya kaydetme başarısız: {ex.Message}";
        }
        finally
        {
            benchmarkCancellation = null;
            BenchSingleButton.IsEnabled = true;
            BenchMultiButton.IsEnabled = true;
            BenchCancelButton.IsEnabled = false;
        }
    }

    private async void BenchExport_Click(object sender, RoutedEventArgs e)
    {
        var dialog = new SaveFileDialog { Filter = "CSV dosyası (*.csv)|*.csv", FileName = "pcsecure-islemci-testleri.csv" };
        if (dialog.ShowDialog(this) != true) return;
        try
        {
            await File.WriteAllTextAsync(dialog.FileName, BenchmarkData.ToCsv(benchmarkHistory), new UTF8Encoding(true), lifetime.Token);
            BenchStatus.Text = "İşlemci testi geçmişi kaydedildi.";
        }
        catch (OperationCanceledException) when (lifetime.IsCancellationRequested) { }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            MessageBox.Show(this, ex.Message, "CSV kaydedilemedi", MessageBoxButton.OK, MessageBoxImage.Error);
        }
    }
}
