import { Link, useLocation } from 'react-router-dom'
import { Bell, LogOut } from 'lucide-react'

import { useAuth } from '@/context/AuthContext'
import { useCurrentSiteId, useSite, useSiteDevices, useTenant } from '@/hooks/useSiteScope'
import { useLiveAlarmsForSite } from '@/hooks/useLiveAlarms'
import { isBatchOriented } from '@/lib/machine-type-meta'
import { GlowDot } from '@/components/ui/badge'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

const NAV_ITEMS = [
  { key: 'dashboard', label: 'Dashboard', to: '/' },
  { key: 'alarms', label: 'Alarms', to: '/alarms' },
  { key: 'process-runs', label: 'Process Runs', to: '/process-runs' },
  { key: 'reports', label: 'Reports', to: '/reports' },
]

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuth()
  const location = useLocation()
  const siteId = useCurrentSiteId()
  const { data: site } = useSite(siteId)
  const { data: devices } = useSiteDevices(siteId)
  const { data: tenant } = useTenant(user?.tenantId)
  const { data: openAlarms } = useLiveAlarmsForSite(siteId)

  const hasBatchDevice = (devices ?? []).some((d) => isBatchOriented(d.machine_type))
  // Reports/Alarms are Site Manager+ per frontend-requirements.md; Operator can still view Alarms (ack is gated separately).
  const navItems = NAV_ITEMS.filter((item) => {
    if (item.key === 'process-runs') return hasBatchDevice
    if (item.key === 'reports') return user?.role !== 'operator'
    return true
  })

  const initials = (user?.displayName ?? '?')
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()

  return (
    <div className="flex h-screen overflow-hidden">
      <aside className="w-72 shrink-0 bg-surface-1 overflow-y-auto flex flex-col">
        <div className="p-6 flex items-center gap-3">
          <div className="h-9 w-9 rounded-2xl flex items-center justify-center text-white font-bold shrink-0" style={{ background: '#6396FF' }}>
            M
          </div>
          <div className="min-w-0">
            <div className="text-sm font-bold text-ink-1 truncate">{tenant?.name ?? 'Meridian'}</div>
            <div className="text-xs text-ink-3 truncate">{site ? `Site — ${site.name}` : '—'}</div>
          </div>
        </div>
        <nav className="flex-1 px-4 space-y-1 mt-2">
          {navItems.map((item) => {
            const active = location.pathname === item.to
            return (
              <Link
                key={item.key}
                to={item.to}
                className={`block px-4 py-2.5 rounded-2xl text-sm font-semibold transition ${
                  active ? 'bg-sky-500/15 text-sky-400' : 'text-ink-2 hover:bg-surface-2 hover:text-ink-1'
                }`}
              >
                {item.label}
              </Link>
            )
          })}
        </nav>
        <div className="p-6 text-xs text-ink-3">Meridian</div>
      </aside>

      <div className="flex-1 flex flex-col overflow-hidden">
        <header className="h-20 shrink-0 bg-surface-1 flex items-center justify-between px-8">
          <div className="text-sm font-semibold text-ink-2">{site?.name ?? '—'}</div>
          <div className="flex items-center gap-4">
            <DropdownMenu>
              <DropdownMenuTrigger className="relative p-2 rounded-full hover:bg-surface-2 outline-none">
                <Bell className="size-5 text-ink-2" />
                {(openAlarms?.length ?? 0) > 0 && <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-red-500" />}
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuLabel>Open alarms</DropdownMenuLabel>
                {(openAlarms ?? []).length === 0 && <DropdownMenuItem>No open alarms</DropdownMenuItem>}
                {(openAlarms ?? []).slice(0, 4).map((a) => (
                  <DropdownMenuItem key={a.id}>
                    <GlowDot color={a.severity === 'critical' ? 'red' : a.severity === 'warning' ? 'amber' : 'sky'} />
                    <span className="truncate">{a.message}</span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>

            <DropdownMenu>
              <DropdownMenuTrigger className="flex items-center gap-2 rounded-full hover:bg-surface-2 px-2 py-1.5 outline-none">
                <div className="h-8 w-8 rounded-full bg-surface-3 flex items-center justify-center text-xs font-bold text-ink-1">{initials}</div>
                <div className="text-left">
                  <div className="text-xs font-semibold text-ink-1">{user?.displayName}</div>
                  <div className="text-[11px] text-ink-3">{user?.role}</div>
                </div>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuLabel>{user?.email}</DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={logout}>
                  <LogOut className="size-4" /> Log out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>
        <main className="flex-1 overflow-y-auto">
          <div className="p-10 pb-20">{children}</div>
        </main>
      </div>
    </div>
  )
}
