'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'

import { Line, SkeletonRows } from '@/components/skeletons/primitives'
import { RECEIPT_COLUMNS } from '@/components/skeletons/staff'
import {
  Button,
  Card,
  cellLinkClass,
  fieldClass,
  Input,
  LoadError,
  PageHeader,
} from '@/components/ui'
import { api } from '@/lib/auth'
import { EMPTY_FILTERS, type FinanceFilters, type ReceiptList } from '@/lib/finance'
import { money } from '@/lib/tuition'

const TH = 'px-3 py-2 text-left text-xs font-semibold text-muted'
const TD = 'px-3 py-2 text-sm text-ink'

export function ReceiptsPage() {
  const [filters, setFilters] = useState<FinanceFilters>(EMPTY_FILTERS)
  const [termCode, setTermCode] = useState('')
  const [channel, setChannel] = useState('')
  const [collectorId, setCollectorId] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [list, setList] = useState<ReceiptList | null>(null)
  const [error, setError] = useState('')
  const [highlight, setHighlight] = useState('')

  useEffect(() => {
    void api<FinanceFilters>('/finance/filters')
      .then((data) => {
        setFilters(data)
        const receipt = new URLSearchParams(window.location.search).get('receipt')
        if (receipt) setHighlight(receipt)
      })
      .catch(() => undefined)
  }, [])

  useEffect(() => {
    const params = new URLSearchParams()
    for (const [key, value] of Object.entries({
      termCode,
      channel,
      collectorId,
      from,
      to,
    }))
      if (value && value !== 'all') params.set(key, value)
    const query = params.toString()
    void api<ReceiptList>(`/finance/receipts${query ? `?${query}` : ''}`)
      .then((data) => {
        setList(data)
        setError('')
      })
      .catch((cause: Error) => setError(cause.message))
  }, [termCode, channel, collectorId, from, to])

  return (
    <div className="space-y-4">
      <PageHeader title="Phiếu thu" />
      {error ? <LoadError>{error}</LoadError> : null}
      <Card>
        <div className="grid grid-cols-2 gap-3 max-md:*:first:col-span-2 md:grid-cols-6 md:*:col-span-2 md:*:nth-4:col-span-3 md:*:nth-5:col-span-3 xl:grid-cols-5 xl:*:col-span-1!">
          <label className="space-y-1">
            <span className="block text-sm font-medium text-ink">Học kỳ</span>
            <select
              aria-label="Lọc theo học kỳ"
              className={fieldClass}
              value={termCode}
              onChange={(event) => setTermCode(event.target.value)}
            >
              <option value="">Tất cả</option>
              {filters.terms.map((term) => (
                <option key={term.code} value={term.code}>
                  {term.name} · {term.code}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1">
            <span className="block text-sm font-medium text-ink">Kênh thu</span>
            <select
              aria-label="Lọc theo kênh thu"
              className={fieldClass}
              value={channel}
              onChange={(event) => setChannel(event.target.value)}
            >
              <option value="">Tất cả</option>
              <option value="COUNTER">Tại quầy</option>
              <option value="BANK_TRANSFER">Chuyển khoản</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className="block text-sm font-medium text-ink">Người thu</span>
            <select
              aria-label="Lọc theo người thu"
              className={fieldClass}
              value={collectorId}
              onChange={(event) => setCollectorId(event.target.value)}
            >
              <option value="">Tất cả</option>
              {filters.collectors.map((person) => (
                <option key={person.id} value={person.id}>
                  {person.fullName}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1">
            <span className="block text-sm font-medium text-ink">Từ ngày</span>
            <Input
              aria-label="Từ ngày"
              type="date"
              className={fieldClass}
              value={from}
              onChange={(event) => setFrom(event.target.value)}
            />
          </label>
          <label className="space-y-1">
            <span className="block text-sm font-medium text-ink">Đến ngày</span>
            <Input
              aria-label="Đến ngày"
              type="date"
              className={fieldClass}
              value={to}
              onChange={(event) => setTo(event.target.value)}
            />
          </label>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          {list || error ? (
            <p data-testid="receipts-total" className="tabular text-sm font-semibold text-ink">
              Tổng tiền theo bộ lọc:{' '}
              {list ? `${money(list.totalAmount)} · ${list.count} phiếu` : '—'}
            </p>
          ) : (
            <Line className="w-64" />
          )}
          <Button
            variant="secondary"
            onClick={() => {
              setTermCode('')
              setChannel('')
              setCollectorId('')
              setFrom('')
              setTo('')
            }}
          >
            Xoá lọc
          </Button>
        </div>
      </Card>
      <Card flush>
        <div className="overflow-x-auto">
          <table
            data-testid="receipts-table"
            className="data-table w-full border-collapse md:min-w-[920px]"
          >
            <thead className="bg-neutral-50">
              <tr>
                {[
                  'Số phiếu',
                  'Ngày thu',
                  'MSSV',
                  'Họ tên',
                  'Học kỳ',
                  'Số tiền',
                  'Kênh',
                  'Người thu',
                ].map((header) => (
                  <th
                    key={header}
                    scope="col"
                    className={['Số tiền'].includes(header) ? `${TH} text-right` : TH}
                  >
                    {header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {!list && !error ? <SkeletonRows columns={RECEIPT_COLUMNS} rows={10} /> : null}
              {list?.items.map((row) => (
                <tr
                  key={row.id}
                  data-testid={`receipt-row-${row.receiptNumber}`}
                  className={`border-t border-line ${highlight === row.receiptNumber ? 'bg-brand-50' : ''}`}
                >
                  <td data-cell="title" className={`${TD} font-mono`}>
                    <Link
                      className={cellLinkClass}
                      href={`/staff/receipts?receipt=${encodeURIComponent(row.receiptNumber)}`}
                    >
                      {row.receiptNumber}
                    </Link>
                  </td>
                  <td data-label="Ngày thu" className={`${TD} tabular whitespace-nowrap`}>
                    {new Intl.DateTimeFormat('vi-VN', {
                      dateStyle: 'short',
                      timeStyle: 'short',
                    }).format(new Date(row.paidAt))}
                  </td>
                  <td data-label="MSSV" className={`${TD} font-mono`}>
                    {row.studentCode}
                  </td>
                  <td data-label="Họ tên" className={TD}>
                    {row.fullName}
                  </td>
                  <td data-label="Học kỳ" className={TD}>
                    {row.termCode}
                  </td>
                  <td data-label="Số tiền" className={`${TD} tabular text-right font-semibold`}>
                    {money(row.amount)}
                  </td>
                  <td data-label="Kênh" className={TD}>
                    {row.channelLabel}
                  </td>
                  <td data-label="Người thu" className={TD}>
                    {row.collector ?? '—'}
                  </td>
                </tr>
              ))}
              {list?.items.length === 0 ? (
                <tr>
                  <td colSpan={8} className={`${TD} text-muted`}>
                    Không có phiếu thu nào khớp bộ lọc.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
        <p className="border-t border-line p-4 text-xs text-muted">
          Mở phiếu để xem như bản in; bản in lại có dấu “Bản sao”. Không có nút huỷ phiếu thu.
        </p>
      </Card>
    </div>
  )
}
