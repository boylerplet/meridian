import { useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'

import { useAuth } from '@/context/AuthContext'
import { apiErrorMessage } from '@/lib/api'
import { USER_ROLES, type UserRole } from '@/lib/types'
import { Input, Label } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Button } from '@/components/ui/button'

const ROLE_LABELS: Record<UserRole, string> = {
  platform_admin: 'Platform Admin',
  org_admin: 'Org Admin',
  regional_manager: 'Regional Manager',
  site_manager: 'Site Manager',
  operator: 'Operator',
}

export function LoginPage() {
  const { user, devLogin } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()

  const [email, setEmail] = useState('sitemanager@assamtea.example')
  const [displayName, setDisplayName] = useState('Dev User')
  const [role, setRole] = useState<UserRole>('site_manager')
  const [tenantSlug, setTenantSlug] = useState('assam-tea-estates')
  const [regionId, setRegionId] = useState('')
  // Guwahati Factory's id in the current docker-compose postgres volume (demo
  // tenant seeded by postgres/schema.sql) — pre-filled so "Sign in" works with
  // zero typing. gen_random_uuid() means this changes on a fresh/wiped volume;
  // re-find it with:
  //   docker compose exec postgres psql -U meridian -d meridian -c \
  //     "select id from sites where name = 'Guwahati Factory';"
  const [siteId, setSiteId] = useState('9deb59ce-3769-43ab-b167-79c843b1d502')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  if (user) {
    const from = (location.state as { from?: string } | null)?.from ?? '/'
    return <Navigate to={from} replace />
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setSubmitting(true)
    try {
      await devLogin({
        email,
        displayName,
        role,
        tenantSlug: role === 'platform_admin' ? undefined : tenantSlug,
        regionId: role === 'regional_manager' ? regionId : undefined,
        siteId: role === 'site_manager' || role === 'operator' ? siteId : undefined,
      })
      navigate('/', { replace: true })
    } catch (err) {
      setError(apiErrorMessage(err))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center px-4 relative overflow-hidden">
      <div className="pointer-events-none absolute -top-40 left-1/2 -translate-x-1/2 h-[28rem] w-[42rem] rounded-full opacity-[0.18] blur-3xl" style={{ background: 'radial-gradient(circle, #6396FF, transparent 70%)' }} />
      <div className="pointer-events-none absolute bottom-0 right-0 h-80 w-80 rounded-full opacity-[0.12] blur-3xl" style={{ background: 'radial-gradient(circle, #C4A8FF, transparent 70%)' }} />

      <div className="w-full max-w-sm relative">
        <div className="flex flex-col items-center mb-10">
          <div className="h-12 w-12 rounded-2xl flex items-center justify-center text-white font-bold text-lg mb-5" style={{ background: '#6396FF' }}>M</div>
          <h1 className="text-xl font-bold text-ink-1 tracking-tight">Meridian</h1>
          <p className="text-sm font-medium text-ink-3 mt-1.5">Industrial telemetry analytics</p>
        </div>

        <div className="bg-surface-2 rounded-3xl shadow-panel p-8">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <Label htmlFor="email">Email</Label>
              <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </div>
            <div>
              <Label htmlFor="displayName">Name</Label>
              <Input id="displayName" value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
            </div>
            <div>
              <Label>Role</Label>
              <Select value={role} onValueChange={(v) => v && setRole(v as UserRole)}>
                <SelectTrigger className="w-full">
                  <SelectValue />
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
            {role !== 'platform_admin' && (
              <div>
                <Label htmlFor="tenantSlug">Tenant slug</Label>
                <Input id="tenantSlug" value={tenantSlug} onChange={(e) => setTenantSlug(e.target.value)} required />
              </div>
            )}
            {role === 'regional_manager' && (
              <div>
                <Label htmlFor="regionId">Region ID</Label>
                <Input id="regionId" value={regionId} onChange={(e) => setRegionId(e.target.value)} required />
              </div>
            )}
            {(role === 'site_manager' || role === 'operator') && (
              <div>
                <Label htmlFor="siteId">Site ID</Label>
                <Input id="siteId" value={siteId} onChange={(e) => setSiteId(e.target.value)} required />
              </div>
            )}

            {error && <p className="text-sm text-red-400">{error}</p>}

            <Button type="submit" className="w-full" disabled={submitting}>
              {submitting ? 'Signing in…' : 'Sign in'}
            </Button>
          </form>
        </div>

        <p className="text-center text-xs font-medium text-ink-3 mt-8">
          Dev login — mints a stub JWT via <code>ENABLE_DEV_LOGIN</code>, standing in for real Keycloak/Authentik OIDC later.
        </p>
      </div>
    </div>
  )
}
