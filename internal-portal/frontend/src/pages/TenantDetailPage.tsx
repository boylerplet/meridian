import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";

import { api, apiErrorMessage, type Device, type MachineType, type Region, type Site, type Tenant } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const NO_REGION = "__none__";

export function TenantDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [tenant, setTenant] = useState<Tenant | null>(null);
  const [regions, setRegions] = useState<Region[]>([]);
  const [sites, setSites] = useState<Site[]>([]);
  const [devices, setDevices] = useState<Device[]>([]);
  const [machineTypes, setMachineTypes] = useState<MachineType[]>([]);

  const [regionName, setRegionName] = useState("");

  const [siteName, setSiteName] = useState("");
  const [siteRegionId, setSiteRegionId] = useState<string>(NO_REGION);

  const [deviceName, setDeviceName] = useState("");
  const [nodeId, setNodeId] = useState("");
  const [intervalSeconds, setIntervalSeconds] = useState("60");
  const [siteId, setSiteId] = useState<string>("");
  const [machineTypeId, setMachineTypeId] = useState<string>("");

  const [pageError, setPageError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  function reload() {
    if (!id) return;
    setPageError(null);
    Promise.all([
      api.tenants.get(id).then(setTenant),
      api.regions.list(id).then(setRegions),
      api.sites.list(id).then(setSites),
      api.devices.list(id).then(setDevices),
      api.machineTypes.list().then(setMachineTypes),
    ]).catch((err) => setPageError(apiErrorMessage(err)));
  }

  useEffect(reload, [id]);

  async function handleCreateRegion(e: React.FormEvent) {
    e.preventDefault();
    if (!id) return;
    setFormError(null);
    try {
      await api.regions.create(id, { name: regionName });
      setRegionName("");
      reload();
    } catch (err) {
      setFormError(apiErrorMessage(err));
    }
  }

  async function handleCreateSite(e: React.FormEvent) {
    e.preventDefault();
    if (!id) return;
    setFormError(null);
    try {
      // region_id stays null unless a region was explicitly picked — sites are
      // Site-only by default, Region is opt-in per client/site (see frontend-requirements.md).
      await api.sites.create(id, { name: siteName, region_id: siteRegionId === NO_REGION ? null : siteRegionId });
      setSiteName("");
      setSiteRegionId(NO_REGION);
      reload();
    } catch (err) {
      setFormError(apiErrorMessage(err));
    }
  }

  async function handleCreateDevice(e: React.FormEvent) {
    e.preventDefault();
    if (!id || !siteId || !machineTypeId) return;
    setFormError(null);
    try {
      await api.devices.create(id, {
        name: deviceName,
        node_id: nodeId,
        site_id: siteId,
        machine_type_id: machineTypeId,
        interval_seconds: Number(intervalSeconds),
      });
      setDeviceName("");
      setNodeId("");
      reload();
    } catch (err) {
      setFormError(apiErrorMessage(err));
    }
  }

  async function toggleEnabled(device: Device) {
    try {
      await api.devices.setEnabled(device.id, !device.enabled);
      reload();
    } catch (err) {
      setPageError(apiErrorMessage(err));
    }
  }

  const siteName_ = (siteIdVal: string) => sites.find((s) => s.id === siteIdVal)?.name ?? siteIdVal;
  const regionName_ = (regionId: string | null) => (regionId ? regions.find((r) => r.id === regionId)?.name ?? regionId : null);

  return (
    <div className="mx-auto max-w-4xl p-8 space-y-8">
      <Link className="text-sm underline text-muted-foreground" to="/">
        ← Tenants
      </Link>
      <h1 className="text-2xl font-heading font-semibold">{tenant?.name ?? "…"}</h1>
      {pageError && <p className="text-sm text-destructive">Could not load this page — {pageError}</p>}
      {formError && <p className="text-sm text-destructive">{formError}</p>}

      <section className="space-y-3">
        <h2 className="text-lg font-heading font-medium">Regions</h2>
        <p className="text-sm text-muted-foreground">Optional — most clients ship Site level only. Add a region when a client expands.</p>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">New region</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreateRegion} className="flex items-end gap-3">
              <div className="flex-1 space-y-1.5">
                <Label htmlFor="region-name">Name</Label>
                <Input id="region-name" value={regionName} onChange={(e) => setRegionName(e.target.value)} required />
              </div>
              <Button type="submit">Create</Button>
            </form>
          </CardContent>
        </Card>
        {regions.length > 0 && (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {regions.map((r) => (
                <TableRow key={r.id}>
                  <TableCell>{r.name}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-heading font-medium">Sites</h2>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">New site</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreateSite} className="flex items-end gap-3">
              <div className="flex-1 space-y-1.5">
                <Label htmlFor="site-name">Name</Label>
                <Input id="site-name" value={siteName} onChange={(e) => setSiteName(e.target.value)} required />
              </div>
              <div className="flex-1 space-y-1.5">
                <Label>Region</Label>
                <Select value={siteRegionId} onValueChange={(v) => setSiteRegionId(v ?? NO_REGION)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NO_REGION}>— (site-level only)</SelectItem>
                    {regions.map((r) => (
                      <SelectItem key={r.id} value={r.id}>
                        {r.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <Button type="submit">Create</Button>
            </form>
          </CardContent>
        </Card>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Region</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {sites.length === 0 ? (
              <TableRow>
                <TableCell colSpan={2} className="text-muted-foreground">
                  No sites yet.
                </TableCell>
              </TableRow>
            ) : (
              sites.map((s) => (
                <TableRow key={s.id}>
                  <TableCell>{s.name}</TableCell>
                  <TableCell>{regionName_(s.region_id) ?? <span className="text-muted-foreground">— (site-level only)</span>}</TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-heading font-medium">Devices</h2>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">New device</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreateDevice} className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="device-name">Name</Label>
                <Input id="device-name" value={deviceName} onChange={(e) => setDeviceName(e.target.value)} required />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="node-id">Node ID</Label>
                <Input
                  id="node-id"
                  value={nodeId}
                  onChange={(e) => setNodeId(e.target.value)}
                  placeholder="tea-withering-001"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label>Site</Label>
                <Select value={siteId} onValueChange={(v) => setSiteId(v ?? "")}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select a site" />
                  </SelectTrigger>
                  <SelectContent>
                    {sites.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Machine type</Label>
                <Select value={machineTypeId} onValueChange={(v) => setMachineTypeId(v ?? "")}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select a machine type" />
                  </SelectTrigger>
                  <SelectContent>
                    {machineTypes.map((mt) => (
                      <SelectItem key={mt.id} value={mt.id}>
                        {mt.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="interval">Interval (seconds)</Label>
                <Input
                  id="interval"
                  type="number"
                  min={1}
                  value={intervalSeconds}
                  onChange={(e) => setIntervalSeconds(e.target.value)}
                  required
                />
              </div>
              <div className="col-span-2">
                <Button type="submit" disabled={!siteId || !machineTypeId}>
                  Create
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Node ID</TableHead>
              <TableHead>Site</TableHead>
              <TableHead>Interval</TableHead>
              <TableHead>Status</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {devices.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="text-muted-foreground">
                  No devices yet.
                </TableCell>
              </TableRow>
            ) : (
              devices.map((d) => (
                <TableRow key={d.id}>
                  <TableCell>{d.name}</TableCell>
                  <TableCell className="font-mono text-xs">{d.node_id}</TableCell>
                  <TableCell>{siteName_(d.site_id)}</TableCell>
                  <TableCell>{d.interval_seconds}s</TableCell>
                  <TableCell>
                    <Badge variant={d.enabled ? "default" : "secondary"}>{d.enabled ? "Enabled" : "Disabled"}</Badge>
                  </TableCell>
                  <TableCell>
                    <Button size="sm" variant="outline" onClick={() => toggleEnabled(d)}>
                      {d.enabled ? "Disable" : "Enable"}
                    </Button>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </section>
    </div>
  );
}
