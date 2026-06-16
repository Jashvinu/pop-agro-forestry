import type { PolygonGeometry } from "@/types/aoi";

export interface SavedPolygon {
  id: string;
  name: string;
  geometry: PolygonGeometry;
  createdAt: number;
}

const KEY = "pop-agro:polygons";

function read(): SavedPolygon[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function write(list: SavedPolygon[]): void {
  localStorage.setItem(KEY, JSON.stringify(list));
}

export function listPolygons(): SavedPolygon[] {
  return read().sort((a, b) => b.createdAt - a.createdAt);
}

export function savePolygon(name: string, geometry: PolygonGeometry): SavedPolygon {
  const list = read();
  const entry: SavedPolygon = {
    id: `poly-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: name.trim() || "Untitled area",
    geometry,
    createdAt: Date.now(),
  };
  write([entry, ...list]);
  return entry;
}

export function deletePolygon(id: string): void {
  write(read().filter((p) => p.id !== id));
}

export function renamePolygon(id: string, name: string): void {
  write(read().map((p) => (p.id === id ? { ...p, name: name.trim() || p.name } : p)));
}
