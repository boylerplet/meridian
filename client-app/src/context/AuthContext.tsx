import { createContext, useCallback, useContext, useEffect, useState } from 'react'

import { api, ApiError, clearToken, setToken, type DevLoginInput } from '@/lib/api'
import type { MeUser } from '@/lib/types'

type AuthState = {
  user: MeUser | null
  loading: boolean
  devLogin: (data: DevLoginInput) => Promise<void>
  logout: () => void
}

const AuthContext = createContext<AuthState | undefined>(undefined)

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<MeUser | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    api.auth
      .me()
      .then(setUser)
      .catch(() => setUser(null))
      .finally(() => setLoading(false))
  }, [])

  const devLogin = useCallback(async (data: DevLoginInput) => {
    const { token } = await api.auth.devLogin(data)
    setToken(token)
    const me = await api.auth.me()
    setUser(me)
  }, [])

  const logout = useCallback(() => {
    clearToken()
    setUser(null)
  }, [])

  return <AuthContext.Provider value={{ user, loading, devLogin, logout }}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within an AuthProvider')
  return ctx
}

export function isUnauthorized(err: unknown): boolean {
  return err instanceof ApiError && err.status === 401
}
