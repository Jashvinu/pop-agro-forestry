import { useState } from "react";
import type { ReactNode } from "react";
import { AlertTriangle, Brain, Database, Loader2, ShieldCheck, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { KpiTile } from "@/components/features/KpiTile";
import { generateAiReport, usePredictions } from "@/services/api";
import type { AoiContext } from "@/types/aoi";
import type { AiSiteReport } from "@/types/metrics";

function percent(value: number | null | undefined) {
  if (value == null || !Number.isFinite(value)) return "—";
  return `${Math.round(value * 100)}%`;
}

function Pill({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex min-h-7 items-center rounded-sm border bg-muted/20 px-2 text-xs font-semibold">
      {children}
    </span>
  );
}

function statusLabel(value: string | null | undefined) {
  if (value === "succeeded") return "Promoted";
  if (value === "unpromoted") return "Unpromoted";
  if (value === "unavailable") return "Unavailable";
  return value ?? "Pending";
}

export function AiMrvPanel({ aoi }: { aoi: AoiContext }) {
  const [report, setReport] = useState<AiSiteReport | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { data: predictionData } = usePredictions(aoi.ref);

  async function handleGenerate() {
    setIsGenerating(true);
    setError(null);
    try {
      const response = await generateAiReport(aoi.ref);
      setReport(response.report);
    } catch (err) {
      setError(err instanceof Error ? err.message : "AI report generation failed");
    } finally {
      setIsGenerating(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiTile
          label="AI role"
          value="Report"
          hint="Gemini is used for explanations and QA text, not as the carbon-estimation engine."
        />
        <KpiTile
          label="Forecast status"
          value={statusLabel(predictionData?.status)}
          hint="Prediction evidence comes from cached Supabase forecast and rolling-backtest rows."
        />
        <KpiTile
          label="Controls"
          value="k-NN"
          hint="Matched-control candidates use terrain, land cover, vegetation, and distance covariates."
        />
        <KpiTile
          label="Confidence"
          value={report ? percent(report.confidence_score) : "Pending"}
          hint="Composite score from satellite coverage, model agreement, biomass interval width, and control readiness."
        />
      </div>

      <Card>
        <CardHeader className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Brain className="h-5 w-5" />
              AI MRV summary
            </CardTitle>
            <CardDescription>
              Uses stored satellite metrics, uncertainty, and matched-control readiness as source data.
            </CardDescription>
          </div>
          <Button
            type="button"
            size="sm"
            className="h-9 rounded-sm"
            onClick={handleGenerate}
            disabled={isGenerating}
          >
            {isGenerating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            Generate report
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          {error && (
            <div className="flex items-start gap-2 rounded-sm border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              {error}
            </div>
          )}

          {report ? (
            <>
              <div className="flex flex-wrap gap-2">
                <Pill>{report.provider === "gemini" ? "Gemini generated" : "Rules-based summary"}</Pill>
                <Pill>{report.model_name}</Pill>
                <Pill>{report.confidence_level ?? "unknown"} confidence</Pill>
                {predictionData && <Pill>{statusLabel(predictionData.status)} forecast</Pill>}
              </div>
              <p className="text-sm leading-relaxed">{report.summary}</p>
              {predictionData && (
                <div className="rounded-sm border bg-muted/10 p-3 text-xs leading-relaxed">
                  Forecast evidence: {predictionData.selectedModel.replace(/_/g, " ")} model,
                  latest input {predictionData.latestInputMonth ?? "pending"}, {predictionData.forecasts.length} horizon rows.
                  {predictionData.unavailableReasons.length > 0
                    ? ` ${predictionData.unavailableReasons.join(" ")}`
                    : ""}
                </div>
              )}
              <div className="grid gap-3 lg:grid-cols-3">
                <div className="rounded-sm border bg-muted/10 p-3">
                  <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase text-muted-foreground">
                    <Database className="h-4 w-4" />
                    Findings
                  </div>
                  <ul className="space-y-2 text-xs leading-relaxed">
                    {report.key_findings.map((item) => <li key={item}>{item}</li>)}
                  </ul>
                </div>
                <div className="rounded-sm border bg-muted/10 p-3">
                  <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase text-muted-foreground">
                    <ShieldCheck className="h-4 w-4" />
                    Caveats
                  </div>
                  <ul className="space-y-2 text-xs leading-relaxed">
                    {report.caveats.map((item) => <li key={item}>{item}</li>)}
                  </ul>
                </div>
                <div className="rounded-sm border bg-muted/10 p-3">
                  <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase text-muted-foreground">
                    <Sparkles className="h-4 w-4" />
                    Actions
                  </div>
                  <ul className="space-y-2 text-xs leading-relaxed">
                    {report.recommended_actions.map((item) => <li key={item}>{item}</li>)}
                  </ul>
                </div>
              </div>
            </>
          ) : (
            <div className="grid gap-3 text-sm md:grid-cols-[1fr_260px]">
              <p className="leading-relaxed text-muted-foreground">
                Source snapshot pending for kNDVI, DpRVI, biomass uncertainty, Dynamic World,
                HLS, Landsat LST, matched-control candidates, and forecast validation.
              </p>
              <div className="rounded-sm border bg-muted/10 p-3 text-xs leading-relaxed text-muted-foreground">
                Report text stays separate from the biomass and additionality calculations.
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
