import { spawn, type ChildProcess } from "node:child_process";

/**
 * Đọc mức sử dụng GPU NVIDIA theo thời gian thực.
 * Chạy một tiến trình `nvidia-smi -lms 1000` (in một dòng mỗi giây) thay vì gọi lại liên tục,
 * và tự tắt khi không còn ai hỏi trong 30 giây.
 */
export interface GpuSample {
  available: boolean;
  name?: string;
  util?: number; // % lõi GPU
  memUsed?: number; // MiB
  memTotal?: number; // MiB
  temp?: number; // °C
  at?: number;
}

let proc: ChildProcess | null = null;
let latest: GpuSample = { available: false };
let lastAsk = 0;
let failed = false;

function start() {
  if (proc || failed) return;
  try {
    proc = spawn(
      "nvidia-smi",
      [
        "--query-gpu=utilization.gpu,memory.used,memory.total,temperature.gpu,name",
        "--format=csv,noheader,nounits",
        "-lms",
        "1000",
      ],
      { windowsHide: true, stdio: ["ignore", "pipe", "ignore"] },
    );
  } catch {
    failed = true;
    return;
  }
  let buf = "";
  proc.stdout!.setEncoding("utf8");
  proc.stdout!.on("data", (d: string) => {
    buf += d;
    let nl: number;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      // Máy nhiều GPU: chỉ lấy GPU đầu tiên
      const [util, used, total, temp, ...name] = line.split(",").map((s) => s.trim());
      if (!/^\d+$/.test(util ?? "")) continue;
      latest = {
        available: true,
        util: Number(util),
        memUsed: Number(used),
        memTotal: Number(total),
        temp: Number(temp),
        name: name.join(","),
        at: Date.now(),
      };
    }
  });
  proc.on("error", () => {
    failed = true; // không có nvidia-smi (máy không có GPU NVIDIA)
    proc = null;
    latest = { available: false };
  });
  proc.on("exit", () => {
    proc = null;
  });
}

const idleTimer = setInterval(() => {
  if (proc && Date.now() - lastAsk > 30_000) {
    proc.kill();
    proc = null;
  }
}, 10_000);
idleTimer.unref();

process.on("exit", () => proc?.kill());

export function gpuSample(): GpuSample {
  lastAsk = Date.now();
  start();
  // Mẫu cũ hơn 5 giây coi như không còn chính xác
  if (latest.at && Date.now() - latest.at > 5000) return { available: false };
  return latest;
}
