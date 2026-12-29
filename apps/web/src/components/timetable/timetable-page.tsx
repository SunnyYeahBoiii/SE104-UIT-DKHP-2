'use client'

import { Download, FileSpreadsheet, UploadCloud } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useRef, useState, type ChangeEvent, type DragEvent } from 'react'

import { ScheduleGrid } from '@/components/timetable/schedule-grid'
import { SectionForm } from '@/components/timetable/section-form'
import { Line } from '@/components/skeletons/primitives'
import { TimetableBody } from '@/components/skeletons/staff'
import {
  Banner,
  Button,
  Card,
  cellLinkClass,
  ConfirmDialog,
  fieldClass,
  LoadError,
  Modal,
  PageHeader,
  tabClass,
  tabListClass,
} from '@/components/ui'
import { api } from '@/lib/auth'
import {
  isTemporaryError,
  notifyApiError,
  notifySuccess,
  refreshAfterWrite,
} from '@/lib/notifications'
import {
  cohortLabel,
  fileToBase64,
  MODE_LABELS,
  PHASE_LABELS,
  reportCsv,
  draftFromSection,
  emptyDraft,
  type EditorResponse,
  type EditorSection,
  type ImportIssue,
  type ImportResult,
  type OverviewResponse,
  type PreviewResponse,
  type SectionDraft,
  type TermOption,
} from '@/lib/timetable'

const STEPS = ['Chọn tệp', 'Kiểm tra', 'Xác nhận', 'Kết quả'] as const
const TH = 'px-3 py-2 text-left text-xs font-semibold tracking-wide text-muted uppercase'
const TD = 'px-3 py-2 text-sm text-ink'

type TermsResponse = { terms: TermOption[] }

function IssueTable({ issues, tone }: { issues: ImportIssue[]; tone: 'danger' | 'warning' }) {
  if (issues.length === 0) return null
  return (
    <div className="overflow-x-auto rounded-sm border border-line">
      <table className="data-table w-full border-collapse md:min-w-[560px]">
        <thead className="bg-neutral-50">
          <tr>
            <th className={TH}>Dòng</th>
            <th className={TH}>Cột</th>
            <th className={TH}>Lý do</th>
          </tr>
        </thead>
        <tbody>
          {issues.map((issue, index) => (
            <tr key={`${issue.row}:${issue.column}:${index}`} className="border-t border-line">
              <td data-cell="title" className={`${TD} tabular`}>
                {issue.row.toLocaleString('vi-VN')}
              </td>
              <td data-label="Cột" className={TD}>
                <span
                  className={`rounded-sm px-2 py-1 font-mono text-xs ${
                    tone === 'danger'
                      ? 'bg-danger-50 text-danger-700'
                      : 'bg-warning-50 text-warning-700'
                  }`}
                >
                  {issue.column === 'FILE' ? 'Cả tệp' : issue.column}
                </span>
              </td>
              <td data-label="Lý do" className={TD}>
                {issue.message}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function TimetablePage() {
  const inputRef = useRef<HTMLInputElement>(null)
  const [terms, setTerms] = useState<TermOption[]>([])
  const [code, setCode] = useState('')
  const [overview, setOverview] = useState<OverviewResponse | null>(null)
  const [step, setStep] = useState(-1)
  const [fileName, setFileName] = useState('')
  const [base64, setBase64] = useState('')
  const [preview, setPreview] = useState<PreviewResponse | null>(null)
  const [result, setResult] = useState<ImportResult | null>(null)
  const [confirmed, setConfirmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [importError, setImportError] = useState('')
  const [issuesOpen, setIssuesOpen] = useState(false)
  const [formError, setFormError] = useState('')
  const [creditsError, setCreditsError] = useState<{ id: number; message: string } | null>(null)
  const [noTerm, setNoTerm] = useState(false)
  const [tab, setTab] = useState<'offered' | 'sections' | 'schedule'>('offered')
  const [filters, setFilters] = useState({ system: '', course: '', cohort: '', warning: false })
  const [editor, setEditor] = useState<EditorResponse | null>(null)
  const [draft, setDraft] = useState<SectionDraft | null>(null)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [isNew, setIsNew] = useState(false)
  const [saving, setSaving] = useState(false)
  const [creditsDraft, setCreditsDraft] = useState<Record<number, string>>({})
  const [deleteConfirm, setDeleteConfirm] = useState(false)
  const [editingId, setEditingId] = useState<number | null>(null)
  const [originalCode, setOriginalCode] = useState('')

  useEffect(() => {
    let alive = true
    void api<TermsResponse>('/academics/terms')
      .then((data) => {
        if (!alive) return
        setTerms(data.terms)
        const preferred = data.terms.find((term) => term.phase === 'PREPARATION') ?? data.terms[0]
        // Only a default: a late response must never override a term the user already picked.
        if (preferred) setCode((current) => current || preferred.code)
        else setNoTerm(true)
      })
      .catch((cause: Error) => {
        if (alive) setError(cause.message)
      })
    return () => {
      alive = false
    }
  }, [attempt])

  useEffect(() => {
    if (!code) return
    let cancelled = false
    const load = async () => {
      try {
        const [data, editData] = await Promise.all([
          api<OverviewResponse>(`/timetable/${code}`),
          api<EditorResponse>(`/timetable/${code}/editor`),
        ])
        if (!cancelled) {
          setOverview(data)
          setEditor(editData)
        }
      } catch (cause) {
        if (!cancelled) setError((cause as Error).message)
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [code, attempt])

  const loading = !overview && !error && !noTerm
  const canImport = overview?.term.canImport ?? false
  const lockReason =
    editor?.term.reason ?? overview?.term.reason ?? 'Chọn một học kỳ để xem thời khoá biểu.'

  const refreshEditor = async () => {
    const [fresh, editData] = await Promise.all([
      api<OverviewResponse>(`/timetable/${code}`),
      api<EditorResponse>(`/timetable/${code}/editor`),
    ])
    setOverview(fresh)
    setEditor(editData)
  }

  const resetImport = () => {
    setStep(-1)
    setFileName('')
    setBase64('')
    setPreview(null)
    setResult(null)
    setConfirmed(false)
    setIssuesOpen(false)
    setImportError('')
    if (inputRef.current) inputRef.current.value = ''
  }

  const chooseFile = async (file: File) => {
    if (!file.name.toLowerCase().endsWith('.xlsx')) {
      setImportError('Chỉ nhận tệp .xlsx theo mẫu của trường.')
      return
    }
    setBusy(true)
    setImportError('')
    try {
      const encoded = await fileToBase64(file)
      const data = await api<PreviewResponse>(`/timetable/${code}/preview`, {
        method: 'POST',
        body: JSON.stringify({ fileBase64: encoded, fileName: file.name }),
      })
      setFileName(file.name)
      setBase64(encoded)
      setPreview(data)
      setResult(null)
      setConfirmed(false)
      setIssuesOpen(data.errors.length > 0)
      setStep(data.errors.length > 0 ? 1 : 2)
    } catch (cause) {
      setImportError(
        notifyApiError(cause, () => void chooseFile(file), `Chưa kiểm tra được ${file.name}`, true),
      )
    } finally {
      setBusy(false)
    }
  }

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    const file = event.dataTransfer.files[0]
    if (file) void chooseFile(file)
  }

  const onInput = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (file) void chooseFile(file)
  }

  const runImport = async () => {
    if (!preview || !base64) return
    setBusy(true)
    setImportError('')
    try {
      const data = await api<ImportResult>(`/timetable/${code}/import`, {
        method: 'POST',
        body: JSON.stringify({ fileBase64: base64, fileName, confirmReplace: confirmed }),
      })
      setResult(data)
      setStep(3)
      notifySuccess(`Đã nhập ${data.counts.sections} lớp cho học kỳ ${data.termCode}.`)
      await refreshAfterWrite(refreshEditor)
    } catch (cause) {
      setImportError(
        notifyApiError(cause, () => void runImport(), 'Chưa nhập được thời khoá biểu', true),
      )
    } finally {
      setBusy(false)
    }
  }

  const downloadReport = () => {
    if (!preview) return
    const url = URL.createObjectURL(
      new Blob([reportCsv(preview)], { type: 'text/csv;charset=utf-8' }),
    )
    const link = document.createElement('a')
    link.href = url
    link.download = `bao-cao-loi-tkb-${code}.csv`
    link.click()
    URL.revokeObjectURL(url)
  }

  const editSections = editor?.sections ?? []

  const openSection = (section: EditorSection) => {
    setDraft(draftFromSection(section))
    setEditingId(section.id)
    setOriginalCode(section.code)
    setIsNew(false)
    setDeleteConfirm(false)
    setFormError('')
    setDrawerOpen(true)
  }

  const openNewSection = () => {
    if (!editor) return
    setDraft(emptyDraft(editor.options))
    setEditingId(null)
    setOriginalCode('')
    setIsNew(true)
    setDeleteConfirm(false)
    setFormError('')
    setDrawerOpen(true)
  }

  const changeDraft = (next: SectionDraft) => {
    setDraft(next)
    if (next.code !== originalCode) {
      setEditingId(null)
      setIsNew(true)
    }
  }

  const saveSection = async () => {
    if (!draft) return
    const creating = isNew || editingId === null
    setSaving(true)
    setFormError('')
    try {
      if (creating)
        await api(`/timetable/${code}/sections`, { method: 'POST', body: JSON.stringify(draft) })
      else
        await api(`/timetable/${code}/sections/${editingId}`, {
          method: 'PATCH',
          body: JSON.stringify(draft),
        })
      setDrawerOpen(false)
      setDraft(null)
      notifySuccess(`${creating ? 'Đã thêm' : 'Đã lưu'} lớp ${draft.code}.`)
      await refreshAfterWrite(refreshEditor)
    } catch (cause) {
      setFormError(
        notifyApiError(
          cause,
          () => void saveSection(),
          `Chưa ${creating ? 'thêm' : 'lưu'} được lớp ${draft.code}`,
          true,
        ),
      )
    } finally {
      setSaving(false)
    }
  }

  const deleteSection = async () => {
    if (!draft || editingId === null) return
    setSaving(true)
    setFormError('')
    try {
      await api(`/timetable/${code}/sections/${editingId}`, { method: 'DELETE' })
      setDeleteConfirm(false)
      setDrawerOpen(false)
      setDraft(null)
      notifySuccess(`Đã xoá lớp ${originalCode}.`)
      await refreshAfterWrite(refreshEditor)
    } catch (cause) {
      notifyApiError(cause, () => void deleteSection(), `Chưa xoá được lớp ${originalCode}`)
      if (!isTemporaryError(cause)) setDeleteConfirm(false)
    } finally {
      setSaving(false)
    }
  }

  const saveCredits = async (offering: { id: number; code: string }, value: string) => {
    const credits = Number(value)
    if (value.trim() === '' || !Number.isInteger(credits) || credits < 0) {
      setCreditsError({ id: offering.id, message: 'Tín chỉ phải là số nguyên không âm.' })
      return
    }
    setSaving(true)
    setCreditsError(null)
    try {
      await api(`/timetable/${code}/offered-courses/${offering.id}/credits`, {
        method: 'PATCH',
        body: JSON.stringify({ credits }),
      })
      notifySuccess(`Đã lưu ${credits} tín chỉ cho ${offering.code}.`)
      await refreshAfterWrite(refreshEditor)
    } catch (cause) {
      const message = notifyApiError(
        cause,
        () => void saveCredits(offering, value),
        `Chưa lưu được tín chỉ của ${offering.code}`,
        true,
      )
      if (message) setCreditsError({ id: offering.id, message })
      // A refused value was never saved, so the cell goes back to the real one.
      else if (!isTemporaryError(cause))
        setCreditsDraft((current) => {
          const next = { ...current }
          delete next[offering.id]
          return next
        })
    } finally {
      setSaving(false)
    }
  }

  const sections = editSections
  const systems = [...new Set(sections.map((section) => section.systemCode))].sort()
  const courses = [...new Set(sections.map((section) => section.courseCode))].sort()
  const cohorts = [
    ...new Set(sections.map((section) => section.reservedAdmissionYear).filter((y) => y !== null)),
  ].sort((a, b) => a - b)
  const filtered = sections.filter(
    (section) =>
      (!filters.system || section.systemCode === filters.system) &&
      (!filters.course || section.courseCode === filters.course) &&
      (!filters.cohort || section.reservedAdmissionYear === Number(filters.cohort)) &&
      (!filters.warning || section.hasWarning),
  )

  return (
    <div className="space-y-4 lg:space-y-6">
      <PageHeader
        title="Thời khoá biểu và lớp"
        description="Nhập thời khoá biểu học kỳ từ tệp Excel của trường; xem môn mở và lớp học phần sau khi nhập."
        actions={
          <div className="flex w-full items-center gap-3 md:w-auto">
            <label className="shrink-0 text-sm font-medium text-ink" htmlFor="timetable-term">
              Học kỳ
            </label>
            <select
              id="timetable-term"
              value={code}
              onChange={(event) => {
                setCode(event.target.value)
                setOverview(null)
                setEditor(null)
                setError('')
                setCreditsDraft({})
                setCreditsError(null)
                resetImport()
              }}
              className={fieldClass}
            >
              {terms.length === 0 ? (
                <option value="">{error ? 'Chưa tải được' : 'Đang tải…'}</option>
              ) : null}
              {terms.map((term) => (
                <option key={term.code} value={term.code}>
                  {term.code} · {PHASE_LABELS[term.phase]}
                </option>
              ))}
            </select>
          </div>
        }
      />

      {error ? (
        <LoadError
          onRetry={() => {
            setError('')
            setAttempt((value) => value + 1)
          }}
        >
          {error}
        </LoadError>
      ) : null}
      {!canImport && overview ? <Banner tone="warning">{lockReason}</Banner> : null}

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-ink md:text-lg">Nhập thời khoá biểu</h2>
            <div className="mt-1 text-sm text-muted">
              {loading ? <Line className="w-72" /> : null}
              {overview
                ? `Đã có ${overview.counts.offeredCourses} môn mở · ${overview.counts.sections} lớp · ${overview.counts.meetings} buổi học.`
                : null}
              {!loading && !overview ? 'Chưa có thời khoá biểu cho học kỳ này.' : null}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <a
              href="/tkb-mau.xlsx"
              download
              className="inline-flex min-h-11 items-center gap-2 px-2 text-sm font-medium text-brand-700 underline hover:text-brand-800"
            >
              <Download size={16} /> Tải tệp mẫu
            </a>
            <Button
              onClick={() => {
                setStep(0)
                setImportError('')
              }}
              disabled={!canImport}
              title={canImport ? undefined : lockReason}
            >
              <UploadCloud size={18} />
              {overview && overview.counts.sections > 0
                ? 'Nhập lại thời khoá biểu'
                : 'Nhập thời khoá biểu'}
            </Button>
          </div>
        </div>

        {step >= 0 ? (
          <div className="mt-6 space-y-5">
            <ol
              aria-label="Các bước nhập thời khoá biểu"
              className="grid grid-cols-2 gap-2 md:grid-cols-4"
            >
              {STEPS.map((label, index) => (
                <li
                  key={label}
                  aria-current={index === step ? 'step' : undefined}
                  className={`rounded-sm border px-3 py-2 text-sm ${
                    index === step
                      ? 'border-brand-600 bg-brand-50 font-semibold text-brand-800'
                      : index < step
                        ? 'border-brand-200 text-brand-700'
                        : 'border-line text-muted'
                  }`}
                >
                  {index + 1}. {label}
                </li>
              ))}
            </ol>

            {importError ? <Banner tone="danger">{importError}</Banner> : null}

            {step === 0 ? (
              <div
                onDragOver={(event) => event.preventDefault()}
                onDrop={onDrop}
                className="flex flex-col items-center gap-3 rounded-md border-2 border-dashed border-brand-200 bg-brand-50/40 px-4 py-6 text-center md:px-6 md:py-10"
              >
                <FileSpreadsheet size={36} className="text-brand-600" />
                <p className="font-medium text-ink">Kéo tệp .xlsx vào đây hoặc chọn tệp</p>
                <p className="text-sm text-muted">Theo đúng mẫu thời khoá biểu của trường.</p>
                <input
                  ref={inputRef}
                  type="file"
                  accept=".xlsx"
                  aria-label="Chọn tệp Excel thời khoá biểu"
                  // Picking the corrected file under the same name must fire a change event again.
                  onClick={(event) => {
                    event.currentTarget.value = ''
                  }}
                  onChange={onInput}
                  className="max-w-full text-sm text-ink file:mr-3 file:min-h-11 file:cursor-pointer file:rounded-sm file:border file:border-line file:bg-surface file:px-4 file:font-medium"
                />
                <div className="flex gap-3">
                  <Button variant="secondary" onClick={() => setStep(-1)}>
                    Huỷ
                  </Button>
                  <Button
                    onClick={() => setStep(preview && preview.errors.length === 0 ? 2 : 1)}
                    disabled={!preview}
                  >
                    Tiếp tục
                  </Button>
                </div>
              </div>
            ) : null}

            {step === 1 && preview ? (
              <div className="space-y-4">
                <p className="text-sm font-medium text-ink">
                  {fileName} · {preview.rowCount.toLocaleString('vi-VN')} dòng ·{' '}
                  <span className="text-danger-700">{preview.errors.length} lỗi</span> ·{' '}
                  <span className="text-warning-700">{preview.warnings.length} cảnh báo</span>
                </p>
                {preview.errors.length > 0 ? (
                  <Banner
                    tone="danger"
                    action={
                      <Button variant="secondary" onClick={() => setIssuesOpen(true)}>
                        Xem lỗi theo dòng
                      </Button>
                    }
                  >
                    Cả tệp bị từ chối, chưa ghi dữ liệu nào. Sửa hết lỗi rồi chọn lại tệp.
                  </Banner>
                ) : (
                  <Banner tone="info">Tệp hợp lệ. Xem cảnh báo rồi tiếp tục xác nhận.</Banner>
                )}
                {preview.warnings.length > 0 ? (
                  <div className="space-y-2">
                    <h3 className="font-medium text-ink">Cảnh báo trùng lịch (không chặn nhập)</h3>
                    <IssueTable issues={preview.warnings} tone="warning" />
                  </div>
                ) : null}
                <div className="flex flex-wrap gap-3">
                  <Button variant="secondary" onClick={downloadReport}>
                    <Download size={16} /> Tải báo cáo lỗi
                  </Button>
                  <Button variant="ghost" onClick={() => setStep(0)}>
                    Chọn tệp khác
                  </Button>
                  {preview.errors.length === 0 ? (
                    <Button onClick={() => setStep(2)}>Tiếp tục</Button>
                  ) : null}
                </div>
              </div>
            ) : null}

            {step === 2 && preview ? (
              <div className="space-y-4">
                <p className="text-ink">
                  Sẽ tạo {preview.summary?.offeredCourses ?? 0} môn mở,{' '}
                  {preview.summary?.sections ?? 0} lớp, {preview.summary?.practiceGroups ?? 0} nhóm
                  thực hành và {preview.summary?.meetings ?? 0} buổi học.
                </p>
                {preview.errors.length > 0 ? (
                  <Banner tone="danger">
                    Nhập theo kiểu tất cả hoặc không: sửa hết lỗi rồi tải lại.
                  </Banner>
                ) : null}
                {preview.existing.sections > 0 ? (
                  <div
                    role="group"
                    aria-label="Xác nhận thay thời khoá biểu"
                    className="rounded-sm border border-danger-600/40 bg-danger-50 p-4"
                  >
                    <p className="font-medium text-danger-700">
                      Thay toàn bộ {preview.existing.offeredCourses} môn mở và{' '}
                      {preview.existing.sections} lớp hiện có?
                    </p>
                    <label className="mt-3 flex min-h-11 items-center gap-3 text-sm text-danger-700">
                      <input
                        type="checkbox"
                        className="size-5 shrink-0"
                        checked={confirmed}
                        onChange={(event) => setConfirmed(event.target.checked)}
                      />
                      Tôi xác nhận thay toàn bộ thời khoá biểu của học kỳ {code}.
                    </label>
                  </div>
                ) : null}
                <div className="flex flex-wrap gap-3">
                  <Button
                    variant="ghost"
                    onClick={() => setStep(preview.errors.length > 0 ? 1 : 0)}
                  >
                    Quay lại
                  </Button>
                  <Button
                    onClick={runImport}
                    variant="danger"
                    loading={busy}
                    disabled={
                      preview.errors.length > 0 || (preview.existing.sections > 0 && !confirmed)
                    }
                  >
                    Nhập
                  </Button>
                </div>
              </div>
            ) : null}

            {step === 3 && result ? (
              <div className="space-y-4">
                <Banner tone="info">
                  Đã nhập thời khoá biểu học kỳ {result.termCode}: {result.counts.offeredCourses}{' '}
                  môn mở, {result.counts.sections} lớp, {result.counts.practiceGroups} nhóm thực
                  hành, {result.counts.meetings} buổi học.
                </Banner>
                {result.warnings.length > 0 ? (
                  <p className="text-sm text-warning-700">
                    {result.warnings.length} cảnh báo trùng phòng/trùng giảng viên (không chặn
                    nhập).
                  </p>
                ) : null}
                <Button onClick={resetImport}>Xem thời khoá biểu</Button>
              </div>
            ) : null}
          </div>
        ) : null}
      </Card>

      {loading ? <TimetableBody /> : null}
      {overview && overview.counts.sections > 0 ? (
        <Card>
          <div role="tablist" aria-label="Bảng thời khoá biểu" className={tabListClass}>
            {(
              [
                ['offered', `Môn mở (${overview.counts.offeredCourses})`],
                ['sections', `Lớp học phần (${overview.counts.sections})`],
                ['schedule', 'Lịch tổng'],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={tab === value}
                onClick={() => setTab(value)}
                className={tabClass(tab === value)}
              >
                {label}
              </button>
            ))}
          </div>

          {tab === 'offered' ? (
            <div role="tabpanel" className="overflow-x-auto pt-4">
              <table className="data-table w-full border-collapse md:min-w-[720px]">
                <thead className="bg-neutral-50">
                  <tr>
                    <th className={TH}>Mã môn</th>
                    <th className={TH}>Tên môn</th>
                    <th className={TH}>Loại</th>
                    <th className={TH}>Tín chỉ kỳ này</th>
                    <th className={TH}>Mặc định</th>
                    <th className={TH}>Số lớp</th>
                    <th className={TH}>Tổng sĩ số</th>
                  </tr>
                </thead>
                <tbody>
                  {(editor?.options.offerings ?? []).map((course) => (
                    <tr key={course.id} className="border-t border-line">
                      <td data-cell="title" className={`${TD} font-mono`}>
                        {course.code}
                      </td>
                      <td data-label="Tên môn" className={TD}>
                        {course.name}
                      </td>
                      <td data-label="Loại" className={TD}>
                        {course.type === 'THEORY' ? 'LT' : 'TH'}
                      </td>
                      <td data-label="Tín chỉ kỳ này" className={`${TD} tabular font-semibold`}>
                        {editor?.term.canEdit ? (
                          <input
                            aria-label={`Tín chỉ ${course.code}`}
                            type="number"
                            min={0}
                            value={creditsDraft[course.id] ?? String(course.credits)}
                            onChange={(event) =>
                              setCreditsDraft({ ...creditsDraft, [course.id]: event.target.value })
                            }
                            onBlur={(event) => {
                              if (event.target.value !== String(course.credits))
                                void saveCredits(course, event.target.value)
                            }}
                            onKeyDown={(event) => {
                              if (event.key === 'Enter') event.currentTarget.blur()
                            }}
                            aria-invalid={creditsError?.id === course.id || undefined}
                            className="tabular h-11 w-20 rounded-sm border border-neutral-200 bg-surface px-2 text-base aria-invalid:border-danger-600 md:text-sm"
                          />
                        ) : (
                          course.credits
                        )}
                        {creditsError?.id === course.id ? (
                          <p role="alert" className="mt-1 text-xs font-normal text-danger-700">
                            {creditsError.message}
                          </p>
                        ) : null}
                      </td>
                      <td data-label="Mặc định" className={`${TD} tabular text-muted`}>
                        {course.defaultCredits}
                      </td>
                      <td data-label="Số lớp" className={`${TD} tabular`}>
                        {course.sectionCount}
                      </td>
                      <td data-label="Tổng sĩ số" className={`${TD} tabular`}>
                        {sections
                          .filter((section) => section.courseCode === course.code)
                          .reduce((sum, section) => sum + section.capacity, 0)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : tab === 'sections' ? (
            <div role="tabpanel" className="space-y-4 pt-4">
              <div className="grid grid-cols-2 items-center gap-3 md:grid-cols-3 xl:grid-cols-[repeat(3,minmax(0,13rem))_auto_1fr]">
                <select
                  aria-label="Lọc theo hệ"
                  value={filters.system}
                  onChange={(e) => setFilters({ ...filters, system: e.target.value })}
                  className={fieldClass}
                >
                  <option value="">Tất cả hệ</option>
                  {systems.map((system) => (
                    <option key={system} value={system}>
                      {system}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Lọc theo môn"
                  value={filters.course}
                  onChange={(e) => setFilters({ ...filters, course: e.target.value })}
                  className={fieldClass}
                >
                  <option value="">Tất cả môn</option>
                  {courses.map((course) => (
                    <option key={course} value={course}>
                      {course}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Lọc theo khoá dành cho"
                  value={filters.cohort}
                  onChange={(e) => setFilters({ ...filters, cohort: e.target.value })}
                  className={fieldClass}
                >
                  <option value="">Tất cả khoá</option>
                  {cohorts.map((year) => (
                    <option key={year} value={year}>
                      {cohortLabel(year)}
                    </option>
                  ))}
                </select>
                <label className="inline-flex min-h-11 items-center gap-2 text-sm text-ink">
                  <input
                    type="checkbox"
                    className="size-5 shrink-0"
                    checked={filters.warning}
                    onChange={(e) => setFilters({ ...filters, warning: e.target.checked })}
                  />
                  Có cảnh báo
                </label>
                <Button
                  className="max-md:col-span-2 md:justify-self-end"
                  onClick={openNewSection}
                  disabled={!editor?.term.canEdit}
                  title={editor?.term.canEdit ? undefined : lockReason}
                >
                  Thêm lớp
                </Button>
              </div>
              <div className="overflow-x-auto">
                <table className="data-table w-full border-collapse md:min-w-[1100px]">
                  <thead className="bg-neutral-50">
                    <tr>
                      <th className={TH}>Mã lớp</th>
                      <th className={TH}>Môn</th>
                      <th className={TH}>Hệ</th>
                      <th className={TH}>Giảng viên</th>
                      <th className={TH}>Sĩ số</th>
                      <th className={TH}>Đã đăng ký</th>
                      <th className={TH}>Khoá dành cho</th>
                      <th className={TH}>Ngôn ngữ</th>
                      <th className={TH}>Buổi học</th>
                      <th className={TH}>Hình thức</th>
                      <th className={TH}>Cảnh báo</th>
                      <th className={TH}>Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((section) => (
                      <tr key={section.id} className="border-t border-line">
                        <td data-cell="title" className={`${TD} font-mono`}>
                          {section.code}
                        </td>
                        <td data-label="Môn" className={TD}>
                          {section.courseCode}
                        </td>
                        <td data-label="Hệ" className={TD}>
                          {section.systemCode}
                        </td>
                        <td data-label="Giảng viên" className={TD}>
                          {section.lecturerCode ?? '—'}
                        </td>
                        <td data-label="Sĩ số" className={`${TD} tabular`}>
                          {section.capacity}
                        </td>
                        <td data-label="Đã đăng ký" className={`${TD} tabular`}>
                          {section.enrolledCount}
                        </td>
                        <td data-label="Khoá dành cho" className={TD}>
                          {cohortLabel(section.reservedAdmissionYear)}
                        </td>
                        <td data-label="Ngôn ngữ" className={TD}>
                          {section.language ?? '—'}
                        </td>
                        <td data-label="Buổi học" className={`${TD} tabular`}>
                          {section.meetings.length}
                        </td>
                        <td data-label="Hình thức" className={TD}>
                          {section.practiceMode ? MODE_LABELS[section.practiceMode] : '—'}
                        </td>
                        <td data-label="Cảnh báo" className={TD}>
                          {section.hasWarning ? (
                            <span
                              title={section.meetings
                                .flatMap((meeting) => meeting.warnings)
                                .map((warning) => warning.message)
                                .join('\n')}
                              className="rounded-sm bg-warning-50 px-2 py-1 text-xs text-warning-700"
                            >
                              Có
                            </span>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td data-cell="actions" className={TD}>
                          <Button variant="link" onClick={() => openSection(section)}>
                            Sửa
                          </Button>
                          <Link
                            aria-label={`BB01 ${section.code}`}
                            href={`/staff/sections/${section.code}?term=${code}`}
                            className={`ml-3 ${cellLinkClass}`}
                          >
                            BB01
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {filtered.length === 0 ? (
                  <p className="py-6 text-center text-sm text-muted">
                    Không có lớp phù hợp bộ lọc.
                  </p>
                ) : null}
              </div>
            </div>
          ) : (
            <div role="tabpanel" className="pt-4">
              <ScheduleGrid
                sections={sections}
                rooms={editor?.options.rooms ?? []}
                lecturers={editor?.options.lecturers ?? []}
              />
            </div>
          )}
        </Card>
      ) : null}

      {draft ? (
        <SectionForm
          open={drawerOpen}
          title={isNew ? 'Thêm lớp học phần' : `Sửa lớp ${draft.code}`}
          draft={draft}
          options={
            editor?.options ?? { offerings: [], lecturers: [], rooms: [], systems: [], cohorts: [] }
          }
          sections={sections}
          termStart={editor?.term.startDate ?? ''}
          canEdit={editor?.term.canEdit ?? false}
          lockReason={editor?.term.reason ?? null}
          warnings={
            sections
              .find((section) => section.code === draft.code)
              ?.meetings.flatMap((meeting) => meeting.warnings) ?? []
          }
          busy={saving}
          error={formError}
          onClose={() => {
            setDrawerOpen(false)
            setDeleteConfirm(false)
          }}
          onChange={changeDraft}
          onSave={() => void saveSection()}
          onDelete={isNew ? undefined : () => setDeleteConfirm(true)}
        />
      ) : null}

      {deleteConfirm && draft ? (
        <ConfirmDialog
          title="Xoá lớp học phần"
          message={`Xoá lớp ${originalCode} khỏi học kỳ ${code}? Không thể hoàn tác.`}
          confirmLabel="Xoá lớp"
          busy={saving}
          onConfirm={() => void deleteSection()}
          onCancel={() => setDeleteConfirm(false)}
        />
      ) : null}

      {issuesOpen && preview ? (
        <Modal
          wide
          label="Tệp có lỗi"
          title={`Tệp có ${preview.errors.length.toLocaleString('vi-VN')} lỗi`}
          onClose={() => setIssuesOpen(false)}
          footer={
            <>
              <Button variant="secondary" onClick={downloadReport}>
                <Download size={16} /> Tải báo cáo lỗi
              </Button>
              <Button
                onClick={() => {
                  setIssuesOpen(false)
                  setStep(0)
                }}
              >
                Chọn tệp khác
              </Button>
            </>
          }
        >
          <div className="space-y-4">
            <p className="text-sm text-ink">
              Cả tệp <strong className="font-medium wrap-anywhere">{fileName}</strong> bị từ chối,
              chưa ghi dữ liệu nào. Sửa các dòng dưới đây rồi chọn lại tệp.
            </p>
            <IssueTable issues={preview.errors} tone="danger" />
          </div>
        </Modal>
      ) : null}
    </div>
  )
}
