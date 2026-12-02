import { useState } from "react";
import type { Range, TimelinePoint } from "../api";
import { fmtNum, type Dict, type Lang } from "../i18n";

interface Props {
  data: TimelinePoint[];
  range: Range;
  lang: Lang;
  t: Dict;
}

const W = 360;
const H = 64;
const GAP = 2;

function fmtTime(ts: number, range: Range, lang: Lang) {
  const d = new Date(ts * 1000);
  return range === "24h"
    ? d.toLocaleTimeString(lang, { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleString(lang, { day: "2-digit", month: "2-digit", hour: "2-digit" });
}

/** Biểu đồ cột nhỏ: số bài theo từng khoảng thời gian, có tooltip khi rê chuột. */
export function Sparkline({ data, range, lang, t }: Props) {
  const [hover, setHover] = useState<number | null>(null);
  if (!data.length) return null;
  const max = Math.max(1, ...data.map((d) => d.count));
  const bw = W / data.length;
  const h = hover != null ? data[hover] : null;

  return (
    <div className="spark">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={`${t.trend}: ${data.map((d) => d.count).join(", ")}`}
        onMouseLeave={() => setHover(null)}
      >
        <line x1="0" x2={W} y1={H - 0.5} y2={H - 0.5} stroke="var(--grid)" strokeWidth="1" />
        {data.map((d, i) => {
          const bh = d.count ? Math.max(2, (d.count / max) * (H - 4)) : 0;
          return (
            <g key={d.t} onMouseEnter={() => setHover(i)}>
              {/* Vùng bắt chuột lớn hơn cột */}
              <rect x={i * bw} y={0} width={bw} height={H} fill="transparent" />
              <rect
                x={i * bw + GAP / 2}
                y={H - bh}
                width={Math.max(1, bw - GAP)}
                height={bh}
                rx={Math.min(2, (bw - GAP) / 2)}
                fill="var(--bar)"
                opacity={hover == null || hover === i ? 1 : 0.45}
              />
            </g>
          );
        })}
      </svg>
      {h && hover != null && (
        <div className="tip" style={{ left: `${((hover + 0.5) / data.length) * 100}%` }}>
          {fmtTime(h.t, range, lang)} · {fmtNum(h.count, lang)} {t.articles}
        </div>
      )}
      <div className="axis">
        <span>{fmtTime(data[0].t, range, lang)}</span>
        <span>{fmtTime(data[data.length - 1].t, range, lang)}</span>
      </div>
    </div>
  );
}
