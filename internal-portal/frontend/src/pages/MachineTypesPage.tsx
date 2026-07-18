import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { api, apiErrorMessage, type MachineType } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export function MachineTypesPage() {
  const [types, setTypes] = useState<MachineType[]>([]);
  const [key, setKey] = useState("");
  const [name, setName] = useState("");
  const [batchCycleTicks, setBatchCycleTicks] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  function reload() {
    setLoading(true);
    setListError(null);
    api.machineTypes
      .list()
      .then(setTypes)
      .catch((err) => setListError(apiErrorMessage(err)))
      .finally(() => setLoading(false));
  }

  useEffect(reload, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await api.machineTypes.create({
        key,
        name,
        batch_cycle_ticks: batchCycleTicks.trim() === "" ? undefined : Number(batchCycleTicks),
      });
      setKey("");
      setName("");
      setBatchCycleTicks("");
      reload();
    } catch (err) {
      setError(apiErrorMessage(err));
    }
  }

  return (
    <div className="mx-auto max-w-3xl p-8 space-y-6">
      <div>
        <h1 className="text-2xl font-heading font-semibold">Machine Types</h1>
        <p className="text-sm text-muted-foreground">
          Global reference data — matches the <code>machine_type</code> keys in mock-data-generator's config.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>New machine type</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreate} className="flex items-end gap-3">
            <div className="flex-1 space-y-1.5">
              <Label htmlFor="key">Key</Label>
              <Input id="key" value={key} onChange={(e) => setKey(e.target.value)} placeholder="tea_withering" required />
            </div>
            <div className="flex-1 space-y-1.5">
              <Label htmlFor="mt-name">Name</Label>
              <Input id="mt-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Tea Withering System" required />
            </div>
            <div className="w-40 space-y-1.5">
              <Label htmlFor="mt-batch-cycle-ticks">Batch cycle ticks</Label>
              <Input
                id="mt-batch-cycle-ticks"
                type="number"
                min={2}
                value={batchCycleTicks}
                onChange={(e) => setBatchCycleTicks(e.target.value)}
                placeholder="optional"
              />
            </div>
            <Button type="submit">Create</Button>
          </form>
          {error && <p className="text-sm text-destructive mt-2">{error}</p>}
        </CardContent>
      </Card>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Key</TableHead>
            <TableHead>Name</TableHead>
            <TableHead>Batch cycle ticks</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {loading ? (
            <TableRow>
              <TableCell colSpan={3}>Loading…</TableCell>
            </TableRow>
          ) : listError ? (
            <TableRow>
              <TableCell colSpan={3} className="text-destructive">
                Could not load machine types — {listError}
              </TableCell>
            </TableRow>
          ) : types.length === 0 ? (
            <TableRow>
              <TableCell colSpan={3} className="text-muted-foreground">
                No machine types yet.
              </TableCell>
            </TableRow>
          ) : (
            types.map((t) => (
              <TableRow key={t.id}>
                <TableCell className="font-mono text-xs">{t.key}</TableCell>
                <TableCell>
                  <Link className="underline" to={`/machine-types/${t.id}`}>
                    {t.name}
                  </Link>
                </TableCell>
                <TableCell className="text-muted-foreground">{t.batch_cycle_ticks ?? "—"}</TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </div>
  );
}
