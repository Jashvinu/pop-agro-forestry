export type GeoJsonPolygon = { type: "Polygon"; coordinates: number[][][] };

function visitCoords(coords: unknown, cb: (lon: number, lat: number) => void) {
  if (!Array.isArray(coords)) return;
  if (typeof coords[0] === "number" && typeof coords[1] === "number") {
    cb(Number(coords[0]), Number(coords[1]));
    return;
  }
  coords.forEach((child) => visitCoords(child, cb));
}

export function boundsFromGeometry(geometry: GeoJsonPolygon): [[number, number], [number, number]] {
  let west = Infinity;
  let south = Infinity;
  let east = -Infinity;
  let north = -Infinity;
  visitCoords(geometry.coordinates, (lon, lat) => {
    west = Math.min(west, lon);
    east = Math.max(east, lon);
    south = Math.min(south, lat);
    north = Math.max(north, lat);
  });
  return [[south, west], [north, east]];
}

export function yyyyMm(date: string) {
  return date.slice(0, 7);
}

