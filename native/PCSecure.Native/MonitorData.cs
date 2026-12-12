using System.Globalization;
using System.Text;

namespace PCSecure.Native;

internal readonly record struct CpuTimes(ulong Idle, ulong Kernel, ulong User);
internal sealed record MonitorSample(DateTimeOffset Timestamp, double Cpu, double Memory);

internal static class MonitorData
{
    public static double? CpuPercent(CpuTimes previous, CpuTimes current)
    {
        if (current.Idle < previous.Idle || current.Kernel < previous.Kernel || current.User < previous.User)
            return null;
        var kernel = current.Kernel - previous.Kernel;
        var user = current.User - previous.User;
        if (ulong.MaxValue - kernel < user) return null;
        var elapsed = kernel + user;
        var idle = current.Idle - previous.Idle;
        return elapsed == 0 || idle > elapsed ? null : 100d * (elapsed - idle) / elapsed;
    }

    public static string ToCsv(IEnumerable<MonitorSample> samples)
    {
        var csv = new StringBuilder("\"timestamp\",\"cpu_percent\",\"memory_percent\"\r\n");
        foreach (var sample in samples)
            csv.Append('"').Append(sample.Timestamp.ToUniversalTime().ToString("O", CultureInfo.InvariantCulture))
                .Append("\",\"").Append(sample.Cpu.ToString("F1", CultureInfo.InvariantCulture))
                .Append("\",\"").Append(sample.Memory.ToString("F1", CultureInfo.InvariantCulture)).Append("\"\r\n");
        return csv.ToString();
    }
}
