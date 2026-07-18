import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { api, apiErrorMessage, USER_ROLES, type MeridianUser, type Tenant, type UserRole } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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

export function UsersPage() {
  const [users, setUsers] = useState<MeridianUser[]>([]);
  const [tenants, setTenants] = useState<Tenant[]>([]);

  const [idpSubject, setIdpSubject] = useState("");
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [role, setRole] = useState<UserRole | "">("");
  const [tenantId, setTenantId] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  function reload() {
    setLoading(true);
    setListError(null);
    Promise.all([api.users.list().then(setUsers), api.tenants.list().then(setTenants)])
      .catch((err) => setListError(apiErrorMessage(err)))
      .finally(() => setLoading(false));
  }

  useEffect(reload, []);

  const tenantName = (id: string | null) => (id ? tenants.find((t) => t.id === id)?.name ?? id : "— (all tenants)");

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!role) return;
    setError(null);
    try {
      await api.users.create({
        idp_subject: idpSubject,
        tenant_id: role === "platform_admin" ? null : tenantId,
        email,
        display_name: displayName,
        role,
      });
      setIdpSubject("");
      setEmail("");
      setDisplayName("");
      setRole("");
      setTenantId("");
      reload();
    } catch (err) {
      setError(apiErrorMessage(err));
    }
  }

  return (
    <div className="mx-auto max-w-4xl p-8 space-y-6">
      <div>
        <h1 className="text-2xl font-heading font-semibold">Users</h1>
        <p className="text-sm text-muted-foreground">
          Main-website accounts — role and resource access. Real credentials live in the external IdP; this registers
          the mapping (IdP subject → tenant + role + grants).
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">New user</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreate} className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="idp-subject">IdP subject</Label>
              <Input id="idp-subject" value={idpSubject} onChange={(e) => setIdpSubject(e.target.value)} placeholder="kc-a1b2c3" required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="email">Email</Label>
              <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="display-name">Display name</Label>
              <Input id="display-name" value={displayName} onChange={(e) => setDisplayName(e.target.value)} required />
            </div>
            <div className="space-y-1.5">
              <Label>Role</Label>
              <Select value={role} onValueChange={(v) => setRole((v as UserRole) ?? "")}>
                <SelectTrigger>
                  <SelectValue placeholder="Select a role" />
                </SelectTrigger>
                <SelectContent>
                  {USER_ROLES.map((r) => (
                    <SelectItem key={r} value={r}>
                      {ROLE_LABELS[r]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {role && role !== "platform_admin" && (
              <div className="space-y-1.5 col-span-2">
                <Label>Tenant</Label>
                <Select value={tenantId} onValueChange={(v) => setTenantId(v ?? "")}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select a tenant" />
                  </SelectTrigger>
                  <SelectContent>
                    {tenants.map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="col-span-2">
              <Button type="submit" disabled={!role || (role !== "platform_admin" && !tenantId)}>
                Create
              </Button>
            </div>
          </form>
          {error && <p className="text-sm text-destructive mt-2">{error}</p>}
        </CardContent>
      </Card>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Name</TableHead>
            <TableHead>Email</TableHead>
            <TableHead>Tenant</TableHead>
            <TableHead>Role</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {loading ? (
            <TableRow>
              <TableCell colSpan={4}>Loading…</TableCell>
            </TableRow>
          ) : listError ? (
            <TableRow>
              <TableCell colSpan={4} className="text-destructive">
                Could not load users — {listError}
              </TableCell>
            </TableRow>
          ) : users.length === 0 ? (
            <TableRow>
              <TableCell colSpan={4} className="text-muted-foreground">
                No users yet.
              </TableCell>
            </TableRow>
          ) : (
            users.map((u) => (
              <TableRow key={u.id}>
                <TableCell>
                  <Link className="underline" to={`/users/${u.id}`}>
                    {u.display_name}
                  </Link>
                </TableCell>
                <TableCell className="text-sm text-muted-foreground">{u.email}</TableCell>
                <TableCell>{tenantName(u.tenant_id)}</TableCell>
                <TableCell>
                  <Badge variant="secondary">{ROLE_LABELS[u.role]}</Badge>
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </div>
  );
}
