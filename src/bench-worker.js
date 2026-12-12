import { parentPort, workerData } from "node:worker_threads";

const deadline = Date.now() + workerData.durationMs;
let candidate = 2;
let operations = 0;

while (Date.now() < deadline) {
  let prime = candidate >= 2;
  for (let divisor = 2; prime && divisor * divisor <= candidate; divisor += 1) {
    if (candidate % divisor === 0) prime = false;
  }
  if (prime) operations += 1;
  candidate += 1;
}

parentPort.postMessage({ operations });
