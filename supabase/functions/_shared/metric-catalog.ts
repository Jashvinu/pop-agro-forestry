export const MAP_METRICS = ["greenness", "canopy_density", "leaf_vigour", "radar_structure"];

export const METRIC_VIS: Record<
  string,
  { band: string; min: number; max: number; palette: string[] }
> = {
  greenness: {
    band: "kndvi",
    min: 0,
    max: 1,
    palette: ["#8c510a", "#f6e8c3", "#5ab4ac", "#01665e"],
  },
  canopy_density: {
    band: "evi",
    min: 0,
    max: 1,
    palette: ["#ffffcc", "#a1dab4", "#41b6c4", "#225ea8"],
  },
  leaf_vigour: {
    band: "ndre",
    min: 0,
    max: 0.8,
    palette: ["#fff7bc", "#fec44f", "#31a354", "#006837"],
  },
  radar_structure: {
    band: "VH",
    min: -30,
    max: 0,
    palette: ["#f7fbff", "#6baed6", "#2171b5", "#08306b"],
  },
};

export const AIR_METRICS: Record<string, { metricKey: string; unit: string }> = {
  NO2: { metricKey: "pollution_no2", unit: "mol/m2" },
  CO: { metricKey: "pollution_co", unit: "mol/m2" },
  AER_AI: { metricKey: "haze_aerosol", unit: "index" },
};
