import { scaleLog, scaleLinear } from "d3-scale";
import { interpolateLab, piecewise } from "d3-interpolate";

export type Theme = "dark" | "light";

// Thang tuần tự một sắc độ xanh (từ skill dataviz). Ở nền tối, giá trị thấp chìm về nền.
const BLUE_STEPS = ["#0d366b", "#184f95", "#256abf", "#3987e5", "#6da7ec", "#9ec5f4", "#cde2fb"];

// Thang phân kỳ đỏ ↔ xanh, điểm giữa xám trung tính
const DIVERGING = {
  dark: { neg: "#e66767", mid: "#383835", pos: "#3987e5" },
  light: { neg: "#d03b3b", mid: "#f0efec", pos: "#2a78d6" },
};

export function countScale(max: number, theme: Theme) {
  const steps = theme === "dark" ? BLUE_STEPS : [...BLUE_STEPS].reverse();
  const interp = piecewise(interpolateLab, steps);
  const s = scaleLog().domain([1, Math.max(2, max)]).range([0, 1]).clamp(true);
  return (v: number) => interp(s(Math.max(1, v)));
}

/** Tô theo độ lệch so với trung bình toàn cầu; spread là nửa biên độ (đơn vị tone). */
export function toneScale(avg: number, spread: number, theme: Theme) {
  const c = DIVERGING[theme];
  const neg = interpolateLab(c.mid, c.neg);
  const pos = interpolateLab(c.mid, c.pos);
  const s = scaleLinear().domain([-spread, spread]).range([-1, 1]).clamp(true);
  return (v: number) => {
    const x = s(v - avg);
    return x < 0 ? neg(-x) : pos(x);
  };
}

export function toneGradient(theme: Theme) {
  const c = DIVERGING[theme];
  return `linear-gradient(90deg, ${c.neg}, ${c.mid}, ${c.pos})`;
}

export function countGradient(theme: Theme) {
  const steps = theme === "dark" ? BLUE_STEPS : [...BLUE_STEPS].reverse();
  return `linear-gradient(90deg, ${steps.join(", ")})`;
}
