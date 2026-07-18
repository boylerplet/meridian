import { Route, Routes } from 'react-router-dom'

import { RequireAuth } from '@/components/RequireAuth'
import { AppShell } from '@/components/AppShell'
import { LoginPage } from '@/pages/LoginPage'
import { AccountPage } from '@/pages/AccountPage'
import { TenantsPage } from '@/pages/TenantsPage'
import { TenantDetailPage } from '@/pages/TenantDetailPage'
import { MachineTypesPage } from '@/pages/MachineTypesPage'
import { MachineTypeDetailPage } from '@/pages/MachineTypeDetailPage'
import { UsersPage } from '@/pages/UsersPage'
import { UserDetailPage } from '@/pages/UserDetailPage'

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
      <Route path="/" element={<Protected><TenantsPage /></Protected>} />
      <Route path="/tenants/:id" element={<Protected><TenantDetailPage /></Protected>} />
      <Route path="/machine-types" element={<Protected><MachineTypesPage /></Protected>} />
      <Route path="/machine-types/:id" element={<Protected><MachineTypeDetailPage /></Protected>} />
      <Route path="/users" element={<Protected><UsersPage /></Protected>} />
      <Route path="/users/:id" element={<Protected><UserDetailPage /></Protected>} />
      <Route path="/account" element={<Protected><AccountPage /></Protected>} />
    </Routes>
  )
}

export default App
