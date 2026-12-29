'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'

import { TermTimeline } from '@/components/terms/term-timeline'
import { TodoList } from '@/components/todo-list'
import { StaffOverviewBody } from '@/components/skeletons/staff'
import { Banner, buttonClass, Card, PageHeader, StatCard, StatGrid } from '@/components/ui'
import { api } from '@/lib/auth'
import type { OverviewResponse } from '@/lib/monitor'
import type { TermsResponse, TermView } from '@/lib/terms'
import { PHASE_LABELS } from '@/lib/registration'

function cardsFor(overview: OverviewResponse): { label: string; value: string | number }[] {
  const stats = overview.stats
  if (stats.phase === 'PREPARATION')
    return [
      { label: 'Thời khoá biểu', value: stats.timetableImported ? 'Đã nhập' : 'Chưa nhập' },
      { label: 'Môn mở', value: stats.offeredCourses },
      { label: 'Lớp', value: stats.sections },
      { label: 'Trùng lịch', value: stats.clashes },
    ]
  if (stats.phase === 'REGISTRATION' || stats.phase === 'ADJUSTMENT')
    return [
      { label: 'Sinh viên đã có phiếu', value: `${stats.studentsWithForm}/${stats.totalStudents}` },
      { label: 'Lớp đầy', value: stats.fullSections },
      { label: 'Lớp dưới 10 sinh viên', value: stats.smallSections },
    ]
  return [{ label: 'Dưới tín chỉ tối thiểu', value: stats.underCredits }]
}

/** C.4.1: where the term stands, what the phase cares about, and today's open work. */
export function StaffOverview() {
  const [overview, setOverview] = useState<OverviewResponse | null>(null)
  const [term, setTerm] = useState<TermView | null>(null)
  const [inProgress, setInProgress] = useState<TermView[]>([])
  const [error, setError] = useState('')

  useEffect(() => {
    let alive = true
    void Promise.all([
      api<OverviewResponse>('/monitor/overview'),
      api<TermsResponse>('/academics/terms'),
    ])
      .then(([summary, terms]) => {
        if (!alive) return
        setOverview(summary)
        const focus = terms.terms.find((item) => item.code === summary.focusTerm?.code) ?? null
        setTerm(focus)
        setInProgress(terms.terms.filter((item) => item.phase === 'IN_PROGRESS'))
        setError('')
      })
      .catch((cause: Error) => {
        if (alive) setError(cause.message)
      })
    return () => {
      alive = false
    }
  }, [])

  return (
    <div className="space-y-4 lg:space-y-6">
      <PageHeader title="Tổng quan" />
      {error ? <Banner tone="danger">{error}</Banner> : null}
      {!overview && !error ? <StaffOverviewBody /> : null}
      {overview ? (
        <StatGrid label="Thống kê theo giai đoạn">
          {cardsFor(overview).map((card) => (
            <StatCard
              key={card.label}
              testId={`stat-${card.label}`}
              label={card.label}
              value={card.value}
            />
          ))}
        </StatGrid>
      ) : null}
      {/* Mobile and tablet read top to bottom, open work first; desktop puts it in a side column. */}
      {overview ? (
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_18rem] lg:gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="min-w-0 space-y-4 max-lg:order-2 lg:space-y-6">
            {term ? (
              <Card>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-semibold text-ink md:text-lg">
                    Học kỳ {term.code} · {PHASE_LABELS[term.phase]}
                  </h2>
                  <Link href={`/staff/terms/${term.code}`} className={buttonClass('secondary')}>
                    Xem mốc thời gian
                  </Link>
                </div>
                <TermTimeline
                  now={overview?.now ?? new Date().toISOString()}
                  milestones={term.milestones}
                  editable={term.editable}
                  slots={term.slots}
                  invalidRanges={[]}
                />
              </Card>
            ) : null}
            {inProgress.map((item) => (
              <Card key={item.code}>
                <h2 className="mb-3 text-base font-semibold text-ink md:text-lg">
                  Học kỳ {item.code} · {PHASE_LABELS[item.phase]}
                </h2>
                <TermTimeline
                  now={overview?.now ?? new Date().toISOString()}
                  milestones={item.milestones}
                  editable={item.editable}
                  slots={item.slots}
                  invalidRanges={[]}
                />
              </Card>
            ))}
          </div>
          {overview ? <TodoList testId="staff-todos" todos={overview.todos} /> : null}
        </div>
      ) : null}
    </div>
  )
}
