'use client'

import { money } from '@/lib/tuition'
import { useEffect, useRef, useState } from 'react'
import { Check, Clock3, Printer, Search, X } from 'lucide-react'
import Link from 'next/link'

import { RegistrationSkeleton } from '@/components/skeletons/student'
import { Banner, Button, Card, chipClass, Input, LoadError, Modal } from '@/components/ui'
import { api } from '@/lib/auth'
import { isTemporaryError, notifyApiError, notifySuccess } from '@/lib/notifications'
import { clashLabel, sectionClash } from '@/lib/schedule'
import {
  ATTEMPT_LABELS,
  DAY_LABELS,
  PHASE_LABELS,
  canSelectSection,
  formatCountdown,
  isPracticeGroup,
  isTheoryAlone,
  missingPractice,
  PRACTICE_MODE_LABELS,
  sectionDays,
  type FormRow,
  type RegistrationOverview,
  type RegistrationResult,
  type Section,
} from '@/lib/registration'

type Filters = {
  q: string
  available: boolean
  day: number | null
  courseType: string
  reserved: boolean
  noClash: boolean
}

const EMPTY_FILTERS: Filters = {
  q: '',
  available: false,
  day: null,
  courseType: '',
  reserved: false,
  noClash: false,
}

function matchesFilters(section: Section, filters: Filters, admissionYear: number): boolean {
  const query = filters.q.trim().toLocaleLowerCase('vi')
  const label = `${section.courseCode} ${section.courseName} ${section.code}`.toLocaleLowerCase(
    'vi',
  )
  return (
    label.includes(query) &&
    (!filters.available || section.remaining > 0) &&
    (filters.day === null || section.days.includes(filters.day)) &&
    (!filters.courseType || section.courseType === filters.courseType) &&
    (!filters.reserved || section.reservedAdmissionYear === admissionYear) &&
    (!filters.noClash || section.clash === null)
  )
}

export function RegistrationPage() {
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS)
  const [data, setData] = useState<RegistrationOverview | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [selected, setSelected] = useState<number[]>([])
  const [results, setResults] = useState<RegistrationResult[]>([])
  const [submitting, setSubmitting] = useState(false)
  const [cancelTarget, setCancelTarget] = useState<FormRow | null>(null)
  const [cancelling, setCancelling] = useState(false)
  const [showBm5, setShowBm5] = useState(false)
  const [reloadToken, setReloadToken] = useState(0)
  const [nowMs, setNowMs] = useState(0)
  const [refreshing, setRefreshing] = useState(false)
  const cancelKeyRef = useRef<{ id: number; key: string } | null>(null)
  const keyRef = useRef<{ sectionIds: number[]; key: string } | null>(null)

  useEffect(() => {
    let active = true
    const load = () => {
      setRefreshing(true)
      // Keep the complete LT/TH graph even when display filters hide one side of a pair.
      void api<RegistrationOverview>('/registration')
        .then((response) => {
          if (active) {
            setData(response)
            setNowMs(Date.parse(response.now))
            setLoadError(null)
          }
        })
        .catch((error: unknown) => {
          // With a list already on screen this only marks it as stale; the next poll tries again.
          if (active)
            setLoadError(error instanceof Error ? error.message : 'Không tải được danh sách lớp.')
        })
        .finally(() => {
          if (active) setRefreshing(false)
        })
    }
    load()
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') load()
    }, 15000)
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [reloadToken])

  useEffect(() => {
    const timer = setInterval(() => setNowMs((value) => value + 1000), 1000)
    return () => clearInterval(timer)
  }, [])

  const refresh = () => setReloadToken((value) => value + 1)
  const canWrite = data?.permission.state === 'OPEN'
  const sections = data?.sections ?? []
  const selectedSections = sections.filter((section) => selected.includes(section.id))
  const selectedCredits = selectedSections.reduce((sum, section) => sum + section.credits, 0)
  const waiting = missingPractice(selectedSections)
  const countdown = data?.permission.countdownTo
    ? formatCountdown(Date.parse(data.permission.countdownTo) - nowMs)
    : null

  const toggle = (section: Section) => {
    if (submitting) return
    setSelected((current) => {
      if (current.includes(section.id)) {
        const parentId = section.parentSectionId ?? section.id
        return current.filter(
          (id) =>
            id !== parentId &&
            !sections.some((item) => item.id === id && item.parentSectionId === parentId),
        )
      }
      return canSelectSection(
        section,
        sections.filter((item) => current.includes(item.id)),
      )
        ? [...current, section.id]
        : current
    })
  }

  const submit = async () => {
    if (submitting || selected.length === 0 || waiting.length > 0 || !canWrite) return
    const previous = keyRef.current
    const sameRequest =
      previous?.sectionIds.length === selected.length &&
      selected.every((id, index) => id === previous.sectionIds[index])
    const key = sameRequest ? previous.key : crypto.randomUUID()
    keyRef.current = { sectionIds: selected, key }
    setSubmitting(true)
    try {
      const response = await api<
        Pick<RegistrationOverview, 'form' | 'permission'> & { results: RegistrationResult[] }
      >('/registration/requests', {
        method: 'POST',
        headers: { 'Idempotency-Key': key },
        body: JSON.stringify({ sectionIds: selected }),
      })
      keyRef.current = null
      const registeredCourses = new Set(response.form.rows.map((row) => row.courseCode))
      setData(
        (current) =>
          current && {
            ...current,
            form: response.form,
            permission: response.permission,
            sections: current.sections.map((section) => ({
              ...section,
              registered: registeredCourses.has(section.courseCode),
            })),
          },
      )
      // ADR-0029: green toast only when everything succeeded; otherwise one dialog lists every class.
      if (response.results.every((result) => result.ok))
        notifySuccess(`Đã đăng ký ${response.results.length} lớp.`)
      else setResults(response.results)
      setSelected([])
      refresh()
    } catch (error) {
      notifyApiError(error, () => void submit(), 'Chưa gửi được đăng ký')
    } finally {
      setSubmitting(false)
    }
  }

  const cancel = async () => {
    if (!cancelTarget) return
    // A retry must repeat the same request, not cancel a second time.
    const key =
      cancelKeyRef.current?.id === cancelTarget.id ? cancelKeyRef.current.key : crypto.randomUUID()
    cancelKeyRef.current = { id: cancelTarget.id, key }
    setCancelling(true)
    try {
      const response = await api<{ cancelledEnrollments: { sectionCode: string }[] }>(
        `/registration/enrollments/${cancelTarget.id}/cancel`,
        {
          method: 'POST',
          headers: { 'Idempotency-Key': key },
        },
      )
      notifySuccess(
        `Đã huỷ lớp ${response.cancelledEnrollments.map((row) => row.sectionCode).join(' và ')}.`,
      )
      cancelKeyRef.current = null
      setCancelTarget(null)
      refresh()
    } catch (error) {
      notifyApiError(error, () => void cancel(), `Chưa huỷ được lớp ${cancelTarget.sectionCode}`)
      if (!isTemporaryError(error)) {
        cancelKeyRef.current = null
        setCancelTarget(null)
      }
    } finally {
      setCancelling(false)
    }
  }

  if (!data)
    return loadError ? (
      <LoadError onRetry={refresh}>{loadError}</LoadError>
    ) : (
      <RegistrationSkeleton />
    )

  const visibleSections = sections.filter((section) => {
    if (selected.includes(section.id)) return true
    const parent = sections.find((item) => item.id === section.parentSectionId)
    if (parent && selected.includes(parent.id)) return canSelectSection(section, selectedSections)
    const courseCode = (parent ?? section).courseCode
    if (selectedSections.some((item) => !isPracticeGroup(item) && item.courseCode === courseCode))
      return false
    return matchesFilters(section, filters, data.student.admissionYear)
  })
  const full = (section: Section) => section.remaining === 0
  const clashFor = (section: Section) =>
    section.clash ??
    sectionClash(
      section,
      selectedSections.filter((item) => item.id !== section.id),
    )
  const revealClash = (code: string) => {
    document.querySelector(`[data-testid="section-${CSS.escape(code)}"]`)?.scrollIntoView({
      behavior: 'smooth',
      block: 'center',
    })
  }

  return (
    <div className="space-y-4 pb-24 md:space-y-5 lg:pb-0">
      <header>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-2xl font-bold text-ink md:text-3xl">Đăng ký học phần</h1>
          {data.term ? (
            <span className="rounded-sm bg-brand-50 px-2 py-1 text-xs font-semibold text-brand-700">
              {PHASE_LABELS[data.term.phase] ?? data.term.phase}
            </span>
          ) : null}
        </div>
        <p className="mt-1 text-sm text-muted">
          {data.term ? `${data.term.name} · ` : ''}
          <span className="font-mono">{data.term?.code ?? ''}</span> ·{' '}
          {data.student.trainingSystemName}{' '}
          <span className="font-mono">{data.student.trainingSystemCode}</span>
        </p>
      </header>

      <Banner
        tone={canWrite ? 'info' : 'warning'}
        action={
          countdown ? (
            <span
              data-testid="countdown"
              className="tabular inline-flex items-center gap-1 font-mono"
            >
              <Clock3 size={16} /> {countdown}
            </span>
          ) : null
        }
      >
        <span data-testid="permission-message">{data.permission.message}</span>
      </Banner>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(320px,0.55fr)] xl:gap-6">
        <Card className="min-w-0 self-start">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-semibold text-ink">Môn mở trong kỳ</h2>
            {refreshing ? (
              <span className="text-xs text-muted" role="status">
                Đang cập nhật…
              </span>
            ) : loadError ? (
              <span className="text-xs text-warning-700" role="status">
                Chưa cập nhật được, số chỗ có thể đã cũ.
              </span>
            ) : null}
          </div>
          <p className="mt-1 text-xs text-muted">
            Với môn có thực hành, chọn lớp LT trước rồi chọn một nhóm TH của lớp đó. Bỏ chọn một lớp
            sẽ bỏ chọn cả cặp LT–TH.
          </p>
          <div className="mt-3 grid gap-3">
            <div className="relative">
              <Search size={18} className="absolute top-3.5 left-3 text-muted" />
              <Input
                aria-label="Tìm mã hoặc tên môn"
                placeholder="Tìm mã hoặc tên môn"
                value={filters.q}
                onChange={(event) => setFilters({ ...filters, q: event.target.value })}
                className="pl-10"
              />
            </div>
            {/* Mobile: one swipeable row per filter kind, so the class list starts on the first
                screen. From 768px everything fits, so the chips wrap. */}
            <div className="-mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:flex-wrap md:px-0">
              <button
                type="button"
                aria-pressed={filters.available}
                onClick={() => setFilters({ ...filters, available: !filters.available })}
                className={chipClass(filters.available)}
              >
                Còn chỗ
              </button>
              <button
                type="button"
                aria-pressed={filters.noClash}
                onClick={() => setFilters({ ...filters, noClash: !filters.noClash })}
                className={chipClass(filters.noClash)}
              >
                Không trùng lịch
              </button>
              <button
                type="button"
                aria-pressed={filters.courseType === 'THEORY'}
                onClick={() =>
                  setFilters({
                    ...filters,
                    courseType: filters.courseType === 'THEORY' ? '' : 'THEORY',
                  })
                }
                className={chipClass(filters.courseType === 'THEORY')}
              >
                LT
              </button>
              <button
                type="button"
                aria-pressed={filters.courseType === 'PRACTICE'}
                onClick={() =>
                  setFilters({
                    ...filters,
                    courseType: filters.courseType === 'PRACTICE' ? '' : 'PRACTICE',
                  })
                }
                className={chipClass(filters.courseType === 'PRACTICE')}
              >
                TH
              </button>
              <button
                type="button"
                aria-pressed={filters.reserved}
                onClick={() => setFilters({ ...filters, reserved: !filters.reserved })}
                className={chipClass(filters.reserved)}
              >
                Dành cho Khoá {data.student.cohortCode.replace(/^K/, '')}
              </button>
            </div>
            <div
              role="group"
              aria-label="Lọc theo thứ"
              className="-mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:flex-wrap md:px-0"
            >
              {Object.entries(DAY_LABELS).map(([day, label]) => (
                <button
                  key={day}
                  type="button"
                  aria-pressed={filters.day === Number(day)}
                  onClick={() =>
                    setFilters({
                      ...filters,
                      day: filters.day === Number(day) ? null : Number(day),
                    })
                  }
                  className={`min-w-11 ${chipClass(filters.day === Number(day))}`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {visibleSections.length === 0 ? (
            <p className="mt-4 rounded-sm bg-neutral-50 p-4 text-sm text-muted">
              Không có lớp phù hợp. Thử đổi bộ lọc hoặc tìm tên môn khác.
            </p>
          ) : (
            <ul className="mt-4 grid gap-3 md:max-lg:grid-cols-2 2xl:grid-cols-2">
              {visibleSections.map((section) => {
                const group = isPracticeGroup(section)
                const parent = group
                  ? sections.find((item) => item.id === section.parentSectionId)
                  : undefined
                const mode = parent?.practiceMode ?? section.practiceMode
                const chosen = selected.includes(section.id)
                const clash = clashFor(section)
                const blocked = !canSelectSection(section, selectedSections)
                const showClash = !chosen && !blocked && clash
                const disabled =
                  submitting ||
                  (!chosen &&
                    (blocked || (!showClash && (!canWrite || full(section) || section.registered))))
                const percent = section.capacity
                  ? Math.round((section.enrolledCount / section.capacity) * 100)
                  : 0
                return (
                  <li
                    key={section.id}
                    data-testid={`section-${section.code}`}
                    className={`course-card rounded-md border p-4 lg:grid lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center lg:gap-4 ${group ? 'ml-2 border-l-2 border-brand-200' : ''} ${clash ? 'border-danger-600 bg-danger-50' : chosen ? 'border-brand-500 bg-brand-50' : 'border-line bg-surface'} ${section.prerequisite.state === 'MISSING' ? 'opacity-75' : ''}`}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p className="font-mono text-sm font-semibold text-brand-700">
                            {section.courseCode}
                            <span className="text-muted"> · {section.code}</span>
                          </p>
                          <p className="text-sm font-medium text-ink">{section.courseName}</p>
                          {group || (section.requiresPractice && !section.pairingIssue) ? (
                            <p className="mt-1 text-xs font-medium text-brand-700">
                              {group ? 'Nhóm thực hành · ' : 'Có nhóm thực hành · '}
                              {PRACTICE_MODE_LABELS[mode ?? ''] ?? 'Theo lịch'}
                            </p>
                          ) : null}
                        </div>
                        <span className="tabular rounded-sm bg-neutral-50 px-2 py-1 text-xs text-muted">
                          {section.credits} TC · {ATTEMPT_LABELS[section.attemptType]}
                        </span>
                      </div>
                      <p className="mt-2 text-xs text-muted">
                        {sectionDays(section)} · {section.lecturer ?? 'Chưa phân công'}
                        {section.language ? ` · ${section.language}` : ''}
                      </p>
                      {section.meetings.length > 0 ? (
                        <div className="mt-3 flex flex-wrap gap-1.5" aria-label="Chi tiết lịch học">
                          {section.meetings.map((meeting, index) => (
                            <span
                              key={`${meeting.dayOfWeek}-${meeting.startSlot}-${index}`}
                              className="schedule-chip"
                            >
                              {DAY_LABELS[meeting.dayOfWeek]} · tiết {meeting.startSlot}–
                              {meeting.endSlot}
                              {meeting.room ? ` · ${meeting.room}` : ''}
                            </span>
                          ))}
                        </div>
                      ) : null}
                      {section.reservedAdmissionYear ? (
                        <p className="mt-1 text-xs text-muted">
                          Dành cho khoá {section.reservedAdmissionYear}
                        </p>
                      ) : null}
                      {section.pairingIssue ? (
                        <p
                          data-testid={`pairing-${section.code}`}
                          className="mt-1 text-xs font-semibold text-warning-700"
                        >
                          {section.pairingIssue}
                        </p>
                      ) : null}
                      {section.prerequisite.message ? (
                        <p
                          data-testid={`prerequisite-${section.code}`}
                          className={`mt-1 text-xs font-semibold ${section.prerequisite.state === 'MISSING' ? 'text-danger-700' : 'text-warning-700'}`}
                        >
                          {section.prerequisite.message}
                        </p>
                      ) : null}
                      <div className="mt-3 flex items-center gap-3">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-brand-100">
                          <div
                            className="h-full rounded-full bg-brand-500"
                            style={{ width: `${percent}%` }}
                          />
                        </div>
                        <span className="tabular text-xs text-muted">
                          Còn {section.remaining}/{section.capacity}
                        </span>
                      </div>
                      {clash ? (
                        <p
                          data-testid={`clash-${section.code}`}
                          className="mt-2 text-xs font-semibold text-danger-700"
                        >
                          {clashLabel(clash)}
                        </p>
                      ) : null}
                      {full(section) || section.registered ? (
                        <p className="mt-2 text-xs font-semibold text-warning-700">
                          {full(section) ? 'Đã đầy' : 'Đã đăng ký · ' + section.code}
                        </p>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      aria-label={
                        showClash ? `Xem lớp trùng ${section.code}` : `Chọn lớp ${section.code}`
                      }
                      aria-pressed={chosen}
                      disabled={disabled}
                      onClick={() =>
                        showClash ? revealClash(showClash.withCode) : toggle(section)
                      }
                      className={`mt-3 flex min-h-11 w-full items-center justify-center gap-2 rounded-sm text-sm font-semibold whitespace-nowrap md:ml-auto md:w-auto md:px-4 lg:mt-0 ${showClash ? 'border border-danger-600 bg-surface text-danger-700' : chosen ? 'bg-brand-700 text-white' : 'border border-brand-200 bg-surface text-brand-700 dark:text-brand-300'} disabled:cursor-not-allowed disabled:opacity-50`}
                    >
                      {chosen ? <Check size={16} /> : null}
                      {showClash ? 'Xem lớp trùng' : chosen ? 'Đã chọn' : 'Chọn lớp'}
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </Card>

        <aside
          id="registration-form"
          aria-label="Phiếu đăng ký học phần"
          className="min-w-0 scroll-mt-20 lg:sticky lg:top-20 lg:flex lg:max-h-[calc(100dvh-6rem)] lg:flex-col lg:gap-3 lg:self-start"
        >
          {/* Below 1024px the form sits under the class list, so this bar floats and doubles as the
              way down to it. On desktop the form is always beside the list. */}
          <div
            className={`fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-20 mx-auto max-w-[720px] px-4 md:bottom-4 lg:static lg:m-0 lg:max-w-none lg:shrink-0 lg:px-0 ${selected.length > 0 ? '' : 'lg:hidden'}`}
          >
            <div className="flex items-center justify-between gap-3 rounded-md border border-brand-200 bg-surface p-2 pl-3 shadow-lg md:p-3 dark:border-line">
              {selected.length > 0 ? (
                <>
                  <div className="text-sm">
                    <p className="font-semibold text-ink">Đã chọn {selected.length} lớp</p>
                    <p className="tabular text-muted">{selectedCredits} tín chỉ</p>
                    {waiting.length > 0 ? (
                      <p className="text-xs font-medium text-warning-700">
                        {`Chọn nhóm TH cho ${waiting.map((section) => section.code).join(', ')}.`}
                      </p>
                    ) : null}
                  </div>
                  <Button
                    aria-label={`Đăng ký ${selected.length} lớp`}
                    className="shrink-0 whitespace-nowrap"
                    disabled={!canWrite || waiting.length > 0}
                    loading={submitting}
                    onClick={() => void submit()}
                  >
                    Đăng ký {selected.length} lớp
                  </Button>
                </>
              ) : (
                <a
                  href="#registration-form"
                  className="flex min-h-11 flex-1 items-center justify-between gap-3 text-sm"
                >
                  <span className="tabular text-muted">
                    <span className="font-semibold text-ink">Phiếu</span> · {data.form.totalCredits}
                    /{data.form.maxCredits} TC · {data.form.rows.length} lớp
                  </span>
                  <span className="shrink-0 px-2 font-semibold text-brand-700 dark:text-brand-300">
                    Xem phiếu
                  </span>
                </a>
              )}
            </div>
          </div>
          <Card className="lg:overflow-y-auto">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-lg font-semibold text-ink">Phiếu đăng ký học phần</h2>
              <span
                data-testid="credit-total"
                className="tabular text-sm font-semibold whitespace-nowrap text-brand-700 dark:text-brand-300"
              >
                {data.form.totalCredits}/{data.form.maxCredits} tín chỉ
              </span>
            </div>
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-brand-100">
              <div
                className="h-full rounded-full bg-brand-500"
                style={{
                  width: `${Math.min(100, (data.form.totalCredits / Math.max(1, data.form.maxCredits)) * 100)}%`,
                }}
              />
            </div>
            {data.tuitionPreview && (
              <p className="mt-3 text-sm font-medium text-ink" data-testid="registration-tuition">
                {data.tuitionPreview.netAmount === null
                  ? 'Chờ bảng phí · Bạn vẫn có thể đăng ký.'
                  : 'Học phí dự kiến · ' + money(data.tuitionPreview.netAmount)}
              </p>
            )}
            {data.form.rows.length === 0 ? (
              <p className="mt-4 text-sm text-muted">
                Bạn chưa đăng ký lớp nào. Tìm môn theo mã hoặc tên để bắt đầu.
              </p>
            ) : (
              <ul className="mt-4 space-y-2">
                {data.form.rows.map((row) => (
                  <li
                    key={row.id}
                    data-testid={`active-${row.sectionCode}`}
                    className="flex items-center justify-between gap-2 rounded-sm border border-line p-3"
                  >
                    <div className="min-w-0">
                      <p className="font-mono text-sm font-semibold text-ink">{row.sectionCode}</p>
                      <p className="text-xs wrap-break-word text-muted">
                        {row.courseName} · {row.credits} TC · {ATTEMPT_LABELS[row.attemptType]}
                      </p>
                      {row.pendingPrerequisite ? (
                        <p
                          data-testid={`conditional-${row.sectionCode}`}
                          className="mt-1 rounded-sm bg-warning-50 px-2 py-0.5 text-xs font-semibold text-warning-700"
                        >
                          Đăng ký có điều kiện
                        </p>
                      ) : null}
                      {isTheoryAlone(row, data.form.rows, sections) ? (
                        <p
                          data-testid={`theory-alone-${row.sectionCode}`}
                          className="mt-1 rounded-sm bg-warning-50 px-2 py-0.5 text-xs font-semibold text-warning-700"
                        >
                          Thiếu nhóm TH. Huỷ lớp này rồi đăng ký lại cả LT và một nhóm TH.
                        </p>
                      ) : null}
                    </div>
                    <Button
                      variant="secondary"
                      className="shrink-0 whitespace-nowrap"
                      aria-label={`Huỷ lớp ${row.sectionCode}`}
                      disabled={!canWrite}
                      onClick={() => setCancelTarget(row)}
                    >
                      Huỷ lớp
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            <details data-testid="cancelled-list" className="mt-4 rounded-sm bg-page p-3">
              <summary className="-m-3 cursor-pointer p-3 text-sm font-medium text-muted">
                Đã huỷ ({data.form.cancelled.length})
              </summary>
              <ul className="mt-4 space-y-1">
                {data.form.cancelled.map((row) => (
                  <li
                    key={row.id}
                    data-testid={`cancelled-${row.sectionCode}`}
                    className="text-sm text-muted"
                  >
                    <span className="line-through">
                      {row.sectionCode} · {row.courseName}
                    </span>
                    {row.cancellationReason ? (
                      <span
                        data-testid={`cancel-reason-${row.sectionCode}`}
                        className="ml-2 font-medium text-warning-700"
                      >
                        {row.cancellationReason}
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
            </details>
            <div className="mt-4 flex flex-wrap gap-2">
              <Link
                href="/student/schedule?scope=registering"
                data-testid="preview-schedule"
                className="inline-flex min-h-11 items-center justify-center rounded-sm border border-brand-200 bg-surface px-4 text-sm font-semibold text-brand-700"
              >
                Xem thời khoá biểu
              </Link>
              <Button variant="secondary" data-testid="print-bm5" onClick={() => setShowBm5(true)}>
                <Printer size={16} /> In phiếu đăng ký (BM5)
              </Button>
            </div>
          </Card>
        </aside>
      </div>

      {results.length > 0 ? (
        <div className="max-md:[&_dialog]:m-auto! max-md:[&_dialog]:w-[calc(100%_-_2rem)]! max-md:[&_dialog]:rounded-lg!">
          <Modal
            label="Kết quả đăng ký học phần"
            title={`Đăng ký được ${results.filter((result) => result.ok).length}/${results.length} lớp`}
            onClose={() => setResults([])}
            footer={<Button onClick={() => setResults([])}>Đã hiểu</Button>}
          >
            <ul className="space-y-2">
              {results.map((result) =>
                result.ok ? (
                  <li
                    key={result.sectionId}
                    data-testid={`result-ok-${result.sectionCode}`}
                    className="rounded-sm border border-success-600/30 bg-success-50 p-3 text-sm text-success-700"
                  >
                    <p className="font-semibold">
                      <Check size={16} aria-hidden="true" className="mr-1 inline" />
                      {result.sectionCode}
                    </p>
                    <p className="mt-1">Đã đăng ký, chỗ được giữ trong phiếu.</p>
                  </li>
                ) : (
                  <li
                    key={result.sectionId}
                    data-testid={`result-${result.code ?? 'error'}`}
                    className="rounded-sm border border-danger-600/30 bg-danger-50 p-3 text-sm text-danger-700"
                  >
                    <p className="font-semibold">
                      <X size={16} aria-hidden="true" className="mr-1 inline" />
                      {result.sectionCode || `Lớp #${result.sectionId}`}
                    </p>
                    <p className="mt-1">{result.message ?? 'Không đăng ký được lớp này.'}</p>
                  </li>
                ),
              )}
            </ul>
          </Modal>
        </div>
      ) : null}

      {cancelTarget ? (
        <Modal
          label="Huỷ lớp"
          title={`Huỷ lớp ${cancelTarget.sectionCode}?`}
          footer={
            <>
              <Button variant="ghost" onClick={() => setCancelTarget(null)}>
                Giữ lại
              </Button>
              <Button
                variant="danger"
                loading={cancelling}
                aria-label="Xác nhận huỷ"
                onClick={() => void cancel()}
              >
                Xác nhận huỷ
              </Button>
            </>
          }
        >
          <p className="text-sm text-muted">
            Huỷ lớp LT thì huỷ luôn nhóm thực hành con; huỷ nhóm thực hành thì huỷ luôn lớp LT cha.
            Chỗ của cả hai được trả ngay; muốn sang lớp khác bạn phải đăng ký lại.
          </p>
        </Modal>
      ) : null}

      {showBm5 ? (
        <div className="fixed inset-0 z-40 overflow-y-auto bg-black/40 md:p-8">
          <div className="mx-auto min-h-full max-w-3xl bg-surface p-4 shadow-lg md:min-h-0 md:rounded-md md:p-6">
            <div className="print-hide flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setShowBm5(false)}>
                Đóng
              </Button>
              <Button data-testid="bm5-print" onClick={() => window.print()}>
                <Printer size={16} /> In BM5
              </Button>
            </div>
            <article
              data-testid="bm5-form"
              className="print-area mt-4 overflow-x-auto bg-white p-2 text-ink md:p-6"
            >
              <h2 className="text-center text-lg font-bold uppercase">
                BM5: Phiếu đăng ký học phần
              </h2>
              <table className="mt-4 w-full border-collapse text-sm">
                <tbody>
                  <tr>
                    <td className="py-1 font-medium">Số phiếu:</td>
                    <td data-testid="bm5-number" className="py-1 font-mono">
                      {data.form.id ?? '—'}
                    </td>
                    <td className="py-1 font-medium">Ngày lập:</td>
                    <td data-testid="bm5-date" className="py-1">
                      {new Date(Date.parse(data.now)).toLocaleDateString('vi-VN')}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-1 font-medium">Mã số sinh viên:</td>
                    <td data-testid="bm5-student" className="py-1 font-mono">
                      {data.student.studentCode}
                    </td>
                    <td className="py-1 font-medium">Học kỳ:</td>
                    <td data-testid="bm5-term" className="py-1">
                      {data.term?.name ?? '—'}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-1 font-medium">Năm học:</td>
                    <td data-testid="bm5-year" className="py-1" colSpan={3}>
                      {data.term?.name.match(/\d{4}–\d{4}/)?.[0] ?? '—'}
                    </td>
                  </tr>
                </tbody>
              </table>
              <table className="mt-4 w-full border-collapse border border-neutral-400 text-sm">
                <thead>
                  <tr className="bg-neutral-100">
                    <th className="border border-neutral-400 px-2 py-2">Stt</th>
                    <th className="border border-neutral-400 px-2 py-2 text-left">Môn học</th>
                    <th className="border border-neutral-400 px-2 py-2">Số tín chỉ</th>
                    <th className="border border-neutral-400 px-2 py-2 text-left">Lớp học phần</th>
                    <th className="border border-neutral-400 px-2 py-2 text-left">Hình thức học</th>
                  </tr>
                </thead>
                <tbody>
                  {data.form.rows.map((row, index) => (
                    <tr key={row.id} data-testid={`bm5-row-${row.sectionCode}`}>
                      <td className="border border-neutral-400 px-2 py-2 text-center">
                        {index + 1}
                      </td>
                      <td className="border border-neutral-400 px-2 py-2">{row.courseName}</td>
                      <td className="border border-neutral-400 px-2 py-2 text-center">
                        {row.credits}
                      </td>
                      <td className="border border-neutral-400 px-2 py-2 font-mono">
                        {row.sectionCode}
                      </td>
                      <td className="border border-neutral-400 px-2 py-2">
                        {(['FIRST', 'RETAKE', 'IMPROVEMENT'] as const)
                          .map(
                            (type) =>
                              `${type === row.attemptType ? '☑' : '□'} ${ATTEMPT_LABELS[type]}`,
                          )
                          .join(' ')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-4 text-sm font-semibold">
                Tổng: {data.form.totalCredits}/{data.form.maxCredits} tín chỉ
              </p>
              <p className="mt-8 text-right text-sm">Người lập phiếu · Sinh viên</p>
            </article>
          </div>
        </div>
      ) : null}
    </div>
  )
}
