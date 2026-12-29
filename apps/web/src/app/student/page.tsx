'use client'

import { ArrowRight, BookOpen, CalendarDays, CheckCircle2, Clock3, Wallet } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { StudentHomeBody } from '@/components/skeletons/student'
import { api } from '@/lib/auth'

type CalendarData = {
  now: string
  term: {
    code: string
    name: string
    registrationStartAt: string
    registrationEndAt: string
    adjustmentEndAt: string
  }
  cohortCode: string
  permission: { state: string; message: string; countdownTo: string | null }
  slots: { startAt: string; endAt: string }[]
  credits: number
  maxCredits: number
  sectionCount: number
}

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
    note: 'Thời khoá biểu theo tuần',
    icon: CalendarDays,
  },
  { href: '/student/tuition', label: 'Học phí', note: 'Công nợ và QR học phí', icon: Wallet },
]

const formatDate = (value: string) =>
  new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(value),
  )

export default function StudentHome() {
  const [calendar, setCalendar] = useState<CalendarData | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    void api<CalendarData>('/registration/calendar')
      .then(setCalendar)
      .catch((cause: unknown) => {
        setError(cause instanceof Error ? cause.message : 'Không tải được lịch đăng ký.')
      })
  }, [])
  const progress = calendar
    ? Math.min(100, Math.round((calendar.credits / Math.max(1, calendar.maxCredits)) * 100))
    : 0
  return (
    <div className="space-y-6 pb-8">
      <header className="animate-enter">
        <p className="eyebrow">Cổng học vụ UIT</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-ink md:text-4xl">Trang chủ</h1>
        <p className="mt-2 max-w-prose text-sm text-muted">
          Mọi mốc đăng ký, phiếu học phần và học phí của bạn ở cùng một chỗ.
        </p>
      </header>
      {error ? (
        <section
          className="panel animate-enter rounded-lg border-danger-600/30 bg-danger-50 p-5 text-danger-700"
          role="alert"
        >
          <p className="font-semibold">Không tải được lịch đăng ký</p>
          <p className="mt-1 text-sm">{error}</p>
        </section>
      ) : calendar ? (
        <section className="hero-panel animate-enter rounded-lg p-5 text-white md:p-7">
          <div className="relative z-[1] grid gap-6 lg:grid-cols-[1fr_auto] lg:items-end">
            <div>
              <p className="text-sm text-brand-100">
                {calendar.term.name} · {calendar.term.code}
              </p>
              <h2 className="mt-2 text-2xl font-bold md:text-3xl">
                Lịch đăng ký của Khoá {calendar.cohortCode.replace(/^K/, '')}
              </h2>
              <p className="mt-2 max-w-prose text-sm text-brand-100">
                {calendar.permission.message}
              </p>
              <div className="mt-5 flex flex-wrap gap-3 text-sm">
                {calendar.permission.countdownTo ? (
                  <span className="status-glass inline-flex items-center gap-2 rounded-md px-3 py-2 font-mono">
                    <Clock3 size={16} /> {formatDate(calendar.permission.countdownTo)}
                  </span>
                ) : null}
                <span className="status-glass inline-flex items-center gap-2 rounded-md px-3 py-2">
                  <CheckCircle2 size={16} /> {calendar.credits}/{calendar.maxCredits} tín chỉ
                </span>
              </div>
            </div>
            <Link
              href="/student/registration"
              className="action inline-flex min-h-12 items-center justify-center gap-2 rounded-md bg-white px-5 text-sm font-semibold text-brand-900 hover:bg-brand-50"
            >
              Mở trang đăng ký <ArrowRight size={18} />
            </Link>
          </div>
        </section>
      ) : (
        <StudentHomeBody />
      )}
      {calendar ? (
        <section
          className="panel animate-enter rounded-lg p-5 md:p-6"
          style={{ animationDelay: '80ms' }}
        >
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="eyebrow">Khung giờ của bạn</p>
              <h2 className="mt-1 text-xl font-semibold text-ink">Các mốc cần nhớ</h2>
            </div>
            <p className="font-mono text-sm text-muted">{calendar.sectionCount} lớp trong phiếu</p>
          </div>
          <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {(calendar.slots.length > 0
              ? calendar.slots.map((slot, index) => [
                  `Khung giờ ${index + 1}`,
                  slot.startAt,
                  slot.endAt,
                ])
              : [['Mở đăng ký', calendar.term.registrationStartAt, calendar.term.registrationEndAt]]
            ).map(([label, start, end]) => (
              <div key={label} className="timeline-item rounded-md bg-page p-4">
                <p className="text-xs font-medium text-muted">{label}</p>
                <p className="mt-2 font-mono text-sm font-semibold text-ink">
                  {formatDate(start ?? '')}
                </p>
                <p className="mt-1 text-xs text-muted">đến {formatDate(end ?? '')}</p>
              </div>
            ))}
            <div className="timeline-item rounded-md bg-page p-4">
              <p className="text-xs font-medium text-muted">Điều chỉnh đến</p>
              <p className="mt-2 font-mono text-sm font-semibold text-ink">
                {formatDate(calendar.term.adjustmentEndAt)}
              </p>
            </div>
          </div>
          <div className="mt-5">
            <div className="mb-2 flex justify-between text-xs text-muted">
              <span>Tiến độ phiếu</span>
              <span className="font-mono">{progress}%</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-brand-100">
              <div
                className="h-full rounded-full bg-brand-500 transition-[width] duration-500"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        </section>
      ) : null}
      <nav aria-label="Truy cập nhanh">
        <p className="eyebrow mb-3">Đi đến</p>
        <ul className="grid gap-3 md:grid-cols-3 md:gap-4">
          {SHORTCUTS.map(({ href, label, note, icon: Icon }, index) => (
            <li
              key={href}
              className="animate-enter"
              style={{ animationDelay: `${140 + index * 60}ms` }}
            >
              <Link
                href={href}
                className="panel group flex h-full items-center gap-4 rounded-lg p-4 hover:-translate-y-1 hover:border-brand-300 md:flex-col md:items-start md:p-5"
              >
                <Icon
                  size={24}
                  strokeWidth={1.7}
                  aria-hidden
                  className="text-brand-600 transition-transform group-hover:scale-110"
                />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold text-ink group-hover:text-brand-700">
                    {label}
                  </span>
                  <span className="mt-1 block text-sm text-muted">{note}</span>
                </span>
                <ArrowRight
                  size={18}
                  aria-hidden
                  className="text-muted transition-transform group-hover:translate-x-1"
                />
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  )
}
