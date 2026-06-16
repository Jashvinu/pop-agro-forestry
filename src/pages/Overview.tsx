import { useMemo, useState } from "react";
import type { ComponentType, ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  BadgeCheck,
  Camera,
  ClipboardList,
  CloudSun,
  Eye,
  Filter,
  Layers3,
  LineChart,
  MapPin,
  Search,
  ShieldAlert,
  Sprout,
  Trees,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SiteMap } from "@/components/features/SiteMap";
import { AnimatedNumber } from "@/components/features/AnimatedNumber";
import { InfoPopup } from "@/components/ui/info-popup";
import { CHAPTERS, SITES, type CountryCode } from "@/data/sites";
import { useOverviewSummary, useRecentFieldVisits } from "@/services/api";
import type { FieldVisit } from "@/types/metrics";
import { cn } from "@/lib/utils";

const DATASETS = [
  "Sentinel-1",
  "Sentinel-2",
  "Sentinel-5P",
  "VIIRS active fire",
  "ALOS PALSAR-2",
  "Dynamic World",
  "NASA HLS",
  "Landsat LST",
  "ESA WorldCover",
  "GEDI L4B",
  "Meta/WRI + ETH CHM",
  "NASA ORNL Biomass Carbon",
  "CHIRPS",
  "ERA5-Land",
];

const COUNTRY_DOT: Record<CountryCode, string> = {
  MW: "bg-emerald-700",
  ZM: "bg-sky-600",
  IN: "bg-[hsl(var(--earth))]",
};

const EVIDENCE_LABELS = [
  {
    label: "POP-reported",
    detail: "Activity, tree targets, youth and community participation from POP public materials.",
    icon: Users,
  },
  {
    label: "Satellite-observed",
    detail: "Greenness, biomass context, land cover, air, climate, fire, and forecast risk signals.",
    icon: Eye,
  },
  {
    label: "Field-reported",
    detail: "Captain logs, photos, maintenance notes, and observed counts from the ground.",
    icon: Camera,
  },
  {
    label: "Needs verification",
    detail: "Survival rate, verified removals, and additionality remain unavailable without field plots.",
    icon: ShieldAlert,
  },
];

function formatNumber(value: number | null | undefined, digits = 0) {
  if (value == null || Number.isNaN(value)) return "—";
  return value.toLocaleString("en-US", {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  });
}

function formatDate(value: string | null | undefined) {
  if (!value) return "—";
  return new Date(`${value}T00:00:00`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function activityLabel(value: FieldVisit["activityType"]) {
  return value
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function DashboardMetric({
  label,
  value,
  detail,
  technicalDetail,
  icon: Icon,
}: {
  label: string;
  value: ReactNode;
  detail?: string;
  technicalDetail?: string;
  icon: ComponentType<{ className?: string }>;
}) {
  return (
    <div className="lift grid min-h-[72px] grid-cols-[48px_1fr] gap-3 border bg-card/95 p-3">
      <div className="grid h-10 w-10 place-items-center rounded-sm border border-primary/20 bg-accent/60 text-primary">
        <Icon className="h-5 w-5" />
      </div>
      <div className="min-w-0">
        <div className="flex items-center gap-1.5 text-xs font-semibold leading-tight text-foreground">
          <span>{label}</span>
          {technicalDetail && (
            <InfoPopup label={label}>{technicalDetail}</InfoPopup>
          )}
        </div>
        {detail && <div className="mt-1 text-[11px] leading-tight text-muted-foreground">{detail}</div>}
        <div className="mt-1 text-2xl font-semibold tracking-tight text-[hsl(var(--earth))]">
          {value}
        </div>
      </div>
    </div>
  );
}

export function Overview() {
  const [query, setQuery] = useState("");
  const [country, setCountry] = useState<"all" | CountryCode>("all");
  const { data } = useOverviewSummary();
  const { data: fieldLogs } = useRecentFieldVisits(6);
  const totals = data?.totals;

  const totalTarget = CHAPTERS.reduce((s, c) => s + c.treeTarget, 0);
  const totalPlanted = CHAPTERS.reduce((s, c) => s + c.treesPlanted, 0);
  const totalActivities = CHAPTERS.reduce((s, c) => s + c.activities, 0);
  const readySiteCount = totals ? Math.min(totals.dataReadyCount, SITES.length) : null;
  const summaryBySlug = useMemo(
    () => new Map((data?.sites ?? []).map((site) => [site.slug, site])),
    [data?.sites]
  );

  const visibleSites = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return SITES.filter((site) => {
      const countryMatch = country === "all" || site.country === country;
      const queryMatch =
        !needle ||
        [site.name, site.countryName, site.region].some((value) =>
          value.toLowerCase().includes(needle)
        );
      return countryMatch && queryMatch;
    });
  }, [country, query]);

  return (
    <div className="stagger space-y-2 text-sm">
      <section className="grid gap-3 border bg-card p-3 lg:grid-cols-[120px_minmax(0,1fr)_minmax(320px,540px)_220px]">
        <div className="grid place-items-center">
          <div className="grid h-20 w-32 place-items-center overflow-hidden rounded-sm border border-primary/25 bg-white shadow-sm">
            <img
              src="/pop-logo.webp"
              alt="POP Movement logo"
              className="h-full w-full object-contain"
            />
          </div>
        </div>
        <div className="flex min-w-0 flex-col justify-center border-border lg:border-r lg:pr-5">
          <h1 className="max-w-3xl text-base font-bold leading-snug tracking-tight md:text-lg">
            Read-only stakeholder dashboard for POP Movement&apos;s agroforestry and tree-planting
            impact across Malawi, Zambia, and India.
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            The story separates POP-reported action, satellite-observed conditions,
            field-reported visits, and claims that still need verification.
          </p>
        </div>
        <div className="border-border lg:border-r lg:px-5">
          <div className="text-xs font-semibold text-muted-foreground">
            Satellite datasets powering this dashboard:
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            {DATASETS.map((dataset) => (
              <span
                key={dataset}
                className="rounded-sm border bg-background px-3 py-1.5 text-xs font-medium shadow-sm"
              >
                {dataset}
              </span>
            ))}
          </div>
        </div>
        <div className="flex items-start gap-3 rounded-sm border border-dashed border-primary/25 bg-accent/25 p-3">
          <BadgeCheck className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
          <div>
            <div className="text-xs font-bold">Credibility first</div>
            <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
              Independently computed environmental indicators stay separate from reported planting
              numbers.
            </p>
          </div>
        </div>
      </section>

      <section className="grid gap-2 lg:grid-cols-[180px_1fr]">
        <div className="border bg-accent/20 p-4">
          <div className="text-sm font-bold">Evidence story</div>
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            One impact view, four confidence labels.
          </p>
        </div>
        <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-4">
          {EVIDENCE_LABELS.map((item) => {
            const Icon = item.icon;
            return (
              <article key={item.label} className="lift border bg-card p-4">
                <div className="flex items-center gap-2">
                  <span className="grid h-8 w-8 place-items-center rounded-sm border bg-accent/40">
                    <Icon className="h-4 w-4" />
                  </span>
                  <div className="text-xs font-bold uppercase text-muted-foreground">
                    {item.label}
                  </div>
                </div>
                <p className="mt-3 text-xs leading-relaxed text-foreground">{item.detail}</p>
              </article>
            );
          })}
        </div>
      </section>

      <section className="grid gap-2 lg:grid-cols-[180px_1fr]">
        <div className="border bg-accent/25 p-4">
          <div className="text-sm font-bold">POP-reported KPIs</div>
          <p className="mt-1 text-xs text-muted-foreground">Submitted by POP Movement</p>
        </div>
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          <DashboardMetric
            label="Project places"
            value={<AnimatedNumber value={SITES.length} />}
            detail="Fixed POP site dashboards"
            technicalDetail="Technical: count of seeded public AOIs from POP's public KML-derived site registry."
            icon={MapPin}
          />
          <DashboardMetric
            label="Tree goal"
            value={<AnimatedNumber value={totalTarget} format={(n) => formatNumber(n)} />}
            detail="Across country chapters"
            technicalDetail="Technical: POP-reported target total aggregated from country chapter metadata, not a satellite observation."
            icon={Sprout}
          />
          <DashboardMetric
            label="Trees reported"
            value={<AnimatedNumber value={totalPlanted} format={(n) => formatNumber(n)} />}
            detail="Self-reported by POP"
            technicalDetail="Technical: self-reported planting count retained separately from independent MRV signals."
            icon={Trees}
          />
          <DashboardMetric
            label="Reported activities"
            value={<AnimatedNumber value={totalActivities} format={(n) => formatNumber(n)} />}
            detail="Chapter activity records"
            technicalDetail="Technical: reported nursery, training, and planting activity count from chapter metadata."
            icon={ClipboardList}
          />
        </div>
      </section>

      <section className="grid gap-2 lg:grid-cols-[180px_1fr]">
        <div className="border bg-accent/25 p-4">
          <div className="text-sm font-bold">Independent satellite KPIs</div>
          <p className="mt-1 text-xs text-muted-foreground">Computed from satellite datasets</p>
        </div>
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          <DashboardMetric
            label="Land watched"
            value={
              totals == null ? (
                "—"
              ) : (
                <AnimatedNumber
                  value={totals.bufferHectares}
                  format={(n) => `${formatNumber(n, 1)} ha`}
                />
              )
            }
            detail="Sum of site buffers"
            technicalDetail="Technical: total AOI hectares across seeded site buffers, using 400-500 m native buffers by site."
            icon={Layers3}
          />
          <DashboardMetric
            label="Standing carbon"
            value={
              totals == null ? (
                "—"
              ) : (
                <AnimatedNumber
                  value={totals.co2eTonnes}
                  format={(n) => `${formatNumber(n, 0)} t`}
                />
              )
            }
            detail="Biomass-derived estimate"
            technicalDetail="Technical: standing biomass converted to tCO2e using carbon-fraction and root:shoot assumptions. Not verified POP-attributable removal."
            icon={CloudSun}
          />
          <DashboardMetric
            label="Greenness change"
            value={
              totals?.meanGreennessDelta == null ? (
                "—"
              ) : (
                <AnimatedNumber
                  value={totals.meanGreennessDelta}
                  format={(n) => `${n >= 0 ? "+" : ""}${n.toFixed(3)}`}
                />
              )
            }
            detail="Recent mean minus baseline"
            technicalDetail="Technical: average of per-site kNDVI deltas, comparing the recent cached window against the baseline window."
            icon={LineChart}
          />
          <DashboardMetric
            label="Sites with data"
            value={
              readySiteCount == null ? (
                "—"
              ) : (
                <AnimatedNumber
                  value={readySiteCount}
                  format={(n) => `${Math.round(n)}/${SITES.length}`}
                />
              )
            }
            detail="Cached satellite responses"
            technicalDetail="Technical: count of seeded sites with cached Supabase satellite/context responses available for overview rollup."
            icon={BadgeCheck}
          />
        </div>
      </section>

      <section className="grid gap-2 lg:grid-cols-[180px_1fr]">
        <div className="border bg-accent/20 p-4">
          <div className="text-sm font-bold">MRV guardrails</div>
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            Claims stay bounded to what the data can defend.
          </p>
        </div>
        <div className="grid gap-2 md:grid-cols-3">
          {[
            {
              title: "Condition monitor",
              body: "Satellite signals track activity, canopy condition, fire, climate, and standing biomass context; they are not direct CO₂ measurements.",
            },
            {
              title: "Controls required",
              body: "Additionality is reserved for project-vs-matched-control performance benchmarks, not single-site greening.",
            },
            {
              title: "Plots still matter",
              body: "Young trees and Tier 3 removals require ground or drone survival counts plus permanent plot calibration.",
            },
          ].map((item) => (
            <article key={item.title} className="lift border bg-card p-4">
              <div className="text-xs font-bold uppercase text-muted-foreground">{item.title}</div>
              <p className="mt-2 text-xs leading-relaxed text-foreground">{item.body}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="overflow-hidden border bg-card">
        <div className="grid min-h-[250px] lg:grid-cols-[190px_1fr_150px]">
          <aside className="border-b bg-accent/20 p-3 lg:border-b-0 lg:border-r">
            <div className="text-sm font-bold">Site map</div>
            <label className="mt-3 block text-xs font-semibold text-muted-foreground" htmlFor="site-search">
              Search sites
            </label>
            <div className="relative mt-1">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="site-search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search sites..."
                className="h-9 rounded-sm pl-8 text-xs"
              />
            </div>
            <label className="mt-3 block text-xs font-semibold text-muted-foreground" htmlFor="country-filter">
              Filter by country
            </label>
            <select
              id="country-filter"
              value={country}
              onChange={(event) => setCountry(event.target.value as "all" | CountryCode)}
              className="mt-1 h-9 w-full rounded-sm border bg-background px-2 text-xs"
            >
              <option value="all">All countries</option>
              <option value="MW">Malawi</option>
              <option value="ZM">Zambia</option>
              <option value="IN">India</option>
            </select>
            <Button
              variant="outline"
              size="sm"
              className="mt-3 h-8 w-full rounded-sm text-xs"
              onClick={() => {
                setQuery("");
                setCountry("all");
              }}
            >
              <Filter className="h-3.5 w-3.5" />
              Reset filters
            </Button>
          </aside>
          <div className="min-h-[250px] p-0">
            <SiteMap sites={visibleSites.length ? visibleSites : SITES} height="250px" />
          </div>
          <aside className="border-t bg-background p-3 lg:border-l lg:border-t-0">
            <div className="text-sm font-bold">Legend</div>
            <div className="mt-5 space-y-3">
              {CHAPTERS.map((chapter) => (
                <div key={chapter.country} className="flex items-center gap-2 text-xs">
                  <span className={cn("h-4 w-4 rounded-full", COUNTRY_DOT[chapter.country])} />
                  <span>{chapter.countryName}</span>
                </div>
              ))}
            </div>
            <p className="mt-6 border-t pt-4 text-[11px] leading-relaxed text-muted-foreground">
              Click a site marker to view its site dashboard.
            </p>
          </aside>
        </div>
      </section>

      <section className="grid gap-3 lg:grid-cols-[180px_1fr]">
        <div className="border bg-accent/20 p-4">
          <div className="text-sm font-bold">Site stories</div>
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            Each site links reported work to the environmental signals the dashboard can observe.
          </p>
        </div>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {SITES.map((site) => {
            const summary = summaryBySlug.get(site.id);
            return (
              <article key={site.id} className="lift border bg-card p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="font-bold">{site.name}</h2>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {site.countryName} · {site.region}
                    </p>
                  </div>
                  <span className={cn("h-4 w-4 shrink-0 rounded-full", COUNTRY_DOT[site.country])} />
                </div>
                <p className="mt-3 line-clamp-3 text-xs leading-relaxed text-foreground">
                  {site.narrative}
                </p>
                <div className="mt-4 grid grid-cols-2 gap-2 text-xs">
                  <span className="rounded-sm border bg-muted/10 px-2 py-1">
                    Greenness{" "}
                    <strong>
                      {summary?.currentGreenness == null
                        ? "—"
                        : summary.currentGreenness.toFixed(3)}
                    </strong>
                  </span>
                  <span className="rounded-sm border bg-muted/10 px-2 py-1">
                    Carbon context{" "}
                    <strong>
                      {summary?.co2eTonnes == null
                        ? "—"
                        : `${formatNumber(summary.co2eTonnes, 0)} t`}
                    </strong>
                  </span>
                  <span className="rounded-sm border bg-muted/10 px-2 py-1">
                    Land cover <strong>{summary?.dominantLandCover ?? "—"}</strong>
                  </span>
                  <span className="rounded-sm border bg-muted/10 px-2 py-1">
                    Latest <strong>{formatDate(summary?.latestMonth)}</strong>
                  </span>
                </div>
                <div className="mt-4 flex flex-wrap gap-1.5">
                  {["POP-reported", "Satellite-observed", "Needs verification"].map((label) => (
                    <span key={label} className="rounded-sm border bg-background px-2 py-1 text-[11px] font-semibold">
                      {label}
                    </span>
                  ))}
                </div>
                <Button asChild variant="outline" size="sm" className="mt-4 h-9 w-full justify-between rounded-sm">
                  <Link to={`/sites/${site.id}`}>
                    Open read-only site dashboard
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
              </article>
            );
          })}
        </div>
      </section>

      <section className="grid gap-3 lg:grid-cols-[180px_1fr]">
        <div className="border bg-accent/20 p-4">
          <div className="text-sm font-bold">Field-reported log</div>
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            Captain submissions appear here as ground context, not verified survival proof.
          </p>
        </div>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {(fieldLogs?.visits ?? []).map((visit) => (
            <article key={visit.id} className="lift border bg-card p-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-sm border bg-background px-2 py-1 text-[11px] font-bold">
                  Field-reported
                </span>
                <span className="text-xs text-muted-foreground">{formatDate(visit.visitDate)}</span>
              </div>
              <div className="mt-3 font-bold">{visit.areaName ?? "Captain area"}</div>
              <p className="mt-1 text-xs text-muted-foreground">
                {activityLabel(visit.activityType)} by {visit.captainName}
              </p>
              <p className="mt-3 line-clamp-3 text-xs leading-relaxed text-foreground">
                {visit.notes || "No note supplied."}
              </p>
              <div className="mt-3 grid grid-cols-3 gap-2 text-[11px]">
                <span className="rounded-sm border bg-muted/10 px-2 py-1">
                  Trees <strong>{visit.treeCount ?? "—"}</strong>
                </span>
                <span className="rounded-sm border bg-muted/10 px-2 py-1">
                  Saplings <strong>{visit.saplingCount ?? "—"}</strong>
                </span>
                <span className="rounded-sm border bg-muted/10 px-2 py-1">
                  Seen <strong>{visit.survivalObservedCount ?? "—"}</strong>
                </span>
              </div>
              {visit.photos.length > 0 && (
                <div className="mt-3 flex gap-2 overflow-x-auto">
                  {visit.photos.slice(0, 3).map((photo) => (
                    <a
                      key={photo.url}
                      href={photo.url}
                      target="_blank"
                      rel="noreferrer"
                      className="block h-14 w-20 shrink-0 overflow-hidden rounded-sm border bg-muted"
                    >
                      <img src={photo.url} alt={photo.name} className="h-full w-full object-cover" />
                    </a>
                  ))}
                </div>
              )}
            </article>
          ))}
          {!(fieldLogs?.visits ?? []).length && (
            <div className="border border-dashed bg-card p-5 text-sm text-muted-foreground md:col-span-2 xl:col-span-3">
              No field captain logs have been submitted yet. The stakeholder dashboard remains
              read-only and satellite-grounded.
            </div>
          )}
        </div>
      </section>

      <section className="grid gap-3 lg:grid-cols-[180px_1fr]">
        <div className="border bg-accent/20 p-4">
          <div className="text-sm font-bold">Country chapters</div>
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            Per-country summaries and drill-downs to site dashboards with satellite insights.
          </p>
          <div className="mt-5 rounded-sm border border-dashed bg-background p-3 text-[11px] leading-relaxed text-muted-foreground">
            Each chapter reflects both reported activity and satellite indicators.
          </div>
        </div>
        <div className="grid gap-3 lg:grid-cols-3">
          {CHAPTERS.map((chapter) => {
            const chapterSites = SITES.filter((site) => site.country === chapter.country);
            return (
              <article key={chapter.country} className="lift border bg-card p-4">
                <div className="flex items-start gap-3">
                  <div className="grid h-10 w-12 shrink-0 place-items-center rounded-sm border bg-[hsl(var(--earth-soft))]">
                    <span className={cn("h-4 w-4 rounded-full", COUNTRY_DOT[chapter.country])} />
                  </div>
                  <div className="min-w-0">
                    <h2 className="font-bold">{chapter.countryName}</h2>
                    <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                      {chapter.summary}
                    </p>
                  </div>
                </div>
                <div className="mt-4 grid grid-cols-[1fr_auto] gap-x-3 gap-y-2 border-l border-dashed pl-4 text-xs">
                  <span className="text-muted-foreground">Target trees</span>
                  <strong>{formatNumber(chapter.treeTarget)}</strong>
                  <span className="text-muted-foreground">Reported trees</span>
                  <strong>{formatNumber(chapter.treesPlanted)}</strong>
                  <span className="text-muted-foreground">Activity count</span>
                  <strong>{formatNumber(chapter.activities)}</strong>
                </div>
                <Button asChild variant="outline" size="sm" className="mt-4 h-9 w-full justify-between rounded-sm">
                  <Link to={`/sites/${chapterSites[0]?.id ?? ""}`}>
                    View {chapter.countryName} site dashboards
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
              </article>
            );
          })}
        </div>
      </section>

      <footer
        id="methodology"
        className="flex scroll-mt-20 flex-col gap-3 border bg-[hsl(var(--earth-soft))]/60 p-3 text-xs text-muted-foreground md:flex-row md:items-center md:justify-between"
      >
        <div>
          <strong className="text-foreground">Important:</strong> Reported planting numbers are
          provided by POP Movement. Environmental indicators and charts are independently computed
          from satellite data and should be read as condition monitoring unless matched controls
          and field plots are available.
        </div>
        <div className="rounded-sm border border-dashed bg-background px-3 py-2">
          Methodologies, dataset details, and computations are documented in the Help section.
        </div>
      </footer>
    </div>
  );
}
