import { useEffect } from "react";
import { CircleMarker, MapContainer, Popup, TileLayer, Circle, useMap } from "react-leaflet";
import L from "leaflet";
import { Link } from "react-router-dom";
import { Site } from "@/data/sites";

const COUNTRY_COLOR: Record<string, string> = {
  MW: "#15803d",
  ZM: "#0e7490",
  IN: "#6f4e2e",
};

function FitBounds({ sites, padding = 40 }: { sites: Site[]; padding?: number }) {
  const map = useMap();
  useEffect(() => {
    if (!sites.length) return;
    if (sites.length === 1) {
      map.setView([sites[0].lat, sites[0].lon], 14);
      return;
    }
    const bounds = L.latLngBounds(sites.map((s) => [s.lat, s.lon] as [number, number]));
    map.fitBounds(bounds, { padding: [padding, padding] });
  }, [map, sites, padding]);
  return null;
}

export interface SiteMapProps {
  sites: Site[];
  activeId?: string;
  showBuffer?: boolean;
  height?: string;
}

export function SiteMap({ sites, activeId, showBuffer = false, height = "420px" }: SiteMapProps) {
  return (
    <div className="rounded-lg overflow-hidden border" style={{ height }}>
      <MapContainer
        center={[0, 30]}
        zoom={2}
        scrollWheelZoom
        style={{ height: "100%", width: "100%" }}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <FitBounds sites={sites} />
        {sites.map((site) => {
          const isActive = site.id === activeId;
          const color = COUNTRY_COLOR[site.country] ?? "#374151";
          return (
            <CircleMarker
              key={site.id}
              center={[site.lat, site.lon]}
              radius={isActive ? 10 : 7}
              pathOptions={{
                color: "#fff",
                weight: 2,
                fillColor: color,
                fillOpacity: 0.95,
              }}
            >
              <Popup>
                <div className="space-y-1 text-sm">
                  <div className="font-semibold">{site.name}</div>
                  <div className="text-muted-foreground">
                    {site.region}, {site.countryName}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {site.lat.toFixed(5)}, {site.lon.toFixed(5)}
                  </div>
                  <Link
                    to={`/sites/${site.id}`}
                    className="text-primary underline text-xs inline-block mt-1"
                  >
                    Open dashboard →
                  </Link>
                </div>
              </Popup>
            </CircleMarker>
          );
        })}
        {showBuffer &&
          sites
            .filter((s) => s.id === activeId)
            .map((s) => (
              <Circle
                key={`buf-${s.id}`}
                center={[s.lat, s.lon]}
                radius={s.bufferMeters}
                pathOptions={{
                  color: COUNTRY_COLOR[s.country] ?? "#374151",
                  fillOpacity: 0.08,
                  weight: 1,
                }}
              />
            ))}
      </MapContainer>
    </div>
  );
}
