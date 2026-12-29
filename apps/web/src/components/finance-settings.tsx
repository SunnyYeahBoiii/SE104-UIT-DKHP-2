'use client'

import { AlertTriangle, Pencil, Plus } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'

import { FinanceSettingsBody } from '@/components/skeletons/staff'
import { api, ApiError } from '@/lib/auth'
import { isTemporaryError, notifyApiError, notifySuccess } from '@/lib/notifications'
import {
  Banner,
  Button,
  Card,
  ConfirmDialog,
  Field,
  fieldClass,
  Input,
  LoadError,
  Modal,
  PageHeader,
} from './ui'

type CreditRates = { theoryCreditRate: number; practiceCreditRate: number }
type ReceivingAccount = { gateway: string; accountNumber: string; accountName: string }
type FeeSchedule = {
  id: number
  cohortId: number
  cohortCode: string
  admissionYear: number
  trainingSystemId: number
  trainingSystemCode: string
  trainingSystemName: string
  theoryCreditRate: number | null
  practiceCreditRate: number | null
  studentCount: number
  updatedAt: string
}
type MissingFee = {
  cohortId: number
  cohortCode: string
  admissionYear: number
  trainingSystemId: number
  trainingSystemCode: string
  trainingSystemName: string
  studentCount: number
}
type Deadline = {
  phase: string
  feeLockedAt: string | null
  lockedFees: {
    cohortCode: string
    trainingSystemCode: string
    theoryCreditRate: number
    practiceCreditRate: number
  }[]
  waiting: string[]
  canSupplement: boolean
  id: number
  termCode: string
  type: string
  tuitionDeadline: string
}
type History = {
  id: number
  action: string
  entityType: string
  entityId: string | null
  actorName: string | null
  createdAt: string
  before: Record<string, number | string | null> | null
  after: Record<string, number | string | null> | null
}
type Settings = {
  cohorts: { id: number; code: string }[]
  trainingSystems: { id: number; code: string }[]
  defaults: CreditRates
  feeSchedules: FeeSchedule[]
  missingFeeSchedules: MissingFee[]
  receivingAccount: ReceivingAccount
  receivingAccountManaged: boolean
  tuitionDeadlines: Deadline[]
  history: History[]
}
type FeeForm = {
  cohortId: string
  trainingSystemId: string
  theoryCreditRate: string
  practiceCreditRate: string
}
type FormScope = 'rates' | 'account' | 'fee'
type Confirmation = {
  title: string
  message: string
  /** The form the action was sent from; locking fees has none. */
  scope?: FormScope
  success: string
  failure: string
  run: () => Promise<void>
}

const EMPTY_FEE: FeeForm = {
  cohortId: '',
  trainingSystemId: '',
  theoryCreditRate: '',
  practiceCreditRate: '',
}
const TH = 'px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-muted'
const TD = 'px-4 py-3 text-sm text-ink'
const ACTION_LABELS: Record<string, string> = {
  TERM_FEES_LOCK: 'Khóa bảng phí',
  TERM_FEES_SUPPLEMENT: 'Bổ sung giá',
  FEE_SCHEDULE_CREATE: 'Thêm bảng phí',
  FEE_SCHEDULE_UPDATE: 'Sửa bảng phí',
  DEFAULT_CREDIT_RATE_UPDATE: 'Đổi đơn giá mặc định',
  RECEIVING_ACCOUNT_UPDATE: 'Đổi tài khoản nhận',
}
const money = (value: number) => `${new Intl.NumberFormat('vi-VN').format(value)} đ`
const datetime = (value: string) =>
  new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' }).format(
    new Date(value),
  )

export function FinanceSettings() {
  const [settings, setSettings] = useState<Settings | null>(null)
  const [error, setError] = useState('')
  const [formError, setFormError] = useState<{ scope: FormScope; message: string } | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [rates, setRates] = useState({ theoryCreditRate: '', practiceCreditRate: '' })
  const [account, setAccount] = useState<ReceivingAccount>({
    gateway: '',
    accountNumber: '',
    accountName: '',
  })
  const [drawer, setDrawer] = useState<{ id?: number } | null>(null)
  const [fee, setFee] = useState<FeeForm>(EMPTY_FEE)
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null)

  const load = useCallback(async () => {
    try {
      const next = await api<Settings>('/finance/settings')
      setSettings(next)
      setRates({
        theoryCreditRate: String(next.defaults.theoryCreditRate),
        practiceCreditRate: String(next.defaults.practiceCreditRate),
      })
      setAccount(next.receivingAccount)
      setError('')
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'Không tải được thiết lập học phí.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void Promise.resolve().then(load)
  }, [load])

  const run = async (action: Confirmation) => {
    setSaving(true)
    setFormError(null)
    try {
      await action.run()
      setConfirmation(null)
      notifySuccess(action.success)
      await load()
    } catch (cause) {
      const { scope } = action
      const message = notifyApiError(cause, () => void run(action), action.failure, Boolean(scope))
      if (scope && message) setFormError({ scope, message })
      // Keep the question open while the same request can still be sent again.
      if (!isTemporaryError(cause)) setConfirmation(null)
    } finally {
      setSaving(false)
    }
  }

  const openFee = (row?: FeeSchedule) => {
    if (row) {
      setFee({
        cohortId: String(row.cohortId),
        trainingSystemId: String(row.trainingSystemId),
        theoryCreditRate: String(row.theoryCreditRate ?? ''),
        practiceCreditRate: String(row.practiceCreditRate ?? ''),
      })
    } else {
      setFee({
        ...EMPTY_FEE,
        theoryCreditRate: String(settings?.defaults.theoryCreditRate ?? ''),
        practiceCreditRate: String(settings?.defaults.practiceCreditRate ?? ''),
      })
    }
    setFormError(null)
    setDrawer({ id: row?.id })
  }

  const validFee = () => {
    const values = [fee.theoryCreditRate, fee.practiceCreditRate]
    if (!fee.cohortId || !fee.trainingSystemId || values.every((value) => value === ''))
      return 'Chọn khóa, hệ và nhập ít nhất một đơn giá.'
    if (values.some((value) => !Number.isSafeInteger(Number(value)) || Number(value) < 0))
      return 'Tiền phải là số nguyên đồng, không âm.'
    if (values.some((value) => value !== '' && Number(value) <= 0))
      return 'Đơn giá tín chỉ phải lớn hơn 0.'
    return ''
  }

  const feeBody = () => ({
    cohortId: Number(fee.cohortId),
    trainingSystemId: Number(fee.trainingSystemId),
    theoryCreditRate: fee.theoryCreditRate ? Number(fee.theoryCreditRate) : null,
    practiceCreditRate: fee.practiceCreditRate ? Number(fee.practiceCreditRate) : null,
  })

  const askSaveFee = () => {
    const invalid = validFee()
    if (invalid) {
      setFormError({ scope: 'fee', message: invalid })
      return
    }
    setFormError(null)
    const id = drawer?.id
    setConfirmation({
      title: id ? 'Xác nhận sửa bảng phí' : 'Xác nhận thêm bảng phí',
      message: 'Đơn giá mới chỉ áp dụng cho các cặp khóa và hệ chưa chốt giá.',
      scope: 'fee',
      success: id ? 'Đã lưu bảng phí.' : 'Đã thêm bảng phí.',
      failure: id ? 'Chưa lưu được bảng phí' : 'Chưa thêm được bảng phí',
      run: async () => {
        await api(`/finance/fee-schedules${id ? `/${id}` : ''}`, {
          method: id ? 'PATCH' : 'POST',
          body: JSON.stringify(feeBody()),
        })
        setDrawer(null)
      },
    })
  }

  const askSaveRates = () => {
    const theory = Number(rates.theoryCreditRate)
    const practice = Number(rates.practiceCreditRate)
    if (
      !Number.isSafeInteger(theory) ||
      !Number.isSafeInteger(practice) ||
      theory <= 0 ||
      practice <= 0
    ) {
      setFormError({
        scope: 'rates',
        message: 'Đơn giá tín chỉ phải là số nguyên đồng lớn hơn 0.',
      })
      return
    }
    setFormError(null)
    setConfirmation({
      title: 'Xác nhận đổi đơn giá mặc định',
      message: 'Chỉ là giá điền sẵn khi lập bảng phí mới. Bảng phí đã có không đổi theo.',
      scope: 'rates',
      success: 'Đã lưu đơn giá mặc định.',
      failure: 'Chưa lưu được đơn giá mặc định',
      run: async () => {
        await api('/finance/settings/credit-rates', {
          method: 'PATCH',
          body: JSON.stringify({ theoryCreditRate: theory, practiceCreditRate: practice }),
        })
      },
    })
  }

  const askSaveAccount = () => {
    if (
      !account.gateway.trim() ||
      !/^\d+$/.test(account.accountNumber) ||
      !account.accountName.trim()
    ) {
      setFormError({
        scope: 'account',
        message: 'Ngân hàng và chủ tài khoản là bắt buộc; số tài khoản chỉ gồm chữ số.',
      })
      return
    }
    setFormError(null)
    setConfirmation({
      title: 'Xác nhận đổi tài khoản nhận học phí',
      message:
        'QR học phí và kiểm tra webhook dùng tài khoản mới ngay sau khi lưu. Giao dịch vào tài khoản cũ sẽ bị từ chối.',
      scope: 'account',
      success: 'Đã đổi tài khoản nhận học phí.',
      failure: 'Chưa đổi được tài khoản nhận học phí',
      run: async () => {
        await api('/finance/receiving-account', {
          method: 'PATCH',
          body: JSON.stringify(account),
        })
      },
    })
  }

  const missing = settings?.missingFeeSchedules ?? []

  return (
    <div className="space-y-4 lg:space-y-6">
      <PageHeader
        title="Bảng phí và tham số"
        description="Phòng Tài vụ quản lý đơn giá, bảng phí và tài khoản nhận học phí. Mọi thay đổi đều có xác nhận và được ghi vào nhật ký kiểm toán."
      />
      {error ? <LoadError onRetry={() => void load()}>{error}</LoadError> : null}
      {loading ? <FinanceSettingsBody /> : null}
      {!loading && settings ? (
        <>
          <Card className="space-y-4">
            <div>
              <h2 className="text-base font-semibold text-ink md:text-lg">
                Đơn giá tín chỉ mặc định
              </h2>
              <p className="mt-1 text-sm text-muted">
                Chỉ là giá điền sẵn khi lập bảng phí mới. Bảng phí đã có không đổi theo.
              </p>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Đơn giá LT (đồng)">
                <Input
                  aria-label="Đơn giá LT mặc định"
                  type="number"
                  min={1}
                  step={1}
                  value={rates.theoryCreditRate}
                  onChange={(event) => setRates({ ...rates, theoryCreditRate: event.target.value })}
                />
              </Field>
              <Field label="Đơn giá TH (đồng)">
                <Input
                  aria-label="Đơn giá TH mặc định"
                  type="number"
                  min={1}
                  step={1}
                  value={rates.practiceCreditRate}
                  onChange={(event) =>
                    setRates({ ...rates, practiceCreditRate: event.target.value })
                  }
                />
              </Field>
            </div>
            {formError?.scope === 'rates' ? (
              <Banner tone="danger">{formError.message}</Banner>
            ) : null}
            <Button onClick={askSaveRates}>Lưu đơn giá mặc định</Button>
          </Card>

          <Card className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-ink md:text-lg">
                  Bảng phí theo (khoá, hệ)
                </h2>
                <p className="mt-1 text-sm text-muted">
                  Đơn giá mới chỉ áp dụng cho các cặp khóa và hệ chưa chốt giá.
                </p>
              </div>
              <Button onClick={() => openFee()}>
                <Plus size={18} /> Thêm bảng phí
              </Button>
            </div>
            {missing.length ? (
              <Banner tone="danger">
                {missing.map((item) => (
                  <div key={`${item.cohortId}:${item.trainingSystemId}`}>
                    {item.cohortCode} · {item.trainingSystemCode} có {item.studentCount} sinh viên
                    đang thiếu đơn giá. Sinh viên vẫn được đăng ký và chờ bổ sung giá.
                  </div>
                ))}
              </Banner>
            ) : null}
            <div className="overflow-x-auto">
              <table className="data-table w-full md:min-w-[760px]">
                <thead>
                  <tr>
                    <th className={TH}>Khoá</th>
                    <th className={TH}>Hệ đào tạo</th>
                    <th className={TH}>Đơn giá LT</th>
                    <th className={TH}>Đơn giá TH</th>
                    <th className={TH}>Số sinh viên</th>
                    <th className={TH}>Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {settings.feeSchedules.map((row) => (
                    <tr key={row.id} className="border-t border-line">
                      <td data-cell="title" className={TD}>
                        <span className="font-medium">{row.cohortCode}</span>
                      </td>
                      <td data-label="Hệ đào tạo" className={TD}>
                        {row.trainingSystemCode}
                      </td>
                      <td data-label="Đơn giá LT" className={`${TD} tabular whitespace-nowrap`}>
                        {row.theoryCreditRate ? money(row.theoryCreditRate) : 'Chưa có'}
                      </td>
                      <td data-label="Đơn giá TH" className={`${TD} tabular whitespace-nowrap`}>
                        {row.practiceCreditRate ? money(row.practiceCreditRate) : 'Chưa có'}
                      </td>
                      <td data-label="Số sinh viên" className={TD}>
                        {row.studentCount}
                      </td>
                      <td data-cell="actions" className={TD}>
                        <Button
                          variant="ghost"
                          aria-label={`Sửa bảng phí ${row.cohortCode} ${row.trainingSystemCode}`}
                          onClick={() => openFee(row)}
                        >
                          <Pencil size={16} /> Sửa
                        </Button>
                      </td>
                    </tr>
                  ))}
                  {missing
                    .filter(
                      (item) =>
                        !settings.feeSchedules.some(
                          (f) =>
                            item.cohortId === f.cohortId &&
                            item.trainingSystemId === f.trainingSystemId,
                        ),
                    )
                    .map((item) => (
                      <tr
                        key={`missing-${item.cohortId}-${item.trainingSystemId}`}
                        className="border-t border-danger-600/30 bg-danger-50"
                      >
                        <td data-cell="title" className={`${TD} font-medium text-danger-700`}>
                          {item.cohortCode}
                        </td>
                        <td data-label="Hệ đào tạo" className={`${TD} text-danger-700`}>
                          {item.trainingSystemCode}
                        </td>
                        <td className={TD} colSpan={3}>
                          <span className="inline-flex items-center gap-2 text-danger-700">
                            <AlertTriangle size={16} /> Chưa có bảng phí. Sinh viên vẫn được đăng ký
                            và chờ bổ sung giá.
                          </span>
                        </td>
                        <td className={TD} />
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card className="space-y-4">
            <h2 className="text-base font-semibold text-ink md:text-lg">
              Khóa bảng phí theo học kỳ
            </h2>
            <p className="text-sm text-muted">
              Khóa trước khi mở đăng ký. Chỉ các cặp đủ cả hai đơn giá được chốt. Sau đó chỉ có thể
              bổ sung cặp còn thiếu.
            </p>
            {settings.tuitionDeadlines
              .filter((t) => t.phase === 'PREPARATION' || t.feeLockedAt)
              .map((t) => {
                const label = t.feeLockedAt ? 'Bổ sung giá' : 'Khóa bảng phí'
                return (
                  <div key={t.id} className="space-y-2 border-t border-line pt-3 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <strong>
                        Kỳ {t.termCode} ·{' '}
                        {t.feeLockedAt ? 'Đã khóa ' + datetime(t.feeLockedAt) : 'Chưa khóa'}
                      </strong>
                      {(!t.feeLockedAt || t.canSupplement) && (
                        <Button
                          disabled={saving}
                          onClick={() =>
                            setConfirmation({
                              title: label + ' kỳ ' + t.termCode,
                              message:
                                'Xác nhận chốt các cặp đủ giá trong bảng trên? Giá đã khóa sẽ giữ nguyên suốt kỳ. Phiếu đã chốt đang chờ giá sẽ được ghi sổ khi đủ giá.',
                              success: 'Đã khóa bảng phí kỳ ' + t.termCode + '.',
                              failure: 'Chưa khóa được bảng phí kỳ ' + t.termCode,
                              run: async () => {
                                await api('/finance/terms/' + t.id + '/lock-fees', {
                                  method: 'POST',
                                })
                              },
                            })
                          }
                        >
                          {label}
                        </Button>
                      )}
                    </div>
                    {t.waiting.length > 0 && (
                      <p className="text-danger-700">Chờ bảng phí · {t.waiting.join(', ')}</p>
                    )}
                    {t.lockedFees.length > 0 && (
                      <details>
                        <summary className="cursor-pointer text-brand-700">
                          Xem đơn giá đã khóa
                        </summary>
                        {t.lockedFees.map((f) => (
                          <p key={f.cohortCode + ':' + f.trainingSystemCode}>
                            {f.cohortCode} · {f.trainingSystemCode} — LT {money(f.theoryCreditRate)}{' '}
                            · TH {money(f.practiceCreditRate)}
                          </p>
                        ))}
                      </details>
                    )}
                  </div>
                )
              })}
          </Card>
          <Card className="space-y-4">
            <div>
              <h2 className="text-base font-semibold text-ink md:text-lg">
                Tài khoản nhận học phí
              </h2>
              <p className="mt-1 text-sm text-muted">
                Mã QR học phí và webhook SePay kiểm tra tài khoản này.
                {settings.receivingAccountManaged
                  ? ' Production đang quản lý bằng secret môi trường.'
                  : ''}
              </p>
            </div>
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-[1fr_1fr_1.6fr] tablet:[&>:last-child]:col-span-2">
              <Field label="Ngân hàng">
                <Input
                  aria-label="Ngân hàng"
                  value={account.gateway}
                  disabled={settings.receivingAccountManaged}
                  onChange={(event) => setAccount({ ...account, gateway: event.target.value })}
                />
              </Field>
              <Field label="Số tài khoản">
                <Input
                  aria-label="Số tài khoản"
                  value={account.accountNumber}
                  disabled={settings.receivingAccountManaged}
                  onChange={(event) =>
                    setAccount({ ...account, accountNumber: event.target.value })
                  }
                />
              </Field>
              <Field label="Chủ tài khoản">
                <Input
                  aria-label="Chủ tài khoản"
                  value={account.accountName}
                  disabled={settings.receivingAccountManaged}
                  onChange={(event) => setAccount({ ...account, accountName: event.target.value })}
                />
              </Field>
            </div>
            {!settings.receivingAccountManaged ? (
              <>
                {formError?.scope === 'account' ? (
                  <Banner tone="danger">{formError.message}</Banner>
                ) : null}
                <Button onClick={askSaveAccount}>Lưu tài khoản nhận</Button>
              </>
            ) : null}
          </Card>

          <div className="grid grid-cols-1 items-start gap-4 lg:gap-6 xl:grid-cols-[22rem_minmax(0,1fr)]">
            <Card className="space-y-3">
              <div>
                <h2 className="text-base font-semibold text-ink md:text-lg">Hạn đóng học phí</h2>
                <p className="mt-1 text-sm text-muted">Do Phòng Đào tạo đặt.</p>
              </div>
              <div className="overflow-x-auto">
                <table className="data-table w-full">
                  <thead>
                    <tr>
                      <th className={TH}>Học kỳ</th>
                      <th className={TH}>Hạn đóng</th>
                    </tr>
                  </thead>
                  <tbody>
                    {settings.tuitionDeadlines.map((term) => (
                      <tr key={term.id} className="border-t border-line">
                        <td data-cell="title" className={TD}>
                          {term.termCode}
                        </td>
                        <td data-label="Hạn đóng" className={TD}>
                          {datetime(term.tuitionDeadline)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>

            <Card className="space-y-3">
              <h2 className="text-base font-semibold text-ink md:text-lg">Lịch sử thay đổi</h2>
              <div className="overflow-x-auto">
                <table className="data-table w-full">
                  <thead>
                    <tr>
                      <th className={TH}>Thời điểm</th>
                      <th className={TH}>Thay đổi</th>
                      <th className={TH}>Người thực hiện</th>
                      <th className={TH}>Giá trị mới</th>
                    </tr>
                  </thead>
                  <tbody>
                    {settings.history.map((item) => (
                      <tr key={item.id} className="border-t border-line">
                        <td data-label="Thời điểm" className={TD}>
                          {datetime(item.createdAt)}
                        </td>
                        <td data-cell="title" className={TD}>
                          {ACTION_LABELS[item.action] ?? item.action}
                        </td>
                        <td data-label="Người thực hiện" className={TD}>
                          {item.actorName ?? 'Hệ thống'}
                        </td>
                        <td data-label="Giá trị mới" className={`${TD} wrap-anywhere`}>
                          {item.after
                            ? Object.entries(item.after)
                                .map(([key, value]) => `${key}: ${value ?? '—'}`)
                                .join(', ')
                            : ''}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>
        </>
      ) : null}

      {drawer ? (
        <Modal
          placement="right"
          label="Bảng phí"
          title={drawer.id ? 'Sửa bảng phí' : 'Thêm bảng phí'}
          onClose={() => setDrawer(null)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setDrawer(null)}>
                Huỷ
              </Button>
              <Button onClick={askSaveFee}>Lưu</Button>
            </>
          }
        >
          <div className="space-y-5">
            {formError?.scope === 'fee' ? <Banner tone="danger">{formError.message}</Banner> : null}
            <Field label="Khoá tuyển sinh">
              <select
                aria-label="Khoá tuyển sinh"
                value={fee.cohortId}
                onChange={(event) => setFee({ ...fee, cohortId: event.target.value })}
                className={fieldClass}
              >
                <option value="">Chọn khoá</option>
                {settings?.cohorts.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.code}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Hệ đào tạo">
              <select
                aria-label="Hệ đào tạo"
                value={fee.trainingSystemId}
                onChange={(event) => setFee({ ...fee, trainingSystemId: event.target.value })}
                className={fieldClass}
              >
                <option value="">Chọn hệ</option>
                {settings?.trainingSystems.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.code}
                  </option>
                ))}
              </select>
            </Field>
            <Field
              label="Đơn giá tín chỉ LT (đồng)"
              hint={drawer.id ? undefined : 'Điền sẵn từ đơn giá mặc định.'}
            >
              <Input
                aria-label="Đơn giá LT"
                type="number"
                min={1}
                step={1}
                value={fee.theoryCreditRate}
                onChange={(event) => setFee({ ...fee, theoryCreditRate: event.target.value })}
              />
            </Field>
            <Field
              label="Đơn giá tín chỉ TH (đồng)"
              hint={drawer.id ? undefined : 'Điền sẵn từ đơn giá mặc định.'}
            >
              <Input
                aria-label="Đơn giá TH"
                type="number"
                min={1}
                step={1}
                value={fee.practiceCreditRate}
                onChange={(event) => setFee({ ...fee, practiceCreditRate: event.target.value })}
              />
            </Field>
            <p className="text-sm text-muted">
              {!fee.theoryCreditRate || !fee.practiceCreditRate
                ? 'Chờ bảng phí cho đến khi có đủ đơn giá LT và TH.'
                : 'Ví dụ 3 tín chỉ LT và 1 tín chỉ TH trước giảm trừ · ' +
                  money(3 * Number(fee.theoryCreditRate) + Number(fee.practiceCreditRate))}
            </p>
          </div>
        </Modal>
      ) : null}

      {confirmation ? (
        <ConfirmDialog
          title={confirmation.title}
          message={confirmation.message}
          confirmLabel="Xác nhận"
          tone="primary"
          busy={saving}
          onConfirm={() => void run(confirmation)}
          onCancel={() => setConfirmation(null)}
        />
      ) : null}
    </div>
  )
}
