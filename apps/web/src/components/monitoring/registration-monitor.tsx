'use client'

import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useEffect, useState } from 'react'

import { UnderfilledClusters } from '@/components/monitoring/underfilled-clusters'
import { ApiError, api } from '@/lib/auth'
import { notifyApiError, notifySuccess, showProblem } from '@/lib/notifications'
import {
  filterSections,
  monitorTab,
  secondsSince,
  updatedLabel,
  type MonitorFilter,
  type MonitorResponse,
  type MonitorSection,
  type MonitorTab,
  type UnderCreditResponse,
  type UnderfilledResponse,
} from '@/lib/monitor'
import type { TermView } from '@/lib/terms'
import type { EditorResponse, EditorSection } from '@/lib/timetable'
import { SkeletonRows } from '@/components/skeletons/primitives'
import { MONITOR_COLUMNS, UNDER_CREDIT_COLUMNS } from '@/components/skeletons/staff'
import { CustomDropdown } from '@/components/dropdown'
import { SectionEditor } from '@/components/timetable/section-editor'
import {
  Banner,
  LoadError,
  buttonClass,
  Card,
  cellLinkClass,
  chipClass,
  PageHeader,
  tabClass,
  tabListClass,
} from '@/components/ui'
import { PHASE_LABELS } from '@/lib/registration'

const TH = 'px-3 py-2 text-left text-xs font-semibold tracking-wide text-muted uppercase'
const TD = 'px-3 py-2 text-sm text-ink'
const FILTERS: { value: MonitorFilter; label: string }[] = [
  { value: 'all', label: 'Tất cả' },
  { value: 'full', label: 'Đã đầy' },
  { value: 'nearFull', label: '≥ 90%' },
  { value: 'small', label: '< 10 sinh viên' },
]

/** C.4.8: one polled read, named filters, inline capacity edits and the post-chốt tab. */
export function RegistrationMonitor() {
  const [terms, setTerms] = useState<TermView[]>([])
  const [termCode, setTermCode] = useState('')
  const [data, setData] = useState<MonitorResponse | null>(null)
  const [under, setUnder] = useState<UnderCreditResponse | null>(null)
  const [underfilled, setUnderfilled] = useState<UnderfilledResponse | null>(null)
  const [reloadToken, setReloadToken] = useState(0)
  const searchParams = useSearchParams()
  const [tab, setTab] = useState<MonitorTab>(() => monitorTab(searchParams.get('tab')))
  const [filter, setFilter] = useState<MonitorFilter>('all')
  const [course, setCourse] = useState('')
  const [system, setSystem] = useState('')
  const [editing, setEditing] = useState<{ id: number; value: string } | null>(null)
  const [cellError, setCellError] = useState<{ id: number; message: string } | null>(null)
  /** The class drawer opened from a class code, with the term data it was loaded with. */
  const [classEditor, setClassEditor] = useState<{
    editor: EditorResponse
    section: EditorSection
  } | null>(null)
  const [opening, setOpening] = useState<number | null>(null)
  const [fetchedAt, setFetchedAt] = useState<string | null>(null)
  const [tick, setTick] = useState(0)
  const [error, setError] = useState('')
  const [noTerm, setNoTerm] = useState(false)

  useEffect(() => {
    let alive = true
    void api<{ terms: TermView[] }>('/academics/terms')
      .then((response) => {
        if (!alive) return
        const open = response.terms.filter((term) => term.phase !== 'CLOSED')
        setTerms(open)
        const preferred =
          open.find((term) => term.phase === 'REGISTRATION' || term.phase === 'ADJUSTMENT') ??
          open.find((term) => term.phase === 'IN_PROGRESS') ??
          open[0]
        // Only a default: a late response must never override a term the user already picked.
        if (preferred) setTermCode((current) => current || preferred.code)
        else setNoTerm(true)
      })
      .catch((cause: Error) => {
        if (alive) setError(cause.message)
      })
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    const timer = setInterval(() => setTick(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    if (!termCode) return
    let alive = true
    const load = async () => {
      try {
        const [response, clusters] = await Promise.all([
          api<MonitorResponse>(`/monitor/${termCode}/sections`),
          api<UnderfilledResponse>(`/monitor/${termCode}/underfilled-clusters`),
        ])
        if (!alive) return
        setData(response)
        setUnderfilled(clusters)
        setFetchedAt(new Date().toISOString())
        setError('')
      } catch (cause) {
        if (alive) setError((cause as Error).message)
      }
    }
    void load()
    const timer = setInterval(() => void load(), Math.max(1, data?.pollIntervalSeconds ?? 5) * 1000)
    return () => {
      alive = false
      clearInterval(timer)
    }
  }, [termCode, data?.pollIntervalSeconds, reloadToken])

  useEffect(() => {
    if (!termCode || tab !== 'under') return
    let alive = true
    void api<UnderCreditResponse>(`/monitor/${termCode}/under-credits`)
      .then((response) => {
        if (alive) setUnder(response)
      })
      .catch((cause: Error) => {
        if (alive) setError(cause.message)
      })
    return () => {
      alive = false
    }
  }, [termCode, tab])

  // LHP-02: the poll closes this tab by itself when ADJUSTMENT starts or another term is picked.
  const cancellable =
    underfilled?.window.state === 'OPEN' && underfilled.term.code === termCode ? underfilled : null
  const activeTab = tab === 'underfilled' && !cancellable ? 'sections' : tab

  const loading = !error && !noTerm
  const courses = [...new Set((data?.sections ?? []).map((section) => section.courseCode))].sort()
  const systems = [...new Set((data?.sections ?? []).map((section) => section.systemCode))].sort()
  const rows = filterSections(data?.sections ?? [], filter, course, system)

  const commit = async (section: MonitorSection) => {
    const draft = editing
    setEditing(null)
    if (!draft || draft.id !== section.id) return
    await saveCapacity(section, Number(draft.value))
  }

  const saveCapacity = async (section: MonitorSection, capacity: number) => {
    if (!Number.isInteger(capacity)) {
      setCellError({ id: section.id, message: 'Sĩ số phải là số nguyên.' })
      return
    }
    try {
      const updated = await api<{ capacity: number }>(
        `/monitor/${termCode}/sections/${section.id}/capacity`,
        { method: 'PATCH', body: JSON.stringify({ capacity }) },
      )
      setData((previous) =>
        previous
          ? {
              ...previous,
              sections: previous.sections.map((item) =>
                item.id === section.id
                  ? {
                      ...item,
                      capacity: updated.capacity,
                      fillPercent: Math.min(
                        100,
                        Math.round((item.enrolledCount / updated.capacity) * 100),
                      ),
                    }
                  : item,
              ),
            }
          : previous,
      )
      setCellError(null)
      notifySuccess(`Đã đổi sĩ số lớp ${section.code} thành ${updated.capacity}.`)
    } catch (cause) {
      const message = notifyApiError(
        cause,
        () => void saveCapacity(section, capacity),
        `Chưa đổi được sĩ số lớp ${section.code}`,
        true,
      )
      const fields =
        cause instanceof ApiError
          ? (cause.body.fieldErrors as Record<string, string> | undefined)
          : undefined
      setCellError(message ? { id: section.id, message: fields?.capacity ?? message } : null)
    }
  }

  const openClass = async (row: MonitorSection) => {
    setOpening(row.id)
    try {
      const editor = await api<EditorResponse>(`/timetable/${termCode}/editor`)
      const section = editor.sections.find((item) => item.id === row.id)
      // Someone else can close the class between two polls; the table drops it on the next one.
      if (!section || section.closedAt)
        showProblem({
          title: `Không sửa được lớp ${row.code}`,
          message: 'Lớp đã đóng hoặc không còn trong học kỳ này.',
        })
      else setClassEditor({ editor, section })
    } catch (cause) {
      notifyApiError(cause, () => void openClass(row), `Chưa mở được lớp ${row.code}`)
    } finally {
      setOpening(null)
    }
  }

  const reloadSections = async () => {
    setData(await api<MonitorResponse>(`/monitor/${termCode}/sections`))
    setFetchedAt(new Date().toISOString())
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Theo dõi đăng ký"
        description={
          <span data-testid="updated-ago" role="status">
            {fetchedAt
              ? updatedLabel(secondsSince(fetchedAt, tick))
              : loading
                ? 'Đang tải dữ liệu…'
                : error
                  ? 'Chưa tải được'
                  : 'Chưa có dữ liệu'}
          </span>
        }
        actions={
          <CustomDropdown
            aria-label="Học kỳ"
            value={termCode}
            onValueChange={(value) => {
              setTermCode(value)
              setData(null)
              setUnder(null)
              setFetchedAt(null)
              setError('')
            }}
            className="md:w-56"
          >
            {terms.length === 0 ? (
              <option value="">
                {loading ? 'Đang tải…' : error ? 'Chưa tải được' : 'Không có học kỳ'}
              </option>
            ) : null}
            {terms.map((term) => (
              <option key={term.code} value={term.code}>
                {term.code} · {PHASE_LABELS[term.phase]}
              </option>
            ))}
          </CustomDropdown>
        }
      />
      {error && data ? (
        <Banner tone="warning">
          Chưa cập nhật được số liệu mới, đang hiển thị số liệu cũ. Hệ thống sẽ tự thử lại.
        </Banner>
      ) : error ? (
        <LoadError>{error}</LoadError>
      ) : null}
      <Card flush>
        <div role="tablist" aria-label="Chế độ xem" className={`${tabListClass} md:px-2`}>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'sections'}
            onClick={() => setTab('sections')}
            className={tabClass(activeTab === 'sections')}
          >
            Lớp học phần
          </button>
          {cancellable ? (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'underfilled'}
              onClick={() => setTab('underfilled')}
              className={tabClass(activeTab === 'underfilled')}
            >
              Dưới sĩ số tối thiểu ({cancellable.clusters.length})
            </button>
          ) : null}
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'under'}
            onClick={() => setTab('under')}
            className={tabClass(activeTab === 'under')}
          >
            Dưới tín chỉ tối thiểu
          </button>
        </div>

        {activeTab === 'underfilled' && cancellable ? (
          <UnderfilledClusters
            data={cancellable}
            onCancelled={() => setReloadToken((value) => value + 1)}
          />
        ) : activeTab === 'sections' ? (
          <div role="tabpanel" className="space-y-4 pt-4">
            <div className="grid gap-2 px-4 md:px-5 xl:flex xl:items-center">
              <div className="flex gap-2 max-md:flex-wrap">
                {FILTERS.map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    aria-pressed={filter === item.value}
                    onClick={() => setFilter(item.value)}
                    className={chipClass(filter === item.value)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2 xl:ml-auto xl:w-96">
                <CustomDropdown
                  aria-label="Lọc theo môn"
                  value={course}
                  onValueChange={(value) => setCourse(value)}
                >
                  <option value="">Tất cả môn</option>
                  {courses.map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </CustomDropdown>
                <CustomDropdown
                  aria-label="Lọc theo hệ"
                  value={system}
                  onValueChange={(value) => setSystem(value)}
                >
                  <option value="">Tất cả hệ</option>
                  {systems.map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </CustomDropdown>
              </div>
            </div>
            <div role="region" aria-label="Bảng theo dõi đăng ký" className="overflow-x-auto">
              <table className="data-table w-full border-collapse md:min-w-[780px]">
                <thead className="bg-neutral-50">
                  <tr>
                    <th className={TH}>Mã lớp</th>
                    <th className={TH}>Môn</th>
                    <th className={TH}>Hệ</th>
                    <th className={TH}>Giảng viên</th>
                    <th className={TH}>Đã đăng ký / Sĩ số</th>
                    <th className={TH}>Sửa sĩ số</th>
                    <th className={TH}>Danh sách sinh viên</th>
                  </tr>
                </thead>
                <tbody>
                  {loading && !data ? <SkeletonRows columns={MONITOR_COLUMNS} /> : null}
                  {rows.map((section) => (
                    <tr key={section.id} className="border-t border-line">
                      <td data-cell="title" className={`${TD} font-mono`}>
                        <button
                          type="button"
                          aria-label={`Sửa lớp ${section.code}`}
                          title="Sửa lớp học phần"
                          aria-busy={opening === section.id}
                          disabled={opening !== null}
                          onClick={() => void openClass(section)}
                          className={`${cellLinkClass} hover:text-brand-800 disabled:cursor-wait aria-busy:opacity-60`}
                        >
                          {section.code}
                        </button>
                      </td>
                      <td data-label="Môn" className={TD}>
                        {section.courseCode}
                      </td>
                      <td data-label="Hệ" className={TD}>
                        {section.systemCode}
                      </td>
                      <td data-label="Giảng viên" className={TD}>
                        {section.lecturerName ?? '—'}
                      </td>
                      <td data-label="Đã đăng ký / Sĩ số" className={TD}>
                        <div className="tabular">
                          {section.enrolledCount} / {section.capacity}
                        </div>
                        <div
                          aria-label={`Độ đầy ${section.code}`}
                          className="mt-1 h-1.5 w-full max-w-40 rounded-sm bg-neutral-100"
                        >
                          <div
                            className={`h-1.5 rounded-sm ${
                              section.fillPercent >= 90 ? 'bg-danger-600' : 'bg-brand-500'
                            }`}
                            style={{ width: `${section.fillPercent}%` }}
                          />
                        </div>
                      </td>
                      <td data-label="Sửa sĩ số" className={TD}>
                        <input
                          aria-label={`Sĩ số ${section.code}`}
                          type="number"
                          min={1}
                          value={editing?.id === section.id ? editing.value : section.capacity}
                          onFocus={() =>
                            setEditing({ id: section.id, value: String(section.capacity) })
                          }
                          onChange={(event) =>
                            setEditing({ id: section.id, value: event.target.value })
                          }
                          onBlur={() => void commit(section)}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter') void commit(section)
                          }}
                          className="tabular h-11 w-24 rounded-sm border border-neutral-200 bg-surface px-2 text-base text-ink md:text-sm lg:h-9 lg:w-20"
                        />
                        {cellError?.id === section.id ? (
                          <span role="alert" className="ml-2 text-xs text-danger-600">
                            {cellError.message}
                          </span>
                        ) : null}
                      </td>
                      <td data-label="Danh sách sinh viên" className={TD}>
                        <Link
                          aria-label={`Danh sách sinh viên ${section.code}`}
                          href={`/staff/sections/${section.code}?term=${termCode}`}
                          className={cellLinkClass}
                        >
                          Xem danh sách
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <div role="tabpanel" className="space-y-4 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 md:px-5">
              <p className="text-sm text-muted">
                Cảnh báo sau khi chốt phiếu · tối thiểu {under?.term.minCredits ?? 14} tín chỉ.
              </p>
              <a
                aria-label="Xuất Excel danh sách dưới tín chỉ tối thiểu"
                href={`/api/monitor/${termCode}/under-credits/export`}
                download
                className={buttonClass()}
              >
                Xuất Excel
              </a>
            </div>
            <div className="overflow-x-auto">
              <table className="data-table w-full border-collapse md:min-w-[640px]">
                <thead className="bg-neutral-50">
                  <tr>
                    <th className={TH}>STT</th>
                    <th className={TH}>MSSV</th>
                    <th className={TH}>Họ tên</th>
                    <th className={TH}>Khoá</th>
                    <th className={TH}>Tổng tín chỉ</th>
                  </tr>
                </thead>
                <tbody>
                  {loading && !under ? <SkeletonRows columns={UNDER_CREDIT_COLUMNS} /> : null}
                  {(under?.rows ?? []).map((row) => (
                    <tr key={row.studentCode} className="border-t border-line">
                      <td data-label="STT" className={`${TD} tabular`}>
                        {row.stt}
                      </td>
                      <td data-label="MSSV" className={`${TD} font-mono`}>
                        {row.studentCode}
                      </td>
                      <td data-cell="title" className={TD}>
                        {row.fullName}
                      </td>
                      <td data-label="Khoá" className={TD}>
                        {row.cohortCode}
                      </td>
                      <td data-label="Tổng tín chỉ" className={`${TD} tabular`}>
                        {row.credits}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {under?.rows.length === 0 ? (
                <p className="p-4 text-sm text-muted">Không có sinh viên dưới tín chỉ tối thiểu.</p>
              ) : null}
            </div>
          </div>
        )}
      </Card>
      {classEditor?.editor.term.code === termCode ? (
        <SectionEditor
          editor={classEditor.editor}
          section={classEditor.section}
          onClose={() => setClassEditor(null)}
          onChanged={reloadSections}
        />
      ) : null}
    </div>
  )
}
