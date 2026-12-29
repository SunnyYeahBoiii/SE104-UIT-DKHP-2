'use client'

import { useEffect, useState } from 'react'

import { FinanceOverview } from '@/components/finance/finance-overview'
import { StaffOverview } from '@/components/monitoring/staff-overview'
import { StaffHomeSkeleton } from '@/components/skeletons/staff'
import { Banner } from '@/components/ui'
import { api, type AuthUser } from '@/lib/auth'

export function StaffHome() {
  const [user, setUser] = useState<AuthUser | null>(null)

  const [failed, setFailed] = useState(false)

  useEffect(() => {
    void api<{ user: AuthUser }>('/auth/me')
      .then(({ user }) => setUser(user))
      .catch(() => setFailed(true))
  }, [])

  if (user?.activeRole === 'FINANCE_OFFICE') return <FinanceOverview />
  if (user?.activeRole) return <StaffOverview />
  if (failed)
    return <Banner tone="danger">Không tải được thông tin tài khoản. Hãy tải lại trang.</Banner>
  return <StaffHomeSkeleton />
}
