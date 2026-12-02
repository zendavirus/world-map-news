export type Lang = "vi" | "en";

const vi = {
  appName: "Bản đồ Tin tức Thế giới",
  tagline: "Tin chính trị, kinh tế, xã hội theo từng quốc gia · nguồn GDELT",
  cat_all: "Tất cả",
  cat_politics: "Chính trị",
  cat_economy: "Kinh tế",
  cat_society: "Xã hội",
  range_24h: "24 giờ",
  range_3d: "3 ngày",
  range_7d: "7 ngày",
  metric_count: "Số lượng tin",
  metric_tone: "Sắc thái",
  search: "Tìm từ khóa (tiếng Anh, ví dụ: election)",
  clear: "Xóa",
  theme_dark: "Giao diện tối",
  theme_light: "Giao diện sáng",
  updated: "Cập nhật",
  loading: "Đang tải…",
  backfilling: "Đang tải dữ liệu GDELT",
  noData: "Chưa có dữ liệu",
  noDataHint: "Máy chủ đang tải dữ liệu lần đầu, bản đồ sẽ tự cập nhật.",
  articles: "bài",
  articlesLabel: "Số bài",
  countriesLabel: "Quốc gia",
  toneLabel: "Sắc thái TB",
  tone_neg: "Tiêu cực",
  tone_neu: "Trung tính",
  tone_pos: "Tích cực",
  legend_count: "Số bài nhắc tới quốc gia",
  legend_tone: "Sắc thái so với trung bình toàn cầu",
  legend_avg: "TB",
  legend_none: "Không có dữ liệu",
  worldBrief: "Toàn cầu",
  topCountries: "Quốc gia nóng nhất",
  topStories: "Tin nổi bật",
  quickBrief: "Tổng hợp nhanh",
  keywords: "Từ khóa nổi bật",
  trend: "Xu hướng",
  sources: "nguồn",
  more: "Nguồn khác",
  back: "Toàn cầu",
  close: "Đóng",
  aiSummary: "Tóm tắt bằng AI",
  aiRun: "Tạo tóm tắt AI",
  aiRunning: "Đang tóm tắt…",
  aiDisabled: "Muốn bật tóm tắt AI: thêm ANTHROPIC_API_KEY vào file .env rồi khởi động lại máy chủ.",
  aiOllamaOffline: "Chưa kết nối được Ollama (AI chạy trên máy). Hãy mở ứng dụng Ollama rồi thử lại.",
  aiModelMissing: (m: string) => `Ollama đang chạy nhưng chưa có model ${m}. Chạy: ollama pull ${m}`,
  aiLocal: "chạy trên máy",
  aiSources: "Bài viết gốc",
  aiPhase_loading: "Đang nạp model vào GPU…",
  aiPhase_reading: (n: number) => `Đang đọc ${n} tiêu đề…`,
  aiPhase_writing: (k: number) => `Đang viết ý thứ ${k}…`,
  aiCancel: "Hủy",
  seconds: (s: number) => `${s} giây`,
  vnPress: "Báo Việt Nam",
  vnPressSources: "VnExpress, Dân Trí, Tuổi Trẻ, Thanh Niên, ZNews, VietNamNet",
  vnPressEmpty: "Báo Việt chưa có bài nào về nước này trong khoảng thời gian đã chọn.",
  gpu: "GPU",
  gpuTitle: (name: string, temp: number) => `${name} · ${temp}°C`,
  evFeed: "Trực tiếp",
  evNext: (mmss: string) => `cập nhật sau ${mmss}`,
  evSoon: "đang cập nhật…",
  evCollapse: "Thu gọn",
  evExpand: "Mở rộng",
  evLatest: "Bài mới nhất",
  evSection: "Sự kiện đang diễn ra",
  evGlobal: "Sự kiện nổi bật",
  evNone: "Không có sự kiện nổi bật nào trong khoảng thời gian đã chọn.",
  evPrecise: "Vị trí nơi xảy ra",
  evPreciseHint: "Tọa độ nơi sự kiện xảy ra, theo dữ liệu GDELT Events (mã CAMEO)",
  evApprox: "Vị trí ước lượng",
  evApproxHint: "Ước lượng theo địa danh được nhắc đầu tiên trong bài",
  aiNoSource: "AI không ghi nguồn cho ý này",
  aiYourGpu: "chạy trên GPU của bạn",
  aiEngine: "Model",
  aiEngineOllama: "Ollama trên máy bạn",
  aiEngineWeb: "Trong trình duyệt (WebGPU)",
  aiDownload: (pct: number, gb: number) => `Đang tải model về trình duyệt… ${pct}% (khoảng ${gb} GB, chỉ tải lần đầu)`,
  aiDetecting: "Đang kiểm tra GPU của máy…",
  aiNoLocal: "Máy này chưa chạy được AI: trình duyệt không hỗ trợ WebGPU và không tìm thấy Ollama. Hãy dùng Chrome/Edge bản mới, hoặc cài Ollama.",
  aiOllamaBlocked:
    "Ollama đang chạy nhưng chặn trang này. Đặt biến môi trường OLLAMA_ORIGINS thành địa chỉ trang (ví dụ https://*.onrender.com) rồi khởi động lại Ollama.",
  aiOllamaHint: "Mẹo: cài Ollama và đặt OLLAMA_ORIGINS để dùng model lớn hơn, nhanh hơn.",
  aiCloud: "Claude API",
  aiSlowHint: "AI đang chạy trên máy, có thể mất vài chục giây (lần đầu lâu hơn vì phải nạp model).",
  aiError: "Không tạo được tóm tắt",
  briefCount: (n: string, range: string) => `${n} bài trong ${range}.`,
  briefTone: (label: string) => `Sắc thái chung: ${label.toLowerCase()}.`,
  briefTopics: (words: string) => `Chủ đề được nhắc nhiều: ${words}.`,
  briefLead: (title: string, n: number) => `Tin được nhiều báo đưa nhất (${n} nguồn): “${title}”.`,
  zoomIn: "Phóng to",
  zoomOut: "Thu nhỏ",
  zoomReset: "Về toàn cảnh",
  ticker: "Tin nóng",
  filteredBy: "Lọc theo",
  error: "Không kết nối được máy chủ",
  mapLabel: "Bản đồ thế giới, chọn một quốc gia để xem tin",
};

export type Dict = typeof vi;

const en: Dict = {
  appName: "World Map News",
  tagline: "Politics, economy and society news by country · data from GDELT",
  cat_all: "All",
  cat_politics: "Politics",
  cat_economy: "Economy",
  cat_society: "Society",
  range_24h: "24 hours",
  range_3d: "3 days",
  range_7d: "7 days",
  metric_count: "Volume",
  metric_tone: "Tone",
  search: "Search keyword (e.g. election)",
  clear: "Clear",
  theme_dark: "Dark theme",
  theme_light: "Light theme",
  updated: "Updated",
  loading: "Loading…",
  backfilling: "Loading GDELT data",
  noData: "No data yet",
  noDataHint: "The server is loading data for the first time; the map will update by itself.",
  articles: "articles",
  articlesLabel: "Articles",
  countriesLabel: "Countries",
  toneLabel: "Avg tone",
  tone_neg: "Negative",
  tone_neu: "Neutral",
  tone_pos: "Positive",
  legend_count: "Articles mentioning the country",
  legend_tone: "Tone relative to the global average",
  legend_avg: "avg",
  legend_none: "No data",
  worldBrief: "World",
  topCountries: "Hottest countries",
  topStories: "Top stories",
  quickBrief: "Quick brief",
  keywords: "Trending keywords",
  trend: "Trend",
  sources: "outlets",
  more: "Other outlets",
  back: "World",
  close: "Close",
  aiSummary: "AI summary",
  aiRun: "Generate AI summary",
  aiRunning: "Summarizing…",
  aiDisabled: "To enable AI summaries, add ANTHROPIC_API_KEY to the .env file and restart the server.",
  aiOllamaOffline: "Cannot reach Ollama (local AI). Open the Ollama app and try again.",
  aiModelMissing: (m) => `Ollama is running but model ${m} is not installed. Run: ollama pull ${m}`,
  aiLocal: "local",
  aiSources: "Source articles",
  aiPhase_loading: "Loading the model onto the GPU…",
  aiPhase_reading: (n) => `Reading ${n} headlines…`,
  aiPhase_writing: (k) => `Writing point ${k}…`,
  aiCancel: "Cancel",
  seconds: (s) => `${s}s`,
  vnPress: "Vietnamese press",
  vnPressSources: "VnExpress, Dân Trí, Tuổi Trẻ, Thanh Niên, ZNews, VietNamNet",
  vnPressEmpty: "No Vietnamese press articles about this country in the selected period.",
  gpu: "GPU",
  gpuTitle: (name, temp) => `${name} · ${temp}°C`,
  evFeed: "Live",
  evNext: (mmss) => `next update in ${mmss}`,
  evSoon: "updating…",
  evCollapse: "Collapse",
  evExpand: "Expand",
  evLatest: "Latest article",
  evSection: "Happening now",
  evGlobal: "Top events",
  evNone: "No notable events in the selected period.",
  evPrecise: "Exact location",
  evPreciseHint: "Where the event took place, from GDELT Events (CAMEO codes)",
  evApprox: "Approximate location",
  evApproxHint: "Estimated from the first place mentioned in the articles",
  aiNoSource: "The AI did not cite a source for this point",
  aiYourGpu: "on your GPU",
  aiEngine: "Model",
  aiEngineOllama: "Ollama on your computer",
  aiEngineWeb: "In the browser (WebGPU)",
  aiDownload: (pct, gb) => `Downloading the model into the browser… ${pct}% (about ${gb} GB, first time only)`,
  aiDetecting: "Checking this computer's GPU…",
  aiNoLocal: "AI cannot run here: the browser has no WebGPU and Ollama was not found. Use a recent Chrome/Edge, or install Ollama.",
  aiOllamaBlocked:
    "Ollama is running but blocks this page. Set the OLLAMA_ORIGINS environment variable to this site (e.g. https://*.onrender.com) and restart Ollama.",
  aiOllamaHint: "Tip: install Ollama and set OLLAMA_ORIGINS to use a larger, faster model.",
  aiCloud: "Claude API",
  aiSlowHint: "Running on this machine; this can take a few dozen seconds (longer the first time while the model loads).",
  aiError: "Could not create the summary",
  briefCount: (n, range) => `${n} articles in the last ${range}.`,
  briefTone: (label) => `Overall tone: ${label.toLowerCase()}.`,
  briefTopics: (words) => `Most mentioned topics: ${words}.`,
  briefLead: (title, n) => `Most covered story (${n} outlets): “${title}”.`,
  zoomIn: "Zoom in",
  zoomOut: "Zoom out",
  zoomReset: "Reset view",
  ticker: "Breaking",
  filteredBy: "Filtered by",
  error: "Cannot reach the server",
  mapLabel: "World map, pick a country to see its news",
};

export const DICTS: Record<Lang, Dict> = { vi, en };

export function countryName(cc: string, lang: Lang): string {
  try {
    return new Intl.DisplayNames([lang], { type: "region" }).of(cc) ?? cc;
  } catch {
    return cc;
  }
}

export function flag(cc: string): string {
  if (!/^[A-Z]{2}$/.test(cc) || cc === "XK") return "";
  return String.fromCodePoint(...[...cc].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
}

export function timeAgo(ts: number, lang: Lang): string {
  // Giờ của GDELT có thể đi trước đồng hồ máy vài phút: không bao giờ hiện "sau … nữa"
  const diff = Math.min(0, ts - Date.now() / 1000);
  const rtf = new Intl.RelativeTimeFormat(lang, { numeric: "auto" });
  const abs = Math.abs(diff);
  if (abs < 60) return rtf.format(0, "minute");
  if (abs < 3600) return rtf.format(Math.round(diff / 60), "minute");
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), "hour");
  return rtf.format(Math.round(diff / 86400), "day");
}

export function fmtNum(n: number, lang: Lang): string {
  return new Intl.NumberFormat(lang).format(n);
}

export function toneKey(tone: number): "tone_neg" | "tone_neu" | "tone_pos" {
  if (tone <= -1.5) return "tone_neg";
  if (tone >= 1) return "tone_pos";
  return "tone_neu";
}
