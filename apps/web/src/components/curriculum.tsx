'use client'

import { Plus } from 'lucide-react'
import { useEffect, useState } from 'react'

import { CustomDropdown, SearchableDropdown } from '@/components/dropdown'
import { api, ApiError } from '@/lib/auth'
import { notifyApiError, notifySuccess } from '@/lib/notifications'
import { Banner, Button, Card, Field, fieldClass, LoadError, Modal } from './ui'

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
const NO_FILTERS = { faculty: '', major: '', cohort: '', system: '' }
const uniqueByCode = <T extends { code: string }>(items: T[]) => [
  ...new Map(items.map((item) => [item.code, item])).values(),
]
const errorMessage = (error: unknown, fallback: string) =>
  error instanceof ApiError ? error.message : fallback

export function CurriculumPanel() {
  const [termCode, setTermCode] = useState('')
  const [view, setView] = useState<{ termCode: string; data: View } | null>(null)
  const [filters, setFilters] = useState(NO_FILTERS)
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
  const chosen = Boolean(filters.faculty && filters.major)
  const filtered = rows.filter(
    (row) =>
      row.faculty.code === filters.faculty &&
      row.major.code === filters.major &&
      (!filters.cohort || row.cohort.code === filters.cohort) &&
      (!filters.system || row.trainingSystem.code === filters.system),
  )
  const faculties = uniqueByCode(references?.faculties ?? rows.map((row) => row.faculty))
  const majors = uniqueByCode(
    references?.majors ?? rows.map((row) => ({ ...row.major, facultyCode: row.faculty.code })),
  ).filter((major) => major.facultyCode === filters.faculty)
  const cohorts = uniqueByCode(references?.cohorts ?? rows.map((row) => row.cohort))
  const systems = uniqueByCode(references?.systems ?? rows.map((row) => row.trainingSystem))
  const facultyName = faculties.find((item) => item.code === filters.faculty)?.name
  const majorName = majors.find((item) => item.code === filters.major)?.name

  return (
    <div
      role="tabpanel"
      id="curriculum-panel"
      aria-labelledby="curriculum-tab"
      className="space-y-4"
    >
      <Card className="space-y-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
          <div className="md:w-64">
            <Field label="Phiên bản chương trình">
              <CustomDropdown
                value={termCode}
                onValueChange={(value) => {
                  setTermCode(value)
                  setFilters(NO_FILTERS)
                  setError('')
                }}
              >
                <option value="">Hiện hành</option>
                {view?.data.terms.map((term) => (
                  <option key={term.termCode} value={term.termCode}>
                    {term.termCode}
                  </option>
                ))}
              </CustomDropdown>
            </Field>
          </div>
          {references ? (
            <Button onClick={() => setEditing('new')}>
              <Plus size={16} /> Thêm chương trình
            </Button>
          ) : null}
        </div>
        <div className="grid gap-3 border-t border-line pt-4 md:grid-cols-2 xl:grid-cols-[2fr_2fr_1fr_1fr]">
          <Field label="Khoa">
            <CustomDropdown
              value={filters.faculty}
              disabled={!data?.curricula}
              onValueChange={(faculty) => setFilters({ ...filters, faculty, major: '' })}
            >
              <option value="">Chọn khoa</option>
              {faculties.map(({ code, name }) => (
                <option key={code} value={code}>
                  {name}
                </option>
              ))}
            </CustomDropdown>
          </Field>
          <Field label="Ngành">
            <CustomDropdown
              value={filters.major}
              disabled={!filters.faculty}
              onValueChange={(major) => setFilters({ ...filters, major })}
            >
              <option value="">{filters.faculty ? 'Chọn ngành' : 'Chọn khoa trước'}</option>
              {majors.map(({ code, name }) => (
                <option key={code} value={code}>
                  {name}
                </option>
              ))}
            </CustomDropdown>
          </Field>
          <Field label="Khóa">
            <CustomDropdown
              value={filters.cohort}
              disabled={!chosen}
              onValueChange={(cohort) => setFilters({ ...filters, cohort })}
            >
              <option value="">Tất cả</option>
              {cohorts.map(({ code }) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </CustomDropdown>
          </Field>
          <Field label="Hệ đào tạo">
            <CustomDropdown
              value={filters.system}
              disabled={!chosen}
              onValueChange={(system) => setFilters({ ...filters, system })}
            >
              <option value="">Tất cả</option>
              {systems.map(({ code, name }) => (
                <option key={code} value={code}>
                  {name}
                </option>
              ))}
            </CustomDropdown>
          </Field>
        </div>
      </Card>
      {error ? (
        <LoadError onRetry={() => setRevision((value) => value + 1)}>{error}</LoadError>
      ) : !data ? (
        <Banner>Đang tải chương trình học…</Banner>
      ) : data.curricula === null ? (
        <Banner>Chưa có bản BM3 lưu cho kỳ này.</Banner>
      ) : !chosen ? (
        <Card className="py-10 text-center text-sm text-muted">
          {filters.faculty
            ? `Chọn ngành của ${facultyName} để xem chương trình học.`
            : 'Chọn khoa, rồi chọn ngành để xem chương trình học.'}
        </Card>
      ) : (
        <Card flush>
          <div className="border-b border-line px-4 py-3">
            <h2 className="font-semibold text-ink">{majorName}</h2>
            <p className="text-sm text-muted">
              {facultyName} · {filtered.length} chương trình
            </p>
          </div>
          {filtered.length ? (
            <div className="overflow-x-auto">
              <table className="data-table w-full">
                <thead className="bg-brand-50/60">
                  <tr>
                    {['Khóa', 'Hệ đào tạo', 'Số môn'].map((label) => (
                      <th className={cell} key={label} scope="col">
                        {label}
                      </th>
                    ))}
                    <th className={`${cell} text-right`} scope="col">
                      Thao tác
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {filtered.map((row) => (
                    <tr key={row.id} className="hover:bg-brand-50">
                      <td data-cell="title" className={`${cell} font-semibold`}>
                        {row.cohort.code}
                      </td>
                      <td data-label="Hệ đào tạo" className={cell}>
                        {row.trainingSystem.name}
                      </td>
                      <td data-label="Số môn" className={`${cell} tabular`}>
                        {row.courses.length}
                      </td>
                      <td data-cell="actions" className={cell}>
                        <div className="flex gap-2 md:justify-end">
                          <Button variant="secondary" onClick={() => setDetail(row)}>
                            Xem
                          </Button>
                          {references ? (
                            <Button variant="secondary" onClick={() => setEditing(row)}>
                              Sửa
                            </Button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="p-4 text-sm text-muted">Không có chương trình học.</p>
          )}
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
          initial={filters}
          references={references}
          onClose={() => setEditing(null)}
          onSaved={(saved) => {
            setEditing(null)
            // Show the list the saved curriculum belongs to.
            if (saved.faculty !== filters.faculty || saved.major !== filters.major)
              setFilters({ ...NO_FILTERS, ...saved })
            setRevision((value) => value + 1)
          }}
        />
      )}
    </div>
  )
}

function CurriculumForm({
  row,
  initial,
  references,
  onClose,
  onSaved,
}: {
  row: Curriculum | null
  /** Faculty and major already chosen on the page, to start a new curriculum from. */
  initial: { faculty: string; major: string }
  references: References
  onClose: () => void
  onSaved: (saved: { faculty: string; major: string }) => void
}) {
  const [facultyCode, setFaculty] = useState(row?.faculty.code ?? initial.faculty)
  const [majorCode, setMajor] = useState(row?.major.code ?? initial.major)
  const [cohortId, setCohort] = useState(String(row?.cohort.id ?? ''))
  const [trainingSystemId, setSystem] = useState(String(row?.trainingSystem.id ?? ''))
  const [lines, setLines] = useState<Line[]>(row?.courses ?? [])
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const title = row ? 'Sửa chương trình học' : 'Thêm chương trình học'
  const usedCourses = new Set(lines.map((line) => line.courseId))

  async function save() {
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
      notifySuccess('Đã lưu chương trình học.')
      onSaved({ faculty: facultyCode, major: majorCode })
    } catch (cause) {
      setError(notifyApiError(cause, () => void save(), 'Chưa lưu được chương trình học', true))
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
      <form
        id="curriculum-form"
        onSubmit={(event) => {
          event.preventDefault()
          void save()
        }}
        className="space-y-4"
      >
        {error && <Banner tone="danger">{error}</Banner>}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Khoa">
            <CustomDropdown
              aria-label="Khoa"
              required
              disabled={!!row}
              value={facultyCode}
              onValueChange={(value) => {
                setFaculty(value)
                setMajor('')
              }}
            >
              <option value="">Chọn khoa</option>
              {references.faculties.map(({ code, name }) => (
                <option key={code} value={code}>
                  {name}
                </option>
              ))}
            </CustomDropdown>
          </Field>
          <Field label="Ngành">
            <CustomDropdown
              aria-label="Ngành"
              required
              disabled={!!row || !facultyCode}
              value={majorCode}
              onValueChange={(value) => setMajor(value)}
            >
              <option value="">Chọn ngành</option>
              {references.majors
                .filter((major) => major.facultyCode === facultyCode)
                .map(({ code, name }) => (
                  <option key={code} value={code}>
                    {name}
                  </option>
                ))}
            </CustomDropdown>
          </Field>
          <Field label="Khóa">
            <CustomDropdown
              aria-label="Khóa"
              required
              disabled={!!row}
              value={cohortId}
              onValueChange={(value) => setCohort(value)}
            >
              <option value="">Chọn khóa</option>
              {references.cohorts.map(({ id, code }) => (
                <option key={id} value={id}>
                  {code}
                </option>
              ))}
            </CustomDropdown>
          </Field>
          <Field label="Hệ đào tạo">
            <CustomDropdown
              aria-label="Hệ đào tạo"
              required
              disabled={!!row}
              value={trainingSystemId}
              onValueChange={(value) => setSystem(value)}
            >
              <option value="">Chọn hệ</option>
              {references.systems.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </CustomDropdown>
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
                  <SearchableDropdown
                    aria-label={`Môn học ${index + 1}`}
                    required
                    value={line.courseId || ''}
                    onValueChange={(value) => update({ courseId: Number(value) })}
                  >
                    <option value="">Chọn môn</option>
                    {references.courses
                      .filter(({ id }) => id === line.courseId || !usedCourses.has(id))
                      .map(({ id, code, name }) => (
                        <option key={id} value={id}>
                          {code} · {name}
                        </option>
                      ))}
                  </SearchableDropdown>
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
