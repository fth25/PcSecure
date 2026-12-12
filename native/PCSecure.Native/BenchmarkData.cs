using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Text;
using System.Text.Json.Serialization;

namespace PCSecure.Native;

internal sealed record BenchmarkResult(string Mode, int Workers, int DurationMs, long Score, DateTimeOffset RecordedAt)
{
    [JsonIgnore] public string DateDisplay => RecordedAt.LocalDateTime.ToString("g");
    [JsonIgnore] public string ModeDisplay => Mode == "single" ? "Tek çekirdek" : "Çok çekirdek";
}

internal static class BenchmarkData
{
    public const int MaxHistory = 20;

    public static async Task<BenchmarkResult> RunAsync(bool multi, int durationMs, CancellationToken token)
    {
        if (durationMs <= 0 || durationMs > 1500) throw new ArgumentOutOfRangeException(nameof(durationMs));
        token.ThrowIfCancellationRequested();
        int workers = multi ? Math.Min(Environment.ProcessorCount, 32) : 1;
        var deadline = Stopwatch.GetTimestamp() + (long)(Stopwatch.Frequency * (durationMs / 1000d));
        var tasks = Enumerable.Range(0, workers).Select(_ => Task.Factory.StartNew(() =>
        {
            long count = 0;
            for (int candidate = 2; Stopwatch.GetTimestamp() < deadline; candidate++)
            {
                token.ThrowIfCancellationRequested();
                var prime = true;
                for (int divisor = 2; divisor <= candidate / divisor; divisor++)
                {
                    if (candidate % divisor == 0) { prime = false; break; }
                }
                if (prime) count++;
                if (candidate == int.MaxValue) break;
            }
            token.ThrowIfCancellationRequested();
            return count;
        }, CancellationToken.None, TaskCreationOptions.LongRunning, TaskScheduler.Default)).ToArray();
        var counts = await Task.WhenAll(tasks);
        token.ThrowIfCancellationRequested();
        return new BenchmarkResult(multi ? "multi" : "single", workers, durationMs,
            (long)Math.Round(counts.Sum() * 1000d / durationMs), DateTimeOffset.UtcNow);
    }

    public static List<BenchmarkResult> Validate(IEnumerable<BenchmarkResult?> entries)
    {
        var results = entries.ToList();
        if (results.Any(r => r is null || r.Mode is not ("single" or "multi") ||
            r.Workers is < 1 or > 32 || r.DurationMs is <= 0 or > 1500 || r.Score < 0 || r.RecordedAt == default))
            throw new InvalidDataException("İşlemci testi geçmişi geçersiz.");
        return results.Select(r => r!).TakeLast(MaxHistory).ToList();
    }

    public static string ToCsv(IEnumerable<BenchmarkResult> results)
    {
        var csv = new StringBuilder("\"recorded_at\",\"mode\",\"workers\",\"duration_ms\",\"score_ops_per_second\"\r\n");
        foreach (var result in Validate(results))
            csv.Append('"').Append(result.RecordedAt.ToUniversalTime().ToString("O", CultureInfo.InvariantCulture))
                .Append("\",\"").Append(result.Mode).Append("\",\"").Append(result.Workers.ToString(CultureInfo.InvariantCulture))
                .Append("\",\"").Append(result.DurationMs.ToString(CultureInfo.InvariantCulture))
                .Append("\",\"").Append(result.Score.ToString(CultureInfo.InvariantCulture)).Append("\"\r\n");
        return csv.ToString();
    }
}
