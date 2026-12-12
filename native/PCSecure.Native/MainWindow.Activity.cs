using System.IO;
using System.Text;
using System.Windows;
using System.Windows.Controls;
using Microsoft.Win32;

namespace PCSecure.Native;

public partial class MainWindow
{
    private ActivitySnapshot? activity;
    private bool activityLoading;

    private async Task LoadActivityAsync()
    {
        if (activityLoading) return;
        activityLoading = true;
        if (selectedPage == "activity") StatusText.Text = "Süreçler ve ağ okunuyor...";
        try
        {
            var snapshot = await Task.Run(() => ActivityData.Capture(activity, Environment.ProcessId), lifetime.Token);
            if (lifetime.IsCancellationRequested) return;
            activity = snapshot;
            if (selectedPage == "activity")
            {
                ShowActivity();
                var networkErrors = snapshot.Networks.Count(n => n.Error is not null);
                var uptime = TimeSpan.FromMilliseconds(Environment.TickCount64);
                StatusText.Text = $"Tanılama: {snapshot.SampledAt.LocalDateTime:T} · {snapshot.Processes.Count} süreç · Erişilemeyen: {snapshot.UnavailableProcesses} · Ağ hatası: {networkErrors} · Çalışma: {uptime.Days}g {uptime.Hours}sa {uptime.Minutes}dk";
            }
        }
        catch (OperationCanceledException) when (lifetime.IsCancellationRequested) { }
        catch (Exception ex)
        {
            if (selectedPage == "activity") StatusText.Text = $"Tanılama alınamadı: {ex.Message}";
        }
        finally { activityLoading = false; }
    }

    private void ActivityFilter_Changed(object sender, TextChangedEventArgs e) => ShowActivity();
    private void ActivitySort_Changed(object sender, SelectionChangedEventArgs e) => ShowActivity();

    private void ShowActivity()
    {
        if (activity is null || ProcessList is null || NetworkList is null || ActivitySearch is null || ActivitySort is null) return;
        var search = ActivitySearch.Text.Trim();
        var filtered = activity.Processes.Where(p => p.Name.Contains(search, StringComparison.CurrentCultureIgnoreCase) || p.Pid.ToString().Contains(search));
        ProcessList.ItemsSource = ActivitySort.SelectedIndex switch
        {
            1 => filtered.OrderByDescending(p => p.CpuPercent).ThenBy(p => p.Name).ToList(),
            2 => filtered.OrderBy(p => p.Name).ToList(),
            _ => filtered.OrderByDescending(p => p.MemoryBytes).ThenBy(p => p.Name).ToList()
        };
        NetworkList.ItemsSource = activity.Networks;
    }

    private async void ActivityExport_Click(object sender, RoutedEventArgs e)
    {
        if (activity is null)
        {
            MessageBox.Show(this, "Önce tanılama verilerinin yüklenmesini bekleyin.", "CSV", MessageBoxButton.OK, MessageBoxImage.Information);
            return;
        }
        var dialog = new SaveFileDialog { Filter = "CSV dosyası (*.csv)|*.csv", FileName = "pcsecure-tanilama.csv" };
        if (dialog.ShowDialog(this) != true) return;
        try
        {
            await File.WriteAllTextAsync(dialog.FileName, ActivityData.ToCsv(activity), new UTF8Encoding(true), lifetime.Token);
            StatusText.Text = "Tanılama CSV dosyası kaydedildi.";
        }
        catch (OperationCanceledException) when (lifetime.IsCancellationRequested) { }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            MessageBox.Show(this, ex.Message, "CSV kaydedilemedi", MessageBoxButton.OK, MessageBoxImage.Error);
        }
    }
}
