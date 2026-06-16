import { useMemo, useState } from "react";
import type { FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Camera,
  ClipboardCheck,
  Eye,
  Loader2,
  ShieldAlert,
  Sprout,
  Upload,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  createFieldVisit,
  fieldVisitQueryKey,
  useFieldVisits,
} from "@/services/api";
import type { AoiContext } from "@/types/aoi";
import type {
  FieldVisit,
  FieldVisitActivityType,
  FieldVisitMaintenanceStatus,
  FieldVisitPhotoInput,
} from "@/types/metrics";

const ACTIVITY_OPTIONS: { value: FieldVisitActivityType; label: string }[] = [
  { value: "monitoring", label: "Monitoring" },
  { value: "planting", label: "Planting" },
  { value: "nursery", label: "Nursery" },
  { value: "maintenance", label: "Maintenance" },
  { value: "training", label: "Training" },
  { value: "risk_check", label: "Risk check" },
  { value: "other", label: "Other" },
];

const MAINTENANCE_OPTIONS: { value: FieldVisitMaintenanceStatus; label: string }[] = [
  { value: "not_checked", label: "Not checked" },
  { value: "healthy", label: "Healthy" },
  { value: "needs_water", label: "Needs water" },
  { value: "weeding_needed", label: "Weeding needed" },
  { value: "pest_or_damage", label: "Pest or damage" },
  { value: "follow_up_needed", label: "Follow-up needed" },
];

const today = () => new Date().toISOString().slice(0, 10);

function numberOrNull(value: string) {
  if (!value.trim()) return null;
  const numeric = Number(value);
  return Number.isFinite(numeric) && numeric >= 0 ? Math.floor(numeric) : null;
}

function fileToDataUrl(file: File): Promise<FieldVisitPhotoInput> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve({ name: file.name, dataUrl: String(reader.result) });
    reader.onerror = () => reject(reader.error ?? new Error("Photo read failed"));
    reader.readAsDataURL(file);
  });
}

function formatDate(date: string) {
  return new Date(`${date}T00:00:00`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function labelFor<T extends string>(items: { value: T; label: string }[], value: T) {
  return items.find((item) => item.value === value)?.label ?? value;
}

function VisitCard({ visit }: { visit: FieldVisit }) {
  return (
    <article className="border bg-background p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="outline" className="rounded-sm">
          Field-reported
        </Badge>
        <span className="text-xs font-semibold text-muted-foreground">
          {formatDate(visit.visitDate)}
        </span>
        <span className="text-xs font-semibold text-muted-foreground">
          {visit.captainName}
        </span>
      </div>
      <div className="mt-2 text-sm font-bold">
        {labelFor(ACTIVITY_OPTIONS, visit.activityType)} ·{" "}
        {labelFor(MAINTENANCE_OPTIONS, visit.maintenanceStatus)}
      </div>
      <div className="mt-2 grid gap-2 text-xs sm:grid-cols-3">
        <span className="rounded-sm border bg-muted/10 px-2 py-1">
          Trees: <strong>{visit.treeCount ?? "—"}</strong>
        </span>
        <span className="rounded-sm border bg-muted/10 px-2 py-1">
          Saplings: <strong>{visit.saplingCount ?? "—"}</strong>
        </span>
        <span className="rounded-sm border bg-muted/10 px-2 py-1">
          Seen alive: <strong>{visit.survivalObservedCount ?? "—"}</strong>
        </span>
      </div>
      {visit.notes && (
        <p className="mt-3 text-xs leading-relaxed text-muted-foreground">{visit.notes}</p>
      )}
      {visit.riskFlags.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {visit.riskFlags.map((flag) => (
            <span key={flag} className="rounded-sm border border-warning/30 bg-warning/10 px-2 py-1 text-[11px] font-semibold">
              {flag}
            </span>
          ))}
        </div>
      )}
      {visit.photos.length > 0 && (
        <div className="mt-3 flex gap-2 overflow-x-auto">
          {visit.photos.map((photo) => (
            <a
              key={photo.url}
              href={photo.url}
              target="_blank"
              rel="noreferrer"
              className="block h-16 w-20 shrink-0 overflow-hidden rounded-sm border bg-muted"
            >
              <img src={photo.url} alt={photo.name} className="h-full w-full object-cover" />
            </a>
          ))}
        </div>
      )}
    </article>
  );
}

export function FieldVisitPanel({ aoi }: { aoi: AoiContext }) {
  const queryClient = useQueryClient();
  const visits = useFieldVisits(aoi.ref);
  const [captainName, setCaptainName] = useState("");
  const [visitDate, setVisitDate] = useState(today());
  const [activityType, setActivityType] = useState<FieldVisitActivityType>("monitoring");
  const [treeCount, setTreeCount] = useState("");
  const [saplingCount, setSaplingCount] = useState("");
  const [survivalObservedCount, setSurvivalObservedCount] = useState("");
  const [maintenanceStatus, setMaintenanceStatus] =
    useState<FieldVisitMaintenanceStatus>("not_checked");
  const [riskFlags, setRiskFlags] = useState("");
  const [notes, setNotes] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [savedMessage, setSavedMessage] = useState("");

  const latest = visits.data?.visits?.[0] ?? null;
  const previewFlags = useMemo(
    () =>
      riskFlags
        .split(",")
        .map((flag) => flag.trim())
        .filter(Boolean)
        .slice(0, 8),
    [riskFlags]
  );

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSavedMessage("");
    setSaving(true);

    try {
      const photoDataUrls = await Promise.all(files.slice(0, 3).map(fileToDataUrl));
      const response = await createFieldVisit(aoi.ref, {
        captainName,
        visitDate,
        activityType,
        treeCount: numberOrNull(treeCount),
        saplingCount: numberOrNull(saplingCount),
        survivalObservedCount: numberOrNull(survivalObservedCount),
        maintenanceStatus,
        riskFlags: previewFlags,
        notes: notes.trim() || null,
        photoDataUrls,
      });

      setSavedMessage(`Submitted ${response.visit.areaName ?? aoi.label} as field-reported evidence.`);
      setTreeCount("");
      setSaplingCount("");
      setSurvivalObservedCount("");
      setRiskFlags("");
      setNotes("");
      setFiles([]);
      await visits.refetch();
      queryClient.invalidateQueries({ queryKey: fieldVisitQueryKey(aoi.ref) });
      queryClient.invalidateQueries({ queryKey: ["field-visits", "recent"] });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Field log submission failed");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="grid gap-3 border bg-card p-3 lg:grid-cols-[280px_minmax(0,1fr)_300px]">
      <aside className="border-b pb-3 lg:border-b-0 lg:border-r lg:pb-0 lg:pr-3">
        <div className="flex items-center gap-2 text-sm font-bold">
          <ClipboardCheck className="h-4 w-4" />
          Captain visit log
        </div>
        <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
          Area: <strong className="text-foreground">{aoi.label}</strong>
          {aoi.extentLabel ? ` · ${aoi.extentLabel}` : ""}
        </p>
        <div className="mt-4 space-y-2 text-xs">
          <div className="flex gap-2 rounded-sm border bg-background p-2">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
            <span>
              Logs are field-reported evidence for stakeholders. They do not verify survival,
              removals, or additionality by themselves.
            </span>
          </div>
          <div className="flex gap-2 rounded-sm border bg-background p-2">
            <Eye className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            <span>After submit, this area is synced to Supabase and can be shown read-only.</span>
          </div>
        </div>
      </aside>

      <form className="grid gap-3" onSubmit={submit}>
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          <label className="text-xs font-semibold text-muted-foreground">
            Captain name
            <Input
              value={captainName}
              onChange={(event) => setCaptainName(event.target.value)}
              className="mt-1 h-9 rounded-sm text-xs"
              required
              maxLength={120}
              placeholder="Name"
            />
          </label>
          <label className="text-xs font-semibold text-muted-foreground">
            Visit date
            <Input
              type="date"
              value={visitDate}
              onChange={(event) => setVisitDate(event.target.value)}
              className="mt-1 h-9 rounded-sm text-xs"
              required
            />
          </label>
          <label className="text-xs font-semibold text-muted-foreground">
            Activity
            <select
              value={activityType}
              onChange={(event) => setActivityType(event.target.value as FieldVisitActivityType)}
              className="mt-1 h-9 w-full rounded-sm border bg-background px-2 text-xs"
            >
              {ACTIVITY_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-semibold text-muted-foreground">
            Maintenance
            <select
              value={maintenanceStatus}
              onChange={(event) =>
                setMaintenanceStatus(event.target.value as FieldVisitMaintenanceStatus)
              }
              className="mt-1 h-9 w-full rounded-sm border bg-background px-2 text-xs"
            >
              {MAINTENANCE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="grid gap-2 sm:grid-cols-3">
          <label className="text-xs font-semibold text-muted-foreground">
            Trees counted
            <Input
              type="number"
              min="0"
              value={treeCount}
              onChange={(event) => setTreeCount(event.target.value)}
              className="mt-1 h-9 rounded-sm text-xs"
              placeholder="Optional"
            />
          </label>
          <label className="text-xs font-semibold text-muted-foreground">
            Saplings added
            <Input
              type="number"
              min="0"
              value={saplingCount}
              onChange={(event) => setSaplingCount(event.target.value)}
              className="mt-1 h-9 rounded-sm text-xs"
              placeholder="Optional"
            />
          </label>
          <label className="text-xs font-semibold text-muted-foreground">
            Seen alive
            <Input
              type="number"
              min="0"
              value={survivalObservedCount}
              onChange={(event) => setSurvivalObservedCount(event.target.value)}
              className="mt-1 h-9 rounded-sm text-xs"
              placeholder="Observed count"
            />
          </label>
        </div>

        <label className="text-xs font-semibold text-muted-foreground">
          Risk notes
          <Input
            value={riskFlags}
            onChange={(event) => setRiskFlags(event.target.value)}
            className="mt-1 h-9 rounded-sm text-xs"
            placeholder="water stress, grazing, fire risk"
          />
        </label>

        <label className="text-xs font-semibold text-muted-foreground">
          Field note
          <textarea
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            className="mt-1 min-h-[82px] w-full rounded-sm border bg-background px-3 py-2 text-xs text-foreground shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
            maxLength={3000}
            placeholder="What changed on the ground?"
          />
        </label>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-sm border bg-background px-3 text-xs font-semibold shadow-sm">
            <Upload className="h-3.5 w-3.5" />
            Photos
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              multiple
              className="sr-only"
              onChange={(event) => setFiles(Array.from(event.target.files ?? []).slice(0, 3))}
            />
          </label>
          <span className="text-xs text-muted-foreground">
            {files.length ? `${files.length} selected` : "Optional, up to 3 images"}
          </span>
          <Button type="submit" size="sm" className="ml-auto h-9 rounded-sm" disabled={saving}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sprout className="h-4 w-4" />}
            Submit field log
          </Button>
        </div>

        {error && <div className="rounded-sm border border-destructive/30 bg-destructive/10 p-2 text-xs">{error}</div>}
        {savedMessage && (
          <div className="rounded-sm border border-success/30 bg-success/10 p-2 text-xs">
            {savedMessage}
          </div>
        )}
      </form>

      <aside className="border-t pt-3 lg:border-l lg:border-t-0 lg:pl-3 lg:pt-0">
        <div className="flex items-center gap-2 text-sm font-bold">
          <Camera className="h-4 w-4" />
          Stakeholder preview
        </div>
        <div className="mt-3 rounded-sm border bg-background p-3 text-xs">
          <Badge variant="outline" className="rounded-sm">
            Field-reported
          </Badge>
          <div className="mt-2 font-bold">{labelFor(ACTIVITY_OPTIONS, activityType)}</div>
          <p className="mt-1 leading-relaxed text-muted-foreground">
            {notes.trim() || "The submitted note will appear here as ground context."}
          </p>
          {previewFlags.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1">
              {previewFlags.map((flag) => (
                <span key={flag} className="rounded-sm border px-2 py-1 text-[11px]">
                  {flag}
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="mt-4 text-xs font-bold">Latest logs</div>
        <div className="mt-2 max-h-[360px] space-y-2 overflow-y-auto pr-1">
          {visits.isLoading && (
            <div className="rounded-sm border border-dashed p-3 text-xs text-muted-foreground">
              Loading field logs...
            </div>
          )}
          {visits.isError && (
            <div className="rounded-sm border border-dashed p-3 text-xs text-muted-foreground">
              Field logs unavailable.
            </div>
          )}
          {latest ? (
            visits.data?.visits.map((visit) => <VisitCard key={visit.id} visit={visit} />)
          ) : (
            !visits.isLoading && (
              <div className="rounded-sm border border-dashed p-3 text-xs text-muted-foreground">
                No field logs have been submitted for this area yet.
              </div>
            )
          )}
        </div>
      </aside>
    </section>
  );
}
