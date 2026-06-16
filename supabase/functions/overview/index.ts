import { withCors } from "../_shared/cors.ts";
import { supabaseAdmin } from "../_shared/db.ts";
import { fail, ok } from "../_shared/response.ts";

const CACHE = {
  "Cache-Control": "public, max-age=60, s-maxage=900, stale-while-revalidate=3600",
};

type AoiRow = {
  id: string;
  slug: string;
  name: string;
  area_hectares: number | string | null;
};

type SummaryRow = {
  aoi_id: string;
  slug: string;
  latest_greenness: number | string | null;
  latest_month: string | null;
  co2e_tonnes: number | string | null;
  dominant_label: string | null;
  forest_loss_ha: number | string | null;
};

type GreennessRow = {
  aoi_id: string;
  period_month: string;
  mean: number | string | null;
};

function num(value: unknown): number | null {
  if (value == null) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function sum(values: (number | null)[]) {
  return values.reduce((total, value) => total + (value ?? 0), 0);
}

function mean(values: number[]) {
  return values.length ? values.reduce((total, value) => total + value, 0) / values.length : null;
}

function greennessStats(rows: GreennessRow[]) {
  const values = rows
    .map((row) => ({ date: row.period_month, value: num(row.mean) }))
    .filter((row): row is { date: string; value: number } => row.value != null)
    .sort((a, b) => a.date.localeCompare(b.date));

  const baseline = mean(
    values
      .filter((row) => row.date >= "2020-01-01" && row.date < "2021-01-01")
      .map((row) => row.value),
  );
  const current = mean(values.slice(-6).map((row) => row.value));

  return {
    baselineGreenness2020: baseline,
    currentGreenness: current,
    greennessDelta: baseline != null && current != null ? current - baseline : null,
  };
}

Deno.serve(withCors(async () => {
  try {
    const [{ data: aois, error: aoiError }, { data: summaries, error: summaryError }, {
      data: greenness,
      error: greennessError,
    }] = await Promise.all([
      supabaseAdmin
        .from("aoi_api")
        .select("id, slug, name, area_hectares")
        .eq("kind", "site")
        .order("slug"),
      supabaseAdmin
        .from("aoi_summary")
        .select("aoi_id, slug, latest_greenness, latest_month, co2e_tonnes, dominant_label, forest_loss_ha"),
      supabaseAdmin
        .from("metric_snapshots")
        .select("aoi_id, period_month, mean")
        .eq("metric_key", "greenness")
        .order("period_month"),
    ]);
    if (aoiError) throw aoiError;
    if (summaryError) throw summaryError;
    if (greennessError) throw greennessError;

    const summariesByAoi = new Map((summaries as SummaryRow[] | null ?? []).map((row) => [row.aoi_id, row]));
    const greennessByAoi = new Map<string, GreennessRow[]>();
    for (const row of (greenness as GreennessRow[] | null) ?? []) {
      const rows = greennessByAoi.get(row.aoi_id) ?? [];
      rows.push(row);
      greennessByAoi.set(row.aoi_id, rows);
    }

    const sites = ((aois as AoiRow[] | null) ?? []).map((aoi) => {
      const summary = summariesByAoi.get(aoi.id);
      const stats = greennessStats(greennessByAoi.get(aoi.id) ?? []);
      return {
        slug: aoi.slug,
        label: aoi.name,
        bufferHectares: num(aoi.area_hectares),
        latestGreenness: num(summary?.latest_greenness),
        latestMonth: summary?.latest_month ?? null,
        ...stats,
        co2eTonnes: num(summary?.co2e_tonnes),
        dominantLandCover: summary?.dominant_label ?? null,
        forestLossHa: num(summary?.forest_loss_ha),
      };
    });

    const greennessDeltas = sites
      .map((site) => site.greennessDelta)
      .filter((value): value is number => value != null);

    return ok({
      sites,
      totals: {
        siteCount: sites.length,
        dataReadyCount: sites.filter((site) =>
          site.latestGreenness != null ||
          site.co2eTonnes != null ||
          site.dominantLandCover != null ||
          site.forestLossHa != null
        ).length,
        bufferHectares: sum(sites.map((site) => site.bufferHectares)),
        co2eTonnes: sum(sites.map((site) => site.co2eTonnes)),
        forestLossHa: sum(sites.map((site) => site.forestLossHa)),
        meanGreennessDelta: mean(greennessDeltas),
      },
    }, 200, CACHE);
  } catch (error) {
    return fail(error instanceof Error ? error.message : "overview failed", 500);
  }
}));
