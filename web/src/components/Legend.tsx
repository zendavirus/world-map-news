import type { Metric } from "../api";
import { countGradient, toneGradient, type Theme } from "../colors";
import { fmtNum, type Dict, type Lang } from "../i18n";
import type { ScaleInfo } from "./WorldMap";

interface Props {
  metric: Metric;
  theme: Theme;
  info: ScaleInfo;
  t: Dict;
  lang: Lang;
}

export function Legend({ metric, theme, info, t, lang }: Props) {
  const midCount = Math.round(Math.sqrt(Math.max(1, info.max)));
  return (
    <div className="legend" aria-label={metric === "count" ? t.legend_count : t.legend_tone}>
      <div className="title">{metric === "count" ? t.legend_count : t.legend_tone}</div>
      <div className="bar" style={{ background: metric === "count" ? countGradient(theme) : toneGradient(theme) }} />
      <div className="ticks">
        {metric === "count" ? (
          <>
            <span>1</span>
            <span>{fmtNum(midCount, lang)}</span>
            <span>{fmtNum(info.max, lang)}</span>
          </>
        ) : (
          <>
            <span>
              {t.tone_neg} ({(info.avg - info.spread).toFixed(1)})
            </span>
            <span>
              {t.legend_avg} {info.avg.toFixed(1)}
            </span>
            <span>
              {t.tone_pos} ({(info.avg + info.spread).toFixed(1)})
            </span>
          </>
        )}
      </div>
      <div className="none">
        <i aria-hidden="true" />
        {t.legend_none}
      </div>
    </div>
  );
}
