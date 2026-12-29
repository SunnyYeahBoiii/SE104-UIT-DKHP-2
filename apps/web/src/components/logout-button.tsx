'use client'

import { LogOut } from 'lucide-react'
import { useState } from 'react'

import { api, ApiError } from '@/lib/auth'
import { AlertDialog, Button } from './ui'

export function LogoutButton({ className = '' }: { className?: string }) {
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)

  const logout = async () => {
    setPending(true)
    try {
      await api('/auth/logout', { method: 'POST' })
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 401)) {
        setPending(false)
        setFailed(true)
        return
      }
    }
    // Discard the authenticated page and its client-side navigation cache.
    window.location.replace('/login')
  }

  return (
    <>
      <button
        type="button"
        disabled={pending}
        aria-busy={pending}
        onClick={() => void logout()}
        className={`inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-sm px-2 text-sm font-semibold whitespace-nowrap text-danger-700 hover:bg-danger-50 disabled:opacity-60 md:px-3 ${className}`}
      >
        <LogOut size={18} aria-hidden="true" />
        Đăng xuất
      </button>
      {failed ? (
        <AlertDialog
          title="Chưa thể đăng xuất"
          onClose={() => setFailed(false)}
          footer={
            <>
              <Button type="button" variant="secondary" onClick={() => setFailed(false)}>
                Đóng
              </Button>
              <Button
                type="button"
                onClick={() => {
                  setFailed(false)
                  void logout()
                }}
              >
                Thử lại
              </Button>
            </>
          }
        >
          Phiên đăng nhập có thể vẫn còn hiệu lực. Hãy kiểm tra kết nối và thử lại.
        </AlertDialog>
      ) : null}
    </>
  )
}
