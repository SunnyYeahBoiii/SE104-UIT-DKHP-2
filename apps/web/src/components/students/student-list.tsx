'use client'

import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'

import { SkeletonRows } from '@/components/skeletons/primitives'
import { STUDENT_COLUMNS } from '@/components/skeletons/staff'
import { CustomDropdown } from '@/components/dropdown'
import { Button, Card, cellLinkClass, fieldClass, LoadError, PageHeader } from '@/components/ui'
import { Drawer, OneTimeSecretDialog, StudentForm } from './student-ui'
import { api, ApiError } from '@/lib/auth'
import { notifyApiError, notifySuccess } from '@/lib/notifications'
import type { Catalogs, Student, StudentListResponse, StudentPayload } from '@/lib/students'

export function StudentList({ initialQuery }: { initialQuery: string }) {
  const [items, setItems] = useState<Student[] | null>(null)
  const [catalogs, setCatalogs] = useState<Catalogs>({
    provinces: [],
    districts: [],
    faculties: [],
    majors: [],
    cohorts: [],
    trainingSystems: [],
    priorityGroups: [],
    priorityTermCode: null,
  })
  const [query, setQuery] = useState(initialQuery)
  const [cohortId, setCohortId] = useState('')
  const [systemId, setSystemId] = useState('')
  const [groupId, setGroupId] = useState('')
  const [error, setError] = useState('')
  const [formError, setFormError] = useState('')
  const [creating, setCreating] = useState(false)
  const [busy, setBusy] = useState(false)
  const [secret, setSecret] = useState<string | null>(null)
  const router = useRouter()

  const reload = useCallback(async () => {
    const params = new URLSearchParams()
    if (query) params.set('q', query)
    if (cohortId) params.set('cohortId', cohortId)
    if (systemId) params.set('trainingSystemId', systemId)
    if (groupId) params.set('priorityGroupId', groupId)
    try {
      const data = await api<StudentListResponse>(`/students?${params.toString()}`)
      setItems(data.items)
      setCatalogs({
        provinces: data.provinces,
        districts: data.districts,
        faculties: data.faculties,
        majors: data.majors,
        cohorts: data.cohorts,
        trainingSystems: data.trainingSystems,
        priorityGroups: data.priorityGroups,
        priorityTermCode: data.priorityTermCode,
      })
      setError('')
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Không tải được danh sách sinh viên.')
    }
  }, [query, cohortId, systemId, groupId])

  useEffect(() => {
    void Promise.resolve().then(() => reload())
  }, [reload])

  const search = (event: React.FormEvent) => {
    event.preventDefault()
    const code = query.trim()
    if (/^\d{8}$/.test(code)) {
      router.push(`/staff/students/${code}`)
      return
    }
    void reload()
  }

  const create = async (value: StudentPayload) => {
    setBusy(true)
    setFormError('')
    try {
      const result = await api<{ temporaryPassword: string }>('/students', {
        method: 'POST',
        body: JSON.stringify(value),
      })
      setCreating(false)
      setSecret(result.temporaryPassword)
      notifySuccess(`Đã tạo hồ sơ ${value.studentCode}.`)
      await reload()
    } catch (caught) {
      setFormError(
        notifyApiError(caught, () => void create(value), 'Chưa tạo được hồ sơ sinh viên', true),
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4 lg:space-y-6">
      <PageHeader
        title="Danh sách sinh viên"
        description="Quản lý hồ sơ và tài khoản của Phòng Đào tạo."
        actions={
          <Button
            onClick={() => {
              setFormError('')
              setCreating(true)
            }}
          >
            Thêm sinh viên
          </Button>
        }
      />
      {error ? <LoadError onRetry={() => void reload()}>{error}</LoadError> : null}

      {/* One field per row on mobile, search over three filters on tablet, one line on desktop. */}
      <form
        className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))_auto] xl:items-end"
        onSubmit={search}
      >
        <label className="col-span-2 space-y-1 text-sm md:col-span-3 xl:col-span-1">
          <span className="block font-medium text-ink">Tìm MSSV hoặc họ tên</span>
          <input
            aria-label="Tìm MSSV hoặc họ tên"
            placeholder="Nhập MSSV 8 chữ số để mở chi tiết"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className={fieldClass}
          />
        </label>
        <label className="min-w-0 space-y-1 text-sm">
          <span className="block font-medium text-ink">Lọc theo khoá</span>
          <CustomDropdown
            aria-label="Lọc theo khoá"
            value={cohortId}
            onValueChange={(value) => setCohortId(value)}
          >
            <option value="">Tất cả khoá</option>
            {catalogs.cohorts.map((cohort) => (
              <option key={cohort.id} value={cohort.id}>
                {cohort.code} · {cohort.admissionYear}
              </option>
            ))}
          </CustomDropdown>
        </label>
        <label className="min-w-0 space-y-1 text-sm">
          <span className="block font-medium text-ink">Lọc theo hệ đào tạo</span>
          <CustomDropdown
            aria-label="Lọc theo hệ đào tạo"
            value={systemId}
            onValueChange={(value) => setSystemId(value)}
          >
            <option value="">Tất cả hệ</option>
            {catalogs.trainingSystems.map((system) => (
              <option key={system.id} value={system.id}>
                {system.code} · {system.name}
              </option>
            ))}
          </CustomDropdown>
        </label>
        <label className="min-w-0 space-y-1 text-sm">
          <span className="block font-medium text-ink">Lọc theo đối tượng ưu tiên</span>
          <CustomDropdown
            aria-label="Lọc theo đối tượng ưu tiên"
            value={groupId}
            onValueChange={(value) => setGroupId(value)}
          >
            <option value="">Tất cả đối tượng</option>
            {catalogs.priorityGroups.map((group) => (
              <option key={group.id} value={group.id}>
                {group.name}
              </option>
            ))}
          </CustomDropdown>
        </label>
        <Button
          type="submit"
          variant="secondary"
          className="self-end md:col-span-3 md:justify-self-start xl:col-span-1"
        >
          Tìm
        </Button>
      </form>

      <Card flush>
        <div className="overflow-x-auto">
          <table className="data-table w-full border-collapse text-left text-sm md:min-w-[880px]">
            <thead className="bg-neutral-50 text-xs text-muted uppercase">
              <tr>
                <th className="p-3">MSSV</th>
                <th className="p-3">Họ tên</th>
                <th className="p-3">Email</th>
                <th className="p-3">Khoá</th>
                <th className="p-3">Hệ đào tạo</th>
                <th className="p-3">
                  Đối tượng đang áp dụng
                  {catalogs.priorityTermCode ? ` (kỳ ${catalogs.priorityTermCode})` : ''}
                </th>
              </tr>
            </thead>
            <tbody>
              {!items && !error ? (
                <SkeletonRows columns={STUDENT_COLUMNS} rows={10} cellClass="p-3" />
              ) : null}
              {items?.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-6 text-center text-muted">
                    Không có sinh viên phù hợp.
                  </td>
                </tr>
              ) : (
                items?.map((student) => (
                  <tr
                    key={student.id}
                    className="cursor-pointer border-t border-line hover:bg-brand-50"
                    onClick={(event) => {
                      if (!(event.target as HTMLElement).closest('a'))
                        router.push(`/staff/students/${student.studentCode}`)
                    }}
                  >
                    <td data-label="MSSV" className="p-3 font-mono">
                      <Link
                        href={`/staff/students/${student.studentCode}`}
                        className={cellLinkClass}
                      >
                        {student.studentCode}
                      </Link>
                    </td>
                    <td data-cell="title" className="p-3">
                      {student.fullName}
                    </td>
                    <td data-label="Email" className="p-3 text-muted">
                      {student.email ?? '—'}
                    </td>
                    <td data-label="Khoá" className="p-3">
                      {student.cohort.code}
                    </td>
                    <td data-label="Hệ đào tạo" className="p-3">
                      {student.trainingSystem.code}
                    </td>
                    <td data-label="Đối tượng đang áp dụng" className="p-3">
                      {student.appliedPriorityGroup ? (
                        <span className="rounded-sm bg-brand-50 px-2 py-1 text-brand-800">
                          {student.appliedPriorityGroup.name} ·{' '}
                          {student.appliedPriorityGroup.discountRate}%
                        </span>
                      ) : (
                        <span className="text-muted">Không có</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {creating ? (
        <Drawer title="Thêm sinh viên" onClose={() => setCreating(false)}>
          <StudentForm
            catalogs={catalogs}
            busy={busy}
            error={formError}
            onSubmit={create}
            onCancel={() => setCreating(false)}
          />
        </Drawer>
      ) : null}
      {secret ? <OneTimeSecretDialog password={secret} onClose={() => setSecret(null)} /> : null}
    </div>
  )
}
