import { useEffect, useMemo, useState } from "react";
import type { MapEvent } from "../api";
import { EVENT_META, EVENT_TYPES, eventLabel, isEventType } from "../events";
import { countryName, fmtNum, timeAgo, type Dict, type Lang } from "../i18n";

const color = (type: string) => (isEventType(type) ? EVENT_META[type].color : "#8a8f98");
const icon = (type: string) => (isEventType(type) ? EVENT_META[type].icon : "•");

function where(e: MapEvent, lang: Lang) {
  const c = countryName(e.cc, lang);
  return e.place && e.place !== e.cc && e.place !== c ? `${e.place}, ${c}` : c;
}

/** Nút bật/tắt từng loại sự kiện trên bản đồ, kèm số điểm sự kiện của mỗi loại. */
export function EventFilter({
  events,
  enabled,
  onToggle,
  lang,
}: {
  events: MapEvent[];
  enabled: Set<string>;
  onToggle: (type: string) => void;
  lang: Lang;
}) {
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of events) m.set(e.type, (m.get(e.type) ?? 0) + 1);
    return m;
  }, [events]);
  return (
    <div className="ev-filter" role="group" aria-label="events">
      {EVENT_TYPES.filter((type) => counts.get(type)).map((type) => (
        <button
          key={type}
          aria-pressed={enabled.has(type)}
          style={{ ["--c" as string]: EVENT_META[type].color }}
          onClick={() => onToggle(type)}
        >
          <span aria-hidden="true">{EVENT_META[type].icon}</span>
          {eventLabel(type, lang)}
          <small>{counts.get(type)}</small>
        </button>
      ))}
    </div>
  );
}

/** Đếm ngược tới lần GDELT ra dữ liệu tiếp (15 phút một lần, thường trễ thêm vài phút). */
function useNextUpdate(lastFile: number | null) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  if (!lastFile) return null;
  const next = (lastFile + 15 * 60 + 4 * 60) * 1000; // +4 phút: thời gian GDELT xử lý và máy chủ tải về
  // Giờ GDELT có thể lệch vài phút so với đồng hồ máy: giới hạn trong một chu kỳ
  return Math.min(19 * 60, Math.max(0, Math.round((next - now) / 1000)));
}

/** Bảng "Trực tiếp": các sự kiện mới cập nhật gần nhất, sự kiện vừa xuất hiện trượt vào và nháy sáng. */
export function LiveFeed({
  events,
  enabled,
  newIds,
  lastFile,
  onPick,
  lang,
  t,
}: {
  events: MapEvent[];
  enabled: Set<string>;
  newIds: Set<string>;
  lastFile: number | null;
  onPick: (e: MapEvent) => void;
  lang: Lang;
  t: Dict;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const secs = useNextUpdate(lastFile);
  const items = useMemo(
    () =>
      events
        .filter((e) => enabled.has(e.type))
        .sort((a, b) => b.lastTs - a.lastTs || b.strong - a.strong)
        .slice(0, 12),
    [events, enabled],
  );
  if (!events.length) return null;
  return (
    <section className={`live-feed${collapsed ? " collapsed" : ""}`} aria-label={t.evFeed}>
      <header>
        <span className="rec" aria-hidden="true" />
        <b>{t.evFeed}</b>
        <span className="next">
          {secs == null ? "" : secs > 0 ? t.evNext(`${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`) : t.evSoon}
        </span>
        <button onClick={() => setCollapsed((c) => !c)} aria-expanded={!collapsed} title={collapsed ? t.evExpand : t.evCollapse}>
          {collapsed ? "▴" : "▾"}
        </button>
      </header>
      <ol aria-live="polite">
        {items.map((e) => (
          <li key={e.id} className={newIds.has(e.id) ? "new" : ""}>
            <button onClick={() => onPick(e)}>
              <span className="ic" style={{ ["--c" as string]: color(e.type) }} aria-hidden="true">
                {icon(e.type)}
              </span>
              <span>
                <span className="what">{e.headline}</span>
                <span className="where">
                  {eventLabel(e.type, lang)} · {where(e, lang)} · {timeAgo(e.lastTs, lang)}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Danh sách sự kiện trong panel (theo nước hoặc toàn cầu). */
export function EventList({
  events,
  focus,
  lang,
  t,
}: {
  events: MapEvent[];
  focus: string | null;
  lang: Lang;
  t: Dict;
}) {
  useEffect(() => {
    if (!focus) return;
    document.getElementById(`ev-${focus}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [focus]);
  if (!events.length) return <p className="muted">{t.evNone}</p>;
  return (
    <ol className="stories">
      {events.map((e) => (
        <li className={`story ev-item${focus === e.id ? " focus" : ""}`} key={e.id} id={`ev-${e.id}`}>
          <div className="meta" style={{ marginTop: 0, marginBottom: 4 }}>
            <span className="ev-chip" style={{ ["--c" as string]: color(e.type) }}>
              {icon(e.type)} {eventLabel(e.type, lang)}
            </span>
            {e.lastHour > 0 && <span className="live-tag">LIVE</span>}
            <span title={e.precise ? t.evPreciseHint : t.evApproxHint}>
              {e.precise ? "📍 " : "≈ "}
              {where(e, lang)}
            </span>
          </div>
          <a className="headline" href={e.url} target="_blank" rel="noopener noreferrer">
            {e.headline}
          </a>
          <div className="meta">
            <span>{e.source}</span>
            <span aria-hidden="true">·</span>
            <span>
              {fmtNum(e.articles, lang)} {t.articles} · {e.sources} {t.sources}
            </span>
            <span aria-hidden="true">·</span>
            <span>{timeAgo(e.lastTs, lang)}</span>
          </div>
          {e.links.length > 1 && (
            <details>
              <summary>
                {t.more} ({e.links.length - 1})
              </summary>
              <ul>
                {e.links
                  .filter((l) => l.url !== e.url)
                  .map((l) => (
                    <li key={l.url}>
                      <a href={l.url} target="_blank" rel="noopener noreferrer" title={l.title}>
                        {l.source}: {l.title}
                      </a>
                    </li>
                  ))}
              </ul>
            </details>
          )}
        </li>
      ))}
    </ol>
  );
}
