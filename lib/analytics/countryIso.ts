/**
 * Canonical ISO-3166 alpha-2 -> alpha-3 & country-name normalization for GA4
 * and public/world.geojson (which keys features by ISO-3 id + properties.name).
 */

export const ISO2_TO_ISO3: Record<string, string> = {
  AF: "AFG", AO: "AGO", AL: "ALB", AE: "ARE", AR: "ARG", AM: "ARM", AQ: "ATA",
  TF: "ATF", AU: "AUS", AT: "AUT", AZ: "AZE", BI: "BDI", BE: "BEL", BJ: "BEN",
  BF: "BFA", BD: "BGD", BG: "BGR", BS: "BHS", BA: "BIH", BY: "BLR", BZ: "BLZ",
  BO: "BOL", BR: "BRA", BN: "BRN", BT: "BTN", BW: "BWA", CF: "CAF", CA: "CAN",
  CH: "CHE", CL: "CHL", CN: "CHN", CI: "CIV", CM: "CMR", CD: "COD", CG: "COG",
  CO: "COL", CR: "CRI", CU: "CUB", CY: "CYP", CZ: "CZE", DE: "DEU", DJ: "DJI",
  DK: "DNK", DO: "DOM", DZ: "DZA", EC: "ECU", EG: "EGY", ER: "ERI", ES: "ESP",
  EE: "EST", ET: "ETH", FI: "FIN", FJ: "FJI", FK: "FLK", FR: "FRA", GA: "GAB",
  GB: "GBR", GE: "GEO", GH: "GHA", GN: "GIN", GM: "GMB", GW: "GNB", GQ: "GNQ",
  GR: "GRC", GL: "GRL", GT: "GTM", GY: "GUY", HN: "HND", HR: "HRV", HT: "HTI",
  HU: "HUN", ID: "IDN", IN: "IND", IE: "IRL", IR: "IRN", IQ: "IRQ", IS: "ISL",
  IL: "ISR", IT: "ITA", JM: "JAM", JO: "JOR", JP: "JPN", KZ: "KAZ", KE: "KEN",
  KG: "KGZ", KH: "KHM", KR: "KOR", KW: "KWT", LA: "LAO", LB: "LBN", LR: "LBR",
  LY: "LBY", LK: "LKA", LS: "LSO", LT: "LTU", LU: "LUX", LV: "LVA", MA: "MAR",
  MD: "MDA", MG: "MDG", MX: "MEX", MK: "MKD", ML: "MLI", MM: "MMR", ME: "MNE",
  MN: "MNG", MZ: "MOZ", MR: "MRT", MW: "MWI", MY: "MYS", NA: "NAM", NC: "NCL",
  NE: "NER", NG: "NGA", NI: "NIC", NL: "NLD", NO: "NOR", NP: "NPL", NZ: "NZL",
  OM: "OMN", PK: "PAK", PA: "PAN", PE: "PER", PH: "PHL", PG: "PNG", PL: "POL",
  PR: "PRI", KP: "PRK", PT: "PRT", PY: "PRY", PS: "PSE", QA: "QAT", RO: "ROU",
  RU: "RUS", RW: "RWA", EH: "ESH", SA: "SAU", SD: "SDN", SS: "SSD", SN: "SEN",
  SL: "SLE", SV: "SLV", SO: "SOM", RS: "SRB", SR: "SUR", SK: "SVK", SI: "SVN",
  SE: "SWE", SZ: "SWZ", SY: "SYR", TD: "TCD", TG: "TGO", TH: "THA", TJ: "TJK",
  TM: "TKM", TL: "TLS", TT: "TTO", TN: "TUN", TR: "TUR", TW: "TWN", TZ: "TZA",
  UG: "UGA", UA: "UKR", UY: "URY", US: "USA", UZ: "UZB", VE: "VEN", VN: "VNM",
  VU: "VUT", YE: "YEM", ZA: "ZAF", ZM: "ZMB", ZW: "ZWE", SG: "SGP", HK: "HKG",
};

export const COUNTRY_NAME_ALIASES: Record<string, string> = {
  "united states": "USA",
  "united states of america": "USA",
  usa: "USA",
  "united kingdom": "GBR",
  uk: "GBR",
  "great britain": "GBR",
  england: "GBR",
  russia: "RUS",
  "russian federation": "RUS",
  "south korea": "KOR",
  "republic of korea": "KOR",
  "north korea": "PRK",
  "democratic people's republic of korea": "PRK",
  iran: "IRN",
  "iran (islamic republic of)": "IRN",
  syria: "SYR",
  "syrian arab republic": "SYR",
  vietnam: "VNM",
  "viet nam": "VNM",
  laos: "LAO",
  "lao people's democratic republic": "LAO",
  bolivia: "BOL",
  "bolivia (plurinational state of)": "BOL",
  tanzania: "TZA",
  "united republic of tanzania": "TZA",
  venezuela: "VEN",
  "venezuela (bolivarian republic of)": "VEN",
  moldova: "MDA",
  "republic of moldova": "MDA",
  czechia: "CZE",
  "czech republic": "CZE",
  india: "IND",
  canada: "CAN",
  germany: "DEU",
  france: "FRA",
  australia: "AUS",
  singapore: "SGP",
  "united arab emirates": "ARE",
};

export function resolveCountryIso3(countryId?: string | null, countryName?: string | null): string {
  const rawId = (countryId ?? "").trim().toUpperCase();
  if (rawId.length === 2 && ISO2_TO_ISO3[rawId]) {
    return ISO2_TO_ISO3[rawId];
  }
  if (rawId.length === 3 && rawId !== "ZZZ" && rawId !== "NOT") {
    return rawId;
  }
  const key = (countryName ?? "").trim().toLowerCase();
  if (key && COUNTRY_NAME_ALIASES[key]) {
    return COUNTRY_NAME_ALIASES[key];
  }
  return "";
}
