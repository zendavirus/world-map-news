import type { Cluster, Keyword } from "../api";
import { timeAgo, toneKey, type Dict, type Lang } from "../i18n";

export function StoryList({
  clusters,
  lang,
  t,
  hideTone = false,
  empty,
}: {
  clusters: Cluster[];
  lang: Lang;
  t: Dict;
  hideTone?: boolean;
  empty?: string;
}) {
  if (!clusters.length) return <p className="muted">{empty ?? t.noData}</p>;
  return (
    <ol className="stories">
      {clusters.map((c) => {
        const tk = toneKey(c.tone);
        const others = c.links.filter((l) => l.url !== c.url);
        return (
          <li className="story" key={c.url}>
            <a className="headline" href={c.url} target="_blank" rel="noopener noreferrer">
              {c.title}
            </a>
            <div className="meta">
              <span>{c.source}</span>
              <span aria-hidden="true">·</span>
              {c.sources > 1 && (
                <>
                  <span>
                    {c.sources} {t.sources}
                  </span>
                  <span aria-hidden="true">·</span>
                </>
              )}
              <span>{timeAgo(c.ts, lang)}</span>
              {!hideTone && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className={`tone-dot ${tk}`} aria-hidden="true" />
                  <span>{t[tk]}</span>
                </>
              )}
            </div>
            {others.length > 0 && (
              <details>
                <summary>
                  {t.more} ({others.length})
                </summary>
                <ul>
                  {others.map((l) => (
                    <li key={l.url}>
                      <a href={l.url} target="_blank" rel="noopener noreferrer">
                        {l.source}
                      </a>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </li>
        );
      })}
    </ol>
  );
}

export function KeywordChips({ keywords, onPick }: { keywords: Keyword[]; onPick: (w: string) => void }) {
  if (!keywords.length) return null;
  return (
    <div className="chips">
      {keywords.map((k) => (
        <button key={k.word} className="chip" onClick={() => onPick(k.word)}>
          {k.word}
          <small>{k.count}</small>
        </button>
      ))}
    </div>
  );
}
