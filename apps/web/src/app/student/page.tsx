import { ArrowRight, BookOpen, CalendarDays, Wallet } from 'lucide-react'
import Link from 'next/link'

const SHORTCUTS = [
  {
    href: '/student/registration',
    label: 'Đăng ký học phần',
    note: 'Chọn lớp và theo dõi phiếu đăng ký',
    icon: BookOpen,
  },
  {
    href: '/student/schedule',
    label: 'Lịch học',
    note: 'Thời khoá biểu của bạn',
    icon: CalendarDays,
  },
  { href: '/student/tuition', label: 'Học phí', note: 'Công nợ và QR học phí', icon: Wallet },
]

export default function StudentHome() {
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold text-ink md:text-3xl">Trang chủ</h1>
      <section className="rounded-md bg-brand-900 p-5 text-white md:flex md:items-center md:justify-between md:gap-6 md:p-6 lg:p-8 dark:bg-brand-950">
        <div>
          <p className="text-sm text-brand-100">Học kỳ hiện tại</p>
          <h2 className="mt-1 text-2xl font-bold whitespace-nowrap lg:text-3xl">HK2 2026-2027</h2>
          <p className="mt-1 font-mono text-sm text-brand-100">20262</p>
        </div>
        <Link
          href="/student/registration"
          className="mt-4 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-sm bg-white px-5 text-sm font-semibold text-brand-900 hover:bg-brand-50 md:mt-0 md:w-auto dark:bg-brand-100 dark:text-brand-950"
        >
          Vào đăng ký <ArrowRight size={18} strokeWidth={1.5} aria-hidden="true" />
        </Link>
      </section>

      {/* Mobile: compact rows. Tablet and desktop: three equal cards. */}
      <nav aria-label="Truy cập nhanh">
        <ul className="grid gap-3 md:grid-cols-3 md:gap-4 lg:gap-6">
          {SHORTCUTS.map(({ href, label, note, icon: Icon }) => (
            <li key={href}>
              <Link
                href={href}
                className="group flex h-full items-center gap-4 rounded-md border border-line bg-surface p-4 hover:border-brand-500 md:flex-col md:items-start md:p-5 lg:p-6"
              >
                <Icon
                  size={24}
                  strokeWidth={1.5}
                  aria-hidden="true"
                  className="shrink-0 text-brand-700 dark:text-brand-300"
                />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold text-ink group-hover:underline lg:text-lg">
                    {label}
                  </span>
                  <span className="mt-0.5 block text-sm text-muted">{note}</span>
                </span>
                <ArrowRight
                  size={18}
                  strokeWidth={1.5}
                  aria-hidden="true"
                  className="shrink-0 text-muted md:hidden"
                />
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  )
}
