import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Trash2 } from "lucide-react";

import { api, apiErrorMessage, METRIC_KINDS, type CreateMetricInput, type MachineType, type MachineTypeMetric, type MetricKind } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const KIND_LABELS: Record<MetricKind, string> = {
  analog: "Analog (random walk)",
  state: "State (mutually exclusive flag)",
  cycle_edge: "Cycle edge (pulses at batch start/end)",
  cycle_trend: "Cycle trend (ramps across a batch)",
};

export function MachineTypeDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [machineTypes, setMachineTypes] = useState<MachineType[]>([]);
  const [metrics, setMetrics] = useState<MachineTypeMetric[]>([]);

  const [metricId, setMetricId] = useState("");
  const [unit, setUnit] = useState("");
  const [min, setMin] = useState("0");
  const [max, setMax] = useState("100");
  const [kind, setKind] = useState<MetricKind>("analog");
  const [nominal, setNominal] = useState("0");
  const [variance, setVariance] = useState("0");
  const [group, setGroup] = useState("");
  const [edge, setEdge] = useState<"start" | "end">("start");
  const [trendFrom, setTrendFrom] = useState("");
  const [trendTo, setTrendTo] = useState("");
  const [noise, setNoise] = useState("0");

  const [batchCycleTicks, setBatchCycleTicks] = useState("");
  const [ticksError, setTicksError] = useState<string | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(null);

  const machineType = machineTypes.find((mt) => mt.id === id);
  const needsBatchCycleTicks = kind === "cycle_edge" || kind === "cycle_trend";

  function reload() {
    if (!id) return;
    setListError(null);
    Promise.all([api.machineTypes.list().then(setMachineTypes), api.machineTypes.metrics.list(id).then(setMetrics)]).catch((err) =>
      setListError(apiErrorMessage(err))
    );
  }

  useEffect(reload, [id]);

  useEffect(() => {
    setBatchCycleTicks(machineType?.batch_cycle_ticks != null ? String(machineType.batch_cycle_ticks) : "");
  }, [machineType?.batch_cycle_ticks]);

  function trendEndpoint(raw: string): number | string {
    const n = Number(raw);
    return raw.trim() !== "" && !Number.isNaN(n) ? n : raw;
  }

  async function handleSaveBatchCycleTicks(e: React.FormEvent) {
    e.preventDefault();
    if (!id) return;
    setTicksError(null);
    try {
      await api.machineTypes.update(id, { batch_cycle_ticks: batchCycleTicks.trim() === "" ? null : Number(batchCycleTicks) });
      reload();
    } catch (err) {
      setTicksError(apiErrorMessage(err));
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!id) return;
    setError(null);
    try {
      const base = { metric_id: metricId, unit, min: Number(min), max: Number(max) };
      let payload: CreateMetricInput;
      if (kind === "analog") payload = { ...base, kind, nominal: Number(nominal), variance: Number(variance) };
      else if (kind === "state") payload = { ...base, kind, group };
      else if (kind === "cycle_edge") payload = { ...base, kind, edge };
      else payload = { ...base, kind, trend_from: trendEndpoint(trendFrom), trend_to: trendEndpoint(trendTo), noise: Number(noise) };

      await api.machineTypes.metrics.create(id, payload);
      setMetricId("");
      setUnit("");
      reload();
    } catch (err) {
      setError(apiErrorMessage(err));
    }
  }

  async function handleRemove(metricId: string) {
    try {
      await api.machineTypes.metrics.remove(metricId);
      reload();
    } catch (err) {
      setError(apiErrorMessage(err));
    }
  }

  return (
    <div className="mx-auto max-w-3xl p-8 space-y-6">
      <Link className="text-sm underline text-muted-foreground" to="/machine-types">
        ← Machine Types
      </Link>
      <div>
        <h1 className="text-2xl font-heading font-semibold">{machineType?.name ?? "…"}</h1>
        <p className="text-sm text-muted-foreground font-mono">{machineType?.key}</p>
      </div>
      {listError && <p className="text-sm text-destructive">Could not load this page — {listError}</p>}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Batch cycle length</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSaveBatchCycleTicks} className="flex items-end gap-3">
            <div className="flex-1 space-y-1.5">
              <Label htmlFor="batch-cycle-ticks">Batch cycle ticks</Label>
              <Input
                id="batch-cycle-ticks"
                type="number"
                min={2}
                value={batchCycleTicks}
                onChange={(e) => setBatchCycleTicks(e.target.value)}
                placeholder="required only if this type has cycle_edge/cycle_trend metrics"
              />
            </div>
            <Button type="submit" variant="secondary">
              Save
            </Button>
          </form>
          <p className="text-xs text-muted-foreground mt-2">
            Shared cycle length (in ticks, at each device's own interval) used by every cycle_edge/cycle_trend metric below.
          </p>
          {ticksError && <p className="text-sm text-destructive mt-2">{ticksError}</p>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">New metric</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreate} className="space-y-3">
            <div className="grid grid-cols-4 gap-3 items-end">
              <div className="space-y-1.5">
                <Label htmlFor="metric-id">Metric ID</Label>
                <Input id="metric-id" value={metricId} onChange={(e) => setMetricId(e.target.value)} placeholder="current_moisture_pct" required />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="unit">Unit</Label>
                <Input id="unit" value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="percent" required />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="min">Min</Label>
                <Input id="min" type="number" value={min} onChange={(e) => setMin(e.target.value)} required />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="max">Max</Label>
                <Input id="max" type="number" value={max} onChange={(e) => setMax(e.target.value)} required />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Kind</Label>
              <Select value={kind} onValueChange={(v) => v && setKind(v as MetricKind)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {METRIC_KINDS.map((k) => (
                    <SelectItem key={k} value={k}>
                      {KIND_LABELS[k]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {kind === "analog" && (
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="nominal">Nominal</Label>
                  <Input id="nominal" type="number" value={nominal} onChange={(e) => setNominal(e.target.value)} required />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="variance">Variance</Label>
                  <Input id="variance" type="number" value={variance} onChange={(e) => setVariance(e.target.value)} required />
                </div>
              </div>
            )}

            {kind === "state" && (
              <div className="space-y-1.5">
                <Label htmlFor="group">Group (mutual-exclusion name)</Label>
                <Input id="group" value={group} onChange={(e) => setGroup(e.target.value)} placeholder="fan_state" required />
              </div>
            )}

            {kind === "cycle_edge" && (
              <div className="space-y-1.5">
                <Label>Edge</Label>
                <Select value={edge} onValueChange={(v) => v && setEdge(v as "start" | "end")}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="start">start</SelectItem>
                    <SelectItem value="end">end</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}

            {kind === "cycle_trend" && (
              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="trend-from">Trend from</Label>
                  <Input id="trend-from" value={trendFrom} onChange={(e) => setTrendFrom(e.target.value)} placeholder="number or another metric id" required />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="trend-to">Trend to</Label>
                  <Input id="trend-to" value={trendTo} onChange={(e) => setTrendTo(e.target.value)} placeholder="number or another metric id" required />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="noise">Noise</Label>
                  <Input id="noise" type="number" value={noise} onChange={(e) => setNoise(e.target.value)} />
                </div>
              </div>
            )}

            {needsBatchCycleTicks && !machineType?.batch_cycle_ticks && (
              <p className="text-sm text-destructive">
                This machine type has no batch cycle ticks set yet — set it above before adding this metric.
              </p>
            )}

            <Button type="submit">Add metric</Button>
          </form>
          {error && <p className="text-sm text-destructive mt-2">{error}</p>}
        </CardContent>
      </Card>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Metric ID</TableHead>
            <TableHead>Kind</TableHead>
            <TableHead>Unit</TableHead>
            <TableHead>Min</TableHead>
            <TableHead>Max</TableHead>
            <TableHead>Shape</TableHead>
            <TableHead />
          </TableRow>
        </TableHeader>
        <TableBody>
          {metrics.length === 0 ? (
            <TableRow>
              <TableCell colSpan={7} className="text-muted-foreground">
                No metrics defined yet.
              </TableCell>
            </TableRow>
          ) : (
            metrics.map((m) => (
              <TableRow key={m.id}>
                <TableCell className="font-mono text-xs">{m.metric_id}</TableCell>
                <TableCell className="text-xs">{m.kind}</TableCell>
                <TableCell>{m.unit}</TableCell>
                <TableCell>{m.min}</TableCell>
                <TableCell>{m.max}</TableCell>
                <TableCell className="text-xs text-muted-foreground font-mono">
                  {m.kind === "analog" && `nominal=${m.nominal} variance=${m.variance}`}
                  {m.kind === "state" && `group=${m.group_name}`}
                  {m.kind === "cycle_edge" && `edge=${m.edge}`}
                  {m.kind === "cycle_trend" && `${m.trend_from} → ${m.trend_to} (±${m.noise})`}
                </TableCell>
                <TableCell>
                  <Button size="icon" variant="ghost" onClick={() => handleRemove(m.id)}>
                    <Trash2 className="size-4" />
                  </Button>
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </div>
  );
}
