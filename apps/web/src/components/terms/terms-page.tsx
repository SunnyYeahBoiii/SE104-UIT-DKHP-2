'use client'

import { AlertTriangle, Lock, Pencil, Plus, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'

import { ApiError, api } from '@/lib/auth'
import {
  isTemporaryError,
  notifyApiError,
  notifySuccess,
  refreshAfterWrite,
} from '@/lib/notifications'
import { PHASE_LABELS } from '@/lib/registration'
import {
  formatVn,
  isoFromVnInput,
  vnInputValue,
  type CreditLimits,
  type MilestoneField,
  type SlotView,
  type TermView,
  type TermsResponse,
} from '@/lib/terms'
import { TermsSkeleton } from '@/components/skeletons/staff'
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
} from '@/components/ui'
import { TermTimeline } from './term-timeline'

const MILESTONES: { field: MilestoneField; label: string }[] = [
  { field: 'registrationStartAt', label: 'Bắt đầu Đăng ký' },
  { field: 'registrationEndAt', label: 'Kết thúc Đăng ký' },
  { field: 'adjustmentStartAt', label: 'Bắt đầu Điều chỉnh' },
  { field: 'adjustmentEndAt', label: 'Kết thúc Điều chỉnh' },
  { field: 'tuitionDeadline', label: 'Hạn đóng học phí' },
]

type FormScope = 'milestones' | 'limits' | 'slot'

const TYPE_LABELS: Record<string, string> = { FIRST: 'HK1', SECOND: 'HK2', SUMMER: 'HK hè' }

type Preview = {
  ok: boolean
  issues: { code: string; message: string; fields: string[] }[]
  fieldErrors: Record<string, string>
  invalidRanges: { startAt: string; endAt: string }[]
}

type SlotDraft = { id?: number; startAt: string; endAt: string; cohortIds: number[] }

function fieldErrorsFrom(error: unknown): Record<string, string> {
  if (!(error instanceof ApiError)) return {}
  return (error.body.fieldErrors as Record<string, string> | undefined) ?? {}
}

export function TermsPage({ initialCode }: { initialCode?: string }) {
  const [data, setData] = useState<TermsResponse | null>(null)
  const [selectedCode, setSelectedCode] = useState(initialCode ?? '')
  const [draftState, setDraftState] = useState<{
    code: string
    values: Record<MilestoneField, string>
  } | null>(null)
  const [preview, setPreview] = useState<Preview | null>(null)
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<{ scope: FormScope; message: string } | null>(null)
  const [deletingSlot, setDeletingSlot] = useState<SlotView | null>(null)
  const [saving, setSaving] = useState(false)
  const [editLimits, setEditLimits] = useState(false)
  const [limits, setLimits] = useState<CreditLimits | null>(null)
  const [slotDraft, setSlotDraft] = useState<SlotDraft | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)

  const reload = async () => {
    const response = await api<TermsResponse>('/academics/terms')
    setData(response)
    return response
  }

  useEffect(() => {
    void api<TermsResponse>('/academics/terms')
      .then((response) => {
        setData(response)
        if (!initialCode)
          setSelectedCode(
            response.terms.find((term) => term.phase === 'REGISTRATION')?.code ??
              response.terms[0]?.code ??
              '',
          )
      })
      .catch((error: unknown) =>
        setLoadError(error instanceof Error ? error.message : 'Không tải được dữ liệu.'),
      )
  }, [initialCode])

  const term = useMemo(
    () => data?.terms.find((item) => item.code === selectedCode),
    [data, selectedCode],
  )
  // Keep edits keyed by term instead of copying server state in an effect: switching terms simply
  // falls back to that term's saved milestones.
  const draft = draftState?.code === selectedCode ? draftState.values : (term?.milestones ?? null)

  const selectTerm = (code: string) => {
    setSelectedCode(code)
    setDraftState(null)
    setPreview(null)
    setServerErrors({})
    setFormError(null)
    setSlotDraft(null)
  }

  useEffect(() => {
    if (!selectedCode || !draft) return
    let stale = false
    void api<Preview>(`/academics/terms/${selectedCode}/milestones/preview`, {
      method: 'POST',
      body: JSON.stringify(draft),
    })
      .then((result) => {
        if (!stale) setPreview(result)
      })
      .catch(() => undefined)
    return () => {
      stale = true
    }
  }, [selectedCode, draft])

  const grouped = useMemo(() => {
    const years = new Map<number, TermView[]>()
    for (const item of data?.terms ?? []) {
      const list = years.get(item.startYear) ?? []
      list.push(item)
      years.set(item.startYear, list)
    }
    return [...years.entries()]
  }, [data])

  const changeMilestone = (field: MilestoneField, value: string) => {
    if (!draft) return
    setServerErrors({})
    setFormError(null)
    try {
      setDraftState({ code: selectedCode, values: { ...draft, [field]: isoFromVnInput(value) } })
    } catch {
      setServerErrors({ [field]: 'Thời điểm không hợp lệ.' })
    }
  }

  const reportFailure = (
    error: unknown,
    scope: FormScope,
    retry: () => void,
    title: string,
  ): void => {
    const message = notifyApiError(error, retry, title, true)
    setServerErrors(fieldErrorsFrom(error))
    setFormError(message ? { scope, message } : null)
  }

  const saveMilestones = async () => {
    if (!term || !draft) return
    setSaving(true)
    setServerErrors({})
    setFormError(null)
    try {
      await api(`/academics/terms/${term.code}/milestones`, {
        method: 'PATCH',
        body: JSON.stringify(draft),
      })
      notifySuccess(`Đã lưu mốc thời gian học kỳ ${term.code}.`)
      await refreshAfterWrite(async () => {
        await reload()
        setDraftState(null)
      })
    } catch (error) {
      reportFailure(error, 'milestones', () => void saveMilestones(), 'Chưa lưu được mốc thời gian')
    } finally {
      setSaving(false)
    }
  }

  const saveLimits = async () => {
    if (!limits) return
    setSaving(true)
    setServerErrors({})
    setFormError(null)
    try {
      const { appliedTo } = await api<{ appliedTo: string[] }>('/academics/credit-limits', {
        method: 'PUT',
        body: JSON.stringify(limits),
      })
      setEditLimits(false)
      notifySuccess(
        appliedTo.length
          ? `Đã lưu giới hạn tín chỉ, áp dụng cho học kỳ ${appliedTo.join(', ')}.`
          : 'Đã lưu giới hạn tín chỉ. Chưa có học kỳ đang Chuẩn bị để áp dụng.',
      )
      await refreshAfterWrite(reload)
    } catch (error) {
      reportFailure(error, 'limits', () => void saveLimits(), 'Chưa lưu được giới hạn tín chỉ')
    } finally {
      setSaving(false)
    }
  }

  const saveSlot = async () => {
    if (!term || !slotDraft) return
    const editing = Boolean(slotDraft.id)
    setSaving(true)
    setServerErrors({})
    setFormError(null)
    try {
      const body = JSON.stringify({
        startAt: slotDraft.startAt,
        endAt: slotDraft.endAt,
        cohortIds: slotDraft.cohortIds,
      })
      await api(
        slotDraft.id
          ? `/academics/terms/${term.code}/slots/${slotDraft.id}`
          : `/academics/terms/${term.code}/slots`,
        {
          method: slotDraft.id ? 'PATCH' : 'POST',
          body,
        },
      )
      setSlotDraft(null)
      notifySuccess(editing ? 'Đã lưu khung giờ đăng ký.' : 'Đã thêm khung giờ đăng ký.')
      await refreshAfterWrite(reload)
    } catch (error) {
      reportFailure(
        error,
        'slot',
        () => void saveSlot(),
        editing ? 'Chưa lưu được khung giờ' : 'Chưa thêm được khung giờ',
      )
    } finally {
      setSaving(false)
    }
  }

  const deleteSlot = async (slot: SlotView) => {
    if (!term) return
    setSaving(true)
    try {
      await api(`/academics/terms/${term.code}/slots/${slot.id}`, { method: 'DELETE' })
      setDeletingSlot(null)
      notifySuccess(`Đã xoá khung giờ ${slot.name}.`)
      await refreshAfterWrite(reload)
    } catch (error) {
      notifyApiError(error, () => void deleteSlot(slot), `Chưa xoá được khung giờ ${slot.name}`)
      if (!isTemporaryError(error)) setDeletingSlot(null)
    } finally {
      setSaving(false)
    }
  }

  const openSlot = (slot?: SlotView) => {
    setServerErrors({})
    setFormError(null)
    setSlotDraft(
      slot
        ? {
            id: slot.id,
            startAt: isoFromVnInput(vnInputValue(slot.startAt)),
            endAt: isoFromVnInput(vnInputValue(slot.endAt)),
            cohortIds: [...slot.cohortIds],
          }
        : {
            startAt: isoFromVnInput(
              vnInputValue(term?.milestones.registrationStartAt ?? new Date().toISOString()),
            ),
            endAt: isoFromVnInput(
              vnInputValue(term?.milestones.registrationEndAt ?? new Date().toISOString()),
            ),
            cohortIds: [],
          },
    )
  }

  const changeSlotTime = (field: 'startAt' | 'endAt', value: string) => {
    if (!slotDraft || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return
    setSlotDraft({ ...slotDraft, [field]: isoFromVnInput(value) })
  }

  if (loadError) return <LoadError>{loadError}</LoadError>
  if (!data) return <TermsSkeleton />
  if (!term || !draft) return <Banner tone="danger">Không tìm thấy học kỳ này.</Banner>

  const errors = { ...(preview?.fieldErrors ?? {}), ...serverErrors }
  const invalidRanges = preview?.invalidRanges ?? []
  const cohortCode = (id: number) =>
    data.cohorts.find((cohort) => cohort.id === id)?.code ?? String(id)

  return (
    <div className="space-y-4 lg:space-y-6">
      <PageHeader
        title="Học kỳ và khung giờ"
        description="Năm học và học kỳ là dữ liệu nền. Giai đoạn chuyển tự động theo mốc thời gian."
        actions={
          <span className="rounded-sm border border-line bg-surface px-3 py-2 text-xs text-muted">
            Bây giờ: {formatVn(data.now)} · giờ Việt Nam
          </span>
        }
      />

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-ink md:text-lg">Giới hạn tín chỉ</h2>
            <p className="text-sm text-muted">
              Tối thiểu {data.creditLimits.minCredits} · tối đa học kỳ chính{' '}
              {data.creditLimits.mainTermMaxCredits} · tối đa hè{' '}
              {data.creditLimits.summerMaxCredits}
            </p>
          </div>
          <Button
            variant="secondary"
            onClick={() => {
              setFormError(null)
              setLimits({ ...data.creditLimits })
              setEditLimits(true)
            }}
          >
            <Pencil size={16} /> Sửa
          </Button>
        </div>
        {editLimits && limits ? (
          <Modal
            label="Sửa giới hạn tín chỉ"
            title="Sửa giới hạn tín chỉ"
            onClose={() => setEditLimits(false)}
            footer={
              <>
                <Button variant="secondary" onClick={() => setEditLimits(false)}>
                  Huỷ
                </Button>
                <Button onClick={() => void saveLimits()} loading={saving}>
                  Lưu
                </Button>
              </>
            }
          >
            <div className="space-y-4">
              {formError?.scope === 'limits' ? (
                <Banner tone="danger">{formError.message}</Banner>
              ) : null}
              <p className="text-sm text-muted">
                Giá trị mới áp cho các học kỳ đang ở Chuẩn bị:{' '}
                {data.terms
                  .filter((item) => item.phase === 'PREPARATION')
                  .map(
                    (item) => `${TYPE_LABELS[item.type]} ${item.startYear}–${item.startYear + 1}`,
                  )
                  .join(', ') || 'không có'}
                . Học kỳ đã mở đăng ký giữ giá trị cũ.
              </p>
              <div className="grid gap-4">
                <Field label="Tối thiểu học kỳ chính">
                  <Input
                    type="number"
                    aria-label="Tín chỉ tối thiểu"
                    value={limits.minCredits}
                    onChange={(event) =>
                      setLimits({ ...limits, minCredits: Number(event.target.value) })
                    }
                  />
                </Field>
                <Field label="Tối đa học kỳ chính">
                  <Input
                    type="number"
                    aria-label="Tín chỉ tối đa học kỳ chính"
                    value={limits.mainTermMaxCredits}
                    onChange={(event) =>
                      setLimits({ ...limits, mainTermMaxCredits: Number(event.target.value) })
                    }
                  />
                </Field>
                <Field label="Tối đa học kỳ hè">
                  <Input
                    type="number"
                    aria-label="Tín chỉ tối đa học kỳ hè"
                    value={limits.summerMaxCredits}
                    onChange={(event) =>
                      setLimits({ ...limits, summerMaxCredits: Number(event.target.value) })
                    }
                  />
                </Field>
              </div>
            </div>
          </Modal>
        ) : null}
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[16rem_minmax(0,1fr)] lg:gap-6 xl:grid-cols-[18rem_minmax(0,1fr)]">
        <Card className="h-fit min-w-0 lg:sticky lg:top-20">
          <h2 className="mb-3 text-base font-semibold text-ink md:text-lg">Danh sách học kỳ</h2>
          {/* Below desktop the terms are one swipeable strip, so the form stays on the first screen. */}
          <div className="flex gap-4 max-lg:-mx-1 max-lg:overflow-x-auto max-lg:px-1 max-lg:pb-1 lg:flex-col">
            {grouped.map(([year, items]) => (
              <div key={year} className="max-lg:shrink-0">
                <p className="mb-2 text-xs font-semibold text-muted uppercase">
                  {year}–{year + 1}
                </p>
                <ul className="flex gap-2 lg:flex-col lg:gap-1">
                  {items.map((item) => (
                    <li key={item.code}>
                      <button
                        type="button"
                        onClick={() => selectTerm(item.code)}
                        aria-current={item.code === term.code ? 'true' : undefined}
                        className={`flex min-h-11 w-full justify-between gap-x-3 rounded-sm px-3 py-2 text-left text-sm max-lg:flex-col max-lg:border max-lg:border-line lg:items-center ${item.code === term.code ? 'bg-brand-50 font-semibold text-brand-700' : 'text-ink hover:bg-neutral-50'}`}
                      >
                        <span className="font-mono whitespace-nowrap">
                          {item.code} · {TYPE_LABELS[item.type]}
                        </span>
                        <span className="text-xs text-muted">{PHASE_LABELS[item.phase]}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </Card>

        <div className="min-w-0 space-y-4 lg:space-y-6">
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-ink md:text-lg">
                {TYPE_LABELS[term.type]} {term.startYear}–{term.startYear + 1}{' '}
                <span className="font-mono text-muted">{term.code}</span>
              </h2>
              <span className="rounded-sm bg-brand-50 px-2 py-1 text-xs font-semibold text-brand-700">
                {PHASE_LABELS[term.phase]}
              </span>
            </div>
            <p className="mt-1 text-xs text-muted">
              Giới hạn tín chỉ của học kỳ: {term.minCredits} / {term.maxCredits} (chỉ đọc).
            </p>

            <div className="mt-4 grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
              {MILESTONES.map(({ field, label }) => {
                const locked = !term.editable[field]
                const tip = locked
                  ? field.endsWith('StartAt') &&
                    !term.editable[field.replace('StartAt', 'EndAt') as MilestoneField]
                    ? 'Khoảng đã kết thúc, không sửa được.'
                    : 'Đã bắt đầu, chỉ sửa được ngày kết thúc.'
                  : null
                return (
                  <Field key={field} label={label}>
                    <div className="relative">
                      <Input
                        type="datetime-local"
                        aria-label={label}
                        value={vnInputValue(draft[field])}
                        disabled={locked}
                        onChange={(event) => changeMilestone(field, event.target.value)}
                        className={errors[field] ? 'border-danger-600' : ''}
                      />
                      {tip ? (
                        <span title={tip} className="absolute top-3 right-3 text-danger-600">
                          <Lock size={16} role="img" aria-label={tip} />
                        </span>
                      ) : null}
                    </div>
                    {errors[field] ? (
                      <span role="alert" className="text-xs text-danger-700">
                        {errors[field]}
                      </span>
                    ) : null}
                  </Field>
                )
              })}
            </div>

            {preview?.issues.some((issue) => issue.code === 'TERM_OVERLAP') ? (
              <div className="mt-4">
                <Banner tone="danger">
                  {preview.issues.find((issue) => issue.code === 'TERM_OVERLAP')?.message}
                </Banner>
              </div>
            ) : null}

            {formError?.scope === 'milestones' ? (
              <div className="mt-4">
                <Banner tone="danger">{formError.message}</Banner>
              </div>
            ) : null}

            <div className="mt-4 flex flex-wrap items-center gap-3">
              <Button
                onClick={() => void saveMilestones()}
                disabled={preview?.ok === false}
                loading={saving}
              >
                Lưu mốc thời gian
              </Button>
              <span className="text-xs text-muted">Giá trị mới không được ở quá khứ.</span>
            </div>

            <div className="mt-6 border-t border-line pt-4">
              <TermTimeline
                now={data.now}
                milestones={draft}
                editable={term.editable}
                slots={term.slots}
                invalidRanges={invalidRanges}
              />
            </div>
          </Card>

          <Card>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-ink md:text-lg">Khung giờ đăng ký</h2>
                <p className="text-xs text-muted">
                  Giai đoạn Điều chỉnh mở cho mọi khoá; khung giờ chỉ chia trong Đăng ký.
                </p>
              </div>
              <Button variant="secondary" onClick={() => openSlot()}>
                <Plus size={16} /> Thêm khung giờ
              </Button>
            </div>

            {term.cohortsWithoutSlots.length > 0 ? (
              <div className="mt-3">
                <Banner tone="warning">
                  <span className="inline-flex items-center gap-2">
                    <AlertTriangle size={16} /> Khoá chưa có khung giờ:{' '}
                    {term.cohortsWithoutSlots.map(cohortCode).join(', ')}.
                  </span>
                </Banner>
              </div>
            ) : null}

            <div className="mt-4 overflow-x-auto">
              <table className="data-table w-full text-sm">
                <thead className="text-left text-xs text-muted">
                  <tr>
                    <th className="py-2">Khoá</th>
                    <th>Thời gian (giờ VN)</th>
                    <th>Trạng thái</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {term.slots.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-4 text-center text-muted">
                        Chưa có khung giờ nào.
                      </td>
                    </tr>
                  ) : (
                    term.slots.map((slot) => (
                      <tr key={slot.id} className="border-t border-line">
                        <td data-cell="title" className="py-2 font-medium">
                          {slot.cohortIds.map(cohortCode).join(', ')}
                        </td>
                        <td data-label="Thời gian (giờ VN)" className="tabular py-2">
                          {formatVn(slot.startAt)} – {formatVn(slot.endAt)}
                        </td>
                        <td data-label="Trạng thái" className="py-2 text-xs text-muted">
                          {slot.state === 'UPCOMING'
                            ? 'Chưa bắt đầu'
                            : slot.state === 'ONGOING'
                              ? 'Đang diễn ra'
                              : 'Đã kết thúc'}
                        </td>
                        <td data-cell="actions" className="py-2 text-right">
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              aria-label={`Sửa khung ${slot.name}`}
                              disabled={slot.state === 'PAST'}
                              onClick={() => openSlot(slot)}
                              className="flex size-11 items-center justify-center rounded-sm text-brand-700 hover:bg-brand-50 disabled:opacity-40"
                            >
                              <Pencil size={16} />
                            </button>
                            <button
                              type="button"
                              aria-label={`Xoá khung ${slot.name}`}
                              disabled={!slot.canDelete}
                              onClick={() => setDeletingSlot(slot)}
                              className="flex size-11 items-center justify-center rounded-sm text-danger-600 hover:bg-danger-50 disabled:opacity-40"
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {slotDraft ? (
              <Modal
                label="Khung giờ đăng ký"
                title={slotDraft.id ? 'Sửa khung giờ đăng ký' : 'Thêm khung giờ đăng ký'}
                onClose={() => setSlotDraft(null)}
                footer={
                  <>
                    <Button variant="secondary" onClick={() => setSlotDraft(null)}>
                      Huỷ
                    </Button>
                    <Button onClick={() => void saveSlot()} loading={saving}>
                      Lưu khung giờ
                    </Button>
                  </>
                }
              >
                <div className="space-y-4">
                  {formError?.scope === 'slot' ? (
                    <Banner tone="danger">{formError.message}</Banner>
                  ) : null}
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Bắt đầu (giờ VN)">
                      <Input
                        type="datetime-local"
                        aria-label="Bắt đầu khung giờ"
                        value={vnInputValue(slotDraft.startAt)}
                        onChange={(event) => changeSlotTime('startAt', event.target.value)}
                      />
                    </Field>
                    <Field label="Kết thúc (giờ VN)">
                      <Input
                        type="datetime-local"
                        aria-label="Kết thúc khung giờ"
                        value={vnInputValue(slotDraft.endAt)}
                        onChange={(event) => changeSlotTime('endAt', event.target.value)}
                      />
                    </Field>
                  </div>
                  {errors.cohortIds || errors.startAt || errors.endAt ? (
                    <p role="alert" className="text-xs text-danger-700">
                      {errors.cohortIds ?? errors.startAt ?? errors.endAt}
                    </p>
                  ) : null}
                  <fieldset className="space-y-2">
                    <legend className="text-sm font-medium text-ink">Khoá tuyển sinh</legend>
                    <div className="flex flex-wrap gap-x-5">
                      {data.cohorts.map((cohort) => (
                        <label
                          key={cohort.id}
                          className="flex min-h-11 items-center gap-2 text-sm text-ink"
                        >
                          <input
                            className="size-5"
                            type="checkbox"
                            aria-label={`Khoá ${cohort.code}`}
                            checked={slotDraft.cohortIds.includes(cohort.id)}
                            onChange={(event) =>
                              setSlotDraft({
                                ...slotDraft,
                                cohortIds: event.target.checked
                                  ? [...slotDraft.cohortIds, cohort.id]
                                  : slotDraft.cohortIds.filter((id) => id !== cohort.id),
                              })
                            }
                          />
                          {cohort.code}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                </div>
              </Modal>
            ) : null}

            {deletingSlot ? (
              <ConfirmDialog
                title="Xoá khung giờ"
                message={`Xoá khung giờ ${deletingSlot.name} (${deletingSlot.cohortIds.map(cohortCode).join(', ')}) khỏi học kỳ ${term.code}?`}
                confirmLabel="Xoá khung giờ"
                busy={saving}
                onConfirm={() => void deleteSlot(deletingSlot)}
                onCancel={() => setDeletingSlot(null)}
              />
            ) : null}
          </Card>
        </div>
      </div>
    </div>
  )
}
