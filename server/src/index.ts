import express, { type Request, type Response } from "express";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import type { SummaryBullet } from "./summarize.js";
import type { Cluster } from "./aggregate.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const rootEnv = path.resolve(here, "..", "..", ".env");
if (fs.existsSync(rootEnv)) process.loadEnvFile(rootEnv);

const { stats } = await import("./db.js");
const { parseFilters, countryStats, countryDetail, globalOverview, mapEvents } = await import("./aggregate.js");
const { startScheduler, onIngest, ingestState } = await import("./ingest/scheduler.js");
const { aiStatus, summarize, buildPrompt, AiError } = await import("./summarize.js");
const { gpuSample } = await import("./gpu.js");

// Render (và nhiều host khác) truyền cổng qua PORT
const PORT = Number(process.env.API_PORT || (process.env.NODE_ENV === "production" ? process.env.PORT : "") || 8787);
const BACKFILL_HOURS = Math.min(168, Math.max(1, Number(process.env.BACKFILL_HOURS || 24)));

// ---------- Cache theo phiên bản dữ liệu ----------
let dataVersion = 0;
const cache = new Map<string, unknown>();
onIngest(() => {
  dataVersion++;
  cache.clear();
});

function cached<T>(key: string, fn: () => T): T {
  const k = `${dataVersion}|${key}`;
  if (cache.has(k)) return cache.get(k) as T;
  const v = fn();
  cache.set(k, v);
  if (cache.size > 500) cache.delete(cache.keys().next().value!);
  return v;
}

const enNames = new Intl.DisplayNames(["en"], { type: "region" });
const viNames = new Intl.DisplayNames(["vi"], { type: "region" });
function countryNames(cc: string): string[] {
  const out: string[] = [];
  try {
    out.push(enNames.of(cc) ?? "", viNames.of(cc) ?? "");
  } catch {
    /* mã không hợp lệ */
  }
  return out.filter(Boolean);
}

const app = express();
app.use(express.json({ limit: "32kb" }));

app.get("/api/status", async (_req, res) => {
  const ai = await aiStatus();
  res.json({
    ...stats(),
    dataVersion,
    aiEnabled: ai.enabled,
    ai,
    ingest: { ...ingestState },
    backfillHours: BACKFILL_HOURS,
  });
});

// Bản online (không có GPU) đọc GPU của người xem qua bản chạy trên máy họ: cho phép các trang trong
// GPU_CORS_ORIGINS (phân tách bằng dấu phẩy, hỗ trợ "*.") gọi /api/gpu. Chỉ mở cho endpoint này.
const GPU_ORIGINS = (process.env.GPU_CORS_ORIGINS ?? "https://world-map-news.onrender.com")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean)
  .map((o) => new RegExp(`^${o.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, "[a-z0-9-]+")}$`, "i"));

function gpuCors(req: Request, res: Response) {
  const origin = req.headers.origin;
  if (origin && GPU_ORIGINS.some((re) => re.test(origin))) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Private-Network", "true"); // Chrome: trang public gọi localhost
  }
  res.setHeader("Vary", "Origin");
}

app.options("/api/gpu", (req, res) => {
  gpuCors(req, res);
  res.setHeader("Access-Control-Allow-Methods", "GET");
  res.sendStatus(204);
});

app.get("/api/gpu", (req, res) => {
  gpuCors(req, res);
  res.setHeader("Cache-Control", "no-store");
  res.json(gpuSample());
});

app.get("/api/events", (req, res) => {
  const f = parseFilters(req.query);
  res.json(cached(`events|${JSON.stringify(f)}`, () => mapEvents(f)));
});

app.get("/api/countries", (req, res) => {
  const f = parseFilters(req.query);
  res.json(cached(`countries|${JSON.stringify(f)}`, () => countryStats(f)));
});

app.get("/api/country/:cc", (req, res) => {
  const cc = String(req.params.cc).toUpperCase();
  if (!/^[A-Z]{2}$/.test(cc)) {
    res.status(400).json({ error: "Mã quốc gia không hợp lệ" });
    return;
  }
  const f = parseFilters(req.query);
  res.json(cached(`country|${cc}|${JSON.stringify(f)}`, () => countryDetail(f, cc, countryNames(cc))));
});

app.get("/api/global", (req, res) => {
  const f = parseFilters(req.query);
  res.json(cached(`global|${JSON.stringify(f)}`, () => globalOverview(f)));
});

// ---------- Tóm tắt AI (tùy chọn) ----------
const summaryCache = new Map<string, { at: number; bullets: SummaryBullet[] }>();
const RANGE_LABEL: Record<string, string> = { "24h": "last 24 hours", "3d": "last 3 days", "7d": "last 7 days" };

function summaryInput(body: Record<string, unknown>) {
  const scope = typeof body.scope === "string" ? body.scope.toUpperCase() : "GLOBAL";
  const lang: "vi" | "en" = body.lang === "en" ? "en" : "vi";
  const f = parseFilters(body);
  if (scope !== "GLOBAL" && !/^[A-Z]{2}$/.test(scope)) return null;
  return { scope, lang, f };
}

// Tin quốc tế (GDELT) trước, sau đó là tin báo Việt Nam về cùng nước đó
function summaryClusters(scope: string, f: ReturnType<typeof parseFilters>): Cluster[] {
  if (scope === "GLOBAL") return cached(`global|${JSON.stringify(f)}`, () => globalOverview(f)).clusters.slice(0, 30);
  const d = cached(`country|${scope}|${JSON.stringify(f)}`, () => countryDetail(f, scope, countryNames(scope)));
  const vn = d.vnPress.clusters.slice(0, 10);
  return [...d.clusters.slice(0, 30 - vn.length), ...vn];
}

function summaryRequest(scope: string, lang: "vi" | "en", f: ReturnType<typeof parseFilters>, clusters: Cluster[]) {
  return {
    scopeLabel: scope === "GLOBAL" ? "the whole world" : (enNames.of(scope) ?? scope),
    lang,
    rangeLabel: RANGE_LABEL[f.range],
    categoryLabel: f.category === "all" ? "all topics" : f.category,
    clusters,
  };
}

// AI chạy phía trình duyệt (GPU của người xem): máy chủ chỉ trả prompt và danh sách bài gốc
app.post("/api/summary/prompt", (req: Request, res: Response) => {
  const input = summaryInput((req.body ?? {}) as Record<string, unknown>);
  if (!input) {
    res.status(400).json({ error: "scope không hợp lệ" });
    return;
  }
  const clusters = summaryClusters(input.scope, input.f);
  res.json(buildPrompt(summaryRequest(input.scope, input.lang, input.f, clusters)));
});

app.post("/api/summary", async (req: Request, res: Response) => {
  const ai = await aiStatus();
  if (!ai.enabled) {
    res.status(503).json({ error: ai.reason ?? "ai_disabled" });
    return;
  }
  const input = summaryInput((req.body ?? {}) as Record<string, unknown>);
  if (!input) {
    res.status(400).json({ error: "scope không hợp lệ" });
    return;
  }
  const { scope, lang, f } = input;
  // Cache theo mốc 15 phút
  const slot = Math.floor(Date.now() / (15 * 60 * 1000));
  const key = `${ai.provider}:${ai.model}|${scope}|${lang}|${JSON.stringify(f)}|${slot}`;
  // Trả về dạng NDJSON: mỗi dòng là một sự kiện tiến độ, dòng cuối là kết quả
  res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("X-Accel-Buffering", "no");
  const send = (ev: Record<string, unknown>) => {
    if (!res.writableEnded) res.write(JSON.stringify(ev) + "\n");
  };

  const hit = summaryCache.get(key);
  if (hit) {
    send({ type: "done", bullets: hit.bullets, cached: true });
    res.end();
    return;
  }

  const clusters = summaryClusters(scope, f);
  if (!clusters.length) {
    send({ type: "done", bullets: [], cached: false });
    res.end();
    return;
  }

  // Người dùng chuyển nước khác hoặc đóng trang: hủy luôn yêu cầu tới model
  const ac = new AbortController();
  res.on("close", () => {
    if (!res.writableFinished) ac.abort();
  });

  try {
    const bullets = await summarize(
      summaryRequest(scope, lang, f, clusters),
      (p) => send({ type: "progress", ...p }),
      ac.signal,
    );
    summaryCache.set(key, { at: Date.now(), bullets });
    if (summaryCache.size > 200) summaryCache.delete(summaryCache.keys().next().value!);
    send({ type: "done", bullets, cached: false });
  } catch (err) {
    if (!ac.signal.aborted) {
      console.warn("[summary] lỗi:", (err as Error).message);
      send({ type: "error", status: err instanceof AiError ? err.status : 500, message: (err as Error).message });
    }
  }
  res.end();
});

// ---------- Phục vụ bản build của web (chế độ production) ----------
const dist = path.resolve(here, "..", "..", "web", "dist");
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(path.join(dist, "index.html")));
}

const server = app.listen(PORT, () => {
  console.log(`[server] http://localhost:${PORT}  (backfill ${BACKFILL_HOURS}h)`);
  void aiStatus().then((ai) =>
    console.log(
      `[server] AI: ${ai.enabled ? "bật" : "tắt"} · ${ai.provider} · ${ai.model}${ai.reason ? ` (${ai.reason})` : ""}`,
    ),
  );
  startScheduler(BACKFILL_HOURS);
});
server.on("error", (err: NodeJS.ErrnoException) => {
  if (err.code === "EADDRINUSE") {
    console.error(
      `[server] Cổng ${PORT} đang bị chương trình khác dùng (có thể là một lần "npm run dev" khác chưa tắt). ` +
        `Tắt chương trình đó hoặc đặt API_PORT khác trong .env.`,
    );
  } else {
    console.error("[server] Lỗi khởi động:", err.message);
  }
  process.exit(1);
});
