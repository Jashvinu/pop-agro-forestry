import { useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { TimeSeriesChart } from "@/components/features/TimeSeriesChart";
import { useAirQuality } from "@/services/api";
import type { AoiContext } from "@/types/aoi";

const GASES: { id: "NO2" | "CO" | "AER_AI"; label: string; color: string; description: string }[] =
  [
    {
      id: "NO2",
      label: "NO₂",
      color: "#dc2626",
      description: "Tropospheric NO₂ column. Strong combustion/traffic signal.",
    },
    {
      id: "CO",
      label: "CO",
      color: "#a16207",
      description: "Carbon monoxide column. Tracks incomplete combustion and biomass burning.",
    },
    {
      id: "AER_AI",
      label: "Aerosol",
      color: "#7c3aed",
      description: "Absorbing aerosol index. Tracks smoke, dust, and soot.",
    },
  ];

export function AirQualityPanel({ aoi }: { aoi: AoiContext }) {
  const [gas, setGas] = useState<(typeof GASES)[number]["id"]>("NO2");
  const active = GASES.find((g) => g.id === gas)!;
  const { data, isLoading, isError, error } = useAirQuality(aoi.ref, gas);

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <CardTitle>Air quality — {active.label}</CardTitle>
            <CardDescription>
              {active.description} Source: Sentinel-5P (Copernicus). 5 km buffer.
            </CardDescription>
          </div>
          <div className="flex gap-1">
            {GASES.map((g) => (
              <Button
                key={g.id}
                size="sm"
                variant={g.id === gas ? "default" : "outline"}
                onClick={() => setGas(g.id)}
              >
                {g.label}
              </Button>
            ))}
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <Skeleton className="h-60" />
        ) : isError || !data ? (
          <div className="py-8 text-sm text-destructive">
            Failed to load: {(error as Error)?.message || "unknown error"}
          </div>
        ) : (
          <TimeSeriesChart
            data={data.series.map((p) => ({ date: p.date, value: p.value }))}
            series={[{ key: "value", label: active.label, color: active.color }]}
            yLabel={data.unit}
            referenceDate={aoi.plantingDate}
          />
        )}
      </CardContent>
    </Card>
  );
}
