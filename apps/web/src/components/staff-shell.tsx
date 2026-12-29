'use client'

import {
  Banknote,
  CalendarClock,
  BookOpen,
  ChevronsLeft,
  ChevronsRight,
  FileBarChart2,
  GraduationCap,
  KeyRound,
  Landmark,
  LayoutDashboard,
  Menu,
  MonitorCheck,
  ReceiptText,
  Scale,
  Search,
  Settings2,
  Table2,
  Users,
  WalletCards,
} from 'lucide-react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { Line, times } from '@/components/skeletons/primitives'
import { Skeleton } from '@/components/ui'
import { useEffect, useState, type FormEvent, type ReactNode } from 'react'

import { api, ROLE_LABELS, type AuthUser, type Role } from '@/lib/auth'
import { notifyApiError } from '@/lib/notifications'
import { LogoutButton } from './logout-button'
import { SessionWatcher } from './session-watcher'
import { buttonClass, Modal } from './ui'

type NavItem = {
  href: string
  label: string
  /** Fits under the icon in the tablet rail; the full label stays the accessible name. */
  short: string
  icon: typeof Users
}

const NAV: Record<'ACADEMIC_OFFICE' | 'FINANCE_OFFICE', NavItem[]> = {
  ACADEMIC_OFFICE: [
    { href: '/staff', label: 'Tổng quan', short: 'Tổng quan', icon: LayoutDashboard },
    { href: '/staff/students', label: 'Sinh viên', short: 'Sinh viên', icon: Users },
    {
      href: '/staff/groups',
      label: 'Đối tượng ưu tiên và khoá',
      short: 'Đối tượng',
      icon: GraduationCap,
    },
    { href: '/staff/curriculum', label: 'Chương trình học', short: 'Chương trình', icon: BookOpen },
    { href: '/staff/terms', label: 'Học kỳ và khung giờ', short: 'Học kỳ', icon: CalendarClock },
    { href: '/staff/sections', label: 'Thời khoá biểu và lớp', short: 'Lớp học', icon: Table2 },
    { href: '/staff/registration', label: 'Theo đăng ký', short: 'Đăng ký', icon: MonitorCheck },
  ],
  FINANCE_OFFICE: [
    { href: '/staff', label: 'Tổng quan', short: 'Tổng quan', icon: LayoutDashboard },
    { href: '/staff/counter', label: 'Thu tại quầy', short: 'Thu quầy', icon: Banknote },
    { href: '/staff/debts', label: 'Công nợ sinh viên', short: 'Công nợ', icon: WalletCards },
    { href: '/staff/bank', label: 'Giao dịch ngân hàng', short: 'Ngân hàng', icon: Landmark },
    { href: '/staff/reconciliation', label: 'Đối soát', short: 'Đối soát', icon: Scale },
    { href: '/staff/receipts', label: 'Phiếu thu', short: 'Phiếu thu', icon: ReceiptText },
    { href: '/staff/fees', label: 'Bảng phí và tham số', short: 'Bảng phí', icon: Settings2 },
    { href: '/staff/bm7', label: 'Báo cáo công nợ (BM7)', short: 'BM7', icon: FileBarChart2 },
  ],
}

const isActive = (pathname: string, href: string) =>
  pathname === href || (href !== '/staff' && pathname.startsWith(`${href}/`))

export function StaffShell({ children }: { children: ReactNode }) {
  const router = useRouter()
  const pathname = usePathname()
  const [user, setUser] = useState<AuthUser | null>(null)
  const [failed, setFailed] = useState(false)
  const [collapsed, setCollapsed] = useState(false)
  const [query, setQuery] = useState('')
  const [term, setTerm] = useState('20262')
  const [unmatched, setUnmatched] = useState(0)
  const [menuOpen, setMenuOpen] = useState(false)

  useEffect(() => {
    void api<{ user: AuthUser }>('/auth/me')
      .then(({ user }) => setUser(user))
      .catch(() => setFailed(true))
  }, [])

  useEffect(() => {
    if (user?.activeRole !== 'FINANCE_OFFICE') return
    let active = true
    const load = () =>
      void api<{ unmatchedCount: number }>('/bank-transactions/count')
        .then(({ unmatchedCount }) => {
          if (active) setUnmatched(unmatchedCount)
        })
        .catch(() => undefined)
    load()
    window.addEventListener('dkhp:transactions-changed', load)
    return () => {
      active = false
      window.removeEventListener('dkhp:transactions-changed', load)
    }
  }, [user?.activeRole, pathname])

  const role = user?.activeRole
  const navLoading = !user && !failed
  const items = role && role !== 'STUDENT' ? NAV[role] : []
  const switchRole = async (next: Role) => {
    try {
      await api('/auth/switch-role', { method: 'POST', body: JSON.stringify({ role: next }) })
      router.refresh()
      window.location.reload()
    } catch (error) {
      notifyApiError(error, () => void switchRole(next), 'Chưa chuyển được vai trò')
    }
  }

  const current = items.find(({ href }) => isActive(pathname, href))
  const search = (event: FormEvent) => {
    event.preventDefault()
    const code = query.trim()
    setMenuOpen(false)
    router.push(
      /^\d{8}$/.test(code)
        ? `/staff/students/${code}`
        : `/staff/students?q=${encodeURIComponent(code)}`,
    )
  }

  const searchForm = (
    <form
      className="flex min-w-0 flex-1 items-center gap-2 rounded-sm border border-line px-3 focus-within:border-brand-500 lg:max-w-md"
      action="/staff/students"
      onSubmit={search}
    >
      <Search size={18} aria-hidden="true" className="shrink-0 text-muted" />
      <input
        aria-label="Tìm sinh viên theo MSSV"
        placeholder="Tìm MSSV hoặc họ tên"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        className="h-11 w-full min-w-0 border-none bg-transparent text-base text-ink placeholder:text-muted focus-visible:outline-none md:text-sm"
      />
    </form>
  )

  const roleSwitch =
    user?.roles && user.roles.length > 1 ? (
      <label className="flex items-center gap-2 text-sm text-muted">
        <span className="md:max-xl:sr-only">Vai trò</span>
        <select
          aria-label="Chuyển vai trò"
          value={role ?? ''}
          onChange={(event) => void switchRole(event.target.value as Role)}
          className="h-11 min-w-0 rounded-sm border border-brand-200 bg-surface px-2 text-base text-brand-700 max-md:flex-1 md:text-sm"
        >
          {user.roles.map((item) => (
            <option key={item} value={item}>
              {ROLE_LABELS[item]}
            </option>
          ))}
        </select>
      </label>
    ) : null

  return (
    <div className="flex min-h-dvh flex-col bg-page md:flex-row">
      {/* Mobile: keep the page title and sign-out action visible outside the drawer. */}
      <div className="sticky top-0 z-20 flex h-14 items-center gap-1 border-b border-line bg-surface pr-4 pl-1 md:hidden">
        <button
          type="button"
          aria-label="Mở menu"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen(true)}
          className="relative flex size-11 shrink-0 items-center justify-center rounded-sm text-ink hover:bg-brand-50"
        >
          <Menu size={22} aria-hidden="true" />
          {unmatched > 0 ? (
            <span className="absolute top-2 right-2 size-2.5 rounded-full border-2 border-surface bg-warning-600" />
          ) : null}
        </button>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-ink">{current?.label ?? 'DKHP UIT'}</p>
          <p className="truncate text-xs text-muted">{role ? ROLE_LABELS[role] : ''}</p>
        </div>
        <LogoutButton className="border border-line" />
      </div>

      {menuOpen ? (
        <Modal
          label="Menu nhân viên"
          title={user?.fullName ?? 'DKHP UIT'}
          placement="right"
          onClose={() => setMenuOpen(false)}
          footer={
            <>
              <Link href="/change-password" className={buttonClass('secondary')}>
                Đổi mật khẩu
              </Link>
              <LogoutButton />
            </>
          }
        >
          <div className="space-y-4">
            <div className="flex">{searchForm}</div>
            {roleSwitch}
            <nav aria-label="Menu nhân viên">
              <ul className="space-y-1" aria-busy={navLoading}>
                {navLoading
                  ? times(8).map((item) => (
                      <li
                        key={item}
                        aria-hidden="true"
                        className="flex min-h-12 items-center gap-3 px-3"
                      >
                        <Skeleton className="size-5 shrink-0 rounded-sm" />
                        <Skeleton className={`h-3 rounded-sm ${item % 2 ? 'w-28' : 'w-40'}`} />
                      </li>
                    ))
                  : null}
                {items.map(({ href, label, icon: Icon }) => {
                  const active = isActive(pathname, href)
                  return (
                    <li key={href}>
                      <Link
                        href={href}
                        aria-current={active ? 'page' : undefined}
                        onClick={() => setMenuOpen(false)}
                        className={`flex min-h-12 items-center gap-3 rounded-sm px-3 text-base ${active ? 'bg-brand-50 font-semibold text-brand-700' : 'text-ink hover:bg-brand-50'}`}
                      >
                        <Icon size={20} strokeWidth={1.5} aria-hidden="true" className="shrink-0" />
                        {label}
                        {href === '/staff/bank' && unmatched > 0 ? (
                          <span className="ml-auto rounded-full bg-warning-50 px-2 py-0.5 text-xs font-semibold text-warning-700">
                            {unmatched}
                          </span>
                        ) : null}
                      </Link>
                    </li>
                  )
                })}
              </ul>
            </nav>
          </div>
        </Modal>
      ) : null}

      {/* Tablet: icon rail with short labels. Desktop: full sidebar, collapsible to the rail. */}
      <aside
        className={`hidden shrink-0 border-r border-line bg-surface md:sticky md:top-0 md:flex md:h-dvh md:w-22 md:flex-col md:self-start ${collapsed ? '' : 'lg:w-56 2xl:w-64'}`}
      >
        <div
          className={`flex h-16 shrink-0 items-center justify-center gap-2 border-b border-line ${collapsed ? '' : 'lg:justify-between lg:pr-2 lg:pl-5'}`}
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- static local brand asset */}
          <img src="/uit-logo.svg" alt="UIT" width={32} height={32} className="size-8 shrink-0" />
          <span
            className={`text-sm font-bold whitespace-nowrap text-brand-800 ${collapsed ? 'lg:hidden' : ''}`}
          >
            DKHP<span className={collapsed ? 'hidden' : 'hidden lg:inline'}> UIT</span>
          </span>
          <button
            type="button"
            aria-label={collapsed ? 'Mở rộng điều hướng' : 'Thu gọn điều hướng'}
            onClick={() => setCollapsed((value) => !value)}
            className="hidden size-11 shrink-0 items-center justify-center rounded-sm text-muted hover:bg-brand-50 lg:flex"
          >
            {collapsed ? <ChevronsRight size={20} /> : <ChevronsLeft size={20} />}
          </button>
        </div>
        <nav
          aria-label="Điều hướng nhân viên"
          className={`min-h-0 flex-1 overflow-y-auto p-2 ${collapsed ? '' : 'lg:p-3'}`}
        >
          <ul className="space-y-1" aria-busy={navLoading}>
            {navLoading
              ? times(8).map((item) => (
                  <li
                    key={item}
                    aria-hidden="true"
                    className={`flex min-h-14 flex-col items-center justify-center gap-2 px-1 py-2 ${collapsed ? '' : 'lg:min-h-11 lg:flex-row lg:justify-start lg:gap-3 lg:px-3'}`}
                  >
                    <Skeleton className="size-5 shrink-0 rounded-sm" />
                    <Skeleton
                      className={`h-2.5 w-12 rounded-sm ${collapsed ? '' : `lg:h-3 ${item % 2 ? 'lg:w-24' : 'lg:w-32'}`}`}
                    />
                  </li>
                ))
              : null}
            {items.map(({ href, label, short, icon: Icon }) => {
              const active = isActive(pathname, href)
              return (
                <li key={href}>
                  <Link
                    href={href}
                    aria-label={label}
                    title={label}
                    aria-current={active ? 'page' : undefined}
                    className={`relative flex min-h-14 flex-col items-center justify-center gap-1 rounded-sm px-1 py-2 text-ink ${collapsed ? '' : 'lg:min-h-11 lg:flex-row lg:justify-start lg:gap-3 lg:px-3'} ${active ? 'bg-brand-50 font-semibold text-brand-700' : 'hover:bg-brand-50'}`}
                  >
                    <Icon size={20} strokeWidth={1.5} aria-hidden="true" className="shrink-0" />
                    <span className={`text-xs whitespace-nowrap ${collapsed ? '' : 'lg:hidden'}`}>
                      {short}
                    </span>
                    <span className={`hidden text-sm ${collapsed ? '' : 'lg:inline'}`}>
                      {label}
                    </span>
                    {href === '/staff/bank' && unmatched > 0 ? (
                      <span
                        data-testid="sidebar-unmatched-badge"
                        className={`absolute top-1 right-1 rounded-full bg-warning-50 px-1.5 text-xs font-semibold text-warning-700 ${collapsed ? '' : 'lg:static lg:ml-auto lg:py-0.5'}`}
                      >
                        {unmatched}
                      </span>
                    ) : null}
                  </Link>
                </li>
              )
            })}
          </ul>
        </nav>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <SessionWatcher />
        <header className="hidden h-16 shrink-0 items-center gap-3 border-b border-line bg-surface px-6 md:flex xl:gap-4 xl:px-8">
          <select
            aria-label="Chọn học kỳ"
            value={term}
            onChange={(event) => setTerm(event.target.value)}
            className="hidden h-11 rounded-sm border border-neutral-200 bg-surface px-2 text-sm text-ink xl:block"
          >
            <option value="20262">HK2 2026-2027 · 20262</option>
            <option value="20261">HK1 2026-2027 · 20261</option>
          </select>
          {searchForm}
          {roleSwitch}
          <div className="ml-auto flex shrink-0 items-center gap-1">
            <div className="mr-2 hidden text-right lg:block">
              <p className="text-sm font-medium whitespace-nowrap">
                {user?.fullName ?? (failed ? '' : <Line className="ml-auto w-32" />)}
              </p>
              <p className="text-xs text-muted">
                {role ? (
                  ROLE_LABELS[role]
                ) : failed ? (
                  ''
                ) : (
                  <Line size="xs" className="ml-auto w-24" />
                )}
              </p>
            </div>
            <Link
              href="/change-password"
              aria-label="Đổi mật khẩu"
              title="Đổi mật khẩu"
              className="flex size-11 items-center justify-center rounded-sm text-muted hover:bg-brand-50 hover:text-brand-700"
            >
              <KeyRound size={20} aria-hidden="true" />
            </Link>
            <LogoutButton className="border border-line" />
          </div>
        </header>
        <main className="min-w-0 flex-1 px-4 py-4 md:p-6 xl:p-8">
          <div className="mx-auto max-w-[1440px]">{children}</div>
        </main>
      </div>
    </div>
  )
}
