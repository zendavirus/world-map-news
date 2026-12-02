import { useEffect, useState } from "react";
import type { Category, Metric, Range, Status } from "../api";
import type { Theme } from "../colors";
import { fmtNum, type Dict, type Lang } from "../i18n";
import { GpuMeter } from "./GpuMeter";

interface Props {
  t: Dict;
  lang: Lang;
  theme: Theme;
  range: Range;
  category: Category;
  metric: Metric;
  q: string;
  status: Status | null;
  error: boolean;
  onRange: (r: Range) => void;
  onCategory: (c: Category) => void;
  onMetric: (m: Metric) => void;
  onQuery: (q: string) => void;
  onLang: (l: Lang) => void;
  onTheme: (t: Theme) => void;
}

function Seg<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { v: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.v} aria-pressed={o.v === value} onClick={() => onChange(o.v)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Toolbar(p: Props) {
  const { t, lang, status } = p;
  const [text, setText] = useState(p.q);

  useEffect(() => setText(p.q), [p.q]);
  // Debounce ô tìm kiếm
  useEffect(() => {
    const id = setTimeout(() => {
      if (text.trim() !== p.q) p.onQuery(text.trim());
    }, 400);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  const busy = status?.ingest.running;
  const updated = status?.lastFile
    ? new Date(status.lastFile * 1000).toLocaleTimeString(lang, { hour: "2-digit", minute: "2-digit" })
    : null;

  return (
    <header className="toolbar">
      <div className="toolbar-left">
      <div className="brand">
        <h1>{t.appName}</h1>
        <p>{t.tagline}</p>
      </div>

      <Seg
        label="category"
        value={p.category}
        onChange={p.onCategory}
        options={(["all", "politics", "economy", "society"] as const).map((v) => ({ v, label: t[`cat_${v}`] }))}
      />
      <Seg
        label="range"
        value={p.range}
        onChange={p.onRange}
        options={(["24h", "3d", "7d"] as const).map((v) => ({ v, label: t[`range_${v}`] }))}
      />
      <Seg
        label="metric"
        value={p.metric}
        onChange={p.onMetric}
        options={[
          { v: "count" as const, label: t.metric_count },
          { v: "tone" as const, label: t.metric_tone },
        ]}
      />

      <div className="search">
        <input
          type="text"
          enterKeyHint="search"
          value={text}
          placeholder={t.search}
          aria-label={t.search}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") p.onQuery(text.trim());
            if (e.key === "Escape") setText("");
          }}
        />
        {text && (
          <button aria-label={t.clear} title={t.clear} onClick={() => setText("")}>
            ×
          </button>
        )}
      </div>
      </div>

      {/* Cụm bên phải luôn ở góc trên bên phải, kể cả khi cụm trái xuống dòng */}
      <div className="toolbar-right">
      <div className="status" aria-live="polite">
        {p.error ? (
          <span style={{ color: "var(--critical)" }}>{t.error}</span>
        ) : busy ? (
          <>
            <span className="dot busy" aria-hidden="true" />
            {t.backfilling} {status!.ingest.backfillDone}/{status!.ingest.backfillTotal}
          </>
        ) : updated ? (
          <>
            <span className="dot" aria-hidden="true" />
            {t.updated} {updated} · {fmtNum(status!.articles, lang)} {t.articles}
          </>
        ) : (
          t.loading
        )}
      </div>

      <GpuMeter t={t} />

      <button
        className="icon-btn"
        onClick={() => p.onLang(lang === "vi" ? "en" : "vi")}
        title={lang === "vi" ? "English" : "Tiếng Việt"}
      >
        {lang === "vi" ? "EN" : "VI"}
      </button>
      <button
        className="icon-btn"
        onClick={() => p.onTheme(p.theme === "dark" ? "light" : "dark")}
        title={p.theme === "dark" ? t.theme_light : t.theme_dark}
        aria-label={p.theme === "dark" ? t.theme_light : t.theme_dark}
      >
        {p.theme === "dark" ? "☀" : "☾"}
      </button>
      </div>
    </header>
  );
}
