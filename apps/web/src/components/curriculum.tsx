'use client'

import { Plus } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { toast } from 'sonner'

import { api, ApiError } from '@/lib/auth'
import { Banner, Button, Card, Field, fieldClass, Modal } from './ui'

type Named = { code: string; name: string }
type Choice = Named & { id: number }
type Line = { courseId: number; semester: number; note: string | null }
type Curriculum = {
  id: number
  faculty: Named
  major: Named
  cohort: { id: number; code: string }
  trainingSystem: Choice
  courses: (Line & Named)[]
}
type References = {
  faculties: Named[]
  majors: (Named & { facultyCode: string })[]
  cohorts: Curriculum['cohort'][]
  systems: Choice[]
  courses: Choice[]
}
type View = {
  curricula: Curriculum[] | null
  terms: { termCode: string }[]
  references?: References
}

const endpoint = '/academics/curricula'
const cell = 'px-4 py-3 text-left text-sm'
const errorMessage = (error: unknown, fallback: string) =>
  error instanceof ApiError ? error.message : fallback

export function CurriculumPanel() {
  const [termCode, setTermCode] = useState('')
  const [view, setView] = useState<{ termCode: string; data: View } | null>(null)
  const [filters, setFilters] = useState({ faculty: '', major: '', cohort: '', system: '' })
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  const [editing, setEditing] = useState<Curriculum | 'new' | null>(null)
  const [detail, setDetail] = useState<Curriculum | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    const query = termCode ? `?termCode=${encodeURIComponent(termCode)}` : ''
    void api<View>(endpoint + query, { signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) return
        setView({ termCode, data })
        setError('')
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted)
          setError(errorMessage(cause, 'Không tải được chương trình học.'))
      })
    return () => controller.abort()
  }, [termCode, revision])

  const data = view?.termCode === termCode ? view.data : undefined
  const rows = data?.curricula ?? []
  const references = data?.references
  const filtered = rows.filter(
    (row) =>
      (!filters.faculty || row.faculty.code === filters.faculty) &&
      (!filters.major || row.major.code === filters.major) &&
      (!filters.cohort || row.cohort.code === filters.cohort) &&
      (!filters.system || row.trainingSystem.code === filters.system),
  )
  const filterOptions = [
    {
      key: 'faculty',
      label: 'Khoa',
      values: references?.faculties ?? rows.map((row) => row.faculty),
    },
    { key: 'major', label: 'Ngành', values: references?.majors ?? rows.map((row) => row.major) },
    {
      key: 'cohort',
      label: 'Khóa',
      values: (references?.cohorts ?? rows.map((row) => row.cohort)).map(({ code }) => ({
        code,
        name: code,
      })),
    },
    {
      key: 'system',
      label: 'Hệ đào tạo',
      values: references?.systems ?? rows.map((row) => row.trainingSystem),
    },
  ] as const

  return (
    <div
      role="tabpanel"
      id="curriculum-panel"
      aria-labelledby="curriculum-tab"
      className="space-y-4"
    >
      <Card className="flex flex-wrap items-end gap-3">
        <Field label="Phiên bản chương trình">
          <select
            className={fieldClass}
            aria-label="Phiên bản chương trình"
            value={termCode}
            onChange={(event) => {
              setTermCode(event.target.value)
              setFilters({ faculty: '', major: '', cohort: '', system: '' })
              setError('')
            }}
          >
            <option value="">Hiện hành</option>
            {view?.data.terms.map(({ termCode }) => (
              <option key={termCode} value={termCode}>
                {termCode}
              </option>
            ))}
          </select>
        </Field>
        {filterOptions.map(({ key, label, values }) => (
          <Field key={key} label={label}>
            <select
              className={fieldClass}
              value={filters[key]}
              onChange={(event) => setFilters({ ...filters, [key]: event.target.value })}
            >
              <option value="">Tất cả</option>
              {[...new Map(values.map(({ code, name }) => [code, name])).entries()].map(
                ([code, name]) => (
                  <option key={code} value={code}>
                    {name}
                  </option>
                ),
              )}
            </select>
          </Field>
        ))}
        {references && (
          <Button onClick={() => setEditing('new')}>
            <Plus size={16} /> Thêm chương trình
          </Button>
        )}
      </Card>
      {error ? (
        <Banner
          tone="danger"
          action={
            <Button variant="secondary" onClick={() => setRevision((value) => value + 1)}>
              Thử lại
            </Button>
          }
        >
          {error}
        </Banner>
      ) : !data ? (
        <Banner>Đang tải chương trình học…</Banner>
      ) : data.curricula === null ? (
        <Banner>Chưa có bản BM3 lưu cho kỳ này.</Banner>
      ) : (
        <Card flush>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-brand-50/60 dark:bg-brand-950/40">
                <tr>
                  {['Khoa', 'Ngành', 'Khóa', 'Hệ đào tạo', 'Số môn', 'Thao tác'].map((label) => (
                    <th className={cell} key={label} scope="col">
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filtered.map((row) => (
                  <tr key={row.id}>
                    <td className={cell}>{row.faculty.name}</td>
                    <td className={cell}>{row.major.name}</td>
                    <td className={cell}>{row.cohort.code}</td>
                    <td className={cell}>{row.trainingSystem.name}</td>
                    <td className={cell}>{row.courses.length}</td>
                    <td className={cell}>
                      <Button variant="ghost" onClick={() => setDetail(row)}>
                        Xem
                      </Button>
                      {references && (
                        <Button variant="secondary" onClick={() => setEditing(row)}>
                          Sửa
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!filtered.length && (
              <p className="p-4 text-sm text-muted">Không có chương trình học.</p>
            )}
          </div>
        </Card>
      )}
      {detail && (
        <Modal
          label="Chi tiết chương trình"
          title={`${detail.major.name} · ${detail.cohort.code} · ${detail.trainingSystem.code}`}
          onClose={() => setDetail(null)}
          wide
        >
          <table className="w-full">
            <thead>
              <tr>
                {['Học kỳ khuyến nghị', 'Môn học', 'Ghi chú'].map((label) => (
                  <th key={label} scope="col" className={cell}>
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {detail.courses.map((line) => (
                <tr key={line.courseId}>
                  <td className={cell}>{line.semester}</td>
                  <td className={cell}>
                    {line.code} · {line.name}
                  </td>
                  <td className={cell}>{line.note ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!detail.courses.length && <p className="p-4 text-sm text-muted">Chưa có môn học.</p>}
        </Modal>
      )}
      {editing && references && (
        <CurriculumForm
          row={editing === 'new' ? null : editing}
          references={references}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null)
            setRevision((value) => value + 1)
          }}
        />
      )}
    </div>
  )
}

function CurriculumForm({
  row,
  references,
  onClose,
  onSaved,
}: {
  row: Curriculum | null
  references: References
  onClose: () => void
  onSaved: () => void
}) {
  const [facultyCode, setFaculty] = useState(row?.faculty.code ?? '')
  const [majorCode, setMajor] = useState(row?.major.code ?? '')
  const [cohortId, setCohort] = useState(String(row?.cohort.id ?? ''))
  const [trainingSystemId, setSystem] = useState(String(row?.trainingSystem.id ?? ''))
  const [lines, setLines] = useState<Line[]>(row?.courses ?? [])
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const title = row ? 'Sửa chương trình học' : 'Thêm chương trình học'

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setError('')
    try {
      await api(row ? `${endpoint}/${row.id}` : endpoint, {
        method: row ? 'PUT' : 'POST',
        body: JSON.stringify({
          ...(!row && {
            facultyCode,
            majorCode,
            cohortId: Number(cohortId),
            trainingSystemId: Number(trainingSystemId),
          }),
          courses: lines.map(({ courseId, semester, note }) => ({ courseId, semester, note })),
        }),
      })
      toast.success('Đã lưu chương trình học.')
      onSaved()
    } catch (cause) {
      setError(errorMessage(cause, 'Không lưu được chương trình học.'))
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
      wide
      footer={
        <>
          <Button variant="secondary" disabled={saving} onClick={onClose}>
            Hủy
          </Button>
          <Button type="submit" form="curriculum-form" loading={saving}>
            Lưu chương trình
          </Button>
        </>
      }
    >
      <form id="curriculum-form" onSubmit={(event) => void save(event)} className="space-y-4">
        {error && <Banner tone="danger">{error}</Banner>}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Khoa">
            <select
              className={fieldClass}
              aria-label="Khoa"
              required
              disabled={!!row}
              value={facultyCode}
              onChange={(event) => {
                setFaculty(event.target.value)
                setMajor('')
              }}
            >
              <option value="">Chọn khoa</option>
              {references.faculties.map(({ code, name }) => (
                <option key={code} value={code}>
                  {name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Ngành">
            <select
              className={fieldClass}
              aria-label="Ngành"
              required
              disabled={!!row || !facultyCode}
              value={majorCode}
              onChange={(event) => setMajor(event.target.value)}
            >
              <option value="">Chọn ngành</option>
              {references.majors
                .filter((major) => major.facultyCode === facultyCode)
                .map(({ code, name }) => (
                  <option key={code} value={code}>
                    {name}
                  </option>
                ))}
            </select>
          </Field>
          <Field label="Khóa">
            <select
              className={fieldClass}
              aria-label="Khóa"
              required
              disabled={!!row}
              value={cohortId}
              onChange={(event) => setCohort(event.target.value)}
            >
              <option value="">Chọn khóa</option>
              {references.cohorts.map(({ id, code }) => (
                <option key={id} value={id}>
                  {code}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Hệ đào tạo">
            <select
              className={fieldClass}
              aria-label="Hệ đào tạo"
              required
              disabled={!!row}
              value={trainingSystemId}
              onChange={(event) => setSystem(event.target.value)}
            >
              <option value="">Chọn hệ</option>
              {references.systems.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <fieldset className="space-y-3">
          <legend className="mb-2 text-sm font-medium">Môn học theo học kỳ khuyến nghị</legend>
          {lines.map((line, index) => {
            const update = (value: Partial<Line>) =>
              setLines(lines.map((item, i) => (i === index ? { ...item, ...value } : item)))
            return (
              <div
                key={index}
                className="grid items-end gap-2 rounded-md border border-line p-3 sm:grid-cols-[2fr_1fr_2fr_auto]"
              >
                <Field label="Môn học">
                  <select
                    className={fieldClass}
                    aria-label={`Môn học ${index + 1}`}
                    required
                    value={line.courseId || ''}
                    onChange={(event) => update({ courseId: Number(event.target.value) })}
                  >
                    <option value="">Chọn môn</option>
                    {references.courses.map(({ id, code, name }) => (
                      <option key={id} value={id}>
                        {code} · {name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Học kỳ">
                  <input
                    className={fieldClass}
                    aria-label={`Học kỳ ${index + 1}`}
                    type="number"
                    min={1}
                    required
                    value={line.semester || ''}
                    onChange={(event) => update({ semester: Number(event.target.value) })}
                  />
                </Field>
                <Field label="Ghi chú">
                  <input
                    className={fieldClass}
                    aria-label={`Ghi chú ${index + 1}`}
                    value={line.note ?? ''}
                    onChange={(event) => update({ note: event.target.value })}
                  />
                </Field>
                <Button
                  type="button"
                  variant="ghost"
                  aria-label={`Bỏ môn ${index + 1}`}
                  onClick={() => setLines(lines.filter((_, i) => i !== index))}
                >
                  Bỏ
                </Button>
              </div>
            )
          })}
          <Button
            type="button"
            variant="secondary"
            onClick={() => setLines([...lines, { courseId: 0, semester: 1, note: null }])}
          >
            Thêm dòng môn
          </Button>
        </fieldset>
      </form>
    </Modal>
  )
}
