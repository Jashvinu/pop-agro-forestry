# POP Agroforestry Dashboard Data Points Explained

Last updated: 2026-06-04

This file explains the dashboard in simple words first, then gives the more technical detail that should appear behind an `i` popup in the app.

Use this rule everywhere:

- **Visible wording:** short, plain, and easy to scan.
- **Plain meaning:** what a non-technical user should understand.
- **`i` popup technical detail:** the exact dataset, formula, caveat, or MRV boundary.

The most important guardrail: this dashboard shows site condition, risk, biomass stock, and forecast signals. It does **not** prove tree survival, carbon credits, verified removals, or POP-attributable additionality by satellite alone.

## 1. How To Read The Dashboard

| Visible wording | Plain meaning | `i` popup technical detail |
|---|---|---|
| POP-reported data | What POP says happened. | Self-reported site, target, planting, and activity information. Keep separate from independent satellite evidence. |
| Satellite evidence | What independent sensors see. | Earth Engine-derived metrics cached in Supabase from Sentinel, GEDI, CHIRPS, ERA5-Land, WorldCover, Hansen, and related datasets. |
| Guardrails | What we cannot claim yet. | Used to prevent unsupported claims about survival, additionality, verified removals, per-tree counts, or carbon credits. |
| Measured area | The land area being checked. | AOI used for zonal reductions: a seeded circular site buffer or a registered custom polygon. |
| Baseline | The old reference condition. | Usually a pre-project or early-window metric used to compare later site condition. |
| Current value | The recent condition. | Latest cached value or recent mean, depending on the metric panel. |
| Change | How different the site looks now. | Current value minus baseline value. Positive or negative direction depends on metric type. |
| Confidence | How much trust to place in the signal. | Composite evidence strength based on coverage, completeness, agreement, uncertainty, and control-readiness inputs. |

## 2. Areas Being Measured

| Visible wording | Plain meaning | `i` popup technical detail |
|---|---|---|
| Site ID | Short site code. | Stable slug such as `mataka`, `sanje`, or `welcome-jheel`; used by frontend routes, Supabase AOIs, and reports. |
| Site name | Human-readable place name. | Display label from the site registry and Supabase AOI seed rows. |
| Country | Country chapter. | Malawi, Zambia, or India. Used for grouping and map coloring. |
| Region | Local place context. | District, city, or local area used for interpretation. |
| Coordinates | The map center. | Latitude and longitude from POP's public KML-derived site pin. |
| Buffer size | How far around the pin we measure. | Native site buffer is usually 500 m; Delhi uses 400 m because the site is dense and urban. |
| AOI area | Size of the measured land. | Hectares inside the site buffer or custom polygon. Needed to convert per-hectare values into totals. |
| Custom area | User-drawn boundary. | Polygon registered through `register-aoi`, then read by the same Supabase metric functions as fixed sites. |
| Area center | Middle of the custom area. | Polygon centroid used for map display and matching summaries. |
| Area points | The clicked boundary points. | GeoJSON polygon vertices sent to Supabase for registration and metric lookup. |
| Saved date | When the browser saved the area. | Local browser timestamp for custom polygon management; not a scientific measurement. |

## 3. Overview Page

### POP-Reported Numbers

| Visible wording | Plain meaning | `i` popup technical detail |
|---|---|---|
| Project places | Number of POP places shown. | Count of seeded public site AOIs from POP's KML-derived site registry. Current fixed count: 6. |
| Tree goal | POP's target number of trees. | Chapter-level reported planting target. This is a planning/reporting number, not satellite evidence. |
| Trees reported | Trees POP says were planted. | Self-reported planting count. Do not treat as verified survival or verified removals. |
| Reported activities | POP activity records. | Reported nursery, training, school planting, and chapter activity counts. |
| Chapter summary | Short country story. | Country-level narrative context for Malawi, Zambia, and India. |

### Independent Satellite Numbers

| Visible wording | Plain meaning | `i` popup technical detail |
|---|---|---|
| Land watched | Total land being monitored. | Sum of monitored AOI hectares across the six seeded site buffers. |
| Standing carbon | Estimated carbon already stored in vegetation. | Biomass-derived standing stock converted to tCO2e using carbon-fraction and root:shoot assumptions. Not POP-attributable removal. |
| Greenness change | Whether sites look greener than before. | Mean of per-site kNDVI deltas, usually recent six-month mean minus baseline mean. |
| Sites with data | How many sites have usable cached data. | Count of seeded AOIs with cached Supabase satellite or context responses ready for display. |
| Dataset badges | Names of data sources. | Lists independent sources such as Sentinel-1, Sentinel-2, Sentinel-5P, GEDI, CHIRPS, ERA5-Land, WorldCover, and Hansen. |
| Site dots | Map markers for POP places. | Leaflet markers for the six seeded sites, colored by country. |
| Country legend | What marker colors mean. | Country color key for Malawi, Zambia, and India. |

### Guardrail Cards

| Visible wording | Plain meaning | `i` popup technical detail |
|---|---|---|
| Condition monitor | We monitor land condition. | Satellite signals track canopy condition, climate, risk, and standing biomass context; they are not direct CO2 removal measurements. |
| Controls required | We need comparison areas. | Additionality needs project-vs-matched-control performance, not single-site greening. |
| Plots still matter | Field checks are still needed. | Survival, per-tree counts, and higher-tier carbon claims require ground or drone evidence plus calibration plots. |

## 4. Site Header

| Visible wording | Plain meaning | `i` popup technical detail |
|---|---|---|
| Site name | Which location is open. | Route and display label for the selected seeded AOI. |
| Country | The country chapter. | Country context matters because climate, land cover, and data behavior differ by chapter. |
| Region | Local area. | Place label used to connect the site to the real-world narrative. |
| Coordinates | Where the dashboard is looking. | Latitude/longitude of the POP public-map pin used to create the site buffer. |
| Planting date | Approximate reported planting time. | Reference date shown on charts to compare before and after the reported planting period. |
| Buffer size | The monitored radius. | Radius around the site pin used for vegetation, radar, and biomass AOI calculations. |
| Site story | Short context paragraph. | POP activity narrative; useful context, not independent verification. |
| Site map | Visual site check. | Leaflet map showing the pin and buffer so users can inspect whether the monitored area is plausible. |

## 5. Vegetation And Plant Health

This tab answers: **Is the site getting greener, healthier, or more stressed over time?**

Main source: Sentinel-2 surface reflectance, monthly from 2020 onward.

| Visible wording | Plain meaning | `i` popup technical detail |
|---|---|---|
| Old greenness | What the site looked like before. | Baseline kNDVI mean from the baseline window. kNDVI is the headline greenness index because it is less saturation-prone than NDVI. |
| Current greenness | What the site looks like recently. | Recent six-month mean kNDVI from cached Sentinel-2 composites. |
| Greenness change | Current minus old greenness. | Current kNDVI minus baseline kNDVI. Positive means greener, but attribution still requires controls. |
| Measured area | The land used for the number. | AOI used for zonal means: seeded buffer or registered custom polygon. |
| kNDVI | Main greenness signal. | Kernel NDVI from Sentinel-2 red and near-infrared bands; chosen as the headline canopy-condition metric. |
| NDVI | Standard greenness signal. | Traditional normalized difference vegetation index from red and near-infrared reflectance. |
| EVI | Dense-canopy greenness. | Enhanced vegetation index. Useful where vegetation is stronger or denser. |
| NDRE | Leaf vigor signal. | Red-edge vegetation index using Sentinel-2 red-edge bands; useful for leaf vigor and chlorophyll stress. |
| MSAVI2 | Greenness with soil correction. | Modified soil-adjusted vegetation index. Useful for young or sparse plantings where bare soil can distort NDVI. |
| NBR | Fire or canopy-water stress signal. | Normalized burn ratio, used as a burn severity and canopy-water stress proxy. |
| Plant moisture | Leaf and canopy water status. | NDMI-style vegetation moisture context used in backend confidence and covariate layers. |
| Peak month | Month usually greenest. | Highest average kNDVI month across the available time series. |
| Low month | Month usually least green. | Lowest average kNDVI month across the available time series. |
| Latest value | Most recent valid greenness point. | Latest non-null kNDVI observation returned by the vegetation function. |
| Vs baseline | Simple before/after difference. | Recent greenness compared with baseline. Use cautiously because seasons and controls matter. |
| Seasonal anomaly | Fairer month-by-month comparison. | Phenology-adjusted kNDVI anomaly: each month compared with the same calendar month in the baseline period. |
| Greenness map | Visual layer for vegetation. | Latest rendered kNDVI map frame from Earth Engine and Supabase Storage when available. |

Simple reading:

- Higher greenness usually means more or healthier vegetation.
- Lower greenness can mean drought, dry season, disturbance, data gaps, or plant stress.
- Greenness is evidence of site condition, not automatic proof that POP trees survived.

## 6. Biomass And Carbon

This tab answers: **How much standing plant mass and carbon stock appears inside the measured area?**

Main sources: GEDI biomass products, with NASA ORNL biomass carbon density used as source context when GEDI is unavailable.

| Visible wording | Plain meaning | `i` popup technical detail |
|---|---|---|
| Plant mass above ground | Estimated plant material above the soil. | Above-ground biomass density in Mg/ha. Main biomass anchor. |
| Measured area | Size of the AOI. | AOI hectares used to convert density values into totals. |
| Total above-ground mass | Total plant mass above ground. | Above-ground biomass density multiplied by AOI area. |
| Carbon above ground | Carbon estimate for above-ground mass. | Above-ground biomass times carbon fraction 0.47 times 3.67 to express as CO2e. |
| Root mass | Estimated plant mass below ground. | Below-ground biomass inferred from root:shoot ratio; not directly measured by satellite. |
| Root estimate ratio | Assumption used for roots. | Root:shoot ratio. Delhi uses urban-tree screening range; miombo sites use project regrowth default pending plot calibration. |
| Total plant mass | Above-ground plus root mass. | Above-ground biomass plus inferred below-ground biomass. |
| Carbon incl. roots | Carbon estimate including roots. | Total biomass including roots times carbon fraction 0.47 times 3.67. |
| Plant mass range | Uncertainty around plant mass. | AGB 95% interval in Mg/ha when uncertainty is available. Not fabricated when absent. |
| Carbon range | Uncertainty around carbon. | CO2e 95% interval derived from available AGB uncertainty. |
| Evidence level | How strong the biomass estimate is. | MRV tier label. Tier 1 is satellite-only screening; Tier 2/3 require local calibration or plot data. |
| Carbon conversion | Biomass-to-carbon assumption. | Dry biomass carbon fraction, currently 0.47. |
| Biomass source | Where the biomass estimate came from. | GEDI, NASA ORNL context, or pending source state. |
| Method note | How the number was made. | Human-readable method string from the biomass endpoint. |
| Uncertainty note | Why the number is uncertain. | Notes source uncertainty, satellite limitations, and calibration needs. |
| Estimate scope | What the estimate does and does not mean. | Standing biomass/carbon inside the AOI; not verified POP-attributable removal. |

Simple reading:

- Biomass means stored plant material.
- CO2e is a conversion from biomass to carbon dioxide equivalent.
- These values describe standing stock, not carbon credits or POP-created carbon.

## 7. Radar Structure

This tab answers: **What does cloud-safe radar say about vegetation and surface structure?**

Main sources: Sentinel-1 SAR and annual ALOS PALSAR-2 where available.

| Visible wording | Plain meaning | `i` popup technical detail |
|---|---|---|
| VV | Surface radar return. | Sentinel-1 vertical transmit / vertical receive backscatter in dB. |
| VH | Vegetation-sensitive radar return. | Sentinel-1 vertical transmit / horizontal receive backscatter in dB. Often more useful for vegetation structure. |
| RVI | Radar vegetation signal. | Radar Vegetation Index derived from VV and VH. |
| DpRVI | Compact radar structure signal. | Dual-pol radar vegetation index proxy from Sentinel-1 VV/VH. |
| VH/VV | Radar structure ratio. | Cross-ratio of VH to VV in linear power, used to track structure relative to surface return. |
| PALSAR-2 HV | Woody-structure radar signal. | Annual L-band HV radar signal. L-band is more sensitive to woody structure than Sentinel-1 C-band. |

Simple reading:

- Radar helps when clouds block optical imagery.
- Radar supports vegetation evidence, but it is not a tree counter.
- Agreement between greenness and radar improves confidence.

## 8. Air Quality

This tab answers: **What is the wider air-quality context around the site?**

Main source: Sentinel-5P. Air quality uses a 5 km buffer because pixels are coarse.

| Visible wording | Plain meaning | `i` popup technical detail |
|---|---|---|
| NO2 | Traffic and combustion pollution signal. | Tropospheric nitrogen dioxide column from Sentinel-5P. Especially relevant for Delhi context. |
| CO | Burning and incomplete-combustion signal. | Carbon monoxide column from Sentinel-5P. Useful for combustion and smoke context. |
| Aerosol | Smoke, dust, and haze signal. | Absorbing aerosol index from Sentinel-5P. Tracks smoke, dust, soot, and haze context. |
| Air-quality unit | Unit shown on the chart. | Unit depends on selected gas/product and comes from the air-quality endpoint response. |
| PM2.5 | Fine particle pollution. | Reserved; not currently populated. Do not claim PM2.5 monitoring is live. |
| PM10 | Coarse particle pollution. | Reserved; not currently populated. Do not claim PM10 monitoring is live. |

Simple reading:

- Lower NO2, CO, and aerosol values are usually better.
- The dashboard shows pollution context, not proof that trees changed air quality.
- PM2.5 and PM10 matter for Delhi, but are not live yet.

## 9. Climate, Heat, Soil, And Fire

This tab answers: **Was the site helped or hurt by rain, heat, soil moisture, or fire?**

Climate metrics use a 5 km buffer because many climate pixels are coarse.

| Visible wording | Plain meaning | `i` popup technical detail |
|---|---|---|
| Recent rain | Rain over the last year. | Sum of monthly CHIRPS precipitation over the latest 12 months in the 5 km buffer. |
| Monthly rain | Rain month by month. | CHIRPS monthly precipitation in mm. |
| Nearby fire alerts | Fire detections near the site. | VIIRS 375 m active-fire detections within 5 km, summed across available years. |
| Latest land heat | Recent ground-surface temperature. | Latest Landsat 8/9 Level-2 land-surface temperature in degrees Celsius. |
| MODIS land heat | Longer-running surface heat trend. | MODIS land-surface temperature time series in degrees Celsius. |
| Air temperature | Near-ground air temperature. | ERA5-Land 2 m air temperature in degrees Celsius. |
| Soil moisture | Water in the top soil layer. | ERA5-Land volumetric soil water for roughly the top 0-7 cm, in m3/m3. |
| Climate area | Wider climate buffer. | 5 km AOI buffer used to match coarse climate and air-quality product resolution. |

Simple reading:

- Rain and soil moisture help explain greenness.
- Heat and fire can stress or damage young trees.
- These are context signals, not direct survival measurements.

## 10. Land Context

This tab answers: **What kind of land is this, what surrounds it, and what comparison areas are available?**

| Visible wording | Plain meaning | `i` popup technical detail |
|---|---|---|
| Main land type | What the AOI is mostly classified as. | Dominant ESA WorldCover v200 class inside the AOI. |
| Land mix | Percent of each land type. | ESA WorldCover class percentage mix for crops, trees, grass, built-up, bare ground, water, and other classes. |
| Nearby forest loss | Forest loss around the site. | Hansen Global Forest Change v1.11 loss year 2020-2023 summed within a 5 km buffer. |
| Forest loss by year | When nearby loss happened. | Annual Hansen forest-loss area in hectares. |
| 2020 dry greenness | Old dry-season vegetation level. | Static dry-season 2020 kNDVI context. |
| 2020 NDVI | Traditional baseline greenness. | Static 2020 NDVI baseline for audit reference. |
| Tree height baseline | Existing tree-height context. | Static global canopy-height model baseline; not near-real-time growth. |
| Tall-tree height | Taller structure marker. | P90 canopy height: height below which 90% of valid canopy pixels fall. |
| Area above 3 m | Land with taller vegetation. | Hectares where canopy-height product estimates vegetation above 3 m. Young seedlings may not appear. |
| Height uncertainty | How reliable height is. | Standard error from canopy-height product when available. |
| Height coverage | How much of the AOI had height data. | Valid canopy-height coverage fraction. Low coverage means caution. |
| Tree likelihood | Probability the land looks tree-covered. | Dynamic World tree probability used with crop/bare/built probabilities for context matching. |
| Crop likelihood | Probability the land looks crop-covered. | Dynamic World crop probability, important for not confusing crop cycles with trees. |
| Bare-ground likelihood | Probability the land looks bare. | Dynamic World bare probability, useful for disturbance or young planting context. |
| Built-up likelihood | Probability the land looks urban/built. | Dynamic World built probability, important for Delhi and encroachment context. |
| HLS greenness | Extra greenness context. | Harmonized Landsat-Sentinel kNDVI used for covariates and matching. |
| HLS moisture | Moisture context. | HLS NDMI used to compare water stress between project and control areas. |
| HLS burn/stress | Disturbance context. | HLS NBR used for burn and canopy-water stress comparison. |
| Clear observations | Usable cloud-free views. | Count of usable cloud-screened HLS observations. |
| Elevation | Average height above sea level. | NASADEM terrain mean elevation used for finding fair comparison areas. |
| Slope | How steep the land is. | NASADEM mean slope used because steepness affects vegetation and matching. |
| Landsat heat | Finer heat context. | Landsat surface temperature in the covariate stack. |
| Landsat clear views | Usable Landsat observations. | Clear Landsat observation count for heat/context reliability. |
| Data gaps | Missing or weak inputs. | List of absent, sparse, or weak context sources that lower confidence. |
| Comparison areas | Similar non-project areas. | Selected matched-control candidates for future project-vs-control benchmarking. |
| Match score | How similar a comparison area is. | Similarity score from covariate matching. Higher is a better match. |
| Distance | How far the comparison area is. | Distance in km from project AOI to candidate-control centroid. |
| Selected control | Whether the area is chosen for benchmarking. | Boolean flag for candidates selected first for benchmark construction. |

Simple reading:

- Land context helps avoid misleading stories.
- Cropland can become greener because crops grow, not because planted trees survived.
- Matched controls are the path toward stronger attribution.

## 11. Predictive MRV

This tab answers: **What should the greenness signal look like soon, and is risk high enough to flag?**

The MVP forecast is Supabase-native and rules-based/statistical. It does not use external ML services yet.

| Visible wording | Plain meaning | `i` popup technical detail |
|---|---|---|
| Forecast status | Whether the forecast is trusted for risk use. | Promoted only when trend-adjusted baseline beats seasonal naive in rolling-origin backtests. |
| 1-month greenness | Expected greenness next month. | One-month forecast for the headline kNDVI target. |
| 3-month risk | Risk label over the next quarter. | Highest-risk forecast horizon; unavailable when the model is not promoted for operational use. |
| Test error | How wrong the model was in tests. | Rolling-origin mean absolute error for the selected or nearest available validation row. |
| Forecast line | Expected future kNDVI. | Forecast values written to `prediction_series`. |
| Interval band | Uncertainty around forecast. | Lower and upper 95% interval fields from the prediction run. |
| Seasonal expectation | Normal value for that season. | Seasonal-naive expected value used as the honest baseline. |
| Anomaly | Difference from seasonal expectation. | Forecast value minus expected seasonal value. |
| Risk label | Low, moderate, high, or unavailable. | Risk derived from anomaly and model promotion status. |
| Latest input | Newest data used by the forecast. | Latest monthly greenness input used for the prediction run. |
| Input points | Amount of history used. | Count of non-null greenness observations available for the AOI. |
| Interval coverage | How often test intervals captured real values. | Backtest interval coverage from `prediction_backtests`. |
| Data quality | How complete the input history is. | Prediction monitoring quality score from input completeness and freshness. |
| Unavailable reason | Why no strong forecast is shown. | Explicit reason such as insufficient history or unpromoted model. No substituted backend. |

Simple reading:

- Forecasts are screening signals.
- A forecast is not used for risk claims unless it beats the simple seasonal baseline.
- This does not estimate survival, removals, or additionality.

## 12. AI MRV Report

This tab answers: **Can the dashboard summarize the evidence and caveats clearly?**

The AI/report layer explains measurements. It does not create the scientific measurements.

| Visible wording | Plain meaning | `i` popup technical detail |
|---|---|---|
| AI role | Explains the evidence. | Reporting layer only; scientific metrics come from Supabase functions and cached datasets. |
| Rules-based provider | Deterministic report text. | Primary rules-based summary provider when Gemini is not configured or not used. This is not a hidden fallback. |
| Model provider | Optional configured model. | Gemini or other configured provider metadata when enabled. |
| Model name | Which generator produced the report. | Stored model or rules-based generator name for auditability. |
| Confidence level | Low, medium, or high. | Human-readable confidence class derived from evidence quality. |
| Confidence score | Numeric confidence. | Composite score from coverage, agreement, biomass uncertainty, and control readiness. |
| Summary | Plain-language MRV story. | Report summary generated from source snapshot, metrics, biomass, controls, caveats, and forecast evidence. |
| Key findings | Important takeaways. | Metric-derived findings, not free-form invented claims. |
| Caveats | What the report cannot claim. | Guardrails around survival, removals, tree counts, additionality, and source uncertainty. |
| Recommended actions | What to do next. | Field counts, plot calibration, control benchmarking, and data-gap follow-ups. |
| Source snapshot | Data used for the report. | Latest metric rows, biomass row, controls, predictions, and caveats captured at report generation time. |
| Model run metadata | Audit log for report generation. | Provider, task, status, input summary, output, errors, and timestamps in `ai_model_runs`. |

Simple reading:

- The report explains evidence.
- It should not be treated as the source of carbon numbers.
- Its job is to summarize clearly and repeat the caveats.

## 13. Map Frames

Map frames are visual PNG overlays rendered from Earth Engine and stored in Supabase Storage.

| Visible wording | Plain meaning | `i` popup technical detail |
|---|---|---|
| Greenness map | Where vegetation is stronger or weaker. | kNDVI map frame rendered from Earth Engine and stored in Supabase Storage. |
| Canopy density map | Where denser canopy appears. | EVI map frame for denser vegetation patterns. |
| Leaf vigor map | Where leaves may be vigorous or stressed. | NDRE map frame for red-edge leaf-vigor context. |
| Radar structure map | Cloud-safe structure view. | Sentinel-1 VH map frame for radar vegetation-structure context. |
| Public URL | Where the PNG is stored. | Supabase Storage public URL for frontend/report reuse. |
| Bounds | Where to place the image on the map. | Geographic bounding box used by Leaflet overlay alignment. |
| Pixel size | Image dimensions. | Rendered width and height, usually 512 by 512. |
| Legend | How colors map to values. | Palette, minimum, maximum, and color-scale metadata. |

Simple reading:

- Map frames help visually inspect the AOI.
- They support chart interpretation.
- They are not a replacement for field checks.

## 14. Data Quality Fields

These fields are not always headline tiles, but they help decide how much to trust a metric.

| Visible wording | Plain meaning | `i` popup technical detail |
|---|---|---|
| Average | Typical value in the AOI. | Mean of valid pixels inside the AOI. |
| Lowest value | Lowest valid pixel. | Minimum valid pixel value inside the AOI. |
| Highest value | Highest valid pixel. | Maximum valid pixel value inside the AOI. |
| Spread | How uneven the AOI is. | Standard deviation of valid pixel values. |
| Pixel count | Number of usable pixels. | Valid pixel count used in zonal reduction. |
| Image count | Number of usable images. | Observed satellite image count in the period. |
| Expected images | Approximate expected images. | Expected observation count used for completeness scoring. |
| Time coverage | Whether the time series is complete. | Temporal completeness: observed images divided by expected images. |
| Space coverage | Whether the AOI was covered. | Spatial coverage: valid pixels divided by expected pixels. |
| Sensor agreement | Whether sensors tell a similar story. | Agreement between related signals such as optical greenness and radar structure. |
| Control stability | Whether comparison areas are stable. | Counterfactual stability input where matched controls are available. |
| Quality breakdown | Why confidence is high or low. | JSON breakdown of quality components. |
| Overall quality | One combined quality score. | 0-1 quality score used by AI/report confidence and monitoring metadata. |

## 15. Reserved Or Not Yet Claimable

These are important, but should not be shown as completed evidence unless live data exists.

| Visible wording | Plain meaning | `i` popup technical detail |
|---|---|---|
| PM2.5 | Fine particle pollution. | Reserved; not currently populated by a live endpoint. |
| PM10 | Coarse particle pollution. | Reserved; not currently populated by a live endpoint. |
| Tree count | Number of individual trees. | Not built. Satellite data at this scale cannot reliably count young individual trees. |
| Survival rate | How many planted trees lived. | Not available without POP field or plot data. |
| Verified removals | Registry-grade carbon removal. | Not claimed. Requires baseline, inventory, uncertainty, permanence, leakage, and additionality work. |
| Additionality | Proof the project caused the change. | Pending matched-control benchmark and stronger project-vs-control evidence. |
| Full map time slider | Scrubbable historical map frames. | Backend frames exist/are populated first; full React time-slider UI remains future work. |
| Monte Carlo samples | Repeated uncertainty simulations. | Schema-ready concept, but current uncertainty is analytic rather than stored sample runs. |
| External ML forecasts | Chronos, TimesFM, Lag-Llama, LightGBM, MLflow, or DVC. | Phase 2 only after the Supabase-native forecast/backtest layer is stable. |

## 16. Why The Data Matters

| Project need | Data that helps | Simple explanation |
|---|---|---|
| Show where the project is | Sites, coordinates, maps, buffers. | Makes the project inspectable instead of vague. |
| Monitor plant condition | kNDVI, NDVI, EVI, NDRE, MSAVI2, anomalies. | Shows whether vegetation is improving, declining, or seasonal. |
| Avoid weather confusion | Rain, soil moisture, heat, seasonality. | Explains whether vegetation change may be climate-driven. |
| Track risk | Fire alerts, forest loss, bare ground, built-up probability, forecasts. | Flags threats to planting success. |
| Add carbon context | Biomass, roots, carbon stock, CO2e, uncertainty. | Gives standing-stock context without unsupported carbon-credit claims. |
| Improve credibility | Named datasets, cached functions, quality fields, source snapshots. | Makes the system auditable. |
| Prepare for attribution | Matched controls, covariates, match scores. | Creates the foundation for project-vs-control analysis. |
| Explain responsibly | AI MRV summary, caveats, recommended actions. | Helps non-technical users understand the evidence without overclaiming. |

## 17. Stakeholder Summary

This dashboard does four things:

1. Shows POP's reported planting places and activity numbers.
2. Checks those places with independent satellite and environmental data.
3. Estimates standing vegetation condition, biomass stock, carbon context, risk, and forecast signals.
4. Clearly marks what is still not proven, especially survival, additionality, and POP-attributable carbon removals.

For wrkFarm, this is a credibility layer. It shows that public project claims can be turned into measurable areas, checked with independent evidence, cached in Supabase, displayed clearly, and kept inside scientific limits.

For POP, this is a transparency layer. It helps show where the project is, how the land is changing, what risks exist, and what extra field data would be needed for stronger claims.
