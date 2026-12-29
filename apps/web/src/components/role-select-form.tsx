'use client'

import { useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useState } from 'react'

import { AuthFrame } from '@/components/auth-frame'
import { LogoutButton } from '@/components/logout-button'
import { LoadingRegion, ButtonSkeleton } from '@/components/skeletons/primitives'
import { Banner, Button, Card } from '@/components/ui'
import {
  api,
  ApiError,
  homeFor,
  safeReturnTo,
  ROLE_LABELS,
  type AuthUser,
  type Role,
} from '@/lib/auth'
import { notifyApiError } from '@/lib/notifications'

export function RoleSelectForm() {
  const router = useRouter()
  const params = useSearchParams()
  const returnTo = safeReturnTo(params.get('returnTo'))
  const [user, setUser] = useState<AuthUser | null>(null)
  const [failed, setFailed] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState<Role | null>(null)

  useEffect(() => {
    void api<{ user: AuthUser }>('/auth/me')
      .then(({ user }) => setUser(user))
      .catch(() => setFailed(true))
  }, [])

  const choose = async (role: Role) => {
    setLoading(role)
    try {
      const { user } = await api<{ user: AuthUser }>('/auth/switch-role', {
        method: 'POST',
        body: JSON.stringify({ role }),
      })
      router.replace(returnTo || homeFor(user.activeRole))
    } catch (caught) {
      notifyApiError(caught, () => void choose(role), 'Không thể chuyển vai trò.')
      setError(caught instanceof ApiError && caught.status < 500 ? caught.message : '')
      setLoading(null)
    }
  }

  return (
    <AuthFrame
      title="Chọn vai trò"
      subtitle="Tài khoản của bạn giữ nhiều vai trò. Chọn vai trò để tiếp tục."
    >
      <Card className="space-y-4">
        {error ? <Banner tone="danger">{error}</Banner> : null}
        {failed && !error ? (
          <Banner tone="danger">Không tải được danh sách vai trò. Hãy tải lại trang.</Banner>
        ) : null}
        {!user && !failed ? (
          <LoadingRegion label="Đang tải danh sách vai trò" className="space-y-4">
            <ButtonSkeleton className="w-full" />
            <ButtonSkeleton className="w-full" />
          </LoadingRegion>
        ) : null}
        {user?.roles.map((role) => (
          <Button
            key={role}
            type="button"
            variant="secondary"
            loading={loading === role}
            onClick={() => void choose(role)}
            className="w-full"
          >
            {ROLE_LABELS[role]}
          </Button>
        ))}
        <LogoutButton className="w-full" />
      </Card>
    </AuthFrame>
  )
}
