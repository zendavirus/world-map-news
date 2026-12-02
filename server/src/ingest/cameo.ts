import { FIPS_TO_ISO } from "../fips.js";
import type { EventType } from "../events.js";

/**
 * GDELT Events 2.0 (file *.export.CSV.zip, cùng chu kỳ 15 phút với GKG).
 * Mỗi dòng là một sự kiện mã CAMEO, có tọa độ nơi hành động xảy ra (ActionGeo) — chính xác hơn
 * "địa danh được nhắc đầu tiên" trong GKG. Dòng gắn với bài qua SOURCEURL (= URL của bài trong GKG).
 */
const COL = {
  IS_ROOT: 25,
  CODE: 26,
  NUM_MENTIONS: 31,
  GEO_TYPE: 51,
  GEO_NAME: 52,
  GEO_CC: 53,
  GEO_LAT: 56,
  GEO_LON: 57,
  URL: 60,
} as const;

export interface CameoPlace {
  cc: string;
  lat: number;
  lon: number;
  name: string;
  level: number; // 0 = thành phố, 1 = tỉnh/bang, 2 = quốc gia
  precise: true;
  code: string;
}

/** Mã CAMEO → loại sự kiện trên bản đồ. Chỉ lấy các nhóm có ý nghĩa "đang diễn ra tại chỗ". */
export function cameoType(code: string): EventType | null {
  if (code.startsWith("14")) return "protest"; // 14x: biểu tình, tuần hành, bạo loạn (145)
  if (code.startsWith("183")) return "terror"; // 183x: đánh bom tự sát, bom xe, bom ven đường
  if (code === "185" || code === "186") return "conflict"; // ám sát
  if (code.startsWith("19") || code.startsWith("20")) return "conflict"; // 19x: giao tranh, 20x: bạo lực hàng loạt
  return null;
}

export type CameoHits = Map<string, Map<EventType, CameoPlace & { score: number }>>;

/** Gom các sự kiện CAMEO theo URL bài; mỗi loại giữ địa điểm chi tiết nhất (rồi nhiều lượt nhắc nhất). */
export function parseExport(text: string): CameoHits {
  const out: CameoHits = new Map();
  for (const line of text.split("\n")) {
    if (!line) continue;
    const c = line.split("\t");
    if (c.length < 61) continue;
    const code = c[COL.CODE];
    const type = cameoType(code);
    if (!type) continue;
    const iso = FIPS_TO_ISO[c[COL.GEO_CC]];
    const lat = Number(c[COL.GEO_LAT]);
    const lon = Number(c[COL.GEO_LON]);
    const url = c[COL.URL]?.trim();
    if (!iso || !url || !c[COL.GEO_LAT] || !Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const gt = Number(c[COL.GEO_TYPE]);
    const level = gt === 3 || gt === 4 ? 0 : gt === 2 || gt === 5 ? 1 : 2;
    // Điểm: địa điểm chi tiết hơn thắng; sau đó sự kiện gốc của bài, rồi số lượt nhắc
    const score = (2 - level) * 1000 + (c[COL.IS_ROOT] === "1" ? 500 : 0) + Math.min(499, Number(c[COL.NUM_MENTIONS]) || 0);
    let byType = out.get(url);
    if (!byType) out.set(url, (byType = new Map()));
    const prev = byType.get(type);
    if (prev && prev.score >= score) continue;
    const name = (c[COL.GEO_NAME] || "").split(",")[0].trim();
    byType.set(type, { cc: iso, lat, lon, name, level, precise: true, code, score });
  }
  return out;
}
