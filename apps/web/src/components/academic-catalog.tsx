'use client'

import { LockKeyhole, Pencil, Plus, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'

import { CustomDropdown } from '@/components/dropdown'
import { SkeletonRows } from '@/components/skeletons/primitives'
import { COHORT_COLUMNS, GROUP_COLUMNS } from '@/components/skeletons/staff'
import { api } from '@/lib/auth'
import { isTemporaryError, notifyApiError, notifySuccess } from '@/lib/notifications'
import { PHASE_LABELS } from '@/lib/registration'
import { formatVn } from '@/lib/terms'
import {
  Banner,
  Button,
  Card,
  ConfirmDialog,
  Field,
  Input,
  LoadError,
  Modal,
  PageHeader,
  tabClass,
  tabListClass,
} from './ui'

type PriorityGroup = {
  id: number
  code: string
  name: string
  discountRate: number
  studentCount: number
}

type Cohort = {
  id: number
  code: string
  admissionYear: number
  studentCount: number
  feeScheduleCount: number
  registrationSlotCount: number
}

type Term = {
  code: string
  phase: string
  registrationStartAt: string
  priorityGroupsLockedAt: string | null
}

type Catalog = {
  /** The term that `priorityGroups` belongs to. Cohorts are shared by every term. */
  term: Term | null
  terms: Term[]
  priorityGroups: PriorityGroup[]
  cohorts: Cohort[]
}
type Tab = 'groups' | 'cohorts'
type Drawer = { kind: 'priorityGroup'; id?: number } | { kind: 'cohort'; id?: number } | null

type FormState = {
  code: string
  name: string
  discountRate: string
  admissionYear: string
}

const EMPTY_FORM: FormState = {
  code: '',
  name: '',
  discountRate: '',
  admissionYear: '',
}

const TH = 'px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-muted'
const TD = 'px-4 py-3 text-sm text-ink'

export function AcademicCatalog() {
  const [tab, setTab] = useState<Tab>('groups')
  // Empty until staff pick a term: the API then answers with the next term to open.
  const [selectedTerm, setSelectedTerm] = useState('')
  const [catalog, setCatalog] = useState<Catalog | null>(null)
  const [reload, setReload] = useState(0)
  const [error, setError] = useState('')
  const [drawer, setDrawer] = useState<Drawer>(null)
  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const [formError, setFormError] = useState('')
  const [removing, setRemoving] = useState<PriorityGroup | null>(null)
  const [locking, setLocking] = useState<Term | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    const search = selectedTerm ? `?termCode=${encodeURIComponent(selectedTerm)}` : ''
    void api<Catalog>(`/academic-catalog${search}`, { signal: controller.signal })
      .then((result) => {
        if (controller.signal.aborted) return
        setCatalog(result)
        setError('')
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return
        setError(cause instanceof Error ? cause.message : 'Không tải được danh mục.')
      })
    return () => controller.abort()
  }, [selectedTerm, reload])

  const refresh = () => setReload((version) => version + 1)
  const termCode = selectedTerm || catalog?.term?.code || ''
  // While another term loads, the table of the previous one must not show under the new name.
  const shown = catalog && (catalog.term?.code ?? '') === termCode ? catalog : null
  const term = shown?.term ?? null
  const groupsPath = `/academic-catalog/terms/${encodeURIComponent(termCode)}/priority-groups`

  const openGroup = (group?: PriorityGroup) => {
    setForm(
      group
        ? {
            code: group.code,
            name: group.name,
            discountRate: String(group.discountRate),
            admissionYear: '',
          }
        : EMPTY_FORM,
    )
    setFormError('')
    setDrawer({ kind: 'priorityGroup', id: group?.id })
  }

  const openCohort = (cohort?: Cohort) => {
    setForm(
      cohort
        ? {
            code: cohort.code,
            name: '',
            discountRate: '',
            admissionYear: String(cohort.admissionYear),
          }
        : EMPTY_FORM,
    )
    setFormError('')
    setDrawer({ kind: 'cohort', id: cohort?.id })
  }

  const save = async () => {
    if (!drawer) return
    const isGroup = drawer.kind === 'priorityGroup'
    const code = form.code.trim()
    const rate = Number(form.discountRate)
    const year = Number(form.admissionYear)
    if (!code || (isGroup && !form.name.trim())) {
      setFormError('Mã và tên không được để trống.')
      return
    }
    if (isGroup && (!Number.isInteger(rate) || rate < 0 || rate > 100)) {
      setFormError('Tỉ lệ giảm phải là số nguyên từ 0 đến 100.')
      return
    }
    if (!isGroup && !Number.isInteger(year)) {
      setFormError('Năm nhập học phải là số nguyên.')
      return
    }

    const body = isGroup
      ? { ...(drawer.id ? {} : { code }), name: form.name.trim(), discountRate: rate }
      : { code, admissionYear: year }
    const path = isGroup ? groupsPath : '/academic-catalog/cohorts'
    const subject = isGroup ? `đối tượng ${code} trong kỳ ${termCode}` : `khoá ${code}`
    setSaving(true)
    setFormError('')
    try {
      await api(`${path}${drawer.id ? `/${drawer.id}` : ''}`, {
        method: drawer.id ? 'PATCH' : 'POST',
        body: JSON.stringify(body),
      })
      setDrawer(null)
      notifySuccess(`${drawer.id ? 'Đã lưu' : 'Đã thêm'} ${subject}.`)
      refresh()
    } catch (cause) {
      setFormError(
        notifyApiError(
          cause,
          () => void save(),
          `Chưa ${drawer.id ? 'lưu' : 'thêm'} được ${subject}`,
          true,
        ),
      )
    } finally {
      setSaving(false)
    }
  }

  const remove = async (group: PriorityGroup) => {
    setSaving(true)
    try {
      await api(`${groupsPath}/${group.id}`, { method: 'DELETE' })
      setRemoving(null)
      notifySuccess(`Đã xoá đối tượng ${group.name} khỏi kỳ ${termCode}.`)
      refresh()
    } catch (cause) {
      notifyApiError(cause, () => void remove(group), `Chưa xoá được đối tượng ${group.name}`)
      if (!isTemporaryError(cause)) setRemoving(null)
    } finally {
      setSaving(false)
    }
  }

  const lock = async (target: Term) => {
    setSaving(true)
    try {
      await api(`${groupsPath}/lock`, { method: 'PUT' })
      setLocking(null)
      notifySuccess(`Đã chốt đối tượng ưu tiên học kỳ ${target.code}.`)
      refresh()
    } catch (cause) {
      notifyApiError(
        cause,
        () => void lock(target),
        `Chưa chốt được đối tượng ưu tiên học kỳ ${target.code}`,
      )
      if (!isTemporaryError(cause)) setLocking(null)
    } finally {
      setSaving(false)
    }
  }

  // HS-02/ADR-0038: each term has its own table, so only the selected term decides what is locked.
  const lockReason = !term
    ? ''
    : term.priorityGroupsLockedAt
      ? `Đã chốt đối tượng ưu tiên học kỳ ${term.code} lúc ${formatVn(term.priorityGroupsLockedAt)}.`
      : term.phase !== 'PREPARATION'
        ? `Học kỳ ${term.code} đã qua giai đoạn chuẩn bị.`
        : ''
  const waitingTerm = term && !lockReason ? term : null
  const groupDeletionReason = (group: PriorityGroup) =>
    lockReason ||
    (group.studentCount > 0
      ? `Đang có ${group.studentCount} sinh viên thuộc đối tượng này. Muốn ngừng giảm, đặt tỉ lệ giảm là 0%.`
      : '')

  return (
    <div className="space-y-4 lg:space-y-6">
      <PageHeader
        title="Đối tượng ưu tiên và khoá"
        description="Đối tượng ưu tiên lưu theo kỳ, khoá tuyển sinh dùng chung."
        actions={
          <>
            {tab === 'groups' ? (
              <div className="flex w-full items-center gap-3 md:w-auto">
                <label className="shrink-0 text-sm font-medium text-ink" htmlFor="groups-term">
                  Học kỳ
                </label>
                <CustomDropdown
                  id="groups-term"
                  value={termCode}
                  onValueChange={(value) => {
                    setSelectedTerm(value)
                    setError('')
                  }}
                >
                  {catalog?.terms.length ? null : (
                    <option value="">
                      {error ? 'Chưa tải được' : catalog ? 'Chưa có học kỳ' : 'Đang tải…'}
                    </option>
                  )}
                  {catalog?.terms.map((item) => (
                    <option key={item.code} value={item.code}>
                      {item.code} · {PHASE_LABELS[item.phase]}
                    </option>
                  ))}
                </CustomDropdown>
              </div>
            ) : null}
            {tab === 'groups' && waitingTerm ? (
              <Button variant="secondary" onClick={() => setLocking(waitingTerm)}>
                <LockKeyhole size={18} /> Chốt đối tượng ưu tiên
              </Button>
            ) : null}
            <Button
              disabled={tab === 'groups' && !waitingTerm}
              title={tab === 'groups' && lockReason ? lockReason : undefined}
              onClick={() => {
                if (tab === 'groups') openGroup()
                else openCohort()
              }}
            >
              <Plus size={18} /> {tab === 'groups' ? 'Thêm đối tượng' : 'Thêm khoá'}
            </Button>
          </>
        }
      />

      {error ? <LoadError onRetry={refresh}>{error}</LoadError> : null}

      {tab === 'groups' && lockReason ? (
        <Banner tone="info">
          <span data-testid="priority-groups-locked">{lockReason} Bảng của kỳ này chỉ để xem.</span>
        </Banner>
      ) : null}
      {tab === 'groups' && waitingTerm ? (
        <Banner tone="warning">
          Kỳ {waitingTerm.code} chờ chốt đối tượng ưu tiên để mở đăng ký. Mốc đăng ký là{' '}
          {formatVn(waitingTerm.registrationStartAt)}.
        </Banner>
      ) : null}

      <Card flush>
        <div role="tablist" aria-label="Danh mục" className={`${tabListClass} md:px-2`}>
          {(
            [
              ['groups', 'Đối tượng ưu tiên'],
              ['cohorts', 'Khoá tuyển sinh'],
            ] as [Tab, string][]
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

        <div role="tabpanel" className="overflow-x-auto">
          {tab === 'groups' ? (
            <table className="data-table w-full md:min-w-[680px]">
              <thead>
                <tr>
                  <th className={TH}>Tên đối tượng</th>
                  <th className={TH}>Tỉ lệ giảm</th>
                  <th className={TH}>Số sinh viên đang thuộc</th>
                  <th className={TH}>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {!shown && !error ? (
                  <SkeletonRows columns={GROUP_COLUMNS} rows={6} cellClass={TD} />
                ) : null}
                {shown?.priorityGroups.map((group) => {
                  const reason = groupDeletionReason(group)
                  return (
                    <tr key={group.id} className="border-t border-line">
                      <td data-cell="title" className={TD}>
                        <span className="font-medium">{group.name}</span>
                        <span className="ml-2 text-xs text-muted">{group.code}</span>
                      </td>
                      <td data-label="Tỉ lệ giảm" className={TD}>
                        {group.discountRate}%
                      </td>
                      <td data-label="Số sinh viên đang thuộc" className={TD}>
                        {group.studentCount}
                      </td>
                      <td data-cell="actions" className={TD}>
                        <div className="flex gap-1">
                          <Button
                            variant="ghost"
                            aria-label={`Sửa ${group.name}`}
                            title={lockReason || undefined}
                            disabled={Boolean(lockReason)}
                            onClick={() => openGroup(group)}
                          >
                            <Pencil size={16} /> Sửa
                          </Button>
                          <Button
                            variant="ghost"
                            aria-label={`Xoá ${group.name}`}
                            title={reason || 'Xoá đối tượng'}
                            disabled={Boolean(reason)}
                            onClick={() => setRemoving(group)}
                          >
                            <Trash2 size={16} /> Xoá
                          </Button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          ) : (
            <table className="data-table w-full md:min-w-[680px]">
              <thead>
                <tr>
                  <th className={TH}>Tên khoá</th>
                  <th className={TH}>Năm nhập học</th>
                  <th className={TH}>Số sinh viên</th>
                  <th className={TH}>Số bảng phí</th>
                  <th className={TH}>Số khung giờ</th>
                  <th className={TH}>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {!catalog && !error ? (
                  <SkeletonRows columns={COHORT_COLUMNS} rows={5} cellClass={TD} />
                ) : null}
                {catalog?.cohorts.map((cohort) => {
                  return (
                    <tr key={cohort.id} className="border-t border-line">
                      <td data-cell="title" className={TD}>
                        <span className="font-medium">{cohort.code}</span>
                      </td>
                      <td data-label="Năm nhập học" className={TD}>
                        {cohort.admissionYear}
                      </td>
                      <td data-label="Số sinh viên" className={TD}>
                        {cohort.studentCount}
                      </td>
                      <td data-label="Số bảng phí" className={TD}>
                        {cohort.feeScheduleCount}
                      </td>
                      <td data-label="Số khung giờ" className={TD}>
                        {cohort.registrationSlotCount}
                      </td>
                      <td data-cell="actions" className={TD}>
                        <div className="flex gap-1">
                          <Button
                            variant="ghost"
                            aria-label={`Sửa khoá ${cohort.code}`}
                            onClick={() => openCohort(cohort)}
                          >
                            <Pencil size={16} /> Sửa
                          </Button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </div>
      </Card>

      {drawer ? (
        <Modal
          placement="right"
          label={drawer.kind === 'priorityGroup' ? 'Đối tượng ưu tiên' : 'Khoá tuyển sinh'}
          title={`${drawer.id ? 'Sửa' : 'Thêm'} ${drawer.kind === 'priorityGroup' ? `đối tượng ưu tiên kỳ ${termCode}` : 'khoá tuyển sinh'}`}
          onClose={() => setDrawer(null)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setDrawer(null)}>
                Huỷ
              </Button>
              <Button loading={saving} onClick={() => void save()}>
                Lưu
              </Button>
            </>
          }
        >
          <div className="space-y-5">
            {formError ? <Banner tone="danger">{formError}</Banner> : null}
            <Field
              label={drawer.kind === 'priorityGroup' ? 'Mã đối tượng' : 'Mã khoá'}
              hint={
                drawer.kind === 'priorityGroup'
                  ? drawer.id
                    ? 'Không sửa được sau khi tạo.'
                    : 'Dùng chung cho mọi học kỳ. Không sửa được sau khi tạo.'
                  : undefined
              }
            >
              <Input
                aria-label="Mã"
                value={form.code}
                disabled={drawer.kind === 'priorityGroup' && Boolean(drawer.id)}
                onChange={(event) => setForm({ ...form, code: event.target.value })}
              />
            </Field>

            {drawer.kind === 'priorityGroup' ? (
              <>
                <Field label="Tên đối tượng">
                  <Input
                    aria-label="Tên đối tượng"
                    value={form.name}
                    onChange={(event) => setForm({ ...form, name: event.target.value })}
                  />
                </Field>
                <Field
                  label="Tỉ lệ giảm (%)"
                  hint={`Số nguyên từ 0 đến 100. Chỉ áp cho học phí kỳ ${termCode}.`}
                >
                  <Input
                    aria-label="Tỉ lệ giảm"
                    type="number"
                    min={0}
                    max={100}
                    step={1}
                    value={form.discountRate}
                    onChange={(event) => setForm({ ...form, discountRate: event.target.value })}
                  />
                </Field>
              </>
            ) : (
              <Field label="Năm nhập học">
                <Input
                  aria-label="Năm nhập học"
                  type="number"
                  step={1}
                  value={form.admissionYear}
                  onChange={(event) => setForm({ ...form, admissionYear: event.target.value })}
                />
              </Field>
            )}
          </div>
        </Modal>
      ) : null}

      {locking ? (
        <ConfirmDialog
          title={`Chốt đối tượng ưu tiên kỳ ${locking.code}`}
          message={`Sau khi chốt, không thêm, sửa, xoá được đối tượng nào của kỳ ${locking.code}. Không thể bỏ chốt. Các kỳ khác không bị ảnh hưởng.`}
          confirmLabel="Xác nhận chốt"
          tone="primary"
          busy={saving}
          onConfirm={() => void lock(locking)}
          onCancel={() => setLocking(null)}
        />
      ) : null}

      {removing ? (
        <ConfirmDialog
          title="Xoá đối tượng ưu tiên"
          message={`Xoá đối tượng ${removing.name} (${removing.code}) khỏi bảng của kỳ ${termCode}?`}
          confirmLabel="Xoá đối tượng"
          busy={saving}
          onConfirm={() => void remove(removing)}
          onCancel={() => setRemoving(null)}
        />
      ) : null}
    </div>
  )
}
