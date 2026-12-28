'use client'

import { Check, X } from 'lucide-react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useState } from 'react'

import { AuthFrame } from '@/components/auth-frame'
import { LogoutButton } from '@/components/logout-button'
import { Banner, Button, Card, Field, PasswordInput } from '@/components/ui'
import { api, ApiError, homeFor, safeReturnTo, withReturnTo, type AuthUser } from '@/lib/auth'
import { notifyApiError } from '@/lib/notifications'

function checklist(value: string) {
  return [
    { label: 'Ít nhất 8 ký tự', ok: value.length >= 8 },
    { label: 'Có chữ thường và chữ hoa', ok: /[a-z]/.test(value) && /[A-Z]/.test(value) },
    { label: 'Có chữ số', ok: /[0-9]/.test(value) },
    { label: 'Có ký tự đặc biệt', ok: /[^A-Za-z0-9]/.test(value) },
  ]
}

export function ChangePasswordForm() {
  const router = useRouter()
  const params = useSearchParams()
  const returnTo = safeReturnTo(params.get('returnTo'))
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    setError('')
    if (newPassword !== confirm) {
      setError('Mật khẩu xác nhận chưa khớp.')
      return
    }
    setLoading(true)
    try {
      const { user } = await api<{ user: AuthUser }>('/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      })
      router.replace(
        !user.activeRole
          ? withReturnTo('/select-role', returnTo)
          : returnTo || homeFor(user.activeRole),
      )
    } catch (caught) {
      notifyApiError(caught, () => void submit(event), 'Không thể đổi mật khẩu.')
      setError(caught instanceof ApiError && caught.status < 500 ? caught.message : '')
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthFrame
      title="Đặt mật khẩu mới"
      subtitle="Nhập mật khẩu hiện tại và chọn mật khẩu mới cho tài khoản của bạn."
    >
      <Card>
        <form onSubmit={(event) => void submit(event)} className="space-y-4">
          {error ? <Banner tone="danger">{error}</Banner> : null}
          <Field label="Mật khẩu hiện tại">
            <PasswordInput
              name="currentPassword"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
              required
            />
          </Field>
          <Field label="Mật khẩu mới">
            <PasswordInput
              name="newPassword"
              autoComplete="new-password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              required
            />
          </Field>
          <ul className="space-y-1 text-xs text-muted" aria-label="Yêu cầu mật khẩu">
            {checklist(newPassword).map(({ label, ok }) => (
              <li key={label} className="flex items-center gap-2">
                {ok ? (
                  <Check size={14} className="text-success-700" />
                ) : (
                  <X size={14} className="text-neutral-400" />
                )}
                {label}
              </li>
            ))}
          </ul>
          <Field label="Xác nhận mật khẩu mới">
            <PasswordInput
              name="confirmPassword"
              autoComplete="new-password"
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
              required
            />
          </Field>
          <Button type="submit" loading={loading} className="w-full">
            Lưu mật khẩu
          </Button>
        </form>
        <LogoutButton className="mt-2 w-full" />
      </Card>
    </AuthFrame>
  )
}
