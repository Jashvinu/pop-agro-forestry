import { AlertTriangle, Activity, Gauge, ShieldCheck, TrendingUp } from "lucide-react";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip as RTooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { KpiTile } from "@/components/features/KpiTile";
import { usePredictions } from "@/services/api";
import type { AoiContext } from "@/types/aoi";
import type { PredictionForecastPoint } from "@/types/metrics";

const RISK_RANK: Record<PredictionForecastPoint["riskLabel"], number> = {
  unavailable: 0,
  low: 1,
  moderate: 2,
  high: 3,
};

function formatMonth(date: string | null | undefined) {
  if (!date) return "—";
  return new Date(date).toLocaleDateString("en-US", { month: "short", year: "numeric" });
}

function formatNumber(value: number | null | undefined, digits = 3) {
  if (value == null || !Number.isFinite(value)) return "—";
  return value.toFixed(digits);
}

function formatPercent(value: number | null | undefined) {
  if (value == null || !Number.isFinite(value)) return "—";
  return `${Math.round(value * 100)}%`;
}

function modelLabel(value: string | null | undefined) {
  if (value === "trend_adjusted") return "Trend-adjusted";
  if (value === "seasonal_naive") return "Seasonal naive";
  return "Unavailable";
}

function statusLabel(value: string | null | undefined) {
  if (value === "succeeded") return "Promoted";
  if (value === "unpromoted") return "Unpromoted";
  if (value === "unavailable") return "Unavailable";
  return value ?? "—";
}

export function PredictiveMrvPanel({ aoi }: { aoi: AoiContext }) {
  const { data, isLoading, isError, error } = usePredictions(aoi.ref);

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <Skeleton key={index} className="h-24" />
          ))}
        </div>
        <Skeleton className="h-80" />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <Card>
        <CardContent className="py-8 text-sm text-destructive">
          Failed to load prediction data: {(error as Error)?.message || "unknown error"}
        </CardContent>
      </Card>
    );
  }

  const measured = data.measured
    .filter((point): point is { date: string; value: number; quality: number | null } => point.value != null)
    .slice(-30);
  const latestMeasured = measured.at(-1);
  const forecastsByDate = new Map(data.forecasts.map((point) => [point.date, point]));
  const chartData = [
    ...measured.map((point) => ({
      date: point.date,
      measured: point.value,
      forecast: null,
      expected: null,
      interval: null,
    })),
    ...data.forecasts.map((point) => ({
      date: point.date,
      measured: null,
      forecast: point.forecastValue,
      expected: point.expectedValue,
      interval:
        point.lower95 != null && point.upper95 != null
          ? [point.lower95, point.upper95]
          : null,
    })),
  ];
  if (latestMeasured && data.forecasts.length) {
    chartData.splice(measured.length, 0, {
      date: latestMeasured.date,
      measured: latestMeasured.value,
      forecast: latestMeasured.value,
      expected: latestMeasured.value,
      interval: null,
    });
  }

  const primaryForecast = data.forecasts.find((point) => point.horizonMonths === 1) ?? data.forecasts[0];
  const horizonForecast = data.forecasts.find((point) => point.horizonMonths === 3) ?? primaryForecast;
  const highestRisk = data.forecasts.reduce<PredictionForecastPoint | null>((best, point) => {
    if (!best || RISK_RANK[point.riskLabel] > RISK_RANK[best.riskLabel]) return point;
    return best;
  }, null);
  const selectedBacktest =
    data.backtests.find((row) => row.promoted) ??
    data.backtests.find((row) => row.modelName === data.selectedModel && row.horizonMonths === 1) ??
    data.backtests[0];
  const monitoringReasons = data.monitoring?.unavailableReasons ?? [];
  const reasons = Array.from(new Set([...data.unavailableReasons, ...monitoringReasons].filter(Boolean)));

  return (
    <div className="stagger space-y-4">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiTile
          label="Forecast status"
          value={statusLabel(data.status)}
          hint="Technical: promoted only when the trend-adjusted model beats seasonal naive in rolling-origin backtests."
        />
        <KpiTile
          label="1-month greenness"
          value={formatNumber(primaryForecast?.forecastValue)}
          hint="Technical: one-month forecast for the headline kNDVI greenness target."
        />
        <KpiTile
          label="3-month risk"
          value={highestRisk ? highestRisk.riskLabel : "Unavailable"}
          hint="Technical: risk label from the highest-risk forecast horizon; unavailable when the forecast is not promoted for operational use."
        />
        <KpiTile
          label="Test error"
          value={formatNumber(selectedBacktest?.mae)}
          hint="Technical: rolling-origin mean absolute error for the selected or nearest available validation row."
        />
      </div>

      {reasons.length > 0 && (
        <div className="flex items-start gap-2 rounded-sm border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          <div className="space-y-1">
            {reasons.map((reason) => (
              <div key={reason}>{reason}</div>
            ))}
          </div>
        </div>
      )}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Card className="rounded-sm">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm">
              <TrendingUp className="h-4 w-4" />
              Greenness forecast with validation band
            </CardTitle>
            <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <span className="h-0.5 w-6 bg-emerald-700" /> measured
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-0.5 w-6 bg-sky-700" /> forecast
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-0.5 w-6 border-t border-dashed border-slate-500" /> seasonal expectation
              </span>
            </div>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={320}>
              <ComposedChart data={chartData} margin={{ top: 12, right: 24, left: 0, bottom: 4 }}>
                <CartesianGrid stroke="hsl(var(--border))" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="date"
                  tickFormatter={formatMonth}
                  stroke="hsl(var(--muted-foreground))"
                  fontSize={11}
                  interval="preserveStartEnd"
                />
                <YAxis domain={[0, 1]} stroke="hsl(var(--muted-foreground))" fontSize={11} />
                <RTooltip
                  contentStyle={{
                    background: "hsl(var(--popover))",
                    border: "1px solid hsl(var(--border))",
                    borderRadius: 6,
                    fontSize: 12,
                  }}
                  labelFormatter={(label: string) => formatMonth(label)}
                  formatter={(value: number | [number, number] | null, name: string) => {
                    if (Array.isArray(value)) return [`${value[0].toFixed(3)}-${value[1].toFixed(3)}`, "95% interval"];
                    return [value == null ? "—" : value.toFixed(3), name];
                  }}
                  afterBody={(items) => {
                    const forecast = forecastsByDate.get(String(items[0]?.payload?.date));
                    return forecast?.riskReason ? [forecast.riskReason] : [];
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="interval"
                  name="95% interval"
                  fill="#0ea5e9"
                  fillOpacity={0.14}
                  stroke="transparent"
                  connectNulls
                  isAnimationActive={false}
                />
                <Line type="monotone" dataKey="measured" name="Measured kNDVI" stroke="#047857" strokeWidth={2} dot={false} connectNulls />
                <Line type="monotone" dataKey="forecast" name="Forecast kNDVI" stroke="#0369a1" strokeWidth={2.5} dot={{ r: 3 }} connectNulls />
                <Line
                  type="monotone"
                  dataKey="expected"
                  name="Seasonal expectation"
                  stroke="#64748b"
                  strokeDasharray="5 4"
                  strokeWidth={1.8}
                  dot={false}
                  connectNulls
                />
              </ComposedChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card className="rounded-sm">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-sm">
                <Gauge className="h-4 w-4" />
                Validation
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="grid grid-cols-[130px_1fr] gap-y-2">
                <span className="font-semibold text-muted-foreground">Selected model</span>
                <span>{modelLabel(data.selectedModel)}</span>
                <span className="font-semibold text-muted-foreground">Latest input</span>
                <span>{formatMonth(data.latestInputMonth)}</span>
                <span className="font-semibold text-muted-foreground">Input points</span>
                <span>{data.monitoring?.inputPoints ?? measured.length}</span>
                <span className="font-semibold text-muted-foreground">Interval coverage</span>
                <span>{formatPercent(selectedBacktest?.intervalCoverage)}</span>
                <span className="font-semibold text-muted-foreground">Data quality</span>
                <span>{formatPercent(data.monitoring?.qualityScore)}</span>
              </div>
            </CardContent>
          </Card>

          <Card className="rounded-sm">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-sm">
                <Activity className="h-4 w-4" />
                Horizon checks
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {data.forecasts.map((point) => (
                <div key={`${point.date}-${point.horizonMonths}`} className="grid grid-cols-[64px_1fr_72px] gap-2 border-b py-2 last:border-b-0">
                  <span className="font-semibold">{point.horizonMonths * 30}d</span>
                  <span>{formatNumber(point.anomalyValue)} anomaly</span>
                  <span className="text-right capitalize">{point.riskLabel}</span>
                </div>
              ))}
              {!data.forecasts.length && (
                <div className="rounded-sm border border-dashed bg-muted/10 p-3 text-muted-foreground">
                  Prediction rows are not available yet.
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="rounded-sm">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-sm">
                <ShieldCheck className="h-4 w-4" />
                Claim boundary
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs leading-relaxed text-muted-foreground">
              {data.guardrails.map((guardrail) => (
                <p key={guardrail}>{guardrail}</p>
              ))}
              {horizonForecast?.riskReason && <p>{horizonForecast.riskReason}</p>}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
