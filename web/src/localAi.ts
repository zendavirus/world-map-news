/**
 * AI chạy trên GPU của người xem (dùng cho bản online, nơi máy chủ không có GPU):
 * 1. Ollama trên máy người xem (http://localhost:11434) nếu có: nhanh nhất, model lớn nhất.
 * 2. Không có Ollama: WebLLM chạy thẳng trong trình duyệt bằng WebGPU, chọn cỡ model theo GPU.
 * Máy chủ chỉ dựng prompt (/api/summary/prompt); tiêu đề và kết quả không đi qua dịch vụ AI nào khác.
 */
import type { Filters, SummaryBullet, SummaryEvent, SummarySource } from "./api";

export const OLLAMA_URL = "http://localhost:11434";
const PREF_KEY = "wmn.localAi";

export interface Engine {
  kind: "ollama" | "webgpu";
  model: string;
  label: string; // tên hiển thị
  sizeGB?: number;
}

export interface LocalAiInfo {
  engines: Engine[]; // các lựa chọn khả dụng, phần tử đầu là lựa chọn tự động
  ollama: "ok" | "offline" | "blocked"; // blocked: Ollama có chạy nhưng chặn trang này (CORS)
  webgpu: boolean;
  gpu?: string; // mô tả GPU (từ WebGPU)
}

// ---------- Phát hiện cấu hình máy ----------

interface GpuSpec {
  ok: boolean;
  f16: boolean;
  vramGB: number; // ước lượng (trình duyệt không cho biết VRAM thật)
  name: string;
}

async function gpuSpec(): Promise<GpuSpec> {
  const nav = navigator as unknown as { gpu?: { requestAdapter(o?: object): Promise<unknown> }; deviceMemory?: number };
  if (!nav.gpu) return { ok: false, f16: false, vramGB: 0, name: "" };
  try {
    const adapter = (await nav.gpu.requestAdapter({ powerPreference: "high-performance" })) as GPUAdapterLike | null;
    if (!adapter || adapter.isFallbackAdapter) return { ok: false, f16: false, vramGB: 0, name: "" };
    const info = adapter.info ?? {};
    const vendor = (info.vendor || "").toLowerCase();
    const arch = (info.architecture || "").toLowerCase();
    const ram = nav.deviceMemory ?? 4; // GB RAM, trình duyệt làm tròn và giới hạn ở 8
    let vramGB: number;
    if (vendor.includes("nvidia") || vendor === "amd" || vendor.includes("ati")) vramGB = 8; // card rời
    else if (vendor.includes("apple")) vramGB = ram >= 8 ? 8 : 4; // bộ nhớ hợp nhất
    else if (vendor.includes("intel")) vramGB = arch.includes("xe") || arch.includes("arc") ? 6 : 3;
    else vramGB = ram >= 8 ? 4 : 2;
    const maxBuf = adapter.limits?.maxBufferSize ?? 0;
    if (maxBuf && maxBuf < 1024 ** 3) vramGB = Math.min(vramGB, 3);
    return {
      ok: true,
      f16: adapter.features?.has("shader-f16") ?? false,
      vramGB,
      name: [info.vendor, info.architecture, info.description].filter(Boolean).join(" ").trim(),
    };
  } catch {
    return { ok: false, f16: false, vramGB: 0, name: "" };
  }
}

interface GPUAdapterLike {
  isFallbackAdapter?: boolean;
  info?: { vendor?: string; architecture?: string; description?: string };
  limits?: { maxBufferSize?: number };
  features?: Set<string>;
}

/** Model WebLLM theo khả năng GPU (VRAM cần: 8B ≈ 5,7 GB, 4B ≈ 3,4 GB, 1.7B ≈ 2 GB). */
function webgpuModel(spec: GpuSpec): Engine {
  const q = spec.f16 ? "q4f16_1" : "q4f32_1";
  const size = spec.vramGB >= 7 ? "8B" : spec.vramGB >= 4 ? "4B" : spec.vramGB >= 2 ? "1.7B" : "0.6B";
  const gb: Record<string, number> = { "8B": 5.7, "4B": 3.4, "1.7B": 2, "0.6B": 1.4 };
  return { kind: "webgpu", model: `Qwen3-${size}-${q}-MLC`, label: `Qwen3 ${size}`, sizeGB: gb[size] };
}

interface OllamaTag {
  name: string;
  size: number;
  details?: { family?: string; parameter_size?: string };
}

async function ollamaModels(): Promise<{ state: LocalAiInfo["ollama"]; models: OllamaTag[]; loaded: string[] }> {
  try {
    const res = await fetch(`${OLLAMA_URL}/api/tags`, { signal: AbortSignal.timeout(2500) });
    const body = (await res.json()) as { models?: OllamaTag[] };
    const models = (body.models ?? []).filter((m) => !/embed|bge|nomic|minilm|whisper|llava|vision/i.test(m.name));
    let loaded: string[] = [];
    try {
      const ps = (await (await fetch(`${OLLAMA_URL}/api/ps`, { signal: AbortSignal.timeout(1500) })).json()) as {
        models?: { name: string }[];
      };
      loaded = (ps.models ?? []).map((m) => m.name);
    } catch {
      /* không quan trọng */
    }
    return { state: "ok", models, loaded };
  } catch {
    // fetch bị lỗi: hoặc Ollama không chạy, hoặc chạy nhưng chặn trang này (CORS). Thử phân biệt bằng no-cors.
    try {
      await fetch(`${OLLAMA_URL}/api/version`, { mode: "no-cors", signal: AbortSignal.timeout(1500) });
      return { state: "blocked", models: [], loaded: [] };
    } catch {
      return { state: "offline", models: [], loaded: [] };
    }
  }
}

/**
 * Chọn model Ollama hợp với máy: model đang nằm trên GPU (đã nạp sẵn) trước, sau đó model lớn nhất
 * vừa VRAM ước lượng (card rời: tới ~12 GB, đủ cho model 14B trên GPU 16 GB).
 */
function rankOllama(models: OllamaTag[], loaded: string[], spec: GpuSpec): Engine[] {
  const budget = spec.ok ? Math.max(spec.vramGB * 1.5, 6) : 6; // GB
  const gb = (m: OllamaTag) => m.size / 1024 ** 3;
  const sorted = [...models].sort((a, b) => {
    const la = loaded.includes(a.name) ? 1 : 0;
    const lb = loaded.includes(b.name) ? 1 : 0;
    if (la !== lb) return lb - la;
    const fa = gb(a) <= budget ? 1 : 0;
    const fb = gb(b) <= budget ? 1 : 0;
    if (fa !== fb) return fb - fa;
    return fa ? gb(b) - gb(a) : gb(a) - gb(b); // vừa VRAM: lớn nhất trước; quá VRAM: nhỏ nhất trước
  });
  return sorted.map((m) => ({ kind: "ollama", model: m.name, label: m.name, sizeGB: Math.round(gb(m) * 10) / 10 }));
}

let infoPromise: Promise<LocalAiInfo> | null = null;

export function detectLocalAi(force = false): Promise<LocalAiInfo> {
  if (infoPromise && !force) return infoPromise;
  infoPromise = (async () => {
    const [spec, oll] = await Promise.all([gpuSpec(), ollamaModels()]);
    const engines = [...rankOllama(oll.models, oll.loaded, spec)];
    if (spec.ok) engines.push(webgpuModel(spec));
    return { engines, ollama: oll.state, webgpu: spec.ok, gpu: spec.name || undefined };
  })();
  return infoPromise;
}

export function preferredEngine(info: LocalAiInfo): Engine | null {
  try {
    const saved = JSON.parse(localStorage.getItem(PREF_KEY) || "null") as Engine | null;
    const hit = saved && info.engines.find((e) => e.kind === saved.kind && e.model === saved.model);
    if (hit) return hit;
  } catch {
    /* localStorage bị chặn */
  }
  return info.engines[0] ?? null;
}

export function savePreferred(e: Engine) {
  try {
    localStorage.setItem(PREF_KEY, JSON.stringify({ kind: e.kind, model: e.model }));
  } catch {
    /* bỏ qua */
  }
}

// ---------- Chạy tóm tắt ----------

interface Prompt {
  system: string;
  user: string;
  sources: SummarySource[];
}

/** Tách gạch đầu dòng và số tiêu đề được trích dẫn (giống phía máy chủ). */
function toBullets(text: string, sources: SummarySource[]): SummaryBullet[] {
  return text
    .replace(/<think>[\s\S]*?<\/think>/g, "")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => /^([-•*]|\d+[.)])\s+/.test(l))
    .map((l) => {
      let body = l.replace(/^([-•*]|\d+[.)])\s+/, "").replace(/\*\*/g, "").trim();
      const refs: number[] = [];
      for (const m of body.matchAll(/\[(\d+(?:\s*[,;]\s*\d+)*)\]/g)) {
        for (const n of m[1].split(/[,;]/)) refs.push(Number(n.trim()));
      }
      body = body
        .replace(/\s*\[(\d+(?:\s*[,;]\s*\d+)*)\]/g, "")
        .replace(/\s+([.,;])/g, "$1")
        .trim();
      return {
        text: body,
        sources: [...new Set(refs)]
          .filter((n) => Number.isInteger(n) && n >= 1 && n <= sources.length)
          .slice(0, 4)
          .map((n) => sources[n - 1]),
      };
    })
    .filter((b) => b.text);
}

type Emit = (ev: SummaryEvent) => void;

async function runOllama(engine: Engine, p: Prompt, emit: Emit, signal: AbortSignal): Promise<string> {
  const headlines = p.sources.length;
  let loaded = false;
  try {
    const ps = (await (await fetch(`${OLLAMA_URL}/api/ps`, { signal })).json()) as { models?: { name: string }[] };
    loaded = (ps.models ?? []).some((m) => m.name === engine.model);
  } catch {
    /* bỏ qua */
  }
  emit({ type: "progress", phase: loaded ? "reading" : "loading", headlines });
  const res = await fetch(`${OLLAMA_URL}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal,
    body: JSON.stringify({
      model: engine.model,
      stream: true,
      think: false,
      keep_alive: "30m",
      options: { temperature: 0.3, num_ctx: 8192 },
      messages: [
        { role: "system", content: p.system },
        { role: "user", content: p.user },
      ],
    }),
  });
  if (!res.ok || !res.body) throw new Error(`Ollama ${res.status}: ${(await res.text().catch(() => "")).slice(0, 200)}`);
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  let text = "";
  let tokens = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let nl: number;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      const chunk = JSON.parse(line) as { message?: { content?: string }; error?: string };
      if (chunk.error) throw new Error(`Ollama: ${chunk.error}`);
      const piece = chunk.message?.content ?? "";
      if (!piece) continue;
      text += piece;
      tokens++;
      emit({ type: "progress", phase: "writing", headlines, tokens, bullets: (text.match(/^\s*[-•*]\s+/gm) ?? []).length });
    }
  }
  return text;
}

// Engine WebLLM giữ lại giữa các lần tóm tắt (nạp model mất nhiều thời gian)
type WebEngine = import("@mlc-ai/web-llm").WebWorkerMLCEngine;
let web: { model: string; engine: Promise<WebEngine> } | null = null;

async function webEngine(model: string, onLoad: (frac: number) => void): Promise<WebEngine> {
  if (web?.model === model) return web.engine;
  if (web) void (await web.engine.catch(() => null))?.unload();
  const { CreateWebWorkerMLCEngine } = await import("@mlc-ai/web-llm");
  const worker = new Worker(new URL("./llm.worker.ts", import.meta.url), { type: "module" });
  const engine = CreateWebWorkerMLCEngine(worker, model, {
    initProgressCallback: (r) => onLoad(r.progress),
  });
  web = { model, engine };
  engine.catch(() => {
    if (web?.engine === engine) web = null;
  });
  return engine;
}

async function runWebGpu(engine: Engine, p: Prompt, emit: Emit, signal: AbortSignal): Promise<string> {
  const headlines = p.sources.length;
  emit({ type: "progress", phase: "loading", headlines, load: 0 });
  const llm = await webEngine(engine.model, (frac) => emit({ type: "progress", phase: "loading", headlines, load: frac }));
  if (signal.aborted) throw new DOMException("aborted", "AbortError");
  const onAbort = () => llm.interruptGenerate();
  signal.addEventListener("abort", onAbort);
  emit({ type: "progress", phase: "reading", headlines });
  try {
    const stream = await llm.chat.completions.create({
      stream: true,
      temperature: 0.3,
      max_tokens: 700,
      messages: [
        { role: "system", content: p.system },
        // Qwen3: tắt chế độ "suy nghĩ" để trả lời nhanh
        { role: "user", content: `${p.user}\n/no_think` },
      ],
    });
    let text = "";
    let tokens = 0;
    for await (const chunk of stream) {
      const piece = chunk.choices[0]?.delta?.content ?? "";
      if (!piece) continue;
      text += piece;
      tokens++;
      emit({ type: "progress", phase: "writing", headlines, tokens, bullets: (text.match(/^\s*[-•*]\s+/gm) ?? []).length });
    }
    if (signal.aborted) throw new DOMException("aborted", "AbortError");
    return text;
  } finally {
    signal.removeEventListener("abort", onAbort);
  }
}

export async function localSummary(
  engine: Engine,
  scope: string,
  lang: string,
  f: Filters,
  emit: Emit,
  signal: AbortSignal,
): Promise<SummaryBullet[]> {
  const res = await fetch("/api/summary/prompt", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ scope, lang, ...f }),
    signal,
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const p = (await res.json()) as Prompt;
  if (!p.sources.length) return [];
  const text = engine.kind === "ollama" ? await runOllama(engine, p, emit, signal) : await runWebGpu(engine, p, emit, signal);
  return toBullets(text, p.sources);
}
