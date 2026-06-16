import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { TimeSeriesChart } from "@/components/features/TimeSeriesChart";
import { useSar } from "@/services/api";
import type { AoiContext } from "@/types/aoi";

function radarIndicesFromBackscatter(vvDb: number | null, vhDb: number | null) {
  if (vvDb == null || vhDb == null) {
    return { rvi: null, dprvi: null, crossRatio: null };
  }
  const vv = 10 ** (vvDb / 10);
  const vh = 10 ** (vhDb / 10);
  const crossRatio = vh / Math.max(vv, 1e-8);
  const rvi = (4 * vh) / Math.max(vv + vh, 1e-8);
  const dprvi = Math.min(1, (crossRatio * (crossRatio + 3)) / Math.max((crossRatio + 1) ** 2, 1e-8));
  return { rvi, dprvi, crossRatio };
}

export function SarPanel({ aoi }: { aoi: AoiContext }) {
  const { data, isLoading, isError, error } = useSar(aoi.ref);

  if (isLoading) return <Skeleton className="h-72" />;
  if (isError || !data) {
    return (
      <Card>
        <CardContent className="py-8 text-sm text-destructive">
          Failed to load SAR data: {(error as Error)?.message || "unknown error"}
        </CardContent>
      </Card>
    );
  }

  const merged = data.series.vv.points.map((p, i) => {
    const vh = data.series.vh.points[i]?.value ?? null;
    const derived = radarIndicesFromBackscatter(p.value, vh);
    return {
      date: p.date,
      vv: p.value,
      vh,
      rvi: data.series.rvi?.points[i]?.value ?? derived.rvi,
      dprvi: data.series.dprvi?.points[i]?.value ?? derived.dprvi,
      crossRatio: data.series.crossRatio?.points[i]?.value ?? derived.crossRatio,
      palsar2Hv: data.series.palsar2Hv?.points[i]?.value ?? null,
    };
  });
  const hasPalsar2Hv = merged.some((point) => point.palsar2Hv != null);

  return (
    <div className="stagger space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Sentinel-1 SAR backscatter</CardTitle>
          <CardDescription>
            Monthly mean VV and VH backscatter. These remain useful in cloudy months, but C-band
            structure should be treated as a low-biomass proxy in miombo.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <TimeSeriesChart
            data={merged}
            series={[
              { key: "vv", label: "VV", color: "#0ea5e9" },
              { key: "vh", label: "VH", color: "#16a34a" },
            ]}
            yLabel="dB"
            referenceDate={aoi.plantingDate}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Radar vegetation indices</CardTitle>
          <CardDescription>
            RVI, DpRVI-style dual-pol index, VH/VV cross-ratio, and annual ALOS PALSAR-2 L-band HV
            where available. Missing cached index rows are reconstructed from monthly VV/VH.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <TimeSeriesChart
            data={merged}
            series={[
              { key: "dprvi", label: "DpRVI", color: "#7c3aed" },
              { key: "rvi", label: "RVI", color: "#0f766e", dash: "6 5" },
              { key: "crossRatio", label: "VH/VV", color: "#92400e", dash: "2 4" },
            ]}
            yDomain={[0, "auto"]}
            referenceDate={aoi.plantingDate}
          />
          {hasPalsar2Hv && (
            <div className="mt-6">
              <TimeSeriesChart
                data={merged}
                series={[{ key: "palsar2Hv", label: "PALSAR-2 HV", color: "#1d4ed8" }]}
                yLabel="dB"
                height={160}
              />
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
