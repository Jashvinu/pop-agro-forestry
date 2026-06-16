import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { area as turfArea } from "@turf/turf";
import {
  Activity,
  BookOpen,
  Brain,
  Check,
  CloudSun,
  Edit3,
  Expand,
  Info,
  Layers3,
  Leaf,
  Pencil,
  Save,
  Satellite,
  ThermometerSun,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { PolygonDraw, type LatLng } from "@/components/features/PolygonDraw";
import { VegetationPanel } from "@/components/features/VegetationPanel";
import { SarPanel } from "@/components/features/SarPanel";
import { BiomassPanel } from "@/components/features/BiomassPanel";
import { AirQualityPanel } from "@/components/features/AirQualityPanel";
import { ClimatePanel } from "@/components/features/ClimatePanel";
import { LandContextPanel } from "@/components/features/LandContextPanel";
import { AiMrvPanel } from "@/components/features/AiMrvPanel";
import { PredictiveMrvPanel } from "@/components/features/PredictiveMrvPanel";
import { FieldVisitPanel } from "@/components/features/FieldVisitPanel";
import {
  listPolygons,
  savePolygon,
  deletePolygon,
  type SavedPolygon,
} from "@/services/polygonStore";
import type { AoiContext, PolygonGeometry } from "@/types/aoi";
import { cn } from "@/lib/utils";

type Mode = "idle" | "drawing" | "done";

const JUMPS = [
  { label: "Malawi sites", lat: -15.06, lon: 35.5, zoom: 11 },
  { label: "Zambia / Sanje", lat: -15.06, lon: 27.11, zoom: 11 },
  { label: "Delhi", lat: 28.674, lon: 77.278, zoom: 12 },
];

const TAB_ITEMS = [
  { value: "vegetation", label: "Vegetation", icon: Leaf },
  { value: "biomass", label: "Biomass & Carbon", icon: CloudSun },
  { value: "sar", label: "Radar", icon: Satellite },
  { value: "air", label: "Air Quality", icon: Layers3 },
  { value: "climate", label: "Climate", icon: ThermometerSun },
  { value: "land", label: "Land Context", icon: Layers3 },
  { value: "predictive", label: "Predictive MRV", icon: Activity },
  { value: "ai", label: "AI MRV", icon: Brain },
];

function verticesToGeometry(vertices: LatLng[]): PolygonGeometry {
  const ring = vertices.map(([lat, lon]) => [lon, lat]);
  if (ring.length) ring.push(ring[0]);
  return { type: "Polygon", coordinates: [ring] };
}

function geometryToVertices(geometry: PolygonGeometry): LatLng[] {
  const ring = geometry.coordinates[0] ?? [];
  const open = ring.slice(0, Math.max(0, ring.length - 1));
  return open.map(([lon, lat]) => [lat, lon] as LatLng);
}

function hectares(geometry: PolygonGeometry): number {
  try {
    return turfArea(geometry as any) / 10000;
  } catch {
    return 0;
  }
}

function centroid(vertices: LatLng[]) {
  if (!vertices.length) return null;
  const [lat, lon] = vertices.reduce(
    ([latSum, lonSum], point) => [latSum + point[0], lonSum + point[1]],
    [0, 0]
  );
  return { lat: lat / vertices.length, lon: lon / vertices.length };
}

function makeAoi(id: string, name: string, geometry: PolygonGeometry): AoiContext {
  const areaHa = hectares(geometry).toLocaleString("en-US", { maximumFractionDigits: 1 });
  return {
    ref: { kind: "polygon", id, geometry, name },
    label: name,
    extentLabel: `${areaHa} ha polygon`,
  };
}

function AreaStats({
  geometry,
  vertices,
  createdAt,
}: {
  geometry: PolygonGeometry | null;
  vertices: LatLng[];
  createdAt?: number;
}) {
  const center = centroid(vertices);
  return (
    <div className="rounded-sm border bg-muted/10 p-3 text-xs">
      <div className="grid grid-cols-[88px_1fr] gap-y-2">
        <span className="font-semibold text-muted-foreground">Area size</span>
        <span className="font-semibold">
          {geometry ? `${hectares(geometry).toLocaleString("en-US", { maximumFractionDigits: 1 })} ha` : "—"}
        </span>
        <span className="font-semibold text-muted-foreground">Centroid</span>
        <span>{center ? `${center.lat.toFixed(5)}, ${center.lon.toFixed(5)}` : "—"}</span>
        <span className="font-semibold text-muted-foreground">Created</span>
        <span>
          {createdAt
            ? new Date(createdAt).toLocaleString("en-US", {
                month: "short",
                day: "numeric",
                year: "numeric",
                hour: "numeric",
                minute: "2-digit",
              })
            : "Draft"}
        </span>
      </div>
    </div>
  );
}

export function DrawArea() {
  const [vertices, setVertices] = useState<LatLng[]>([]);
  const [mode, setMode] = useState<Mode>("idle");
  const [name, setName] = useState("");
  const [createdAt, setCreatedAt] = useState<number | undefined>(undefined);
  const [activeAoi, setActiveAoi] = useState<AoiContext | null>(null);
  const [saved, setSaved] = useState<SavedPolygon[]>(() => listPolygons());
  const [flyTarget, setFlyTarget] = useState<(typeof JUMPS)[number] | null>(JUMPS[1]);

  const canFinish = mode === "drawing" && vertices.length >= 3;
  const activeGeometry = useMemo(
    () => (vertices.length >= 3 ? verticesToGeometry(vertices) : null),
    [vertices]
  );
  const draftHa = activeGeometry ? hectares(activeGeometry) : 0;

  function startDrawing() {
    setVertices([]);
    setMode("drawing");
    setName("");
    setCreatedAt(undefined);
    setActiveAoi(null);
  }

  function editCurrent() {
    if (vertices.length) setMode("drawing");
  }

  function addVertex(point: LatLng) {
    setVertices((value) => [...value, point]);
  }

  function clearAll() {
    setVertices([]);
    setMode("idle");
    setName("");
    setCreatedAt(undefined);
    setActiveAoi(null);
  }

  function finish() {
    if (!activeGeometry) return;
    const label = name.trim() || "Custom Area";
    setMode("done");
    setCreatedAt((value) => value ?? Date.now());
    setActiveAoi(makeAoi(`draft-${Date.now()}`, label, activeGeometry));
  }

  function save() {
    if (!activeGeometry) return;
    const entry = savePolygon(name, activeGeometry);
    setSaved(listPolygons());
    setMode("done");
    setName(entry.name);
    setCreatedAt(entry.createdAt);
    setActiveAoi(makeAoi(entry.id, entry.name, entry.geometry));
  }

  function loadSaved(polygon: SavedPolygon) {
    setVertices(geometryToVertices(polygon.geometry));
    setMode("done");
    setName(polygon.name);
    setCreatedAt(polygon.createdAt);
    setActiveAoi(makeAoi(polygon.id, polygon.name, polygon.geometry));
  }

  function removeSaved(id: string) {
    deletePolygon(id);
    setSaved(listPolygons());
  }

  return (
    <div className="stagger space-y-3 text-sm">
      <section className="flex flex-col gap-3 border bg-card p-3 md:flex-row md:items-center md:justify-between">
        <div className="flex gap-3">
          <Info className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            <div className="font-bold">Captain workspace: draw field areas, log visits, and run the same satellite analysis used for POP&apos;s fixed sites.</div>
            <p className="text-xs text-muted-foreground">
              This is a public demo workspace. Field logs are submitted as field-reported evidence,
              not as verified survival or carbon-removal claims.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-muted-foreground">Quick jump to areas:</span>
          {JUMPS.map((jump) => (
            <Button
              key={jump.label}
              variant="outline"
              size="sm"
              className="h-8 rounded-sm text-xs"
              onClick={() => setFlyTarget({ ...jump })}
            >
              {jump.label}
            </Button>
          ))}
        </div>
      </section>

      <section className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_470px]">
        <div className="overflow-hidden border bg-card">
          <div className="flex flex-wrap items-center gap-2 border-b p-3">
            <div className="mr-auto text-sm font-bold">Draw custom area</div>
            <Button
              variant={mode === "drawing" ? "secondary" : "outline"}
              size="sm"
              className="h-8 rounded-sm text-xs"
              onClick={startDrawing}
            >
              <Pencil className="h-3.5 w-3.5" />
              Draw polygon
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 rounded-sm text-xs"
              onClick={finish}
              disabled={!canFinish}
            >
              <Check className="h-3.5 w-3.5" />
              Finish
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 rounded-sm text-xs"
              onClick={editCurrent}
              disabled={!vertices.length}
            >
              <Edit3 className="h-3.5 w-3.5" />
              Edit
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 rounded-sm text-xs"
              onClick={clearAll}
              disabled={!vertices.length && mode === "idle"}
            >
              <X className="h-3.5 w-3.5" />
              Clear
            </Button>
          </div>
          <div className="relative">
            <PolygonDraw
              vertices={vertices}
              drawing={mode === "drawing"}
              done={mode === "done"}
              onAddVertex={addVertex}
              flyTarget={flyTarget}
              height="330px"
            />
            {mode === "done" && vertices.length >= 3 && (
              <div className="pointer-events-none absolute left-1/2 top-1/2 z-[500] -translate-x-1/2 -translate-y-1/2 rounded-sm bg-foreground px-3 py-1.5 text-xs font-bold text-background shadow">
                {name || "Custom Area"}
              </div>
            )}
            {mode === "drawing" && (
              <div className="absolute bottom-3 left-3 z-[500] rounded-sm border bg-card px-3 py-2 text-xs shadow">
                {vertices.length >= 3
                  ? `${vertices.length} vertices · ${draftHa.toFixed(1)} ha`
                  : "Click the map to place at least 3 vertices."}
              </div>
            )}
          </div>
        </div>

        <div className="grid gap-0 border bg-card md:grid-cols-2 lg:grid-cols-[210px_1fr]">
          <div className="border-b p-4 md:border-b-0 md:border-r">
            <div className="text-sm font-bold">Area manager</div>
            <label className="mt-4 block text-xs font-semibold text-muted-foreground" htmlFor="area-name">
              Area name
            </label>
            <Input
              id="area-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="mt-1 h-9 rounded-sm text-xs"
              placeholder="Name this area"
            />
            <div className="mt-4 text-xs font-semibold text-muted-foreground">Save draft area</div>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button variant="outline" size="sm" className="h-8 rounded-sm text-xs" onClick={save} disabled={!activeGeometry}>
                <Save className="h-3.5 w-3.5" />
                Save area
              </Button>
              <Button variant="outline" size="sm" className="h-8 rounded-sm text-xs" onClick={save} disabled={!activeGeometry}>
                <Edit3 className="h-3.5 w-3.5" />
                Update area
              </Button>
            </div>
            <label className="mt-4 block text-xs font-semibold text-muted-foreground" htmlFor="saved-area">
              Load saved areas
            </label>
            <select
              id="saved-area"
              className="mt-1 h-9 w-full rounded-sm border bg-background px-2 text-xs"
              value=""
              onChange={(event) => {
                const id = event.target.value;
                const local = saved.find((polygon) => polygon.id === id);
                if (local) loadSaved(local);
              }}
            >
              <option value="">Select a saved area...</option>
              {saved.map((area) => (
                <option key={area.id} value={area.id}>
                  {area.name}
                </option>
              ))}
            </select>
            <div className="mt-4 text-xs font-semibold text-muted-foreground">Delete area</div>
            <Button
              variant="outline"
              size="sm"
              className="mt-2 h-8 rounded-sm text-xs"
              disabled={!saved.some((polygon) => polygon.name === name)}
              onClick={() => {
                const match = saved.find((polygon) => polygon.name === name);
                if (match) removeSaved(match.id);
              }}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete selected area
            </Button>
          </div>
          <div className="p-4">
            <div className="text-sm font-bold">Saved captain areas</div>
            <div className="mt-3 space-y-2">
              {saved.map((polygon) => ({ ...polygon, vertices: geometryToVertices(polygon.geometry) })).map(
                (area) => {
                  const isActive = area.name === name;
                  return (
                    <div key={area.id} className="flex items-center gap-2 text-xs">
                      <button
                        className="flex min-w-0 flex-1 items-center gap-2 text-left"
                        onClick={() => loadSaved(area as SavedPolygon)}
                      >
                        <span
                          className={cn(
                            "h-2.5 w-2.5 shrink-0 rounded-full",
                            isActive ? "bg-foreground" : "bg-muted-foreground/45"
                          )}
                        />
                        <span className={cn("truncate", isActive && "font-bold")}>{area.name}</span>
                      </button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 rounded-sm"
                        onClick={() => removeSaved(area.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  );
                }
              )}
              {!saved.length && (
                <div className="rounded-sm border border-dashed bg-muted/10 p-3 text-xs text-muted-foreground">
                  No local areas saved yet.
                </div>
              )}
            </div>
            <div className="mt-4">
              <AreaStats geometry={activeGeometry} vertices={vertices} createdAt={createdAt} />
            </div>
          </div>
        </div>
      </section>

      {activeAoi ? (
        <>
          <FieldVisitPanel aoi={activeAoi} />

          <Tabs defaultValue="vegetation" className="w-full">
            <TabsList className="grid h-auto w-full grid-cols-2 rounded-sm border bg-card p-0 text-muted-foreground md:grid-cols-4 xl:grid-cols-8">
              {TAB_ITEMS.map((tab) => {
                const Icon = tab.icon;
                return (
                  <TabsTrigger
                    key={tab.value}
                    value={tab.value}
                    className="relative h-11 gap-1.5 rounded-none border-b px-3 text-xs font-bold data-[state=active]:bg-background data-[state=active]:shadow-none data-[state=active]:after:absolute data-[state=active]:after:bottom-0 data-[state=active]:after:left-4 data-[state=active]:after:right-4 data-[state=active]:after:h-0.5 data-[state=active]:after:bg-foreground xl:border-b-0 xl:border-r xl:last:border-r-0"
                  >
                    <Icon className="h-4 w-4" />
                    <span>{tab.label}</span>
                  </TabsTrigger>
                );
              })}
            </TabsList>
            <TabsContent value="vegetation">
              <VegetationPanel aoi={activeAoi} />
            </TabsContent>
            <TabsContent value="biomass">
              <BiomassPanel aoi={activeAoi} />
            </TabsContent>
            <TabsContent value="sar">
              <SarPanel aoi={activeAoi} />
            </TabsContent>
            <TabsContent value="air">
              <AirQualityPanel aoi={activeAoi} />
            </TabsContent>
            <TabsContent value="climate">
              <ClimatePanel aoi={activeAoi} />
            </TabsContent>
            <TabsContent value="land">
              <LandContextPanel aoi={activeAoi} />
            </TabsContent>
            <TabsContent value="predictive">
              <PredictiveMrvPanel aoi={activeAoi} />
            </TabsContent>
            <TabsContent value="ai">
              <AiMrvPanel aoi={activeAoi} />
            </TabsContent>
          </Tabs>
        </>
      ) : (
        <div className="border bg-card p-8 text-center text-sm text-muted-foreground">
          Draw and finish a polygon, or load a saved area, to open captain logging and satellite analysis.
        </div>
      )}

      <footer className="flex flex-col gap-3 border bg-muted/20 p-3 text-xs text-muted-foreground md:flex-row md:items-center md:justify-between">
        <div className="flex gap-2">
          <Info className="h-5 w-5 shrink-0" />
          <span>
            Area drafts are stored locally in your browser. Field logs are synced to Supabase as
            field-reported evidence. Remote sensing complements, but does not replace, field
            verification and local knowledge.
          </span>
        </div>
        <Button asChild variant="outline" size="sm" className="h-9 rounded-sm">
          <Link to="/#methodology">
            <BookOpen className="h-4 w-4" />
            Methodologies & data details
          </Link>
        </Button>
        <Expand className="hidden h-4 w-4 text-muted-foreground md:block" />
      </footer>
    </div>
  );
}
