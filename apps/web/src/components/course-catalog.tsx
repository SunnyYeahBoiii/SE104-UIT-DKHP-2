'use client'

import { LockKeyhole, Pencil, Plus } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { toast } from 'sonner'

import { api, ApiError } from '@/lib/auth'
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
  equivalenceId: number | null
  prerequisites: Prerequisite[]
}
type Catalog = {
  courses: Course[]
  equivalences: { id: number; name: string }[]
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
  equivalenceId: null,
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

function CourseCatalogPanel() {
  const [termCode, setTermCode] = useState('')
  const [view, setView] = useState<{ termCode: string; catalog: Catalog } | null>(null)
  const catalog = view?.termCode === termCode ? view.catalog : null
  const [query, setQuery] = useState('')
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [editing, setEditing] = useState<Course | null>(null)
  const [confirmLock, setConfirmLock] = useState(false)
  const [locking, setLocking] = useState(false)
  const [lockError, setLockError] = useState('')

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
    setLockError('')
    try {
      await api(`/academics/terms/${encodeURIComponent(termCode)}/course-catalog`, {
        method: 'PUT',
      })
      setReload((version) => version + 1)
      setConfirmLock(false)
      toast.success(`Đã chốt danh mục học kỳ ${termCode}.`)
    } catch (cause) {
      setLockError(cause instanceof ApiError ? cause.message : 'Không chốt được danh mục.')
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
  const groups = new Map(catalog?.equivalences.map((group) => [group.id, group.name]))
  const needle = query.trim().toLocaleLowerCase('vi')
  const rows = courses.filter((course) =>
    `${course.code} ${course.name}`.toLocaleLowerCase('vi').includes(needle),
  )
  const canLock = term?.phase === 'PREPARATION' && !term.lockedAt
  const canEdit = Boolean(catalog && !catalog.lockedAt && !error)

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
              <select
                className={fieldClass}
                aria-label="Danh mục"
                value={termCode}
                onChange={(event) => {
                  setTermCode(event.target.value)
                  setError('')
                }}
              >
                <option value="">Danh mục hiện hành</option>
                {view?.catalog.terms.map((item) => (
                  <option key={item.code} value={item.code}>
                    {item.code} – {item.lockedAt ? 'Đã chốt' : 'Chờ chốt'}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <div className="w-full sm:w-64">
            <Field label="Tìm môn học">
              <input
                className={fieldClass}
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Nhập mã hoặc tên môn"
              />
            </Field>
          </div>
          <div className="flex flex-wrap gap-2 sm:ml-auto">
            {canLock && (
              <Button
                variant="secondary"
                onClick={() => {
                  setLockError('')
                  setConfirmLock(true)
                }}
              >
                <LockKeyhole size={16} /> Chốt danh mục
              </Button>
            )}
            {canEdit && (
              <Button onClick={() => setEditing(EMPTY_COURSE)}>
                <Plus size={16} /> Thêm môn
              </Button>
            )}
          </div>
        </Card>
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
          <Banner
            tone="danger"
            action={
              <Button variant="secondary" onClick={() => setReload((version) => version + 1)}>
                Thử lại
              </Button>
            }
          >
            {error}
          </Banner>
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
                  {rows.map((course) => {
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
                        <td className={td}>{groups.get(course.equivalenceId ?? 0) ?? '—'}</td>
                        <td className={`${td} min-w-40`}>
                          {course.prerequisites.length > 0 ? (
                            <ul className="space-y-1">
                              {course.prerequisites.map((row) => (
                                <li key={row.prerequisiteCourseId}>
                                  {byId.get(row.prerequisiteCourseId)?.code} · {CONDITION[row.type]}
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
          {lockError && (
            <div className="mt-3">
              <Banner tone="danger">{lockError}</Banner>
            </div>
          )}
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
  const [group, setGroup] = useState(String(course.equivalenceId ?? ''))
  const [groupName, setGroupName] = useState('')
  const [fields, setFields] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const others = catalog.courses.filter((row) => row.id !== course.id)
  const practice = others.find((row) => row.companionTheoryCourseId === course.id)
  const companion = others.find((row) => row.id === form.companionTheoryCourseId)
  const divisor = form.type === 'THEORY' ? 15 : 30
  const title = course.id ? 'Sửa môn học' : 'Thêm môn học'
  const fieldError = (field: string) =>
    fields[field] ? (
      <span role="alert" className="block text-sm text-danger-700">
        {fields[field]}
      </span>
    ) : null

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFields({})
    setError('')
    setSaving(true)
    try {
      const base = '/academics/course-catalog/courses'
      await api(course.id ? `${base}/${course.id}` : base, {
        method: course.id ? 'PUT' : 'POST',
        body: JSON.stringify({
          ...form,
          equivalenceId: group && group !== 'new' ? Number(group) : null,
          newEquivalenceName: group === 'new' ? groupName : undefined,
        }),
      })
      toast.success(course.id ? 'Đã cập nhật môn học.' : 'Đã thêm môn học.')
      onSaved()
    } catch (cause) {
      if (cause instanceof ApiError && cause.body.fieldErrors) {
        setFields(cause.body.fieldErrors as Record<string, string>)
      } else {
        setError(cause instanceof ApiError ? cause.message : 'Không lưu được môn học.')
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
      <form id="bm2-course-form" className="space-y-4" onSubmit={(event) => void save(event)}>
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
            <select
              className={fieldClass}
              value={form.type}
              onChange={(event) =>
                setForm({
                  ...form,
                  type: event.target.value as CourseType,
                  companionTheoryCourseId: null,
                })
              }
            >
              <option value="THEORY">Lý thuyết (LT)</option>
              <option value="PRACTICE">Thực hành (TH)</option>
            </select>
            {fieldError('type')}
          </Field>
          <Field label="Số tiết" hint={`Mỗi ${divisor} tiết bằng 1 tín chỉ`}>
            <input
              className={fieldClass}
              type="number"
              min={1}
              required
              value={form.totalPeriods || ''}
              onChange={(event) => setForm({ ...form, totalPeriods: Number(event.target.value) })}
            />
            {fieldError('totalPeriods')}
          </Field>
        </div>
        {form.totalPeriods > 0 && form.totalPeriods % divisor === 0 && (
          <p className="text-sm text-muted">Tín chỉ mặc định · {form.totalPeriods / divisor}</p>
        )}
        {form.type === 'PRACTICE' ? (
          <Field label="Môn LT đi kèm">
            <select
              className={fieldClass}
              value={form.companionTheoryCourseId ?? ''}
              onChange={(event) => {
                const theory = others.find((row) => row.id === Number(event.target.value))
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
            </select>
            {fieldError('companionTheoryCourseId')}
          </Field>
        ) : (
          practice && <p className="text-sm text-muted">Môn TH đi kèm · {practice.code}</p>
        )}
        <Field label="Nhóm tương đương">
          <select
            className={fieldClass}
            value={group}
            onChange={(event) => setGroup(event.target.value)}
          >
            <option value="">Không có</option>
            {catalog.equivalences.map((row) => (
              <option key={row.id} value={row.id}>
                {row.name}
              </option>
            ))}
            <option value="new">Tạo nhóm tương đương</option>
          </select>
          {fieldError('equivalenceId')}
        </Field>
        {group === 'new' && (
          <Field label="Tên nhóm mới">
            <input
              className={fieldClass}
              required
              value={groupName}
              onChange={(event) => setGroupName(event.target.value)}
            />
          </Field>
        )}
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
                <select
                  aria-label={`Môn điều kiện ${index + 1}`}
                  className={fieldClass}
                  required
                  value={row.prerequisiteCourseId || ''}
                  onChange={(event) => update({ prerequisiteCourseId: Number(event.target.value) })}
                >
                  <option value="">Chọn môn</option>
                  {others.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.code} · {item.name}
                    </option>
                  ))}
                </select>
                <select
                  aria-label={`Loại điều kiện ${index + 1}`}
                  className={fieldClass}
                  value={row.type}
                  onChange={(event) => update({ type: event.target.value as Prerequisite['type'] })}
                >
                  <option value="REQUIRED_PASS">Tiên quyết</option>
                  <option value="REQUIRED_ATTEMPT">Học trước</option>
                </select>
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
