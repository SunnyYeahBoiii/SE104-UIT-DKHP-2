'use client'

import Link from 'next/link'
import { useState } from 'react'

import { DebtBody } from '@/components/skeletons/staff'
import { CustomDropdown } from '@/components/dropdown'
import { ReceiptDialog } from '@/components/receipt/receipt-dialog'
import { Banner, Button, Card, cellLinkClass, Input, LoadError, PageHeader } from '@/components/ui'
import { PHASE_LABELS } from '@/lib/registration'
import { api, ApiError } from '@/lib/auth'
import { isTemporaryError } from '@/lib/notifications'
import { groupDebtLedger, longDate, type DebtOverview } from '@/lib/finance'
import { money, signedMoney } from '@/lib/tuition'

const TH = 'px-3 py-2 text-left text-xs font-semibold text-muted'
const TD = 'px-3 py-2 text-sm text-ink'

export function DebtPage() {
  const [query, setQuery] = useState('')
  const [termCode, setTermCode] = useState('')
  const [debt, setDebt] = useState<DebtOverview | null>(null)
  const [error, setError] = useState('')
  // Set only when the request itself failed, so the retry repeats that same lookup.
  const [failed, setFailed] = useState<{ code: string; term?: string } | null>(null)
  const [loading, setLoading] = useState(false)
  const [openReceipt, setOpenReceipt] = useState<string | null>(null)

  const load = (code: string, term?: string) => {
    setFailed(null)
    if (!/^\d{8}$/.test(code)) {
      setError('Nhập mã số sinh viên gồm 8 chữ số.')
      return
    }
    setLoading(true)
    void api<DebtOverview>(`/finance/students/${code}/debt${term ? `?termCode=${term}` : ''}`)
      .then((data) => {
        setDebt(data)
        setTermCode(data.selected?.code ?? '')
        setError('')
      })
      .catch((cause: Error) => {
        setDebt(null)
        if (isTemporaryError(cause)) setFailed({ code, term })
        setError(cause instanceof ApiError ? cause.message : 'Không tải được công nợ.')
      })
      .finally(() => setLoading(false))
  }

  return (
    <div className="space-y-4">
      <PageHeader title="Công nợ sinh viên" />
      <Card>
        <form
          className="grid gap-3 md:max-w-2xl md:grid-cols-[minmax(0,1fr)_auto] md:items-end"
          onSubmit={(event) => {
            event.preventDefault()
            load(query.trim())
          }}
        >
          <label className="space-y-1">
            <span className="block text-sm font-medium text-ink">Mã số sinh viên</span>
            <Input
              aria-label="Mã số sinh viên"
              inputMode="numeric"
              placeholder="Ví dụ 24520009"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <Button type="submit" loading={loading}>
            Xem công nợ
          </Button>
        </form>
      </Card>
      {error && failed ? (
        <LoadError onRetry={() => load(failed.code, failed.term)}>{error}</LoadError>
      ) : error ? (
        <Banner tone="danger">{error}</Banner>
      ) : null}
      {loading && !debt ? <DebtBody /> : null}
      {debt ? (
        <>
          <Card>
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-ink md:text-lg">
                  {debt.student.fullName} · {debt.student.studentCode}
                </h2>
                <p className="text-sm text-muted">
                  Khoá {debt.student.cohortCode} · Hệ {debt.student.trainingSystemCode}
                  {debt.student.priority
                    ? ` · ${debt.student.priority.name} (giảm ${debt.student.priority.rate}%)`
                    : ''}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3 max-md:w-full md:flex md:gap-8 md:text-right">
                <div>
                  <p className="text-xs text-muted">Tổng còn nợ mọi học kỳ</p>
                  <p data-testid="debt-total" className="tabular text-xl font-bold text-ink">
                    {money(debt.totalOutstanding)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted">Số dư có</p>
                  <p data-testid="debt-credit" className="tabular text-xl font-bold text-brand-700">
                    {money(debt.creditBalance)}
                  </p>
                </div>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 text-sm whitespace-nowrap text-muted max-md:w-full">
                Học kỳ
                <CustomDropdown
                  aria-label="Học kỳ công nợ"
                  value={termCode}
                  onValueChange={(value) => {
                    setTermCode(value)
                    load(debt.student.studentCode, value)
                  }}
                  className="md:w-96"
                >
                  {debt.terms.map((term) => (
                    <option key={term.code} value={term.code}>
                      {term.name} · {term.code} ({money(term.outstandingAmount)})
                    </option>
                  ))}
                </CustomDropdown>
              </label>
              <span className="text-xs text-muted">
                Trạng thái học kỳ: {debt.selected ? PHASE_LABELS[debt.selected.phase] : '—'}
              </span>
            </div>
          </Card>

          {debt.selected ? (
            <>
              <Card>
                <h2 className="mb-3 text-base font-semibold text-ink md:text-lg">
                  Tóm tắt công nợ theo học kỳ
                </h2>
                <dl data-testid="debt-bm7" className="grid grid-cols-2 gap-3 md:grid-cols-4">
                  {[
                    ['Số tiền đăng ký', debt.selected.bm7.grossAmount],
                    ['Số tiền phải đóng', debt.selected.bm7.netAmount],
                    ['Đã thanh toán', debt.selected.bm7.paidAmount],
                    ['Số tiền còn lại', debt.selected.bm7.outstandingAmount],
                  ].map(([label, value]) => (
                    <div key={String(label)} className="rounded-sm border border-line p-3">
                      <dt className="text-xs text-muted">{label}</dt>
                      <dd className="tabular mt-1 text-base font-bold text-ink md:text-lg">
                        {money(Number(value))}
                      </dd>
                    </div>
                  ))}
                </dl>
              </Card>

              <Card>
                <h2 className="text-base font-semibold text-ink md:text-lg">Sổ cái công nợ</h2>
                <p className="mt-1 text-xs text-muted">{debt.note}</p>
                <div data-testid="debt-ledger-types" className="mt-3 flex flex-wrap gap-2">
                  {debt.ledgerTypes.map((item) => (
                    <span
                      key={item.type}
                      className="rounded-sm border border-line px-2 py-1 text-xs text-muted"
                    >
                      {item.label}
                    </span>
                  ))}
                </div>
                <div className="mt-3 overflow-x-auto rounded-md border border-line">
                  <table
                    data-testid="debt-ledger"
                    className="data-table w-full border-collapse md:min-w-[980px]"
                  >
                    <thead className="bg-neutral-50">
                      <tr>
                        {[
                          'Thời điểm',
                          'Loại dòng',
                          'Diễn giải',
                          'Ghi nợ',
                          'Ghi có',
                          'Số dư luỹ kế',
                          'Người tạo',
                          'Liên quan',
                        ].map((header) => (
                          <th
                            key={header}
                            scope="col"
                            className={
                              ['Ghi nợ', 'Ghi có', 'Số dư luỹ kế'].includes(header)
                                ? `${TH} text-right`
                                : TH
                            }
                          >
                            {header}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    {groupDebtLedger(debt.selected.ledger).map((group, index) => (
                      <tbody key={group.title ?? index}>
                        {group.title ? (
                          <tr className="bg-brand-50">
                            <th
                              scope="colgroup"
                              colSpan={8}
                              className="px-3 py-2 text-left text-xs font-semibold text-brand-800"
                            >
                              {group.title}
                            </th>
                          </tr>
                        ) : null}
                        {group.rows.map((row) => (
                          <tr
                            key={row.id}
                            data-testid={`ledger-row-${row.id}`}
                            className="border-t border-line"
                          >
                            <td
                              data-label="Thời điểm"
                              className={`${TD} tabular whitespace-nowrap`}
                            >
                              {longDate(row.at)}
                            </td>
                            <td data-cell="title" className={TD}>
                              {row.typeLabel}
                            </td>
                            <td data-label="Diễn giải" className={TD}>
                              <span>{row.description}</span>
                              {row.detail ? (
                                <span className="block text-xs text-muted">{row.detail}</span>
                              ) : null}
                            </td>
                            <td data-label="Ghi nợ" className={`${TD} tabular text-right`}>
                              {row.debit ? money(row.debit) : '—'}
                            </td>
                            <td data-label="Ghi có" className={`${TD} tabular text-right`}>
                              {row.credit ? money(row.credit) : '—'}
                            </td>
                            <td
                              data-label="Số dư luỹ kế"
                              className={`${TD} tabular text-right font-semibold`}
                            >
                              {signedMoney(row.balance)}
                            </td>
                            <td data-label="Người tạo" className={TD}>
                              {row.actor}
                            </td>
                            <td data-label="Liên quan" className={TD}>
                              {row.receipt ? (
                                <button
                                  type="button"
                                  aria-haspopup="dialog"
                                  className={cellLinkClass}
                                  onClick={() => setOpenReceipt(row.receipt!.number)}
                                >
                                  {row.receipt.number}
                                </button>
                              ) : null}
                              {row.receipt?.bankTransactionId ? (
                                <Link
                                  className={`${cellLinkClass} ml-2`}
                                  href={`/staff/bank?transaction=${row.receipt.bankTransactionId}`}
                                >
                                  Giao dịch{' '}
                                  {row.receipt.bankTransactionCode ?? row.receipt.bankTransactionId}
                                </Link>
                              ) : null}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    ))}
                  </table>
                </div>
                <p className="mt-2 text-xs text-muted">
                  Không có thao tác sửa, xoá hay tạo dòng sổ cái.
                </p>
              </Card>
            </>
          ) : null}
        </>
      ) : null}
      {openReceipt ? (
        <ReceiptDialog
          key={openReceipt}
          number={openReceipt}
          onClose={() => setOpenReceipt(null)}
        />
      ) : null}
    </div>
  )
}
