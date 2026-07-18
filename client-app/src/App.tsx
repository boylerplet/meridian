import { Route, Routes } from 'react-router-dom'

import { RequireAuth } from '@/components/RequireAuth'
import { AppShell } from '@/components/layout/AppShell'
import { LoginPage } from '@/pages/LoginPage'
import { SiteDashboardPage } from '@/pages/SiteDashboardPage'
import { DeviceDashboardPage } from '@/pages/DeviceDashboardPage'
import { AlarmsPage } from '@/pages/AlarmsPage'
import { ProcessRunsPage } from '@/pages/ProcessRunsPage'
import { ReportsPage } from '@/pages/ReportsPage'

function Protected({ children }: { children: React.ReactNode }) {
  return (
    <RequireAuth>
      <AppShell>{children}</AppShell>
    </RequireAuth>
  )
}

function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        path="/"
        element={
          <Protected>
            <SiteDashboardPage />
          </Protected>
        }
      />
      <Route
        path="/devices/:id"
        element={
          <Protected>
            <DeviceDashboardPage />
          </Protected>
        }
      />
      <Route
        path="/alarms"
        element={
          <Protected>
            <AlarmsPage />
          </Protected>
        }
      />
      <Route
        path="/process-runs"
        element={
          <Protected>
            <ProcessRunsPage />
          </Protected>
        }
      />
      <Route
        path="/reports"
        element={
          <Protected>
            <ReportsPage />
          </Protected>
        }
      />
    </Routes>
  )
}

export default App
