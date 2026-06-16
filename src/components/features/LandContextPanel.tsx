import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { KpiTile } from "@/components/features/KpiTile";
import { useLandContext } from "@/services/api";
import type { AoiContext } from "@/types/aoi";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip as RTooltip,
  XAxis,
  YAxis,
} from "recharts";

function num(value: unknown): number | null {
  if (value == null) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function LandContextPanel({ aoi }: { aoi: AoiContext }) {
  const { data, isLoading, isError, error } = useLandContext(aoi.ref);

  if (isLoading) return <Skeleton className="h-72" />;
  if (isError || !data) {
    return (
      <Card>
        <CardContent className="py-8 text-sm text-destructive">
          Failed to load land context: {(error as Error)?.message || "unknown error"}
        </CardContent>
      </Card>
    );
  }

  const top = data.worldCover.slice(0, 6);
  const primaryChm = data.canopyHeight?.find((row) => row.source === "Lang_2023") ?? data.canopyHeight?.[0];
  const treeProbability = num(data.covariates?.dynamicWorld?.tree_probability);
  const hlsKndvi = num(data.covariates?.hls?.kndvi);
  const selectedControls = data.matchedControls?.filter((control) => control.selected) ?? [];

  return (
    <div className="stagger space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
        <KpiTile
          label="Main land type"
          value={top[0]?.label ?? "—"}
          hint={`Technical: dominant ESA WorldCover v200 class. ${top[0]?.percent.toFixed(1)}% of the selected area in the 2021 product.`}
        />
        <KpiTile
          label="Nearby forest loss"
          value={data.forestLoss.totalHa.toFixed(1)}
          unit="ha"
          hint="Technical: Hansen Global Forest Change v1.11 loss year 2020-2023 summed within a 5 km buffer."
        />
        <KpiTile
          label="2020 dry greenness"
          value={data.baselineKndvi2020 != null ? data.baselineKndvi2020.toFixed(3) : "—"}
          hint="Technical: static dry-season 2020 kNDVI context. Trend attribution uses phenology-aware monthly anomalies."
        />
        <KpiTile
          label="Tree height baseline"
          value={primaryChm?.meanHeightM != null ? primaryChm.meanHeightM.toFixed(1) : "—"}
          unit="m"
          hint="Technical: static global canopy-height model baseline, not near-real-time tree growth."
        />
        <KpiTile
          label="Tree likelihood"
          value={treeProbability == null ? "—" : treeProbability.toFixed(2)}
          hint="Technical: recent Dynamic World tree probability used with crop and bare-ground probabilities for context matching."
        />
        <KpiTile
          label="Comparison areas"
          value={selectedControls.length || "—"}
          hint="Technical: selected matched-control candidates for future project-vs-control benchmark construction."
        />
      </div>

      {data.covariates && (
        <Card>
          <CardHeader>
            <CardTitle>Free covariate stack for control matching</CardTitle>
            <CardDescription>
              Dynamic World, HLS, Landsat LST, NASADEM terrain, and distance features.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-3 text-xs md:grid-cols-4">
              <div className="rounded-sm border bg-muted/10 p-3">
                <div className="font-semibold">Dynamic World</div>
                <div className="mt-2 grid grid-cols-[1fr_auto] gap-y-1">
                  <span className="text-muted-foreground">Trees</span>
                  <strong>{treeProbability == null ? "—" : treeProbability.toFixed(2)}</strong>
                  <span className="text-muted-foreground">Crops</span>
                  <strong>{num(data.covariates.dynamicWorld.crop_probability)?.toFixed(2) ?? "—"}</strong>
                  <span className="text-muted-foreground">Bare</span>
                  <strong>{num(data.covariates.dynamicWorld.bare_probability)?.toFixed(2) ?? "—"}</strong>
                </div>
              </div>
              <div className="rounded-sm border bg-muted/10 p-3">
                <div className="font-semibold">HLS</div>
                <div className="mt-2 grid grid-cols-[1fr_auto] gap-y-1">
                  <span className="text-muted-foreground">kNDVI</span>
                  <strong>{hlsKndvi == null ? "—" : hlsKndvi.toFixed(3)}</strong>
                  <span className="text-muted-foreground">NDMI</span>
                  <strong>{num(data.covariates.hls.ndmi)?.toFixed(3) ?? "—"}</strong>
                  <span className="text-muted-foreground">NBR</span>
                  <strong>{num(data.covariates.hls.nbr)?.toFixed(3) ?? "—"}</strong>
                </div>
              </div>
              <div className="rounded-sm border bg-muted/10 p-3">
                <div className="font-semibold">Terrain</div>
                <div className="mt-2 grid grid-cols-[1fr_auto] gap-y-1">
                  <span className="text-muted-foreground">Elevation</span>
                  <strong>{num(data.covariates.terrain.mean_elevation_m)?.toFixed(0) ?? "—"} m</strong>
                  <span className="text-muted-foreground">Slope</span>
                  <strong>{num(data.covariates.terrain.mean_slope_deg)?.toFixed(1) ?? "—"}°</strong>
                </div>
              </div>
              <div className="rounded-sm border bg-muted/10 p-3">
                <div className="font-semibold">Landsat</div>
                <div className="mt-2 grid grid-cols-[1fr_auto] gap-y-1">
                  <span className="text-muted-foreground">Surface temp</span>
                  <strong>{num(data.covariates.landsat.surface_temp_c)?.toFixed(1) ?? "—"} °C</strong>
                  <span className="text-muted-foreground">Clear obs.</span>
                  <strong>{num(data.covariates.landsat.clear_observation_count)?.toFixed(0) ?? "—"}</strong>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {!!selectedControls.length && (
        <Card>
          <CardHeader>
            <CardTitle>Selected matched-control candidates</CardTitle>
            <CardDescription>Nearest ecological matches generated outside the project AOI.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-2 text-xs md:grid-cols-2 xl:grid-cols-4">
              {selectedControls.slice(0, 8).map((control) => (
                <div key={control.candidateKey} className="rounded-sm border bg-muted/10 p-3">
                  <div className="font-semibold">{control.candidateKey}</div>
                  <div className="mt-2 grid grid-cols-[1fr_auto] gap-y-1">
                    <span className="text-muted-foreground">Match score</span>
                    <strong>{control.matchScore == null ? "—" : control.matchScore.toFixed(2)}</strong>
                    <span className="text-muted-foreground">Distance</span>
                    <strong>{control.distanceKm == null ? "—" : `${control.distanceKm.toFixed(0)} km`}</strong>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {!!data.canopyHeight?.length && (
        <Card>
          <CardHeader>
            <CardTitle>Static canopy-height anchors</CardTitle>
            <CardDescription>
              Global CHM products are used as structural context and baseline layers, not direct
              monthly monitoring.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-3 md:grid-cols-2">
              {data.canopyHeight.map((row) => (
                <div key={`${row.source}-${row.date}`} className="rounded-sm border bg-muted/10 p-3 text-xs">
                  <div className="font-semibold">
                    {row.source.replaceAll("_", " ")}
                  </div>
                  <div className="mt-2 grid grid-cols-[1fr_auto] gap-y-1">
                    <span className="text-muted-foreground">Mean height</span>
                    <strong>{row.meanHeightM == null ? "—" : `${row.meanHeightM.toFixed(2)} m`}</strong>
                    <span className="text-muted-foreground">P90 height</span>
                    <strong>{row.p90HeightM == null ? "—" : `${row.p90HeightM.toFixed(2)} m`}</strong>
                    <span className="text-muted-foreground">Area above 3 m</span>
                    <strong>{row.areaAbove3mHa == null ? "—" : `${row.areaAbove3mHa.toFixed(2)} ha`}</strong>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Land cover within buffer</CardTitle>
          <CardDescription>ESA WorldCover v200 (2021), 10 m.</CardDescription>
        </CardHeader>
        <CardContent>
          <ResponsiveContainer width="100%" height={Math.max(180, top.length * 36)}>
            <BarChart
              layout="vertical"
              data={top}
              margin={{ top: 8, right: 24, left: 80, bottom: 4 }}
            >
              <CartesianGrid stroke="hsl(var(--border))" strokeDasharray="3 3" horizontal={false} />
              <XAxis
                type="number"
                stroke="hsl(var(--muted-foreground))"
                fontSize={11}
                domain={[0, 100]}
                tickFormatter={(v: number) => `${v}%`}
              />
              <YAxis
                type="category"
                dataKey="label"
                stroke="hsl(var(--muted-foreground))"
                fontSize={11}
                width={80}
              />
              <RTooltip
                contentStyle={{
                  background: "hsl(var(--popover))",
                  border: "1px solid hsl(var(--border))",
                  borderRadius: 6,
                  fontSize: 12,
                }}
                formatter={(v: number) => `${Number(v).toFixed(1)}%`}
              />
              <Bar
                dataKey="percent"
                radius={[0, 2, 2, 0]}
                isAnimationActive
                animationDuration={800}
                animationEasing="ease-out"
              >
                {top.map((c) => (
                  <Cell key={c.code} fill={c.color} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Hansen forest loss by year (5 km)</CardTitle>
          <CardDescription>Hectares of canopy loss in the 5 km ring per year.</CardDescription>
        </CardHeader>
        <CardContent>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={data.forestLoss.byYear} margin={{ top: 12, right: 24, left: 0, bottom: 4 }}>
              <CartesianGrid stroke="hsl(var(--border))" strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="year" stroke="hsl(var(--muted-foreground))" fontSize={11} />
              <YAxis
                stroke="hsl(var(--muted-foreground))"
                fontSize={11}
                tickFormatter={(v: number) => `${v.toFixed(0)}`}
              />
              <RTooltip
                contentStyle={{
                  background: "hsl(var(--popover))",
                  border: "1px solid hsl(var(--border))",
                  borderRadius: 6,
                  fontSize: 12,
                }}
                formatter={(v: number) => `${Number(v).toFixed(1)} ha`}
              />
              <Bar
                dataKey="areaHa"
                fill="#dc2626"
                radius={[2, 2, 0, 0]}
                isAnimationActive
                animationDuration={800}
                animationEasing="ease-out"
              />
            </BarChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>
    </div>
  );
}
