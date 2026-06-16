export interface PolygonGeometry {
  type: "Polygon";
  coordinates: number[][][];
}

export type AoiRef =
  | { kind: "site"; siteId: string }
  | { kind: "polygon"; id: string; geometry: PolygonGeometry; name?: string };

/**
 * Everything a metric panel needs: the AOI to query plus display metadata.
 */
export interface AoiContext {
  ref: AoiRef;
  label: string;
  /** Optional planting date — drives the reference line on charts. Sites only. */
  plantingDate?: string;
  /** Human-readable extent, e.g. "500 m buffer" or "12.4 ha polygon". */
  extentLabel?: string;
}

export function aoiKey(ref: AoiRef): string {
  return ref.kind === "site" ? `site:${ref.siteId}` : `poly:${ref.id}`;
}
