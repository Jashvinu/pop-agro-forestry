import { useEffect } from "react";
import {
  CircleMarker,
  MapContainer,
  Polygon,
  Polyline,
  TileLayer,
  useMap,
  useMapEvents,
} from "react-leaflet";
import { SITES } from "@/data/sites";

export type LatLng = [number, number];

function ClickCapture({
  enabled,
  onClick,
}: {
  enabled: boolean;
  onClick: (p: LatLng) => void;
}) {
  useMapEvents({
    click(e) {
      if (enabled) onClick([e.latlng.lat, e.latlng.lng]);
    },
  });
  return null;
}

function FlyTo({ target }: { target: { lat: number; lon: number; zoom: number } | null }) {
  const map = useMap();
  useEffect(() => {
    if (target) map.flyTo([target.lat, target.lon], target.zoom, { duration: 1 });
  }, [map, target]);
  return null;
}

export interface PolygonDrawProps {
  vertices: LatLng[];
  drawing: boolean;
  done: boolean;
  onAddVertex: (p: LatLng) => void;
  flyTarget: { lat: number; lon: number; zoom: number } | null;
  height?: string;
}

export function PolygonDraw({
  vertices,
  drawing,
  done,
  onAddVertex,
  flyTarget,
  height = "460px",
}: PolygonDrawProps) {
  return (
    <div
      className="rounded-lg overflow-hidden border"
      style={{ height, cursor: drawing ? "crosshair" : "grab" }}
    >
      <MapContainer
        center={[-12, 40]}
        zoom={4}
        scrollWheelZoom
        doubleClickZoom={false}
        style={{ height: "100%", width: "100%" }}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <ClickCapture enabled={drawing} onClick={onAddVertex} />
        <FlyTo target={flyTarget} />

        {/* POP reference pins */}
        {SITES.map((s) => (
          <CircleMarker
            key={s.id}
            center={[s.lat, s.lon]}
            radius={4}
            pathOptions={{ color: "#fff", weight: 1, fillColor: "#64748b", fillOpacity: 0.7 }}
          />
        ))}

        {/* in-progress edges */}
        {drawing && vertices.length >= 2 && (
          <Polyline
            positions={vertices}
            pathOptions={{ color: "#2f8a4b", weight: 2, dashArray: "5 5" }}
          />
        )}

        {/* finished polygon */}
        {done && vertices.length >= 3 && (
          <Polygon
            positions={vertices}
            pathOptions={{ color: "#2f8a4b", weight: 2, fillColor: "#9ecf97", fillOpacity: 0.28 }}
          />
        )}

        {/* vertices */}
        {vertices.map((v, i) => (
          <CircleMarker
            key={`v-${i}`}
            center={v}
            radius={5}
            pathOptions={{
              color: "#fff",
              weight: 2,
              fillColor: i === 0 ? "#6f4e2e" : "#2f8a4b",
              fillOpacity: 1,
            }}
          />
        ))}
      </MapContainer>
    </div>
  );
}
