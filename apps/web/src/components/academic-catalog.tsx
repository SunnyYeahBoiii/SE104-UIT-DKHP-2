'use client'

import { AlertTriangle, Pencil, Plus, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'

import { SkeletonRows } from '@/components/skeletons/primitives'
import { COHORT_COLUMNS, GROUP_COLUMNS } from '@/components/skeletons/staff'
import { api } from '@/lib/auth'
import { isTemporaryError, notifyApiError, notifySuccess } from '@/lib/notifications'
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
  priority: number
  studentCount: number
  duplicatePriority: boolean
}

type Cohort = {
  id: number
  code: string
  admissionYear: number
  studentCount: number
  feeScheduleCount: number
  registrationSlotCount: number
}

type Catalog = { priorityGroups: PriorityGroup[]; cohorts: Cohort[] }
type Tab = 'groups' | 'cohorts'
type Drawer = { kind: 'priorityGroup'; id?: number } | { kind: 'cohort'; id?: number } | null

type FormState = {
  code: string
  name: string
  discountRate: string
  priority: string
  admissionYear: string
}

const EMPTY_FORM: FormState = {
  code: '',
  name: '',
  discountRate: '',
  priority: '',
  admissionYear: '',
}

const TH = 'px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-muted'
const TD = 'px-4 py-3 text-sm text-ink'

export function AcademicCatalog() {
  const [tab, setTab] = useState<Tab>('groups')
  const [catalog, setCatalog] = useState<Catalog>({ priorityGroups: [], cohorts: [] })
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [drawer, setDrawer] = useState<Drawer>(null)
  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const [formError, setFormError] = useState('')
  const [removing, setRemoving] = useState<PriorityGroup | null>(null)
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    try {
      setCatalog(await api<Catalog>('/academic-catalog'))
      setError('')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không tải được danh mục.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void Promise.resolve().then(load)
  }, [load])

  const openGroup = (group?: PriorityGroup) => {
    setForm(
      group
        ? {
            code: group.code,
            name: group.name,
            discountRate: String(group.discountRate),
            priority: String(group.priority),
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
            priority: '',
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
    const priority = Number(form.priority)
    const year = Number(form.admissionYear)
    if (!code || (isGroup && !form.name.trim())) {
      setFormError('Mã và tên không được để trống.')
      return
    }
    if (
      isGroup &&
      (!Number.isInteger(rate) || rate < 0 || rate > 100 || !Number.isInteger(priority))
    ) {
      setFormError('Tỉ lệ giảm phải là số nguyên từ 0 đến 100; độ ưu tiên phải là số nguyên.')
      return
    }
    if (!isGroup && !Number.isInteger(year)) {
      setFormError('Năm nhập học phải là số nguyên.')
      return
    }

    const body = isGroup
      ? { code, name: form.name.trim(), discountRate: rate, priority }
      : { code, admissionYear: year }
    const path = isGroup ? 'priority-groups' : 'cohorts'
    const subject = `${isGroup ? 'đối tượng' : 'khoá'} ${code}`
    setSaving(true)
    setFormError('')
    try {
      await api(`/academic-catalog/${path}${drawer.id ? `/${drawer.id}` : ''}`, {
        method: drawer.id ? 'PATCH' : 'POST',
        body: JSON.stringify(body),
      })
      setDrawer(null)
      notifySuccess(`${drawer.id ? 'Đã lưu' : 'Đã thêm'} ${subject}.`)
      await load()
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
      await api(`/academic-catalog/priority-groups/${group.id}`, { method: 'DELETE' })
      setRemoving(null)
      notifySuccess(`Đã xoá đối tượng ${group.name}.`)
      await load()
    } catch (cause) {
      notifyApiError(cause, () => void remove(group), `Chưa xoá được đối tượng ${group.name}`)
      if (!isTemporaryError(cause)) setRemoving(null)
    } finally {
      setSaving(false)
    }
  }

  const duplicates = catalog.priorityGroups.filter((group) => group.duplicatePriority)
  const groupDeletionReason = (group: PriorityGroup) =>
    group.studentCount > 0 ? `Đang có ${group.studentCount} sinh viên thuộc đối tượng này.` : ''

  return (
    <div className="space-y-4 lg:space-y-6">
      <PageHeader
        title="Đối tượng ưu tiên và khoá"
        description="Phòng Đào tạo quản lý danh mục dùng để tính học phí và mở đăng ký."
        actions={
          <Button
            onClick={() => {
              if (tab === 'groups') openGroup()
              else openCohort()
            }}
          >
            <Plus size={18} /> {tab === 'groups' ? 'Thêm đối tượng' : 'Thêm khoá'}
          </Button>
        }
      />

      {error ? <LoadError onRetry={() => void load()}>{error}</LoadError> : null}

      {duplicates.length > 0 ? (
        <Banner tone="warning">
          <span className="inline-flex items-center gap-2">
            <AlertTriangle size={16} /> Cùng độ ưu tiên:{' '}
            {duplicates.map((group) => group.name).join(', ')}. Chỉ cảnh báo, không chặn lưu.
          </span>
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
                  <th className={TH}>Độ ưu tiên</th>
                  <th className={TH}>Số sinh viên đang thuộc</th>
                  <th className={TH}>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {loading ? <SkeletonRows columns={GROUP_COLUMNS} rows={6} cellClass={TD} /> : null}
                {catalog.priorityGroups.map((group) => {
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
                      <td data-label="Độ ưu tiên" className={TD}>
                        {group.priority}
                        {group.duplicatePriority ? (
                          <span className="ml-2 text-xs text-warning-700">trùng</span>
                        ) : null}
                      </td>
                      <td data-label="Số sinh viên đang thuộc" className={TD}>
                        {group.studentCount}
                      </td>
                      <td data-cell="actions" className={TD}>
                        <div className="flex gap-1">
                          <Button
                            variant="ghost"
                            aria-label={`Sửa ${group.name}`}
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
                {loading ? <SkeletonRows columns={COHORT_COLUMNS} rows={5} cellClass={TD} /> : null}
                {catalog.cohorts.map((cohort) => {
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
          title={`${drawer.id ? 'Sửa' : 'Thêm'} ${drawer.kind === 'priorityGroup' ? 'đối tượng ưu tiên' : 'khoá tuyển sinh'}`}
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
            <Field label={drawer.kind === 'priorityGroup' ? 'Mã đối tượng' : 'Mã khoá'}>
              <Input
                aria-label="Mã"
                value={form.code}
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
                  hint={
                    drawer.id
                      ? 'Không hồi tố. Chỉ áp cho khoản nợ phát sinh sau khi lưu.'
                      : 'Số nguyên từ 0 đến 100.'
                  }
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
                <Field label="Độ ưu tiên" hint="Số nguyên; càng cao càng được áp dụng trước.">
                  <Input
                    aria-label="Độ ưu tiên"
                    type="number"
                    step={1}
                    value={form.priority}
                    onChange={(event) => setForm({ ...form, priority: event.target.value })}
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

      {removing ? (
        <ConfirmDialog
          title="Xoá đối tượng ưu tiên"
          message={`Xoá đối tượng ${removing.name} (${removing.code}) khỏi danh mục?`}
          confirmLabel="Xoá đối tượng"
          busy={saving}
          onConfirm={() => void remove(removing)}
          onCancel={() => setRemoving(null)}
        />
      ) : null}
    </div>
  )
}
