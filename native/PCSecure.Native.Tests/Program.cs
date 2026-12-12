using System.Globalization;
using PCSecure.Native;

static void Check(bool condition, string message)
{
    if (!condition) throw new Exception(message);
}

var first = new CpuTimes(100, 200, 300);
Check(MonitorData.CpuPercent(first, new CpuTimes(130, 260, 340)) == 70, "CPU delta");
Check(MonitorData.CpuPercent(first, first) is null, "Zero interval");
Check(MonitorData.CpuPercent(first, new CpuTimes(99, 260, 340)) is null, "Counter reset");
Check(MonitorData.CpuPercent(first, new CpuTimes(250, 260, 340)) is null, "Invalid idle delta");
Check(MonitorData.CpuPercent(new CpuTimes(0, 0, 0), new CpuTimes(0, ulong.MaxValue, 1)) is null, "Overflow");

CultureInfo.CurrentCulture = CultureInfo.GetCultureInfo("tr-TR");
var csv = MonitorData.ToCsv([new MonitorSample(new DateTimeOffset(2026, 12, 12, 12, 0, 0, TimeSpan.FromHours(3)), 12.5, 73.2)]);
Check(csv == "\"timestamp\",\"cpu_percent\",\"memory_percent\"\r\n\"2026-12-12T09:00:00.0000000+00:00\",\"12.5\",\"73.2\"\r\n", "Culture-independent CSV");
Console.WriteLine("Monitor checks passed.");

Check(ActivityData.Rate(300, 100, 2) == 100, "Network rate");
Check(ActivityData.Rate(50, 100, 2) is null, "Network counter reset");
Check(ActivityData.Rate(100, null, 2) is null, "Network first sample");
Check(ActivityData.Rate(100, 50, 0) is null, "Network zero interval");
Check(ActivityData.CsvCell(" =1+1") == "\"' =1+1\"", "CSV formula protection");
Check(ActivityData.CsvCell("A\"B") == "\"A\"\"B\"", "CSV quote escaping");
var live = ActivityData.Capture(null, Environment.ProcessId);
Check(live.Processes.Count > 0 && live.Processes.All(p => p.Pid != Environment.ProcessId), "Live process capture");
Check(live.Networks.All(n => n.ReceiveRate is null && n.SendRate is null), "Network baseline");
var activityCsv = ActivityData.ToCsv(live);
Check(activityCsv.StartsWith("\"record_type\",\"sampled_at\""), "Activity CSV header");
Console.WriteLine("Activity checks passed.");

var bench = await BenchmarkData.RunAsync(false, 50, CancellationToken.None);
Check(bench.Mode == "single" && bench.Workers == 1 && bench.Score > 0, "Single benchmark");
var multiBench = await BenchmarkData.RunAsync(true, 100, CancellationToken.None);
Check(multiBench.Mode == "multi" && multiBench.Workers == Math.Min(Environment.ProcessorCount, 32) && multiBench.Score > 0, "Multi benchmark");
using (var cancelled = new CancellationTokenSource())
{
    cancelled.Cancel();
    try { await BenchmarkData.RunAsync(false, 50, cancelled.Token); throw new Exception("Cancellation ignored"); }
    catch (OperationCanceledException) { }
}
var history = Enumerable.Range(0, 25).Select(n => bench with { Score = n }).ToList();
Check(BenchmarkData.Validate(history).Count == 20 && BenchmarkData.Validate(history)[0].Score == 5, "History limit");
Check(BenchmarkData.ToCsv([bench]).Contains("\"single\",\"1\",\"50\""), "Benchmark CSV");
var serialized = System.Text.Json.JsonSerializer.Serialize(new[] { bench });
var restored = System.Text.Json.JsonSerializer.Deserialize<List<BenchmarkResult?>>(serialized);
Check(restored is not null && BenchmarkData.Validate(restored).Single() == bench, "History round trip");
try { BenchmarkData.Validate([bench with { Workers = 0 }]); throw new Exception("Invalid history accepted"); }
catch (InvalidDataException) { }
Console.WriteLine("Benchmark checks passed.");
