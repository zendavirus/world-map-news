import type { Cluster } from "../api";
import type { Dict } from "../i18n";

export function Ticker({ clusters, t }: { clusters: Cluster[]; t: Dict }) {
  const items = clusters.slice(0, 20);
  // Nhân đôi danh sách để chạy vòng liền mạch
  const loop = [...items, ...items];
  return (
    <footer className="ticker" aria-label={t.ticker}>
      <div className="label">
        <span className="dot" aria-hidden="true" />
        {t.ticker}
      </div>
      <div className="track">
        {items.length > 0 && (
          <div className="rail" style={{ ["--dur" as string]: `${Math.max(40, items.length * 7)}s` }}>
            {loop.map((c, i) => (
              <a
                key={`${c.url}-${i}`}
                href={c.url}
                target="_blank"
                rel="noopener noreferrer"
                aria-hidden={i >= items.length ? true : undefined}
                tabIndex={i >= items.length ? -1 : undefined}
              >
                <b>{c.source}</b>
                {c.title}
              </a>
            ))}
          </div>
        )}
      </div>
    </footer>
  );
}
