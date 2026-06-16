import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  ReferenceLine,
} from "recharts";

export interface SeriesDef {
  key: string;
  label: string;
  color: string;
  dash?: string;
}

export interface TimeSeriesChartProps {
  data: Record<string, number | string | null>[];
  series: SeriesDef[];
  yDomain?: [number | "auto", number | "auto"];
  yLabel?: string;
  height?: number;
  referenceDate?: string;
  referenceLabel?: string;
}

const formatMonth = (s: string) => {
  const d = new Date(s);
  return d.toLocaleDateString("en-US", { month: "short", year: "2-digit" });
};

export function TimeSeriesChart({
  data,
  series,
  yDomain = ["auto", "auto"],
  yLabel,
  height = 240,
  referenceDate,
  referenceLabel,
}: TimeSeriesChartProps) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ top: 12, right: 24, left: 0, bottom: 4 }}>
        <CartesianGrid stroke="hsl(var(--border))" strokeDasharray="3 3" vertical={false} />
        <XAxis
          dataKey="date"
          tickFormatter={formatMonth}
          stroke="hsl(var(--muted-foreground))"
          fontSize={11}
          interval="preserveStartEnd"
        />
        <YAxis
          domain={yDomain}
          stroke="hsl(var(--muted-foreground))"
          fontSize={11}
          label={
            yLabel
              ? { value: yLabel, angle: -90, position: "insideLeft", fontSize: 11 }
              : undefined
          }
        />
        <Tooltip
          contentStyle={{
            background: "hsl(var(--popover))",
            border: "1px solid hsl(var(--border))",
            borderRadius: 6,
            fontSize: 12,
          }}
          labelFormatter={(l: string) => formatMonth(l)}
          formatter={(v: number | null) =>
            v == null ? "—" : Number(v).toFixed(3)
          }
        />
        {referenceDate && (
          <ReferenceLine
            x={referenceDate}
            stroke="hsl(var(--warning))"
            strokeDasharray="4 4"
            label={{
              value: referenceLabel ?? "Planting",
              position: "top",
              fontSize: 10,
              fill: "hsl(var(--warning))",
            }}
          />
        )}
        {series.map((s, index) => (
          <Line
            key={s.key}
            type="monotone"
            dataKey={s.key}
            name={s.label}
            stroke={s.color}
            strokeDasharray={s.dash}
            strokeWidth={2}
            dot={data.filter((row) => row[s.key] != null).length === 1 ? { r: 3 } : false}
            connectNulls
            isAnimationActive
            animationBegin={index * 140}
            animationDuration={900}
            animationEasing="ease-out"
          />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}
