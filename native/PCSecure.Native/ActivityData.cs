using System.ComponentModel;
using System.Diagnostics;
using System.Globalization;
using System.Net.NetworkInformation;
using System.Text;

namespace PCSecure.Native;

internal sealed record ProcessSample(int Pid, string Name, long? StartTicks, long? CpuTicks, long? MemoryBytes, double? CpuPercent)
{
    public string CpuDisplay => CpuPercent is { } value ? $"{value:F1} %" : "—";
    public string MemoryDisplay => MemoryBytes is { } value ? $"{value / 1048576d:F1} MB" : "—";
}

internal sealed record NetworkSample(string Id, string Name, string Status, long? Speed, long? Received, long? Sent,
    long? ReceiveErrors, long? SendErrors, long? ReceiveDropped, long? SendDropped, double? ReceiveRate, double? SendRate, string? Error)
{
    public string ReceivedDisplay => ReceiveRate is { } value ? $"{value / 1024:F1} KB/sn" : "—";
    public string SentDisplay => SendRate is { } value ? $"{value / 1024:F1} KB/sn" : "—";
    public string ErrorsDisplay => ReceiveErrors is { } rx && SendErrors is { } tx ? $"{rx} / {tx}" : "—";
    public string DroppedDisplay => ReceiveDropped is { } rx && SendDropped is { } tx ? $"{rx} / {tx}" : "—";
    public string SpeedDisplay => Speed is > 0 ? $"{Speed / 1000000d:F0} Mb/sn" : "—";
}

internal sealed record ActivitySnapshot(DateTimeOffset SampledAt, long Timestamp, IReadOnlyList<ProcessSample> Processes,
    IReadOnlyList<NetworkSample> Networks, int UnavailableProcesses);

internal static class ActivityData
{
    public static ActivitySnapshot Capture(ActivitySnapshot? previous, int ownPid)
    {
        var timestamp = Stopwatch.GetTimestamp();
        var sampledAt = DateTimeOffset.UtcNow;
        var seconds = previous is null ? 0 : (timestamp - previous.Timestamp) / (double)Stopwatch.Frequency;
        var oldProcesses = previous?.Processes.ToDictionary(p => p.Pid) ?? [];
        var processes = new List<ProcessSample>();
        var unavailable = 0;
        foreach (var process in Process.GetProcesses())
        {
            using (process)
            {
                try
                {
                    if (process.Id <= 0 || process.Id == ownPid) continue;
                    var name = process.ProcessName;
                    long? start = null, cpu = null, memory = null;
                    try
                    {
                        start = process.StartTime.ToUniversalTime().Ticks;
                        cpu = process.TotalProcessorTime.Ticks;
                        memory = process.WorkingSet64;
                    }
                    catch (Exception ex) when (ex is Win32Exception or InvalidOperationException or NotSupportedException)
                    {
                        unavailable++;
                    }
                    double? percent = null;
                    if (start is not null && cpu is not null && seconds > 0 &&
                        oldProcesses.TryGetValue(process.Id, out var old) && old.StartTicks == start && old.CpuTicks is { } oldCpu && cpu >= oldCpu)
                        percent = Math.Clamp((cpu.Value - oldCpu) / (double)TimeSpan.TicksPerSecond / seconds / Environment.ProcessorCount * 100, 0, 100);
                    processes.Add(new ProcessSample(process.Id, name, start, cpu, memory, percent));
                }
                catch (Exception ex) when (ex is Win32Exception or InvalidOperationException or NotSupportedException)
                {
                    unavailable++;
                }
            }
        }

        var oldNetworks = previous?.Networks.ToDictionary(n => n.Id) ?? [];
        var networks = new List<NetworkSample>();
        foreach (var nic in NetworkInterface.GetAllNetworkInterfaces())
        {
            try
            {
                var stats = nic.GetIPv4Statistics();
                oldNetworks.TryGetValue(nic.Id, out var old);
                networks.Add(new NetworkSample(nic.Id, nic.Name, nic.OperationalStatus.ToString(), nic.Speed,
                    stats.BytesReceived, stats.BytesSent, stats.IncomingPacketsWithErrors, stats.OutgoingPacketsWithErrors,
                    stats.IncomingPacketsDiscarded, stats.OutgoingPacketsDiscarded,
                    Rate(stats.BytesReceived, old?.Received, seconds), Rate(stats.BytesSent, old?.Sent, seconds), null));
            }
            catch (Exception ex) when (ex is NetworkInformationException or NotSupportedException or InvalidOperationException)
            {
                networks.Add(new NetworkSample(nic.Id, nic.Name, nic.OperationalStatus.ToString(), null,
                    null, null, null, null, null, null, null, null, ex.Message));
            }
        }
        return new ActivitySnapshot(sampledAt, timestamp, processes, networks, unavailable);
    }

    internal static double? Rate(long current, long? previous, double seconds) =>
        previous is { } old && current >= old && seconds > 0 ? (current - old) / seconds : null;

    internal static string CsvCell(string? value)
    {
        var text = value ?? "";
        var trimmed = text.TrimStart();
        if (trimmed.Length > 0 && "=+-@".Contains(trimmed[0])) text = "'" + text;
        return "\"" + text.Replace("\"", "\"\"") + "\"";
    }

    public static string ToCsv(ActivitySnapshot snapshot)
    {
        var csv = new StringBuilder("\"record_type\",\"sampled_at\",\"name\",\"pid\",\"cpu_percent\",\"memory_bytes\",\"status\",\"link_speed_bps\",\"receive_bytes_per_second\",\"send_bytes_per_second\",\"receive_errors\",\"send_errors\",\"receive_dropped\",\"send_dropped\",\"error\"\r\n");
        var timestamp = snapshot.SampledAt.ToUniversalTime().ToString("O", CultureInfo.InvariantCulture);
        static string Number<T>(T? value) where T : struct, IFormattable => value?.ToString(null, CultureInfo.InvariantCulture) ?? "";
        static void Row(StringBuilder output, params string?[] values) => output.AppendJoin(",", values.Select(CsvCell)).Append("\r\n");
        foreach (var process in snapshot.Processes)
            Row(csv, "process", timestamp, process.Name, process.Pid.ToString(CultureInfo.InvariantCulture), Number(process.CpuPercent), Number(process.MemoryBytes),
                "", "", "", "", "", "", "", "", "");
        foreach (var network in snapshot.Networks)
            Row(csv, "network", timestamp, network.Name, "", "", "", network.Status, Number(network.Speed),
                Number(network.ReceiveRate), Number(network.SendRate), Number(network.ReceiveErrors), Number(network.SendErrors),
                Number(network.ReceiveDropped), Number(network.SendDropped), network.Error);
        return csv.ToString();
    }
}
