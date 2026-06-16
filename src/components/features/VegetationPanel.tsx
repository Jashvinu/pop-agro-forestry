import { CalendarDays, Download, FileText, Info, LineChart as LineChartIcon } from "lucide-react";
import {
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip as RTooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { KpiTile } from "@/components/features/KpiTile";
import { TimeSeriesChart } from "@/components/features/TimeSeriesChart";
import { useVegetation } from "@/services/api";
import type { AoiContext } from "@/types/aoi";

const MONTHS = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];
const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function formatSigned(value: number | null | undefined, digits = 3) {
  if (value == null) return "—";
  return `${value >= 0 ? "+" : ""}${value.toFixed(digits)}`;
}

function formatDateLabel(date: string | null | undefined) {
  if (!date) return "—";
  return new Date(date).toLocaleDateString("en-US", { month: "short", year: "numeric" });
}

export function VegetationPanel({ aoi }: { aoi: AoiContext }) {
  const { data, isLoading, isError, error } = useVegetation(aoi.ref);

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
        <Skeleton className="h-72" />
      </div>
    );
  }
  if (isError || !data) {
    return (
      <Card>
        <CardContent className="py-8 text-sm text-destructive">
          Failed to load vegetation data: {(error as Error)?.message || "unknown error"}
        </CardContent>
      </Card>
    );
  }

  const kndviSeries = data.series.kndvi ?? data.series.ndvi;
  const merged = kndviSeries.points.map((p, i) => ({
    date: p.date,
    kndvi: p.value,
    ndvi: data.series.ndvi.points[i]?.value ?? null,
    evi: data.series.evi.points[i]?.value ?? null,
    ndre: data.series.ndre.points[i]?.value ?? null,
    msavi2: data.series.msavi2?.points[i]?.value ?? null,
    anomaly: data.series.kndviAnomaly?.points[i]?.value ?? null,
  }));
  const kndviPoints = kndviSeries.points.filter(
    (point): point is { date: string; value: number } => point.value != null
  );
  const monthly = MONTHS.map((label, month) => {
    const values = kndviPoints
      .filter((point) => new Date(point.date).getUTCMonth() === month)
      .map((point) => point.value);
    const mean = values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
    return { month: label, mean, full: MONTH_NAMES[month] };
  });
  const sortedMonthly = monthly
    .filter((point): point is { month: string; mean: number; full: string } => point.mean != null)
    .sort((a, b) => a.mean - b.mean);
  const latest = kndviPoints.at(-1);
  const baseline = data.baselineKndvi ?? data.baselineNdvi;
  const current = data.currentKndvi ?? data.currentNdvi;
  const delta = data.deltaKndvi ?? data.delta;

  function downloadCsv() {
    const csv = [
      "date,kndvi,ndvi,evi,ndre,msavi2,kndvi_anomaly",
      ...merged.map((row) => [
        row.date,
        row.kndvi ?? "",
        row.ndvi ?? "",
        row.evi ?? "",
        row.ndre ?? "",
        row.msavi2 ?? "",
        row.anomaly ?? "",
      ].join(",")),
    ].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${aoi.label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-vegetation.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="stagger space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiTile
          label="Old greenness"
          value={baseline != null ? baseline.toFixed(3) : "—"}
          hint="Technical: mean kNDVI in the baseline window. kNDVI is the headline greenness index because it is less saturation-prone than raw NDVI."
        />
        <KpiTile
          label="Current greenness"
          value={current != null ? current.toFixed(3) : "—"}
          hint="Technical: mean kNDVI in the most recent six months of available cached Sentinel-2 data."
        />
        <KpiTile
          label="Greenness change"
          value={delta != null ? (delta >= 0 ? "+" : "") + delta.toFixed(3) : "—"}
          hint="Technical: current kNDVI minus baseline kNDVI. Positive means greener, but attribution still requires matched controls."
          delta={delta != null ? { value: delta, positiveIsGood: true } : undefined}
        />
        <KpiTile
          label="Measured area"
          value={aoi.extentLabel ?? "—"}
          hint="Technical: AOI used for zonal means, either the seeded site buffer or a registered custom polygon."
        />
      </div>
      <div className="grid gap-4 xl:grid-cols-[1fr_320px]">
        <Card className="rounded-sm">
          <CardHeader className="flex-row items-start justify-between gap-4 space-y-0 pb-2">
            <div>
              <CardTitle className="text-sm">Monthly vegetation trends from 2020 onward</CardTitle>
              <div className="mt-2 flex flex-wrap gap-4 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1">
                  <span className="h-0.5 w-6 bg-emerald-700" /> kNDVI
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-0.5 w-6 border-t border-dashed border-slate-600" /> NDVI
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-0.5 w-6 border-t border-dashed border-sky-600" /> EVI
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-0.5 w-6 border-t border-dotted border-amber-700" /> MSAVI2
                </span>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" className="h-8 rounded-sm text-xs">
                <CalendarDays className="h-3.5 w-3.5" />
                Change date range
              </Button>
              <Button variant="outline" size="sm" className="h-8 rounded-sm text-xs" onClick={downloadCsv}>
                <Download className="h-3.5 w-3.5" />
                Download chart
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            <TimeSeriesChart
              data={merged}
              series={[
                { key: "kndvi", label: "kNDVI", color: "#047857" },
                { key: "ndvi", label: "NDVI", color: "#475569", dash: "5 4" },
                { key: "evi", label: "EVI", color: "#0284c7", dash: "6 5" },
                { key: "msavi2", label: "MSAVI2", color: "#a16207", dash: "2 4" },
              ]}
              yDomain={[0, 1]}
              height={300}
              referenceDate={aoi.plantingDate}
              referenceLabel="Planting"
            />
          </CardContent>
        </Card>

        <Card className="rounded-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Seasonality &amp; recent observations</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <ResponsiveContainer width="100%" height={140}>
              <LineChart data={monthly} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
                <XAxis dataKey="month" fontSize={11} stroke="hsl(var(--muted-foreground))" />
                <YAxis domain={[0, 1]} fontSize={11} stroke="hsl(var(--muted-foreground))" />
                <RTooltip
                  contentStyle={{
                    background: "hsl(var(--popover))",
                    border: "1px solid hsl(var(--border))",
                    borderRadius: 4,
                    fontSize: 12,
                  }}
                  labelFormatter={(_, payload) => payload?.[0]?.payload?.full ?? ""}
                  formatter={(value: number | null) => (value == null ? "—" : value.toFixed(3))}
                />
                <Line
                  type="monotone"
                  dataKey="mean"
                  stroke="#334155"
                  strokeWidth={2}
                  dot={{ r: 2.5 }}
                  connectNulls
                  isAnimationActive
                  animationDuration={800}
                  animationEasing="ease-out"
                />
              </LineChart>
            </ResponsiveContainer>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <div className="font-semibold">Peak greenness</div>
                <div className="text-muted-foreground">
                  {sortedMonthly.at(-1)?.full ?? "—"}
                </div>
              </div>
              <div>
                <div className="font-semibold">Typical low</div>
                <div className="text-muted-foreground">{sortedMonthly[0]?.full ?? "—"}</div>
              </div>
              <div>
                <div className="font-semibold">Latest ({formatDateLabel(latest?.date)})</div>
                <div className="text-muted-foreground">
                  {latest?.value == null ? "—" : latest.value.toFixed(3)}
                </div>
              </div>
              <div>
                <div className="font-semibold">Vs. baseline</div>
                <div className="text-muted-foreground">{formatSigned(delta)}</div>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {data.series.kndviAnomaly && (
        <Card className="rounded-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Phenology-adjusted kNDVI anomaly</CardTitle>
          </CardHeader>
          <CardContent>
            <TimeSeriesChart
              data={merged}
              series={[{ key: "anomaly", label: "kNDVI anomaly", color: "#7c2d12" }]}
              yDomain={["auto", "auto"]}
              height={180}
              referenceDate={aoi.plantingDate}
            />
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 border bg-card p-4 md:grid-cols-[1fr_auto]">
        <div className="flex gap-3 text-sm">
          <Info className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" />
          <div>
            <div className="font-semibold">About this tab</div>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              Tracks canopy condition with kNDVI as the headline index, raw NDVI retained for
              continuity, and MSAVI2 for sparse young plantings. Phenology anomalies compare each
              month against the same calendar month in the baseline window; attribution still needs
              matched control plots.
            </p>
            {data.baselineMethod && (
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                {data.baselineMethod}
              </p>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" className="h-9 rounded-sm">
            <FileText className="h-4 w-4" />
            Method note
          </Button>
          <Button variant="outline" size="sm" className="h-9 rounded-sm" onClick={downloadCsv}>
            <Download className="h-4 w-4" />
            Download data (CSV)
          </Button>
          <LineChartIcon className="hidden h-4 w-4 text-muted-foreground md:block" />
        </div>
      </div>
    </div>
  );
}
