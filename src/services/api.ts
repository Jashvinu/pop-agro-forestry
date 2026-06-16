import { useQuery } from "@tanstack/react-query";
import type { AoiRef } from "@/types/aoi";
import { aoiKey } from "@/types/aoi";
import type {
  AiSiteReportResponse,
  AirQualityResponse,
  BiomassEstimate,
  ClimateResponse,
  FieldVisitInput,
  FieldVisitsResponse,
  FieldVisitSubmissionResponse,
  LandContextResponse,
  OverviewSummaryResponse,
  PredictionResponse,
  SarResponse,
  VegetationResponse,
} from "@/types/metrics";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL
  ? String(import.meta.env.VITE_SUPABASE_URL).replace(/\/$/, "")
  : "";
const SUPABASE_KEY =
  import.meta.env.VITE_SUPABASE_ANON_KEY || import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || "";
const SUPABASE_FUNCTIONS_BASE = SUPABASE_URL ? `${SUPABASE_URL}/functions/v1` : "";
const SUPABASE_CONFIG_ERROR =
  !SUPABASE_FUNCTIONS_BASE || !SUPABASE_KEY
    ? "Supabase Functions are required. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY or VITE_SUPABASE_PUBLISHABLE_KEY."
    : "";
const POLYGON_AOI_CACHE_PREFIX = "pop-agro:remote-aoi:";

interface RegisteredAoi {
  id: string;
  slug: string;
  name: string;
}

const polygonRegistrations = new Map<string, Promise<RegisteredAoi>>();

function endpoint(path: string): string {
  if (SUPABASE_CONFIG_ERROR) throw new Error(SUPABASE_CONFIG_ERROR);
  return `${SUPABASE_FUNCTIONS_BASE}/${path.replace(/^\/+/, "")}`;
}

export function apiHeaders(extra: HeadersInit = {}): HeadersInit {
  if (SUPABASE_CONFIG_ERROR) throw new Error(SUPABASE_CONFIG_ERROR);
  return {
    ...extra,
    apikey: SUPABASE_KEY,
    Authorization: `Bearer ${SUPABASE_KEY}`,
  };
}

export function apiFetch(path: string, init: RequestInit = {}) {
  return fetch(endpoint(path), {
    cache: init.cache ?? "no-store",
    ...init,
    headers: apiHeaders(init.headers),
  });
}

async function parse<T>(res: Response): Promise<T> {
  const body = await res.json().catch(() => ({}));
  if (!res.ok || (body as any)?.success === false) {
    throw new Error((body as any)?.error?.message || `${res.status} ${res.statusText}`);
  }
  return body as T;
}

function polygonCacheKey(aoi: Extract<AoiRef, { kind: "polygon" }>) {
  return `${POLYGON_AOI_CACHE_PREFIX}${aoi.id}`;
}

function readRegisteredPolygon(aoi: Extract<AoiRef, { kind: "polygon" }>): RegisteredAoi | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(polygonCacheKey(aoi));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<RegisteredAoi>;
    return parsed.id && parsed.slug && parsed.name
      ? { id: parsed.id, slug: parsed.slug, name: parsed.name }
      : null;
  } catch {
    return null;
  }
}

function writeRegisteredPolygon(
  aoi: Extract<AoiRef, { kind: "polygon" }>,
  registered: RegisteredAoi
) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(polygonCacheKey(aoi), JSON.stringify(registered));
}

async function registerPolygonAoi(aoi: Extract<AoiRef, { kind: "polygon" }>) {
  const cached = readRegisteredPolygon(aoi);
  if (cached) return cached;

  const existing = polygonRegistrations.get(aoi.id);
  if (existing) return existing;

  const request = parse<{ aoi: RegisteredAoi }>(
    await apiFetch("register-aoi", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: aoi.name || "Custom area",
        slug: aoi.id,
        geometry: aoi.geometry,
      }),
    })
  ).then(({ aoi: registered }) => {
    writeRegisteredPolygon(aoi, registered);
    return registered;
  });

  polygonRegistrations.set(aoi.id, request);
  try {
    return await request;
  } finally {
    polygonRegistrations.delete(aoi.id);
  }
}

async function siteIdForAoi(aoi: AoiRef) {
  if (aoi.kind === "site") return aoi.siteId;
  const registered = await registerPolygonAoi(aoi);
  return registered.slug;
}

/**
 * Fetch a metric for an AOI. Sites use GET ?siteId=; polygons are registered once
 * through Supabase and then read by generated slug.
 */
async function fetchMetric<T>(
  path: string,
  aoi: AoiRef,
  params: Record<string, string> = {}
): Promise<T> {
  const siteId = await siteIdForAoi(aoi);
  const qs = new URLSearchParams({ siteId, ...params });
  return parse<T>(await apiFetch(`${path}?${qs.toString()}`));
}

const todayISO = () => new Date().toISOString().slice(0, 10);

export function useVegetation(aoi: AoiRef | undefined, opts?: { start?: string; end?: string }) {
  const start = opts?.start ?? "2020-01-01";
  const end = opts?.end ?? todayISO();
  return useQuery({
    queryKey: ["vegetation", aoi && aoiKey(aoi), start, end],
    enabled: !!aoi,
    queryFn: () => fetchMetric<VegetationResponse>("vegetation", aoi!, { start, end }),
  });
}

export function useSar(aoi: AoiRef | undefined, opts?: { start?: string; end?: string }) {
  const start = opts?.start ?? "2020-01-01";
  const end = opts?.end ?? todayISO();
  return useQuery({
    queryKey: ["sar", aoi && aoiKey(aoi), start, end],
    enabled: !!aoi,
    queryFn: () => fetchMetric<SarResponse>("sar", aoi!, { start, end }),
  });
}

export function useBiomass(aoi: AoiRef | undefined) {
  return useQuery({
    queryKey: ["biomass", aoi && aoiKey(aoi)],
    enabled: !!aoi,
    queryFn: () => fetchMetric<BiomassEstimate>("biomass", aoi!),
  });
}

export function useAirQuality(
  aoi: AoiRef | undefined,
  gas: "NO2" | "CO" | "AER_AI" = "NO2"
) {
  return useQuery({
    queryKey: ["air-quality", aoi && aoiKey(aoi), gas],
    enabled: !!aoi,
    queryFn: () => fetchMetric<AirQualityResponse>("air-quality", aoi!, { gas }),
  });
}

export function useClimate(aoi: AoiRef | undefined) {
  return useQuery({
    queryKey: ["climate", aoi && aoiKey(aoi)],
    enabled: !!aoi,
    queryFn: () => fetchMetric<ClimateResponse>("climate", aoi!),
  });
}

export function useLandContext(aoi: AoiRef | undefined) {
  return useQuery({
    queryKey: ["land-context", aoi && aoiKey(aoi)],
    enabled: !!aoi,
    queryFn: () => fetchMetric<LandContextResponse>("land-context", aoi!),
  });
}

export function usePredictions(aoi: AoiRef | undefined) {
  return useQuery({
    queryKey: ["predictions", aoi && aoiKey(aoi)],
    enabled: !!aoi,
    queryFn: () => fetchMetric<PredictionResponse>("predictions", aoi!),
  });
}

export function fieldVisitQueryKey(aoi: AoiRef | undefined) {
  return ["field-visits", aoi && aoiKey(aoi)];
}

export function useFieldVisits(aoi: AoiRef | undefined) {
  return useQuery({
    queryKey: fieldVisitQueryKey(aoi),
    enabled: !!aoi,
    queryFn: () => fetchMetric<FieldVisitsResponse>("field-logs", aoi!),
  });
}

export function useRecentFieldVisits(limit = 8) {
  return useQuery({
    queryKey: ["field-visits", "recent", limit],
    queryFn: async () =>
      parse<FieldVisitsResponse>(await apiFetch(`field-logs?limit=${limit}`)),
    staleTime: 1000 * 60 * 5,
  });
}

export async function createFieldVisit(aoi: AoiRef, input: FieldVisitInput) {
  const siteId = await siteIdForAoi(aoi);
  return parse<FieldVisitSubmissionResponse>(
    await apiFetch("field-logs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ siteId, ...input }),
    })
  );
}

export function useAiReport(aoi: AoiRef | undefined, opts?: { enabled?: boolean }) {
  return useQuery({
    queryKey: ["ai-report", aoi && aoiKey(aoi)],
    enabled: !!aoi && (opts?.enabled ?? true),
    queryFn: () => fetchMetric<AiSiteReportResponse>("ai-report", aoi!),
    retry: false,
  });
}

export function generateAiReport(aoi: AoiRef) {
  return fetchMetric<AiSiteReportResponse>("ai-report", aoi, { refresh: "1" });
}

export function useHealth() {
  return useQuery({
    queryKey: ["health"],
    queryFn: async () => parse<{ ok: boolean }>(await apiFetch("health")),
  });
}

export function useOverviewSummary() {
  return useQuery({
    queryKey: ["overview-summary"],
    queryFn: async () => parse<OverviewSummaryResponse>(await apiFetch("overview?scope=sites")),
    staleTime: 1000 * 60 * 15,
  });
}
