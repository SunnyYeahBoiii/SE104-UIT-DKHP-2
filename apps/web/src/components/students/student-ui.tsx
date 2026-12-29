'use client'

import { Copy } from 'lucide-react'
import { useState, type FormEvent, type ReactNode } from 'react'

import { Banner, Button, Field, fieldClass, Input, Modal } from '@/components/ui'
import {
  beforeAfterRows,
  formatMoney,
  type Catalogs,
  type Student,
  type StudentPayload,
  type TuitionPreviewTerm,
} from '@/lib/students'

export function StudentForm({
  initial,
  catalogs,
  editing = false,
  busy,
  error,
  onSubmit,
  onCancel,
}: {
  initial?: Student
  catalogs: Catalogs
  editing?: boolean
  busy: boolean
  error: string
  onSubmit: (value: StudentPayload) => void
  onCancel: () => void
}) {
  const [studentCode, setStudentCode] = useState(initial?.studentCode ?? '')
  const [fullName, setFullName] = useState(initial?.fullName ?? '')
  const [dateOfBirth, setDateOfBirth] = useState(initial?.dateOfBirth ?? '')
  const [gender, setGender] = useState(initial?.gender ?? '')
  const [districtCode, setDistrictCode] = useState(initial?.hometownDistrictCode ?? '')
  const [majorCode, setMajorCode] = useState(initial?.majorCode ?? '')
  const [provinceCode, setProvinceCode] = useState(
    catalogs.districts.find((row) => row.code === districtCode)?.provinceCode ?? '',
  )
  const [facultyCode, setFacultyCode] = useState(
    catalogs.majors.find((row) => row.code === majorCode)?.facultyCode ?? '',
  )
  const [email, setEmail] = useState(initial?.email ?? '')
  const [cohortId, setCohortId] = useState(String(initial?.cohort.id ?? ''))
  const [systemId, setSystemId] = useState(String(initial?.trainingSystem.id ?? ''))
  const [groupIds, setGroupIds] = useState<number[]>(
    initial?.priorityGroups.map((group) => group.id) ?? [],
  )
  const [duplicate, setDuplicate] = useState(false)

  const checkDuplicate = async (code: string) => {
    if (!editing && /^\d{8}$/.test(code)) {
      const { exists } = await (await fetch(`/api/students/exists/${code}`)).json()
      setDuplicate(Boolean(exists))
    }
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    onSubmit({
      ...(dateOfBirth ? { dateOfBirth } : {}),
      ...(gender ? { gender: gender as 'MALE' | 'FEMALE' } : {}),
      ...(districtCode ? { hometownDistrictCode: districtCode, provinceCode } : {}),
      ...(majorCode ? { majorCode, facultyCode } : {}),
      studentCode,
      fullName,
      email,
      cohortId: Number(cohortId),
      trainingSystemId: Number(systemId),
      priorityGroupIds: groupIds,
    })
  }

  const applied = catalogs.priorityGroups
    .filter((group) => groupIds.includes(group.id))
    .sort((a, b) => b.priority - a.priority || b.discountRate - a.discountRate)[0]
  const toggle = (id: number) =>
    setGroupIds((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    )

  return (
    <form onSubmit={submit} className="flex min-h-full flex-col gap-4">
      {error ? <Banner tone="danger">{error}</Banner> : null}
      <Field
        label="MSSV"
        hint={
          editing ? 'Không sửa được sau khi tạo.' : 'Gồm đúng 8 chữ số. Không sửa được sau khi tạo.'
        }
      >
        <Input
          name="studentCode"
          aria-label="MSSV"
          placeholder="Ví dụ: 25520999"
          className="font-mono"
          value={studentCode}
          disabled={editing}
          onChange={(event) => setStudentCode(event.target.value)}
          onBlur={(event) => void checkDuplicate(event.target.value)}
          required
        />
      </Field>
      {duplicate ? (
        <Banner tone="danger">MSSV này đã tồn tại. Vui lòng chọn mã khác.</Banner>
      ) : null}
      <Field label="Họ tên">
        <Input
          name="fullName"
          aria-label="Họ tên"
          value={fullName}
          onChange={(event) => setFullName(event.target.value)}
          required
        />
      </Field>
      <Field label="Ngày sinh">
        <Input
          type="date"
          aria-label="Ngày sinh"
          value={dateOfBirth}
          onChange={(event) => setDateOfBirth(event.target.value)}
          required={!editing || Boolean(initial?.dateOfBirth)}
        />
      </Field>
      <Field label="Giới tính">
        <select
          aria-label="Giới tính"
          className={fieldClass}
          value={gender}
          onChange={(event) => setGender(event.target.value as typeof gender)}
          required={!editing || Boolean(initial?.gender)}
        >
          <option value="">Chưa bổ sung</option>
          <option value="MALE">Nam</option>
          <option value="FEMALE">Nữ</option>
        </select>
      </Field>
      <Field label="Tỉnh">
        <select
          aria-label="Tỉnh"
          className={fieldClass}
          value={provinceCode}
          onChange={(event) => {
            setProvinceCode(event.target.value)
            setDistrictCode('')
          }}
          required={!editing || Boolean(initial?.hometownDistrictCode)}
        >
          <option value="">Chọn tỉnh</option>
          {catalogs.provinces.map((row) => (
            <option key={row.code} value={row.code}>
              {row.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Huyện">
        <select
          aria-label="Huyện"
          className={fieldClass}
          value={districtCode}
          onChange={(event) => setDistrictCode(event.target.value)}
          required={!editing || Boolean(provinceCode) || Boolean(initial?.hometownDistrictCode)}
        >
          <option value="">Chọn huyện</option>
          {catalogs.districts
            .filter((row) => row.provinceCode === provinceCode)
            .map((row) => (
              <option key={row.code} value={row.code}>
                {row.name}
                {row.isRemote ? ' · Vùng sâu, vùng xa' : ''}
              </option>
            ))}
        </select>
      </Field>
      <Field label="Khoa">
        <select
          aria-label="Khoa"
          className={fieldClass}
          value={facultyCode}
          onChange={(event) => {
            setFacultyCode(event.target.value)
            setMajorCode('')
          }}
          required={!editing || Boolean(initial?.majorCode)}
        >
          <option value="">Chọn khoa</option>
          {catalogs.faculties.map((row) => (
            <option key={row.code} value={row.code}>
              {row.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Ngành">
        <select
          aria-label="Ngành"
          className={fieldClass}
          value={majorCode}
          onChange={(event) => setMajorCode(event.target.value)}
          required={!editing || Boolean(facultyCode) || Boolean(initial?.majorCode)}
        >
          <option value="">Chọn ngành</option>
          {catalogs.majors
            .filter((row) => row.facultyCode === facultyCode)
            .map((row) => (
              <option key={row.code} value={row.code}>
                {row.name}
              </option>
            ))}
        </select>
      </Field>
      <Field label="Email">
        <Input
          name="email"
          type="email"
          aria-label="Email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
      </Field>
      <Field label="Khoá tuyển sinh">
        <select
          name="cohortId"
          aria-label="Khoá tuyển sinh"
          className={fieldClass}
          value={cohortId}
          onChange={(event) => setCohortId(event.target.value)}
          required
        >
          <option value="">Chọn khoá</option>
          {catalogs.cohorts.map((cohort) => (
            <option key={cohort.id} value={cohort.id}>
              {cohort.code} · {cohort.admissionYear}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Hệ đào tạo">
        <select
          name="trainingSystemId"
          aria-label="Hệ đào tạo"
          className={fieldClass}
          value={systemId}
          onChange={(event) => setSystemId(event.target.value)}
          required
        >
          <option value="">Chọn hệ đào tạo</option>
          {catalogs.trainingSystems.map((system) => (
            <option key={system.id} value={system.id}>
              {system.code} · {system.name}
            </option>
          ))}
        </select>
      </Field>
      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-medium text-ink">Đối tượng ưu tiên</legend>
        <div className="grid gap-2">
          {catalogs.priorityGroups.map((group) => (
            <label key={group.id} className="flex min-h-11 items-center gap-3 text-sm text-ink">
              <input
                type="checkbox"
                className="size-5 accent-brand-600"
                checked={groupIds.includes(group.id)}
                onChange={() => toggle(group.id)}
              />
              {group.name} · {group.discountRate}%
            </label>
          ))}
        </div>
        {applied ? (
          <p className="rounded-sm bg-brand-50 px-3 py-2 text-sm text-brand-800">
            Đang áp dụng: {applied.name} ({applied.discountRate}%)
          </p>
        ) : null}
      </fieldset>
      <div className="sticky -bottom-4 -mx-4 mt-auto -mb-4 flex justify-end gap-2 border-t border-line bg-surface p-4 max-md:*:flex-1 md:-bottom-6 md:-mx-6 md:-mb-6 md:px-6 md:py-3">
        <Button type="button" variant="secondary" onClick={onCancel}>
          Huỷ
        </Button>
        <Button type="submit" loading={busy} disabled={duplicate}>
          Lưu
        </Button>
      </div>
    </form>
  )
}

export function Drawer({
  title,
  onClose,
  children,
}: {
  title: string
  onClose: () => void
  children: ReactNode
}) {
  return (
    <Modal label={title} title={title} placement="right" onClose={onClose}>
      {children}
    </Modal>
  )
}

export function OneTimeSecretDialog({
  password,
  onClose,
}: {
  password: string
  onClose: () => void
}) {
  const [saved, setSaved] = useState(false)
  return (
    // No onClose: the password is shown once, so Escape must not throw it away.
    <Modal
      label="Mật khẩu ban đầu"
      title="Mật khẩu ban đầu"
      footer={
        <Button type="button" disabled={!saved} onClick={onClose}>
          Đóng
        </Button>
      }
    >
      <div className="space-y-4">
        <Banner tone="warning">
          Mật khẩu này chỉ hiện một lần. Đóng hộp thoại là không xem lại được; dùng “Đặt lại mật
          khẩu” nếu cần mật khẩu mới.
        </Banner>
        <div className="flex gap-2">
          <input
            aria-label="Mật khẩu ban đầu"
            readOnly
            value={password}
            className="h-11 w-full min-w-0 rounded-sm border border-neutral-200 bg-neutral-50 px-3 font-mono text-base text-ink"
          />
          <Button
            type="button"
            variant="secondary"
            onClick={() => void navigator.clipboard?.writeText(password)}
          >
            <Copy size={16} /> Sao chép
          </Button>
        </div>
        <label className="flex min-h-11 items-center gap-3 text-sm text-ink">
          <input
            type="checkbox"
            className="size-5 accent-brand-600"
            checked={saved}
            onChange={(event) => setSaved(event.target.checked)}
          />
          Tôi đã lưu
        </label>
      </div>
    </Modal>
  )
}

/** A.3.5 BeforeAfter: the five tuition figures the officer compares before confirming HP-12. */
export function BeforeAfter({ term }: { term: TuitionPreviewTerm }) {
  return (
    <div className="overflow-x-auto rounded-sm border border-line">
      <table className="data-table w-full text-left text-sm md:min-w-[420px]">
        <thead className="bg-neutral-50 text-xs text-muted">
          <tr>
            <th className="p-2">Khoản mục</th>
            <th className="p-2 text-right">Trước</th>
            <th className="p-2 text-right">Sau</th>
          </tr>
        </thead>
        <tbody>
          {beforeAfterRows(term).map((row) => (
            <tr key={row.key} className="border-t border-line">
              <td data-cell="title" className="p-2 text-ink">
                {row.label}
              </td>
              <td data-label="Trước" className="p-2 text-right text-muted tabular-nums">
                {formatMoney(row.before)}
              </td>
              <td data-label="Sau" className="p-2 text-right tabular-nums">
                <span
                  className={
                    row.delta > 0
                      ? 'text-danger-700'
                      : row.delta < 0
                        ? 'text-success-700'
                        : 'text-ink'
                  }
                >
                  {formatMoney(row.after)}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function NoticeDialog({
  title,
  message,
  onClose,
}: {
  title: string
  message: ReactNode
  onClose: () => void
}) {
  return (
    <Modal
      label={title}
      title={title}
      onClose={onClose}
      footer={
        <Button type="button" onClick={onClose}>
          Đã hiểu
        </Button>
      }
    >
      <Banner tone="warning">{message}</Banner>
    </Modal>
  )
}

export function ConfirmDialog({
  title,
  message,
  confirmLabel,
  requireCode,
  busy,
  tone = 'danger',
  onConfirm,
  onCancel,
}: {
  title: string
  message: ReactNode
  confirmLabel: string
  requireCode?: string
  busy: boolean
  tone?: 'primary' | 'danger'
  onConfirm: () => void
  onCancel: () => void
}) {
  const [typed, setTyped] = useState('')
  const ready = !requireCode || typed === requireCode
  return (
    <Modal
      label={title}
      title={title}
      onClose={onCancel}
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onCancel}>
            Huỷ
          </Button>
          <Button type="button" variant={tone} disabled={!ready} loading={busy} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="text-sm text-ink">{message}</div>
        {requireCode ? (
          <Field label="Gõ lại MSSV để xác nhận">
            <Input
              aria-label="Gõ lại MSSV để xác nhận"
              className="font-mono"
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              placeholder={requireCode}
            />
          </Field>
        ) : null}
      </div>
    </Modal>
  )
}
