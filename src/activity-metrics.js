export function calculateNetworkRates(current, previous, sampledAt) {
  const previousByInterface = new Map((previous || []).map((entry) => [entry.iface, entry]));
  return current.map((entry) => {
    const old = previousByInterface.get(entry.iface);
    const elapsedSeconds = old ? (sampledAt - old.sampledAt) / 1000 : 0;
    const canMeasure = elapsedSeconds > 0 &&
      entry.rxBytes >= old.rxBytes &&
      entry.txBytes >= old.txBytes;
    return {
      ...entry,
      rxBytesPerSecond: canMeasure ? (entry.rxBytes - old.rxBytes) / elapsedSeconds : null,
      txBytesPerSecond: canMeasure ? (entry.txBytes - old.txBytes) / elapsedSeconds : null,
      sampledAt
    };
  });
}

