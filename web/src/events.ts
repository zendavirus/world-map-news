import type { Lang } from "./i18n";

export const EVENT_TYPES = ["conflict", "protest", "terror", "disaster", "accident", "disease", "election"] as const;
export type EventType = (typeof EVENT_TYPES)[number];

/** Icon + màu + nhãn của từng loại sự kiện. Màu luôn đi kèm icon và nhãn, không dùng màu đơn độc. */
export const EVENT_META: Record<EventType, { icon: string; color: string; vi: string; en: string }> = {
  conflict: { icon: "⚔️", color: "#e34948", vi: "Xung đột", en: "Conflict" },
  protest: { icon: "✊", color: "#eb6834", vi: "Biểu tình", en: "Protest" },
  terror: { icon: "💣", color: "#d55181", vi: "Khủng bố", en: "Terror" },
  disaster: { icon: "🌪️", color: "#eda100", vi: "Thiên tai", en: "Disaster" },
  accident: { icon: "🚨", color: "#3987e5", vi: "Tai nạn", en: "Accident" },
  disease: { icon: "🦠", color: "#1baf7a", vi: "Dịch bệnh", en: "Disease" },
  election: { icon: "🗳️", color: "#9085e9", vi: "Bầu cử", en: "Election" },
};

export function eventLabel(type: string, lang: Lang): string {
  const m = EVENT_META[type as EventType];
  return m ? m[lang] : type;
}

export function isEventType(t: string): t is EventType {
  return (EVENT_TYPES as readonly string[]).includes(t);
}
