import { KpiTile } from "@/components/features/KpiTile";
import { SITES } from "@/data/sites";
import { useOverviewSummary } from "@/services/api";

export function AggregateKpis() {
  const { data, isLoading, isError } = useOverviewSummary();
  const totals = data?.totals;

  return (
    <div className="stagger grid grid-cols-2 lg:grid-cols-4 gap-4">
      <KpiTile
        label="Land watched"
        value={isLoading ? "…" : totals ? totals.bufferHectares.toFixed(1) : "—"}
        unit="ha"
        hint="Technical: sum of monitored AOI buffer hectares across the six public site rows."
      />
      <KpiTile
        label="Standing carbon"
        value={isLoading ? "…" : totals ? totals.co2eTonnes.toFixed(0) : "—"}
        unit="tCO₂e"
        hint="Technical: biomass-derived standing stock converted with carbon fraction and root:shoot assumptions. This is not POP-attributable CO₂ removal."
      />
      <KpiTile
        label="Greenness change"
        value={
          isLoading
            ? "…"
            : totals?.meanGreennessDelta != null
              ? (totals.meanGreennessDelta >= 0 ? "+" : "") +
                totals.meanGreennessDelta.toFixed(3)
              : "—"
        }
        delta={
          totals?.meanGreennessDelta != null
            ? { value: totals.meanGreennessDelta, positiveIsGood: true }
            : undefined
        }
        hint="Technical: mean of per-site kNDVI deltas, computed as recent six-month mean minus baseline mean."
      />
      <KpiTile
        label="Sites with data"
        value={isLoading ? "…" : isError || !totals ? "—" : `${totals.dataReadyCount}/${SITES.length}`}
        hint="Technical: count of the six seeded AOIs with cached Supabase metric/context responses ready for display."
      />
    </div>
  );
}
