'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'

import { TodoList } from '@/components/todo-list'
import { FinanceOverviewBody } from '@/components/skeletons/staff'
import { CustomDropdown } from '@/components/dropdown'
import { Card, LoadError, PageHeader, StatCard, StatGrid } from '@/components/ui'
import { api } from '@/lib/auth'
import { EMPTY_FILTERS, type FinanceFilters, type FinanceOverview } from '@/lib/finance'
import { money } from '@/lib/tuition'

/** D.4.1: how much has been collected, how much is left, and what needs attention. */
/** `2027-01-06` → `06/01/2027` */
const shortDate = (date: string) => date.split('-').reverse().join('/')

export function FinanceOverview() {
  const [filters, setFilters] = useState<FinanceFilters>(EMPTY_FILTERS)
  const [termCode, setTermCode] = useState('20262')
  const [overview, setOverview] = useState<FinanceOverview | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    void api<FinanceFilters>('/finance/filters')
      .then(setFilters)
      .catch(() => undefined)
  }, [])

  useEffect(() => {
    void api<FinanceOverview>(`/finance/overview?termCode=${termCode}`)
      .then((data) => {
        setOverview(data)
        setError('')
      })
      .catch((cause: Error) => setError(cause.message))
  }, [termCode])

  const stats = overview?.stats
  const daily = overview?.daily ?? []
  const busiest = Math.max(...daily.map((day) => day.bankTransfer + day.counter), 1)
  const target = Math.max(stats?.mustPay ?? 0, ...daily.map((day) => day.cumulative), 1)

  return (
    <div className="space-y-4 lg:space-y-6">
      <PageHeader
        title="Tổng quan thu học phí"
        actions={
          <CustomDropdown
            aria-label="Chọn học kỳ tổng quan"
            value={termCode}
            onValueChange={(value) => {
              setTermCode(value)
              setOverview(null)
              setError('')
            }}
            className="md:w-72"
          >
            {filters.terms.length === 0 ? <option value={termCode}>Học kỳ hiện tại</option> : null}
            {filters.terms.map((term) => (
              <option key={term.code} value={term.code}>
                {term.name} · {term.code}
              </option>
            ))}
          </CustomDropdown>
        }
      />
      {error ? <LoadError>{error}</LoadError> : null}
      {!overview && !error ? <FinanceOverviewBody /> : null}
      {overview && stats ? (
        <>
          <StatGrid label="Tình hình thu">
            <StatCard
              testId="stat-Số tiền phải đóng"
              label="Số tiền phải đóng"
              value={money(stats.mustPay)}
            />
            <StatCard
              testId="stat-Đã thu"
              label="Đã thu"
              value={money(stats.collected)}
              detail={`Chuyển khoản ${money(stats.collectedByChannel.bankTransfer)} · Tại quầy ${money(stats.collectedByChannel.counter)}`}
            />
            <StatCard
              testId="stat-Số tiền còn lại"
              label="Số tiền còn lại"
              value={money(stats.remaining)}
            />
            <StatCard
              testId="stat-Tỉ lệ đã đóng đủ"
              label="Tỉ lệ đã đóng đủ"
              value={`${stats.settledRatio}%`}
              detail={`${stats.settledCount}/${stats.studentCount} sinh viên`}
            />
          </StatGrid>

          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_18rem] lg:gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
            <Card>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-ink md:text-lg">
                  Tiền về theo ngày · {overview.term.name}
                </h2>
                <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
                  <li className="flex items-center gap-1.5">
                    <span className="size-2.5 rounded-xs bg-brand-300" /> Chuyển khoản
                  </li>
                  <li className="flex items-center gap-1.5">
                    <span className="size-2.5 rounded-xs bg-brand-600" /> Tại quầy
                  </li>
                </ul>
              </div>
              <div
                data-testid="finance-daily-chart"
                className="mt-4 flex h-40 items-end gap-1 border-b border-line md:h-48 md:gap-2 xl:h-64"
              >
                {daily.map((day) => (
                  <div
                    key={day.date}
                    className="flex h-full flex-1 flex-col justify-end"
                    title={`${shortDate(day.date)}: ${money(day.total)}`}
                  >
                    <div
                      className="mx-auto w-full max-w-10 rounded-t-xs bg-brand-300"
                      style={{ height: `${(day.bankTransfer / busiest) * 100}%` }}
                    />
                    <div
                      className="mx-auto w-full max-w-10 bg-brand-600"
                      style={{ height: `${(day.counter / busiest) * 100}%` }}
                    />
                  </div>
                ))}
                {daily.length === 0 ? (
                  <p className="pb-2 text-sm text-muted">Chưa có tiền về trong học kỳ này.</p>
                ) : null}
              </div>
              <div className="mt-2 flex justify-between text-xs text-muted">
                {[...new Set([daily[0]?.date, daily.at(-1)?.date])].map((date) =>
                  date ? <span key={date}>{shortDate(date)}</span> : null,
                )}
              </div>
              {daily.length > 0 ? (
                <>
                  <p className="mt-5 text-sm font-medium text-ink">
                    Luỹ kế so với mục tiêu{' '}
                    <span className="whitespace-nowrap tabular-nums">{money(stats.mustPay)}</span>
                  </p>
                  <svg
                    viewBox="0 0 100 40"
                    preserveAspectRatio="none"
                    role="img"
                    className="mt-2 h-20 w-full md:h-24"
                    aria-label="Đường luỹ kế so với số tiền phải đóng"
                  >
                    <line
                      x1="0"
                      x2="100"
                      y1={40 - (stats.mustPay / target) * 40}
                      y2={40 - (stats.mustPay / target) * 40}
                      stroke="#94a0b8"
                      strokeDasharray="2 2"
                      strokeWidth="1"
                      vectorEffect="non-scaling-stroke"
                    />
                    <polyline
                      fill="none"
                      stroke="#1a56e8"
                      strokeWidth="2"
                      vectorEffect="non-scaling-stroke"
                      points={['0,40']
                        .concat(
                          daily.map(
                            (day, index) =>
                              `${((index + 0.5) / daily.length) * 100},${40 - (day.cumulative / target) * 40}`,
                          ),
                        )
                        .join(' ')}
                    />
                  </svg>
                </>
              ) : null}
            </Card>

            <TodoList testId="finance-todos" todos={overview.todos}>
              <p className="mt-3 text-xs text-muted">
                Hạn đóng:{' '}
                {new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short' }).format(
                  new Date(overview.term.tuitionDeadline),
                )}{' '}
                · Còn nợ {stats.overdueCount} sinh viên{' '}
                <Link
                  className="inline-flex min-h-11 items-center font-medium text-brand-700 underline"
                  href={`/staff/bm7?termCode=${overview.term.code}`}
                >
                  Xem báo cáo công nợ
                </Link>
              </p>
            </TodoList>
          </div>
        </>
      ) : null}
    </div>
  )
}
