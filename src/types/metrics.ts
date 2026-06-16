export interface MetricPoint {
  date: string;
  value: number | null;
}

export interface MetricSeries {
  metric: string;
  unit: string;
  points: MetricPoint[];
}

export interface VegetationResponse {
  label: string;
  start: string;
  end: string;
  series: {
    kndvi: MetricSeries;
    ndvi: MetricSeries;
    evi: MetricSeries;
    ndre: MetricSeries;
    msavi2?: MetricSeries;
    nbr?: MetricSeries;
    kndviAnomaly?: MetricSeries;
  };
  baselineKndvi?: number | null;
  currentKndvi?: number | null;
  deltaKndvi?: number | null;
  baselineNdvi: number | null;
  currentNdvi: number | null;
  delta: number | null;
  baselineMethod?: string;
  tileUrl?: string;
}

export interface SarResponse {
  label: string;
  series: {
    vv: MetricSeries;
    vh: MetricSeries;
    rvi?: MetricSeries;
    dprvi?: MetricSeries;
    crossRatio?: MetricSeries;
    palsar2Hv?: MetricSeries;
  };
}

export interface BiomassEstimate {
  label: string;
  bufferHectares: number;
  agbMgPerHa: number;
  totalAgbMg: number;
  aboveGroundCo2eT?: number;
  belowgroundBiomassMg?: number;
  belowgroundBiomassMgMin?: number;
  belowgroundBiomassMgMax?: number;
  totalBiomassMg?: number;
  totalBiomassMgMin?: number;
  totalBiomassMgMax?: number;
  totalCMg: number;
  totalCMgMin?: number;
  totalCMgMax?: number;
  tCO2e: number;
  tCO2eMin?: number;
  tCO2eMax?: number;
  agbLo95MgPerHa?: number | null;
  agbHi95MgPerHa?: number | null;
  co2eLo95?: number | null;
  co2eHi95?: number | null;
  rootShootRatio?: number | null;
  rootShootRatioMin?: number | null;
  rootShootRatioMax?: number | null;
  carbonFraction?: number | null;
  confidence?: number | null;
  ipccTier?: "tier_1" | "tier_2" | "tier_3" | null;
  mrvTierLabel?: string | null;
  source: string;
  methodNote: string;
  uncertaintyNote?: string | null;
  estimateScope?: string | null;
}

export interface AirQualityResponse {
  label: string;
  gas: "NO2" | "CO" | "AER_AI";
  unit: string;
  series: MetricPoint[];
  pm: {
    pm25: MetricPoint[];
    pm10: MetricPoint[];
  } | null;
}

export interface ClimateResponse {
  label: string;
  rainfall: MetricSeries;
  lst: MetricSeries;
  landsatLst?: MetricSeries;
  era5Temp: MetricSeries;
  soilMoisture: MetricSeries;
  fires: { year: number; count: number }[];
}

export interface LandCoverClass {
  code: number;
  label: string;
  percent: number;
  color: string;
}

export interface ForestLossYear {
  year: number;
  areaHa: number;
}

export interface LandContextResponse {
  label: string;
  worldCover: LandCoverClass[];
  canopyHeight?: {
    source: string;
    date: string;
    meanHeightM: number | null;
    p90HeightM: number | null;
    areaAbove3mHa: number | null;
    heightSeM: number | null;
    coverageFraction: number | null;
  }[];
  forestLoss: {
    bufferKm: number;
    totalHa: number;
    byYear: ForestLossYear[];
  };
  baselineNdvi2020: number | null;
  baselineKndvi2020?: number | null;
  harmonicBaseline?: Record<string, unknown> | null;
  covariates?: {
    computedAt: string;
    dynamicWorld: Record<string, unknown>;
    terrain: Record<string, unknown>;
    hls: Record<string, unknown>;
    landsat: Record<string, unknown>;
    matchingFeatures: Record<string, unknown>;
    dataGaps: string[];
  } | null;
  matchedControls?: {
    candidateKey: string;
    centroid: Record<string, unknown>;
    distanceKm: number | null;
    matchScore: number | null;
    selected: boolean;
    covariates: Record<string, unknown>;
  }[];
}

export interface AiSiteReport {
  aoi_id: string;
  generated_at: string;
  provider: "local" | "gemini" | string;
  model_name: string;
  status: "draft" | "generated" | "rules_based" | "failed";
  summary: string;
  confidence_level: "low" | "medium" | "high" | null;
  confidence_score: number | null;
  key_findings: string[];
  caveats: string[];
  recommended_actions: string[];
  report_json: Record<string, unknown>;
  source_snapshot: Record<string, unknown>;
}

export interface AiSiteReportResponse {
  report: AiSiteReport;
}

export type FieldVisitActivityType =
  | "planting"
  | "nursery"
  | "maintenance"
  | "monitoring"
  | "training"
  | "risk_check"
  | "other";

export type FieldVisitMaintenanceStatus =
  | "not_checked"
  | "healthy"
  | "needs_water"
  | "weeding_needed"
  | "pest_or_damage"
  | "follow_up_needed";

export interface FieldVisitPhoto {
  name: string;
  path?: string;
  url: string;
  contentType?: string;
  sizeBytes?: number;
}

export interface FieldVisit {
  id: string;
  aoiId: string;
  areaSlug: string | null;
  areaName: string | null;
  areaKind: string | null;
  captainName: string;
  visitDate: string;
  activityType: FieldVisitActivityType;
  treeCount: number | null;
  saplingCount: number | null;
  survivalObservedCount: number | null;
  maintenanceStatus: FieldVisitMaintenanceStatus;
  riskFlags: string[];
  notes: string | null;
  photos: FieldVisitPhoto[];
  evidenceStatus: "field_reported" | "needs_review" | "published";
  source: "captain_demo" | "captain_workspace" | string;
  createdAt: string;
}

export interface FieldVisitsResponse {
  label: string;
  evidenceLabel: "Field-reported";
  visits: FieldVisit[];
}

export interface FieldVisitSubmissionResponse {
  label: string;
  evidenceLabel: "Field-reported";
  visit: FieldVisit;
}

export interface FieldVisitPhotoInput {
  name: string;
  dataUrl: string;
}

export interface FieldVisitInput {
  captainName: string;
  visitDate: string;
  activityType: FieldVisitActivityType;
  treeCount?: number | null;
  saplingCount?: number | null;
  survivalObservedCount?: number | null;
  maintenanceStatus: FieldVisitMaintenanceStatus;
  riskFlags?: string[];
  notes?: string | null;
  photoDataUrls?: FieldVisitPhotoInput[];
}

export interface PredictionMeasuredPoint {
  date: string;
  value: number | null;
  quality: number | null;
}

export interface PredictionForecastPoint {
  date: string;
  horizonMonths: number;
  modelName: "seasonal_naive" | "trend_adjusted";
  forecastValue: number | null;
  expectedValue: number | null;
  lower95: number | null;
  upper95: number | null;
  anomalyValue: number | null;
  promoted: boolean;
  riskLabel: "low" | "moderate" | "high" | "unavailable";
  riskReason: string | null;
}

export interface PredictionBacktest {
  modelName: "seasonal_naive" | "trend_adjusted";
  horizonMonths: number;
  folds: number;
  mae: number | null;
  rmse: number | null;
  intervalCoverage: number | null;
  baselineMae: number | null;
  promoted: boolean;
  metrics: Record<string, unknown>;
}

export interface PredictionMonitoring {
  latestInputMonth: string | null;
  freshnessDays: number | null;
  inputPoints: number;
  missingMonths: number;
  driftScore: number | null;
  qualityScore: number | null;
  unavailableReasons: string[];
  checkedAt: string;
}

export interface PredictionResponse {
  label: string;
  targetMetric: "greenness" | string;
  status: "succeeded" | "unpromoted" | "unavailable" | "failed";
  selectedModel: "seasonal_naive" | "trend_adjusted" | "unavailable";
  modelVersion: string;
  generatedMonth: string | null;
  generatedAt?: string | null;
  inputStart?: string | null;
  inputEnd?: string | null;
  latestInputMonth: string | null;
  horizons?: number[];
  unavailableReasons: string[];
  measured: PredictionMeasuredPoint[];
  forecasts: PredictionForecastPoint[];
  backtests: PredictionBacktest[];
  monitoring: PredictionMonitoring | null;
  guardrails: string[];
}

export interface OverviewSiteSummary {
  slug: string;
  label: string;
  bufferHectares: number | null;
  latestGreenness: number | null;
  latestMonth: string | null;
  baselineGreenness2020: number | null;
  currentGreenness: number | null;
  greennessDelta: number | null;
  co2eTonnes: number | null;
  dominantLandCover: string | null;
  forestLossHa: number | null;
}

export interface OverviewSummaryResponse {
  sites: OverviewSiteSummary[];
  totals: {
    siteCount: number;
    dataReadyCount: number;
    bufferHectares: number;
    co2eTonnes: number;
    forestLossHa: number;
    meanGreennessDelta: number | null;
  };
}
