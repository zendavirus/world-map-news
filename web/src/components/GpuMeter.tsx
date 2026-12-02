import { useEffect, useState } from "react";
import { api, type GpuSample } from "../api";
import type { Dict } from "../i18n";

/** % sử dụng GPU theo thời gian thực (cập nhật mỗi giây). Ẩn khi máy không có GPU NVIDIA. */
export function GpuMeter({ t }: { t: Dict }) {
  const [gpu, setGpu] = useState<GpuSample | null>(null);

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      // Tab bị ẩn thì không hỏi, để máy chủ tự tắt nvidia-smi
      if (document.visibilityState === "visible") {
        try {
          const s = await api.gpu();
          if (alive) setGpu(s);
        } catch {
          if (alive) setGpu(null);
        }
      }
      if (alive) timer = setTimeout(tick, 1000);
    };
    void tick();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, []);

  if (!gpu?.available || gpu.util == null) return null;
  const util = gpu.util;
  const usedGb = (gpu.memUsed ?? 0) / 1024;
  const totalGb = (gpu.memTotal ?? 0) / 1024;

  return (
    <div
      className="gpu"
      title={t.gpuTitle(gpu.name ?? "GPU", Math.round(gpu.temp ?? 0))}
      role="meter"
      aria-label={t.gpu}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={util}
    >
      <span>{t.gpu}</span>
      <span className="meter" aria-hidden="true">
        <i className={util >= 90 ? "hot" : ""} style={{ width: `${util}%` }} />
      </span>
      <b>{util}%</b>
      <span className="vram">
        {usedGb.toFixed(1)}/{totalGb.toFixed(0)} GB
      </span>
    </div>
  );
}
