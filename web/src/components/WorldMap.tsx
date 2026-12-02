import { useEffect, useMemo, useRef, useState } from "react";
import { geoNaturalEarth1, geoPath } from "d3-geo";
import { select } from "d3-selection";
import { zoom, zoomIdentity, type ZoomBehavior } from "d3-zoom";
import "d3-transition";
import { feature } from "topojson-client";
import type { Topology, GeometryCollection } from "topojson-specification";
import type { Feature, FeatureCollection, Geometry } from "geojson";
import isoCountries from "i18n-iso-countries";
import worldData from "world-atlas/countries-110m.json";
import type { CountryStat, MapEvent, Metric } from "../api";
import { EVENT_META, eventLabel, isEventType } from "../events";
import { countScale, toneScale, type Theme } from "../colors";
import { countryName, fmtNum, timeAgo, toneKey, type Dict, type Lang } from "../i18n";

type CountryFeature = Feature<Geometry, { name: string }> & { cc: string };

// Một số vùng trong world-atlas không có mã số ISO
const NAME_FALLBACK: Record<string, string> = { Kosovo: "XK", "N. Cyprus": "CY", Somaliland: "SO" };

const topology = worldData as unknown as Topology<{ countries: GeometryCollection<{ name: string }> }>;
const FEATURES: CountryFeature[] = (
  feature(topology, topology.objects.countries) as unknown as FeatureCollection<Geometry, { name: string }>
).features
  .filter((f) => f.id !== "010") // bỏ Nam Cực
  .map((f) => {
    const id = f.id == null ? "" : String(f.id).padStart(3, "0");
    const cc = (id && isoCountries.numericToAlpha2(id)) || NAME_FALLBACK[f.properties.name] || "";
    return Object.assign(f, { cc });
  });

interface Props {
  stats: CountryStat[];
  metric: Metric;
  theme: Theme;
  lang: Lang;
  t: Dict;
  selected: string | null;
  onSelect: (cc: string) => void;
  globalTone: number;
  events: MapEvent[];
  enabledTypes: Set<string>;
  newIds: Set<string>;
  focusEvent: string | null;
  onEventSelect: (e: MapEvent) => void;
}

export interface ScaleInfo {
  max: number;
  avg: number;
  spread: number;
}

/** Tham số thang màu, dùng chung cho bản đồ và chú giải. */
export function scaleInfo(stats: CountryStat[], globalTone: number): ScaleInfo {
  const max = stats.reduce((m, s) => Math.max(m, s.count), 0);
  // Biên độ tone: phân vị 90 của độ lệch tuyệt đối, chỉ tính nước có đủ bài
  const devs = stats
    .filter((s) => s.count >= 20)
    .map((s) => Math.abs(s.tone - globalTone))
    .sort((a, b) => a - b);
  const spread = devs.length ? Math.max(0.5, devs[Math.floor(devs.length * 0.9)] ?? 1) : 2;
  return { max, avg: globalTone, spread: Math.round(spread * 10) / 10 };
}

export const MIN_TONE_COUNT = 5;

export function WorldMap({
  stats,
  metric,
  theme,
  lang,
  t,
  selected,
  onSelect,
  globalTone,
  events,
  enabledTypes,
  newIds,
  focusEvent,
  onEventSelect,
}: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const gRef = useRef<SVGGElement>(null);
  const zoomRef = useRef<ZoomBehavior<SVGSVGElement, unknown> | null>(null);
  const [size, setSize] = useState({ w: 960, h: 520 });
  const [hover, setHover] = useState<{ cc: string; name: string; x: number; y: number } | null>(null);
  const [evHover, setEvHover] = useState<{ e: MapEvent; x: number; y: number } | null>(null);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width > 0 && height > 0) setSize({ w: Math.round(width), h: Math.round(height) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const { paths, projection } = useMemo(() => {
    const fc = { type: "FeatureCollection", features: FEATURES } as FeatureCollection;
    const projection = geoNaturalEarth1().fitExtent(
      [
        [8, 8],
        [size.w - 8, size.h - 8],
      ],
      fc,
    );
    const gen = geoPath(projection);
    return { paths: FEATURES.map((f) => ({ cc: f.cc, name: f.properties.name, d: gen(f) ?? "" })), projection };
  }, [size]);

  // Vị trí các icon sự kiện trên bản đồ; sự kiện nhỏ vẽ trước để sự kiện lớn nằm trên
  const markers = useMemo(
    () =>
      events
        .filter((e) => enabledTypes.has(e.type))
        .map((e) => {
          const pt = projection([e.lon, e.lat]);
          // Kích thước theo số trang đưa tin
          return pt ? { e, x: pt[0], y: pt[1], r: Math.max(7, Math.min(17, 5 + 2.4 * Math.log2(e.sources + 1))) } : null;
        })
        .filter((m): m is NonNullable<typeof m> => m !== null)
        .sort((a, b) => a.e.sources - b.e.sources),
    [events, enabledTypes, projection],
  );

  // Zoom/pan
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const z = zoom<SVGSVGElement, unknown>()
      .scaleExtent([1, 10])
      .translateExtent([
        [0, 0],
        [size.w, size.h],
      ])
      .on("zoom", (ev) => {
        gRef.current?.setAttribute("transform", ev.transform.toString());
        // Giữ icon sự kiện cùng kích thước khi phóng to
        svg.style.setProperty("--inv", String(1 / ev.transform.k));
        setHover(null);
        setEvHover(null);
      });
    zoomRef.current = z;
    select(svg).call(z);
    return () => {
      select(svg).on(".zoom", null);
    };
  }, [size]);

  // Chỉ những sự kiện "nóng" nhất (nhiều bài nhất trong 60 phút qua) mới có vòng lan tỏa, tránh rối mắt
  const hotIds = useMemo(
    () =>
      new Set(
        markers
          .filter((m) => m.e.lastHour >= 3)
          .sort((a, b) => b.e.lastHour - a.e.lastHour)
          .slice(0, 24)
          .map((m) => m.e.id),
      ),
    [markers],
  );

  const byCc = useMemo(() => new Map(stats.map((s) => [s.cc, s])), [stats]);
  const info = useMemo(() => scaleInfo(stats, globalTone), [stats, globalTone]);
  const fillFor = useMemo(() => {
    const cs = countScale(info.max, theme);
    const ts = toneScale(info.avg, info.spread, theme);
    return (cc: string) => {
      const s = byCc.get(cc);
      if (!s || s.count === 0) return "url(#nodata)";
      if (metric === "count") return cs(s.count);
      if (s.count < MIN_TONE_COUNT) return "url(#nodata)";
      return ts(s.tone);
    };
  }, [byCc, info, metric, theme]);

  const zoomBy = (k: number) => {
    const svg = svgRef.current;
    if (svg && zoomRef.current) select(svg).transition().duration(250).call(zoomRef.current.scaleBy, k);
  };
  const zoomReset = () => {
    const svg = svgRef.current;
    if (svg && zoomRef.current) select(svg).transition().duration(300).call(zoomRef.current.transform, zoomIdentity);
  };

  const hovered = hover ? byCc.get(hover.cc) : undefined;

  return (
    <div className="map-wrap" ref={wrapRef}>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${size.w} ${size.h}`}
        role="img"
        aria-label={t.mapLabel}
        onMouseLeave={() => {
          setHover(null);
          setEvHover(null);
        }}
      >
        <defs>
          <pattern id="nodata" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="5" height="5" fill="var(--map-nodata)" />
            <line x1="0" y1="0" x2="0" y2="5" stroke="var(--map-hatch)" strokeWidth="2" />
          </pattern>
        </defs>
        <g ref={gRef}>
          {paths.map((p, i) => (
            <path
              key={`${p.cc}-${i}`}
              d={p.d}
              className={`country${p.cc && p.cc === selected ? " selected" : ""}`}
              fill={p.cc ? fillFor(p.cc) : "url(#nodata)"}
              onClick={() => p.cc && onSelect(p.cc)}
              onMouseMove={(e) => {
                const r = wrapRef.current!.getBoundingClientRect();
                setHover({ cc: p.cc, name: p.name, x: e.clientX - r.left, y: e.clientY - r.top });
              }}
            />
          ))}
          {/* Vẽ lại viền nước đang chọn ở trên cùng để không bị nước bên cạnh che */}
          {selected &&
            paths
              .filter((p) => p.cc === selected)
              .map((p, i) => (
                <path key={`sel-${i}`} d={p.d} className="country selected" fill="none" pointerEvents="none" />
              ))}

          {/* Lớp sự kiện: icon + vòng lan tỏa cho sự kiện có bài mới trong 60 phút qua */}
          <g className="events">
            {markers.map(({ e, x, y, r }) => {
              const meta = isEventType(e.type) ? EVENT_META[e.type] : null;
              const color = meta?.color ?? "#8a8f98";
              const hot = hotIds.has(e.id) || newIds.has(e.id);
              const cls = `ev${hot ? " hot" : ""}${newIds.has(e.id) ? " new" : ""}${focusEvent === e.id ? " focus" : ""}`;
              return (
                <g key={e.id} transform={`translate(${x},${y})`}>
                  <g
                    className={cls}
                    style={{ ["--c" as string]: color }}
                    onMouseEnter={(ev) => {
                      const rect = wrapRef.current!.getBoundingClientRect();
                      setHover(null);
                      setEvHover({ e, x: ev.clientX - rect.left, y: ev.clientY - rect.top });
                    }}
                    onMouseLeave={() => setEvHover(null)}
                    onClick={(ev) => {
                      ev.stopPropagation();
                      onEventSelect(e);
                    }}
                  >
                    {hot && (
                      <>
                        <circle className="ripple" r={r} />
                        <circle className="ripple r2" r={r} />
                      </>
                    )}
                    <circle className="halo" r={r + 3} />
                    <circle className="badge" r={r} />
                    <text className="icon" fontSize={r * 1.1} dy="0.36em">
                      {meta?.icon ?? "•"}
                    </text>
                  </g>
                </g>
              );
            })}
          </g>
        </g>
      </svg>

      {evHover && (
        <div
          className="map-tip ev-tip"
          style={{
            left: Math.min(evHover.x + 16, size.w - 290),
            top: Math.max(8, evHover.y - 20),
          }}
        >
          <div className="ev-tip-head">
            <span className="ev-chip" style={{ ["--c" as string]: EVENT_META[evHover.e.type as "protest"]?.color }}>
              {EVENT_META[evHover.e.type as "protest"]?.icon} {eventLabel(evHover.e.type, lang)}
            </span>
            {evHover.e.lastHour > 0 && <span className="live-tag">LIVE</span>}
          </div>
          <strong>
            {evHover.e.place && evHover.e.place !== evHover.e.cc ? `${evHover.e.place}, ` : ""}
            {countryName(evHover.e.cc, lang)}
          </strong>
          <p className="ev-headline">{evHover.e.headline}</p>
          <div className="row">
            <span>{t.articlesLabel}</span>
            <span>
              {fmtNum(evHover.e.articles, lang)} · {evHover.e.sources} {t.sources}
            </span>
          </div>
          <div className="row">
            <span>{t.evLatest}</span>
            <span>{timeAgo(evHover.e.lastTs, lang)}</span>
          </div>
          <div className={`ev-geo${evHover.e.precise ? " precise" : ""}`}>
            {evHover.e.precise ? `📍 ${t.evPreciseHint}` : `≈ ${t.evApproxHint}`}
          </div>
        </div>
      )}

      {hover && (
        <div
          className="map-tip"
          style={{
            left: Math.min(hover.x + 14, size.w - 180),
            top: Math.max(8, hover.y - 70),
          }}
        >
          <strong>{hover.cc ? countryName(hover.cc, lang) : hover.name}</strong>
          {hovered ? (
            <>
              <div className="row">
                <span>{t.articlesLabel}</span>
                <span>{fmtNum(hovered.count, lang)}</span>
              </div>
              <div className="row">
                <span>{t.toneLabel}</span>
                <span>
                  {hovered.tone.toFixed(2)} · {t[toneKey(hovered.tone)]}
                </span>
              </div>
            </>
          ) : (
            <div className="row">
              <span>{t.noData}</span>
            </div>
          )}
        </div>
      )}

      <div className="zoom">
        <button className="icon-btn" onClick={() => zoomBy(1.6)} aria-label={t.zoomIn} title={t.zoomIn}>
          +
        </button>
        <button className="icon-btn" onClick={() => zoomBy(1 / 1.6)} aria-label={t.zoomOut} title={t.zoomOut}>
          −
        </button>
        <button className="icon-btn" onClick={zoomReset} aria-label={t.zoomReset} title={t.zoomReset}>
          ⤢
        </button>
      </div>
    </div>
  );
}
