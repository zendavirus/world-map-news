/**
 * Nhận diện "sự kiện đang diễn ra" (biểu tình, xung đột, thiên tai…) từ GKG Themes + tiêu đề.
 * Theme của GDELT khá rộng (một bài phân tích lịch sử cũng có theme PROTEST), nên mỗi loại
 * còn có danh sách từ khóa tiêu đề: bài có cả theme lẫn từ khóa được coi là "chắc chắn" (strong).
 * Một điểm sự kiện chỉ hiện trên bản đồ khi có ít nhất một bài chắc chắn.
 */
export const EVENT_TYPES = ["terror", "conflict", "disaster", "protest", "accident", "disease", "election"] as const;
export type EventType = (typeof EVENT_TYPES)[number];

interface Rule {
  themes: string[]; // tiền tố theme GKG
  title: RegExp; // từ khóa tiêu đề (tiếng Anh)
}

const RULES: Record<EventType, Rule> = {
  terror: {
    themes: ["TERROR", "SUICIDE_ATTACK", "TAX_TERROR_GROUP"],
    title:
      /(?<!\b(?:economic|financial|tax|eco|narco) )\bterror(ism|ist|ists)?\b|\b(terror attack|bomb(ing|ings|ed|er|ers)?|blast|explosion|suicide attack|gunman|gunmen|hostages?|car bomb|ied|mass shooting)\b/i,
  },
  conflict: {
    // Không dùng theme KILL và từ "attack"/"killed" đứng một mình: dễ bắt nhầm tai nạn, án mạng, "cyber attack"
    themes: ["ARMEDCONFLICT", "MILITARY", "CEASEFIRE", "REBELLION"],
    title:
      /(?<!\b(?:drug|price|trade|tariff|culture|bidding|talent|console|format|flame|star|cold|currency|chip|streaming) )\bwars?\b|\b(air ?strikes?|drone (?:strikes?|attacks?)|(?:missile|rocket|military|russian|israeli|ukrainian|armed|army|militant) (?:strikes?|attacks?)|shelling|troops|soldiers|offensive|fighting|clashes|rebels?|militants?|ceasefire|truce|(?<!home )invasion|front ?line|insurgen\w*|bombard\w*)\b/i,
  },
  disaster: {
    themes: ["NATURAL_DISASTER", "ENV_CLIMATECHANGE_EXTREME", "CRISISLEX_C03_WELLBEING_HEALTH_DISASTER"],
    title:
      /\b(earthquakes?|quakes?|floods?|flooding|storms?|cyclones?|typhoons?|hurricanes?|wildfires?|bushfires?|landslides?|tsunami|volcan\w*|eruption|drought|heat ?waves?|tornado\w*|blizzard|avalanche)\b/i,
  },
  protest: {
    themes: ["PROTEST", "STRIKE", "UNREST", "SOC_GENERALCRIME_RIOT"],
    title:
      /\b(protest(s|ers?|ed|ing)?|demonstrators|demonstrations?|rall(y|ies) (against|for|in)|marches|marched|march against|strikes? by|on strike|walkout|riots?|rioters|unrest|uprising)\b/i,
  },
  accident: {
    themes: ["MANMADE_DISASTER", "TRANSPORT_ACCIDENT", "WB_2462_ROAD_SAFETY"],
    // "crash"/"collapse" chỉ tính khi đi với phương tiện, công trình; bỏ "market crash", "company collapses"
    title:
      /(?<!\b(?:market|stock|crypto|price|share|economic|server|system|app) )\bcrash(es|ed)?\b|\b(derail\w*|collision|collided|capsiz\w*|sank|ferry disaster|plane crash|car accident|road accident|accident kills|(?:building|bridge|roof|mine|dam|tower|stand|wall|crane|stage|hotel) collaps\w*|collapsed (?:building|bridge|mine)|fire kills|blaze kills|stampede|explosion at)\b/i,
  },
  disease: {
    themes: ["TAX_DISEASE", "HEALTH_PANDEMIC", "EPIDEMIC", "WB_1406_DISEASES"],
    title: /\b(outbreak|virus|epidemic|pandemic|cholera|ebola|measles|dengue|mpox|bird flu|influenza|malaria|infections?)\b/i,
  },
  election: {
    themes: ["ELECTION", "TAX_FNCACT_VOTER", "REFERENDUM"],
    title: /\b(elections?|electoral|vote|voting|voters|ballots?|polls?|referendum|runoff|candidate\w*)\b/i,
  },
};

export interface Classified {
  type: EventType;
  strong: boolean;
}

/**
 * Chọn loại sự kiện ưu tiên nhất cho một bài; ưu tiên loại có từ khóa trong tiêu đề.
 * `cameo`: các loại sự kiện GDELT Events (mã CAMEO) ghi nhận cho bài này, được tính như một theme.
 */
export function classifyEvent(themes: string, title: string, cameo?: Set<EventType>): Classified | null {
  if (!themes && !cameo?.size) return null;
  const list = themes ? themes.split(";") : [];
  let fallback: EventType | null = null;
  for (const type of EVENT_TYPES) {
    const rule = RULES[type];
    const hasTheme = cameo?.has(type) || list.some((t) => rule.themes.some((p) => t.startsWith(p)));
    if (!hasTheme) continue;
    if (rule.title.test(title)) return { type, strong: true };
    fallback ??= type;
  }
  return fallback ? { type: fallback, strong: false } : null;
}
