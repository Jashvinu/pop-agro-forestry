import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { TimeSeriesChart } from "@/components/features/TimeSeriesChart";
import { KpiTile } from "@/components/features/KpiTile";
import { useClimate } from "@/services/api";
import type { AoiContext } from "@/types/aoi";
import {
  BarChart,
  Bar,
  ResponsiveContainer,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RTooltip,
} from "recharts";

export function ClimatePanel({ aoi }: { aoi: AoiContext }) {
  const { data, isLoading, isError, error } = useClimate(aoi.ref);

  if (isLoading)
    return (
      <div className="space-y-4">
        <Skeleton className="h-60" />
        <Skeleton className="h-60" />
      </div>
    );
  if (isError || !data) {
    return (
      <Card>
        <CardContent className="py-8 text-sm text-destructive">
          Failed to load climate: {(error as Error)?.message || "unknown error"}
        </CardContent>
      </Card>
    );
  }

  const rainData = data.rainfall.points.map((p) => ({ date: p.date, value: p.value }));
  const lstData = data.lst.points.map((p, i) => ({
    date: p.date,
    lst: p.value,
    landsat: data.landsatLst?.points[i]?.value ?? null,
    era5: data.era5Temp.points[i]?.value ?? null,
  }));
  const smData = data.soilMoisture.points.map((p) => ({ date: p.date, value: p.value }));

  const totalFires = data.fires.reduce((s, f) => s + f.count, 0);
  const last12 = rainData.slice(-12).map((p) => p.value).filter((v): v is number => v != null);
  const recentAnnualRain = last12.reduce((s, v) => s + v, 0);
  const recentLandsatLst = [...(data.landsatLst?.points ?? [])]
    .reverse()
    .find((point) => point.value != null)?.value;

  return (
    <div className="stagger space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiTile
          label="Recent rain"
          value={recentAnnualRain.toFixed(0)}
          unit="mm"
          hint="Technical: sum of monthly CHIRPS precipitation over the last 12 months in the 5 km climate buffer."
        />
        <KpiTile
          label="Nearby fire alerts"
          value={totalFires}
          hint="Technical: VIIRS 375 m active-fire detections within 5 km, summed across available years."
        />
        <KpiTile
          label="Latest land heat"
          value={recentLandsatLst == null ? "—" : recentLandsatLst.toFixed(1)}
          unit="°C"
          hint="Technical: latest Landsat 8/9 Level-2 land-surface temperature, useful for finer urban heat context than MODIS."
        />
        <KpiTile
          label="Climate area"
          value="5 km"
          hint="Technical: climate and air-quality datasets use a wider 5 km AOI buffer to match coarse native pixel sizes."
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Rainfall — CHIRPS monthly</CardTitle>
          <CardDescription>mm per month, 5 km buffer.</CardDescription>
        </CardHeader>
        <CardContent>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={rainData} margin={{ top: 12, right: 24, left: 0, bottom: 4 }}>
              <CartesianGrid
                stroke="hsl(var(--border))"
                strokeDasharray="3 3"
                vertical={false}
              />
              <XAxis
                dataKey="date"
                stroke="hsl(var(--muted-foreground))"
                fontSize={11}
                tickFormatter={(d: string) =>
                  new Date(d).toLocaleDateString("en-US", { month: "short", year: "2-digit" })
                }
                interval="preserveStartEnd"
              />
              <YAxis stroke="hsl(var(--muted-foreground))" fontSize={11} />
              <RTooltip
                contentStyle={{
                  background: "hsl(var(--popover))",
                  border: "1px solid hsl(var(--border))",
                  borderRadius: 6,
                  fontSize: 12,
                }}
                formatter={(v: number) => (v == null ? "—" : `${Number(v).toFixed(0)} mm`)}
              />
              <Bar
                dataKey="value"
                fill="#0ea5e9"
                radius={[2, 2, 0, 0]}
                isAnimationActive
                animationDuration={800}
                animationEasing="ease-out"
              />
            </BarChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Temperature</CardTitle>
          <CardDescription>
            MODIS land-surface temperature, Landsat 8/9 LST, and ERA5-Land 2 m air temperature.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <TimeSeriesChart
            data={lstData}
            series={[
              { key: "lst", label: "MODIS LST", color: "#dc2626" },
              { key: "landsat", label: "Landsat LST", color: "#7c2d12", dash: "5 4" },
              { key: "era5", label: "ERA5 2 m T", color: "#f59e0b" },
            ]}
            yLabel="°C"
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Soil moisture</CardTitle>
          <CardDescription>ERA5-Land volumetric soil water, 0–7 cm.</CardDescription>
        </CardHeader>
        <CardContent>
          <TimeSeriesChart
            data={smData}
            series={[{ key: "value", label: "Soil moisture", color: "#3b82f6" }]}
            yLabel="m³/m³"
          />
        </CardContent>
      </Card>
    </div>
  );
}
