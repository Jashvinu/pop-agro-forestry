import { ReactNode } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { InfoPopup } from "@/components/ui/info-popup";

export interface KpiTileProps {
  label: string;
  value: ReactNode;
  unit?: string;
  delta?: { value: number; unit?: string; positiveIsGood?: boolean };
  hint?: ReactNode;
  className?: string;
}

export function KpiTile({ label, value, unit, delta, hint, className }: KpiTileProps) {
  const positiveIsGood = delta?.positiveIsGood ?? true;
  const isGood = delta ? (delta.value >= 0) === positiveIsGood : true;

  return (
    <Card className={cn("lift h-full bg-card/95", className)}>
      <CardContent className="p-5 space-y-1">
        <div className="flex items-center gap-1.5 text-xs uppercase tracking-wide text-muted-foreground">
          {label}
          {hint && (
            <InfoPopup label={label}>{hint}</InfoPopup>
          )}
        </div>
        <div className="flex items-baseline gap-1">
          <span className="text-2xl font-semibold tracking-tight text-[hsl(var(--earth))]">
            {value}
          </span>
          {unit && <span className="text-sm text-muted-foreground">{unit}</span>}
        </div>
        {delta && (
          <div
            className={cn(
              "text-xs font-medium",
              isGood ? "text-success" : "text-destructive"
            )}
          >
            {delta.value >= 0 ? "+" : ""}
            {delta.value.toFixed(2)}
            {delta.unit ? ` ${delta.unit}` : ""}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
