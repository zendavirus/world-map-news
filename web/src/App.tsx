import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  api,
  type Category,
  type CountryDetail,
  type CountryStat,
  type Filters,
  type GlobalOverview,
  type MapEvent,
  type Metric,
  type Range,
  type Status,
} from "./api";
import type { Theme } from "./colors";
import { DICTS, type Lang } from "./i18n";
import { Toolbar } from "./components/Toolbar";
import { WorldMap, scaleInfo } from "./components/WorldMap";
import { Legend } from "./components/Legend";
import { CountryPanel, GlobalPanel } from "./components/Panel";
import { Ticker } from "./components/Ticker";
import { EventFilter, LiveFeed } from "./components/EventWidgets";
import { EVENT_TYPES } from "./events";

function load<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  try {
    const v = localStorage.getItem(key) as T | null;
    return v && allowed.includes(v) ? v : fallback;
  } catch {
    return fallback;
  }
}
function save(key: string, v: string) {
  try {
    localStorage.setItem(key, v);
  } catch {
    /* bỏ qua */
  }
}

const POLL_MS = 60_000;

export function App() {
  const [lang, setLang] = useState<Lang>(() => load("wmn.lang", ["vi", "en"] as const, "vi"));
  const [theme, setTheme] = useState<Theme>(() => load("wmn.theme", ["dark", "light"] as const, "dark"));
  const [range, setRange] = useState<Range>("24h");
  const [category, setCategory] = useState<Category>("all");
  const [metric, setMetric] = useState<Metric>("count");
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<string | null>(null);

  const [status, setStatus] = useState<Status | null>(null);
  const [error, setError] = useState(false);
  const [stats, setStats] = useState<CountryStat[]>([]);
  const [global, setGlobal] = useState<GlobalOverview | null>(null);
  const [detail, setDetail] = useState<CountryDetail | null>(null);

  // Sự kiện đang diễn ra
  const [events, setEvents] = useState<MapEvent[]>([]);
  const [newIds, setNewIds] = useState<Set<string>>(new Set());
  const [focusEvent, setFocusEvent] = useState<string | null>(null);
  const [enabledTypes, setEnabledTypes] = useState<Set<string>>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("wmn.eventTypes") ?? "null") as string[] | null;
      if (Array.isArray(saved)) return new Set(saved);
    } catch {
      /* bỏ qua */
    }
    return new Set(EVENT_TYPES);
  });
  const knownIds = useRef<Set<string> | null>(null);
  const knownKey = useRef("");

  const t = DICTS[lang];
  const filters: Filters = useMemo(() => ({ range, category, q }), [range, category, q]);
  const version = status?.dataVersion ?? -1;

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    save("wmn.theme", theme);
  }, [theme]);
  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = t.appName;
    save("wmn.lang", lang);
  }, [lang, t.appName]);

  // Theo dõi trạng thái máy chủ; khi dataVersion đổi thì tải lại dữ liệu (GDELT cập nhật mỗi 15 phút)
  useEffect(() => {
    let alive = true;
    const tick = async () => {
      try {
        const s = await api.status();
        if (!alive) return;
        setStatus((prev) =>
          prev &&
          prev.dataVersion === s.dataVersion &&
          prev.ingest.running === s.ingest.running &&
          prev.ingest.backfillDone === s.ingest.backfillDone &&
          prev.ai?.enabled === s.ai?.enabled &&
          prev.ai?.reason === s.ai?.reason &&
          prev.ai?.model === s.ai?.model
            ? prev
            : s,
        );
        setError(false);
      } catch {
        if (alive) setError(true);
      }
    };
    void tick();
    // Trong lúc backfill thì hỏi dày hơn
    const id = setInterval(tick, status?.ingest.running ? 10_000 : POLL_MS);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [status?.ingest.running]);

  useEffect(() => {
    if (version < 0) return;
    const ac = new AbortController();
    api.countries(filters, ac.signal).then(setStats).catch(() => {});
    api.global(filters, ac.signal).then(setGlobal).catch(() => {});
    return () => ac.abort();
  }, [filters, version]);

  // Tải sự kiện; sự kiện chưa từng thấy ở lần tải trước (cùng bộ lọc) được đánh dấu "mới" trong 90 giây
  useEffect(() => {
    if (version < 0) return;
    const ac = new AbortController();
    const key = JSON.stringify(filters);
    api
      .events(filters, ac.signal)
      .then((list) => {
        const prev = knownKey.current === key ? knownIds.current : null;
        const fresh = prev ? list.filter((e) => !prev.has(e.id)).map((e) => e.id) : [];
        knownIds.current = new Set(list.map((e) => e.id));
        knownKey.current = key;
        setEvents(list);
        if (fresh.length) {
          setNewIds(new Set(fresh));
          setTimeout(() => setNewIds(new Set()), 90_000);
        }
      })
      .catch(() => {});
    return () => ac.abort();
  }, [filters, version]);

  const toggleType = useCallback((type: string) => {
    setEnabledTypes((prev) => {
      const next = new Set(prev);
      if (next.has(type)) next.delete(type);
      else next.add(type);
      try {
        localStorage.setItem("wmn.eventTypes", JSON.stringify([...next]));
      } catch {
        /* bỏ qua */
      }
      return next;
    });
  }, []);

  useEffect(() => {
    if (!selected || version < 0) return;
    const ac = new AbortController();
    api.country(selected, filters, ac.signal).then(setDetail).catch(() => {});
    return () => ac.abort();
  }, [selected, filters, version]);

  const onSelect = useCallback((cc: string) => {
    setSelected(cc);
    const panel = document.querySelector(".panel");
    panel?.scrollTo({ top: 0 });
    // Trên màn hình hẹp panel nằm dưới bản đồ, nên cuộn tới để người dùng thấy tin
    if (window.innerWidth <= 900) panel?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  const onKeyword = useCallback((w: string) => setQ(w), []);

  // Bấm vào icon sự kiện hoặc dòng trong bảng trực tiếp: mở nước đó và làm nổi bật sự kiện
  const onEventSelect = useCallback(
    (e: MapEvent) => {
      setFocusEvent(e.id);
      if (selected !== e.cc) onSelect(e.cc);
    },
    [selected, onSelect],
  );

  const globalTone = global?.tone ?? 0;
  const info = useMemo(() => scaleInfo(stats, globalTone), [stats, globalTone]);
  const empty = status != null && status.articles === 0;

  const common = { filters, ai: status?.ai ?? null, events, focusEvent, lang, t, onKeyword };

  return (
    <div className="app">
      <Toolbar
        t={t}
        lang={lang}
        theme={theme}
        range={range}
        category={category}
        metric={metric}
        q={q}
        status={status}
        error={error}
        onRange={setRange}
        onCategory={setCategory}
        onMetric={setMetric}
        onQuery={setQ}
        onLang={setLang}
        onTheme={setTheme}
      />
      <div className="main">
        <div style={{ position: "relative", minHeight: 0, display: "grid" }}>
          <WorldMap
            stats={stats}
            metric={metric}
            theme={theme}
            lang={lang}
            t={t}
            selected={selected}
            onSelect={(cc) => {
              setFocusEvent(null);
              onSelect(cc);
            }}
            globalTone={globalTone}
            events={events}
            enabledTypes={enabledTypes}
            newIds={newIds}
            focusEvent={focusEvent}
            onEventSelect={onEventSelect}
          />
          <EventFilter events={events} enabled={enabledTypes} onToggle={toggleType} lang={lang} />
          <Legend metric={metric} theme={theme} info={info} t={t} lang={lang} />
          <LiveFeed
            events={events}
            enabled={enabledTypes}
            newIds={newIds}
            lastFile={status?.lastFile ?? null}
            onPick={onEventSelect}
            lang={lang}
            t={t}
          />
          {empty && (
            <div className="map-empty">
              <div>
                <strong>{t.noData}</strong>
                <br />
                {t.noDataHint}
              </div>
            </div>
          )}
        </div>
        <aside className="panel" aria-live="polite">
          {selected ? (
            <CountryPanel
              {...common}
              cc={selected}
              data={detail}
              onBack={() => {
                setSelected(null);
                setFocusEvent(null);
              }}
            />
          ) : (
            <GlobalPanel {...common} data={global} onSelect={onSelect} />
          )}
        </aside>
      </div>
      <Ticker clusters={global?.clusters ?? []} t={t} />
    </div>
  );
}
