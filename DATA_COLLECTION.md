# POP Agroforestry Data Collection Inventory

Last updated: 2026-05-26

This file lists the data points collected by the POP Agroforestry MRV dashboard and how they are produced. The dashboard is a satellite-backed screening and monitoring system. Biomass and carbon values are standing-stock estimates inside the mapped area of interest, not verified POP-attributable carbon removals or additionality.

## Collection Model

The app tracks six seeded POP sites plus any user-drawn custom polygons.

For registered POP sites, the area of interest is the seeded Supabase `aois` row. The default geometry is a circular buffer around the public POP KML pin: 500 m for Malawi and Zambia sites and 400 m for Welcome Jheel Park in Delhi. For climate, air-quality, and nearby forest-loss context, the computation widens the AOI to 5 km because the underlying pixels are coarse or contextual.

For custom polygons, the frontend calls the `register-aoi` Supabase Edge Function once, stores the generated AOI slug locally, and then uses the same cached metric endpoints as the site pages.

Numeric time series are precomputed by Supabase Edge Functions using Google Earth Engine and stored in `metric_snapshots`. Static or contextual summaries are stored in dedicated tables such as `biomass_estimates`, `land_cover`, `forest_loss`, `chm_snapshots`, `aoi_covariates`, and `matched_control_candidates`. Map PNGs are rendered through Earth Engine thumbnails, uploaded to Supabase Storage, and indexed in `map_frames`.

## Main Runtime Flow

1. `processing_jobs` queues metric, context, and map-frame work for each AOI.
2. Supabase cron calls `run-jobs`.
3. `run-jobs` invokes `compute-metrics`, `compute-context`, or `render-map-frames`.
4. Worker functions authenticate to Google Earth Engine with the service account configured in Supabase secrets.
5. Results are upserted into Supabase tables.
6. Public Edge Functions read cached rows and return frontend-shaped JSON through the Supabase Functions API.

## Site And AOI Data

| Data point | Source | How collected | Stored in | Used by |
|---|---|---|---|---|
| Site slug, name, country/chapter, latitude, longitude | POP public Google My Maps KML | Manually normalized into the app's six-site registry from the live KML layer | `aois`, `chapters`, `src/data/sites.ts` | Overview, site pages, Supabase AOI resolution |
| Site buffer geometry | Site coordinate plus configured buffer radius | PostGIS buffer generated from the seeded center point | `aois.geometry`, `aois.center`, `aois.buffer_meters`, `aois.area_hectares` | All metric jobs and maps |
| Custom polygon geometry | User-drawn Leaflet polygon | `register-aoi` inserts a public AOI and enqueues backfill jobs | `aois`, `processing_jobs`; browser `localStorage` keeps the slug | Draw Area page and all six metric panels |

## Vegetation And Plant Health

Primary source: `COPERNICUS/S2_SR_HARMONIZED` in Google Earth Engine.

Cadence: monthly composites from 2020 to present.

Method: Sentinel-2 surface reflectance imagery is cloud-masked, converted to vegetation indices, averaged by month, and reduced over the AOI at 10 m scale. Empty months use masked fallback imagery so missing data becomes `null` rather than a thrown error.

| Data point | Metric key | Formula or band | Unit | Stored in | API/UI |
|---|---|---|---|---|---|
| Kernel greenness | `greenness` | kNDVI derived from Sentinel-2 red and NIR bands | index, 0 to 1 | `metric_snapshots`; map frames in `map_frames` | `vegetation`, headline vegetation chart, latest vegetation tile |
| Raw NDVI reference | `ndvi_reference` | `(B8 - B4) / (B8 + B4)` | index | `metric_snapshots` | `vegetation` as `series.ndvi` |
| Canopy density | `canopy_density` | EVI, standard 3-band expression | index | `metric_snapshots`; map frames in `map_frames` | `vegetation` as `series.evi` |
| Leaf vigour | `leaf_vigour` | NDRE using red-edge band B5 | index | `metric_snapshots`; map frames in `map_frames` | `vegetation` as `series.ndre` |
| Plant moisture | `plant_moisture` | NDMI | index | `metric_snapshots` | Internal metric catalog and MRV confidence inputs |
| Soil-adjusted greenness | `soil_adjusted_greenness` | MSAVI2 | index | `metric_snapshots` | `vegetation` as `series.msavi2` |
| Burn severity / canopy-water stress proxy | `burn_severity` | NBR | index | `metric_snapshots` | `vegetation` as `series.nbr` |
| Baseline greenness | Derived from `greenness` | Mean kNDVI from the 2020-2021 baseline window | index | Computed from cached rows at read time | `vegetation` as `baselineKndvi` |
| Current greenness | Derived from `greenness` | Mean kNDVI over the most recent 6 months in the request window | index | Computed from cached rows at read time | `vegetation` as `currentKndvi` |
| Greenness change | Derived from `greenness` | Current kNDVI minus baseline kNDVI | index delta | Computed from cached rows at read time | `vegetation` as `deltaKndvi` |
| Phenology anomaly | Derived from `greenness` | Month-by-month kNDVI minus same-calendar-month 2020-2021 mean | index delta | Computed from cached rows at read time | `vegetation` as `series.kndviAnomaly` |

## Radar Structure

Primary sources: `COPERNICUS/S1_GRD` and annual `JAXA/ALOS/PALSAR/YEARLY/SAR`.

Cadence: Sentinel-1 metrics are monthly. PALSAR-2 HV is annual and stored on January 1 for each year.

Method: Sentinel-1 VV and VH are composited monthly over the AOI. Radar vegetation indices are calculated from linearized dual-pol power. ALOS PALSAR-2 annual mosaics provide L-band woody-structure context.

| Data point | Metric key | Formula or band | Unit | Stored in | API/UI |
|---|---|---|---|---|---|
| Surface roughness radar | `radar_surface` | Sentinel-1 VV | dB | `metric_snapshots`, `radar_indices` | `sar` as `series.vv` |
| Canopy structure radar | `radar_structure` | Sentinel-1 VH | dB | `metric_snapshots`, `radar_indices`; map frames in `map_frames` | `sar` as `series.vh` |
| Radar vegetation index | `radar_rvi` | `4 * VH / (VV + VH)` using linear power | index | `metric_snapshots`, `radar_indices` | `sar` as `series.rvi` |
| Dual-pol radar vegetation index | `radar_dprvi` | Dual-pol power-balance index from VV/VH | index | `metric_snapshots`, `radar_indices` | `sar` as `series.dprvi` |
| Radar cross-ratio | `radar_cross_ratio` | `VH / VV` using linear power | ratio | `metric_snapshots`, `radar_indices` | `sar` as `series.crossRatio` |
| ALOS PALSAR-2 HV | `palsar2_hv` | Annual L-band HV backscatter | dB | `metric_snapshots`, `radar_indices` | `sar` as `series.palsar2Hv` |

## Biomass And Carbon Stock

Primary sources: `LARSE/GEDI/GEDI04_B_002`, `LARSE/GEDI/GEDI04_A_002_MONTHLY`, and fallback `NASA/ORNL/biomass_carbon_density/v1`.

Cadence: static or context refresh rather than monthly.

Method: `compute-context` first tries GEDI L4B gridded above-ground biomass density as the primary stock anchor. GEDI L4A monthly footprints are used as a cross-check when available. If GEDI is unavailable or non-positive, the backend falls back to NASA ORNL 2010 above-ground biomass carbon density and converts carbon to biomass with a carbon fraction of 0.47. The AOI area converts Mg/ha to total Mg. Below-ground biomass is estimated with a root:shoot ratio.

| Data point | Source or formula | Unit | Stored in | API/UI |
|---|---|---|---|---|
| AOI area | Earth Engine geometry area | hectares | `aois.area_hectares`, `biomass_estimates.area_hectares` | `biomass` as `bufferHectares` |
| Above-ground biomass density | GEDI L4B `MU`; fallback ORNL carbon density divided by 0.47 | Mg/ha | `biomass_estimates.agb_mg_per_ha` | `biomass` as `agbMgPerHa` |
| GEDI standard error | GEDI L4B `SE` when available | Mg/ha | `biomass_estimates.agb_se_mg_per_ha`, `gedi_l4b_footprint.agbd_se` | `biomass` uncertainty fields |
| GEDI shot count | GEDI L4B `NS` when available | count | `gedi_l4b_footprint.n_shots` | Audit/context |
| Total above-ground biomass | AGB Mg/ha times AOI hectares | Mg | `biomass_estimates.total_agb_mg` | `biomass` as `totalAgbMg` |
| Below-ground biomass | Total AGB times root:shoot ratio | Mg | `biomass_estimates.belowground_biomass_mg` | `biomass` as `belowgroundBiomassMg` |
| Total biomass including roots | AGB plus below-ground biomass | Mg | `biomass_estimates.total_biomass_mg` | `biomass` as `totalBiomassMg` |
| Carbon stock | Total biomass times carbon fraction 0.47 | Mg C | `biomass_estimates.carbon_mg` | `biomass` as `totalCMg` |
| CO2e stock | Carbon Mg times 3.67 | tCO2e | `biomass_estimates.co2e_tonnes` | `biomass` as `tCO2e` |
| Above-ground-only CO2e | Total AGB times 0.47 times 3.67 | tCO2e | Computed at read time | `biomass` as `aboveGroundCo2eT` |
| AGB 95 percent interval | AGB mean plus/minus 1.96 times AGB SE | Mg/ha | `biomass_estimates.agb_lo95_mg_per_ha`, `biomass_estimates.agb_hi95_mg_per_ha` | `biomass` |
| CO2e 95 percent interval | Analytic first-order propagation of AGB SE, carbon fraction SE, and root:shoot SE | tCO2e | `biomass_estimates.co2e_lo95`, `biomass_estimates.co2e_hi95`, `uncertainty` | `biomass` |
| Root:shoot ratio | Delhi: 0.25 point, 0.25-0.40 range. Other sites: 0.70 default | ratio | `biomass_estimates.root_shoot_ratio`, `uncertainty.components` | `biomass` |
| Carbon fraction | Project default 0.47, SE 0.02 | ratio | `biomass_estimates.carbon_fraction`, `uncertainty.components` | `biomass` |
| MRV tier label | Root:shoot config plus biomass source | label | `biomass_estimates.ipcc_tier`; read-time label | `biomass` as `mrvTierLabel` |
| Biomass source and method note | GEDI primary or ORNL fallback plus method caveats | text | `biomass_estimates.source`, `method_note`, `uncertainty_note` | Biomass panel and reports |

Important caveat: these are satellite screening estimates of standing biomass/carbon in the buffer. They do not prove trees planted by POP survived, do not establish additionality, and do not represent verified carbon removals without field inventory and planting-baseline evidence.

## Air Quality

Primary source: Sentinel-5P offline level 3 products in Google Earth Engine.

Cadence: monthly from 2019 to present where data exists.

Method: the AOI is widened to 5 km, monthly mean images are reduced over that larger buffer, and missing months are returned as `null`.

| Data point | Metric key | Earth Engine collection and band | Unit | Stored in | API/UI |
|---|---|---|---|---|---|
| Nitrogen dioxide | `pollution_no2` | `COPERNICUS/S5P/OFFL/L3_NO2`, `tropospheric_NO2_column_number_density` | mol/m2 | `metric_snapshots` | `air-quality?gas=NO2` |
| Carbon monoxide | `pollution_co` | `COPERNICUS/S5P/OFFL/L3_CO`, `CO_column_number_density` | mol/m2 | `metric_snapshots` | `air-quality?gas=CO` |
| Aerosol haze index | `haze_aerosol` | `COPERNICUS/S5P/OFFL/L3_AER_AI`, `absorbing_aerosol_index` | index | `metric_snapshots` | `air-quality?gas=AER_AI` |
| PM2.5 | `pm25` | Reserved in metric catalog | ug/m3 | Not currently populated | Not served; response `pm` is `null` |
| PM10 | `pm10` | Reserved in metric catalog | ug/m3 | Not currently populated | Not served; response `pm` is `null` |

## Climate, Heat, Soil, And Fire Context

Cadence: monthly for rainfall, surface temperature, air temperature, and soil moisture. Fire activity is annual.

Method: climate products are reduced over a 5 km buffer. CHIRPS rainfall is summed by month. MODIS and ERA5 are monthly means. Landsat 8/9 surface temperature is cloud-masked and reduced at Landsat scale. Fire activity counts VIIRS detections in the 5 km buffer.

| Data point | Metric key | Source | Unit | Stored in | API/UI |
|---|---|---|---|---|---|
| Rainfall | `rainfall` | `UCSB-CHG/CHIRPS/DAILY`, monthly sum of `precipitation` | mm/month | `metric_snapshots` | `climate` as `rainfall` |
| MODIS land surface temperature | `ground_heat` | `MODIS/061/MOD11A2`, `LST_Day_1km`, scaled and converted from K to C | C | `metric_snapshots` | `climate` as `lst` |
| Landsat surface temperature | `landsat_surface_temp` | Landsat 8/9 Collection 2 Level 2 surface temperature | C | `metric_snapshots` | `climate` as `landsatLst` |
| ERA5 2 m air temperature | `air_temp` | `ECMWF/ERA5_LAND/MONTHLY_AGGR`, `temperature_2m`, converted from K to C | C | `metric_snapshots` | `climate` as `era5Temp` |
| ERA5 topsoil moisture | `soil_moisture` | `ECMWF/ERA5_LAND/MONTHLY_AGGR`, `volumetric_soil_water_layer_1` | m3/m3 | `metric_snapshots` | `climate` as `soilMoisture` |
| Fire activity | `fire_activity` | `NASA/LANCE/SNPP_VIIRS/C2`, annual count of confidence detections | detections/year | `metric_snapshots` | `climate` as `fires` |

## Land Context

Primary sources: `ESA/WorldCover/v200`, `UMD/hansen/global_forest_change_2023_v1_11`, Sentinel-2 baseline imagery, canopy-height products, Dynamic World, terrain, HLS, and Landsat.

Cadence: mostly static or context refresh. Dynamic World and HLS supporting metrics can also be computed monthly.

| Data point | Source or method | Unit | Stored in | API/UI |
|---|---|---|---|---|
| WorldCover class mix | ESA WorldCover frequency histogram over native AOI | percent by class | `land_cover.classes`, `land_cover.dominant_label` | `land-context` as `worldCover` |
| Nearby forest loss | Hansen loss year pixels inside 5 km buffer, converted to hectares | ha/year | `forest_loss` | `land-context` as `forestLoss` |
| 2020 NDVI baseline | Sentinel-2 May-Oct 2020 mean NDVI | index | `land_cover.baseline_ndvi_2020` | `land-context` |
| 2020 kNDVI baseline | Sentinel-2 May-Oct 2020 mean kNDVI | index | `land_cover.baseline_kndvi_2020` | `land-context` |
| Harmonic baseline metadata | Placeholder metadata for future full harmonic benchmark | JSON | `land_cover.harmonic_baseline` | `land-context` |
| Canopy height mean | Global canopy-height products where available | m | `chm_snapshots.mean_height_m` | `land-context` as `canopyHeight` |
| Canopy height p90 | Global canopy-height products where available | m | `chm_snapshots.p90_height_m` | `land-context` as `canopyHeight` |
| Area above 3 m canopy | Canopy-height product threshold area | ha | `chm_snapshots.area_above_3m_ha` | `land-context` as `canopyHeight` |
| Height standard error | Canopy-height product uncertainty where available | m | `chm_snapshots.height_se_m` | `land-context` as `canopyHeight` |
| Canopy-height coverage fraction | Fraction of AOI covered by the canopy-height source | fraction | `chm_snapshots.coverage_fraction` | `land-context` as `canopyHeight` |
| Dynamic World tree probability | Dynamic World monthly probability mean | probability | `metric_snapshots` | Context and AI/MRV confidence |
| Dynamic World crop probability | Dynamic World monthly probability mean | probability | `metric_snapshots` | Context and matched-control checks |
| Dynamic World bare probability | Dynamic World monthly probability mean | probability | `metric_snapshots` | Context and matched-control checks |
| Dynamic World built probability | Dynamic World monthly probability mean | probability | `metric_snapshots` | Context and encroachment checks |
| HLS kNDVI | HLS monthly kNDVI | index | `metric_snapshots`, `aoi_covariates.hls` | Gap-fill and matching features |
| HLS NDMI | HLS monthly NDMI | index | `metric_snapshots`, `aoi_covariates.hls` | Gap-fill and matching features |
| HLS NBR | HLS monthly NBR | index | `metric_snapshots`, `aoi_covariates.hls` | Gap-fill and matching features |
| HLS clear observations | Count of cloud-screened HLS observations in the month | count | `metric_snapshots`, `aoi_covariates.hls` | Quality and matching features |
| Terrain features | Elevation and terrain-derived covariates | JSON | `aoi_covariates.terrain` | `land-context` as `covariates` |
| Matching features | Combined covariates used for control matching | JSON | `aoi_covariates.matching_features` | `land-context` as `covariates` |
| Data gaps | Missing or weak source flags | string array | `aoi_covariates.data_gaps` | `land-context` as `covariates.dataGaps` |

## Matched Controls, Attribution, And Confidence

These are MRV support layers for benchmarking, quality, and reporting. They are not presented as verified additionality.

| Data point | How collected | Stored in | Used by |
|---|---|---|---|
| Matched control candidates | Context job ranks candidate areas using AOI covariates and distance/match-score features | `matched_control_candidates` | `land-context`, AI reports, future benchmark UI |
| Candidate centroid | Generated from candidate area geometry | `matched_control_candidates.centroid` | Map/debug context |
| Candidate distance | Distance from project AOI to candidate centroid | `matched_control_candidates.distance_km` | Matching diagnostics |
| Match score | Similarity ranking score | `matched_control_candidates.match_score` | Selecting top controls |
| Selected control flag | Top-ranked controls are marked selected | `matched_control_candidates.selected` | AI report and future attribution |
| Stocking index | Reserved benchmark metric comparing project stocking against controls | `stocking_index_snapshots` | Future MRV benchmark layer |
| Project minus control | Reserved project-control difference | `stocking_index_snapshots.project_minus_control` | Future attribution layer |
| Attribution anomaly fields | Reserved project anomaly, control anomaly, climate share, project share, p-value | `attribution` | Future attribution layer |
| AI confidence score | Composite of temporal completeness, spatial coverage, sensor agreement, and control stability | `metric_snapshots` with key `ai_confidence` | AI report and confidence summary |
| Metric quality components | Per-metric temporal, spatial, sensor, and control quality values | `metric_snapshots.quality_components` | QA, confidence, reporting |

## AI And Report Data

| Data point | How collected | Stored in | Used by |
|---|---|---|---|
| AI site report | `ai-report` snapshots latest metrics, biomass, controls, and caveats; uses either the rules-based provider or a configured model provider | `ai_site_reports` | AI report endpoint and public narrative |
| AI model run metadata | Model/provider inputs, status, and output metadata | `ai_model_runs` | Audit trail for AI-generated reports |
| Source snapshot for reports | Latest metric rows, biomass row, controls, and caveats at report generation time | `ai_site_reports.source_snapshot` | Reproducibility |

## Map Frames

Map frames are PNG overlays rendered by Earth Engine and stored in the public Supabase Storage bucket `map-frames`.

| Map layer | Metric key | Source | Stored in |
|---|---|---|---|
| Greenness map | `greenness` | Sentinel-2 kNDVI monthly composite | `map_frames`, Storage path `{aoi_slug}/greenness/{YYYY-MM}.png` |
| Canopy density map | `canopy_density` | Sentinel-2 EVI monthly composite | `map_frames`, Storage path `{aoi_slug}/canopy_density/{YYYY-MM}.png` |
| Leaf vigour map | `leaf_vigour` | Sentinel-2 NDRE monthly composite | `map_frames`, Storage path `{aoi_slug}/leaf_vigour/{YYYY-MM}.png` |
| Radar structure map | `radar_structure` | Sentinel-1 VH monthly composite | `map_frames`, Storage path `{aoi_slug}/radar_structure/{YYYY-MM}.png` |

Each frame stores `public_url`, bounds, pixel dimensions, and legend metadata in `map_frames`.

## Quality And Completeness Fields

Every numeric metric snapshot can store:

| Field | Meaning |
|---|---|
| `mean`, `min`, `max`, `stddev` | AOI summary statistics for the metric and month |
| `pixel_count` | Number of valid pixels contributing to the reduced statistic |
| `observed_image_count` | Number of images available in the period |
| `expected_observation_count` | Expected number of observations for quality scoring |
| `temporal_completeness` | Observed versus expected image availability |
| `spatial_coverage` | Valid-pixel coverage inside the AOI |
| `sensor_agreement` | Agreement score between related optical/radar indicators where available |
| `counterfactual_stability` | Placeholder/control-stability quality component where available |
| `quality_components` | JSON breakdown of quality inputs |
| `quality` | Combined 0-1 quality score |

## Endpoints Reading The Data

| Endpoint | Reads from | Returns |
|---|---|---|
| `overview` | `aoi_summary`, `metric_snapshots`, `biomass_estimates`, `land_cover`, `forest_loss` | Site rollups and totals |
| `vegetation` | `metric_snapshots`, `map_frames` | kNDVI, NDVI, EVI, NDRE, MSAVI2, NBR, anomalies, latest tile URL |
| `sar` | `metric_snapshots` | VV, VH, RVI, DpRVI, cross-ratio, PALSAR-2 HV |
| `biomass` | `biomass_estimates`, `aois` | Biomass, carbon, CO2e, root:shoot, uncertainty, method notes |
| `air-quality` | `metric_snapshots` | NO2, CO, or aerosol index series |
| `climate` | `metric_snapshots` | Rainfall, MODIS LST, Landsat LST, ERA5 air temperature, soil moisture, fire detections |
| `land-context` | `land_cover`, `forest_loss`, `chm_snapshots`, `aoi_covariates`, `matched_control_candidates` | Land-cover mix, forest loss, canopy height, baseline NDVI/kNDVI, covariates, controls |
| `predictions` | `prediction_runs`, `prediction_series`, `prediction_backtests`, `prediction_monitoring`, `metric_snapshots` | kNDVI forecasts, seasonal expectations, intervals, risk labels, validation metrics, unavailable reasons |
| `health` | `metric_catalog` and Earth Engine health checks | Backend health status |

## Reserved Or Not Currently Claimed As Done

These data points or features exist as schema/catalog placeholders or integration points, but should not be represented as completed evidence unless live rows are present:

- PM2.5 and PM10 ingestion.
- Per-tree counts and survival rate ground truth.
- Verified POP-attributable carbon removals or additionality.
- Full time-slider UI reading `map_frames` directly.
- Field or drone canopy-height uploads.
- Monte Carlo uncertainty samples beyond the current analytic uncertainty schema.
- Gemini narrative generation unless the provider is configured and an `ai_model_runs` row confirms it.
