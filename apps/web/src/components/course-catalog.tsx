'use client'

import { Popover } from '@base-ui/react/popover'
import { LockKeyhole, Pencil, Plus, X } from 'lucide-react'
import { useEffect, useState } from 'react'

import { CustomDropdown, popupClass, SearchableDropdown } from '@/components/dropdown'
import { api, ApiError } from '@/lib/auth'
import { isTemporaryError, notifyApiError, notifySuccess } from '@/lib/notifications'
import { PHASE_LABELS } from '@/lib/registration'
import { formatVn } from '@/lib/terms'
import {
  Banner,
  Button,
  Card,
  ConfirmDialog,
  Field,
  fieldClass,
  Modal,
  PageHeader,
  tabClass,
  tabListClass,
  LoadError,
} from './ui'

import { CurriculumPanel } from './curriculum'

type CourseType = 'THEORY' | 'PRACTICE'
type Prerequisite = {
  prerequisiteCourseId: number
  type: 'REQUIRED_PASS' | 'REQUIRED_ATTEMPT'
}
type Course = {
  id: number
  code: string
  name: string
  type: CourseType
  totalPeriods: number
  credits: number
  companionTheoryCourseId: number | null
  equivalentCourseIds: number[]
  prerequisites: Prerequisite[]
}
type Term = { code: string; phase: string; lockedAt: string | null; registrationStartAt: string }
type Catalog = { courses: Course[]; term: Term | null; terms: Term[] }
const EMPTY_COURSE: Course = {
  id: 0,
  code: '',
  name: '',
  type: 'THEORY',
  totalPeriods: 0,
  credits: 0,
  companionTheoryCourseId: null,
  equivalentCourseIds: [],
  prerequisites: [],
}
const COURSE_TYPE = { THEORY: 'LT', PRACTICE: 'TH' }
const CONDITION = { REQUIRED_PASS: 'Tiên quyết', REQUIRED_ATTEMPT: 'Học trước' }
const th = 'px-4 py-3 text-left text-xs font-semibold whitespace-nowrap text-muted'
const td = 'px-4 py-3 align-top text-sm text-ink'

export function CourseCatalogPage() {
  const [tab, setTab] = useState<'bm3' | 'bm2'>('bm2')

  return (
    <div className="space-y-4 md:space-y-5">
      <PageHeader title="Chương trình học" />
      <div className={tabListClass} role="tablist" aria-label="Chương trình học">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'bm3'}
          aria-controls="curriculum-panel"
          id="curriculum-tab"
          className={tabClass(tab === 'bm3')}
          onClick={() => setTab('bm3')}
        >
          Chương trình học
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'bm2'}
          aria-controls="course-catalog-panel"
          id="course-catalog-tab"
          className={tabClass(tab === 'bm2')}
          onClick={() => setTab('bm2')}
        >
          Danh sách môn học
        </button>
      </div>
      {tab === 'bm3' ? <CurriculumPanel /> : <CourseCatalogPanel />}
    </div>
  )
}

const PAGE_SIZE = 50

function EquivalentCodes({ codes }: { codes: string[] }) {
  if (!codes.length) return <>—</>
  if (codes.length <= 3) return <>{codes.join(', ')}</>
  return (
    <Popover.Root>
      <Popover.Trigger className="cursor-pointer text-left text-brand-700">
        {codes.slice(0, 3).join(', ')} · +{codes.length - 3}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner className="z-50 outline-hidden" sideOffset={4} positionMethod="fixed">
          <Popover.Popup aria-label="Môn tương đương" className={`${popupClass} w-64 p-3 text-sm`}>
            {codes.join(', ')}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}

function CourseCatalogPanel() {
  const [page, setPage] = useState(1)
  // Empty until staff pick a term: the API then answers with the next term to open.
  const [selectedTerm, setSelectedTerm] = useState('')
  const [loaded, setLoaded] = useState<Catalog | null>(null)
  const termCode = selectedTerm || loaded?.term?.code || ''
  // While another term loads, the list of the previous one must not show under the new name.
  const catalog = loaded && (loaded.term?.code ?? '') === termCode ? loaded : null
  const [query, setQuery] = useState('')
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [editing, setEditing] = useState<Course | null>(null)
  const [confirmLock, setConfirmLock] = useState(false)
  const [locking, setLocking] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    const search = selectedTerm ? `?termCode=${encodeURIComponent(selectedTerm)}` : ''
    void api<Catalog>(`/academics/course-catalog${search}`, { signal: controller.signal })
      .then((result) => {
        if (controller.signal.aborted) return
        setLoaded(result)
        setError('')
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return
        setError(cause instanceof ApiError ? cause.message : 'Không tải được danh sách môn học.')
      })
    return () => controller.abort()
  }, [selectedTerm, reload])

  async function lock() {
    setLocking(true)
    try {
      await api(`/academics/terms/${encodeURIComponent(termCode)}/course-catalog`, {
        method: 'PUT',
      })
      setReload((version) => version + 1)
      setConfirmLock(false)
      notifySuccess(`Đã chốt danh sách môn học kỳ ${termCode}.`)
    } catch (cause) {
      notifyApiError(cause, () => void lock(), `Chưa chốt được danh sách môn học kỳ ${termCode}`)
      if (!isTemporaryError(cause)) setConfirmLock(false)
    } finally {
      setLocking(false)
    }
  }

  const term = catalog?.term ?? null
  const courses = catalog?.courses ?? []
  const byId = new Map(courses.map((course) => [course.id, course]))
  const practiceByTheory = new Map(
    courses.map((course) => [course.companionTheoryCourseId, course]),
  )
  const needle = query.trim().toLocaleLowerCase('vi')
  const rows = courses.filter((course) =>
    `${course.code} ${course.name}`.toLocaleLowerCase('vi').includes(needle),
  )
  const pages = Math.ceil(rows.length / PAGE_SIZE)
  const currentPage = Math.min(page, pages || 1)
  // DT-18/ADR-0039: each term has its own list, so only the selected term decides what is locked.
  const lockReason = !term
    ? ''
    : term.lockedAt
      ? `Đã chốt danh sách môn học kỳ ${term.code} lúc ${formatVn(term.lockedAt)}.`
      : term.phase !== 'PREPARATION'
        ? `Học kỳ ${term.code} đã qua giai đoạn chuẩn bị.`
        : ''
  const editableTerm = term && !lockReason ? term : null

  return (
    <div className="space-y-4 md:space-y-5">
      <div
        role="tabpanel"
        id="course-catalog-panel"
        aria-labelledby="course-catalog-tab"
        className="space-y-4"
      >
        <Card className="flex flex-wrap items-end gap-3">
          <div className="w-full sm:w-60">
            <Field label="Học kỳ">
              <CustomDropdown
                aria-label="Học kỳ"
                value={termCode}
                onValueChange={(value) => {
                  setSelectedTerm(value)
                  setPage(1)
                  setError('')
                }}
              >
                {loaded?.terms.length ? null : (
                  <option value="">
                    {error ? 'Chưa tải được' : loaded ? 'Chưa có học kỳ' : 'Đang tải…'}
                  </option>
                )}
                {loaded?.terms.map((item) => (
                  <option key={item.code} value={item.code}>
                    {item.code} · {PHASE_LABELS[item.phase]}
                  </option>
                ))}
              </CustomDropdown>
            </Field>
          </div>
          <div className="w-full sm:w-64">
            <Field label="Tìm môn học">
              <input
                className={fieldClass}
                type="search"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value)
                  setPage(1)
                }}
                placeholder="Nhập mã hoặc tên môn"
              />
            </Field>
          </div>
          <div className="flex flex-wrap gap-2 sm:ml-auto">
            {editableTerm && (
              <Button variant="secondary" onClick={() => setConfirmLock(true)}>
                <LockKeyhole size={16} /> Chốt danh sách môn
              </Button>
            )}
            <Button
              title={lockReason || undefined}
              disabled={!editableTerm}
              onClick={() => setEditing(EMPTY_COURSE)}
            >
              <Plus size={16} /> Thêm môn
            </Button>
          </div>
        </Card>
        {lockReason && (
          <Banner>
            <span data-testid="courses-locked">{lockReason} Danh sách của kỳ này chỉ để xem.</span>
          </Banner>
        )}
        {editableTerm && (
          <Banner tone="warning">
            Kỳ {editableTerm.code} chờ chốt danh sách môn học để mở đăng ký. Mốc đăng ký là{' '}
            {formatVn(editableTerm.registrationStartAt)}.
          </Banner>
        )}
        {error ? (
          <LoadError onRetry={() => setReload((version) => version + 1)}>{error}</LoadError>
        ) : !catalog ? (
          <Banner>Đang tải danh sách môn học…</Banner>
        ) : (
          <Card flush>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead className="bg-brand-50/60 dark:bg-brand-950/40">
                  <tr>
                    {[
                      'Mã môn',
                      'Tên môn',
                      'Loại',
                      'Số tiết',
                      'Tín chỉ',
                      'Cặp LT–TH',
                      'Tương đương',
                      'Điều kiện',
                    ].map((label) => (
                      <th key={label} scope="col" className={th}>
                        {label}
                      </th>
                    ))}
                    {editableTerm && (
                      <th scope="col" className={th}>
                        Thao tác
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rows
                    .slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)
                    .map((course) => {
                      const companion =
                        byId.get(course.companionTheoryCourseId ?? 0) ??
                        practiceByTheory.get(course.id)
                      return (
                        <tr key={course.id}>
                          <td className={`${td} font-semibold whitespace-nowrap`}>{course.code}</td>
                          <td className={`${td} min-w-44`}>{course.name}</td>
                          <td className={td}>{COURSE_TYPE[course.type]}</td>
                          <td className={td}>{course.totalPeriods}</td>
                          <td className={td}>{course.credits}</td>
                          <td className={`${td} whitespace-nowrap`}>{companion?.code ?? '—'}</td>
                          <td className={td}>
                            <EquivalentCodes
                              codes={course.equivalentCourseIds
                                .map((id) => byId.get(id)!.code)
                                .sort()}
                            />
                          </td>
                          <td className={`${td} min-w-40`}>
                            {course.prerequisites.length > 0 ? (
                              <ul className="space-y-1">
                                {course.prerequisites.map((row) => (
                                  <li key={row.prerequisiteCourseId}>
                                    {byId.get(row.prerequisiteCourseId)?.code} ·{' '}
                                    {CONDITION[row.type]}
                                  </li>
                                ))}
                              </ul>
                            ) : (
                              '—'
                            )}
                          </td>
                          {editableTerm && (
                            <td className={td}>
                              <Button
                                variant="ghost"
                                aria-label={`Sửa ${course.code}`}
                                onClick={() => setEditing(course)}
                              >
                                <Pencil size={16} /> Sửa
                              </Button>
                            </td>
                          )}
                        </tr>
                      )
                    })}
                </tbody>
              </table>
              {rows.length === 0 && (
                <p className="p-5 text-sm text-muted">Không tìm thấy môn học.</p>
              )}
            </div>
            {pages > 1 && (
              <nav
                aria-label="Phân trang môn học"
                className="flex flex-wrap items-center justify-end gap-3 border-t border-line p-3 text-sm"
              >
                <span className="mr-auto text-muted">
                  {rows.length} môn · Trang {currentPage}/{pages}
                </span>
                <Button
                  variant="secondary"
                  disabled={currentPage === 1}
                  onClick={() => setPage(currentPage - 1)}
                >
                  Trang trước
                </Button>
                <Button
                  variant="secondary"
                  disabled={currentPage === pages}
                  onClick={() => setPage(currentPage + 1)}
                >
                  Trang sau
                </Button>
              </nav>
            )}
          </Card>
        )}
      </div>
      {editing && catalog && (
        <CourseForm
          course={editing}
          termCode={termCode}
          courses={courses}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null)
            setReload((version) => version + 1)
          }}
        />
      )}
      {confirmLock && editableTerm && (
        <ConfirmDialog
          title={`Chốt danh sách môn học kỳ ${editableTerm.code}`}
          message={`Sau khi chốt, không thêm, sửa được môn nào của kỳ ${editableTerm.code}. Không thể bỏ chốt. Các kỳ khác không bị ảnh hưởng.`}
          confirmLabel="Xác nhận chốt"
          tone="primary"
          busy={locking}
          onConfirm={() => void lock()}
          onCancel={() => setConfirmLock(false)}
        />
      )}
    </div>
  )
}

function CourseForm({
  course,
  termCode,
  courses,
  onClose,
  onSaved,
}: {
  course: Course
  termCode: string
  courses: Course[]
  onClose: () => void
  onSaved: () => void
}) {
  const [form, setForm] = useState(course)
  const byId = new Map(courses.map((item) => [item.id, item]))
  const [fields, setFields] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const others = courses.filter((row) => row.id !== course.id)
  const practice = others.find((row) => row.companionTheoryCourseId === course.id)
  const companion = others.find((row) => row.id === form.companionTheoryCourseId)
  const periodsPerCredit = form.type === 'THEORY' ? 15 : 30
  const title = `${course.id ? 'Sửa' : 'Thêm'} môn học kỳ ${termCode}`
  const fieldError = (field: string) =>
    fields[field] ? (
      <span role="alert" className="block text-sm text-danger-700">
        {fields[field]}
      </span>
    ) : null

  async function save() {
    setFields({})
    setError('')
    setSaving(true)
    try {
      const base = `/academics/terms/${encodeURIComponent(termCode)}/courses`
      await api(course.id ? `${base}/${course.id}` : base, {
        method: course.id ? 'PUT' : 'POST',
        body: JSON.stringify({
          ...form,
          totalPeriods: undefined, // the server derives it from the credits
        }),
      })
      notifySuccess(
        `${course.id ? 'Đã cập nhật' : 'Đã thêm'} môn ${form.code} trong kỳ ${termCode}.`,
      )
      onSaved()
    } catch (cause) {
      if (cause instanceof ApiError && cause.body.fieldErrors) {
        setFields(cause.body.fieldErrors as Record<string, string>)
      } else {
        setError(
          notifyApiError(
            cause,
            () => void save(),
            course.id ? 'Chưa lưu được môn học' : 'Chưa thêm được môn học',
            true,
          ),
        )
      }
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      label={title}
      title={title}
      onClose={saving ? undefined : onClose}
      placement="right"
      footer={
        <>
          <Button variant="secondary" disabled={saving} onClick={onClose}>
            Hủy
          </Button>
          <Button type="submit" form="bm2-course-form" loading={saving}>
            Lưu môn học
          </Button>
        </>
      }
    >
      <form
        id="bm2-course-form"
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault()
          void save()
        }}
      >
        {error && <Banner tone="danger">{error}</Banner>}
        <Field label="Mã môn">
          <input
            className={fieldClass}
            required
            readOnly={Boolean(companion)}
            value={form.code}
            onChange={(event) => setForm({ ...form, code: event.target.value.toUpperCase() })}
          />
          {fieldError('code')}
        </Field>
        <Field label="Tên môn">
          <input
            className={fieldClass}
            required
            value={form.name}
            onChange={(event) => setForm({ ...form, name: event.target.value })}
          />
          {fieldError('name')}
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Loại môn">
            <CustomDropdown
              value={form.type}
              onValueChange={(value) =>
                setForm({
                  ...form,
                  type: value as CourseType,
                  companionTheoryCourseId: null,
                })
              }
            >
              <option value="THEORY">Lý thuyết (LT)</option>
              <option value="PRACTICE">Thực hành (TH)</option>
            </CustomDropdown>
            {fieldError('type')}
          </Field>
          <Field
            label="Số tín chỉ"
            hint={
              form.credits > 0
                ? `Tương ứng ${form.credits * periodsPerCredit} tiết`
                : `Mỗi tín chỉ bằng ${periodsPerCredit} tiết`
            }
          >
            <input
              className={fieldClass}
              type="number"
              min={1}
              required
              value={form.credits || ''}
              onChange={(event) => setForm({ ...form, credits: Number(event.target.value) })}
            />
            {fieldError('credits')}
          </Field>
        </div>
        {form.type === 'PRACTICE' ? (
          <Field label="Môn LT đi kèm">
            <SearchableDropdown
              value={form.companionTheoryCourseId ?? ''}
              onValueChange={(value) => {
                const theory = others.find((row) => row.id === Number(value))
                setForm({
                  ...form,
                  companionTheoryCourseId: theory?.id ?? null,
                  code: theory ? `${theory.code}TH` : form.code,
                })
              }}
            >
              <option value="">TH độc lập</option>
              {others
                .filter((row) => row.type === 'THEORY')
                .map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.code} · {row.name}
                  </option>
                ))}
            </SearchableDropdown>
            {fieldError('companionTheoryCourseId')}
          </Field>
        ) : (
          practice && <p className="text-sm text-muted">Môn TH đi kèm · {practice.code}</p>
        )}
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium text-ink">Môn tương đương</legend>
          <SearchableDropdown
            key={form.equivalentCourseIds.join(',')}
            aria-label="Thêm môn tương đương"
            value=""
            onValueChange={(value) => {
              const id = Number(value)
              if (id && !form.equivalentCourseIds.includes(id))
                setForm({ ...form, equivalentCourseIds: [...form.equivalentCourseIds, id] })
            }}
          >
            <option value="">Tìm theo mã hoặc tên môn</option>
            {others
              .filter((row) => !form.equivalentCourseIds.includes(row.id))
              .map((row) => (
                <option key={row.id} value={row.id}>
                  {row.code} · {row.name}
                </option>
              ))}
          </SearchableDropdown>
          <div className="flex flex-wrap gap-2">
            {form.equivalentCourseIds.map((id) => {
              const other = byId.get(id)!
              return (
                <button
                  type="button"
                  key={id}
                  aria-label={`Bỏ môn tương đương ${other.code}`}
                  title={other.name}
                  className="flex items-center gap-2 rounded-md border border-line px-2 py-1 text-sm font-medium hover:text-danger-700"
                  onClick={() =>
                    setForm({
                      ...form,
                      equivalentCourseIds: form.equivalentCourseIds.filter(
                        (target) => target !== id,
                      ),
                    })
                  }
                >
                  {other.code}
                  <X size={14} aria-hidden="true" />
                </button>
              )
            })}
          </div>
          <p className="text-xs text-muted">
            Chỉ áp dụng cho môn đang chỉnh sửa. Chiều ngược lại được khai báo riêng.
          </p>
          {fieldError('equivalentCourseIds')}
        </fieldset>
        <fieldset className="space-y-2">
          <legend className="mb-2 text-sm font-medium text-ink">Điều kiện đăng ký</legend>
          {fieldError('prerequisites')}
          {form.prerequisites.map((row, index) => {
            function update(change: Partial<Prerequisite>) {
              setForm({
                ...form,
                prerequisites: form.prerequisites.map((item, i) =>
                  i === index ? { ...item, ...change } : item,
                ),
              })
            }
            return (
              <div key={index} className="grid gap-2 sm:grid-cols-[1fr_8rem_auto]">
                <SearchableDropdown
                  aria-label={`Môn điều kiện ${index + 1}`}
                  required
                  value={row.prerequisiteCourseId || ''}
                  onValueChange={(value) => update({ prerequisiteCourseId: Number(value) })}
                >
                  <option value="">Chọn môn</option>
                  {others.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.code} · {item.name}
                    </option>
                  ))}
                </SearchableDropdown>
                <CustomDropdown
                  aria-label={`Loại điều kiện ${index + 1}`}
                  value={row.type}
                  onValueChange={(value) => update({ type: value as Prerequisite['type'] })}
                >
                  <option value="REQUIRED_PASS">Tiên quyết</option>
                  <option value="REQUIRED_ATTEMPT">Học trước</option>
                </CustomDropdown>
                <Button
                  type="button"
                  variant="ghost"
                  aria-label={`Bỏ điều kiện ${index + 1}`}
                  onClick={() =>
                    setForm({
                      ...form,
                      prerequisites: form.prerequisites.filter((_, i) => i !== index),
                    })
                  }
                >
                  Bỏ
                </Button>
              </div>
            )
          })}
          <Button
            type="button"
            variant="secondary"
            onClick={() =>
              setForm({
                ...form,
                prerequisites: [
                  ...form.prerequisites,
                  { prerequisiteCourseId: 0, type: 'REQUIRED_PASS' },
                ],
              })
            }
          >
            Thêm điều kiện
          </Button>
        </fieldset>
      </form>
    </Modal>
  )
}
