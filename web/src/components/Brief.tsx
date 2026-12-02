import { useEffect, useRef, useState } from "react";
import {
  api,
  type AiInfo,
  type Cluster,
  type Filters,
  type Keyword,
  type SummaryBullet,
  type SummaryEvent,
  type SummaryPhase,
} from "../api";
import { fmtNum, toneKey, type Dict, type Lang } from "../i18n";
import { detectLocalAi, localSummary, preferredEngine, savePreferred, type Engine, type LocalAiInfo } from "../localAi";

interface Props {
  scope: string; // "GLOBAL" hoặc mã nước
  count: number;
  tone: number;
  clusters: Cluster[];
  keywords: Keyword[];
  filters: Filters;
  ai: AiInfo | null;
  lang: Lang;
  t: Dict;
}

interface ProgressState {
  phase: SummaryPhase;
  phaseStart: number;
  startedAt: number;
  headlines: number;
  tokens: number;
  bullets: number;
  load?: number; // 0..1: tiến độ tải model vào trình duyệt (WebGPU)
}

// Số đoạn (token) trung bình của một bản tóm tắt 5–6 ý kèm số nguồn (đo trên qwen3.8:27b: ~190)
const EXPECTED_TOKENS = 210;

/**
 * Ước lượng % hoàn thành. Hai giai đoạn đầu (nạp model, đọc tiêu đề) không có số liệu thật,
 * nên tăng dần chậm lại theo thời gian; giai đoạn viết dựa trên số token đã sinh ra.
 */
function percent(p: ProgressState, now: number): number {
  const t = (now - p.phaseStart) / 1000;
  if (p.phase === "loading") return 3 + 27 * (p.load != null ? p.load : 1 - Math.exp(-t / 25));
  if (p.phase === "reading") return 30 + 15 * (1 - Math.exp(-t / 8));
  const byTokens = Math.min(1, p.tokens / EXPECTED_TOKENS);
  const byBullets = Math.min(1, p.bullets / 6);
  return Math.min(97, 45 + 52 * Math.max(byTokens, byBullets * 0.9));
}

/** Tổng hợp nhanh không dùng AI + nút tóm tắt AI kèm thanh tiến độ. */
export function Brief({ scope, count, tone, clusters, keywords, filters, ai: aiInfo, lang, t }: Props) {
  const [ai, setAi] = useState<{
    state: "idle" | "loading" | "done" | "error";
    bullets: SummaryBullet[];
    error?: string;
    seconds?: number;
  }>({ state: "idle", bullets: [] });
  const [progress, setProgress] = useState<ProgressState | null>(null);
  const [now, setNow] = useState(Date.now());
  const abortRef = useRef<AbortController | null>(null);

  // Bản online: AI chạy trên GPU của người xem; tìm Ollama trên máy họ hoặc dùng WebGPU
  const browserAi = aiInfo?.provider === "browser";
  const [local, setLocal] = useState<LocalAiInfo | null>(null);
  const [engine, setEngine] = useState<Engine | null>(null);
  useEffect(() => {
    if (!browserAi) return;
    let alive = true;
    void detectLocalAi().then((info) => {
      if (!alive) return;
      setLocal(info);
      setEngine(preferredEngine(info));
    });
    return () => {
      alive = false;
    };
  }, [browserAi]);
  const pickEngine = (key: string) => {
    const e = local?.engines.find((x) => `${x.kind}:${x.model}` === key);
    if (!e) return;
    setEngine(e);
    savePreferred(e);
  };
  const modelLabel = browserAi
    ? `${engine?.label ?? ""} · ${t.aiYourGpu}`
    : `${aiInfo?.model ?? ""} · ${aiInfo?.provider === "ollama" ? t.aiLocal : t.aiCloud}`;

  // Đổi phạm vi/bộ lọc/ngôn ngữ thì hủy yêu cầu đang chạy và xóa bản tóm tắt cũ
  useEffect(() => {
    abortRef.current?.abort();
    setAi({ state: "idle", bullets: [] });
    setProgress(null);
  }, [scope, filters.range, filters.category, filters.q, lang]);
  useEffect(() => () => abortRef.current?.abort(), []);

  // Đồng hồ cập nhật thanh tiến độ trong lúc chờ
  useEffect(() => {
    if (ai.state !== "loading") return;
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [ai.state]);

  const rangeLabel = t[`range_${filters.range}`];
  const lead = clusters[0];
  const words = keywords
    .slice(0, 5)
    .map((k) => k.word)
    .join(", ");

  const run = async () => {
    const ac = new AbortController();
    abortRef.current = ac;
    const start = Date.now();
    setAi({ state: "loading", bullets: [] });
    setProgress({ phase: "reading", phaseStart: start, startedAt: start, headlines: 0, tokens: 0, bullets: 0 });
    const onEvent = (ev: SummaryEvent) => {
      if (ev.type !== "progress") return;
      setProgress((prev) => {
        const base = prev ?? { phaseStart: start, startedAt: start, headlines: 0, tokens: 0, bullets: 0, phase: ev.phase };
        return {
          ...base,
          phase: ev.phase,
          phaseStart: base.phase === ev.phase ? base.phaseStart : Date.now(),
          headlines: ev.headlines ?? base.headlines,
          tokens: ev.tokens ?? base.tokens,
          bullets: ev.bullets ?? base.bullets,
          load: ev.load ?? (ev.phase === "loading" ? base.load : undefined),
        };
      });
    };
    try {
      const bullets =
        browserAi && engine
          ? await localSummary(engine, scope, lang, filters, onEvent, ac.signal)
          : await api.summary(scope, lang, filters, onEvent, ac.signal);
      setAi({ state: "done", bullets, seconds: Math.round((Date.now() - start) / 1000) });
    } catch (err) {
      if (ac.signal.aborted) {
        setAi({ state: "idle", bullets: [] });
      } else {
        setAi({ state: "error", bullets: [], error: (err as Error).message });
      }
    } finally {
      setProgress(null);
    }
  };

  const cancel = () => abortRef.current?.abort();

  if (!count) return <p className="muted">{t.noData}</p>;

  const pct = progress ? Math.round(percent(progress, now)) : 0;
  const elapsed = progress ? Math.round((now - progress.startedAt) / 1000) : 0;
  const phaseLabel = progress
    ? progress.phase === "loading"
      ? progress.load != null && engine?.kind === "webgpu"
        ? t.aiDownload(Math.round(progress.load * 100), engine.sizeGB ?? 0)
        : t.aiPhase_loading
      : progress.phase === "reading"
        ? t.aiPhase_reading(progress.headlines || clusters.length)
        : t.aiPhase_writing(Math.max(1, progress.bullets))
    : "";

  return (
    <div className="brief">
      <p>{t.briefCount(fmtNum(count, lang), rangeLabel.toLowerCase())}</p>
      <p>{t.briefTone(t[toneKey(tone)])}</p>
      {words && <p>{t.briefTopics(words)}</p>}
      {lead && <p>{t.briefLead(lead.title, lead.sources)}</p>}

      <div className="ai-box">
        {browserAi && !local ? (
          <p className="hint">{t.aiDetecting}</p>
        ) : browserAi && !engine ? (
          <p className="hint">{local?.ollama === "blocked" ? t.aiOllamaBlocked : t.aiNoLocal}</p>
        ) : aiInfo?.enabled ? (
          <>
            {ai.state !== "done" && ai.state !== "loading" && (
              <>
                <div className="ai-row">
                  <button className="btn" onClick={run}>
                    {t.aiRun}
                  </button>
                  {browserAi && local && local.engines.length > 1 ? (
                    <select
                      className="ai-engine"
                      aria-label={t.aiEngine}
                      value={engine ? `${engine.kind}:${engine.model}` : ""}
                      onChange={(e) => pickEngine(e.target.value)}
                    >
                      {(["ollama", "webgpu"] as const).map((kind) => {
                        const list = local.engines.filter((x) => x.kind === kind);
                        if (!list.length) return null;
                        return (
                          <optgroup key={kind} label={kind === "ollama" ? t.aiEngineOllama : t.aiEngineWeb}>
                            {list.map((x) => (
                              <option key={x.model} value={`${x.kind}:${x.model}`}>
                                {x.label}
                                {x.sizeGB ? ` (${x.sizeGB} GB)` : ""}
                              </option>
                            ))}
                          </optgroup>
                        );
                      })}
                    </select>
                  ) : (
                    <span className="hint">{modelLabel}</span>
                  )}
                </div>
                {browserAi && local && local.ollama !== "ok" && (
                  <p className="hint" style={{ marginTop: 6 }}>
                    {local.ollama === "blocked" ? t.aiOllamaBlocked : t.aiOllamaHint}
                  </p>
                )}
              </>
            )}

            {ai.state === "loading" && progress && (
              <div className="ai-progress" aria-live="polite">
                <div className="ai-row">
                  <span className="phase">{phaseLabel}</span>
                  <span className="hint">
                    {pct}% · {t.seconds(elapsed)}
                  </span>
                  <button className="link-btn" onClick={cancel}>
                    {t.aiCancel}
                  </button>
                </div>
                <div
                  className="bar"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={pct}
                  aria-label={t.aiRunning}
                >
                  <div className={`fill${progress.phase !== "writing" ? " waiting" : ""}`} style={{ width: `${pct}%` }} />
                </div>
                <p className="hint">{modelLabel}</p>
              </div>
            )}

            {ai.state === "error" && (
              <p className="hint" role="alert" style={{ marginTop: 8 }}>
                {t.aiError}: {ai.error}
              </p>
            )}

            {ai.state === "done" && (
              <>
                <strong style={{ fontSize: 12 }}>
                  {t.aiSummary} · {browserAi ? engine?.label : aiInfo.model}
                  {ai.seconds ? ` · ${t.seconds(ai.seconds)}` : ""}
                </strong>
                <ul>
                  {ai.bullets.map((b, i) => (
                    <li key={i}>
                      {b.text}
                      {b.sources.length > 0 ? (
                        <ul className="ai-sources" aria-label={t.aiSources}>
                          {b.sources.map((s) => (
                            <li key={s.url}>
                              <a href={s.url} target="_blank" rel="noopener noreferrer" title={s.title}>
                                {s.title}
                              </a>
                              <span>
                                {" "}
                                · {s.source}
                                {s.outlets > 1 ? ` · ${s.outlets} ${t.sources}` : ""}
                              </span>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <div className="ai-sources none">{t.aiNoSource}</div>
                      )}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </>
        ) : (
          <p className="hint">
            {aiInfo?.reason === "ollama_offline"
              ? t.aiOllamaOffline
              : aiInfo?.reason === "model_missing"
                ? t.aiModelMissing(aiInfo.model)
                : t.aiDisabled}
          </p>
        )}
      </div>
    </div>
  );
}
