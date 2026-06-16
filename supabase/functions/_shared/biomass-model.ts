export const CARBON_FRACTION = 0.47;
export const CARBON_FRACTION_SE = 0.02;
export const CO2_RATIO = 3.67;

export type IpccTier = "tier_1" | "tier_2" | "tier_3";

export interface BiomassRootShootConfig {
  ratio: number;
  min: number;
  max: number;
  se: number;
  label: string;
  ipccTierOverride?: IpccTier;
  methodNote: string;
  uncertaintyNote: string;
}

export interface BiomassTargetLike {
  aoi_slug?: string | null;
  slug?: string | null;
  aoi_name?: string | null;
  name?: string | null;
  chapter_id?: string | null;
}

export interface BiomassCarbonInput {
  areaHa: number;
  agbMgHa: number;
  agbSeMgHa?: number | null;
  rootShoot: BiomassRootShootConfig;
  carbonFraction?: number;
  carbonFractionSe?: number;
}

export function biomassRootShootConfig(target: BiomassTargetLike): BiomassRootShootConfig {
  const slug = String(target.aoi_slug ?? target.slug ?? "").toLowerCase();
  const name = String(target.aoi_name ?? target.name ?? "").toLowerCase();
  const chapter = String(target.chapter_id ?? "").toUpperCase();

  if (chapter === "IN" || slug === "welcome-jheel" || name.includes("delhi")) {
    return {
      ratio: 0.25,
      min: 0.25,
      max: 0.4,
      se: 0.075,
      label: "Tier 1 screening",
      ipccTierOverride: "tier_1",
      methodNote:
        "Below-ground biomass is shown as an urban Delhi screening range using root:shoot 0.25-0.40. The lower value is used for the conservative stored point estimate.",
      uncertaintyNote:
        "Root:shoot range 0.25-0.40 is a screening assumption for urban/dispersed planting. Treat it as standing biomass in the buffer, not verified POP-attributable removal.",
    };
  }

  return {
    ratio: 0.7,
    min: 0.7,
    max: 0.7,
    se: 0.15,
    label: "Stock estimate",
    methodNote:
      "Below-ground biomass uses the project regrowth root:shoot default pending local plot calibration.",
    uncertaintyNote:
      "Root:shoot uncertainty is propagated analytically pending field plots or site-specific allometry.",
  };
}

export function estimateBiomassCarbon(input: BiomassCarbonInput) {
  const carbonFraction = input.carbonFraction ?? CARBON_FRACTION;
  const carbonFractionSe = input.carbonFractionSe ?? CARBON_FRACTION_SE;
  const areaHa = Number.isFinite(input.areaHa) ? input.areaHa : 0;
  const agbMgHa = Number.isFinite(input.agbMgHa) ? input.agbMgHa : 0;
  const totalAgbMg = agbMgHa * areaHa;
  const belowgroundBiomassMg = totalAgbMg * input.rootShoot.ratio;
  const belowgroundBiomassMgMin = totalAgbMg * input.rootShoot.min;
  const belowgroundBiomassMgMax = totalAgbMg * input.rootShoot.max;
  const totalBiomassMg = totalAgbMg + belowgroundBiomassMg;
  const totalBiomassMgMin = totalAgbMg + belowgroundBiomassMgMin;
  const totalBiomassMgMax = totalAgbMg + belowgroundBiomassMgMax;
  const aboveGroundCo2eT = totalAgbMg * carbonFraction * CO2_RATIO;
  const totalCo2eT = totalBiomassMg * carbonFraction * CO2_RATIO;
  const totalCo2eTMin = totalBiomassMgMin * carbonFraction * CO2_RATIO;
  const totalCo2eTMax = totalBiomassMgMax * carbonFraction * CO2_RATIO;
  const agbSe = input.agbSeMgHa ?? agbMgHa * 0.5;
  const co2eVariance = Math.pow(CO2_RATIO * areaHa, 2) * (
    Math.pow(carbonFraction * (1 + input.rootShoot.ratio), 2) * Math.pow(agbSe, 2) +
    Math.pow(carbonFraction * agbMgHa, 2) * Math.pow(input.rootShoot.se, 2) +
    Math.pow(agbMgHa * (1 + input.rootShoot.ratio), 2) * Math.pow(carbonFractionSe, 2)
  );
  const co2eSe = Math.sqrt(Math.max(0, co2eVariance));

  return {
    totalAgbMg,
    belowgroundBiomassMg,
    belowgroundBiomassMgMin,
    belowgroundBiomassMgMax,
    totalBiomassMg,
    totalBiomassMgMin,
    totalBiomassMgMax,
    carbonMg: totalBiomassMg * carbonFraction,
    carbonMgMin: totalBiomassMgMin * carbonFraction,
    carbonMgMax: totalBiomassMgMax * carbonFraction,
    aboveGroundCo2eT,
    totalCo2eT,
    totalCo2eTMin,
    totalCo2eTMax,
    agbLo95MgHa: Math.max(0, agbMgHa - 1.96 * agbSe),
    agbHi95MgHa: agbMgHa + 1.96 * agbSe,
    co2eLo95: Math.max(0, totalCo2eT - 1.96 * co2eSe),
    co2eHi95: totalCo2eT + 1.96 * co2eSe,
  };
}
