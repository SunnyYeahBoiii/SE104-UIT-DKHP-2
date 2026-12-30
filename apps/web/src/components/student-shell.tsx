'use client'

import {
  BookOpen,
  CalendarDays,
  CircleUserRound,
  Home,
  KeyRound,
  Moon,
  Sun,
  Wallet,
} from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Line } from '@/components/skeletons/primitives'
import { useEffect, useState, type ReactNode } from 'react'

import { api, type AuthUser } from '@/lib/auth'
import { LogoutButton } from './logout-button'
import { SessionWatcher } from './session-watcher'

const TABS = [
  { href: '/student', label: 'Trang chủ', icon: Home },
  { href: '/student/registration', label: 'Đăng ký', icon: BookOpen },
  { href: '/student/schedule', label: 'Lịch học', icon: CalendarDays },
  { href: '/student/tuition', label: 'Học phí', icon: Wallet },
]

export function StudentShell({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  const [user, setUser] = useState<AuthUser | null>(null)
  const [failed, setFailed] = useState(false)
  const [dark, setDark] = useState(false)

  useEffect(() => {
    void api<{ user: AuthUser }>('/auth/me')
      .then(({ user }) => setUser(user))
      .catch(() => setFailed(true))
  }, [])
  const pending = !user && !failed
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
    return () => document.documentElement.classList.remove('dark')
  }, [dark])

  return (
    <div className="min-h-dvh bg-page pb-[calc(4rem+env(safe-area-inset-bottom))] md:pb-0">
      <SessionWatcher />
      <header className="sticky top-0 z-10 border-b border-line bg-surface">
        <div className="mx-auto flex h-14 max-w-[1400px] items-center gap-3 px-4 md:h-16 md:gap-4 md:px-6 lg:gap-6 xl:px-8">
          <div className="flex min-w-0 items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element -- static local brand asset */}
            <img
              src="/uit-logo.svg"
              alt="UIT"
              width={40}
              height={40}
              className="size-9 shrink-0 max-[380px]:hidden md:size-10"
            />
            <span className="hidden text-sm font-bold whitespace-nowrap text-ink lg:block">
              DKHP UIT
            </span>
            <div className="min-w-0 md:hidden">
              <p className="truncate text-sm font-semibold text-ink">
                {pending ? <Line className="w-32" /> : (user?.fullName ?? 'Sinh viên')}
              </p>
              <p className="truncate font-mono text-xs text-muted">
                {pending ? <Line size="xs" className="w-20" /> : (user?.username ?? '')}
              </p>
            </div>
          </div>
          <nav
            aria-label="Điều hướng sinh viên"
            className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:static md:border-0 md:pb-0"
          >
            <ul className="mx-auto flex max-w-[560px] md:gap-1">
              {TABS.map(({ href, label, icon: Icon }) => {
                const active =
                  pathname === href ||
                  (href !== '/student' && pathname.startsWith(`${href}/`)) ||
                  (href === '/student/tuition' && pathname.startsWith('/student/receipts/'))
                return (
                  <li key={href} className="flex-1 md:flex-none">
                    <Link
                      href={href}
                      aria-current={active ? 'page' : undefined}
                      className={`flex min-h-16 flex-col items-center justify-center gap-1 text-xs font-medium whitespace-nowrap md:min-h-11 md:flex-row md:rounded-sm md:px-2 md:text-sm lg:gap-2 lg:px-4 ${active ? 'text-brand-700 md:bg-brand-50 dark:text-brand-300 md:dark:bg-brand-950' : 'text-muted hover:text-ink md:hover:bg-page'}`}
                    >
                      <Icon size={20} strokeWidth={1.5} aria-hidden="true" />
                      {label}
                    </Link>
                  </li>
                )
              })}
            </ul>
          </nav>
          <div className="ml-auto flex shrink-0 items-center gap-1">
            <div className="mr-2 hidden max-w-52 text-right xl:block">
              <p className="truncate text-sm font-semibold text-ink">
                {pending ? <Line className="ml-auto w-32" /> : (user?.fullName ?? 'Sinh viên')}
              </p>
              <p className="font-mono text-xs text-muted">
                {pending ? <Line size="xs" className="ml-auto w-20" /> : (user?.username ?? '')}
              </p>
            </div>
            <button
              type="button"
              aria-label={dark ? 'Chế độ sáng' : 'Chế độ tối'}
              onClick={() => setDark((value) => !value)}
              className="flex size-11 shrink-0 items-center justify-center rounded-sm text-brand-700 hover:bg-brand-50 dark:text-brand-300 dark:hover:bg-brand-950"
            >
              {dark ? <Sun size={20} /> : <Moon size={20} />}
            </button>
            <button
              type="button"
              aria-label="Tài khoản"
              popoverTarget="account-menu"
              className="flex size-11 shrink-0 items-center justify-center rounded-sm text-brand-700 hover:bg-brand-50 dark:text-brand-300 dark:hover:bg-brand-950"
            >
              <CircleUserRound size={22} strokeWidth={1.5} aria-hidden="true" />
            </button>
            <div
              id="account-menu"
              popover="auto"
              className="inset-auto top-14 right-[max(1rem,calc((100vw-1400px)/2+2rem))] m-0 mt-1 w-60 rounded-md border border-line bg-surface p-2 text-ink shadow-lg md:top-16"
            >
              <div className="border-b border-line px-3 pt-1 pb-3 xl:hidden">
                <p className="text-sm font-semibold wrap-break-word text-ink">
                  {pending ? <Line className="w-32" /> : (user?.fullName ?? 'Sinh viên')}
                </p>
                <p className="font-mono text-xs text-muted">
                  {pending ? <Line size="xs" className="w-20" /> : (user?.username ?? '')}
                </p>
              </div>
              <Link
                href="/change-password"
                className="flex min-h-11 items-center gap-3 rounded-sm px-3 text-sm text-ink hover:bg-page"
              >
                <KeyRound size={18} strokeWidth={1.5} aria-hidden="true" /> Đổi mật khẩu
              </Link>
              <LogoutButton className="w-full justify-start!" />
            </div>
            <LogoutButton className="border border-line" />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-[1400px] px-4 py-5 md:px-6 md:py-6 lg:py-8 xl:px-8">
        {children}
      </main>
    </div>
  )
}
