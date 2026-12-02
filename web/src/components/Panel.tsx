import type { AiInfo, CountryDetail, Filters, GlobalOverview, MapEvent, VnPress } from "../api";
import { EventList } from "./EventWidgets";
import { countryName, fmtNum, toneKey, type Dict, type Lang } from "../i18n";
import { Brief } from "./Brief";
import { Sparkline } from "./Sparkline";
import { KeywordChips, StoryList } from "./Stories";

interface Common {
  filters: Filters;
  ai: AiInfo | null;
  events: MapEvent[];
  focusEvent: string | null;
  lang: Lang;
  t: Dict;
  onKeyword: (w: string) => void;
}

function Tiles({ items }: { items: { label: string; value: string; sub?: React.ReactNode }[] }) {
  return (
    <div className="tiles" style={{ gridTemplateColumns: `repeat(${items.length}, 1fr)` }}>
      {items.map((it) => (
        <div className="tile" key={it.label}>
          <div className="label">{it.label}</div>
          <div className="value">{it.value}</div>
          {it.sub && <div className="sub">{it.sub}</div>}
        </div>
      ))}
    </div>
  );
}

function ToneSub({ tone, t }: { tone: number; t: Dict }) {
  const k = toneKey(tone);
  return (
    <>
      <span className={`tone-dot ${k}`} aria-hidden="true" />
      {t[k]}
    </>
  );
}

/** Tin từ báo Việt Nam (RSS), tách riêng khỏi tin quốc tế của GDELT. */
function VnPressSection({ press, lang, t }: { press: VnPress | undefined; lang: Lang; t: Dict }) {
  if (!press) return null;
  return (
    <div className="section">
      <h3>
        <span>{t.vnPress}</span>
        <span style={{ textTransform: "none", letterSpacing: 0 }}>
          {fmtNum(press.count, lang)} {t.articles}
        </span>
      </h3>
      <p className="muted" style={{ fontSize: 11, margin: "-4px 0 10px" }}>
        {t.vnPressSources}
      </p>
      <StoryList clusters={press.clusters} lang={lang} t={t} hideTone empty={t.vnPressEmpty} />
    </div>
  );
}

function Loading() {
  return (
    <div className="section" aria-busy="true">
      <div className="skeleton" style={{ width: "60%" }} />
      <div className="skeleton" />
      <div className="skeleton" style={{ width: "80%" }} />
    </div>
  );
}

export function GlobalPanel({
  data,
  onSelect,
  ...c
}: Common & { data: GlobalOverview | null; onSelect: (cc: string) => void }) {
  const { t, lang, filters } = c;
  const max = data?.topCountries[0]?.count ?? 1;
  return (
    <>
      <div className="panel-head">
        <span className="globe" aria-hidden="true">
          🌐
        </span>
        <h2>{t.worldBrief}</h2>
      </div>
      {!data ? (
        <Loading />
      ) : (
        <>
          <div className="section">
            <Tiles
              items={[
                { label: t.articlesLabel, value: fmtNum(data.articles, lang) },
                { label: t.countriesLabel, value: fmtNum(data.countries, lang) },
                { label: t.toneLabel, value: data.tone.toFixed(2), sub: <ToneSub tone={data.tone} t={t} /> },
              ]}
            />
          </div>
          <div className="section">
            <h3>{t.quickBrief}</h3>
            <Brief
              scope="GLOBAL"
              count={data.articles}
              tone={data.tone}
              clusters={data.clusters}
              keywords={data.keywords}
              filters={filters}
              ai={c.ai}
              lang={lang}
              t={t}
            />
          </div>
          <div className="section">
            <h3>{t.evGlobal}</h3>
            <EventList events={c.events.slice(0, 8)} focus={c.focusEvent} lang={lang} t={t} />
          </div>
          <div className="section">
            <h3>{t.topCountries}</h3>
            <ol className="rank">
              {data.topCountries.map((s, i) => (
                <li key={s.cc}>
                  <button onClick={() => onSelect(s.cc)}>
                    <span className="num">{i + 1}</span>
                    <span className="name">
                      <span className="cc" aria-hidden="true">
                        {s.cc}
                      </span>
                      {countryName(s.cc, lang)}
                      <div className="meter" style={{ width: `${Math.max(2, (s.count / max) * 100)}%` }} />
                    </span>
                    <span className="num">{fmtNum(s.count, lang)}</span>
                  </button>
                </li>
              ))}
            </ol>
          </div>
          <div className="section">
            <h3>{t.trend}</h3>
            <Sparkline data={data.timeline} range={filters.range} lang={lang} t={t} />
          </div>
          <div className="section">
            <h3>{t.keywords}</h3>
            <KeywordChips keywords={data.keywords} onPick={c.onKeyword} />
          </div>
          <div className="section">
            <h3>{t.topStories}</h3>
            <StoryList clusters={data.clusters.slice(0, 15)} lang={lang} t={t} />
          </div>
          <VnPressSection press={data.vnPress} lang={lang} t={t} />
        </>
      )}
    </>
  );
}

export function CountryPanel({
  cc,
  data,
  onBack,
  ...c
}: Common & { cc: string; data: CountryDetail | null; onBack: () => void }) {
  const { t, lang, filters } = c;
  const ready = data && data.cc === cc;
  return (
    <>
      <div className="panel-head">
        <span className="cc" aria-hidden="true">
          {cc}
        </span>
        <h2>{countryName(cc, lang)}</h2>
        <button className="icon-btn" onClick={onBack} title={t.back}>
          ← {t.back}
        </button>
      </div>
      {!ready ? (
        <Loading />
      ) : (
        <>
          <div className="section">
            <Tiles
              items={[
                { label: t.articlesLabel, value: fmtNum(data.count, lang) },
                { label: t.toneLabel, value: data.tone.toFixed(2), sub: <ToneSub tone={data.tone} t={t} /> },
              ]}
            />
          </div>
          {c.events.some((e) => e.cc === cc) && (
            <div className="section">
              <h3>{t.evSection}</h3>
              <EventList events={c.events.filter((e) => e.cc === cc)} focus={c.focusEvent} lang={lang} t={t} />
            </div>
          )}
          <div className="section">
            <h3>{t.quickBrief}</h3>
            <Brief
              scope={cc}
              count={data.count}
              tone={data.tone}
              clusters={data.clusters}
              keywords={data.keywords}
              filters={filters}
              ai={c.ai}
              lang={lang}
              t={t}
            />
          </div>
          <div className="section">
            <h3>{t.trend}</h3>
            <Sparkline data={data.timeline} range={filters.range} lang={lang} t={t} />
          </div>
          <div className="section">
            <h3>{t.keywords}</h3>
            <KeywordChips keywords={data.keywords} onPick={c.onKeyword} />
          </div>
          <VnPressSection press={data.vnPress} lang={lang} t={t} />
          <div className="section">
            <h3>{t.topStories}</h3>
            <StoryList clusters={data.clusters} lang={lang} t={t} />
          </div>
        </>
      )}
    </>
  );
}
