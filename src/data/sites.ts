export type CountryCode = "MW" | "ZM" | "IN";

export interface Site {
  id: string;
  name: string;
  country: CountryCode;
  countryName: string;
  region: string;
  lat: number;
  lon: number;
  bufferMeters: number;
  plantingDate: string;
  treeTarget?: number;
  narrative: string;
}

export interface Chapter {
  country: CountryCode;
  countryName: string;
  treeTarget: number;
  treesPlanted: number;
  activities: number;
  summary: string;
}

export const SITES: Site[] = [
  {
    id: "mataka",
    name: "Mataka",
    country: "MW",
    countryName: "Malawi",
    region: "Machinga District",
    lat: -15.0456801,
    lon: 35.5141909,
    bufferMeters: 500,
    plantingDate: "2023-08-15",
    narrative:
      "Tree nursery establishment in Mataka village (Aug 2023). On-field farmer training in nursery establishment, soil mixing, and pot filling followed in Sep 2023.",
  },
  {
    id: "masinde",
    name: "Masinde",
    country: "MW",
    countryName: "Malawi",
    region: "Machinga District",
    lat: -15.0463662,
    lon: 35.5177218,
    bufferMeters: 500,
    plantingDate: "2023-09-01",
    narrative:
      "Community-led afforestation plot adjacent to Mataka. Land, water, and labor provided by beneficiary community under the Civic Education Committee for Climate Mindset.",
  },
  {
    id: "limera",
    name: "Limera",
    country: "MW",
    countryName: "Malawi",
    region: "Machinga District",
    lat: -15.0736882,
    lon: 35.4631627,
    bufferMeters: 500,
    plantingDate: "2023-08-20",
    narrative:
      "Afforestation plot laid out in Limera (Aug 2023). Integrated with on-field farmer trainings in ecological agriculture and mango grafting.",
  },
  {
    id: "wataka",
    name: "Wataka Primary School",
    country: "MW",
    countryName: "Malawi",
    region: "Machinga District",
    lat: -15.0749518,
    lon: 35.4970456,
    bufferMeters: 500,
    plantingDate: "2022-09-15",
    narrative:
      "Primary school site with water harvesting system established Sep 2022. School-led tree planting integrated with seed sovereignty and women's ecological agriculture trainings.",
  },
  {
    id: "sanje",
    name: "Sanje",
    country: "ZM",
    countryName: "Zambia",
    region: "Central Zambia",
    lat: -15.0602778,
    lon: 27.1133333,
    bufferMeters: 500,
    plantingDate: "2023-09-01",
    narrative:
      "Planting site pinned in central Zambia by POP's published Google My Maps. Note: this sits outside Lusaka Province where the chapter's other reported activities (Ranchdale agroecology demo, Lusaka schools) take place.",
  },
  {
    id: "welcome-jheel",
    name: "Welcome Jheel Park, Delhi",
    country: "IN",
    countryName: "India",
    region: "Delhi NCR (NE Delhi)",
    lat: 28.6738745,
    lon: 77.2781766,
    bufferMeters: 400,
    plantingDate: "2023-10-01",
    narrative:
      "Urban afforestation in northeast Delhi (Seelampur/Shahdara belt). Framed against PM2.5/PM10 and biodiversity loss; the single mapped site for the 4,000-tree Delhi NCR target.",
  },
];

export const CHAPTERS: Chapter[] = [
  {
    country: "MW",
    countryName: "Malawi",
    treeTarget: 9500,
    treesPlanted: 0,
    activities: 11,
    summary:
      "Community-Led Afforestation and Reforestation Project, Machinga District. Most agroforestry-focused chapter — nurseries integrated with farmer training and food crops.",
  },
  {
    country: "ZM",
    countryName: "Zambia",
    treeTarget: 1500,
    treesPlanted: 120,
    activities: 22,
    summary:
      "Lusaka Province initiative — schools and Ranchdale agroecology demo. 36 youths trained in climate-smart agriculture during African POP FEST 2022.",
  },
  {
    country: "IN",
    countryName: "India",
    treeTarget: 5000,
    treesPlanted: 4000,
    activities: 9,
    summary:
      "Delhi NCR urban tree plantation. Framed around biodiversity loss and PM2.5/PM10 air pollution; categorized as afforestation rather than agroforestry.",
  },
];

export function getSite(id: string | undefined): Site | undefined {
  return SITES.find((s) => s.id === id);
}

export function chaptersById(): Record<CountryCode, Chapter> {
  return CHAPTERS.reduce(
    (acc, c) => {
      acc[c.country] = c;
      return acc;
    },
    {} as Record<CountryCode, Chapter>
  );
}
