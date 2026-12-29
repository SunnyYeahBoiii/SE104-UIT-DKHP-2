'use client'

import { useCallback, useEffect, useState } from 'react'

import { StudentDetailSkeleton } from '@/components/skeletons/staff'
import { Banner, Button, Card, PageHeader } from '@/components/ui'
import { api, ApiError } from '@/lib/auth'
import {
  formatDate,
  formatMoney,
  profileChanged,
  type Student,
  type StudentDetailResponse,
  type StudentPayload,
  type TuitionPreview,
  type TuitionPreviewTerm,
} from '@/lib/students'
import {
  BeforeAfter,
  ConfirmDialog,
  Drawer,
  NoticeDialog,
  OneTimeSecretDialog,
  StudentForm,
} from './student-ui'

export function StudentDetail({ code }: { code: string }) {
  const [data, setData] = useState<StudentDetailResponse | null>(null)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState(false)
  const [resetting, setResetting] = useState(false)
  const [busy, setBusy] = useState(false)
  const [secret, setSecret] = useState<string | null>(null)
  const [pending, setPending] = useState<{
    value: StudentPayload
    term: TuitionPreviewTerm | null
  } | null>(null)
  const [notice, setNotice] = useState('')

  const reload = useCallback(async () => {
    try {
      setData(await api<StudentDetailResponse>(`/students/${code}`))
      setError('')
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Không tải được hồ sơ sinh viên.')
    }
  }, [code])

  useEffect(() => {
    void Promise.resolve().then(() => reload())
  }, [reload])

  const update = async (value: StudentPayload): Promise<boolean> => {
    setBusy(true)
    setError('')
    try {
      await api(`/students/${code}`, { method: 'PATCH', body: JSON.stringify(value) })
      setEditing(false)
      await reload()
      return true
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Không lưu được hồ sơ.')
      return false
    } finally {
      setBusy(false)
    }
  }

  // HP-12/C.4.3: changing cohort, system or priority group previews tuition first; the officer's
  // confirmation is the same PATCH that used to save a plain profile edit.
  const submit = async (value: StudentPayload) => {
    const student: Student = data!.item
    if (!profileChanged(student, value)) {
      await update(value)
      return
    }
    setBusy(true)
    setError('')
    try {
      const preview = await api<TuitionPreview>(`/students/${code}/tuition-preview`, {
        method: 'POST',
        body: JSON.stringify(value),
      })
      const term = preview.terms[0] ?? null
      if (term?.blocked) {
        setNotice(term.blocked.message)
        return
      }
      setPending({ value, term })
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Không xem trước được học phí.')
    } finally {
      setBusy(false)
    }
  }

  const confirmPending = async () => {
    if (!pending) return
    if (await update(pending.value)) setPending(null)
  }

  const resetPassword = async () => {
    setBusy(true)
    setError('')
    try {
      const result = await api<{ temporaryPassword: string }>(`/students/${code}/reset-password`, {
        method: 'POST',
      })
      setResetting(false)
      setSecret(result.temporaryPassword)
      await reload()
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Không đặt lại được mật khẩu.')
    } finally {
      setBusy(false)
    }
  }

  if (error && !data) return <Banner tone="danger">{error}</Banner>
  if (!data) return <StudentDetailSkeleton />

  const student: Student = data.item
  const district = data.districts.find((row) => row.code === student.hometownDistrictCode)
  const major = data.majors.find((row) => row.code === student.majorCode)
  const catalogs = {
    provinces: data.provinces,
    districts: data.districts,
    faculties: data.faculties,
    majors: data.majors,
    cohorts: data.cohorts,
    trainingSystems: data.trainingSystems,
    priorityGroups: data.priorityGroups,
  }

  return (
    <div className="space-y-4 lg:space-y-6">
      <PageHeader
        title={student.fullName}
        description={
          <>
            <p className="flex flex-wrap gap-x-3 gap-y-1">
              <span className="font-mono">{student.studentCode}</span>
              <span>Khoá {student.cohort.code}</span>
              <span>
                Hệ {student.trainingSystem.code} · {student.trainingSystem.name}
              </span>
            </p>
          </>
        }
        actions={
          <>
            <Button variant="secondary" onClick={() => setEditing(true)}>
              Sửa hồ sơ
            </Button>
            <Button variant="secondary" onClick={() => setResetting(true)}>
              Đặt lại mật khẩu
            </Button>
          </>
        }
      />
      {error ? <Banner tone="danger">{error}</Banner> : null}

      <Card>
        <dl className="grid gap-4 wrap-anywhere md:grid-cols-2 xl:grid-cols-3">
          <div>
            <dt className="text-xs text-muted">MSSV</dt>
            <dd className="font-mono text-ink">{student.studentCode}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Họ tên</dt>
            <dd className="text-ink">{student.fullName}</dd>
          </div>
          {[
            ['Ngày sinh', student.dateOfBirth ? formatDate(student.dateOfBirth) : 'Chưa bổ sung'],
            [
              'Giới tính',
              student.gender === 'MALE'
                ? 'Nam'
                : student.gender === 'FEMALE'
                  ? 'Nữ'
                  : 'Chưa bổ sung',
            ],
            [
              'Quê quán',
              district
                ? `${district.name}, ${data.provinces.find((row) => row.code === district.provinceCode)?.name ?? ''}${district.isRemote ? ' · Vùng sâu, vùng xa' : ''}`
                : 'Chưa bổ sung',
            ],
            [
              'Khoa',
              data.faculties.find((row) => row.code === major?.facultyCode)?.name ?? 'Chưa bổ sung',
            ],
            ['Ngành', major?.name ?? 'Chưa bổ sung'],
          ].map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs text-muted">{label}</dt>
              <dd className="text-ink">{value}</dd>
            </div>
          ))}
          <div>
            <dt className="text-xs text-muted">Email</dt>
            <dd className="text-ink">{student.email ?? '—'}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Khoá tuyển sinh</dt>
            <dd className="text-ink">
              {student.cohort.code} · {student.cohort.admissionYear}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Hệ đào tạo</dt>
            <dd className="text-ink">
              {student.trainingSystem.code} · {student.trainingSystem.name}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Đối tượng ưu tiên</dt>
            <dd className="text-ink">
              {student.priorityGroups.length === 0
                ? 'Không có'
                : student.priorityGroups.map((group) => group.name).join(', ')}
              {student.appliedPriorityGroup ? (
                <span className="mt-1 block text-brand-700">
                  Đang áp dụng: {student.appliedPriorityGroup.name} (
                  {student.appliedPriorityGroup.discountRate}%)
                </span>
              ) : null}
            </dd>
          </div>
        </dl>
      </Card>

      <Card>
        <h2 className="mb-4 font-semibold text-ink">Phiếu đăng ký theo học kỳ</h2>
        {data.registrationForms.length === 0 ? (
          <p className="text-muted">Chưa có phiếu đăng ký.</p>
        ) : (
          <div className="space-y-4">
            {data.registrationForms.map((form) => (
              <div key={form.id} className="rounded-sm border border-line p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-semibold text-ink">
                    {form.term} · {form.totalCredits} tín chỉ
                  </h3>
                  <span className="text-xs text-muted">
                    {form.finalizedAt ? `Đã chốt ${formatDate(form.finalizedAt)}` : 'Chưa chốt'}
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="data-table w-full text-left text-sm md:min-w-[640px]">
                    <thead className="text-xs text-muted uppercase">
                      <tr>
                        <th className="p-2">Môn</th>
                        <th className="p-2">Tín chỉ</th>
                        <th className="p-2">Đơn giá</th>
                        <th className="p-2">Phụ thu</th>
                        <th className="p-2">Trạng thái</th>
                      </tr>
                    </thead>
                    <tbody>
                      {form.enrollments.map((line) => (
                        <tr key={line.id} className="border-t border-line">
                          <td data-cell="title" className="p-2 font-mono">
                            {line.code} · {line.name}
                          </td>
                          <td data-label="Tín chỉ" className="tabular p-2">
                            {line.credits}
                          </td>
                          <td data-label="Đơn giá" className="tabular p-2">
                            {formatMoney(line.creditRate)}
                          </td>
                          <td data-label="Phụ thu" className="tabular p-2">
                            {formatMoney(line.surcharge)}
                          </td>
                          <td data-label="Trạng thái" className="p-2">
                            {line.status === 'CANCELLED'
                              ? `Đã huỷ ${formatDate(line.cancelledAt)}`
                              : line.status === 'FINALIZED'
                                ? 'Đã chốt'
                                : 'Đã đăng ký'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {editing ? (
        <Drawer title="Sửa hồ sơ" onClose={() => setEditing(false)}>
          <StudentForm
            initial={student}
            catalogs={catalogs}
            editing
            busy={busy}
            error={error}
            onSubmit={(value) => void submit(value)}
            onCancel={() => setEditing(false)}
          />
          <p className="mt-4 text-xs text-muted">
            Thay đổi khoá, hệ đào tạo hoặc đối tượng ưu tiên ngoài đợt đăng ký chỉ áp dụng từ học kỳ
            sau.
          </p>
        </Drawer>
      ) : null}

      {resetting ? (
        <ConfirmDialog
          title="Đặt lại mật khẩu"
          message="Mọi phiên đăng nhập của sinh viên này sẽ kết thúc. Sinh viên phải đổi mật khẩu ở lần đăng nhập tới."
          confirmLabel="Đặt lại mật khẩu"
          busy={busy}
          onConfirm={() => void resetPassword()}
          onCancel={() => setResetting(false)}
        />
      ) : null}

      {pending ? (
        <ConfirmDialog
          title={
            pending.term ? `Tính lại học phí ${pending.term.termName}` : 'Thay đổi từ học kỳ sau'
          }
          tone="primary"
          confirmLabel="Xác nhận"
          busy={busy}
          onConfirm={() => void confirmPending()}
          onCancel={() => setPending(null)}
          message={
            pending.term ? (
              <div className="space-y-3">
                <BeforeAfter term={pending.term} />
                <p>
                  Hệ thống sẽ ghi dòng đảo cho các khoản nợ và giảm trừ của học kỳ này rồi ghi lại
                  theo hồ sơ mới. Thanh toán đã có giữ nguyên. Các học kỳ trước không đổi.
                </p>
                {pending.term.reason.includes('hệ') ? (
                  <p>Các lớp đã đăng ký giữ nguyên dù khác hệ mới.</p>
                ) : null}
                {pending.term.creditBalance > 0 ? (
                  <p>
                    Số dư có {formatMoney(pending.term.creditBalance)} sẽ được chuyển sang học kỳ
                    sau.
                  </p>
                ) : null}
              </div>
            ) : (
              <p>Thay đổi áp dụng từ học kỳ sau. Học phí đã phát sinh không đổi.</p>
            )
          }
        />
      ) : null}

      {notice ? (
        <NoticeDialog title="Chưa thể lưu hồ sơ" message={notice} onClose={() => setNotice('')} />
      ) : null}

      {secret ? <OneTimeSecretDialog password={secret} onClose={() => setSecret(null)} /> : null}
    </div>
  )
}
