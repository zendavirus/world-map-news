import { CAT } from "../categories.js";
import { FIPS_TO_ISO } from "../fips.js";
import { saveVnArticles, type VnArticleRow } from "../db.js";

/** Các báo Việt Nam đọc qua RSS. Tin trong nước (mọi mục trừ "the-gioi") mặc định gán cho Việt Nam. */
interface Feed {
  source: string;
  url: string;
  section: "thoi-su" | "the-gioi" | "kinh-doanh" | "phap-luat";
}

const FEEDS: Feed[] = [
  { source: "VnExpress", section: "thoi-su", url: "https://vnexpress.net/rss/thoi-su.rss" },
  { source: "VnExpress", section: "the-gioi", url: "https://vnexpress.net/rss/the-gioi.rss" },
  { source: "VnExpress", section: "kinh-doanh", url: "https://vnexpress.net/rss/kinh-doanh.rss" },
  { source: "VnExpress", section: "phap-luat", url: "https://vnexpress.net/rss/phap-luat.rss" },
  { source: "Dân Trí", section: "thoi-su", url: "https://dantri.com.vn/rss/thoi-su.rss" },
  { source: "Dân Trí", section: "the-gioi", url: "https://dantri.com.vn/rss/the-gioi.rss" },
  { source: "Dân Trí", section: "kinh-doanh", url: "https://dantri.com.vn/rss/kinh-doanh.rss" },
  { source: "Tuổi Trẻ", section: "thoi-su", url: "https://tuoitre.vn/rss/thoi-su.rss" },
  { source: "Tuổi Trẻ", section: "the-gioi", url: "https://tuoitre.vn/rss/the-gioi.rss" },
  { source: "Tuổi Trẻ", section: "kinh-doanh", url: "https://tuoitre.vn/rss/kinh-doanh.rss" },
  { source: "Tuổi Trẻ", section: "phap-luat", url: "https://tuoitre.vn/rss/phap-luat.rss" },
  { source: "Thanh Niên", section: "thoi-su", url: "https://thanhnien.vn/rss/thoi-su.rss" },
  { source: "Thanh Niên", section: "the-gioi", url: "https://thanhnien.vn/rss/the-gioi.rss" },
  { source: "Thanh Niên", section: "kinh-doanh", url: "https://thanhnien.vn/rss/kinh-te.rss" },
  { source: "ZNews", section: "thoi-su", url: "https://znews.vn/rss/thoi-su.rss" },
  { source: "ZNews", section: "the-gioi", url: "https://znews.vn/rss/the-gioi.rss" },
  { source: "ZNews", section: "kinh-doanh", url: "https://znews.vn/rss/kinh-doanh-tai-chinh.rss" },
  { source: "VietNamNet", section: "thoi-su", url: "https://vietnamnet.vn/rss/thoi-su.rss" },
  { source: "VietNamNet", section: "the-gioi", url: "https://vietnamnet.vn/rss/the-gioi.rss" },
  { source: "VietNamNet", section: "kinh-doanh", url: "https://vietnamnet.vn/rss/kinh-doanh.rss" },
];

export const VN_SOURCES = [...new Set(FEEDS.map((f) => f.source))];

const SECTION_CATS: Record<Feed["section"], number> = {
  "thoi-su": CAT.politics | CAT.society,
  "the-gioi": CAT.politics,
  "kinh-doanh": CAT.economy,
  "phap-luat": CAT.society,
};

// ---------- Giải mã HTML entity (Thanh Niên dùng &acirc;, &ocirc;…) ----------

const LATIN1 =
  "Agrave Aacute Acirc Atilde Auml Aring AElig Ccedil Egrave Eacute Ecirc Euml Igrave Iacute Icirc Iuml ETH Ntilde Ograve Oacute Ocirc Otilde Ouml times Oslash Ugrave Uacute Ucirc Uuml Yacute THORN szlig agrave aacute acirc atilde auml aring aelig ccedil egrave eacute ecirc euml igrave iacute icirc iuml eth ntilde ograve oacute ocirc otilde ouml divide oslash ugrave uacute ucirc uuml yacute thorn yuml".split(
    " ",
  );
const NAMED: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—",
  lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", hellip: "…", laquo: "«", raquo: "»",
};
LATIN1.forEach((name, i) => (NAMED[name] = String.fromCharCode(192 + i)));

function decode(s: string): string {
  return s.replace(/&(#x?[0-9a-f]+|[a-z]+[0-9]*);/gi, (m, code: string) => {
    if (code[0] === "#") {
      const n = code[1] === "x" || code[1] === "X" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : m;
    }
    return NAMED[code] ?? NAMED[code.toLowerCase()] ?? m;
  });
}

function tag(item: string, name: string): string {
  const m = new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, "i").exec(item);
  if (!m) return "";
  return m[1].replace(/^\s*<!\[CDATA\[/, "").replace(/\]\]>\s*$/, "").trim();
}

function plain(html: string): string {
  return decode(decode(html).replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
}

// ---------- Nhận diện quốc gia từ tên tiếng Việt ----------

const ALIASES: Record<string, string[]> = {
  VN: ["Việt Nam", "Hà Nội", "TP.HCM"],
  US: ["Mỹ", "Hoa Kỳ", "Washington", "Nhà Trắng"],
  GB: ["Anh", "Vương quốc Anh", "London"],
  CN: ["Trung Quốc", "Bắc Kinh"],
  RU: ["Nga", "Moscow", "Điện Kremlin"],
  UA: ["Ukraine", "Kiev", "Kyiv"],
  JP: ["Nhật Bản", "Nhật", "Tokyo"],
  KR: ["Hàn Quốc", "Seoul"],
  KP: ["Triều Tiên", "Bình Nhưỡng"],
  TW: ["Đài Loan"],
  DE: ["Đức", "Berlin"],
  FR: ["Pháp", "Paris"],
  IT: ["Ý", "Italy"],
  ES: ["Tây Ban Nha"],
  IN: ["Ấn Độ"],
  AU: ["Australia", "Úc"],
  IL: ["Israel"],
  PS: ["Palestine", "Gaza", "Dải Gaza", "Bờ Tây", "Hamas"],
  IR: ["Iran", "Tehran"],
  IQ: ["Iraq"],
  SY: ["Syria"],
  LB: ["Lebanon", "Liban", "Hezbollah"],
  YE: ["Yemen", "Houthi"],
  SA: ["Arab Saudi", "Saudi Arabia", "Ả Rập Xê Út", "Ả Rập Saudi"],
  AE: ["UAE"],
  TR: ["Thổ Nhĩ Kỳ"],
  EG: ["Ai Cập"],
  TH: ["Thái Lan"],
  KH: ["Campuchia"],
  LA: ["Lào"],
  MM: ["Myanmar"],
  PH: ["Philippines"],
  NL: ["Hà Lan"],
  CH: ["Thụy Sĩ"],
  SE: ["Thụy Điển"],
  PL: ["Ba Lan"],
  BE: ["Bỉ"],
  GR: ["Hy Lạp"],
  DK: ["Đan Mạch"],
  NO: ["Na Uy"],
  FI: ["Phần Lan"],
  ZA: ["Nam Phi"],
  CZ: ["Séc", "CH Séc"],
  BY: ["Belarus"],
};

// Tên ngắn cũng là từ hoặc tên người phổ biến: chỉ chấp nhận khi không đứng cạnh một từ viết hoa
// (ví dụ "Thủ tướng Anh" được, "Anh Tuấn" hay "Nguyễn Minh Đức" thì không).
const AMBIGUOUS = new Set(["Anh", "Đức", "Ý", "Nhật", "Nga", "Mỹ", "Úc", "Séc", "Bỉ", "Lào", "Pháp", "Áo"]);

interface Matcher {
  cc: string;
  re: RegExp;
  strict: boolean;
}

function buildMatchers(): Matcher[] {
  const vi = new Intl.DisplayNames(["vi"], { type: "region" });
  const names = new Map<string, string>(); // tên → mã nước
  for (const cc of new Set(Object.values(FIPS_TO_ISO))) {
    try {
      const n = vi.of(cc);
      if (n && n !== cc && n.length >= 4) names.set(n, cc);
    } catch {
      /* bỏ qua */
    }
  }
  for (const [cc, list] of Object.entries(ALIASES)) for (const n of list) names.set(n, cc);
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return [...names.entries()]
    .sort((a, b) => b[0].length - a[0].length)
    .map(([name, cc]) => ({
      cc,
      strict: AMBIGUOUS.has(name),
      re: new RegExp(`(?<![\\p{L}\\p{N}])${esc(name)}(?![\\p{L}\\p{N}])`, "gu"),
    }));
}

const MATCHERS = buildMatchers();
const UPPER = /^\p{Lu}/u;
const HONORIFICS = new Set(
  "ông bà anh chị em cô chú bác cháu cậu dì mợ thím chồng vợ con bé cụ thầy shark".split(" "),
);

export function detectCountries(text: string): string[] {
  const found = new Set<string>();
  for (const m of MATCHERS) {
    if (found.has(m.cc)) continue;
    m.re.lastIndex = 0;
    for (const hit of text.matchAll(m.re)) {
      if (!m.strict) {
        found.add(m.cc);
        break;
      }
      const before = text.slice(0, hit.index).trimEnd().split(/\s+/).pop() ?? "";
      const after = text.slice(hit.index! + hit[0].length).trimStart().split(/\s+/)[0] ?? "";
      const prevUpper =
        (before !== "" && UPPER.test(before) && !/[.:!?"“]$/.test(before)) ||
        HONORIFICS.has(before.toLowerCase()); // "ông Anh", "chị Nga": tên người
      const nextUpper = after !== "" && UPPER.test(after);
      // "Pháp luật", "Pháp lý": không phải nước Pháp
      const notCountry = m.cc === "FR" && /^(luật|lý|lệnh|y|nhân|chế|quyền|định)\b/u.test(after);
      if (!prevUpper && !nextUpper && !notCountry) {
        found.add(m.cc);
        break;
      }
    }
  }
  return [...found];
}

// ---------- Đọc RSS ----------

const MAX_AGE = 7 * 24 * 3600;

async function fetchFeed(feed: Feed): Promise<VnArticleRow[]> {
  const res = await fetch(feed.url, {
    headers: { "User-Agent": "Mozilla/5.0 (WorldMapNews RSS reader)" },
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`${res.status}`);
  const xml = await res.text();
  const now = Math.floor(Date.now() / 1000);
  const rows: VnArticleRow[] = [];
  for (const m of xml.matchAll(/<item[\s>][\s\S]*?<\/item>/gi)) {
    const item = m[0];
    const title = plain(tag(item, "title"));
    const url = plain(tag(item, "link"));
    if (!title || !/^https?:\/\//.test(url)) continue;
    const parsed = Date.parse(plain(tag(item, "pubDate")));
    const ts = Number.isFinite(parsed) ? Math.floor(parsed / 1000) : now;
    if (ts < now - MAX_AGE || ts > now + 3600) continue;
    const summary = plain(tag(item, "description")).slice(0, 500);

    const found = detectCountries(`${title}. ${summary}`);
    const countries = feed.section === "the-gioi" ? found : [...new Set(["VN", ...found])];
    rows.push({
      url,
      title: title.slice(0, 300),
      summary,
      source: feed.source,
      section: feed.section,
      ts,
      cats: SECTION_CATS[feed.section],
      countries,
    });
    if (rows.length >= 200) break; // VietNamNet trả tới 1000 tin mỗi feed
  }
  return rows;
}

export const rssState = { lastRun: null as number | null, lastError: null as string | null, feedsOk: 0 };

export async function syncRss(): Promise<number> {
  let total = 0;
  let ok = 0;
  const errors: string[] = [];
  for (const feed of FEEDS) {
    try {
      const rows = await fetchFeed(feed);
      total += saveVnArticles(rows);
      ok++;
    } catch (err) {
      errors.push(`${feed.source}/${feed.section}: ${(err as Error).message}`);
    }
  }
  rssState.lastRun = Math.floor(Date.now() / 1000);
  rssState.feedsOk = ok;
  rssState.lastError = errors.length ? errors.join("; ") : null;
  console.log(`[rss] +${total} bài từ ${ok}/${FEEDS.length} feed${errors.length ? ` (lỗi: ${errors.join("; ")})` : ""}`);
  return total;
}
