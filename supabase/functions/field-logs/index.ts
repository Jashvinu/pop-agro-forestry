import { withCors } from "../_shared/cors.ts";
import { supabaseAdmin } from "../_shared/db.ts";
import { fail, ok } from "../_shared/response.ts";

const ACTIVITY_TYPES = new Set([
  "planting",
  "nursery",
  "maintenance",
  "monitoring",
  "training",
  "risk_check",
  "other",
]);

const MAINTENANCE_STATUSES = new Set([
  "not_checked",
  "healthy",
  "needs_water",
  "weeding_needed",
  "pest_or_damage",
  "follow_up_needed",
]);

type AoiRow = {
  id: string;
  slug: string;
  name: string;
  kind: string;
  is_public: boolean;
};

type VisitRow = {
  id: string;
  aoi_id: string;
  captain_name: string;
  visit_date: string;
  activity_type: string;
  tree_count: number | null;
  sapling_count: number | null;
  survival_observed_count: number | null;
  maintenance_status: string;
  risk_flags: string[] | null;
  notes: string | null;
  photos: unknown;
  evidence_status: string;
  source: string;
  created_at: string;
  aois?:
    | {
      slug: string;
      name: string;
      kind: string;
    }
    | {
      slug: string;
      name: string;
      kind: string;
    }[];
};

function cleanText(value: unknown, fallback = "") {
  return String(value ?? fallback).trim();
}

function parseDate(value: unknown) {
  const text = cleanText(value);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const date = new Date(`${text}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? null : text;
}

function optionalCount(value: unknown) {
  if (value === null || value === undefined || value === "") return null;
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric < 0) return null;
  return Math.floor(numeric);
}

function riskFlags(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value
    .map((entry) => cleanText(entry))
    .filter(Boolean)
    .slice(0, 8)
    .map((entry) => entry.slice(0, 80));
}

function sanitizeFileName(value: unknown, fallback: string) {
  const cleaned = cleanText(value, fallback)
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  return cleaned || fallback;
}

function decodePhoto(dataUrl: unknown) {
  const text = cleanText(dataUrl);
  const match = /^data:(image\/(?:png|jpeg|webp));base64,([a-z0-9+/=]+)$/i.exec(
    text,
  );
  if (!match) return null;

  const contentType = match[1].toLowerCase();
  const binary = atob(match[2]);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  if (bytes.byteLength > 5 * 1024 * 1024) return null;
  return { contentType, bytes };
}

async function resolveAoi(siteId: string): Promise<AoiRow | null> {
  const { data, error } = await supabaseAdmin
    .from("aois")
    .select("id, slug, name, kind, is_public")
    .eq("slug", siteId)
    .eq("is_public", true)
    .maybeSingle();

  if (error) throw error;
  return data as AoiRow | null;
}

function formatVisit(row: VisitRow) {
  const aoi = Array.isArray(row.aois) ? row.aois[0] : row.aois;
  return {
    id: row.id,
    aoiId: row.aoi_id,
    areaSlug: aoi?.slug ?? null,
    areaName: aoi?.name ?? null,
    areaKind: aoi?.kind ?? null,
    captainName: row.captain_name,
    visitDate: row.visit_date,
    activityType: row.activity_type,
    treeCount: row.tree_count,
    saplingCount: row.sapling_count,
    survivalObservedCount: row.survival_observed_count,
    maintenanceStatus: row.maintenance_status,
    riskFlags: row.risk_flags ?? [],
    notes: row.notes,
    photos: Array.isArray(row.photos) ? row.photos : [],
    evidenceStatus: row.evidence_status,
    source: row.source,
    createdAt: row.created_at,
  };
}

async function listVisits(req: Request) {
  const url = new URL(req.url);
  const siteId = cleanText(url.searchParams.get("siteId"));
  const limit = Math.min(
    Math.max(Number(url.searchParams.get("limit") ?? 12), 1),
    50,
  );

  let query = supabaseAdmin
    .from("field_visits")
    .select(
      "id, aoi_id, captain_name, visit_date, activity_type, tree_count, sapling_count, survival_observed_count, maintenance_status, risk_flags, notes, photos, evidence_status, source, created_at, aois!inner(slug, name, kind, is_public)",
    )
    .eq("aois.is_public", true)
    .order("visit_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(limit);

  let label = "Recent field captain logs";
  if (siteId) {
    const aoi = await resolveAoi(siteId);
    if (!aoi) return fail("Public AOI not found", 404);
    query = query.eq("aoi_id", aoi.id);
    label = aoi.name;
  }

  const { data, error } = await query;
  if (error) throw error;

  return ok({
    label,
    evidenceLabel: "Field-reported",
    visits: ((data ?? []) as unknown as VisitRow[]).map(formatVisit),
  });
}

async function uploadPhotos(aoi: AoiRow, visitId: string, photos: unknown) {
  if (!Array.isArray(photos)) return [];

  const uploaded = [];
  for (const [index, photo] of photos.slice(0, 3).entries()) {
    const decoded = decodePhoto((photo as Record<string, unknown>)?.dataUrl);
    if (!decoded) continue;

    const originalName = sanitizeFileName(
      (photo as Record<string, unknown>)?.name,
      `photo-${index + 1}`,
    );
    const extension = decoded.contentType === "image/png"
      ? "png"
      : decoded.contentType === "image/webp"
      ? "webp"
      : "jpg";
    const fileName = originalName.includes(".")
      ? originalName
      : `${originalName}.${extension}`;
    const path = `${aoi.slug}/${visitId}/${index + 1}-${fileName}`;

    const { error } = await supabaseAdmin.storage
      .from("field-photos")
      .upload(path, decoded.bytes, {
        contentType: decoded.contentType,
        upsert: false,
      });
    if (error) throw error;

    const { data } = supabaseAdmin.storage.from("field-photos").getPublicUrl(
      path,
    );
    uploaded.push({
      name: fileName,
      path,
      url: data.publicUrl,
      contentType: decoded.contentType,
      sizeBytes: decoded.bytes.byteLength,
    });
  }

  return uploaded;
}

async function createVisit(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return fail("JSON body required", 400);

  const siteId = cleanText(body.siteId);
  if (!siteId) return fail("siteId is required", 400);
  const aoi = await resolveAoi(siteId);
  if (!aoi) return fail("Public AOI not found", 404);

  const captainName = cleanText(body.captainName);
  if (!captainName) return fail("Captain name is required", 400);
  const visitDate = parseDate(body.visitDate);
  if (!visitDate) return fail("Visit date must be YYYY-MM-DD", 400);

  const activityType = cleanText(body.activityType, "monitoring");
  if (!ACTIVITY_TYPES.has(activityType)) {
    return fail("Unsupported activity type", 400);
  }

  const maintenanceStatus = cleanText(body.maintenanceStatus, "not_checked");
  if (!MAINTENANCE_STATUSES.has(maintenanceStatus)) {
    return fail("Unsupported maintenance status", 400);
  }

  const visitId = crypto.randomUUID();
  const photos = await uploadPhotos(aoi, visitId, body.photoDataUrls);
  const notes = cleanText(body.notes).slice(0, 3000) || null;

  const { data, error } = await supabaseAdmin
    .from("field_visits")
    .insert({
      id: visitId,
      aoi_id: aoi.id,
      captain_name: captainName.slice(0, 120),
      visit_date: visitDate,
      activity_type: activityType,
      tree_count: optionalCount(body.treeCount),
      sapling_count: optionalCount(body.saplingCount),
      survival_observed_count: optionalCount(body.survivalObservedCount),
      maintenance_status: maintenanceStatus,
      risk_flags: riskFlags(body.riskFlags),
      notes,
      photos,
      evidence_status: "field_reported",
      source: "captain_workspace",
    })
    .select(
      "id, aoi_id, captain_name, visit_date, activity_type, tree_count, sapling_count, survival_observed_count, maintenance_status, risk_flags, notes, photos, evidence_status, source, created_at, aois!inner(slug, name, kind)",
    )
    .single();

  if (error) throw error;

  return ok({
    label: aoi.name,
    evidenceLabel: "Field-reported",
    visit: formatVisit(data as unknown as VisitRow),
  }, 201);
}

Deno.serve(withCors(async (req) => {
  try {
    if (req.method === "GET") return await listVisits(req);
    if (req.method === "POST") return await createVisit(req);
    return fail("GET or POST required", 405);
  } catch (error) {
    return fail(
      error instanceof Error ? error.message : "field-logs failed",
      500,
    );
  }
}));
