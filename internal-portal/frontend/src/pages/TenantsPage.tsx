import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { api, apiErrorMessage, type Tenant } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export function TenantsPage() {
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  function reload() {
    setLoading(true);
    setListError(null);
    api.tenants
      .list()
      .then(setTenants)
      .catch((err) => setListError(apiErrorMessage(err)))
      .finally(() => setLoading(false));
  }

  useEffect(reload, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await api.tenants.create({ name, slug });
      setName("");
      setSlug("");
      reload();
    } catch (err) {
      setError(apiErrorMessage(err));
    }
  }

  return (
    <div className="mx-auto max-w-3xl p-8 space-y-6">
      <h1 className="text-2xl font-heading font-semibold">Tenants</h1>

      <Card>
        <CardHeader>
          <CardTitle>New tenant</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreate} className="flex items-end gap-3">
            <div className="flex-1 space-y-1.5">
              <Label htmlFor="name">Name</Label>
              <Input id="name" value={name} onChange={(e) => setName(e.target.value)} required />
            </div>
            <div className="flex-1 space-y-1.5">
              <Label htmlFor="slug">Slug</Label>
              <Input id="slug" value={slug} onChange={(e) => setSlug(e.target.value)} placeholder="assam-tea" required />
            </div>
            <Button type="submit">Create</Button>
          </form>
          {error && <p className="text-sm text-destructive mt-2">{error}</p>}
        </CardContent>
      </Card>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Name</TableHead>
            <TableHead>Slug</TableHead>
            <TableHead />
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
                Could not load tenants — {listError}
              </TableCell>
            </TableRow>
          ) : tenants.length === 0 ? (
            <TableRow>
              <TableCell colSpan={3}>No tenants yet.</TableCell>
            </TableRow>
          ) : (
            tenants.map((t) => (
              <TableRow key={t.id}>
                <TableCell>
                  <Link className="underline" to={`/tenants/${t.id}`}>
                    {t.name}
                  </Link>
                </TableCell>
                <TableCell>{t.slug}</TableCell>
                <TableCell />
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </div>
  );
}
