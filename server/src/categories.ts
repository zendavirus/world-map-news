// Phân loại bài báo theo GKG Themes. Một bài có thể thuộc nhiều danh mục (bitmask).
export const CAT = { politics: 1, economy: 2, society: 4 } as const;
export type Category = keyof typeof CAT | "all";

const RULES: Array<[number, string[]]> = [
  [
    CAT.politics,
    [
      "GOV_", "GOVERNMENT", "ELECTION", "LEADER", "LEGISLATION", "USPEC_POLITICS", "TAX_FNCACT_PRESIDENT",
      "TAX_FNCACT_PRIME_MINISTER", "TAX_FNCACT_MINISTER", "TAX_FNCACT_LAWMAKER", "TAX_FNCACT_SENATOR",
      "DEMOCRACY", "PROTEST", "REBELLION", "ARMEDCONFLICT", "MILITARY", "CEASEFIRE", "PEACEKEEPING",
      "SANCTIONS", "DIPLOMACY", "NEGOTIATIONS", "TREATY", "COUP", "CORRUPTION", "WB_696_PUBLIC_SECTOR",
      "EPU_POLICY", "SOVEREIGNTY", "TERROR", "WMD", "SECURITY_SERVICES", "POLITICAL", "PARLIAMENT",
      "VETO", "REFERENDUM", "IMPEACHMENT", "TAX_POLITICAL_PARTY", "UNGP_", "KILL", "SEIGE",
    ],
  ],
  [
    CAT.economy,
    [
      "ECON_", "EPU_ECONOMY", "EPU_CATS_", "TAX_ECON_", "WB_1104_MACROECONOMIC", "WB_442_INFLATION",
      "WB_1235_CENTRAL_BANKS", "WB_318_FINANCIAL", "WB_332_CAPITAL_MARKETS", "WB_1920_FINANCIAL",
      "WB_471_ECONOMIC_GROWTH", "WB_698_TRADE", "WB_439_MACROECONOMIC", "WB_2670_JOBS", "WB_2689_JOBS",
      "WB_507_ENERGY", "WB_1699_TRADE", "UNEMPLOYMENT", "INDUSTRY", "TRADE_", "FUELPRICES", "MANMADE_DISASTER_FINANCIAL",
      "BUS_", "CORPORATE", "STOCK", "INVESTMENT", "TAX_FNCACT_CEO", "TAX_FNCACT_INVESTOR", "ENV_OIL",
      "ENV_NATURALGAS", "POVERTY", "TAX_FNCACT_ECONOMIST", "WB_2433_CONFLICT_AND_VIOLENCE_ECON",
    ],
  ],
  [
    CAT.society,
    [
      "SOC_", "HEALTH", "MEDICAL", "EDUCATION", "WB_470_EDUCATION", "MIGRATION", "REFUGEES", "IMMIGRATION",
      "CRIME", "ARREST", "POLICE", "HUMAN_RIGHTS", "DISCRIMINATION", "WB_621_HEALTH", "GENDER",
      "TAX_DISEASE", "EPIDEMIC", "DISASTER", "NATURAL_DISASTER", "ENV_CLIMATECHANGE", "FOOD_SECURITY",
      "HOMELESS", "HUNGER", "RELIGION", "MEDIA_", "FREESPEECH", "TAX_ETHNICITY", "WOMEN", "CHILD",
      "LGBT", "AFFECT", "SLFID_", "WATER_SECURITY", "FAMINE", "UNREST", "STRIKE",
    ],
  ],
];

export function categorize(themes: string): number {
  if (!themes) return 0;
  let mask = 0;
  for (const theme of themes.split(";")) {
    if (!theme) continue;
    for (const [bit, prefixes] of RULES) {
      if (mask & bit) continue;
      if (prefixes.some((p) => theme.startsWith(p))) mask |= bit;
    }
    if (mask === 7) break;
  }
  return mask;
}

export function categoryMask(cat: string | undefined): number {
  if (cat === "politics") return CAT.politics;
  if (cat === "economy") return CAT.economy;
  if (cat === "society") return CAT.society;
  return 0; // 0 = tất cả
}
