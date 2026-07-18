import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Trash2 } from "lucide-react";

import { api, apiErrorMessage, type MeridianUser, type Region, type Site, type Tenant, type UserGrant, type UserRole } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const ROLE_LABELS: Record<UserRole, string> = {
  platform_admin: "Platform Admin",
  org_admin: "Org Admin",
  regional_manager: "Regional Manager",
  site_manager: "Site Manager",
  operator: "Operator",
};

type ScopeType = "tenant" | "region" | "site";

export function UserDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [user, setUser] = useState<MeridianUser | null>(null);
  const [tenant, setTenant] = useState<Tenant | null>(null);
  const [regions, setRegions] = useState<Region[]>([]);
  const [sites, setSites] = useState<Site[]>([]);
  const [grants, setGrants] = useState<UserGrant[]>([]);

  const [scopeType, setScopeType] = useState<ScopeType>("site");
  const [resourceId, setResourceId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pageError, setPageError] = useState<string | null>(null);

  async function reload() {
    if (!id) return;
    setPageError(null);
    try {
      const u = await api.users.get(id);
      setUser(u);
      setGrants(await api.users.grants.list(id));
      if (u.tenant_id) {
        setTenant(await api.tenants.get(u.tenant_id));
        setRegions(await api.regions.list(u.tenant_id));
        setSites(await api.sites.list(u.tenant_id));
      }
    } catch (err) {
      setPageError(apiErrorMessage(err));
    }
  }

  useEffect(() => {
    reload();
  }, [id]);

  function describeGrant(g: UserGrant): string {
    if (g.tenant_scope_id) return `Whole tenant — ${tenant?.name ?? g.tenant_scope_id}`;
    if (g.region_scope_id) return `Region — ${regions.find((r) => r.id === g.region_scope_id)?.name ?? g.region_scope_id}`;
    if (g.site_scope_id) return `Site — ${sites.find((s) => s.id === g.site_scope_id)?.name ?? g.site_scope_id}`;
    return "Unknown scope";
  }

  async function handleAddGrant(e: React.FormEvent) {
    e.preventDefault();
    if (!id || !user?.tenant_id) return;
    setError(null);
    try {
      if (scopeType === "tenant") {
        await api.users.grants.create(id, { tenant_scope_id: user.tenant_id });
      } else if (scopeType === "region") {
        await api.users.grants.create(id, { region_scope_id: resourceId });
      } else {
        await api.users.grants.create(id, { site_scope_id: resourceId });
      }
      setResourceId("");
      reload();
    } catch (err) {
      setError(apiErrorMessage(err));
    }
  }

  async function handleRemoveGrant(grantId: string) {
    try {
      await api.users.grants.remove(grantId);
      reload();
    } catch (err) {
      setError(apiErrorMessage(err));
    }
  }

  if (pageError) {
    return (
      <div className="p-8 space-y-3">
        <Link className="text-sm underline text-muted-foreground" to="/users">
          ← Users
        </Link>
        <p className="text-sm text-destructive">Could not load this user — {pageError}</p>
      </div>
    );
  }

  if (!user) return <div className="p-8 text-muted-foreground">Loading…</div>;

  return (
    <div className="mx-auto max-w-3xl p-8 space-y-6">
      <Link className="text-sm underline text-muted-foreground" to="/users">
        ← Users
      </Link>

      <div className="flex items-center gap-3">
        <h1 className="text-2xl font-heading font-semibold">{user.display_name}</h1>
        <Badge variant="secondary">{ROLE_LABELS[user.role]}</Badge>
      </div>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm max-w-md">
        <dt className="text-muted-foreground">Email</dt>
        <dd>{user.email}</dd>
        <dt className="text-muted-foreground">IdP subject</dt>
        <dd className="font-mono text-xs">{user.idp_subject}</dd>
        <dt className="text-muted-foreground">Tenant</dt>
        <dd>{tenant?.name ?? "— (cross-tenant)"}</dd>
      </dl>

      {user.role === "platform_admin" ? (
        <p className="text-sm text-muted-foreground">
          Platform Admin already has cross-tenant read access by role — no resource grants needed.
        </p>
      ) : (
        <section className="space-y-3">
          <h2 className="text-lg font-heading font-medium">Resource access</h2>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Grant access</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleAddGrant} className="flex items-end gap-3">
                <div className="space-y-1.5">
                  <label className="text-sm font-medium">Scope</label>
                  <Select value={scopeType} onValueChange={(v) => { setScopeType((v as ScopeType) ?? "site"); setResourceId(""); }}>
                    <SelectTrigger className="w-40">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="tenant">Whole tenant</SelectItem>
                      <SelectItem value="region">Region</SelectItem>
                      <SelectItem value="site">Site</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                {scopeType !== "tenant" && (
                  <div className="flex-1 space-y-1.5">
                    <label className="text-sm font-medium">Resource</label>
                    <Select value={resourceId} onValueChange={(v) => setResourceId(v ?? "")}>
                      <SelectTrigger>
                        <SelectValue placeholder={`Select a ${scopeType}`} />
                      </SelectTrigger>
                      <SelectContent>
                        {(scopeType === "region" ? regions : sites).map((r) => (
                          <SelectItem key={r.id} value={r.id}>
                            {r.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
                <Button type="submit" disabled={scopeType !== "tenant" && !resourceId}>
                  Grant
                </Button>
              </form>
              {error && <p className="text-sm text-destructive mt-2">{error}</p>}
            </CardContent>
          </Card>

          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Scope</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {grants.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={2} className="text-muted-foreground">
                    No resource grants yet.
                  </TableCell>
                </TableRow>
              ) : (
                grants.map((g) => (
                  <TableRow key={g.id}>
                    <TableCell>{describeGrant(g)}</TableCell>
                    <TableCell>
                      <Button size="icon" variant="ghost" onClick={() => handleRemoveGrant(g.id)}>
                        <Trash2 className="size-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </section>
      )}
    </div>
  );
}
