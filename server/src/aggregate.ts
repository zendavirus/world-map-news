import { db } from "./db.js";
import { categoryMask } from "./categories.js";

export type Range = "24h" | "3d" | "7d";
const RANGE_SECONDS: Record<Range, number> = { "24h": 86400, "3d": 3 * 86400, "7d": 7 * 86400 };
// Số bucket cho biểu đồ xu hướng
const BUCKET_SECONDS: Record<Range, number> = { "24h": 3600, "3d": 3 * 3600, "7d": 6 * 3600 };

export interface Filters {
  range: Range;
  category: string;
  q: string;
}

export function parseFilters(query: Record<string, unknown>): Filters {
  const range = (["24h", "3d", "7d"] as const).includes(query.range as Range) ? (query.range as Range) : "24h";
  const category = typeof query.category === "string" ? query.category : "all";
  const q = typeof query.q === "string" ? query.q.trim().slice(0, 80) : "";
  return { range, category, q };
}

function now() {
  return Math.floor(Date.now() / 1000);
}

function since(range: Range) {
  return now() - RANGE_SECONDS[range];
}

function likePattern(q: string) {
  return `%${q.replace(/[\\%_]/g, (m) => "\\" + m)}%`;
}

/** Ghép mệnh đề WHERE dùng chung. Bảng mentions có alias m, articles có alias a. */
function where(f: Filters, extra: string[] = [], params: (string | number)[] = []) {
  const clauses = ["m.ts >= ?", ...extra];
  const p: (string | number)[] = [since(f.range), ...params];
  const mask = categoryMask(f.category);
  if (mask) {
    clauses.push("(m.cats & ?) != 0");
    p.push(mask);
  }
  let join = "";
  if (f.q) {
    join = "JOIN articles a ON a.id = m.article_id";
    clauses.push("a.title LIKE ? ESCAPE '\\'");
    p.push(likePattern(f.q));
  }
  return { join, sql: clauses.join(" AND "), params: p };
}

export interface CountryStat {
  cc: string;
  count: number;
  tone: number;
}

export function countryStats(f: Filters): CountryStat[] {
  const w = where(f);
  const rows = db
    .prepare(
      `SELECT m.cc AS cc, COUNT(*) AS count, AVG(m.tone) AS tone
       FROM mentions m ${w.join} WHERE ${w.sql} GROUP BY m.cc`,
    )
    .all(...w.params) as unknown as CountryStat[];
  return rows.map((r) => ({ cc: r.cc, count: r.count, tone: Math.round(r.tone * 100) / 100 }));
}

// ---------- Gom cụm tiêu đề ----------

const STOP = new Set(
  (
    "the a an and or of to in on for with at by from as is are was were be been has have had it its this that these those " +
    "after before over under into about amid against says say said new news live update updates latest video watch photos " +
    "will would could can may might not no but than then there their they them his her he she we you your our who what when " +
    "where why how all more most up out off just also two one first last year years day days week today yesterday time " +
    "per via vs report reports amp de la le el en y del des les und der die das"
  ).split(" "),
);

const VI_CHARS = /[ăâđêôơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/i;
const VI_STOP = new Set("và của các cho với là có được trong khi người một những đã sẽ này đến từ ở tại về vì không".split(" "));

export function tokenize(title: string): string[] {
  const words = title
    .toLowerCase()
    .replace(/[‘’']/g, "")
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
  // Tiếng Việt: mỗi âm tiết là một chữ, nên dùng cặp âm tiết liền nhau ("giá vàng", "hà nội") làm token
  if (VI_CHARS.test(title)) {
    const out: string[] = [];
    for (let i = 0; i + 1 < words.length; i++) {
      const a = words[i];
      const b = words[i + 1];
      if (/^\d+$/.test(a) || /^\d+$/.test(b) || (VI_STOP.has(a) && VI_STOP.has(b))) continue;
      out.push(`${a} ${b}`);
    }
    return out;
  }
  return words.filter((t) => t.length >= 3 && !STOP.has(t) && !/^\d+$/.test(t));
}

/** Bỏ phần đuôi tên báo, ví dụ "Tiêu đề - Reuters" hoặc "Tiêu đề | BBC News". */
export function stripSourceSuffix(title: string): string {
  const parts = title.split(/\s+[|\-–—]\s+/);
  if (parts.length > 1 && parts[parts.length - 1].length <= 40) parts.pop();
  return parts.join(" - ").trim();
}

interface ArticleLite {
  title: string;
  url: string;
  source: string;
  ts: number;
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

/**
 * Gom các tiêu đề giống nhau thành cụm và xếp hạng theo số nguồn đưa tin.
 * `boost` cho phép ưu tiên cụm có tiêu đề nhắc trực tiếp tới quốc gia đang xem.
 */
export function clusterArticles(
  items: ArticleLite[],
  boost?: (title: string) => number,
  stripSuffix = true,
): Cluster[] {
  type C = { tokens: Set<string>; items: ArticleLite[]; sources: Set<string> };
  const clusters: C[] = [];
  const index = new Map<string, number[]>(); // token → các cụm chứa token đó

  for (const it of items) {
    const title = stripSuffix ? stripSourceSuffix(it.title) : it.title;
    const toks = new Set(tokenize(title));
    if (toks.size < 2) continue;

    // Tìm cụm ứng viên qua inverted index
    const hits = new Map<number, number>();
    for (const t of toks) for (const ci of index.get(t) ?? []) hits.set(ci, (hits.get(ci) ?? 0) + 1);
    let best = -1;
    let bestScore = 0;
    for (const [ci, inter] of hits) {
      const union = toks.size + clusters[ci].tokens.size - inter;
      const j = inter / union;
      if (j > bestScore) {
        bestScore = j;
        best = ci;
      }
    }

    if (best >= 0 && bestScore >= 0.45) {
      const c = clusters[best];
      c.items.push({ ...it, title });
      c.sources.add(it.source);
    } else {
      const ci = clusters.length;
      clusters.push({ tokens: toks, items: [{ ...it, title }], sources: new Set([it.source]) });
      for (const t of toks) {
        const arr = index.get(t);
        if (arr) arr.push(ci);
        else index.set(t, [ci]);
      }
    }
  }

  return clusters
    .map((c) => {
      // Bài đại diện: bài mới nhất trong cụm (items đã sắp xếp mới → cũ)
      const head = c.items[0];
      const seen = new Set<string>();
      const links = [];
      for (const it of c.items) {
        if (seen.has(it.source)) continue;
        seen.add(it.source);
        links.push({ title: it.title, url: it.url, source: it.source });
        if (links.length >= 5) break;
      }
      return {
        title: head.title,
        url: head.url,
        source: head.source,
        ts: head.ts,
        tone: Math.round((c.items.reduce((s, x) => s + x.tone, 0) / c.items.length) * 100) / 100,
        articles: c.items.length,
        sources: c.sources.size,
        links,
      };
    })
    // Căn bậc hai để một thông cáo báo chí đăng lại trên hàng chục trang không lấn át mọi tin khác
    .map((c) => ({ c, score: Math.sqrt(c.sources) * (boost ? boost(c.title) : 1) }))
    .sort((a, b) => b.score - a.score || b.c.articles - a.c.articles || b.c.ts - a.c.ts)
    .map((x) => x.c);
}

/** Đếm từ khóa theo cụm (mỗi cụm tính một lần) để một thông cáo đăng lại nhiều lần không lấn át. */
export function topKeywords(clusters: { title: string }[], exclude: string[] = [], limit = 12) {
  const ex = new Set(exclude.flatMap((e) => tokenize(e)));
  const freq = new Map<string, number>();
  for (const it of clusters) {
    for (const t of new Set(tokenize(it.title))) {
      if (ex.has(t)) continue;
      freq.set(t, (freq.get(t) ?? 0) + 1);
    }
  }
  return [...freq.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([word, count]) => ({ word, count }));
}

// ---------- Chi tiết theo nước ----------

/** Điều kiện lọc trực tiếp trên bảng articles (alias a), dùng cho phần toàn cầu. */
function articleWhere(f: Filters) {
  const clauses = ["a.ts >= ?"];
  const p: (string | number)[] = [since(f.range)];
  const mask = categoryMask(f.category);
  if (mask) {
    clauses.push("(a.cats & ?) != 0");
    p.push(mask);
  }
  if (f.q) {
    clauses.push("a.title LIKE ? ESCAPE '\\'");
    p.push(likePattern(f.q));
  }
  return { sql: clauses.join(" AND "), params: p };
}

function articlesFor(f: Filters, cc: string | null, limit: number): ArticleLite[] {
  if (!cc) {
    const w = articleWhere(f);
    return db
      .prepare(`SELECT a.title, a.url, a.source, a.ts, a.tone FROM articles a WHERE ${w.sql} ORDER BY a.ts DESC LIMIT ?`)
      .all(...w.params, limit) as unknown as ArticleLite[];
  }
  const w = where(f, ["m.cc = ?"], [cc]);
  const join = w.join || "JOIN articles a ON a.id = m.article_id";
  return db
    .prepare(
      `SELECT a.title, a.url, a.source, a.ts, a.tone FROM mentions m ${join} WHERE ${w.sql} ORDER BY m.ts DESC LIMIT ?`,
    )
    .all(...w.params, limit) as unknown as ArticleLite[];
}

export function timeline(f: Filters, cc: string | null) {
  const bucket = BUCKET_SECONDS[f.range];
  const start = since(f.range);
  const extra: string[] = [];
  const params: (string | number)[] = [];
  if (cc) {
    extra.push("m.cc = ?");
    params.push(cc);
  }
  const w = where(f, extra, params);
  const rows = db
    .prepare(
      `SELECT CAST((m.ts - ?) / ? AS INTEGER) AS b, COUNT(*) AS count, AVG(m.tone) AS tone
       FROM mentions m ${w.join} WHERE ${w.sql} GROUP BY b ORDER BY b`,
    )
    .all(start, bucket, ...w.params) as { b: number; count: number; tone: number }[];
  const n = Math.ceil(RANGE_SECONDS[f.range] / bucket);
  const byB = new Map(rows.map((r) => [r.b, r]));
  return Array.from({ length: n }, (_, i) => {
    const r = byB.get(i);
    return { t: start + i * bucket, count: r?.count ?? 0, tone: r ? Math.round(r.tone * 100) / 100 : null };
  });
}

export function countryDetail(f: Filters, cc: string, countryNames: string[]) {
  const items = articlesFor(f, cc, 2500);
  const stat = countryStats(f).find((s) => s.cc === cc) ?? { cc, count: 0, tone: 0 };
  const nameTokens = new Set(countryNames.flatMap((n) => tokenize(n)));
  // Tiêu đề nhắc thẳng tên nước được ưu tiên gấp 3 so với bài chỉ nhắc thoáng qua trong nội dung
  const boost = (title: string) => (tokenize(title).some((tk) => nameTokens.has(tk)) ? 3 : 1);
  const all = clusterArticles(items, boost);
  return {
    cc,
    count: stat.count,
    tone: stat.tone,
    clusters: all.slice(0, 12),
    keywords: topKeywords(all, countryNames),
    timeline: timeline(f, cc),
    vnPress: vnPress(f, cc),
  };
}

// ---------- Sự kiện đang diễn ra ----------

export interface MapEvent {
  id: string;
  type: string;
  cc: string;
  lat: number;
  lon: number;
  place: string;
  articles: number; // số bài thuộc sự kiện
  strong: number; // số bài có từ khóa sự kiện trong tiêu đề
  sources: number;
  firstTs: number;
  lastTs: number;
  lastHour: number; // số bài trong 60 phút gần nhất (độ "nóng")
  tone: number;
  headline: string;
  url: string;
  source: string;
  links: { title: string; url: string; source: string }[];
  precise: boolean; // vị trí lấy từ GDELT Events (nơi hành động xảy ra)
}

interface EventRow {
  type: string;
  strong: number;
  cc: string;
  lat: number;
  lon: number;
  place: string | null;
  level: number;
  precise: number;
  ts: number;
  tone: number;
  title: string;
  url: string;
  source: string;
}

/**
 * Gom bài theo (loại sự kiện, địa điểm). Thành phố gần nhau (cùng ô 0,5°) gộp làm một;
 * bài chỉ nhắc tới cấp quốc gia gộp vào tâm của nước đó.
 * Chỉ giữ nhóm có ít nhất 2 bài nêu rõ sự kiện trong tiêu đề, để lọc bớt bài nhắc thoáng qua.
 */
export function mapEvents(f: Filters, limit = 160): MapEvent[] {
  const clauses = ["e.ts >= ?"];
  const params: (string | number)[] = [since(f.range)];
  const mask = categoryMask(f.category);
  if (mask) {
    clauses.push("(e.cats & ?) != 0");
    params.push(mask);
  }
  if (f.q) {
    clauses.push("a.title LIKE ? ESCAPE '\\'");
    params.push(likePattern(f.q));
  }
  const rows = db
    .prepare(
      `SELECT e.type, e.strong, e.cc, e.lat, e.lon, e.place, e.level, e.precise, e.ts, e.tone, a.title, a.url, a.source
       FROM events e JOIN articles a ON a.id = e.article_id
       WHERE ${clauses.join(" AND ")} ORDER BY e.ts DESC`,
    )
    .all(...params) as unknown as EventRow[];

  const hourAgo = now() - 3600;
  type G = {
    rows: EventRow[];
    strong: number;
    sources: Set<string>;
    places: Map<string, { n: number; pr: number; lat: number; lon: number }>;
  };
  const groups = new Map<string, G>();
  for (const r of rows) {
    const cell = r.level === 2 ? "country" : `${Math.round(r.lat * 2) / 2},${Math.round(r.lon * 2) / 2}`;
    const key = `${r.type}|${r.cc}|${cell}`;
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { rows: [], strong: 0, sources: new Set(), places: new Map() }));
    g.rows.push(r);
    if (r.strong) g.strong++;
    g.sources.add(r.source);
    const name = r.place || r.cc;
    // Tọa độ theo GDELT Events (nơi xảy ra) được tính gấp 3 khi chọn địa điểm đại diện
    const w = r.precise ? 3 : 1;
    const pl = g.places.get(name);
    const pr = r.precise ? w : 0;
    if (pl) {
      pl.n += w;
      pl.pr += pr;
      if (r.precise) Object.assign(pl, { lat: r.lat, lon: r.lon });
    } else g.places.set(name, { n: w, pr, lat: r.lat, lon: r.lon });
  }

  const out: MapEvent[] = [];
  for (const [key, g] of groups) {
    if (g.strong < 2 || g.sources.size < 2) continue;
    // Địa điểm được nhắc nhiều nhất trong nhóm
    const [placeName, pl] = [...g.places.entries()].sort((a, b) => b[1].n - a[1].n)[0];
    const strongRows = g.rows.filter((r) => r.strong);
    // Tiêu đề đại diện: tin được nhiều trang khác nhau đưa nhất (không phải bài mới nhất bất kỳ)
    const byTitle = new Map<string, { row: EventRow; outlets: Set<string> }>();
    for (const r of strongRows) {
      const k = stripSourceSuffix(r.title).toLowerCase();
      const v = byTitle.get(k);
      if (v) v.outlets.add(r.source);
      else byTitle.set(k, { row: r, outlets: new Set([r.source]) });
    }
    const head = [...byTitle.values()].sort((a, b) => b.outlets.size - a.outlets.size || b.row.ts - a.row.ts)[0].row;
    const seen = new Set<string>();
    const links: MapEvent["links"] = [];
    for (const r of strongRows) {
      if (seen.has(r.source)) continue;
      seen.add(r.source);
      links.push({ title: r.title, url: r.url, source: r.source });
      if (links.length >= 4) break;
    }
    out.push({
      id: key,
      type: g.rows[0].type,
      cc: g.rows[0].cc,
      lat: pl.lat,
      lon: pl.lon,
      // Sự kiện cấp quốc gia: GDELT ghi tên kiểu "American", "British", nên chỉ hiện tên nước
      place: key.endsWith("|country") ? "" : placeName,
      articles: g.rows.length,
      strong: g.strong,
      sources: g.sources.size,
      firstTs: g.rows[g.rows.length - 1].ts,
      lastTs: g.rows[0].ts,
      lastHour: g.rows.filter((r) => r.ts >= hourAgo).length,
      tone: Math.round((g.rows.reduce((s, r) => s + r.tone, 0) / g.rows.length) * 100) / 100,
      headline: stripSourceSuffix(head.title),
      url: head.url,
      source: head.source,
      links,
      // Địa điểm đại diện chủ yếu đến từ tọa độ GDELT Events (không phải trung tâm tin như Washington)
      precise: pl.pr * 2 >= pl.n,
    });
  }
  // Xếp theo số trang đưa tin (bài đăng lại hàng loạt không làm sự kiện "to" hơn)
  out.sort((a, b) => b.sources - a.sources || b.lastTs - a.lastTs);
  // Sự kiện có tọa độ nơi xảy ra (GDELT Events) thường nhỏ, ít trang đưa: dành thêm tối đa 40 suất cho chúng
  const extra = out.slice(limit).filter((e) => e.precise).slice(0, 40);
  return [...out.slice(0, limit), ...extra];
}

// ---------- Báo Việt Nam (RSS) ----------

export function vnPress(f: Filters, cc: string | null, limit = 10) {
  const clauses = ["a.ts >= ?"];
  const params: (string | number)[] = [since(f.range)];
  const mask = categoryMask(f.category);
  if (mask) {
    clauses.push("(a.cats & ?) != 0");
    params.push(mask);
  }
  if (f.q) {
    clauses.push("(a.title LIKE ? ESCAPE '\\' OR a.summary LIKE ? ESCAPE '\\')");
    params.push(likePattern(f.q), likePattern(f.q));
  }
  let join = "";
  if (cc) {
    join = "JOIN vn_mentions m ON m.article_id = a.id";
    clauses.push("m.cc = ?");
    params.push(cc);
  }
  const where = clauses.join(" AND ");
  const items = db
    .prepare(
      `SELECT a.title, a.url, a.source, a.ts, 0 AS tone FROM vn_articles a ${join} WHERE ${where} ORDER BY a.ts DESC LIMIT 1500`,
    )
    .all(...params) as unknown as ArticleLite[];
  const count = (db.prepare(`SELECT COUNT(*) AS n FROM vn_articles a ${join} WHERE ${where}`).get(...params) as { n: number })
    .n;
  // Tin được nhiều báo Việt cùng đưa xếp trước, sau đó tới tin mới nhất
  return { count, clusters: clusterArticles(items, undefined, false).slice(0, limit) };
}

export function globalOverview(f: Filters) {
  const stats = countryStats(f).sort((a, b) => b.count - a.count);
  const items = articlesFor(f, null, 5000);
  const all = clusterArticles(items);
  const clusters = all.slice(0, 25);
  const aw = articleWhere(f);
  const total = db
    .prepare(`SELECT COUNT(*) AS n, AVG(a.tone) AS tone FROM articles a WHERE ${aw.sql}`)
    .get(...aw.params) as { n: number; tone: number | null };
  return {
    articles: total.n,
    tone: total.tone == null ? 0 : Math.round(total.tone * 100) / 100,
    countries: stats.length,
    topCountries: stats.slice(0, 12),
    clusters,
    keywords: topKeywords(all),
    timeline: timeline(f, null),
    vnPress: vnPress(f, null),
  };
}
