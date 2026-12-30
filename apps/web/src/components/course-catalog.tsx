'use client'

import { LockKeyhole, Pencil, Plus, X } from 'lucide-react'
import { useEffect, useState } from 'react'

import { CustomDropdown, SearchableDropdown } from '@/components/dropdown'
import { api, ApiError } from '@/lib/auth'
import { isTemporaryError, notifyApiError, notifySuccess } from '@/lib/notifications'
import {
  Banner,
  Button,
  Card,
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
type Catalog = {
  courses: Course[]
  lockedAt: string | null
  terms: { code: string; phase: string; lockedAt: string | null; registrationStartAt: string }[]
}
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
const formatDate = (value: string) =>
  new Date(value).toLocaleString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    dateStyle: 'short',
    timeStyle: 'short',
  })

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
    <details>
      <summary className="cursor-pointer text-brand-700">
        {codes.slice(0, 3).join(', ')} · +{codes.length - 3}
      </summary>
      <span>{codes.slice(3).join(', ')}</span>
    </details>
  )
}

function CourseCatalogPanel() {
  const [page, setPage] = useState(1)
  const [termCode, setTermCode] = useState('')
  const [view, setView] = useState<{ termCode: string; catalog: Catalog } | null>(null)
  const catalog = view?.termCode === termCode ? view.catalog : null
  const [query, setQuery] = useState('')
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [editing, setEditing] = useState<Course | null>(null)
  const [confirmLock, setConfirmLock] = useState(false)
  const [locking, setLocking] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    const search = termCode ? `?termCode=${encodeURIComponent(termCode)}` : ''
    void api<Catalog>(`/academics/course-catalog${search}`, { signal: controller.signal })
      .then((result) => {
        if (controller.signal.aborted) return
        setView({ termCode, catalog: result })
        setError('')
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return
        setError(cause instanceof ApiError ? cause.message : 'Không tải được danh mục môn học.')
      })
    return () => controller.abort()
  }, [termCode, reload])

  async function lock() {
    setLocking(true)
    try {
      await api(`/academics/terms/${encodeURIComponent(termCode)}/course-catalog`, {
        method: 'PUT',
      })
      setReload((version) => version + 1)
      setConfirmLock(false)
      notifySuccess(`Đã chốt danh mục học kỳ ${termCode}.`)
    } catch (cause) {
      notifyApiError(cause, () => void lock(), `Chưa chốt được danh mục học kỳ ${termCode}`)
      if (!isTemporaryError(cause)) setConfirmLock(false)
    } finally {
      setLocking(false)
    }
  }

  const term = catalog?.terms.find((row) => row.code === termCode)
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
  const canLock = term?.phase === 'PREPARATION' && !term.lockedAt
  const canEdit = Boolean(catalog && !catalog.lockedAt && !error)
  // DT-18: courses are read-only while a term is in Đăng ký or Điều chỉnh.
  const openTerm = catalog?.terms.find((row) => ['REGISTRATION', 'ADJUSTMENT'].includes(row.phase))
  const lockReason = openTerm
    ? `Học kỳ ${openTerm.code} đang trong đợt đăng ký học phần.`
    : undefined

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
            <Field label="Danh mục">
              <CustomDropdown
                aria-label="Danh mục"
                value={termCode}
                onValueChange={(value) => {
                  setTermCode(value)
                  setPage(1)
                  setError('')
                }}
              >
                <option value="">Danh mục hiện hành</option>
                {view?.catalog.terms.map((item) => (
                  <option key={item.code} value={item.code}>
                    {item.code} – {item.lockedAt ? 'Đã chốt' : 'Chờ chốt'}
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
            {canLock && (
              <Button
                variant="secondary"
                onClick={() => {
                  setConfirmLock(true)
                }}
              >
                <LockKeyhole size={16} /> Chốt danh mục
              </Button>
            )}
            {canEdit && (
              <Button
                title={lockReason}
                disabled={Boolean(lockReason)}
                onClick={() => setEditing(EMPTY_COURSE)}
              >
                <Plus size={16} /> Thêm môn
              </Button>
            )}
          </div>
        </Card>
        {canEdit && lockReason && (
          <Banner>
            <span data-testid="courses-locked">
              {lockReason} Chỉ thêm, sửa môn học được sau khi đợt đăng ký kết thúc.
            </span>
          </Banner>
        )}
        {term?.lockedAt && (
          <Banner>
            Đã chốt danh mục kỳ {term.code} lúc {formatDate(term.lockedAt)}.
          </Banner>
        )}
        {canLock && (
          <Banner tone="warning">
            Kỳ {term.code} chờ chốt danh mục để mở đăng ký. Mốc đăng ký là{' '}
            {formatDate(term.registrationStartAt)}.
          </Banner>
        )}
        {error ? (
          <LoadError onRetry={() => setReload((version) => version + 1)}>{error}</LoadError>
        ) : !catalog ? (
          <Banner>Đang tải danh mục môn học…</Banner>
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
                    {canEdit && (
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
                          {canEdit && (
                            <td className={td}>
                              <Button
                                variant="ghost"
                                aria-label={`Sửa ${course.code}`}
                                title={lockReason}
                                disabled={Boolean(lockReason)}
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
          catalog={catalog}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null)
            setReload((version) => version + 1)
          }}
        />
      )}
      {confirmLock && term && (
        <Modal
          label="Chốt danh mục"
          title={`Chốt danh mục kỳ ${term.code}`}
          onClose={locking ? undefined : () => setConfirmLock(false)}
          footer={
            <>
              <Button variant="secondary" disabled={locking} onClick={() => setConfirmLock(false)}>
                Quay lại
              </Button>
              <Button loading={locking} onClick={() => void lock()}>
                Xác nhận chốt
              </Button>
            </>
          }
        >
          <p className="text-sm text-ink">
            Kỳ {term.code} sẽ sử dụng danh mục hiện hành. Các chỉnh sửa tiếp theo sẽ áp dụng cho kỳ
            tương lai chưa chốt.
          </p>
        </Modal>
      )}
    </div>
  )
}

function CourseForm({
  course,
  catalog,
  onClose,
  onSaved,
}: {
  course: Course
  catalog: Catalog
  onClose: () => void
  onSaved: () => void
}) {
  const [form, setForm] = useState(course)
  const byId = new Map(catalog.courses.map((item) => [item.id, item]))
  const [fields, setFields] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const others = catalog.courses.filter((row) => row.id !== course.id)
  const practice = others.find((row) => row.companionTheoryCourseId === course.id)
  const companion = others.find((row) => row.id === form.companionTheoryCourseId)
  const periodsPerCredit = form.type === 'THEORY' ? 15 : 30
  const title = course.id ? 'Sửa môn học' : 'Thêm môn học'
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
      const base = '/academics/course-catalog/courses'
      await api(course.id ? `${base}/${course.id}` : base, {
        method: course.id ? 'PUT' : 'POST',
        body: JSON.stringify({
          ...form,
          totalPeriods: undefined, // the server derives it from the credits
        }),
      })
      notifySuccess(course.id ? 'Đã cập nhật môn học.' : 'Đã thêm môn học.')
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
