export type Range = "24h" | "3d" | "7d";
export type Category = "all" | "politics" | "economy" | "society";
export type Metric = "count" | "tone";

export interface Filters {
  range: Range;
  category: Category;
  q: string;
}

export interface CountryStat {
  cc: string;
  count: number;
  tone: number;
}

export interface Cluster {
  title: string;
  url: string;
  source: string;
  ts: number;
  tone: number;
  articles: number;
  sources: number;
  links: { title: string; url: string; source: string }[];
}

export interface TimelinePoint {
  t: number;
  count: number;
  tone: number | null;
}

export interface Keyword {
  word: string;
  count: number;
}

export interface VnPress {
  count: number;
  clusters: Cluster[];
}

export interface CountryDetail {
  cc: string;
  count: number;
  tone: number;
  clusters: Cluster[];
  keywords: Keyword[];
  timeline: TimelinePoint[];
  vnPress: VnPress;
}

export interface MapEvent {
  id: string;
  type: string;
  cc: string;
  lat: number;
  lon: number;
  place: string;
  articles: number;
  strong: number;
  sources: number;
  firstTs: number;
  lastTs: number;
  lastHour: number;
  tone: number;
  headline: string;
  url: string;
  source: string;
  links: { title: string; url: string; source: string }[];
  precise: boolean;
}

export interface GpuSample {
  available: boolean;
  name?: string;
  util?: number;
  memUsed?: number;
  memTotal?: number;
  temp?: number;
}

export type SummaryPhase = "loading" | "reading" | "writing";

export type SummaryEvent =
  | { type: "progress"; phase: SummaryPhase; headlines?: number; tokens?: number; bullets?: number; load?: number }
  | { type: "done"; bullets: SummaryBullet[]; cached: boolean }
  | { type: "error"; status: number; message: string };

export interface GlobalOverview {
  articles: number;
  tone: number;
  countries: number;
  topCountries: CountryStat[];
  clusters: Cluster[];
  keywords: Keyword[];
  timeline: TimelinePoint[];
  vnPress: VnPress;
}

export interface SummarySource {
  title: string;
  url: string;
  source: string;
  outlets: number;
}

export interface SummaryBullet {
  text: string;
  sources: SummarySource[];
}

export interface AiInfo {
  enabled: boolean;
  provider: "ollama" | "anthropic" | "browser";
  model: string;
  reason?: "no_key" | "ollama_offline" | "model_missing";
}

export interface Status {
  articles: number;
  oldest: number | null;
  newest: number | null;
  lastFile: number | null;
  vnArticles: number;
  vnNewest: number | null;
  dataVersion: number;
  aiEnabled: boolean;
  ai: AiInfo;
  backfillHours: number;
  ingest: { running: boolean; backfillTotal: number; backfillDone: number; lastError: string | null; lastRun: number | null };
}

function qs(f: Filters) {
  const p = new URLSearchParams({ range: f.range, category: f.category });
  if (f.q) p.set("q", f.q);
  return p.toString();
}

async function get<T>(url: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`${res.status}`);
  return res.json() as Promise<T>;
}

export const api = {
  status: (signal?: AbortSignal) => get<Status>("/api/status", signal),
  countries: (f: Filters, signal?: AbortSignal) => get<CountryStat[]>(`/api/countries?${qs(f)}`, signal),
  country: (cc: string, f: Filters, signal?: AbortSignal) => get<CountryDetail>(`/api/country/${cc}?${qs(f)}`, signal),
  global: (f: Filters, signal?: AbortSignal) => get<GlobalOverview>(`/api/global?${qs(f)}`, signal),
  gpu: (signal?: AbortSignal) => get<GpuSample>("/api/gpu", signal),
  events: (f: Filters, signal?: AbortSignal) => get<MapEvent[]>(`/api/events?${qs(f)}`, signal),
  /** Tóm tắt AI dạng stream: gọi onEvent cho từng sự kiện tiến độ, trả về danh sách ý khi xong. */
  async summary(
    scope: string,
    lang: string,
    f: Filters,
    onEvent: (ev: SummaryEvent) => void,
    signal?: AbortSignal,
  ): Promise<SummaryBullet[]> {
    const res = await fetch("/api/summary", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ scope, lang, ...f }),
      signal,
    });
    if (!res.ok || !res.body) {
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(body.error || String(res.status));
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      let nl: number;
      while ((nl = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line) continue;
        const ev = JSON.parse(line) as SummaryEvent;
        onEvent(ev);
        if (ev.type === "done") return ev.bullets;
        if (ev.type === "error") throw new Error(ev.message);
      }
    }
    throw new Error("Kết nối bị ngắt trước khi tóm tắt xong");
  },
};
