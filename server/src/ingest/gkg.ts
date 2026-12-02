import { unzipSync } from "fflate";
import { FIPS_TO_ISO } from "../fips.js";
import { categorize } from "../categories.js";
import { classifyEvent } from "../events.js";
import type { ArticleRow } from "../db.js";
import { parseExport, type CameoHits } from "./cameo.js";

export const GDELT_BASE = "http://data.gdeltproject.org/gdeltv2";

// Các cột của GKG 2.1 (tách bằng tab)
const COL = {
  DATE: 1,
  SOURCE: 3,
  URL: 4,
  THEMES: 7,
  LOCATIONS: 9,
  V2LOCATIONS: 10,
  V2TONE: 15,
  EXTRAS: 26,
} as const;

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

function decodeEntities(s: string): string {
  return s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, code: string) => {
    if (code[0] === "#") {
      const n = code[1] === "x" || code[1] === "X" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : m;
    }
    return ENTITIES[code.toLowerCase()] ?? m;
  });
}

/** "20261129073000" → unix seconds (UTC) */
export function gdeltTsToUnix(s: string): number {
  const y = +s.slice(0, 4), mo = +s.slice(4, 6) - 1, d = +s.slice(6, 8);
  const h = +s.slice(8, 10), mi = +s.slice(10, 12), se = +s.slice(12, 14);
  return Math.floor(Date.UTC(y, mo, d, h, mi, se) / 1000);
}

export function unixToGdeltTs(t: number): string {
  const d = new Date(t * 1000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}`;
}

/**
 * Địa điểm chính của bài: nơi được nhắc sớm nhất trong bài, ưu tiên thành phố/tỉnh hơn cấp quốc gia.
 * V2Locations: Type#FullName#CountryCode#ADM1#ADM2#Lat#Long#FeatureID#CharOffset
 * Type: 1 = quốc gia, 2 = bang Mỹ, 3 = thành phố Mỹ, 4 = thành phố thế giới, 5 = tỉnh/bang thế giới.
 */
function primaryPlace(field: string): ArticleRow["place"] {
  if (!field) return undefined;
  let best: { rank: number; offset: number; place: NonNullable<ArticleRow["place"]> } | undefined;
  for (const loc of field.split(";")) {
    const p = loc.split("#");
    const type = Number(p[0]);
    const iso = FIPS_TO_ISO[p[2]];
    const lat = Number(p[5]);
    const lon = Number(p[6]);
    if (!iso || !Number.isFinite(lat) || !Number.isFinite(lon) || (lat === 0 && lon === 0)) continue;
    const rank = type === 3 || type === 4 ? 0 : type === 2 || type === 5 ? 1 : 2;
    const offset = Number(p[8]) || 0;
    if (!best || rank < best.rank || (rank === best.rank && offset < best.offset)) {
      const name = (p[1] || "").split(",")[0].trim();
      best = { rank, offset, place: { cc: iso, lat, lon, name, level: rank } };
    }
  }
  return best?.place;
}

function countriesFrom(field: string, out: Set<string>) {
  if (!field) return;
  for (const loc of field.split(";")) {
    const code = loc.split("#")[2];
    if (!code) continue;
    const iso = FIPS_TO_ISO[code];
    if (iso) out.add(iso);
  }
}

function cleanTitle(raw: string): string {
  return decodeEntities(raw).replace(/\s+/g, " ").trim();
}

export function parseGkg(text: string, cameo: CameoHits = new Map()): ArticleRow[] {
  const rows: ArticleRow[] = [];
  for (const line of text.split("\n")) {
    if (!line) continue;
    const c = line.split("\t");
    if (c.length < 27) continue;
    const url = c[COL.URL];
    if (!url || !url.startsWith("http")) continue;
    const extras = c[COL.EXTRAS] ?? "";
    const m = /<PAGE_TITLE>([\s\S]*?)<\/PAGE_TITLE>/.exec(extras);
    if (!m) continue;
    const title = cleanTitle(m[1]);
    if (title.length < 12) continue;

    const countries = new Set<string>();
    countriesFrom(c[COL.V2LOCATIONS], countries);
    if (countries.size === 0) countriesFrom(c[COL.LOCATIONS], countries);
    if (countries.size === 0) continue;

    const tone = parseFloat((c[COL.V2TONE] ?? "").split(",")[0]);
    const hits = cameo.get(url);
    const event = classifyEvent(c[COL.THEMES], title, hits ? new Set(hits.keys()) : undefined);
    let place: ArticleRow["place"];
    if (event) {
      // Ưu tiên tọa độ nơi xảy ra theo GDELT Events nếu chi tiết không kém địa danh nhắc trong bài
      const cp = hits?.get(event.type);
      const pp = primaryPlace(c[COL.V2LOCATIONS]);
      place = cp && (!pp || cp.level <= pp.level) ? { cc: cp.cc, lat: cp.lat, lon: cp.lon, name: cp.name, level: cp.level, precise: true } : pp;
    }
    rows.push({
      url,
      title: title.slice(0, 400),
      source: c[COL.SOURCE] || new URL(url).hostname,
      ts: gdeltTsToUnix(c[COL.DATE]),
      tone: Number.isFinite(tone) ? tone : 0,
      cats: categorize(c[COL.THEMES]),
      countries: [...countries],
      event: event ?? undefined,
      place,
    });
  }
  return rows;
}

export class NotFoundError extends Error {}

async function fetchZipText(url: string): Promise<string> {
  const res = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  if (res.status === 404) throw new NotFoundError(url);
  if (!res.ok) throw new Error(`GDELT ${res.status} for ${url}`);
  const files = unzipSync(new Uint8Array(await res.arrayBuffer()));
  const first = Object.values(files)[0];
  return first ? new TextDecoder("utf-8", { fatal: false }).decode(first) : "";
}

/** Tải file GKG và file Events (CAMEO) cùng mốc 15 phút. Thiếu file Events thì vẫn dùng GKG. */
export async function fetchGkgFile(gdeltTs: string): Promise<{ rows: ArticleRow[]; cameo: number }> {
  const [gkg, exp] = await Promise.allSettled([
    fetchZipText(`${GDELT_BASE}/${gdeltTs}.gkg.csv.zip`),
    fetchZipText(`${GDELT_BASE}/${gdeltTs}.export.CSV.zip`),
  ]);
  if (gkg.status === "rejected") throw gkg.reason;
  if (exp.status === "rejected" && !(exp.reason instanceof NotFoundError)) {
    console.warn(`[ingest] không tải được Events ${gdeltTs}:`, (exp.reason as Error).message);
  }
  const cameo = exp.status === "fulfilled" ? parseExport(exp.value) : new Map();
  return { rows: parseGkg(gkg.value, cameo), cameo: cameo.size };
}

/** Trả về timestamp GDELT (YYYYMMDDHHMMSS) của file GKG mới nhất. */
export async function latestGkgTs(): Promise<string> {
  const res = await fetch(`${GDELT_BASE}/lastupdate.txt`, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`lastupdate.txt ${res.status}`);
  const text = await res.text();
  const m = /(\d{14})\.gkg\.csv\.zip/.exec(text);
  if (!m) throw new Error("Không tìm thấy file GKG trong lastupdate.txt");
  return m[1];
}
