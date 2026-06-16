import { Link, useParams } from "react-router-dom";
import {
  Activity,
  ArrowLeft,
  Brain,
  CalendarDays,
  CloudSun,
  Info,
  Layers3,
  Leaf,
  MapPin,
  Mountain,
  Satellite,
  ThermometerSun,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { SiteMap } from "@/components/features/SiteMap";
import { VegetationPanel } from "@/components/features/VegetationPanel";
import { SarPanel } from "@/components/features/SarPanel";
import { BiomassPanel } from "@/components/features/BiomassPanel";
import { AirQualityPanel } from "@/components/features/AirQualityPanel";
import { ClimatePanel } from "@/components/features/ClimatePanel";
import { LandContextPanel } from "@/components/features/LandContextPanel";
import { AiMrvPanel } from "@/components/features/AiMrvPanel";
import { PredictiveMrvPanel } from "@/components/features/PredictiveMrvPanel";
import { getSite } from "@/data/sites";
import type { AoiContext } from "@/types/aoi";
import { NotFound } from "./NotFound";

const TABS = [
  { value: "vegetation", label: "Vegetation", icon: Leaf },
  { value: "biomass", label: "Biomass & Carbon", icon: Mountain },
  { value: "sar", label: "Radar", icon: Satellite },
  { value: "air", label: "Air Quality", icon: CloudSun },
  { value: "climate", label: "Climate", icon: ThermometerSun },
  { value: "land", label: "Land Context", icon: Layers3 },
  { value: "predictive", label: "Predictive MRV", icon: Activity },
  { value: "ai", label: "AI MRV", icon: Brain },
];

function dateLabel(date: string) {
  return new Date(date).toLocaleDateString("en-US", { month: "short", year: "numeric" });
}

function coordinateLabel(value: number, positive: string, negative: string) {
  return `${Math.abs(value).toFixed(3)}° ${value >= 0 ? positive : negative}`;
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-h-[58px] border-border py-3 md:border-r md:px-5 md:first:pl-0 md:last:border-r-0">
      <div className="text-xs font-semibold text-muted-foreground">{label}</div>
      <div className="mt-1 text-sm font-medium leading-snug">{value}</div>
    </div>
  );
}

export function SiteDetail() {
  const { siteId } = useParams();
  const site = getSite(siteId);
  if (!site) return <NotFound />;

  const aoi: AoiContext = {
    ref: { kind: "site", siteId: site.id },
    label: site.name,
    plantingDate: site.plantingDate,
    extentLabel: `${site.bufferMeters} m buffer`,
  };

  return (
    <div className="stagger space-y-3">
      <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
        <Button asChild variant="ghost" size="sm" className="h-8 rounded-sm px-2">
          <Link to="/">
            <ArrowLeft className="h-4 w-4" />
            Overview
          </Link>
        </Button>
        <span>/</span>
        <span>{site.countryName}</span>
        <span>/</span>
        <span className="text-foreground">{site.name}</span>
      </div>

      <section className="grid overflow-hidden border bg-card lg:grid-cols-[minmax(0,1fr)_530px]">
        <div className="p-5">
          <h1 className="text-3xl font-bold tracking-tight">{site.name}</h1>
          <div className="mt-4 grid gap-0 border-y md:grid-cols-3">
            <Fact label="Country" value={site.countryName} />
            <Fact label="Region" value={site.region} />
            <Fact
              label="Coordinates"
              value={`${coordinateLabel(site.lat, "N", "S")}, ${coordinateLabel(site.lon, "E", "W")}`}
            />
          </div>
          <div className="grid gap-0 border-b md:grid-cols-3">
            <Fact label="Approx. planting date" value={dateLabel(site.plantingDate)} />
            <Fact label="Buffer size" value={`${site.bufferMeters} m buffer`} />
            <Fact label="Narrative description" value={site.narrative} />
          </div>
          <div className="mt-4 flex items-start gap-2 rounded-sm border bg-muted/20 px-3 py-2 text-xs text-muted-foreground">
            <Info className="mt-0.5 h-4 w-4 shrink-0" />
            This site detail dashboard compares reported activity with independent satellite
            signals from 2020 onward.
          </div>
        </div>
        <div className="border-t lg:border-l lg:border-t-0">
          <div className="flex items-center justify-between border-b px-4 py-3">
            <div>
              <div className="text-xs font-bold">Site map</div>
              <div className="mt-1 flex items-center gap-2 text-[11px] text-muted-foreground">
                <MapPin className="h-3.5 w-3.5" />
                Site center ({site.name})
              </div>
            </div>
            <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
              <CalendarDays className="h-3.5 w-3.5" />
              {dateLabel(site.plantingDate)}
            </div>
          </div>
          <SiteMap sites={[site]} activeId={site.id} showBuffer height="238px" />
        </div>
      </section>

      <Tabs defaultValue="vegetation" className="w-full">
        <TabsList className="grid h-auto w-full grid-cols-2 rounded-sm border bg-card p-0 text-muted-foreground md:grid-cols-4 xl:grid-cols-8">
          {TABS.map((tab, index) => {
            const Icon = tab.icon;
            return (
              <TabsTrigger
                key={tab.value}
                value={tab.value}
                className="relative h-12 gap-1.5 rounded-none border-b px-3 text-xs font-bold data-[state=active]:bg-background data-[state=active]:shadow-none data-[state=active]:after:absolute data-[state=active]:after:bottom-0 data-[state=active]:after:left-4 data-[state=active]:after:right-4 data-[state=active]:after:h-0.5 data-[state=active]:after:bg-foreground xl:border-b-0 xl:border-r xl:last:border-r-0"
              >
                <Icon className="h-4 w-4" />
                <span>{index + 1}. {tab.label}</span>
              </TabsTrigger>
            );
          })}
        </TabsList>
        <TabsContent value="vegetation">
          <VegetationPanel aoi={aoi} />
        </TabsContent>
        <TabsContent value="biomass">
          <BiomassPanel aoi={aoi} />
        </TabsContent>
        <TabsContent value="sar">
          <SarPanel aoi={aoi} />
        </TabsContent>
        <TabsContent value="air">
          <AirQualityPanel aoi={aoi} />
        </TabsContent>
        <TabsContent value="climate">
          <ClimatePanel aoi={aoi} />
        </TabsContent>
        <TabsContent value="land">
          <LandContextPanel aoi={aoi} />
        </TabsContent>
        <TabsContent value="predictive">
          <PredictiveMrvPanel aoi={aoi} />
        </TabsContent>
        <TabsContent value="ai">
          <AiMrvPanel aoi={aoi} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
