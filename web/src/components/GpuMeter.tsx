import { useEffect, useState } from "react";
import { api, type GpuSample } from "../api";
import type { Dict } from "../i18n";
import { OLLAMA_URL } from "../localAi";

/**
 * Đồng hồ GPU góc trên bên phải. Lấy số liệu theo thứ tự:
 * 1. "server": GPU của máy chủ đang chạy trang (bản chạy trên máy: chính là máy bạn).
 * 2. "local" : bản online (máy chủ không có GPU) hỏi bản World Map News đang chạy trên máy người xem.
 * 3. "ollama": không có bản trên máy, nhưng có Ollama: chỉ biết model nào đang chiếm bao nhiêu VRAM.
 * Không nguồn nào có thì ẩn.
 */
const LOCAL_APP = "http://localhost:8787";

type Reading =
  | { source: "server" | "local"; sample: GpuSample }
  | { source: "ollama"; model: string; vramGb: number };

async function fetchJson<T>(url: string, ms: number): Promise<T> {
  const res = await fetch(url, { signal: AbortSignal.timeout(ms), cache: "no-store" });
  if (!res.ok) throw new Error(String(res.status));
  return (await res.json()) as T;
}

const usable = (s: GpuSample) => s.available && s.util != null;
const isLocalPage = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);

async function readSource(source: Reading["source"]): Promise<Reading | null> {
  if (source === "server") {
    const s = await api.gpu();
    return usable(s) ? { source, sample: s } : null;
  }
  if (source === "local") {
    const s = await fetchJson<GpuSample>(`${LOCAL_APP}/api/gpu`, 1500);
    return usable(s) ? { source, sample: s } : null;
  }
  const ps = await fetchJson<{ models?: { name: string; size_vram?: number }[] }>(`${OLLAMA_URL}/api/ps`, 1500);
  const models = (ps.models ?? []).filter((m) => (m.size_vram ?? 0) > 0);
  if (!models.length) return { source, model: "", vramGb: 0 };
  return {
    source,
    model: models.map((m) => m.name).join(", "),
    vramGb: models.reduce((s, m) => s + (m.size_vram ?? 0), 0) / 1024 ** 3,
  };
}

/** Tìm nguồn đầu tiên trả được số liệu. */
async function probe(): Promise<Reading | null> {
  const order: Reading["source"][] = isLocalPage ? ["server"] : ["server", "local", "ollama"];
  for (const source of order) {
    try {
      const r = await readSource(source);
      if (r) return r;
    } catch {
      /* thử nguồn tiếp theo */
    }
  }
  return null;
}

export function GpuMeter({ t }: { t: Dict }) {
  const [reading, setReading] = useState<Reading | null>(null);

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    let source: Reading["source"] | null = null;
    let lastProbe = 0;
    const tick = async () => {
      let next = 1000;
      // Tab bị ẩn thì không hỏi, để máy chủ tự tắt nvidia-smi
      if (document.visibilityState === "visible") {
        let r: Reading | null = null;
        if (source) {
          try {
            r = await readSource(source);
          } catch {
            r = null;
          }
          if (!r) source = null; // mất nguồn (ví dụ tắt bản trên máy): dò lại
        }
        if (!source && Date.now() - lastProbe > 15_000) {
          lastProbe = Date.now();
          r = await probe();
          source = r?.source ?? null;
        }
        if (alive) setReading(r);
        if (!source) next = 15_000;
        else if (source === "ollama") next = 3000;
      }
      if (alive) timer = setTimeout(tick, next);
    };
    void tick();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, []);

  if (!reading) return null;

  if (reading.source === "ollama") {
    return (
      <div className="gpu" title={t.gpuOllamaTitle} role="status" aria-label={t.gpu}>
        <span>{t.gpu}</span>
        <span className="vram">{reading.model ? t.gpuOllama(reading.model, reading.vramGb.toFixed(1)) : t.gpuOllamaIdle}</span>
      </div>
    );
  }

  const gpu = reading.sample;
  const util = gpu.util ?? 0;
  const usedGb = (gpu.memUsed ?? 0) / 1024;
  const totalGb = (gpu.memTotal ?? 0) / 1024;
  const title = t.gpuTitle(gpu.name ?? "GPU", Math.round(gpu.temp ?? 0)) + (reading.source === "local" ? ` · ${t.gpuYours}` : "");

  return (
    <div
      className="gpu"
      title={title}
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
