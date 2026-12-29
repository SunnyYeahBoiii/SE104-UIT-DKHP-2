'use client'

import { ChevronRight, Search } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'

import { SkeletonRows } from '@/components/skeletons/primitives'
import { BANK_COLUMNS } from '@/components/skeletons/staff'
import { CustomDropdown } from '@/components/dropdown'
import {
  Banner,
  Button,
  Card,
  chipClass,
  Field,
  Input,
  LoadError,
  Modal,
  PageHeader,
  Skeleton,
} from '@/components/ui'
import { api, ApiError } from '@/lib/auth'
import {
  isTemporaryError,
  notifyApiError,
  notifySuccess,
  refreshAfterWrite,
} from '@/lib/notifications'
import {
  mergeSuggestions,
  SOURCE_LABEL,
  STATUS_CLASS,
  STATUS_LABEL,
  transactionTimeline,
  type DebtPreview,
  type StudentOption,
  type TermOption,
  type TransactionDetail,
  type TransactionList,
} from '@/lib/bank-transactions'
import { dateTime, money, type PaymentResult } from '@/lib/receipt'

type Tab = 'UNMATCHED' | 'ALL' | 'IGNORED'

const TABS: { key: Tab; label: string; testId: string }[] = [
  { key: 'ALL', label: 'Lịch sử nhận tiền', testId: 'tx-tab-all' },
  { key: 'UNMATCHED', label: 'Chưa khớp', testId: 'tx-tab-unmatched' },
  { key: 'IGNORED', label: 'Bỏ qua', testId: 'tx-tab-ignored' },
]

const EMPTY_TEXT: Record<Tab, string> = {
  ALL: 'Chưa nhận được giao dịch nào từ SePay.',
  UNMATCHED: 'Không còn giao dịch chưa khớp.',
  IGNORED: 'Chưa bỏ qua giao dịch nào.',
}

export function BankTransactionsPage() {
  const [tab, setTab] = useState<Tab>('ALL')
  const [list, setList] = useState<TransactionList | null>(null)
  /** The rows on screen belong to the previous tab. */
  const [switching, setSwitching] = useState(false)
  const [detail, setDetail] = useState<TransactionDetail | null>(null)
  const [terms, setTerms] = useState<TermOption[]>([])
  const [codeOptions, setCodeOptions] = useState<StudentOption[]>([])
  const [query, setQuery] = useState('')
  const [queryOptions, setQueryOptions] = useState<StudentOption[]>([])
  const [student, setStudent] = useState<StudentOption | null>(null)
  const [termCode, setTermCode] = useState('')
  const [preview, setPreview] = useState<DebtPreview | null>(null)
  const [reason, setReason] = useState('')
  const [result, setResult] = useState<PaymentResult | null>(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState(false)

  const fetchList = useCallback(
    () => api<TransactionList>(`/bank-transactions?status=${tab}`),
    [tab],
  )

  useEffect(() => {
    let active = true
    void fetchList()
      .then((data) => {
        if (!active) return
        setList(data)
        setError('')
        setSwitching(false)
      })
      .catch((cause: unknown) => {
        if (!active) return
        setError(cause instanceof ApiError ? cause.message : 'Không tải được danh sách giao dịch.')
      })
    void api<TermOption[]>('/bank-transactions/terms')
      .then(setTerms)
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [fetchList, attempt])

  useEffect(() => {
    if (!detail) return
    void Promise.all(
      detail.suggestedStudentCodes.map((code) =>
        api<StudentOption[]>(`/bank-transactions/students?q=${encodeURIComponent(code)}`).catch(
          () => [],
        ),
      ),
    ).then((groups) => setCodeOptions(groups.flat()))
  }, [detail])

  useEffect(() => {
    if (!query.trim()) return
    let active = true
    const timer = window.setTimeout(() => {
      void api<StudentOption[]>(`/bank-transactions/students?q=${encodeURIComponent(query)}`)
        .then((options) => {
          if (active) setQueryOptions(options)
        })
        .catch(() => undefined)
    }, 200)
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [query])

  useEffect(() => {
    if (!detail || !student || !termCode) return
    let active = true
    void api<DebtPreview>(
      `/bank-transactions/${detail.id}/preview?studentCode=${encodeURIComponent(student.studentCode)}&termCode=${encodeURIComponent(termCode)}`,
    )
      .then((value) => {
        if (active) setPreview(value)
      })
      .catch(() => {
        if (active) setPreview(null)
      })
    return () => {
      active = false
    }
  }, [detail, student, termCode])

  const pending = !error && (!list || switching)
  const shown = switching ? undefined : list?.items
  const suggestions = useMemo(
    () =>
      mergeSuggestions(detail?.suggestedStudentCodes ?? [], query, [
        ...codeOptions,
        ...(query.trim() ? queryOptions : []),
      ]),
    [detail, query, codeOptions, queryOptions],
  )

  const open = async (id: number) => {
    setQuery('')
    setStudent(null)
    setPreview(null)
    setResult(null)
    setReason('')
    setConfirming(false)
    setTermCode('')
    try {
      setDetail(await api<TransactionDetail>(`/bank-transactions/${id}`))
    } catch (cause) {
      notifyApiError(cause, () => void open(id), 'Chưa mở được giao dịch')
    }
  }

  const refresh = useCallback(async () => {
    setList(await fetchList())
    window.dispatchEvent(new Event('dkhp:transactions-changed'))
  }, [fetchList])

  const reloadDetail = async (id: number) => {
    setDetail(await api<TransactionDetail>(`/bank-transactions/${id}`))
    await refresh()
  }

  const assign = async () => {
    if (!detail || !student || !termCode || busy) return
    setBusy(true)
    try {
      const payment = await api<PaymentResult>(`/bank-transactions/${detail.id}/assign`, {
        method: 'POST',
        body: JSON.stringify({ studentCode: student.studentCode, termCode }),
      })
      setResult(payment)
      setConfirming(false)
      notifySuccess(
        `Đã gán giao dịch cho ${student.studentCode}, phiếu thu ${payment.receipt.number}.`,
      )
      await refreshAfterWrite(() => reloadDetail(detail.id))
    } catch (cause) {
      notifyApiError(cause, () => void assign(), 'Chưa gán được giao dịch')
      if (!isTemporaryError(cause)) setConfirming(false)
    } finally {
      setBusy(false)
    }
  }

  const ignore = async () => {
    if (!detail || !reason.trim() || busy) return
    setBusy(true)
    try {
      await api(`/bank-transactions/${detail.id}/ignore`, {
        method: 'POST',
        body: JSON.stringify({ reason: reason.trim() }),
      })
      notifySuccess('Đã bỏ qua giao dịch.')
      await refreshAfterWrite(() => reloadDetail(detail.id))
    } catch (cause) {
      notifyApiError(cause, () => void ignore(), 'Chưa bỏ qua được giao dịch')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4 lg:space-y-6">
      <PageHeader
        title="Giao dịch ngân hàng"
        description="Mọi khoản tiền vào mà SePay báo về, và việc xử lý các khoản chưa khớp sinh viên."
      />

      <div role="tablist" aria-label="Trạng thái giao dịch" className="flex gap-2 overflow-x-auto">
        {TABS.map((item) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={tab === item.key}
            data-testid={item.testId}
            onClick={() => {
              if (item.key === tab) return
              setTab(item.key)
              setSwitching(true)
              setError('')
            }}
            className={`inline-flex items-center gap-2 ${chipClass(tab === item.key)}`}
          >
            {item.label}
            {item.key === 'UNMATCHED' ? (
              <span
                data-testid="tx-unmatched-count"
                className="rounded-full bg-warning-50 px-2 py-0.5 text-xs text-warning-700"
              >
                {list ? list.unmatchedCount : error ? '—' : <Skeleton className="h-4 w-3" />}
              </span>
            ) : null}
          </button>
        ))}
      </div>

      {error ? (
        <LoadError
          onRetry={() => {
            setError('')
            setAttempt((value) => value + 1)
          }}
        >
          {error}
        </LoadError>
      ) : null}

      <Card flush>
        <div className="overflow-x-auto">
          <table
            data-testid="tx-table"
            className="data-table w-full border-collapse text-sm md:min-w-[960px]"
          >
            <thead className="sticky top-0 bg-brand-50 text-left text-xs text-muted">
              <tr>
                <th className="px-3 py-3">Thời điểm ngân hàng</th>
                <th className="px-3 py-3 text-right">Số tiền</th>
                <th className="px-3 py-3">Nội dung</th>
                <th className="px-3 py-3">Mã thanh toán</th>
                <th className="px-3 py-3">Trạng thái</th>
                <th className="px-3 py-3">Sinh viên · Học kỳ</th>
                <th className="px-3 py-3">Phiếu thu</th>
                <th className="px-3 py-3">Nguồn</th>
                <th className="px-3 py-3" />
              </tr>
            </thead>
            <tbody>
              {pending ? <SkeletonRows columns={BANK_COLUMNS} cellClass="px-3 py-3" /> : null}
              {shown?.map((row) => (
                <tr
                  key={row.id}
                  data-testid="tx-row"
                  onClick={() => void open(row.id)}
                  className="cursor-pointer border-b border-line last:border-0 hover:bg-brand-50"
                >
                  <td data-label="Thời điểm ngân hàng" className="px-3 py-3 whitespace-nowrap">
                    {dateTime(row.transactionDate)}
                    <span className="block text-xs text-muted">
                      Hệ thống nhận {dateTime(row.receivedAt)}
                    </span>
                  </td>
                  <td
                    data-cell="title"
                    className="px-3 py-3 text-right font-semibold whitespace-nowrap tabular-nums"
                  >
                    {money(row.amount)}
                  </td>
                  <td data-label="Nội dung" className="max-w-64 truncate px-3 py-3">
                    {row.content}
                  </td>
                  <td data-label="Mã thanh toán" className="px-3 py-3 font-mono text-xs">
                    {row.code ?? '—'}
                  </td>
                  <td data-label="Trạng thái" className="px-3 py-3">
                    <span
                      data-testid="tx-status"
                      className={`rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ${STATUS_CLASS[row.status]}`}
                    >
                      {STATUS_LABEL[row.status]}
                    </span>
                  </td>
                  <td data-label="Sinh viên · Học kỳ" className="px-3 py-3">
                    {row.studentCode ? `${row.studentCode} · ${row.termCode ?? ''}` : '—'}
                  </td>
                  <td data-label="Phiếu thu" className="px-3 py-3 font-mono text-xs">
                    {row.receiptNumber ?? '—'}
                  </td>
                  <td data-label="Nguồn" className="px-3 py-3">
                    {SOURCE_LABEL[row.source]} · {row.gateway}
                  </td>
                  <td data-cell="actions" className="px-3 py-3">
                    {/* No handler here: the click bubbles to the row, which gives keyboard users the same path. */}
                    <button
                      type="button"
                      aria-label={`Xem giao dịch ${row.id}`}
                      className="inline-flex min-h-11 items-center justify-center gap-1 rounded-sm text-sm font-medium text-brand-700 max-md:w-full max-md:border max-md:border-line md:size-11"
                    >
                      <span className="md:hidden">Xem chi tiết</span>
                      <ChevronRight size={16} aria-hidden="true" />
                    </button>
                  </td>
                </tr>
              ))}
              {shown?.length === 0 ? (
                <tr>
                  <td
                    colSpan={9}
                    data-testid="tx-empty"
                    className="px-3 py-8 text-center text-muted"
                  >
                    {EMPTY_TEXT[tab]}
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </Card>

      {detail ? (
        <Modal
          placement="right"
          testId="tx-drawer"
          closeTestId="tx-close"
          label="Chi tiết giao dịch"
          title={
            <>
              Chi tiết giao dịch
              <span className="block font-mono text-xs font-normal text-muted">
                SePay #{detail.sepayId}
              </span>
            </>
          }
          onClose={() => setDetail(null)}
        >
          <div className="space-y-5">
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <dt className="text-muted">Số tiền</dt>
                <dd className="text-lg font-semibold tabular-nums">{money(detail.amount)}</dd>
              </div>
              <div>
                <dt className="text-muted">Trạng thái</dt>
                <dd>{STATUS_LABEL[detail.status]}</dd>
              </div>
              <div className="col-span-2">
                <dt className="text-muted">Nội dung chuyển khoản</dt>
                <dd className="wrap-anywhere">{detail.content}</dd>
              </div>
              <div className="col-span-2">
                <dt className="text-muted">Thời điểm ngân hàng ghi nhận</dt>
                <dd>{dateTime(detail.transactionDate)}</dd>
              </div>
              <div>
                <dt className="text-muted">Hệ thống nhận lúc</dt>
                <dd>{dateTime(detail.receivedAt)}</dd>
              </div>
              <div>
                <dt className="text-muted">Nguồn</dt>
                <dd>{SOURCE_LABEL[detail.source]}</dd>
              </div>
              {detail.ignoreReason ? (
                <div className="col-span-2">
                  <dt className="text-muted">Lý do bỏ qua</dt>
                  <dd data-testid="tx-ignore-reason-view">{detail.ignoreReason}</dd>
                </div>
              ) : null}
            </dl>

            <details className="rounded-sm border border-line p-3 text-sm">
              <summary className="-m-3 cursor-pointer p-3 font-medium">
                Dữ liệu gốc từ SePay
              </summary>
              <pre data-testid="tx-raw" className="mt-3 overflow-x-auto text-xs">
                {JSON.stringify(detail.rawPayload, null, 2)}
              </pre>
            </details>

            <section data-testid="tx-history" className="space-y-2">
              <h3 className="text-sm font-semibold">Lịch sử xử lý</h3>
              <ol className="space-y-2 border-l-2 border-line pl-3">
                {transactionTimeline(detail).map((event) => (
                  <li key={`${event.label}-${event.at}`} className="text-sm">
                    {event.label}
                    <span className="block text-xs text-muted">
                      {event.actorName ?? 'Hệ thống'} · {dateTime(event.at)}
                    </span>
                  </li>
                ))}
              </ol>
            </section>

            {detail.status === 'UNMATCHED' ? (
              <Card className="space-y-4">
                <h3 className="text-sm font-semibold">Gán cho sinh viên</h3>
                {detail.suggestedStudentCodes.length ? (
                  <p data-testid="tx-suggested-codes" className="text-xs text-muted">
                    Gợi ý từ nội dung: {detail.suggestedStudentCodes.join(', ')}
                  </p>
                ) : null}
                <Field label="MSSV hoặc họ tên" hint="Chọn sinh viên từ danh sách gợi ý.">
                  <div className="relative">
                    <Input
                      data-testid="tx-student-search"
                      value={query}
                      onChange={(event) => setQuery(event.target.value)}
                      placeholder={student ? student.studentCode : '24520007'}
                    />
                    <Search size={18} className="absolute top-3 right-3 text-muted" />
                  </div>
                </Field>
                {suggestions.length ? (
                  <ul
                    data-testid="tx-suggestions"
                    className="divide-y divide-line rounded-sm border border-line"
                  >
                    {suggestions.map((option) => (
                      <li key={option.studentCode}>
                        <button
                          type="button"
                          data-testid="tx-suggestion"
                          onClick={() => {
                            setStudent(option)
                            setQuery(option.studentCode)
                            setQueryOptions([])
                            setPreview(null)
                          }}
                          className="flex min-h-11 w-full items-center justify-between px-3 text-left text-sm hover:bg-brand-50"
                        >
                          <span className="font-mono">{option.studentCode}</span>
                          <span className="text-muted">{option.fullName}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}
                <Field label="Học kỳ">
                  <CustomDropdown
                    data-testid="tx-term"
                    value={termCode}
                    onValueChange={(value) => {
                      setTermCode(value)
                      setPreview(null)
                    }}
                  >
                    <option value="">Chọn học kỳ</option>
                    {terms.map((term) => (
                      <option key={term.code} value={term.code}>
                        {term.name} · {term.code}
                      </option>
                    ))}
                  </CustomDropdown>
                </Field>
                {preview ? (
                  <div
                    data-testid="tx-preview"
                    className="rounded-sm border border-line p-3 text-sm"
                  >
                    <h4 className="font-semibold">Công nợ trước → sau</h4>
                    <p className="tabular-nums">
                      Còn lại trước: {money(preview.before.outstandingAmount)} → sau:{' '}
                      <strong data-testid="tx-preview-after">
                        {money(preview.after.outstandingAmount)}
                      </strong>
                    </p>
                    {preview.after.outstandingAmount < 0 ? (
                      <Banner tone="warning">
                        <span data-testid="tx-credit-balance">
                          Phát sinh số dư có {money(-preview.after.outstandingAmount)}, tự trừ vào
                          học kỳ sau.
                        </span>
                      </Banner>
                    ) : null}
                    <Button
                      data-testid="tx-assign-open"
                      className="mt-3 w-full"
                      disabled={!student}
                      onClick={() => setConfirming(true)}
                    >
                      Gán cho sinh viên
                    </Button>
                  </div>
                ) : null}
              </Card>
            ) : null}

            {result ? (
              <Card data-testid="tx-result" className="space-y-2 text-sm">
                <h3 data-testid="tx-receipt" className="font-semibold">
                  Phiếu thu {result.receipt.number}
                </h3>
                <p className="tabular-nums">{money(result.receipt.amount)}</p>
                {result.settled ? (
                  <Banner tone="info">
                    <span data-testid="tx-settled">
                      Đã đóng đủ. Email xác nhận sẽ gửi tới sinh viên.
                    </span>
                  </Banner>
                ) : null}
              </Card>
            ) : null}

            {detail.status === 'UNMATCHED' ? (
              <Card className="space-y-3">
                <h3 className="text-sm font-semibold">Bỏ qua giao dịch</h3>
                <Field label="Lý do (bắt buộc)">
                  <textarea
                    data-testid="tx-ignore-reason"
                    value={reason}
                    maxLength={500}
                    onChange={(event) => setReason(event.target.value)}
                    rows={3}
                    className="w-full rounded-sm border border-neutral-200 bg-surface p-3 text-base text-ink"
                    placeholder="Không phải học phí"
                  />
                </Field>
                <Button
                  data-testid="tx-ignore-submit"
                  variant="secondary"
                  disabled={!reason.trim() || busy}
                  loading={busy}
                  onClick={() => void ignore()}
                >
                  Bỏ qua
                </Button>
              </Card>
            ) : null}
          </div>
        </Modal>
      ) : null}

      {confirming && detail && student ? (
        <Modal
          testId="tx-assign-confirm"
          label="Xác nhận gán giao dịch"
          title="Xác nhận gán giao dịch"
          onClose={busy ? undefined : () => setConfirming(false)}
          footer={
            <>
              <Button variant="secondary" disabled={busy} onClick={() => setConfirming(false)}>
                Huỷ
              </Button>
              <Button data-testid="tx-assign-ok" loading={busy} onClick={() => void assign()}>
                Xác nhận gán
              </Button>
            </>
          }
        >
          <div className="space-y-3">
            <p className="text-sm text-muted">
              {student.studentCode} · {preview?.termName} · {money(detail.amount)}
            </p>
            <p className="text-sm font-medium text-danger-700">
              Phiếu thu và dòng ghi có sẽ được tạo trong cùng một giao dịch.
            </p>
          </div>
        </Modal>
      ) : null}
    </div>
  )
}
