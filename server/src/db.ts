import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
// DATA_DIR: thư mục chứa news.db (mặc định server/data; trên Hugging Face Spaces dùng /data nếu có ổ lưu trữ)
const dataDir = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.resolve(here, "..", "data");
fs.mkdirSync(dataDir, { recursive: true });

export const db = new DatabaseSync(path.join(dataDir, "news.db"));

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA synchronous = NORMAL;
  CREATE TABLE IF NOT EXISTS articles (
    id INTEGER PRIMARY KEY,
    url TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    source TEXT,
    ts INTEGER NOT NULL,
    tone REAL NOT NULL,
    cats INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS articles_ts ON articles(ts);
  CREATE TABLE IF NOT EXISTS mentions (
    article_id INTEGER NOT NULL,
    cc TEXT NOT NULL,
    ts INTEGER NOT NULL,
    tone REAL NOT NULL,
    cats INTEGER NOT NULL,
    PRIMARY KEY (article_id, cc)
  ) WITHOUT ROWID;
  CREATE INDEX IF NOT EXISTS mentions_ts ON mentions(ts, cc);
  CREATE INDEX IF NOT EXISTS mentions_cc_ts ON mentions(cc, ts);
  CREATE TABLE IF NOT EXISTS ingested_files (
    name TEXT PRIMARY KEY,
    ts INTEGER NOT NULL,
    articles INTEGER NOT NULL,
    status TEXT NOT NULL
  );
  -- Báo Việt Nam (RSS): tách bảng riêng để không làm lệch heatmap GDELT
  CREATE TABLE IF NOT EXISTS vn_articles (
    id INTEGER PRIMARY KEY,
    url TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    summary TEXT,
    source TEXT NOT NULL,
    section TEXT NOT NULL,
    ts INTEGER NOT NULL,
    cats INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS vn_articles_ts ON vn_articles(ts);
  CREATE TABLE IF NOT EXISTS vn_mentions (
    article_id INTEGER NOT NULL,
    cc TEXT NOT NULL,
    ts INTEGER NOT NULL,
    cats INTEGER NOT NULL,
    PRIMARY KEY (article_id, cc)
  ) WITHOUT ROWID;
  CREATE INDEX IF NOT EXISTS vn_mentions_cc_ts ON vn_mentions(cc, ts);
  CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);
`);

// Sự kiện đang diễn ra (biểu tình, xung đột…) gắn với địa điểm chính của bài.
// precise = 1: tọa độ nơi xảy ra lấy từ GDELT Events (CAMEO), không phải địa danh nhắc trong bài.
const EVENTS_DDL = `
  CREATE TABLE IF NOT EXISTS events (
    article_id INTEGER PRIMARY KEY,
    type TEXT NOT NULL,
    strong INTEGER NOT NULL,
    cc TEXT NOT NULL,
    lat REAL NOT NULL,
    lon REAL NOT NULL,
    place TEXT,
    level INTEGER NOT NULL,
    precise INTEGER NOT NULL DEFAULT 0,
    ts INTEGER NOT NULL,
    tone REAL NOT NULL,
    cats INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS events_ts ON events(ts);
`;
db.exec(EVENTS_DDL);

// Khi luật nhận diện sự kiện thay đổi (tăng EVENTS_VERSION): xóa sự kiện cũ và tải lại các file GKG
// trong khoảng backfill để phân loại lại bài đã có.
// Bản 4: thêm GDELT Events (CAMEO) và cột `precise` (tọa độ nơi xảy ra), nên tạo lại bảng.
const EVENTS_VERSION = "5";
const ev = db.prepare("SELECT value FROM meta WHERE key = 'events_version'").get() as { value: string } | undefined;
if (ev?.value !== EVENTS_VERSION) {
  db.exec(`DROP TABLE IF EXISTS events; ${EVENTS_DDL} DELETE FROM ingested_files;`);
  db.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('events_version', ?)").run(EVENTS_VERSION);
}

export interface VnArticleRow {
  url: string;
  title: string;
  summary: string;
  source: string;
  section: string;
  ts: number;
  cats: number;
  countries: string[];
}

const insertVn = db.prepare(
  "INSERT OR IGNORE INTO vn_articles (url, title, summary, source, section, ts, cats) VALUES (?, ?, ?, ?, ?, ?, ?)",
);
const insertVnMention = db.prepare("INSERT OR IGNORE INTO vn_mentions (article_id, cc, ts, cats) VALUES (?, ?, ?, ?)");

export function saveVnArticles(rows: VnArticleRow[]): number {
  let inserted = 0;
  db.exec("BEGIN");
  try {
    for (const r of rows) {
      const res = insertVn.run(r.url, r.title, r.summary, r.source, r.section, r.ts, r.cats);
      if (res.changes === 0) continue;
      inserted++;
      const id = Number(res.lastInsertRowid);
      for (const cc of r.countries) insertVnMention.run(id, cc, r.ts, r.cats);
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
  return inserted;
}

export interface ArticleRow {
  url: string;
  title: string;
  source: string;
  ts: number;
  tone: number;
  cats: number;
  countries: string[];
  event?: { type: string; strong: boolean };
  place?: { cc: string; lat: number; lon: number; name: string; level: number; precise?: boolean };
}

const selectArticleId = db.prepare("SELECT id FROM articles WHERE url = ?");
const insertEvent = db.prepare(
  "INSERT OR IGNORE INTO events (article_id, type, strong, cc, lat, lon, place, level, precise, ts, tone, cats) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
);

const insertArticle = db.prepare(
  "INSERT OR IGNORE INTO articles (url, title, source, ts, tone, cats) VALUES (?, ?, ?, ?, ?, ?)",
);
const insertMention = db.prepare(
  "INSERT OR IGNORE INTO mentions (article_id, cc, ts, tone, cats) VALUES (?, ?, ?, ?, ?)",
);
const insertFile = db.prepare(
  "INSERT OR REPLACE INTO ingested_files (name, ts, articles, status) VALUES (?, ?, ?, ?)",
);

export function saveBatch(fileName: string, fileTs: number, rows: ArticleRow[]): number {
  let inserted = 0;
  db.exec("BEGIN");
  try {
    for (const r of rows) {
      const res = insertArticle.run(r.url, r.title, r.source, r.ts, r.tone, r.cats);
      let id: number;
      if (res.changes === 0) {
        // Bài đã có (đang tải lại file cũ): vẫn bổ sung sự kiện nếu chưa có
        if (!r.event || !r.place) continue;
        const row = selectArticleId.get(r.url) as { id: number } | undefined;
        if (!row) continue;
        id = row.id;
      } else {
        inserted++;
        id = Number(res.lastInsertRowid);
        for (const cc of r.countries) insertMention.run(id, cc, r.ts, r.tone, r.cats);
      }
      if (r.event && r.place) {
        const p = r.place;
        insertEvent.run(id, r.event.type, r.event.strong ? 1 : 0, p.cc, p.lat, p.lon, p.name, p.level, p.precise ? 1 : 0, r.ts, r.tone, r.cats);
      }
    }
    insertFile.run(fileName, fileTs, inserted, "ok");
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
  return inserted;
}

export function markFile(fileName: string, fileTs: number, status: string) {
  insertFile.run(fileName, fileTs, 0, status);
}

export function ingestedNames(sinceTs: number): Set<string> {
  const rows = db.prepare("SELECT name FROM ingested_files WHERE ts >= ?").all(sinceTs) as { name: string }[];
  return new Set(rows.map((r) => r.name));
}

export function prune(olderThanTs: number) {
  db.exec("BEGIN");
  try {
    db.prepare("DELETE FROM mentions WHERE ts < ?").run(olderThanTs);
    db.prepare("DELETE FROM articles WHERE ts < ?").run(olderThanTs);
    db.prepare("DELETE FROM ingested_files WHERE ts < ?").run(olderThanTs);
    db.prepare("DELETE FROM events WHERE ts < ?").run(olderThanTs);
    db.prepare("DELETE FROM vn_mentions WHERE ts < ?").run(olderThanTs);
    db.prepare("DELETE FROM vn_articles WHERE ts < ?").run(olderThanTs);
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

export function stats() {
  const a = db.prepare("SELECT COUNT(*) AS n, MIN(ts) AS minTs, MAX(ts) AS maxTs FROM articles").get() as {
    n: number;
    minTs: number | null;
    maxTs: number | null;
  };
  const f = db.prepare("SELECT MAX(ts) AS lastFile FROM ingested_files WHERE status = 'ok'").get() as {
    lastFile: number | null;
  };
  const vn = db.prepare("SELECT COUNT(*) AS n, MAX(ts) AS maxTs FROM vn_articles").get() as {
    n: number;
    maxTs: number | null;
  };
  return { articles: a.n, oldest: a.minTs, newest: a.maxTs, lastFile: f.lastFile, vnArticles: vn.n, vnNewest: vn.maxTs };
}
