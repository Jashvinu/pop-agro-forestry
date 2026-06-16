import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { KpiTile } from "@/components/features/KpiTile";
import { useBiomass } from "@/services/api";
import type { AoiContext } from "@/types/aoi";

function formatNumber(value: number | null | undefined, digits = 0) {
  if (value == null || !Number.isFinite(value)) return "—";
  return value.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function formatRange(
  min: number | null | undefined,
  max: number | null | undefined,
  digits = 0,
  fallback?: number | null
) {
  if (min != null && max != null && Number.isFinite(min) && Number.isFinite(max)) {
    if (Math.abs(max - min) < 10 ** -digits) return formatNumber(min, digits);
    return `${formatNumber(min, digits)}-${formatNumber(max, digits)}`;
  }
  return formatNumber(fallback, digits);
}

export function BiomassPanel({ aoi }: { aoi: AoiContext }) {
  const { data, isLoading, isError, error } = useBiomass(aoi.ref);

  if (isLoading) {
    return (
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-24" />
        ))}
      </div>
    );
  }
  if (isError || !data) {
    return (
      <Card>
        <CardContent className="py-8 text-sm text-destructive">
          Failed to load biomass: {(error as Error)?.message || "unknown error"}
        </CardContent>
      </Card>
    );
  }

  const co2eInterval =
    data.co2eLo95 != null && data.co2eHi95 != null
      ? `${data.co2eLo95.toFixed(0)}-${data.co2eHi95.toFixed(0)}`
      : "—";
  const agbInterval =
    data.agbLo95MgPerHa != null && data.agbHi95MgPerHa != null
      ? `${data.agbLo95MgPerHa.toFixed(1)}-${data.agbHi95MgPerHa.toFixed(1)}`
      : "—";
  const rootShootValue = formatRange(
    data.rootShootRatioMin,
    data.rootShootRatioMax,
    2,
    data.rootShootRatio
  );
  const belowGroundValue = formatRange(
    data.belowgroundBiomassMgMin,
    data.belowgroundBiomassMgMax,
    0,
    data.belowgroundBiomassMg
  );
  const totalBiomassValue = formatRange(
    data.totalBiomassMgMin,
    data.totalBiomassMgMax,
    0,
    data.totalBiomassMg ?? data.totalAgbMg
  );
  const co2eWithRootsValue = formatRange(data.tCO2eMin, data.tCO2eMax, 0, data.tCO2e);
  const aboveGroundCo2e = data.aboveGroundCo2eT ?? data.totalAgbMg * (data.carbonFraction ?? 0.47) * 3.67;
  const mrvTier =
    data.mrvTierLabel ?? data.ipccTier?.replace("_", " ").toUpperCase() ?? "—";

  return (
    <div className="stagger space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiTile
          label="Plant mass above ground"
          value={data.agbMgPerHa.toFixed(1)}
          unit="Mg/ha"
          hint={`Technical: above-ground biomass density in Mg/ha. Source: ${data.source}.`}
        />
        <KpiTile
          label="Measured area"
          value={data.bufferHectares.toFixed(2)}
          unit="ha"
          hint="Technical: selected AOI area in hectares, used to convert per-hectare biomass into total biomass."
        />
        <KpiTile
          label="Total above-ground mass"
          value={formatNumber(data.totalAgbMg, 0)}
          unit="Mg"
          hint="Technical: above-ground biomass density multiplied by AOI hectares."
        />
        <KpiTile
          label="Carbon above ground"
          value={formatNumber(aboveGroundCo2e, 0)}
          unit="tCO₂e"
          hint="Technical: above-ground biomass times carbon fraction 0.47 times 3.67 to express carbon as CO2e."
        />
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiTile
          label="Root mass"
          value={belowGroundValue}
          unit="Mg"
          hint="Technical: below-ground biomass inferred from the screening root:shoot ratio, not directly measured by satellite."
        />
        <KpiTile
          label="Root estimate ratio"
          value={rootShootValue}
          hint="Technical: root:shoot ratio. Delhi uses an urban-tree screening range; miombo sites use the project regrowth default pending plot calibration."
        />
        <KpiTile
          label="Total plant mass"
          value={totalBiomassValue}
          unit="Mg"
          hint="Technical: above-ground biomass plus inferred below-ground biomass."
        />
        <KpiTile
          label="Carbon incl. roots"
          value={co2eWithRootsValue}
          unit="tCO₂e"
          hint="Technical: total biomass including roots times carbon fraction 0.47 times 3.67."
        />
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiTile
          label="Plant mass range"
          value={agbInterval}
          unit="Mg/ha"
          hint="Technical: AGB 95% interval in Mg/ha. Only shown when GEDI or model uncertainty is available."
        />
        <KpiTile
          label="Carbon range"
          value={co2eInterval}
          unit="t"
          hint="Technical: CO2e 95% interval from available AGB uncertainty; separate from the root:shoot screening range."
        />
        <KpiTile
          label="Evidence level"
          value={mrvTier}
          hint="Technical: MRV tier. Tier 1 is satellite-only screening; Tier 2/3 require local calibration or plot data."
        />
        <KpiTile
          label="Carbon conversion"
          value={data.carbonFraction != null ? data.carbonFraction.toFixed(2) : "—"}
          hint="Technical: dry biomass carbon fraction used for screening conversion, currently the IPCC default 0.47."
        />
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Method</CardTitle>
          <CardDescription>{data.methodNote || "No biomass estimate available."}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-xs text-muted-foreground">
          {data.estimateScope && <p>{data.estimateScope}</p>}
          <p>
            Caveat: these are standing biomass estimates, not removals caused by the POP
            intervention. Additionality requires project-vs-control benchmarking, and young trees
            below satellite detectability still need ground or drone census.
          </p>
          {data.uncertaintyNote && <p>{data.uncertaintyNote}</p>}
        </CardContent>
      </Card>
    </div>
  );
}
